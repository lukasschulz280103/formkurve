import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openStore, allowMemoryFallback, StorageError } from '../js/data/db.js';
import { Repo, DATA_FORMAT } from '../js/data/repo.js';
import { EncryptedStore, newDataKey, sessionCopy } from '../js/auth/crypto.js';
import { APP_VERSION } from '../js/version.js';

/** Speicher wie ihn Version 0.2 hinterlassen hat: verschlüsselt, ohne Formatnummer, alte Fragen. */
async function v02Store() {
  const inner = await openStore('update-test');
  const key = await sessionCopy(await newDataKey());
  const db = new EncryptedStore(inner, key);
  await db.put('kv', 'settings', { version: 1, profile: { birthYear: 1996 }, survey: { nutritionDays: [2, 5] } });
  await db.put('kv', 'meta', { lastImport: 1, lastSummary: { kind: 'export' } });
  await db.put('survey', '2026-10-20', { a: { M1: 4, A3: true, X1: 2, E8: ['magnesium'], S9: ['melatonin'] }, ts: { evening: 1 }, backfilled: {} });
  await db.put('context', '2026-10-20', { date: '2026-10-20', tMax: 14 });
  return { inner, key };
}

test('Update: Daten aus Version 0.2 bleiben vollständig und bekommen die Formatnummer', async () => {
  const { inner, key } = await v02Store();
  const repo = new Repo(new EncryptedStore(inner, key));
  await repo.load();
  await repo.migrate();
  const rec = repo.survey.get('2026-10-20');
  assert.deepEqual(rec.a, { M1: 4, A3: true, X1: 2, E8: ['magnesium'], S9: ['melatonin'] }, 'Antworten unverändert');
  assert.equal(repo.settings.profile.birthYear, 1996);
  assert.equal(repo.settings.survey.depth, 'standard', 'neue Einstellungen mit Standardwert');
  assert.deepEqual(repo.settings.survey.nutritionDays, [2, 5]);
  assert.equal(repo.context.get('2026-10-20').tMax, 14);
  assert.equal(repo.meta.dataFormat, DATA_FORMAT);
  assert.equal(repo.meta.lastImport, 1, 'bisherige Metadaten bleiben');
  // Zweites Öffnen: nichts ändert sich mehr
  const again = new Repo(new EncryptedStore(inner, key));
  await again.load();
  await again.migrate();
  assert.equal(again.meta.migratedAt, repo.meta.migratedAt);
});

test('Update: Daten einer neueren Version werden nicht angefasst', async () => {
  const inner = await openStore('newer-test');
  await inner.put('kv', 'meta', { dataFormat: DATA_FORMAT + 5, x: 1 });
  const repo = new Repo(inner);
  await repo.load();
  await repo.migrate();
  assert.equal(repo.newerData, true);
  assert.deepEqual(await inner.get('kv', 'meta'), { dataFormat: DATA_FORMAT + 5, x: 1 });
});

test('Update: kein stiller Wechsel in den Arbeitsspeicher außerhalb von Vorschau und Tests', async () => {
  allowMemoryFallback(false);
  try {
    await assert.rejects(openStore('x'), (e) => e instanceof StorageError);
  } finally {
    allowMemoryFallback(true);
  }
  const mem = await openStore('y');
  assert.equal(mem.persistent, false);
  const repo = new Repo(mem);
  assert.equal(await repo.importLegacy(), 0, 'alte Daten nie in einen flüchtigen Speicher übernehmen');
});

test('Update: der Service Worker hängt nicht an der App-Version, fasst aber nur eigene Zwischenspeicher an', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  // Absichtlich ohne App-Version: so bleibt sw.js bei einem Update unverändert und nur app.js muss hoch.
  assert.ok(/const CACHE = 'formkurve-app-\d+';/.test(sw), 'Name des Zwischenspeichers fehlt');
  assert.ok(!sw.includes(APP_VERSION), 'sw.js soll die App-Version nicht mehr enthalten');
  assert.ok(sw.includes("k.startsWith('formkurve-')"), 'nur eigene Zwischenspeicher löschen');
  assert.ok(!/indexedDB\.(open|deleteDatabase)|caches\.delete\((?!k)/.test(sw), 'der Service Worker fasst die Daten nie an');
});

test('Update: tausendfach zu hohe Energiewerte werden repariert, echte bleiben', async () => {
  const inner = await openStore('energy-fix');
  await inner.put('kv', 'meta', { dataFormat: 2 });
  const t0 = Date.UTC(2026, 9, 25, 8, 0);
  const min = 60000;
  // Falsch gelesen: „8.854“ → 8854, „0.506“ → 506 (immer ganzzahlig, über 30 kcal je Minute)
  await inner.put('raw', 'energy|2026-10-25|iPhone', {
    type: 'energy', date: '2026-10-25', src: 'iPhone',
    t: [t0, t0 + 10 * min, t0 + 20 * min], e: [t0 + 6 * min, t0 + 30 * min, t0 + 30 * min], v: [8854, 506, 0.29],
  });
  // Zepp liefert ganze kcal je Zehnminutenpaket – plausibel und unangetastet
  await inner.put('raw', 'energy|2026-10-25|Zepp', {
    type: 'energy', date: '2026-10-25', src: 'Zepp',
    t: [t0], e: [t0 + 10 * min], v: [116],
  });
  await inner.put('raw', 'steps|2026-10-25|iPhone', {
    type: 'steps', date: '2026-10-25', src: 'iPhone', t: [t0], e: [t0 + 10 * min], v: [1234],
  });
  const repo = new Repo(inner);
  await repo.load();
  await repo.migrate();
  assert.deepEqual(repo.buckets.get('energy|2026-10-25|iPhone').v, [8.854, 0.506, 0.29]);
  assert.deepEqual(repo.buckets.get('energy|2026-10-25|Zepp').v, [116], 'Zepp bleibt');
  assert.deepEqual(repo.buckets.get('steps|2026-10-25|iPhone').v, [1234], 'Schritte bleiben');
  assert.equal(repo.meta.dataFormat, DATA_FORMAT);
  // und auf der Platte, nicht nur im Speicher
  assert.deepEqual((await inner.get('raw', 'energy|2026-10-25|iPhone')).v, [8.854, 0.506, 0.29]);
});

test('Gebündelte Pages-Fassung: der Build findet beide Einstiegspunkte', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  // Genau diese zwei Stellen tauscht tools/build.mjs gegen app.js aus
  assert.ok(html.includes('<script type="module" src="js/main.js"></script>'), 'index.html: Einstieg unverändert');
  assert.ok(sw.includes("'./js/main.js'"), 'sw.js: Einstieg in der Liste CORE');
});
