// Ausfüllzeit der Checks: Gewicht des Gefühls, Hinweise, Wirkung in der Erholung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { surveyTiming, subjectiveWeight, timingNote, eveningNote, TIMING } from '../js/survey/timing.js';
import { recoveryScore } from '../js/model/scores.js';
import { mergeSettings } from '../js/core/config.js';

const S = mergeSettings();
const T = (h, m = 0) => new Date(2026, 10, 5, h, m).getTime();
const wake = T(7, 0);
const rec = (morningH, morningM = 0, extra = {}) => ({
  a: { M1: 4 }, ts: { morning: T(morningH, morningM), ...(extra.ts || {}) }, backfilled: extra.backfilled || {},
});

test('Gewicht nach Abstand zum Aufwachen', () => {
  assert.equal(subjectiveWeight({ lagH: 0.1 }), TIMING.inertiaWeight, 'in der Schlafträgheit etwas weniger');
  assert.equal(subjectiveWeight({ lagH: 0.5 }), 1);
  assert.equal(subjectiveWeight({ lagH: 3 }), 1, 'bis drei Stunden volles Gewicht');
  assert.ok(subjectiveWeight({ lagH: 5 }) < 1 && subjectiveWeight({ lagH: 5 }) > TIMING.lateWeight);
  assert.equal(subjectiveWeight({ lagH: 9 }), TIMING.lateWeight, 'spät bleibt bei einem Rest');
  assert.equal(subjectiveWeight({ backfilled: true }), TIMING.backfillWeight);
  assert.equal(subjectiveWeight({ lagH: null }), 1, 'ohne Uhrzeit nicht abwerten');
  // Monoton: später heißt nie mehr Gewicht
  let vorher = 1;
  for (let h = 3; h <= 10; h += 0.5) {
    const w = subjectiveWeight({ lagH: h });
    assert.ok(w <= vorher + 1e-9, `${h} h: ${w} > ${vorher}`);
    vorher = w;
  }
});

test('Die Zeitlage eines Tages', () => {
  const t = surveyTiming({ rec: rec(7, 30, { ts: { evening: T(21, 0) } }), wake, sleepOnset: T(23, 30) });
  assert.equal(t.morningLagH, 0.5);
  assert.equal(t.eveningLeadH, 2.5);
  assert.equal(t.subjWeight, 1);
  assert.equal(t.eveningEarly, false);
  assert.equal(t.eveningAfterSleep, false);
});

test('Nachgetragen heißt: die Uhrzeit sagt nichts', () => {
  const t = surveyTiming({ rec: rec(20, 0, { backfilled: { morning: true } }), wake, sleepOnset: T(23, 0) });
  assert.equal(t.morningLagH, null, 'kein erfundener Abstand');
  assert.equal(t.morningBackfilled, true);
  assert.equal(t.subjWeight, TIMING.backfillWeight);
  assert.match(timingNote(t), /nachgetragen/);
});

test('Abendcheck am frühen Abend: was danach kam, fehlt', () => {
  const t = surveyTiming({ rec: rec(7, 20, { ts: { evening: T(17, 30) } }), wake, sleepOnset: new Date(2026, 10, 6, 1, 0).getTime() });
  assert.ok(t.eveningLeadH > 7);
  assert.equal(t.eveningEarly, true);
  assert.match(eveningNote(t), /stehen nicht in den Antworten/);
  assert.match(eveningNote(t), /Logbuch/);
});

test('Abendcheck erst nach dem Einschlafen ist Rückblick', () => {
  const t = surveyTiming({ rec: rec(7, 20, { ts: { evening: new Date(2026, 10, 6, 9, 0).getTime() } }), wake, sleepOnset: new Date(2026, 10, 6, 0, 30).getTime() });
  assert.equal(t.eveningAfterSleep, true);
  assert.equal(t.eveningLeadH, null, 'ein negativer Abstand wird nicht als Vorlauf ausgegeben');
  assert.match(eveningNote(t), /Rückblick/);
});

test('Hinweise kommen nur, wenn es etwas zu sagen gibt', () => {
  assert.equal(timingNote(surveyTiming({ rec: rec(7, 40), wake })), null, 'normale Zeit: kein Hinweis');
  assert.match(timingNote(surveyTiming({ rec: rec(7, 2), wake })), /Schlafträgheit/);
  assert.match(timingNote(surveyTiming({ rec: rec(13, 0), wake })), /halben Tag/);
  assert.equal(timingNote(null), null);
});

test('Das Gewicht wirkt in der Erholung, aber nur auf das Gefühl', () => {
  const p = S.model.recovery;
  const z = { hrv: -1.2, rhr: 1.0, sleep: -0.5, vital: 0, subj: 2.5 };
  const voll = recoveryScore({ ...z, subjW: 1 }, p);
  const schwach = recoveryScore({ ...z, subjW: 0.3 }, p);
  const ohne = recoveryScore({ ...z, subj: null }, p);
  // Ein gutes Gefühl hebt die Erholung – mit kleinem Gewicht weniger
  assert.ok(voll.score > schwach.score, `${voll.score} > ${schwach.score}`);
  assert.ok(schwach.score > ohne.score, 'aber mehr als ohne Antwort');
  assert.ok(Math.abs(voll.parts.subj) > Math.abs(schwach.parts.subj), 'der Anteil schrumpft mit');
  // Die Messwerte bleiben unberührt
  assert.ok(Math.abs(voll.parts.hrv - schwach.parts.hrv) < 3);
  // Ohne Angabe wie bisher
  assert.equal(recoveryScore(z, p).score, voll.score);
  assert.equal(recoveryScore({ ...z, subjW: 0 }, p).score, ohne.score, 'Gewicht 0 ist wie keine Antwort');
});

test('Die Pipeline setzt Gewicht und Hinweis selbst', async () => {
  const { computeAll } = await import('../js/model/pipeline.js');
  const { RawIndex, groupSamples, mergeBucket } = await import('../js/data/rawindex.js');
  const { generateDemo } = await import('../js/demo/generate.js');
  const END = '2026-11-10';
  const demo = generateDemo({ days: 40, endDate: END, nowMs: new Date(2026, 10, 10, 12, 0).getTime() });
  const buckets = [];
  for (const [key, list] of groupSamples(demo.samples)) {
    const [type, date, src] = key.split('|');
    const m = mergeBucket(null, list);
    buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
  }
  const settings = mergeSettings();
  const res = computeAll({
    index: new RawIndex(buckets, settings.import.sourcePriority),
    workouts: demo.workouts, survey: demo.survey, journal: demo.journal, context: demo.context, settings, today: END,
  });
  const mitZeit = res.dates.map((d) => res.days.get(d)).filter((d) => d.timing?.morningAt);
  assert.ok(mitZeit.length > 20, `${mitZeit.length} Tage mit Ausfüllzeit`);
  for (const d of mitZeit) {
    assert.ok(d.z.subjW >= 0 && d.z.subjW <= 1, `Gewicht ${d.z.subjW}`);
    if (d.timing.morningBackfilled) assert.equal(d.z.subjW, TIMING.backfillWeight);
  }
  // Mindestens ein Tag mit spätem Check und dadurch kleinerem Gewicht
  assert.ok(mitZeit.some((d) => d.z.subjW < 1), 'die Demo kennt auch späte Checks');
  // Koffein: die Reihe steht am Tag, der Rest gilt für die Nacht danach
  const mitKoffein = res.dates.map((d) => res.days.get(d)).filter((d) => d.caffeine?.n);
  assert.ok(mitKoffein.length > 10);
  for (const d of mitKoffein) {
    assert.ok(d.caffeine.totalMg > 0);
    if (d.caffeine.residualMg !== null) assert.ok(d.caffeine.residualMg <= d.caffeine.totalMg, 'der Rest ist nie mehr als die Dosis');
  }
  // Die Nacht kennt das Koffein des Vortags
  const nacht = res.dates.map((d) => res.days.get(d)).find((d) => d.caffeinePrev?.residualMg > 40);
  assert.ok(nacht, 'mindestens eine Nacht mit Restkoffein');
  assert.ok((nacht.lifestyle?.reasons || []).some((r) => r.id === 'koffein-spaet'), 'und sie sagt es in der Tagesform');
});

test('Abschaltbar: dann zählt das Gefühl wieder voll', async () => {
  const { computeAll } = await import('../js/model/pipeline.js');
  const { RawIndex, groupSamples, mergeBucket } = await import('../js/data/rawindex.js');
  const { generateDemo } = await import('../js/demo/generate.js');
  const END = '2026-11-10';
  const demo = generateDemo({ days: 30, endDate: END, nowMs: new Date(2026, 10, 10, 12, 0).getTime() });
  const buckets = [];
  for (const [key, list] of groupSamples(demo.samples)) {
    const [type, date, src] = key.split('|');
    const m = mergeBucket(null, list);
    buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
  }
  const aus = mergeSettings({ model: { recovery: { timing: { on: false } } } });
  const res = computeAll({
    index: new RawIndex(buckets, aus.import.sourcePriority),
    workouts: demo.workouts, survey: demo.survey, journal: demo.journal, context: demo.context, settings: aus, today: END,
  });
  for (const d of res.dates.map((x) => res.days.get(x))) assert.equal(d.z.subjW, 1);
});
