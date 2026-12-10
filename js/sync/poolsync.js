// Den anonymen Beitrag abgeben und das Durchschnittsmodell holen.
//
// Die Beiträge liegen in einer eigenen Sammlung `pool/beitraege` – getrennt von den
// Nutzerdaten unter `users/<uid>`, die Ende-zu-Ende verschlüsselt sind. Ein Beitrag ist
// anonym und daher **nicht** verschlüsselt; dafür steht in ihm auch nichts, was auf eine
// Person zeigt (siehe js/model/pool.js).
//
// Die Nummer eines Beitrags ist zufällig und wird bei jeder Abgabe neu gezogen; die alte
// löscht dasselbe Schreibpaket. So lässt sich nicht verfolgen, wie sich ein Mensch
// über die Zeit verändert hat, und doppelt zählt auch niemand.
import { createClient, encodeFields } from './firebase.js';
import { contribution, poolModel, POOL_VERSION } from '../model/pool.js';

const PFAD = 'pool/beitraege/items';
// So viele Beiträge werden für das Durchschnittsmodell gelesen
const LIMIT = 500;
// Abgeben und holen höchstens einmal am Tag
export const INTERVALL_MS = 22 * 3600 * 1000;

const randomId = () => {
  const u = new Uint8Array(16);
  globalThis.crypto.getRandomValues(u);
  return [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
};

/**
 * Einen Beitrag abgeben. `vorher` ist die Nummer der letzten eigenen Abgabe; sie wird
 * im selben Schreibpaket gelöscht. Gibt die neue Nummer zurück.
 */
export async function pushContribution({ cfg, token, client, c, vorher = null }) {
  const api = client || createClient(cfg);
  const id = randomId();
  const writes = [{
    update: {
      name: api.docName(`${PFAD}/${id}`),
      fields: encodeFields({ v: POOL_VERSION, monat: c.monat, daten: JSON.stringify({ sports: c.sports, nicht: c.nicht, nNicht: c.nNicht, kalib: c.kalib || null }) }),
    },
    updateTransforms: [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }],
  }];
  if (vorher && vorher !== id) writes.push({ delete: api.docName(`${PFAD}/${vorher}`) });
  await api.commit(writes, token);
  return id;
}

/** Alle Beiträge lesen und daraus das Durchschnittsmodell bauen. */
export async function fetchPool({ cfg, token, client, limit = LIMIT }) {
  const api = client || createClient(cfg);
  const docs = await api.runQuery('pool/beitraege', {
    from: [{ collectionId: 'items' }],
    orderBy: [{ field: { fieldPath: 'u' }, direction: 'DESCENDING' }],
    limit,
  }, token);
  const list = [];
  for (const d of docs) {
    if (d.fields?.v !== POOL_VERSION || typeof d.fields.daten !== 'string') continue;
    try {
      const x = JSON.parse(d.fields.daten);
      list.push({ v: POOL_VERSION, monat: d.fields.monat, sports: x.sports || [], nicht: x.nicht || [], nNicht: x.nNicht || 0, kalib: x.kalib || null });
    } catch {
      // kaputter Beitrag: überspringen
    }
  }
  return poolModel(list);
}

/**
 * Ein Durchlauf: abgeben (nur wenn der Nutzer zugestimmt hat) und holen (nur wenn er
 * das Modell nutzen will). Beides scheitert leise – es ist nie wichtiger als die Daten.
 */
/**
 * Anonyme Testdaten (js/model/kalibrierung.js → testdatenPaket) ablegen. Wie beim Beitrag:
 * neue Zufallsnummer bei jeder Abgabe, die alte wird im selben Paket gelöscht. Lesen darf
 * diese Sammlung niemand über die App – nur der Betreiber des Firebase-Projekts.
 */
export const TESTDATEN_PFAD = 'forschung/testdaten/items';
export async function pushTestdaten({ cfg, token, client, paket, vorher = null }) {
  const api = client || createClient(cfg);
  const id = randomId();
  const d = paket.demografie || {};
  const writes = [{
    update: {
      name: api.docName(`${TESTDATEN_PFAD}/${id}`),
      // Demografie als eigene Felder, damit sich in der Konsole danach filtern lässt
      fields: encodeFields({
        v: paket.v,
        monat: paket.monat,
        tage: paket.zeilen.length,
        geschlecht: d.geschlecht ?? null,
        alter: d.alter ?? null,
        groesse: d.groesse ?? null,
        gewicht: d.gewicht ?? null,
        bmi: d.bmi ?? null,
        geraet: d.geraet ?? null,
        daten: JSON.stringify({ zeilen: paket.zeilen, kalib: paket.kalib || null }),
      }),
    },
    updateTransforms: [{ fieldPath: 'u', setToServerValue: 'REQUEST_TIME' }],
  }];
  if (vorher && vorher !== id) writes.push({ delete: api.docName(`${TESTDATEN_PFAD}/${vorher}`) });
  await api.commit(writes, token);
  return id;
}

export async function runPool({ repo, cfg, token, client, now = Date.now(), force = false, testdaten = null }) {
  const s = repo.settings;
  const p = s.pool || {};
  if (!p.share && !p.use && !p.testdaten) return { geteilt: false, geholt: false };
  const stand = (await repo.getKv('pool:state')) || {};
  if (!force && stand.last && now - stand.last < INTERVALL_MS) return { geteilt: false, geholt: false, zuFrueh: true };
  const out = { geteilt: false, geholt: false };
  if (p.share) {
    const c = contribution(s.learned, { now, settings: s });
    if (c) {
      const id = await pushContribution({ cfg, token, client, c, vorher: stand.id || null });
      stand.id = id;
      stand.geteiltAm = now;
      out.geteilt = true;
      out.beitrag = c;
    }
  }
  if (p.testdaten === true && testdaten) {
    stand.testId = await pushTestdaten({ cfg, token, client, paket: testdaten, vorher: stand.testId || null });
    stand.testAm = now;
    out.testdaten = testdaten.zeilen.length;
  }
  if (p.use) {
    const pool = await fetchPool({ cfg, token, client });
    await repo.putKv('pool:model', pool);
    out.geholt = true;
    out.pool = pool;
  }
  stand.last = now;
  await repo.putKv('pool:state', stand);
  return out;
}

/** Die eigenen Testdaten zurückziehen. */
export async function withdrawTestdaten({ repo, cfg, token, client }) {
  const stand = (await repo.getKv('pool:state')) || {};
  if (!stand.testId) return false;
  const api = client || createClient(cfg);
  await api.commit([{ delete: api.docName(`${TESTDATEN_PFAD}/${stand.testId}`) }], token);
  await repo.putKv('pool:state', { ...stand, testId: null, testAm: null });
  return true;
}

/** Die eigene Abgabe zurückziehen: das Dokument löschen und die Nummer vergessen. */
export async function withdrawContribution({ repo, cfg, token, client }) {
  const stand = (await repo.getKv('pool:state')) || {};
  if (!stand.id) return false;
  const api = client || createClient(cfg);
  await api.commit([{ delete: api.docName(`${PFAD}/${stand.id}`) }], token);
  await repo.putKv('pool:state', { ...stand, id: null, geteiltAm: null });
  return true;
}

export const poolRules = `    // Anonyme Beiträge zum gemeinsamen Lernen: jeder Angemeldete darf lesen und
    // eigene Beiträge schreiben. Es stehen keine personenbezogenen Daten darin.
    match /pool/beitraege/items/{item} {
      allow read: if request.auth != null;
      allow create, update, delete: if request.auth != null;
    }
    // Anonyme Testdaten für die Kalibrierung: nur schreiben und löschen, nie lesen –
    // auswerten kann sie nur der Betreiber (Konsole oder tools/testdaten-holen.mjs).
    match /forschung/testdaten/items/{item} {
      allow read: if false;
      allow create, update: if request.auth != null && request.resource.data.daten.size() < 500000;
      allow delete: if request.auth != null;
    }`;
