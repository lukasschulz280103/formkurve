// Stresslevel über den Tag – aus Puls, HRV und Bewegung.
//
// Die Idee ist dieselbe wie bei den Armbändern, die so etwas anzeigen: ein erhöhter Puls
// bedeutet nur dann Anspannung, wenn er **nicht** vom Gehen oder Training kommt. Deshalb
// braucht die Rechnung drei Dinge:
//
//   1. **Puls über Ruhe.** Anteil der Herzfrequenzreserve, also (HR − Ruhepuls) /
//      (Maximalpuls − Ruhepuls). Das ist der Hauptbeitrag.
//   2. **Bewegung.** Schritte im selben Fenster. Wer geht, hat einen höheren Puls, ohne
//      gestresst zu sein – die Bewegung wird abgezogen, bei Training bleibt nichts übrig.
//   3. **HRV**, wenn für das Fenster welche vorliegt: liegt sie unter deinem nächtlichen
//      Normalwert, zählt das als zusätzliche Anspannung. Viele Bänder messen tagsüber
//      kaum HRV; fehlt sie, trägt sie auch nichts bei, statt geraten zu werden.
//
// Herauskommt eine Zahl von 0 bis 100 und daraus vier Stufen (ruhig, leicht, erhöht,
// hoch). Das ist **keine** Messung von Cortisol oder Psyche, sondern eine Beschreibung
// des autonomen Zustands: Puls hoch ohne Bewegung, HRV niedrig.
import { isNum, mean } from '../core/stats.js';

const MIN = 60000;

export const STRESS_P = {
  binMin: 5, // Fensterbreite
  hrWeight: 75, // Punkte, wenn der Puls ohne Bewegung voll im Anspannungsbereich liegt
  hrvWeight: 35, // Punkte bei deutlich eingebrochener HRV
  moveDamp: 1.1, // wie stark Bewegung den Pulsanteil herausrechnet
  moveFull: 60, // Schritte je Minute, ab denen der Puls ganz der Bewegung zugerechnet wird
  // Bezug ist nicht der nächtliche Ruhepuls, sondern die **Tagesruhe**: der Puls in den
  // ruhigen Minuten dieses Tages. 60 bpm im Sitzen sind bei dem einen Anspannung, bei
  // dem anderen Normalzustand.
  restQuantile: 0.1, // so wird die Tagesruhe aus den ruhigen Fenstern bestimmt
  restOverNight: 12, // Notwert, falls es keine ruhigen Fenster gibt: Ruhepuls + x
  quietSpm: 2, // bis so vielen Schritten je Minute gilt ein Fenster als ruhig
  // Anteil der verbleibenden Reserve, ab dem es „voll“ zählt. Ohne Bewegung geht der
  // Puls selten über ein Viertel der Reserve – darüber wäre die Skala tot.
  fullAt: 0.55,
  hrvDropZ: -1.5, // HRV so weit unter dem Normalwert gilt als voller Beitrag
};

export const LEVELS = [
  { ab: 66, id: 'hoch', label: 'hoch', stufe: 3 },
  { ab: 40, id: 'erhoeht', label: 'erhöht', stufe: 2 },
  { ab: 20, id: 'leicht', label: 'leicht', stufe: 1 },
  { ab: 0, id: 'ruhig', label: 'ruhig', stufe: 0 },
];

export const levelOf = (score) => (isNum(score) ? LEVELS.find((l) => score >= l.ab) : null);

/**
 * Stress eines einzelnen Fensters.
 * `spm` sind Schritte je Minute im Fenster, `hrvZ` die HRV gegenüber dem eigenen
 * Normalwert (negativ = niedriger als sonst).
 */
export function stressPoint({ hr, spm = null, hrvZ = null, rest, hrMax, p = STRESS_P }) {
  if (!isNum(hr) || !isNum(rest) || !isNum(hrMax) || hrMax <= rest) return null;
  // Anteil der Reserve über der Tagesruhe
  const x = Math.max(0, (hr - rest) / (hrMax - rest));
  // Bewegung erklärt einen Teil des Pulses: wer geht, ist nicht angespannt
  const bewegung = isNum(spm) ? Math.min(1, (spm / p.moveFull) * p.moveDamp) : 0;
  const ruhig = x * (1 - bewegung);
  const anteil = Math.min(1, ruhig / p.fullAt);
  // Ohne HRV trägt der Puls die ganze Skala; mit HRV teilen sich beide. So bleibt die
  // Zahl vergleichbar, egal ob das Band tagsüber HRV misst oder nicht.
  const hatHrv = isNum(hrvZ);
  const wHr = hatHrv ? p.hrWeight : p.hrWeight + p.hrvWeight;
  let score = anteil * wHr;
  if (hatHrv && hrvZ < 0) score += Math.min(1, hrvZ / p.hrvDropZ) * p.hrvWeight;
  return {
    score: Math.round(Math.max(0, Math.min(100, score))),
    hrPart: Math.round(anteil * wHr),
    movePart: Math.round(bewegung * 100),
    mitHrv: hatHrv,
  };
}

/** Die Tagesruhe: der Puls in den ruhigen Minuten dieses Tages. */
export function restingDayHr(bins, p = STRESS_P) {
  const ruhig = bins.filter((b) => isNum(b.hr) && !b.sport && (b.spm ?? 0) <= p.quietSpm).map((b) => b.hr).sort((a, b) => a - b);
  if (!ruhig.length) return null;
  return ruhig[Math.floor(p.restQuantile * (ruhig.length - 1))];
}

/**
 * Der Stressverlauf eines Tages in Fenstern von `binMin` Minuten.
 * Schlafzeiten werden ausgelassen – im Schlaf ist ein hoher Puls kein Stress im
 * gemeinten Sinn. Ein Durchgang je Reihe, damit auch ein Jahr schnell bleibt.
 */
export function stressSeries({ hr, steps, hrv = null, rhr, hrMax, from, to, sleepWindow = null, workouts = null, baseHrv = null, rest = null, p = STRESS_P }) {
  if (!hr?.t?.length || !isNum(from) || !isNum(to)) return [];
  const bin = p.binMin * MIN;
  const n = Math.max(1, Math.ceil((to - from) / bin));
  const idx = (t) => Math.floor((t - from) / bin);
  const hrSum = new Float64Array(n);
  const hrN = new Float64Array(n);
  const stepSum = new Float64Array(n);
  const hrvSum = new Float64Array(n);
  const hrvN = new Float64Array(n);
  for (let i = 0; i < hr.t.length; i++) {
    const k = idx(hr.t[i]);
    if (k < 0 || k >= n) continue;
    hrSum[k] += hr.v[i];
    hrN[k]++;
  }
  if (steps?.t?.length) {
    for (let i = 0; i < steps.t.length; i++) {
      // Ein Schrittpaket kann mehrere Fenster überdecken; verteilt wird nach Zeitanteil
      const a = steps.t[i];
      const b2 = steps.e?.[i] ?? a;
      const k0 = Math.max(0, idx(a));
      const k1 = Math.min(n - 1, idx(Math.max(a, b2 - 1)));
      const spanne = Math.max(1, k1 - k0 + 1);
      for (let k = k0; k <= k1; k++) stepSum[k] += steps.v[i] / spanne;
    }
  }
  if (hrv?.t?.length) {
    for (let i = 0; i < hrv.t.length; i++) {
      const k = idx(hrv.t[i]);
      if (k < 0 || k >= n || !(hrv.v[i] > 0)) continue;
      hrvSum[k] += Math.log(hrv.v[i]);
      hrvN[k]++;
    }
  }
  // Erst die Fenster sammeln, dann daraus die Tagesruhe bestimmen
  // Bekannte Trainings: ein hoher Puls im Training ist Belastung, nicht Anspannung.
  // Die Schrittdämpfung allein reicht dafür nicht – Radfahren und Rudern machen kaum
  // Schritte. Deshalb zählen Fenster innerhalb einer Einheit als Sport.
  const einheiten = [];
  for (const w of workouts || []) {
    const a = isNum(w?.t) ? w.t : (Array.isArray(w) ? w[0] : null);
    const b2 = isNum(w?.e) ? w.e : (Array.isArray(w) ? w[1] : null);
    if (isNum(a) && isNum(b2) && b2 > a) einheiten.push([a, b2]);
  }
  const imSport = (von) => einheiten.some(([a, b2]) => von + bin > a && von < b2);

  const bins = [];
  const hatBase = isNum(baseHrv?.median) && baseHrv.median > 0 && isNum(baseHrv.mad) && baseHrv.mad > 0;
  for (let k = 0; k < n; k++) {
    if (!hrN[k]) continue;
    const von = from + k * bin;
    if (sleepWindow && von >= sleepWindow[0] && von + bin <= sleepWindow[1]) continue;
    bins.push({
      t: von,
      hr: hrSum[k] / hrN[k],
      spm: stepSum[k] ? stepSum[k] / p.binMin : 0,
      hrvZ: hatBase && hrvN[k] ? (hrvSum[k] / hrvN[k] - Math.log(baseHrv.median)) / baseHrv.mad : null,
      sport: imSport(von),
    });
  }
  const ruhe = isNum(rest) ? rest : (restingDayHr(bins, p) ?? (isNum(rhr) ? rhr + p.restOverNight : null));
  if (!isNum(ruhe)) return [];
  const out = [];
  for (const b of bins) {
    const s = stressPoint({ hr: b.hr, spm: b.spm, hrvZ: b.hrvZ, rest: ruhe, hrMax, p });
    if (!s) continue;
    if (b.sport) {
      s.score = 0;
      s.hrPart = 0;
      s.movePart = 100;
    }
    out.push({ t: b.t, hr: Math.round(b.hr), spm: Math.round(b.spm), hrvZ: b.hrvZ, rest: ruhe, sport: b.sport, ...s });
  }
  return out;
}

/** Tageswerte aus dem Verlauf: Mittel, Spitze, Zeit in den Stufen. */
export function stressSummary(series, p = STRESS_P) {
  if (!series?.length) return null;
  const scores = series.map((x) => x.score);
  const minuten = p.binMin;
  const inStufe = { ruhig: 0, leicht: 0, erhoeht: 0, hoch: 0 };
  for (const s of series) inStufe[levelOf(s.score).id] += minuten;
  const spitze = series.reduce((a, b) => (b.score > a.score ? b : a));
  const m = Math.round(mean(scores));
  return {
    rest: series[0]?.rest ?? null,
    mean: m,
    level: levelOf(m).id,
    levelLabel: levelOf(m).label,
    stufe: levelOf(m).stufe,
    max: spitze.score,
    maxAt: spitze.t,
    minutes: inStufe,
    coverageMin: series.length * minuten,
    n: series.length,
  };
}

/** Ein Satz dazu, was der Tag war. */
export function stressText(sum) {
  if (!sum) return null;
  const hoch = sum.minutes.hoch + sum.minutes.erhoeht;
  const std = (m) => (m >= 60 ? `${(m / 60).toFixed(1).replace('.', ',')} h` : `${m} min`);
  if (!hoch) return `Der Tag lief ruhig: im Mittel ${sum.mean} von 100, keine Phase über „leicht“.`;
  return `Im Mittel ${sum.mean} von 100, ${std(hoch)} erhöht oder hoch, Spitze ${sum.max} um ${new Date(sum.maxAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}.`;
}
