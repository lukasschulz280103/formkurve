// Labor-Backend: Zugang, FHIR-Annahme, Suche, Tageswerte, Protokoll.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.mjs';
import { createLabor } from '../src/server.mjs';
import { anlegen, neuesToken } from '../src/auth.mjs';
import { fhirBundle } from '../../js/standards/fhir.js';

const ADMIN = 'admin-geheim';

/** Server auf einem freien Port starten und eine Hilfsfunktion zum Rufen geben. */
async function labor() {
  const db = openDb();
  const { server } = createLabor({ db, adminToken: ADMIN });
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const ruf = async (pfad, { methode = 'GET', token = null, body = null, raw = false } = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${pfad}`, {
      method: methode,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'content-type': raw ? 'application/octet-stream' : 'application/fhir+json' } : {}),
      },
      body: body ? (raw ? body : JSON.stringify(body)) : undefined,
    });
    const typ = res.headers.get('content-type') || '';
    return { status: res.status, body: typ.includes('json') ? await res.json() : await res.arrayBuffer(), headers: res.headers };
  };
  return { db, server, ruf, zu: () => new Promise((r) => server.close(r)) };
}

const tagDaten = (date) => ({
  date,
  window: [Date.parse(`${date}T22:30:00Z`), Date.parse(`${date}T06:30:00Z`) + 86400000],
  rhr: 48, hrv: 62, resp: 13.5, spo2: 97, steps: 9000, energy: 500,
  form: 70, recovery: 65, sleepScore: 72, load: 40, strain: 38, fitness: 60,
  sleep: { asleepMin: 420, deepMin: 70, remMin: 90, coreMin: 260, awakeMin: 20, efficiency: 0.9 },
  workouts: [],
});

test('Ohne Token gibt es nichts – außer Lebenszeichen und Fähigkeiten', async () => {
  const l = await labor();
  try {
    assert.equal((await l.ruf('/gesund')).status, 200);
    const cap = await l.ruf('/fhir/metadata');
    assert.equal(cap.status, 200);
    assert.equal(cap.body.resourceType, 'CapabilityStatement');
    assert.equal(cap.body.fhirVersion, '4.0.1');
    assert.equal((await l.ruf('/fhir/Observation')).status, 401);
    assert.equal((await l.ruf('/api/v1/tage')).status, 401);
    assert.equal((await l.ruf('/api/v1/tage', { token: 'erfunden' })).status, 401);
  } finally {
    await l.zu();
  }
});

test('Eine Person anlegen geht nur mit Admin-Token', async () => {
  const l = await labor();
  try {
    assert.equal((await l.ruf('/api/v1/person', { methode: 'POST', body: {} })).status, 401);
    assert.equal((await l.ruf('/api/v1/person', { methode: 'POST', token: 'falsch', body: {} })).status, 401);
    const ok = await l.ruf('/api/v1/person', { methode: 'POST', token: ADMIN, body: { geburtsjahr: 1998, geschlecht: 'male' } });
    assert.equal(ok.status, 201);
    assert.ok(ok.body.token.length > 30, 'ein Token kommt zurück');
    assert.ok(ok.body.id);
    // Das Token steht nur als Hash in der Datenbank
    const rows = l.db.prepare('SELECT hash FROM token').all();
    assert.equal(rows.length, 1);
    assert.ok(!rows[0].hash.includes(ok.body.token));
  } finally {
    await l.zu();
  }
});

test('Ein Bundle aus der App wird übernommen und ist wieder abrufbar', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    const bundle = fhirBundle({ settings: { profile: { birthYear: 1998, sex: 'm' } }, days: [tagDaten('2026-10-24'), tagDaten('2026-10-25')], quellen: ['Zepp'] });
    const post = await l.ruf('/fhir', { methode: 'POST', token, body: bundle });
    assert.equal(post.status, 200);
    assert.equal(post.body.resourceType, 'Bundle');
    assert.ok(post.body.total > 20, `${post.body.total} übernommen`);

    const suche = await l.ruf('/fhir/Observation?code=40443-4', { token });
    assert.equal(suche.body.type, 'searchset');
    assert.equal(suche.body.total, 2, 'zwei Ruhepuls-Werte');
    assert.equal(suche.body.entry[0].resource.code.coding[0].code, '40443-4');

    // Geburtsjahr und Geschlecht sind aus der Patient-Ressource übernommen
    const person = l.db.prepare('SELECT geburtsjahr, geschlecht FROM person WHERE id = ?').get('p1');
    assert.equal(person.geburtsjahr, 1998);
    assert.equal(person.geschlecht, 'male');
  } finally {
    await l.zu();
  }
});

test('Dasselbe Bundle zweimal legt nichts doppelt an', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    const bundle = fhirBundle({ settings: {}, days: [tagDaten('2026-10-24')] });
    await l.ruf('/fhir', { methode: 'POST', token, body: bundle });
    const vorher = l.db.prepare('SELECT COUNT(*) AS n FROM observation').get().n;
    await l.ruf('/fhir', { methode: 'POST', token, body: bundle });
    assert.equal(l.db.prepare('SELECT COUNT(*) AS n FROM observation').get().n, vorher);
  } finally {
    await l.zu();
  }
});

test('Fremde Daten bleiben fremd', async () => {
  const l = await labor();
  try {
    const a = anlegen(l.db, { id: 'a' });
    const b = anlegen(l.db, { id: 'b' });
    await l.ruf('/fhir', { methode: 'POST', token: a.token, body: fhirBundle({ settings: {}, days: [tagDaten('2026-10-24')] }) });
    const fremd = await l.ruf('/fhir/Observation', { token: b.token });
    assert.equal(fremd.body.total, 0, 'B sieht nichts von A');
    const eigen = await l.ruf('/fhir/Observation', { token: a.token });
    assert.ok(eigen.body.total > 0);
  } finally {
    await l.zu();
  }
});

test('Suche nach Datum und Zeitraum', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    const days = ['2026-10-20', '2026-10-21', '2026-10-22', '2026-10-23'].map(tagDaten);
    await l.ruf('/fhir', { methode: 'POST', token, body: fhirBundle({ settings: {}, days }) });
    const eng = await l.ruf('/fhir/Observation?code=41950-7&date=ge2026-10-22&date=le2026-10-23', { token });
    assert.equal(eng.body.total, 2);
    const eins = await l.ruf('/fhir/Observation?code=41950-7&date=2026-10-21', { token });
    assert.equal(eins.body.total, 1);
    const wenige = await l.ruf('/fhir/Observation?_count=3', { token });
    assert.equal(wenige.body.entry.length, 3);
    assert.ok(wenige.body.total > 3, 'total nennt alles, entry nur die Seite');
  } finally {
    await l.zu();
  }
});

test('Tageswerte kommen verdichtet für die Oberfläche', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    await l.ruf('/fhir', { methode: 'POST', token, body: fhirBundle({ settings: {}, days: [tagDaten('2026-10-24'), tagDaten('2026-10-25')] }) });
    const t = await l.ruf('/api/v1/tage?codes=40443-4,41950-7', { token });
    assert.equal(t.body.tage.length, 2);
    assert.equal(t.body.tage[0].tag, '2026-10-24');
    assert.equal(t.body.tage[0].werte['40443-4'].mittel, 48);
    assert.equal(t.body.tage[0].werte['41950-7'].einheit, 'Schritte');
    assert.equal(Object.keys(t.body.tage[0].werte).length, 2, 'nur die gefragten Codes');
  } finally {
    await l.zu();
  }
});

test('Eine Sicherung lässt sich ablegen und Byte für Byte zurückholen', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5]);
    const post = await l.ruf('/api/v1/sicherung', { methode: 'POST', token, body: bytes, raw: true });
    assert.equal(post.status, 201);
    assert.equal(post.body.groesse, bytes.length);
    const get = await l.ruf('/api/v1/sicherung', { token });
    assert.equal(get.status, 200);
    assert.deepEqual(Buffer.from(get.body), bytes);
    assert.match(get.headers.get('content-disposition') || '', /formkurve-.*\.zip/);
  } finally {
    await l.zu();
  }
});

test('Kaputte Beobachtungen werden abgelehnt, nicht stillschweigend verschluckt', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    const bundle = {
      resourceType: 'Bundle',
      type: 'collection',
      entry: [
        { resource: { resourceType: 'Observation', status: 'final', code: { coding: [{ code: '8867-4' }] }, valueQuantity: { value: 60 }, effectiveDateTime: '2026-10-24' } },
        { resource: { resourceType: 'Observation', status: 'final', code: { coding: [{ system: 'http://loinc.org', code: '8867-4' }] }, valueQuantity: { value: 60, code: '/min', system: 'http://beliebig' }, effectiveDateTime: '2026-10-24' } },
        { resource: { resourceType: 'Observation', status: 'final', code: { coding: [{ system: 'http://loinc.org', code: '8867-4' }] }, valueQuantity: { value: 60, code: '/min', system: 'http://unitsofmeasure.org' } } },
      ],
    };
    const res = await l.ruf('/fhir', { methode: 'POST', token, body: bundle });
    assert.equal(res.status, 200);
    assert.equal(res.body.total, 0, 'nichts davon war brauchbar');
    assert.match(res.body.entry[0].response.outcome.issue[0].diagnostics, /3 abgelehnt/);
    assert.equal((await l.ruf('/fhir', { methode: 'POST', token, body: { resourceType: 'Patient' } })).status, 400);
  } finally {
    await l.zu();
  }
});

test('Jeder Zugriff steht im Protokoll, und jeder sieht nur sein eigenes', async () => {
  const l = await labor();
  try {
    const a = anlegen(l.db, { id: 'a' });
    const b = anlegen(l.db, { id: 'b' });
    await l.ruf('/fhir/Observation', { token: a.token });
    await l.ruf('/api/v1/tage', { token: a.token });
    await l.ruf('/fhir/Observation', { token: b.token });
    const log = await l.ruf('/api/v1/zugriffe', { token: a.token });
    const pfade = log.body.zugriffe.map((z) => z.pfad);
    assert.ok(pfade.includes('/fhir/Observation') && pfade.includes('/api/v1/tage'));
    const alle = l.db.prepare('SELECT person FROM zugriff WHERE person IS NOT NULL').all().map((r) => r.person);
    assert.ok(alle.includes('a') && alle.includes('b'));
    assert.ok(log.body.zugriffe.every((z) => z.status < 500));
    // Auch abgewiesene Versuche stehen drin
    await l.ruf('/api/v1/tage', { token: 'falsch' });
    assert.ok(l.db.prepare('SELECT COUNT(*) AS n FROM zugriff WHERE status = 401').get().n >= 1);
  } finally {
    await l.zu();
  }
});

test('Antworten werden nicht zwischengespeichert', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    const res = await l.ruf('/fhir/Observation', { token });
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    await l.zu();
  }
});

test('Ein abgelaufenes Token gilt nicht mehr', async () => {
  const l = await labor();
  try {
    const { token } = anlegen(l.db, { id: 'p1' });
    l.db.prepare('UPDATE token SET laeuft_ab = ?').run(Date.now() - 1000);
    assert.equal((await l.ruf('/fhir/Observation', { token })).status, 401);
    // Ein zweites, gültiges Token für dasselbe Konto geht weiter
    const zweites = neuesToken();
    const { hashToken } = await import('../src/auth.mjs');
    l.db.prepare('INSERT INTO token (hash, person, rolle, angelegt) VALUES (?, ?, ?, ?)').run(hashToken(zweites), 'p1', 'eigner', Date.now());
    assert.equal((await l.ruf('/fhir/Observation', { token: zweites })).status, 200);
  } finally {
    await l.zu();
  }
});

test('Die Labor-Oberfläche wird mitgeliefert und braucht selbst keinen Zugang', async () => {
  const l = await labor();
  try {
    const res = await fetch(`http://127.0.0.1:${l.server.address().port}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
    const html = await res.text();
    assert.ok(html.includes('Formkurve Labor'));
    assert.ok(html.includes('/api/v1/tage'), 'sie fragt die eigene API');
    // Kein Weg aus dem Ordner heraus
    const raus = await fetch(`http://127.0.0.1:${l.server.address().port}/../src/server.mjs`);
    assert.ok(raus.status === 404 || !(await raus.text()).includes('ADMIN_TOKEN'), 'keine Serverdatei ausliefern');
  } finally {
    await l.zu();
  }
});

test('Die App darf von ihrer eigenen Adresse aus senden (CORS)', async () => {
  const l = await labor();
  try {
    const port = l.server.address().port;
    const vor = await fetch(`http://127.0.0.1:${port}/fhir`, {
      method: 'OPTIONS',
      headers: { origin: 'https://lukas.github.io', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization' },
    });
    assert.equal(vor.status, 204);
    assert.equal(vor.headers.get('access-control-allow-origin'), '*');
    assert.match(vor.headers.get('access-control-allow-headers') || '', /authorization/);
    const { token } = anlegen(l.db, { id: 'p1' });
    const res = await l.ruf('/fhir/Observation', { token });
    assert.equal(res.headers.get('access-control-allow-origin'), '*');
  } finally {
    await l.zu();
  }
});

test('Mit LABOR_ORIGIN lässt sich der Zugang auf eine Adresse festnageln', async () => {
  const db = openDb();
  const { server } = createLabor({ db, origin: 'https://lukas.github.io' });
  await new Promise((r) => server.listen(0, r));
  try {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/gesund`);
    assert.equal(res.headers.get('access-control-allow-origin'), 'https://lukas.github.io');
  } finally {
    await new Promise((r) => server.close(r));
  }
});
