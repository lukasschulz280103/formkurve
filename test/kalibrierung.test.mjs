// Virtuelle Testnutzer mit bekannter Wahrheit: findet der Abgleich, was in ihnen steckt?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateDemo } from '../js/demo/generate.js';
import { RawIndex, groupSamples, mergeBucket } from '../js/data/rawindex.js';
import { mergeSettings } from '../js/core/config.js';
import { computeAll } from '../js/model/pipeline.js';
import {
  anonymeZeilen, kalibriere, mitKalibrierung, fitRecovery, fitStrain, fitSchlaf, spearman, urteil,
  wesentlichAnders, kalibBeitrag, GRENZEN,
} from '../js/model/kalibrierung.js';
import { contribution, poolModel } from '../js/model/pool.js';

const END = '2026-10-26';
const NOW = new Date(2026, 9, 26, 14, 30).getTime();

function nutzer(person, { seed = 11, days = 120, settings = mergeSettings() } = {}) {
  const demo = generateDemo({ days, endDate: END, nowMs: NOW, seed, person });
  const buckets = [];
  for (const [key, list] of groupSamples(demo.samples)) {
    const [type, date, src] = key.split('|');
    const m = mergeBucket(null, list);
    buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
  }
  const index = new RawIndex(buckets, settings.import.sourcePriority);
  const res = computeAll({ index, workouts: demo.workouts, survey: demo.survey, context: demo.context, settings, today: END });
  return { res, settings, rows: anonymeZeilen(res, settings), demo, index };
}

test('Anonyme Zeilen: kein Datum, keine Uhrzeit, nur gerundete Zahlen', () => {
  const { rows } = nutzer({ kStrain: 250 }, { days: 40 });
  assert.ok(rows.length >= 39);
  const text = JSON.stringify(rows);
  assert.doesNotMatch(text, /20\d\d-\d\d-\d\d/, 'kein Datum');
  assert.doesNotMatch(text, /"t"|"date"|onset|wake/, 'keine Zeitstempel');
  for (const r of rows) for (const v of Object.values(r)) assert.equal(typeof v, 'number');
});

test('Recovery: Testnutzer mit starkem Gefühl bekommt eine steilere Kurve als einer mit flachem', () => {
  const stark = kalibriere(nutzer({ gefuehl: 1.1 }).rows, { settings: mergeSettings() });
  const flach = kalibriere(nutzer({ gefuehl: 0.25 }).rows, { settings: mergeSettings() });
  assert.ok(stark.recovery.genug && flach.recovery.genug);
  assert.ok(stark.recovery.roh.spread > flach.recovery.roh.spread + 0.3, `${stark.recovery.roh.spread} vs ${flach.recovery.roh.spread}`);
  assert.ok(stark.recovery.rho > 0.3, `Gefühl und Recovery hängen zusammen (rho ${stark.recovery.rho})`);
  assert.ok(stark.recovery.reaktion > flach.recovery.reaktion);
  assert.equal(urteil(1.3), 'zu träge');
  assert.equal(urteil(0.7), 'zu heftig');
  assert.equal(urteil(1), 'passt');
});

test('Strain: wem leichte Tage schon hart vorkommen, bekommt ein kleineres k', () => {
  const empfindlich = kalibriere(nutzer({ kStrain: 120 }).rows, { settings: mergeSettings() });
  const robust = kalibriere(nutzer({ kStrain: 500 }).rows, { settings: mergeSettings() });
  assert.ok(empfindlich.strain.genug && robust.strain.genug);
  assert.ok(empfindlich.strain.roh.k < robust.strain.roh.k, `${empfindlich.strain.roh.k} < ${robust.strain.roh.k}`);
  assert.ok(empfindlich.strain.rho > 0.4);
});

test('Schlafbedarf: Langschläfer und Kurzschläfer werden auseinandergehalten', () => {
  const lang = kalibriere(nutzer({ schlafBedarfH: 9 }).rows, { settings: mergeSettings() });
  const kurz = kalibriere(nutzer({ schlafBedarfH: 7 }).rows, { settings: mergeSettings() });
  assert.ok(lang.schlaf.genug && kurz.schlaf.genug);
  assert.ok(Math.abs(lang.schlaf.nat.h - 9) < 0.5, `ohne Wecker ${lang.schlaf.nat.h} h`);
  assert.ok(Math.abs(kurz.schlaf.nat.h - 7) < 0.5, `ohne Wecker ${kurz.schlaf.nat.h} h`);
  assert.ok(lang.schlaf.sleepBase > kurz.schlaf.sleepBase + 1);
});

test('Wenige Daten: alles bleibt beim Vorwert, Grenzen halten', () => {
  const s = mergeSettings();
  assert.equal(fitRecovery([], { spread: 1.5, offset: 0 }).genug, false);
  assert.equal(fitStrain([{ load: 100, A13: 3 }], { k: 250 }).genug, false);
  assert.equal(fitSchlaf([], { sleepBase: 8 }).genug, false);
  // Extreme Antworten: der Wert stößt an die Grenze, nicht darüber hinaus
  const rows = Array.from({ length: 60 }, (_, i) => ({ i, kal: 1, raw: (i % 2 ? 0.05 : -0.05), M1: i % 2 ? 5 : 1 }));
  const r = fitRecovery(rows, { spread: 1.5, offset: 0 });
  assert.ok(r.spread <= GRENZEN.spread[1]);
  assert.equal(kalibriere([], { settings: s }).recovery.genug, false);
});

test('Automatik: gelernte Werte fließen in die Rechnung, abschaltbar', () => {
  const s = mergeSettings();
  const kal = { v: 1, recovery: { genug: true, spread: 2.5, offset: 0.2 }, strain: { genug: true, k: 180 }, schlaf: { genug: true, sleepBase: 8.75 } };
  const an = mitKalibrierung({ ...s, learned: { ...s.learned, kalib: kal } });
  assert.equal(an.model.recovery.spread, 2.5);
  assert.equal(an.model.recovery.offset, 0.2);
  assert.equal(an.model.strain.k, 180);
  assert.equal(an.profile.sleepNeedBase, 8.75);
  const aus = mitKalibrierung({ ...s, model: { ...s.model, kalib: { auto: false } }, learned: { ...s.learned, kalib: kal } });
  assert.equal(aus.model.recovery.spread, s.model.recovery.spread);
  assert.equal(mitKalibrierung(s), s);
  assert.equal(wesentlichAnders(kal, kal), false);
  assert.equal(wesentlichAnders(kal, { ...kal, strain: { genug: true, k: 250 } }), true);
});

test('Nach dem Abgleich passt die Recovery deutlich besser zum Gefühl', () => {
  const { rows, settings } = nutzer({ gefuehl: 1.1 });
  const k = kalibriere(rows, { settings });
  const s2 = { ...settings, learned: { ...settings.learned, kalib: k } };
  const nachher = nutzer({ gefuehl: 1.1 }, { settings: s2 });
  const fehler = (zeilen) => {
    const z = { 1: 12, 2: 31, 3: 50, 4: 69, 5: 88 };
    const p = zeilen.filter((r) => r.kal && Number.isFinite(r.rec) && r.M1);
    return p.reduce((s, r) => s + (r.rec - z[r.M1]) ** 2, 0) / p.length;
  };
  // mittlere quadratische Abweichung mindestens ein Drittel kleiner
  assert.ok(fehler(nachher.rows) < fehler(rows) * 0.67, `${fehler(nachher.rows)} < ${fehler(rows)}`);
});

test('Pool: gelernte Werte gehen grob gerundet und nur auf Wunsch in den anonymen Beitrag', () => {
  const kal = { v: 1, recovery: { genug: true, roh: { spread: 2.37, offset: 0.13 } }, strain: { genug: true, roh: { k: 212 } }, schlaf: { genug: false } };
  assert.deepEqual(kalibBeitrag(kal), { spread: 2.25, offset: 0.1, k: 200 });
  const learned = { sport: { byId: {} }, kalib: kal };
  const c = contribution(learned, { now: NOW });
  assert.deepEqual(c.kalib, { spread: 2.25, offset: 0.1, k: 200 });
  const pool = poolModel(Array.from({ length: 6 }, (_, i) => ({ ...c, kalib: { ...c.kalib, k: 150 + i * 25 } })));
  assert.equal(pool.kalib.k, 212.5);
  assert.equal(pool.kalib.n, 6);
  // Zu wenige Beiträge: nichts zurück
  assert.equal(poolModel([c, c]).kalib, null);
});

test('Spearman', () => {
  assert.equal(spearman([1, 2, 3, 4, 5], [2, 4, 6, 8, 10]), 1);
  assert.equal(spearman([1, 2, 3, 4, 5], [5, 4, 3, 2, 1]), -1);
  assert.equal(spearman([1, 2], [1, 2]), null);
});

test('Testdaten-Paket: Demografie grob, kein Gerätename, keine Daten aus dem Kalender', async () => {
  const { testdatenPaket, demografie, geraeteKlasse } = await import('../js/model/kalibrierung.js');
  assert.equal(geraeteKlasse('iPhone von Lukas'), 'iPhone');
  assert.equal(geraeteKlasse('Amazfit Helio Strap'), 'Amazfit Helio');
  assert.equal(geraeteKlasse('Zepp'), 'Amazfit');
  assert.equal(geraeteKlasse('Lukas’ Apple Watch'), 'Apple Watch');
  const s0 = mergeSettings({ profile: { birthYear: 1993, sex: 'm', heightCm: 183, weightKg: 79.4 } });
  assert.deepEqual(demografie(s0, { quelle: 'Zepp', jetzt: new Date(2026, 11, 10) }),
    { geschlecht: 'm', alter: 30, groesse: 185, gewicht: 80, bmi: 24, geraet: 'Amazfit' });
  const { res } = nutzer({ kStrain: 250 }, { days: 60, settings: s0 });
  const paket = testdatenPaket({ results: res, settings: s0, quelle: 'iPhone von Lukas', jetzt: new Date(2026, 11, 10) });
  assert.equal(paket.format, 'formkurve-testdaten');
  assert.equal(paket.zeilen[0].i, 0);
  const text = JSON.stringify(paket);
  for (const verboten of ['Lukas', '1993', '183', '79.4']) assert.ok(!text.includes(verboten), `${verboten} darf nicht drinstehen`);
  assert.doesNotMatch(text, /\d{4}-\d\d-\d\d/, 'kein Tagesdatum, nur der Monat der Abgabe');
  // Zu wenige Antworten: nichts abgeben
  assert.equal(testdatenPaket({ results: { dates: [], days: new Map() }, settings: s0 }), null);
});

test('Testdaten gehen nur mit Zustimmung ab – dann automatisch, und Widerruf löscht', async () => {
  const { createFakeFirebase } = await import('./fake-firebase.mjs');
  const { runPool, withdrawTestdaten } = await import('../js/sync/poolsync.js');
  const { createClient } = await import('../js/sync/firebase.js');
  const fb = createFakeFirebase();
  const client = createClient(fb.cfg, { fetchImpl: fb.fetch });
  const token = (await client.signUp('test@example.org', 'gutes-passwort-1')).idToken;
  const paket = { v: 1, monat: '2026-12', demografie: { geschlecht: 'w', alter: 35, bmi: 22, geraet: 'Garmin' }, zeilen: [{ i: 0, rec: 50, M1: 3 }] };
  const kv = new Map();
  const repo = (pool) => ({ settings: { pool, learned: {} }, getKv: async (k) => kv.get(k), putKv: async (k, v) => void kv.set(k, v) });
  const ohne = await runPool({ repo: repo({ use: false, testdaten: null }), cfg: fb.cfg, token, client, testdaten: paket });
  assert.ok(!fb.dump().includes('forschung/testdaten'), 'ohne Zustimmung nichts');
  assert.equal(ohne.testdaten, undefined);
  const mit = await runPool({ repo: repo({ use: false, testdaten: true }), cfg: fb.cfg, token, client, testdaten: paket, force: true });
  assert.equal(mit.testdaten, 1);
  const zeilen = fb.dump().split('\n').filter((z) => z.includes('forschung/testdaten'));
  assert.equal(zeilen.length, 1);
  assert.ok(zeilen[0].includes('Garmin') && !zeilen[0].includes('test@example.org'));
  // Nächster Tag: ersetzt statt verdoppelt
  await runPool({ repo: repo({ use: false, testdaten: true }), cfg: fb.cfg, token, client, testdaten: paket, force: true });
  assert.equal(fb.dump().split('\n').filter((z) => z.includes('forschung/testdaten')).length, 1);
  assert.equal(await withdrawTestdaten({ repo: repo({ testdaten: false }), cfg: fb.cfg, token, client }), true);
  assert.ok(!fb.dump().includes('forschung/testdaten'));
});

test('Pool: Startwerte zuerst aus der eigenen Gruppe (Geschlecht, Jahrzehnt)', async () => {
  const { vorwerte } = await import('../js/model/kalibrierung.js');
  const c = (k, gruppe) => ({ v: 1, sports: [], nicht: [], kalib: { k, gruppe } });
  const pool = poolModel([...Array.from({ length: 5 }, () => c(150, 'w|30')), ...Array.from({ length: 5 }, () => c(350, 'm|40'))]);
  assert.equal(pool.kalibGruppen['w|30'].k, 150);
  assert.equal(pool.kalib.k, 250);
  const frau = mergeSettings({ profile: { birthYear: 1991, sex: 'w' } });
  assert.equal(vorwerte(frau, pool).k, 150);
  const ohne = mergeSettings();
  assert.equal(vorwerte(ohne, pool).k, 250);
});
