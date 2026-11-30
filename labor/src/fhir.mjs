// Die FHIR-Seite des Backends: ein Bundle annehmen, Beobachtungen zurückgeben.
//
// Gesprochen wird HL7 FHIR R4 (4.0.1). Das reicht, damit ein Praxissystem, ein
// Forschungsserver oder ein Analysewerkzeug die Daten liest, ohne Formkurve zu kennen.
// Unterstützt sind die Suchparameter, die ein FHIR-Client zuerst versucht:
//   code, date (ge/le/gt/lt), subject/patient, _count, _since
import { randomUUID } from 'node:crypto';

export const FHIR_VERSION = '4.0.1';
const UCUM = 'http://unitsofmeasure.org';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const tagVon = (ms) => new Date(ms).toISOString().slice(0, 10);

export function problem(status, text, code = 'processing') {
  return {
    status,
    body: {
      resourceType: 'OperationOutcome',
      issue: [{ severity: 'error', code, diagnostics: text }],
    },
  };
}

/** Eine Observation aus einem Bundle in eine Zeile verwandeln. */
export function zuZeile(r, person) {
  if (r?.resourceType !== 'Observation') return { fehler: 'keine Observation' };
  const c = r.code?.coding?.[0];
  if (!c?.system || !c?.code) return { fehler: 'Code ohne System' };
  const q = r.valueQuantity;
  if (!q || !isNum(q.value)) return { fehler: 'Wert fehlt' };
  if (q.system && q.system !== UCUM) return { fehler: 'Einheit nicht in UCUM' };
  const von = Date.parse(r.effectiveDateTime || r.effectivePeriod?.start || '');
  if (!Number.isFinite(von)) return { fehler: 'Zeitangabe fehlt' };
  const bis = r.effectivePeriod?.end ? Date.parse(r.effectivePeriod.end) : null;
  return {
    zeile: {
      id: r.id || randomUUID(),
      person,
      system: c.system,
      code: c.code,
      wert: q.value,
      einheit: q.unit || q.code || '',
      ucum: q.code || '',
      von,
      bis: Number.isFinite(bis) ? bis : null,
      tag: (r.effectiveDateTime && /^\d{4}-\d{2}-\d{2}$/.test(r.effectiveDateTime)) ? r.effectiveDateTime : tagVon(von),
      // Leerer Text statt NULL: in einem eindeutigen Index gelten zwei NULL als verschieden,
    // dann würde dasselbe Bundle zweimal eingetragen.
    quelle: r.device?.display || '',
      berechnet: r.method ? 1 : 0,
      roh: JSON.stringify(r),
      erfasst: Date.now(),
    },
  };
}

/** Ein Bundle übernehmen. Gleiche Beobachtung zweimal = einmal gespeichert. */
export function bundleSpeichern(db, person, bundle) {
  if (bundle?.resourceType !== 'Bundle' || !Array.isArray(bundle.entry)) {
    return { fehler: problem(400, 'Es wird ein FHIR-Bundle mit entry[] erwartet.', 'structure') };
  }
  const stmt = db.prepare(`INSERT INTO observation
    (id, person, system, code, wert, einheit, ucum, von, bis, tag, quelle, berechnet, roh, erfasst)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(person, code, von, quelle) DO UPDATE SET
      wert = excluded.wert, einheit = excluded.einheit, ucum = excluded.ucum,
      bis = excluded.bis, roh = excluded.roh, erfasst = excluded.erfasst`);
  let neu = 0;
  let uebergangen = 0;
  const fehler = [];
  db.exec('BEGIN');
  try {
    for (const e of bundle.entry) {
      const r = e?.resource;
      if (r?.resourceType === 'Patient') {
        if (r.birthDate || r.gender) {
          db.prepare('UPDATE person SET geburtsjahr = COALESCE(?, geburtsjahr), geschlecht = COALESCE(?, geschlecht) WHERE id = ?')
            .run(r.birthDate ? Number(String(r.birthDate).slice(0, 4)) : null, r.gender || null, person);
        }
        continue;
      }
      if (r?.resourceType !== 'Observation') {
        uebergangen++;
        continue;
      }
      const { zeile, fehler: f } = zuZeile(r, person);
      if (f) {
        fehler.push(f);
        continue;
      }
      const z = zeile;
      stmt.run(z.id, z.person, z.system, z.code, z.wert, z.einheit, z.ucum, z.von, z.bis, z.tag, z.quelle, z.berechnet, z.roh, z.erfasst);
      neu++;
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    return { fehler: problem(500, `Speichern abgebrochen: ${e.message}`) };
  }
  // „fehler“ ist dem Transportfehler vorbehalten (siehe oben); Einzelfunde heißen „funde“
  return { neu, uebergangen, funde: fehler.slice(0, 20), fehlerAnzahl: fehler.length };
}

const OPS = { ge: '>=', gt: '>', le: '<=', lt: '<', eq: '=' };

/** Suche nach Beobachtungen. Gibt ein Bundle vom Typ „searchset“. */
export function suche(db, person, params = {}, { basis = '' } = {}) {
  const where = ['person = ?'];
  const args = [person];
  if (params.code) {
    const codes = String(params.code).split(',').map((x) => x.split('|').pop());
    where.push(`code IN (${codes.map(() => '?').join(', ')})`);
    args.push(...codes);
  }
  for (const d of [].concat(params.date || [])) {
    const m = /^(ge|gt|le|lt|eq)?(\d{4}-\d{2}-\d{2})/.exec(String(d));
    if (!m) continue;
    where.push(`tag ${OPS[m[1] || 'eq']} ?`);
    args.push(m[2]);
  }
  if (params._since) {
    const t = Date.parse(params._since);
    if (Number.isFinite(t)) {
      where.push('erfasst > ?');
      args.push(t);
    }
  }
  const count = Math.min(Number(params._count) || 500, 5000);
  const rows = db.prepare(`SELECT roh FROM observation WHERE ${where.join(' AND ')} ORDER BY von DESC LIMIT ?`).all(...args, count);
  const gesamt = db.prepare(`SELECT COUNT(*) AS n FROM observation WHERE ${where.join(' AND ')}`).get(...args).n;
  return {
    resourceType: 'Bundle',
    type: 'searchset',
    total: gesamt,
    timestamp: new Date().toISOString(),
    entry: rows.map((r) => {
      const res = JSON.parse(r.roh);
      return { fullUrl: basis ? `${basis}/fhir/Observation/${res.id || ''}` : undefined, resource: res };
    }),
  };
}

/** Tageswerte verdichtet – was die Labor-Oberfläche für Tabellen und Kurven braucht. */
export function tage(db, person, { von = null, bis = null, codes = null } = {}) {
  const where = ['person = ?'];
  const args = [person];
  if (von) {
    where.push('tag >= ?');
    args.push(von);
  }
  if (bis) {
    where.push('tag <= ?');
    args.push(bis);
  }
  if (codes?.length) {
    where.push(`code IN (${codes.map(() => '?').join(', ')})`);
    args.push(...codes);
  }
  const rows = db.prepare(`SELECT tag, code, einheit, AVG(wert) AS mittel, MIN(wert) AS min, MAX(wert) AS max, COUNT(*) AS n
    FROM observation WHERE ${where.join(' AND ')} GROUP BY tag, code ORDER BY tag`).all(...args);
  const out = new Map();
  for (const r of rows) {
    if (!out.has(r.tag)) out.set(r.tag, { tag: r.tag, werte: {} });
    out.get(r.tag).werte[r.code] = {
      mittel: Math.round(r.mittel * 1000) / 1000,
      min: r.min, max: r.max, n: r.n, einheit: r.einheit,
    };
  }
  return [...out.values()];
}

/** Die Fähigkeiten des Servers, wie FHIR es verlangt (/fhir/metadata). */
export function capabilityStatement({ basis = '', name = 'Formkurve Labor' } = {}) {
  return {
    resourceType: 'CapabilityStatement',
    status: 'active',
    date: new Date().toISOString().slice(0, 10),
    kind: 'instance',
    software: { name },
    implementation: { description: `${name} – private Auswertung eigener Wearable-Daten`, url: basis || undefined },
    fhirVersion: FHIR_VERSION,
    format: ['application/fhir+json'],
    rest: [{
      mode: 'server',
      security: { service: [{ text: 'Bearer-Token je Gerät' }] },
      resource: [
        {
          type: 'Observation',
          interaction: [{ code: 'read' }, { code: 'search-type' }, { code: 'create' }],
          searchParam: [
            { name: 'code', type: 'token' },
            { name: 'date', type: 'date' },
            { name: '_since', type: 'date' },
            { name: '_count', type: 'number' },
          ],
        },
        { type: 'Patient', interaction: [{ code: 'read' }] },
      ],
    }],
  };
}
