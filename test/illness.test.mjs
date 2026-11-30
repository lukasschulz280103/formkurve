// Krankheitstage auswerten: Episoden, Fall-Kontroll-Vergleich, Gefahrenzahl, Meldung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sickDays, episodes, windowExposure, illnessAnalysis, illnessRisk, illnessRiskWarning,
  EXPOSURES, PRIORS, MIN_EPISODES, PRODROM_DAYS,
} from '../js/analysis/illness.js';
import { mergeSettings } from '../js/core/config.js';
import { addDays } from '../js/core/time.js';

const S = mergeSettings();
const krank = (symptome = ['hals']) => ({ a: { M10: symptome, M1: 2 }, ts: { morning: 1 }, backfilled: {} });
const gesund = (extra = {}) => ({ a: { M10: ['keine'], M1: 4, ...extra }, ts: { morning: 1 }, backfilled: {} });

/** Künstliche Ergebnisse: `bad` sind Tage mit schlechtem Lebensstil. */
function baue({ tage = 200, start = '2026-01-01', sick = [], bad = new Set() } = {}) {
  const dates = [];
  const days = new Map();
  const survey = new Map();
  const journal = new Map();
  const krankSet = new Set(sick);
  for (let i = 0; i < tage; i++) {
    const date = addDays(start, i);
    dates.push(date);
    const schlecht = bad.has(date);
    days.set(date, {
      date,
      sleep: { asleepMin: schlecht ? 320 : 450 },
      sleepDebtH: schlecht ? 2.6 : 0.3,
      sleepScore: schlecht ? 60 : 82,
      sleepShiftH: schlecht ? 1.8 : 0.2,
      recovery: schlecht ? 38 : 62,
      strain: schlecht ? 70 : 35,
      acwr: schlecht ? 1.5 : 1,
      steps: schlecht ? 4000 : 9000,
      z: { hrv: schlecht ? -1.1 : 0, rhr: schlecht ? 1.2 : 0 },
      caffeine: { residualMg: schlecht ? 90 : 15 },
      context: { tMin: 8 },
      answers: { A1: schlecht ? 5 : 2, A3: schlecht, A9: schlecht ? 'lt15' : 'gt60' },
      excluded: krankSet.has(date) ? 'krank' : null,
    });
    survey.set(date, krankSet.has(date) ? krank() : gesund({ A1: schlecht ? 5 : 2, A3: schlecht }));
  }
  return { results: { dates, days }, survey, journal };
}

test('Kranke Tage und Episoden', () => {
  const sick = ['2026-03-02', '2026-03-03', '2026-03-05', '2026-06-10'];
  const { results, survey } = baue({ sick });
  assert.equal(sickDays(survey).size, 4);
  const eps = episodes(survey, { dates: results.dates });
  assert.equal(eps.length, 2, 'ein Tag Lücke wird überbrückt');
  assert.equal(eps[0].start, '2026-03-02');
  assert.equal(eps[0].days, 3);
  assert.deepEqual(eps[0].symptome, ['hals']);
  assert.equal(eps[1].start, '2026-06-10');
  assert.equal(eps[1].days, 1);
});

test('Zwei Tage Lücke trennt zwei Episoden', () => {
  const { results, survey } = baue({ sick: ['2026-03-02', '2026-03-06'] });
  assert.equal(episodes(survey, { dates: results.dates }).length, 2);
});

test('Ein Fenster fasst zusammen, was in diesen Tagen stand', () => {
  const bad = new Set(['2026-02-01', '2026-02-02']);
  const { results, survey, journal } = baue({ bad });
  const w = windowExposure({ results, survey, journal, von: '2026-02-01', bis: '2026-02-05' });
  assert.equal(w.shortNights, 0.4, 'zwei von fünf Nächten unter 6 h');
  assert.ok(w.sleepH > 6 && w.sleepH < 7.5);
  assert.equal(w.sleepH_n, 5);
  assert.ok(w.stress > 2 && w.stress < 4);
});

test('Zu wenige Episoden: dann sagt die App, was fehlt', () => {
  const { results, survey, journal } = baue({ sick: ['2026-03-02'] });
  const a = illnessAnalysis({ results, survey, journal, settings: S });
  assert.equal(a.genug, false);
  assert.equal(a.episodes.length, 1);
  assert.match(a.grund, /Episode/);
  assert.deepEqual(a.factors, [], 'keine Zahlen aus einer Episode');
});

test('Mit genug Episoden findet der Vergleich die eingebaute Verbindung', () => {
  // Drei Infekte, jedem gehen fünf schlechte Tage voraus
  const sick = [];
  const bad = new Set();
  for (const start of ['2026-02-20', '2026-05-20', '2026-08-20']) {
    for (let i = 0; i < 4; i++) sick.push(addDays(start, i));
    for (let i = 1; i <= PRODROM_DAYS; i++) bad.add(addDays(start, -i));
  }
  const { results, survey, journal } = baue({ tage: 300, sick, bad });
  const a = illnessAnalysis({ results, survey, journal, settings: S });
  assert.equal(a.genug, true, a.grund || '');
  assert.equal(a.nCase, 3);
  assert.ok(a.nControl >= 20, `${a.nControl} Kontrollfenster`);

  const ids = a.factors.filter((f) => f.significant && f.ungünstig).map((f) => f.id);
  for (const muss of ['sleepH', 'sleepDebt', 'stress', 'shortNights']) {
    assert.ok(ids.includes(muss), `${muss} sollte auffallen, gefunden: ${ids.join(', ')}`);
  }
  const schlaf = a.factors.find((f) => f.id === 'sleepH');
  assert.ok(schlaf.case < schlaf.control, 'vor den Infekten kürzer geschlafen');
  assert.ok(schlaf.q <= 0.1);
  // Kontrollfenster liegen nie in der Sperrzone
  assert.ok(a.nControl * PRODROM_DAYS < results.dates.length);
});

test('Die Gefahrenzahl steigt im Vorlauf und bleibt sonst ruhig', () => {
  const sick = [];
  const bad = new Set();
  for (const start of ['2026-02-20', '2026-05-20', '2026-08-20']) {
    for (let i = 0; i < 4; i++) sick.push(addDays(start, i));
    for (let i = 1; i <= PRODROM_DAYS; i++) bad.add(addDays(start, -i));
  }
  const { results, survey, journal } = baue({ tage: 300, sick, bad });
  const a = illnessAnalysis({ results, survey, journal, settings: S });
  const vor = illnessRisk({ results, survey, journal, analysis: a, today: '2026-05-19' });
  const normal = illnessRisk({ results, survey, journal, analysis: a, today: '2026-04-10' });
  assert.equal(vor.basis, 'eigen');
  assert.ok(vor.score > 60, `im Vorlauf ${vor.score}`);
  assert.ok(normal.score < 20, `an einem ruhigen Tag ${normal.score}`);
  assert.equal(normal.level, 'ruhig');
  assert.ok(vor.parts.length >= 2);
  assert.match(vor.parts[0].text, /vor deinen Infekten/);
});

test('Ohne eigene Episoden rechnet die App mit allgemeinem Wissen – und sagt das', () => {
  const bad = new Set();
  for (let i = 0; i < 6; i++) bad.add(addDays('2026-04-01', i));
  const { results, survey, journal } = baue({ bad });
  const a = illnessAnalysis({ results, survey, journal, settings: S });
  const r = illnessRisk({ results, survey, journal, analysis: a, today: '2026-04-06' });
  assert.equal(r.basis, 'allgemein');
  assert.ok(r.score >= 38, `${r.score} bei sechs schlechten Tagen`);
  assert.ok(r.parts.some((p) => /Nächte unter 6/.test(p.label)));
  // Die Faktoren der allgemeinen Liste gibt es alle als Größe
  for (const pr of PRIORS) assert.ok(EXPOSURES.some((e) => e.id === pr.id), `${pr.id} fehlt`);
});

test('Die Meldung kommt erst bei anhaltendem Muster und nie während der Krankheit', () => {
  const bad = new Set();
  for (let i = 0; i < 8; i++) bad.add(addDays('2026-04-01', i));
  const { results, survey, journal } = baue({ bad, sick: ['2026-07-01'] });
  const a = illnessAnalysis({ results, survey, journal, settings: S });
  const ruf = (today) => illnessRiskWarning({ results, survey, journal, analysis: a, today });
  assert.equal(ruf('2026-03-20'), null, 'ruhige Zeit: keine Meldung');
  const w = ruf('2026-04-07');
  assert.ok(w, 'nach mehreren schlechten Tagen');
  assert.equal(w.id, 'infektrisiko');
  assert.match(w.title, /ungünstigem Muster/);
  assert.match(w.text, /allgemeines Wissen/);
  assert.match(w.advice, /Schlaf/);
  assert.match(w.advice, /ärztlicher Rat/);
  // Ein einzelner schlechter Tag genügt nicht
  const einTag = baue({ bad: new Set(['2026-04-01']) });
  const a2 = illnessAnalysis({ ...einTag, settings: S });
  assert.equal(illnessRiskWarning({ ...einTag, analysis: a2, today: '2026-04-01' }), null);
  // Am Krankheitstag selbst wird nicht vor Krankheit gewarnt
  const krankTag = baue({ bad: new Set(Array.from({ length: 8 }, (_, i) => addDays('2026-06-24', i))), sick: ['2026-07-01', '2026-07-02'] });
  const a3 = illnessAnalysis({ ...krankTag, settings: S });
  assert.equal(illnessRiskWarning({ ...krankTag, analysis: a3, today: '2026-07-01' }), null);
});

test('Nichts kaputt ohne Daten', () => {
  const leer = { results: { dates: [], days: new Map() }, survey: new Map(), journal: new Map() };
  const a = illnessAnalysis({ ...leer, settings: S });
  assert.equal(a.genug, false);
  assert.equal(a.grund, 'keine Daten');
  assert.equal(illnessRisk({ ...leer, analysis: a }), null);
  assert.equal(illnessRiskWarning({ ...leer, analysis: a }), null);
});

test('Die Analyse hängt in den Einsichten mit drin', async () => {
  const { computeInsights } = await import('../js/analysis/insights.js');
  const { generateDemo } = await import('../js/demo/generate.js');
  const { RawIndex, groupSamples, mergeBucket } = await import('../js/data/rawindex.js');
  const { computeAll } = await import('../js/model/pipeline.js');
  const END = '2026-11-10';
  const demo = generateDemo({ days: 200, endDate: END, nowMs: new Date(2026, 10, 10, 12, 0).getTime() });
  const buckets = [];
  for (const [key, list] of groupSamples(demo.samples)) {
    const [type, date, src] = key.split('|');
    const m = mergeBucket(null, list);
    buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
  }
  const res = computeAll({
    index: new RawIndex(buckets, S.import.sourcePriority),
    workouts: demo.workouts, survey: demo.survey, journal: demo.journal, context: demo.context, settings: S, today: END,
  });
  const ins = await computeInsights({ dates: res.dates, days: res.days, survey: demo.survey, journal: demo.journal, settings: S });
  assert.ok(ins.illness, 'die Einsichten tragen die Krankheitsauswertung');
  assert.ok(ins.illness.analysis.episodes.length >= 1, 'die Beispieldaten kennen Infekte');
  assert.ok(ins.illness.risk, 'und eine aktuelle Lage');
  assert.ok(['ruhig', 'erhoeht', 'hoch'].includes(ins.illness.risk.level));
});
