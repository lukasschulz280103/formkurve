// Tageslast: was der Tag das Herz-Kreislauf-System gekostet hat.
//
// Bis 0.17 zählte nur, was in einer Pulszone lag. Zone 1 beginnt nach Karvonen bei
// 50 % der Herzfrequenzreserve – bei Ruhepuls 45 und Maximalpuls 190 also erst bei
// **117 bpm**. Ein Reisetag mit acht Stunden zwischen 90 und 110 bpm ergab damit
// exakt null. Das war falsch: anstrengend ist auch, was keine Zone erreicht.
//
// Jetzt zählt jeder Schlag über einer Ruheschwelle, exponentiell gewichtet
// (Banister-TRIMP, angepasst):
//
//   x      = (HR − Ruhepuls) / (Maximalpuls − Ruhepuls)   Anteil der Herzfrequenzreserve
//   über   = max(0, x − x0)                                x0 ≈ ruhiges Sitzen
//   Last/min = über · e^(b · über)                         b = 1,92 (m) / 1,67 (w)
//
// Beispiel mit Ruhepuls 45 und Maximalpuls 190:
//
//   75 bpm (sitzen)   0,03 je Minute  →  16 h ergeben etwa 30
//  100 bpm (unterwegs) 0,29 je Minute  →   1 h ergibt etwa 17
//  150 bpm (laufen)    1,53 je Minute  →   1 h ergibt etwa 92
//
// Ein Reisetag kommt so auf 120 bis 200, ein ruhiger Tag auf 30 bis 60, ein harter
// Trainingstag auf 300 und mehr. Die Zonenminuten bleiben daneben bestehen: sie sind
// die richtige Sprache für ein einzelnes Training (Grundlage, Schwelle, maximal).
//
// Fehlt Puls für einen Teil des Tages, wird für **nur diese Lücken** aus den Schritten
// geschätzt – getrennt ausgewiesen, damit sichtbar bleibt, was gemessen und was
// gerechnet ist.
import { isNum } from '../core/stats.js';

const MIN = 60000;

/** Ab diesem Anteil der Herzfrequenzreserve zählt es; darunter ist es Ruhe. */
export const REST_FRACTION = 0.18;
/** Exponent nach Banister: Männer 1,92, Frauen 1,67. */
export const B_MALE = 1.92;
export const B_FEMALE = 1.67;

export const bOf = (sex) => (sex === 'w' ? B_FEMALE : B_MALE);

/** Last je Minute bei einem Puls. */
export function loadPerMinute(hr, { rhr, hrMax, x0 = REST_FRACTION, b = B_MALE } = {}) {
  if (!isNum(hr) || !isNum(rhr) || !isNum(hrMax) || hrMax <= rhr) return 0;
  const x = (hr - rhr) / (hrMax - rhr);
  const über = Math.max(0, x - x0);
  if (über <= 0) return 0;
  return über * Math.exp(b * über);
}

/**
 * Last aus einer Pulsreihe. Ein Messwert gilt bis zum nächsten, höchstens `gapCapMin`
 * Minuten – Lücken sind keine Belastung.
 * Gibt zusätzlich zurück, welche Minuten überhaupt abgedeckt waren.
 */
export function hrLoad(t, e, v, { rhr, hrMax, gapCapMin = 10, x0 = REST_FRACTION, b = B_MALE } = {}) {
  const cap = gapCapMin * MIN;
  let load = 0;
  let covered = 0;
  const spans = [];
  for (let i = 0; i < t.length; i++) {
    let dur;
    if (e[i] - t[i] >= 30000) dur = Math.min(e[i] - t[i], cap);
    else if (i + 1 < t.length) dur = Math.min(Math.max(0, t[i + 1] - t[i]), cap);
    else dur = Math.min(MIN, cap);
    const min = dur / MIN;
    load += loadPerMinute(v[i], { rhr, hrMax, x0, b }) * min;
    covered += min;
    spans.push([t[i], t[i] + dur]);
  }
  return { load, coveredMin: covered, spans };
}

/**
 * Schätzung für Zeiträume ohne Puls: 1000 Schritte entsprechen etwa zehn Minuten
 * zügigem Gehen. Das ist grob und wird deshalb getrennt ausgewiesen.
 */
export const STEP_LOAD_PER_1000 = 3;

/** Minuten, die von den Pulsspannen nicht abgedeckt sind. */
export function uncoveredSteps(stepBucket, spans) {
  if (!stepBucket?.t?.length) return 0;
  let steps = 0;
  for (let i = 0; i < stepBucket.t.length; i++) {
    const a = stepBucket.t[i];
    const bEnd = stepBucket.e?.[i] ?? a;
    const mitte = a + (bEnd - a) / 2;
    const drin = spans.some(([s, en]) => mitte >= s && mitte < en);
    if (!drin) steps += stepBucket.v[i];
  }
  return steps;
}

/**
 * Die Tageslast mit allem, was dazugehört.
 * `hr`, `steps` sind Pakete aus dem Rohdatenindex; `workouts` dienen nur dazu,
 * als Stress markierte Abschnitte wieder abzuziehen.
 */
export function dayLoad({ hr, steps, rhr, hrMax, sex = 'm', p = {}, abzug = [] } = {}) {
  const opts = {
    rhr,
    hrMax,
    gapCapMin: p.gapCapMin ?? 10,
    x0: isNum(p.restFraction) ? p.restFraction : REST_FRACTION,
    b: isNum(p.b) ? p.b : bOf(sex),
  };
  const out = { loadHr: 0, loadSteps: 0, load: 0, coveredMin: 0, uncoveredSteps: 0 };
  let spans = [];
  if (hr?.t?.length) {
    const r = hrLoad(hr.t, hr.e, hr.v, opts);
    out.loadHr = r.load;
    out.coveredMin = r.coveredMin;
    spans = r.spans;
  }
  if (steps?.t?.length) {
    const offen = uncoveredSteps(steps, spans);
    out.uncoveredSteps = offen;
    out.loadSteps = (offen / 1000) * (isNum(p.stepLoadPer1000) ? p.stepLoadPer1000 : STEP_LOAD_PER_1000);
  }
  // Als Stress markierte Einheiten zählen nicht als Training
  let weg = 0;
  for (const w of abzug) if (isNum(w)) weg += w;
  out.load = Math.max(0, out.loadHr + out.loadSteps - weg);
  out.abzug = weg;
  return out;
}

/**
 * Der Verlauf über den Tag: je Fenster (Standard 5 Minuten) Puls, Last und
 * aufgelaufene Last. Damit lässt sich zeigen, wo der Tag teuer wurde.
 */
export function loadSeries({ hr, rhr, hrMax, sex = 'm', from, to, binMin = 5, p = {} } = {}) {
  if (!hr?.t?.length || !isNum(from) || !isNum(to)) return [];
  const opts = {
    rhr,
    hrMax,
    x0: isNum(p.restFraction) ? p.restFraction : REST_FRACTION,
    b: isNum(p.b) ? p.b : bOf(sex),
  };
  const cap = (p.gapCapMin ?? 10) * MIN;
  const bin = binMin * MIN;
  const n = Math.max(1, Math.ceil((to - from) / bin));
  const out = [];
  for (let i = 0; i < n; i++) out.push({ t: from + i * bin, hr: null, hrN: 0, hrSum: 0, load: 0, min: 0 });
  for (let i = 0; i < hr.t.length; i++) {
    let dur;
    if (hr.e[i] - hr.t[i] >= 30000) dur = Math.min(hr.e[i] - hr.t[i], cap);
    else if (i + 1 < hr.t.length) dur = Math.min(Math.max(0, hr.t[i + 1] - hr.t[i]), cap);
    else dur = Math.min(MIN, cap);
    const k = Math.floor((hr.t[i] - from) / bin);
    if (k < 0 || k >= n) continue;
    const b2 = out[k];
    b2.hrSum += hr.v[i];
    b2.hrN++;
    b2.load += loadPerMinute(hr.v[i], opts) * (dur / MIN);
    b2.min += dur / MIN;
  }
  let kum = 0;
  for (const b2 of out) {
    b2.hr = b2.hrN ? Math.round(b2.hrSum / b2.hrN) : null;
    kum += b2.load;
    b2.kum = Math.round(kum * 10) / 10;
    b2.load = Math.round(b2.load * 100) / 100;
    delete b2.hrSum;
  }
  return out;
}
