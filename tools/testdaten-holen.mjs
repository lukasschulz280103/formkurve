#!/usr/bin/env node
// Die anonymen Testdaten aus Firestore holen – als Betreiber des Firebase-Projekts.
//
//   gcloud auth login                      # einmalig, mit dem Konto, dem das Projekt gehört
//   node tools/testdaten-holen.mjs <projectId> [Zielordner]
//   node tools/kalibrierung.mjs testdaten/*.json --nach alter
//
// Die App selbst darf diese Sammlung nicht lesen (Regel `allow read: if false`). Mit dem
// Zugangsschlüssel des Projektbesitzers (OAuth über gcloud) gelten die Regeln nicht –
// so bleibt das Lesen dem Betreiber vorbehalten. Jede Abgabe wird eine eigene Datei.
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { decodeFields } from '../js/sync/firebase.js';

const [projectId, ziel = 'testdaten'] = process.argv.slice(2);
if (!projectId) {
  console.error('Aufruf: node tools/testdaten-holen.mjs <projectId> [Zielordner]');
  process.exit(1);
}
const token = process.env.FK_TOKEN || execSync('gcloud auth print-access-token', { encoding: 'utf8' }).trim();
const basis = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/forschung/testdaten/items`;
mkdirSync(ziel, { recursive: true });
let seite = '';
let n = 0;
do {
  const res = await fetch(`${basis}?pageSize=300${seite ? `&pageToken=${encodeURIComponent(seite)}` : ''}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Firestore ${res.status}: ${await res.text()}`);
  const j = await res.json();
  for (const doc of j.documents || []) {
    const f = decodeFields(doc.fields || {});
    let daten = {};
    try { daten = JSON.parse(f.daten || '{}'); } catch { continue; }
    const demografie = Object.fromEntries(['geschlecht', 'alter', 'groesse', 'gewicht', 'bmi', 'geraet'].filter((k) => f[k] != null).map((k) => [k, f[k]]));
    const id = doc.name.split('/').pop();
    writeFileSync(join(ziel, `${id}.json`), JSON.stringify({ format: 'formkurve-testdaten', v: f.v, monat: f.monat, demografie, kalib: daten.kalib || null, zeilen: daten.zeilen || [] }));
    n++;
  }
  seite = j.nextPageToken || '';
} while (seite);
console.log(`${n} Abgaben in ${ziel}/`);
