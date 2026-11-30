import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sleepNeedParts, calmScore, sleepScore } from '../js/model/scores.js';
import { lifestyleAdjust, nightDisturbances, explainNight } from '../js/model/lifestyle.js';
import { mergeSettings } from '../js/core/config.js';

const S = mergeSettings();
const M = S.model;
const near = (a, b, t = 1e-9) => assert.ok(Math.abs(a - b) < t, `${a} != ${b}`);

test('Schlafbedarf steigt nach zwei kurzen Nächten mit Party', () => {
  const ruhig = sleepNeedParts({ base: 8, strainPrev: 20, strainPrev2: 20, recoveries: [70, 72], debtsH: [0, 0, 0] }, M.sleep);
  near(ruhig.need, 8);
  // Zwei Nächte mit je 2 h Fehlbetrag, harter Vortag, schwache Erholung
  const party = sleepNeedParts({ base: 8, strainPrev: 75, strainPrev2: 70, recoveries: [32, 38], debtsH: [2, 2, 0] }, M.sleep);
  assert.ok(party.need > ruhig.need + 1.3, `Bedarf nur ${party.need}`);
  assert.ok(party.parts.debt > 0.9 && party.parts.strain > 0.3 && party.parts.recovery > 0.1);
  // Jeder Anteil einzeln nachvollziehbar und zusammen so groß wie der Mehrbedarf
  near(party.parts.base + party.parts.debt + party.parts.strain + party.parts.recovery + party.parts.nap, party.need, 1e-9);
});

test('Schlafbedarf: jeder Teil wirkt für sich', () => {
  const basis = { base: 8, strainPrev: null, strainPrev2: null, recoveries: [], debtsH: [] };
  near(sleepNeedParts(basis, M.sleep).need, 8);
  // Nur schwache Erholung: 55 − 30 Punkte × 0,012 h
  near(sleepNeedParts({ ...basis, recoveries: [30, 30] }, M.sleep).need, 8 + 25 * 0.012);
  // Der vorletzte Tag zählt zur Hälfte
  near(sleepNeedParts({ ...basis, strainPrev2: 80 }, M.sleep).need, 8 + 0.5 * 40 * 0.01);
  // Nur die ersten beiden Nächte zählen für die Erholung
  near(sleepNeedParts({ ...basis, recoveries: [55, 55, 10] }, M.sleep).need, 8);
  // Mittagsschlaf senkt den Bedarf, die Deckelung bleibt
  const viel = sleepNeedParts({ base: 8, strainPrev: 100, strainPrev2: 100, recoveries: [0, 0], debtsH: [9, 9, 9], napMinPrev: 60 }, M.sleep);
  near(viel.need, 8 + M.sleep.extraCap - 1);
});

test('Nächtliche Ruhe senkt den Schlaf-Score einer unruhigen Nacht', () => {
  // HRV weit unter, Puls weit über der Baseline
  near(calmScore({ hrv: -1.5, rhr: 1.5 }, M.sleep), 0);
  near(calmScore({ hrv: 1.0, rhr: -1.0 }, M.sleep), 100);
  assert.equal(calmScore({}, M.sleep), null, 'ohne Baseline kein Anteil');
  const gleich = { asleepMin: 480, needH: 8, efficiency: 0.95, restorativePct: 0.45, regularity: 100 };
  const ruhig = sleepScore({ ...gleich, calm: 100 }, M.sleep).score;
  const unruhig = sleepScore({ ...gleich, calm: 0 }, M.sleep).score;
  assert.ok(ruhig - unruhig > 10, `Unterschied nur ${ruhig - unruhig}`);
  // Ohne Baseline bleibt der Score wie früher: die anderen Anteile werden neu gewichtet
  near(sleepScore(gleich, M.sleep).score, ruhig);
});

test('Logbuch verschiebt die Tagesform, immer mit Begründung', () => {
  const leer = lifestyleAdjust({ day: {}, prev: {}, settings: S });
  assert.deepEqual(leer, { delta: 0, reasons: [] });
  // Alkohol zählt für die Nacht danach: der Abendcheck von gestern, nicht der von heute
  const alk = lifestyleAdjust({ day: {}, prev: { answers: { A3: true, X1: 4 } }, settings: S });
  assert.equal(alk.delta, -S.model.form.lifestyle.alcoholCap, 'je Getränk mehr, aber gedeckelt');
  assert.equal(lifestyleAdjust({ day: {}, prev: { answers: { A3: true, X1: 1 } }, settings: S }).delta, -S.model.form.lifestyle.alcohol);
  // Was heute Abend getrunken wird, kostet erst morgen etwas
  assert.deepEqual(lifestyleAdjust({ day: { answers: { A3: true, X1: 7 } }, prev: {}, settings: S }).reasons, []);
  // Ein „nein“ von heute darf das „ja“ von gestern nicht verdecken
  const gestern = lifestyleAdjust({ day: { answers: { A3: false } }, prev: { answers: { A3: true, X1: 7 } }, settings: S });
  assert.equal(gestern.reasons[0]?.id, 'alkohol');
  assert.match(alk.reasons[0].text, /4 Getränke/);
  // Wenig getrunken und spätes Koffein am Vortag. Ohne bekannte Einschlafzeit gilt die
  // alte Regel „nach lateHour“ – mit Einschlafzeit rechnet die App das Restkoffein.
  const prev = { journal: { waterMl: 900, waterComplete: true, caffeineMg: 450, caffeineLastAt: new Date('2026-11-05T21:30:00').getTime() } };
  const mix = lifestyleAdjust({ day: {}, prev, settings: S });
  assert.deepEqual(mix.reasons.map((r) => r.id).sort(), ['koffein', 'koffein-spaet', 'wasser']);
  assert.equal(mix.delta, -5);
  // Deckelung greift
  const viel = lifestyleAdjust({ day: {}, prev: { ...prev, answers: { A3: true, X1: 10 } }, settings: S });
  assert.equal(viel.delta, -S.model.form.lifestyle.cap);
  // Trinkziel erreicht gibt einen kleinen Bonus
  const gut = lifestyleAdjust({ day: {}, prev: { answers: { A3: false }, journal: { waterMl: 2000 } }, settings: S });
  assert.equal(gut.delta, S.model.form.lifestyle.bonus);
  // Abschaltbar
  const aus = mergeSettings({ model: { form: { lifestyle: { on: false } } } });
  assert.equal(lifestyleAdjust({ day: {}, prev: { ...prev, answers: { A3: true } }, settings: aus }).delta, 0);
});

test('Störfaktoren erklären auffällige Nachtwerte', () => {
  const nacht = { z: { rhr: 2.1, hrv: -1.8 } };
  const e = explainNight(nacht, { strain: 30, answers: { A3: true } }, S);
  assert.deepEqual(e.odd.map((o) => o.label), ['Ruhepuls', 'HRV']);
  assert.equal(e.causes.length, 1);
  assert.match(e.causes[0].text, /5 bis 10 bpm/);
  assert.equal(e.strong, true);
  // Ohne Auffälligkeit keine Erklärung, auch wenn Alkohol im Spiel war
  assert.deepEqual(explainNight({ z: { rhr: 0.2, hrv: 0.1 } }, { answers: { A3: true } }, S).causes, []);
  // Hartes Training und spätes Koffein werden erkannt
  const d2 = nightDisturbances({ z: {} }, { strain: 85, journal: { caffeineLastAt: new Date('2026-11-05T22:00:00').getTime() } }, S);
  assert.deepEqual(d2.map((x) => x.id), ['training', 'koffein']);
  assert.match(d2[0].text, /Strain 85/);
  // Eine sehr kurze Nacht erklärt sich selbst
  assert.ok(nightDisturbances({ sleep: { asleepMin: 250 } }, {}, S).some((x) => x.id === 'kurz'));
});

test('Die Pipeline rechnet Logbuch und Erholung mit', async () => {
  const { computeAll } = await import('../js/model/pipeline.js');
  const { RawIndex, groupSamples, mergeBucket } = await import('../js/data/rawindex.js');
  const { addDays } = await import('../js/core/time.js');
  const today = '2026-11-06';
  const samples = [];
  for (let i = 40; i >= 0; i--) {
    const d = addDays(today, -i);
    const wake = new Date(`${d}T07:00:00`).getTime();
    const onset = wake - 8 * 3600000;
    samples.push({ type: 'sleep', t: onset, e: wake, v: 1, src: 'Zepp' });
    samples.push({ type: 'hrv', t: onset + 2 * 3600000, e: onset + 2 * 3600000, v: 70, src: 'Zepp' });
    for (let k = 0; k < 48; k++) {
      const t = onset + k * 600000;
      samples.push({ type: 'hr', t, e: t, v: 50 + (k % 4), src: 'Zepp' });
    }
  }
  const buckets = [];
  for (const [key, list] of groupSamples(samples)) {
    const [type, date, src] = key.split('|');
    const m = mergeBucket(null, list);
    buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
  }
  const index = new RawIndex(buckets);
  const run = (survey) => computeAll({ index, workouts: [], survey, journal: new Map(), context: new Map(), settings: S, today });
  const ohne = run(new Map());
  const mit = run(new Map([[addDays(today, -1), { a: { A3: true, X1: 3 }, ts: {}, backfilled: {} }]]));
  const a = ohne.days.get(today);
  const b = mit.days.get(today);
  assert.ok(a.form > 0, 'Tagesform vorhanden');
  assert.ok(b.form < a.form, `mit Alkohol ${b.form} statt ${a.form}`);
  assert.deepEqual(b.lifestyle.reasons.map((r) => r.id), ['alkohol']);
  assert.ok(isFinite(a.sleepNeedParts.base));
  assert.ok(a.sleepParts.calm != null, 'nächtliche Ruhe wird berechnet');
});


// ---------- Koffein mit Uhrzeiten ----------

test('Restkoffein zum Einschlafen ersetzt die starre Stundenregel', async () => {
  const { caffeineStats, residualAt, residualLevel } = await import('../js/model/caffeine.js');
  const T = (h, m = 0) => new Date(2026, 10, 5, h, m).getTime();
  const schlaf = T(23, 30);

  // Dieselbe Menge, zwei Zeiten: 180 mg um 9 Uhr sind beim Einschlafen weg,
  // 180 mg um 20 Uhr noch deutlich da.
  const frueh = caffeineStats({ entries: [{ at: T(7, 0), mg: 90 }, { at: T(9, 0), mg: 90 }], wake: T(6, 30), sleepOnset: schlaf });
  const spaet = caffeineStats({ entries: [{ at: T(18, 0), mg: 90 }, { at: T(20, 0), mg: 90 }], wake: T(6, 30), sleepOnset: schlaf });
  assert.equal(frueh.totalMg, spaet.totalMg, 'gleiche Menge');
  assert.ok(spaet.residualMg > frueh.residualMg * 4, `${spaet.residualMg} gegen ${frueh.residualMg} mg`);
  assert.ok(frueh.residualMg < 25 && spaet.residualMg > 90, `${frueh.residualMg} / ${spaet.residualMg} mg`);
  assert.equal(residualLevel(frueh.residualMg, { soft: 40, hard: 150 }), 0, 'frühes Koffein kostet nichts');
  assert.ok(residualLevel(spaet.residualMg, { soft: 40, hard: 150 }) > 0.2);

  // Halbwertszeit: nach 5 h ist die Hälfte da, nach 10 h ein Viertel
  assert.equal(residualAt([{ at: T(12, 0), mg: 100 }], T(17, 0), 5), 50);
  assert.equal(residualAt([{ at: T(12, 0), mg: 100 }], T(22, 0), 5), 25);
  // Eine Dosis nach dem Zeitpunkt zählt nicht
  assert.equal(residualAt([{ at: T(23, 0), mg: 100 }], T(22, 0), 5), 0);

  // Abstände
  assert.equal(spaet.firstLatencyH, 11.5, 'erste Dosis 11,5 h nach dem Aufwachen');
  assert.equal(frueh.firstLatencyH, 0.5, 'früh: eine halbe Stunde nach dem Aufwachen');
  assert.equal(spaet.lastBeforeBedH, 3.5);
  assert.equal(spaet.lateMg, 180, 'beide Dosen liegen in den 6 h vor dem Schlafen');
  assert.equal(frueh.lateMg, 0);
});

test('Dieselbe Tasse, zwei Schlafenszeiten: nur der Abstand entscheidet', async () => {
  const { caffeineStats } = await import('../js/model/caffeine.js');
  const T = (h, m = 0) => new Date(2026, 10, 5, h, m).getTime();
  const tasse = [{ at: T(17, 0), mg: 160 }];
  const frueherSchlaf = caffeineStats({ entries: tasse, sleepOnset: T(21, 30) });
  const spaeterSchlaf = caffeineStats({ entries: tasse, sleepOnset: new Date(2026, 10, 6, 2, 0).getTime() });
  assert.ok(frueherSchlaf.residualMg > spaeterSchlaf.residualMg * 1.8,
    `21:30 ins Bett ${frueherSchlaf.residualMg} mg, 2 Uhr ${spaeterSchlaf.residualMg} mg`);
  // Die alte Regel „nach 17 Uhr ist spät“ hätte beide gleich bestraft
});

test('Das Restkoffein landet mit Begründung in der Tagesform', () => {
  const T = (h, m = 0) => new Date(2026, 10, 5, h, m).getTime();
  const day = {
    caffeinePrev: { residualMg: 120, lastBeforeBedH: 2.5, halfLifeH: 5, n: 2, totalMg: 180 },
  };
  const r = lifestyleAdjust({ day, prev: { journal: {} }, settings: S });
  const k = r.reasons.find((x) => x.id === 'koffein-spaet');
  assert.ok(k, 'Grund vorhanden');
  assert.match(k.text, /2,5 h vor dem Einschlafen/);
  assert.match(k.text, /120 mg/);
  // Wenig Rest kostet nichts
  const wenig = lifestyleAdjust({ day: { caffeinePrev: { residualMg: 12, lastBeforeBedH: 11, halfLifeH: 5, n: 1 } }, prev: { journal: {} }, settings: S });
  assert.deepEqual(wenig.reasons, []);
  // Mit Restkoffein zählt die Stundenregel nicht mehr doppelt
  const beides = lifestyleAdjust({
    day,
    prev: { journal: { caffeineLastAt: T(22, 0) } },
    settings: S,
  });
  assert.equal(beides.reasons.filter((x) => x.id === 'koffein-spaet').length, 1);
  void T;
});

test('Ein angefangener Trink-Tag zählt als Lücke, nicht als zu wenig', () => {
  const S = mergeSettings();
  // Ein Glas morgens, danach nichts mehr eingetragen: kein Abzug
  const offen = lifestyleAdjust({ day: {}, prev: { journal: { waterMl: 250, waterComplete: false } }, settings: S });
  assert.equal(offen.reasons.find((r) => r.id === 'wasser'), undefined, 'offener Tag gibt keinen Abzug');
  assert.equal(offen.delta, 0);
  // Derselbe Wert, aber bis abends geführt: jetzt zählt er
  const zuEnde = lifestyleAdjust({ day: {}, prev: { journal: { waterMl: 250, waterComplete: true } }, settings: S });
  assert.equal(zuEnde.reasons.find((r) => r.id === 'wasser')?.points, -S.model.form.lifestyle.water);
  // Gar nichts eingetragen bleibt wie bisher folgenlos
  const nichts = lifestyleAdjust({ day: {}, prev: { journal: { waterMl: null } }, settings: S });
  assert.equal(nichts.delta, 0);
  // Das Ziel zu erreichen gibt den Bonus auch ohne späten Eintrag
  const genug = lifestyleAdjust({ day: {}, prev: { journal: { waterMl: 2200, waterComplete: false } }, settings: S });
  assert.equal(genug.delta, S.model.form.lifestyle.bonus);
});
