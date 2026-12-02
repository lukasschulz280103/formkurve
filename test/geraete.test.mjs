// Mehrere Geräte gleichzeitig, FIT-Dateien (Garmin & Co.) und die Übernahme des Helio aus 0.26.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFit, fitToSamples, readFitFiles, FIT_EPOCH, istFit } from '../js/import/fit.js';
import { GeraeteManager } from '../js/devices/manager.js';
import { verbinden as zeppVerbinden } from '../js/devices/zepp/session.js';
import { SLEEP } from '../js/data/normalize.js';
import { zipSync } from '../js/vendor/fflate.js';
import { simuliertesBand, AUTH } from './helpers/zeppBand.mjs';

// --- Ein kleiner FIT-Schreiber nur für Tests ------------------------------------------
function fitDatei(nachrichten) {
  const body = [];
  const defs = new Map();
  for (const { num, felder, lokal = 0, kompakt = null } of nachrichten) {
    const sig = `${num}:${felder.map((f) => f[0]).join(',')}`;
    if (defs.get(lokal) !== sig) {
      body.push(0x40 | lokal, 0, 0, num & 0xff, num >> 8, felder.length);
      for (const [nr, gr, basis] of felder) body.push(nr, gr, basis);
      defs.set(lokal, sig);
    }
    body.push(kompakt == null ? lokal : 0x80 | (lokal << 5) | (kompakt & 0x1f));
    for (const [, gr, , wert] of felder) for (let i = 0; i < gr; i++) body.push((wert / 2 ** (8 * i)) & 0xff);
  }
  const kopf = [12, 0x20, 0, 0, body.length & 0xff, (body.length >> 8) & 0xff, (body.length >> 16) & 0xff, 0, 0x2e, 0x46, 0x49, 0x54];
  return Uint8Array.from([...kopf, ...body, 0, 0]);
}
const fs = (ms) => Math.round(ms / 1000) - FIT_EPOCH;
const T0 = Date.UTC(2026, 10, 30, 22, 0); // 23:00 Berlin

test('FIT: Schlaf, HRV, Atmung, Sauerstoff, Ruhepuls und Tagesmonitor mit timestamp_16', () => {
  const ts = fs(T0);
  const datei = fitDatei([
    { num: 0, felder: [[0, 1, 0x00, 32], [1, 2, 0x84, 1], [4, 4, 0x86, ts]] }, // Garmin, Monitoring
    { num: 275, felder: [[253, 4, 0x86, ts], [0, 1, 0x00, 2]] }, // leicht
    { num: 275, felder: [[253, 4, 0x86, ts + 3600], [0, 1, 0x00, 3]] }, // tief
    { num: 275, felder: [[253, 4, 0x86, ts + 5400], [0, 1, 0x00, 4]] }, // REM
    { num: 275, felder: [[253, 4, 0x86, ts + 7200], [0, 1, 0x00, 1]] }, // wach
    { num: 371, felder: [[253, 4, 0x86, ts + 600], [0, 2, 0x84, 52 * 128]] },
    { num: 371, felder: [[253, 4, 0x86, ts + 900], [0, 2, 0x84, Math.round(48.5 * 128)]] },
    { num: 297, felder: [[253, 4, 0x86, ts + 600], [0, 2, 0x83, 1425]] },
    { num: 269, felder: [[253, 4, 0x86, ts + 600], [0, 1, 0x02, 96], [1, 1, 0x02, 3]] },
    { num: 211, felder: [[253, 4, 0x86, ts], [0, 1, 0x02, 47]] },
    { num: 55, felder: [[253, 4, 0x86, ts], [5, 1, 0x00, 6], [3, 4, 0x86, 1000]] },
    { num: 55, lokal: 1, felder: [[26, 2, 0x84, (ts + 60) & 0xffff], [27, 1, 0x02, 58]] },
    { num: 55, lokal: 2, felder: [[26, 2, 0x84, (ts + 120) & 0xffff], [5, 1, 0x00, 6], [3, 4, 0x86, 1240]] },
  ]);
  assert.ok(istFit(datei));
  const { samples, quelle } = fitToSamples(decodeFit(datei));
  assert.equal(quelle, 'Garmin');
  const by = (t) => samples.filter((x) => x.type === t);
  const phasen = by('sleep').filter((x) => x.v !== SLEEP.INBED).map((x) => [x.v, (x.e - x.t) / 60000]);
  assert.deepEqual(phasen, [[SLEEP.CORE, 60], [SLEEP.DEEP, 30], [SLEEP.REM, 30], [SLEEP.AWAKE, 1]]);
  assert.equal(by('sleep').find((x) => x.v === SLEEP.INBED).t, T0);
  assert.deepEqual(by('hrv').map((x) => x.v), [52, 48.5]);
  assert.deepEqual(by('resp').map((x) => x.v), [14.25]);
  assert.deepEqual(by('spo2').map((x) => x.v), [96]);
  assert.deepEqual(by('rhr').map((x) => x.v), [47]);
  assert.deepEqual(by('hr').map((x) => [(x.t - T0) / 1000, x.v]), [[60, 58]], 'Zeit aus timestamp_16');
  assert.deepEqual(by('steps').map((x) => x.v), [240], 'Zuwachs des Tageszählers');
});

test('FIT: Training mit kompakten Zeitstempeln, auch im ZIP', () => {
  const ts = fs(T0);
  const datei = fitDatei([
    { num: 0, felder: [[0, 1, 0x00, 4], [1, 2, 0x84, 294]] }, // Coros, Aktivität
    { num: 20, felder: [[253, 4, 0x86, ts], [3, 1, 0x02, 120]] },
    { num: 20, lokal: 1, kompakt: (ts + 3) & 0x1f, felder: [[3, 1, 0x02, 125]] },
    { num: 18, lokal: 2, felder: [[253, 4, 0x86, ts + 1800], [2, 4, 0x86, ts], [7, 4, 0x86, 1800000], [9, 4, 0x86, 600000], [5, 1, 0x00, 1], [16, 1, 0x02, 142], [11, 2, 0x84, 380]] },
  ]);
  // Der zweite Datensatz hat nur einen kompakten Zeitstempel (5 Bit Versatz)
  const rec = decodeFit(datei).filter((m) => m.num === 20);
  assert.deepEqual(rec.map((m) => [m.f[253] - ts, m.f[3]]), [[0, 120], [3, 125]]);
  const r = readFitFiles([zipSync({ 'a/lauf.fit': datei, 'liesmich.txt': new Uint8Array(3) })]);
  assert.equal(r.dateien, 1);
  assert.deepEqual(r.quellen, ['Coros']);
  const w = r.workouts[0];
  assert.deepEqual([w.sport, w.kind, w.durMin, w.km, w.avgHr, w.kcal], ['laufen', 'ausdauer', 30, 6, 142, 380]);
  assert.equal(w.t, T0);
});

// --- Geräteverwaltung -------------------------------------------------------------------

function fakeRepo(kv = {}) {
  const daten = { ...kv };
  const samples = [];
  return {
    samples,
    daten,
    getKv: async (k) => daten[k] ?? null,
    putKv: async (k, v) => { daten[k] = structuredClone(v); },
    delKv: async (k) => { delete daten[k]; },
    addSamples: async (s) => { samples.push(...s); return s.length; },
  };
}

function fakePlattform() {
  const gurte = [];
  return {
    gurte,
    bluetooth: {
      async connect({ onHeartRate, onBattery, onDisconnect, deviceId }) {
        const g = { id: deviceId || `bt${gurte.length + 1}`, name: `Gurt ${gurte.length + 1}`, onHeartRate, onDisconnect, getrennt: false };
        gurte.push(g);
        onBattery?.(80);
        return { id: g.id, name: g.name, trennen: async () => { g.getrennt = true; } };
      },
    },
    zepp: {
      async verbinden({ authKey }) {
        const r = await zeppVerbinden(simuliertesBand(), authKey);
        return { ...r, name: 'Amazfit Helio Strap', deviceId: 'helio1' };
      },
    },
    health: { async read() { return { samples: [{ type: 'hr', t: T0, e: T0, v: 60, src: 'Lukas’ Apple Watch' }, { type: 'hr', t: T0, e: T0, v: 61, src: 'Zepp' }], workouts: [] }; } },
  };
}

test('Geräte: Helio aus 0.26 wird übernommen, drei Geräte gleichzeitig verbunden, Aufnahmen getrennt', async () => {
  const repo = fakeRepo({ 'zepp-helio': { key: '00112233445566778899aabbccddeeff', cursor: { 73: 5 }, name: 'Amazfit Helio Strap' } });
  const p = fakePlattform();
  const m = new GeraeteManager({ repo, plattform: p });
  await m.laden();
  assert.equal(m.liste.length, 1);
  assert.equal(m.liste[0].art, 'helio');
  assert.equal(repo.daten['zepp-helio'], undefined, 'alter Eintrag aufgeräumt');
  assert.equal(m.zustand()[0].key, '•', 'Schlüssel geht nicht an die Oberfläche');

  const a = await m.hinzufuegen('puls');
  const b = await m.hinzufuegen('puls');
  await m.verbinden(m.liste[0].id);
  assert.equal(m.verbundene().length, 3, 'Helio und zwei Gurte zugleich');

  m.aufnahmeStart(a);
  p.gurte[0].onHeartRate({ bpm: 120, rr: [] });
  p.gurte[1].onHeartRate({ bpm: 70, rr: [] });
  p.gurte[0].onHeartRate({ bpm: 124, rr: [] });
  const z = m.zustand();
  assert.equal(z.find((g) => g.id === a).bpm, 124);
  assert.equal(z.find((g) => g.id === b).bpm, 70);
  const s = await m.aufnahmeStopp(a);
  assert.equal(s.n, 2, 'nur die Werte des einen Gurts');
  assert.ok(repo.samples.every((x) => x.src === 'Gurt 1'));

  await assert.rejects(m.hinzufuegen('helio', { key: 'zu kurz' }), /32 Hex/);

  // Verbindungsabbruch eines Geräts lässt die anderen stehen
  p.gurte[1].onDisconnect();
  assert.equal(m.verbundene().length, 2);
  await m.alleTrennen();
  assert.equal(m.verbundene().length, 0);
});

test('Geräte: Verlauf vom Helio und aus Apple Health, gefiltert nach Quelle', async () => {
  const repo = fakeRepo();
  const m = new GeraeteManager({ repo, plattform: fakePlattform() });
  await m.laden();
  const id = await m.hinzufuegen('helio', { key: '0x00112233445566778899AABBCCDDEEFF' });
  const r = await m.holen(id);
  assert.equal(r.fehler, 0);
  assert.ok(m.geraet(id).zuletzt, 'Stand gemerkt');
  const w = await m.hinzufuegen('health', { name: 'Apple Watch', quelle: 'Watch' });
  const vorher = repo.samples.length;
  const h = await m.holen(w);
  assert.equal(h.werte, 1);
  assert.equal(repo.samples.length - vorher, 1);
  assert.match(repo.samples.at(-1).src, /Watch/);
  await m.alleTrennen();
});
