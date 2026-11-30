// Sicherung als ZIP: alles rein, alles wieder raus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../js/data/db.js';
import { Repo } from '../js/data/repo.js';
import { buildBackupZip, readBackup, backupSummary, backupData, photoIds } from '../js/data/backup.js';
import { emptyDay, addEntry } from '../js/journal/journal.js';
import { setPatch } from '../js/journal/sessions.js';

// Node kennt File erst ab 20; readBackup braucht nur arrayBuffer()
const asFile = (bytes, name) => ({ name, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) });
const blobOf = (bytes, type = 'image/jpeg') => new Blob([bytes], { type });

async function repoMitAllem(name) {
  const repo = new Repo(await openStore(name));
  await repo.load();
  await repo.saveSettings({ ...repo.settings, learned: { sport: { kraft: { n: 3 } } } });
  const t0 = Date.UTC(2026, 9, 25, 8, 0);
  await repo.addSamples(
    [{ type: 'hr', date: '2026-10-25', src: 'Zepp', t: t0, e: t0 + 60000, v: 61 }],
    [{ t: t0, e: t0 + 3600000, src: 'Zepp', kind: 'kraft', durMin: 60, km: 4.2 }],
  );
  await repo.saveSurvey('2026-10-25', { a: { M1: 4 }, ts: { morning: t0 } });
  await repo.saveContext(new Map([['2026-10-25', { tMin: 7.5, pm25: 12 }]]));
  // Logbuch: eigener Eintrag mit Bild und eine Änderung an einer gemessenen Einheit
  await repo.saveJournal('2026-10-25', (() => {
    const rec = emptyDay();
    const mitSport = addEntry(rec, { type: 'sport', kind: 'kraft', min: 45, at: '07:30', photos: [{ id: 'p1', w: 100, h: 80 }] }).rec;
    return setPatch(mitSport, `Zepp|${t0}`, { sport: 'fussball', note: 'Hart', photos: [{ id: 'p2', w: 90, h: 60 }] });
  })());
  await repo.putPhoto('p1', blobOf(new Uint8Array([1, 2, 3, 4])));
  await repo.putPhoto('p2', blobOf(new Uint8Array([9, 9, 9])));
  return repo;
}

test('Die Sicherung enthält alles, auch Bilder und Umweltdaten', async () => {
  const repo = await repoMitAllem('bk-voll');
  const { bytes, bilder, fehlend } = await buildBackupZip(repo);
  assert.equal(bilder, 2);
  assert.deepEqual(fehlend, []);
  const { data, photos } = await readBackup(asFile(bytes, 'formkurve-2026-10-25.zip'));
  const info = backupSummary(data, photos);
  assert.equal(info.fotos, 2);
  assert.equal(info.workouts, 1);
  assert.equal(info.hatMesswerte, true);
  assert.equal(info.version, 2);
  assert.equal(data.settings.learned.sport.kraft.n, 3, 'gelernte Sporterkennung');
  assert.equal(data.context.length, 1, 'Umweltdaten');
  assert.equal(data.survey.length, 1);
  assert.ok(data.meta, 'Merkposten');
});

test('Zugangsdaten und Sync-Zustand bleiben draußen', async () => {
  const repo = await repoMitAllem('bk-geheim');
  await repo.db.put('kv', 'sync:auth', { refresh: 'geheim' });
  await repo.patchMeta({ deviceId: 'abc', syncEpoch: 7 });
  const text = JSON.stringify(backupData(repo));
  assert.ok(!text.includes('geheim'), 'kein Zugangstoken in der Datei');
  assert.ok(!text.includes('"deviceId"'), 'keine Gerätenummer');
  assert.ok(!text.includes('syncEpoch'));
});

test('Zurückladen auf einem leeren Gerät stellt alles wieder her', async () => {
  const quelle = await repoMitAllem('bk-quelle');
  const { bytes } = await buildBackupZip(quelle);
  const ziel = new Repo(await openStore('bk-ziel'));
  await ziel.load();
  const { data, photos } = await readBackup(asFile(bytes, 'f.zip'));
  await ziel.importBackup(data);
  await ziel.putPhotos(photos);

  assert.equal(ziel.workouts.length, 1);
  assert.equal(ziel.survey.get('2026-10-25').a.M1, 4);
  assert.equal(ziel.context.get('2026-10-25').pm25, 12);
  assert.equal(ziel.settings.learned.sport.kraft.n, 3);
  assert.equal(ziel.buckets.size, 1, 'Messwerte');
  assert.deepEqual(photoIds(ziel.journal).sort(), ['p1', 'p2']);
  const bild = await ziel.getPhoto('p1');
  assert.equal(new Uint8Array(await bild.arrayBuffer()).length, 4, 'Bild liegt im Gerätespeicher');
  // Die Änderung an der gemessenen Einheit ist mitgekommen
  const sitzung = ziel.journal.get('2026-10-25');
  assert.ok(Object.keys(sitzung.f).some((k) => k.startsWith('wk:')), 'Trainingsänderung');
});

test('Ohne Messwerte und Bilder wird die Datei klein', async () => {
  const repo = await repoMitAllem('bk-klein');
  const voll = await buildBackupZip(repo);
  const klein = await buildBackupZip(repo, { includeRaw: false, includePhotos: false });
  assert.equal(klein.bilder, 0);
  assert.ok(klein.bytes.length < voll.bytes.length);
  const { data } = await readBackup(asFile(klein.bytes, 'f.zip'));
  assert.equal(data.raw, undefined);
  assert.equal(data.journal.length, 1, 'das Logbuch ist immer dabei');
});

test('Eine alte Sicherung als einzelne JSON-Datei geht weiter', async () => {
  const repo = await repoMitAllem('bk-alt');
  const alt = { app: 'formkurve', version: 1, settings: repo.settings, journal: [...repo.journal.entries()], survey: [], context: [], workouts: [] };
  const bytes = new TextEncoder().encode(JSON.stringify(alt));
  const { data, photos } = await readBackup(asFile(bytes, 'formkurve-backup.json'));
  assert.equal(data.version, 1);
  assert.deepEqual(photos, []);
  assert.equal(backupSummary(data, photos).fotos, 0);
});

test('Eine fremde ZIP-Datei wird klar abgelehnt', async () => {
  const { zipSync, strToU8 } = await import('../js/vendor/fflate.js');
  const bytes = zipSync({ 'urlaub.txt': strToU8('hallo') });
  await assert.rejects(() => readBackup(asFile(bytes, 'urlaub.zip')), /daten\.json fehlt/);
});

test('Fehlende Bilder werden gemeldet, nicht verschwiegen', async () => {
  const repo = await repoMitAllem('bk-luecke');
  await repo.db.del('media', 'p2');
  const { bilder, fehlend, data } = await buildBackupZip(repo);
  assert.equal(bilder, 1);
  assert.deepEqual(fehlend, ['p2']);
  assert.deepEqual(data.photos, { count: 1, missing: ['p2'] });
});
