import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findSessions, predict, learn, unlearn, emptyModel, suggestedDuration, sessionKey } from '../js/model/detect.js';
import { SPORT, coarseKind, isTrainingSport, sportLabel } from '../js/model/sports.js';
import { mergeSettings } from '../js/core/config.js';
import { RawIndex, groupSamples, mergeBucket } from '../js/data/rawindex.js';

const S = mergeSettings();
const P = S.model.detect;
const DAY = '2026-11-08';
const at = (h, m = 0) => new Date(`${DAY}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime();

/** Index aus einzelnen Messwerten bauen, wie nach einem Import. */
function indexOf(samples) {
  const buckets = [];
  for (const [key, list] of groupSamples(samples)) {
    const [type, date, src] = key.split('|');
    const m = mergeBucket(null, list);
    buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
  }
  return new RawIndex(buckets);
}
/** Einen Tag mit Ruhepuls und einem Abschnitt erhöhten Pulses erzeugen. */
function tag({ from = 18, to = 19, hr = 150, ruhe = 60, stepsPerHour = 300 } = {}) {
  const s = [];
  for (let m = 0; m < 24 * 60; m += 5) {
    const t = at(0) + m * 60000;
    const h = m / 60;
    const drin = h >= from && h < to;
    s.push({ type: 'hr', t, e: t, v: drin ? hr + (m % 3) : ruhe + (m % 4), src: 'Zepp' });
  }
  for (let h = 0; h < 24; h++) {
    const t = at(h);
    s.push({ type: 'steps', t, e: t + 3600000, v: h >= from && h < to ? stepsPerHour * 20 : stepsPerHour, src: 'Zepp' });
  }
  return indexOf(s);
}


/** Ein Tag mit zwei Abschnitten: morgens und abends. */
function zweiAbschnitte({ a = { from: 8, to: 8.42, hr: 112 }, b = { from: 19, to: 19.75, hr: 155 } } = {}) {
  const s = [];
  for (let m = 0; m < 24 * 60; m += 5) {
    const t = at(0) + m * 60000;
    const h = m / 60;
    const inA = h >= a.from && h < a.to;
    const inB = h >= b.from && h < b.to;
    s.push({ type: 'hr', t, e: t, v: inA ? a.hr + (m % 3) : inB ? b.hr + (m % 3) : 58 + (m % 4), src: 'Zepp' });
  }
  return indexOf(s);
}

test('Erkennt einen längeren Abschnitt mit erhöhtem Puls', () => {
  const index = tag({ from: 18, to: 19.25, hr: 150 });
  const list = findSessions({ index, date: DAY, rhr: 60, hrMax: 190, p: P });
  assert.equal(list.length, 1);
  const x = list[0];
  assert.ok(x.durMin >= 70 && x.durMin <= 80, `Dauer ${x.durMin}`);
  assert.ok(x.avgHr >= 148 && x.avgHr <= 155);
  assert.equal(new Date(x.from).getHours(), 18);
  assert.ok(x.steps > 1000, `Schritte ${x.steps}`);
  assert.ok(x.spm > 10);
});

test('Kurze Ausschläge und bekannte Trainings fragt die App nicht ab', () => {
  // Fünf Minuten Treppensteigen sind kein Training
  const kurz = findSessions({ index: tag({ from: 18, to: 18.1 }), date: DAY, rhr: 60, hrMax: 190, p: P });
  assert.deepEqual(kurz, []);
  // Was schon als Training bekannt ist, taucht nicht als Frage auf
  const index = tag({ from: 18, to: 19.25 });
  const known = [{ from: at(18), to: at(19, 15) }];
  assert.deepEqual(findSessions({ index, date: DAY, rhr: 60, hrMax: 190, known, p: P }), []);
  // Ein Abschnitt im Schlaf zählt nicht
  const nachts = tag({ from: 2, to: 3.5 });
  const sleep = { onset: at(0), wake: at(7) };
  assert.deepEqual(findSessions({ index: nachts, date: DAY, rhr: 60, hrMax: 190, sleep, p: P }), []);
  // Wer einen hohen Ruhepuls hat, bekommt eine höhere Schwelle
  assert.deepEqual(findSessions({ index: tag({ from: 18, to: 19.25, hr: 100 }), date: DAY, rhr: 85, hrMax: 190, p: P }), []);
});

test('Der Schlüssel eines Abschnitts bleibt bei kleinen Verschiebungen gleich', () => {
  assert.equal(sessionKey(DAY, at(18)), sessionKey(DAY, at(18, 2)));
  assert.notEqual(sessionKey(DAY, at(18)), sessionKey(DAY, at(18, 20)));
});

test('Schätzung ohne Erfahrung trifft die typischen Muster', () => {
  const m = emptyModel();
  const top = (f) => predict(m, f)[0].id;
  assert.equal(top({ hr: 152, dur: 45, spm: 155, hour: 18 }), 'laufen');
  assert.equal(top({ hr: 118, dur: 65, spm: 18, hour: 18 }), 'kraft');
  assert.equal(top({ hr: 120, dur: 20, spm: 3, hour: 22.5 }), 'intim');
  assert.equal(top({ hr: 96, dur: 50, spm: 6, hour: 8 }), 'yoga');
  // Privates lässt sich aus den Vorschlägen heraushalten
  const ohne = predict(m, { hr: 120, dur: 20, spm: 3, hour: 22.5 }, { includePrivate: false });
  assert.ok(!ohne.some((x) => x.id === 'intim'));
});

test('Die Schätzung lernt aus eingetragenen Einheiten', () => {
  const f = { hr: 138, dur: 95, spm: 88, hour: 20 };
  let m = emptyModel();
  assert.notEqual(predict(m, f)[0].id, 'fussball', 'kalt trifft es noch nicht');
  for (let i = 0; i < 6; i++) m = learn(m, 'fussball', f);
  assert.equal(predict(m, f)[0].id, 'fussball');
  assert.equal(m.byId.fussball.n, 6);
  // Gelernte Werte wandern zum Eingetragenen hin
  assert.ok(Math.abs(m.byId.fussball.hr - 138) < 1);
  // Verlernen stellt den Ausgangszustand wieder her
  const zurueck = unlearn(m, 'fussball');
  assert.equal(predict(zurueck, f)[0].id, predict(emptyModel(), f)[0].id);
});

test('Die vorgeschlagene Dauer mischt Messung und Gewohnheit', () => {
  let m = emptyModel();
  assert.equal(suggestedDuration(m, 'kraft', 52), 52, 'ohne Erfahrung gilt die Messung');
  for (let i = 0; i < 4; i++) m = learn(m, 'kraft', { hr: 120, dur: 90, spm: 15, hour: 18 });
  const v = suggestedDuration(m, 'kraft', 52);
  assert.ok(v > 52 && v < 90, `Vorschlag ${v}`);
});

test('Sportarten bleiben mit der groben Klasse verträglich', () => {
  assert.equal(coarseKind('fussball'), 'team');
  assert.equal(coarseKind('laufen'), 'ausdauer');
  assert.equal(coarseKind('intim'), 'andere');
  // Alte Einträge mit grober Klasse funktionieren weiter
  assert.equal(coarseKind('kraft'), 'kraft');
  assert.equal(sportLabel('team'), 'Teamsport');
  assert.equal(sportLabel('padel'), 'Padel');
  // Was nicht als Training zählt, treibt kein Wochenpensum hoch
  assert.equal(isTrainingSport('intim'), false);
  assert.equal(isTrainingSport('gehen'), false);
  assert.equal(isTrainingSport('fussball'), true);
  // Jede Art hat Startwerte für die Erkennung
  for (const s of Object.values(SPORT)) {
    for (const k of ['hr', 'dur', 'spm', 'hour']) assert.ok(Number.isFinite(s[k]), `${s.id}.${k}`);
  }
});

// ---------- Aus „kein Sport“ lernen ----------

test('Abgelehnte Abschnitte werden Gegenbeispiele', async () => {
  const { emptyModel, learnNegative, notSportScore } = await import('../js/model/detect.js');
  const pendeln = { hr: 108, dur: 22, spm: 95, hour: 8.2 };
  let m = emptyModel();
  assert.equal(notSportScore(m, pendeln), 0, 'ohne Gegenbeispiele keine Meinung');
  m = learnNegative(m, pendeln);
  assert.equal(m.nicht.length, 1);
  assert.equal(m.nNicht, 1);
  // Derselbe Weg am nächsten Tag: sieht genauso aus
  const score1 = notSportScore(m, { hr: 110, dur: 24, spm: 92, hour: 8.0 });
  // Ein echtes Lauftraining am Abend: sieht anders aus
  const score2 = notSportScore(m, { hr: 158, dur: 45, spm: 165, hour: 19 });
  assert.ok(score1 > score2 * 3, `ähnlich ${score1.toFixed(2)} gegen anders ${score2.toFixed(2)}`);
});

test('Wenige Gegenbeispiele wiegen weniger als viele', async () => {
  const { emptyModel, learnNegative, notSportScore } = await import('../js/model/detect.js');
  const f = { hr: 105, dur: 20, spm: 90, hour: 8 };
  const eins = learnNegative(emptyModel(), f);
  let viele = emptyModel();
  for (const h of [7.5, 8, 8.5, 17.5, 18, 18.5]) viele = learnNegative(viele, { ...f, hour: h });
  assert.ok(notSportScore(viele, f) > notSportScore(eins, f));
  assert.ok(notSportScore(viele, f) > 0.9);
});

test('Fast gleiche Ablehnungen füllen das Gedächtnis nicht zu', async () => {
  const { emptyModel, learnNegative } = await import('../js/model/detect.js');
  let m = emptyModel();
  for (let i = 0; i < 30; i++) m = learnNegative(m, { hr: 105, dur: 20, spm: 90, hour: 8 });
  assert.equal(m.nicht.length, 1, 'dasselbe Muster bleibt ein Gegenbeispiel');
  assert.equal(m.nNicht, 30, 'gezählt wird trotzdem');
});

test('Nach gelernten Gegenbeispielen fragt die Erkennung nicht mehr', async () => {
  const { emptyModel, learnNegative, sessionSuggestions, silentCount } = await import('../js/model/detect.js');
  const { mergeSettings } = await import('../js/core/config.js');
  const settings = mergeSettings();
  // Ein Abschnitt am Morgen (Pendeln) und einer am Abend (Training)
  const index = zweiAbschnitte();
  const args = { index, date: DAY, rhr: 50, hrMax: 190, known: [], sleep: null, settings };
  const ohne = sessionSuggestions({ ...args, model: emptyModel() });
  assert.equal(ohne.length, 2, 'erst werden beide gefragt');

  let m = emptyModel();
  for (const h of [8, 8.1, 7.9, 8.2, 8.05, 7.95]) {
    m = learnNegative(m, { hr: 112, dur: 25, spm: ohne[0].spm ?? null, hour: h });
  }
  const danach = sessionSuggestions({ ...args, model: m });
  assert.equal(danach.length, 1, 'der Morgenabschnitt wird nicht mehr gefragt');
  assert.ok(danach[0].avgHr > 140, 'das Training schon');
  assert.equal(danach[0].stillCount, 1, 'die Karte sagt, wie viele still blieben');
  assert.equal(silentCount({ ...args, model: m }), 1);
});

test('Ein Hinweis kommt, bevor ganz geschwiegen wird', async () => {
  const { emptyModel, learnNegative, sessionSuggestions } = await import('../js/model/detect.js');
  const { mergeSettings } = await import('../js/core/config.js');
  const settings = mergeSettings();
  const index = zweiAbschnitte({ b: { from: 19, to: 19.05, hr: 60 } });
  let m = learnNegative(emptyModel(), { hr: 120, dur: 30, spm: null, hour: 9.5 });
  m = learnNegative(m, { hr: 118, dur: 28, spm: null, hour: 10.5 });
  const liste = sessionSuggestions({ index, date: DAY, rhr: 50, hrMax: 190, known: [], sleep: null, settings, model: m });
  assert.equal(liste.length, 1);
  assert.ok(liste[0].nicht > 0 && liste[0].nicht < 0.78, `Zwischenwert, ist ${liste[0].nicht}`);
});

test('Gegenbeispiele lassen sich verwerfen', async () => {
  const { emptyModel, learnNegative, forgetNegatives, notSportScore } = await import('../js/model/detect.js');
  const f = { hr: 105, dur: 20, spm: 90, hour: 8 };
  let m = emptyModel();
  for (let i = 0; i < 6; i++) m = learnNegative(m, { ...f, hour: 7 + i });
  m = forgetNegatives(m);
  assert.equal(notSportScore(m, f), 0);
  assert.equal(m.nicht.length, 0);
});
