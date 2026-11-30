// Koffein über den Tag: nicht wie viel, sondern wann – und was davon zum Einschlafen noch da ist.
//
// Die Summe allein sagt wenig. 300 mg bis mittags sind etwas anderes als 150 mg um 19 Uhr.
// Darum rechnet die App mit dem **Restkoffein zum Einschlafen**: jede Dosis baut sich mit
// ihrer Halbwertszeit ab (etwa 5 h bei Erwachsenen, je nach Mensch 3–7 h), und was zum
// Zeitpunkt des Einschlafens noch im Körper ist, wird aufsummiert.
//
//   Rest(t) = Σ mg_i · 2^(−(t − t_i) / T½)
//
// Das ersetzt die starre Regel „nach 17 Uhr ist spät“. Wer um 2 Uhr ins Bett geht, hat um
// 17 Uhr neun Stunden Abstand; wer um 21 Uhr schläft, nur vier. Dieselbe Tasse, ganz
// andere Wirkung – und nur der Abstand zum Einschlafen kennt den Unterschied.
//
// Was die Zahlen bedeuten, soweit die Forschung etwas hergibt:
//   * 400 mg sechs Stunden vor dem Schlafen verkürzen und zerstückeln den Schlaf messbar
//     (Drake u. a. 2013) – das entspricht etwa 175 mg Rest zum Einschlafen.
//   * Ab etwa 50 mg Rest berichten empfindliche Menschen längeres Einschlafen.
//   * Der **erste** Kaffee des Tages wirkt nicht auf diese Nacht. Sein Abstand zum
//     Aufwachen wird gemessen und in den Einsichten geprüft, aber nie bewertet:
//     dafür gibt die Forschung keinen belastbaren Effekt her.
import { isNum } from '../core/stats.js';

const HOUR = 3600000;

/** Standard-Halbwertszeit in Stunden. Rauchen beschleunigt, Pille und Schwangerschaft bremsen. */
export const HALFLIFE_H = 5;

/** Die Einträge eines Tages als Reihe { at, mg }, aufsteigend nach Zeit. */
export function timeline(entries) {
  return (entries || [])
    .filter((e) => isNum(e?.at) && isNum(e?.mg) && e.mg > 0)
    .map((e) => ({ at: e.at, mg: e.mg }))
    .sort((a, b) => a.at - b.at);
}

/** Wie viel Koffein zum Zeitpunkt `t` noch da ist. Dosen danach zählen nicht. */
export function residualAt(list, t, halfLifeH = HALFLIFE_H) {
  if (!isNum(t) || !list?.length) return null;
  let mg = 0;
  for (const x of list) {
    if (x.at > t) continue;
    mg += x.mg * 2 ** (-((t - x.at) / HOUR) / halfLifeH);
  }
  return Math.round(mg * 10) / 10;
}

/**
 * Alles Zeitliche zu einem Koffeintag.
 * `wake` ist das Aufwachen **dieses** Tages, `sleepOnset` das Einschlafen **danach**.
 * Fehlt eine der beiden Zeiten, bleiben die davon abhängigen Felder null – geraten wird nicht.
 */
export function caffeineStats({ entries, wake = null, sleepOnset = null, halfLifeH = HALFLIFE_H, lateWindowH = 6 } = {}) {
  const list = timeline(entries);
  if (!list.length) {
    return { n: 0, totalMg: 0, firstAt: null, lastAt: null, firstLatencyH: null, lastBeforeBedH: null, residualMg: null, lateMg: null, spanH: null, halfLifeH };
  }
  const total = list.reduce((s, x) => s + x.mg, 0);
  const firstAt = list[0].at;
  const lastAt = list[list.length - 1].at;
  const istVorBett = (t) => !isNum(sleepOnset) || t <= sleepOnset;
  const lateMg = isNum(sleepOnset)
    ? Math.round(list.filter((x) => istVorBett(x.at) && sleepOnset - x.at <= lateWindowH * HOUR).reduce((s, x) => s + x.mg, 0))
    : null;
  return {
    n: list.length,
    totalMg: Math.round(total),
    firstAt,
    lastAt,
    // Abstand Aufwachen → erste Dosis
    firstLatencyH: isNum(wake) ? Math.round(((firstAt - wake) / HOUR) * 10) / 10 : null,
    // Abstand letzte Dosis → Einschlafen (negativ, wenn im Bett noch getrunken wurde)
    lastBeforeBedH: isNum(sleepOnset) ? Math.round(((sleepOnset - lastAt) / HOUR) * 10) / 10 : null,
    // Rest zum Einschlafen: Dosis und Zeit in einer Zahl
    residualMg: residualAt(list, sleepOnset, halfLifeH),
    // Wie viel in den letzten Stunden vor dem Einschlafen dazukam
    lateMg,
    // Über wie viele Stunden sich der Konsum zieht
    spanH: Math.round(((lastAt - firstAt) / HOUR) * 10) / 10,
    halfLifeH,
  };
}

/**
 * Wie stark das Restkoffein zu bewerten ist: 0 = unauffällig, 1 = deutlich.
 * Zwischen `soft` und `hard` steigt es linear, darüber bleibt es bei 1.
 */
export function residualLevel(mg, { soft = 40, hard = 150 } = {}) {
  if (!isNum(mg) || mg <= soft) return 0;
  return Math.min(1, (mg - soft) / Math.max(1, hard - soft));
}

const uhr = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const std = (h) => `${h.toFixed(1).replace('.', ',')} h`;

/** Ein Satz, der die Zahlen erklärt – für Karten und Begründungen. */
export function caffeineText(stats) {
  if (!stats || !stats.n) return null;
  const teile = [`${stats.totalMg} mg aus ${stats.n} ${stats.n === 1 ? 'Getränk' : 'Getränken'}`];
  if (isNum(stats.firstLatencyH)) {
    teile.push(stats.firstLatencyH < 0
      ? 'das erste noch vor dem Aufwachen'
      : `das erste ${std(stats.firstLatencyH)} nach dem Aufwachen`);
  }
  if (isNum(stats.lastBeforeBedH)) {
    teile.push(stats.lastBeforeBedH < 0
      ? `das letzte ${std(-stats.lastBeforeBedH)} nach dem Einschlafen (${uhr(stats.lastAt)})`
      : `das letzte ${std(stats.lastBeforeBedH)} vor dem Einschlafen (${uhr(stats.lastAt)})`);
  } else if (isNum(stats.lastAt)) {
    teile.push(`das letzte um ${uhr(stats.lastAt)}`);
  }
  if (isNum(stats.residualMg)) teile.push(`zum Einschlafen noch etwa ${Math.round(stats.residualMg)} mg im Körper`);
  return `${teile.join(', ')}.`;
}
