// Zahlen für den Reiter „Training“: die laufende Woche gegen die WHO-Empfehlung und
// Bestwerte je Sportart. Reine Funktionen über die Liste aller Einheiten.
import { addDays, weekday } from '../core/time.js';

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** WHO: 150–300 min moderat je Woche, dazu Krafttraining an mindestens 2 Tagen. */
export const WHO = { minuten: 150, minutenOben: 300, kraftTage: 2 };

/** Montag der Woche, in der `date` liegt. */
export const montagVon = (date) => addDays(date, -((weekday(date) + 6) % 7));

/**
 * Bilanz einer Woche (Montag bis Sonntag). Als Stress markierte Einheiten zählen nicht.
 * `tage` hat sieben Einträge mit Minuten und Sportarten – für die Säulen.
 */
export function wochenBilanz(liste, heute, versatzWochen = 0) {
  const mo = addDays(montagVon(heute), versatzWochen * 7);
  const tage = Array.from({ length: 7 }, (_, i) => ({ date: addDays(mo, i), min: 0, sport: [] }));
  const kraft = new Set();
  let einheiten = 0;
  let km = 0;
  for (const w of liste) {
    if (w.stress || !w.date || w.date < mo || w.date > tage[6].date) continue;
    const tag = tage.find((t) => t.date === w.date);
    tag.min += w.durMin || 0;
    tag.sport.push(w.sport || w.kind);
    einheiten++;
    if (isNum(w.km)) km += w.km;
    if (w.kind === 'kraft' || ['kraft', 'hiit', 'crossfit'].includes(w.sport)) kraft.add(w.date);
  }
  const minuten = tage.reduce((s, t) => s + t.min, 0);
  return { montag: mo, tage, minuten, einheiten, km, kraftTage: kraft.size, anteil: Math.min(1, minuten / WHO.minuten) };
}

/** Kurzer Satz zur Belastung: aus 7 zu 28 Tagen (ACWR) und der Erholung von heute. */
export function belastungsHinweis(acwr, recovery) {
  if (isNum(recovery) && recovery < 34) return { ton: 'warn', text: 'Erholung niedrig – heute lieber locker oder Pause.' };
  if (!isNum(acwr)) return { ton: 'muted', text: 'Für die Belastungsbalance braucht es noch ein paar Wochen Daten.' };
  if (acwr > 1.5) return { ton: 'warn', text: `Deutlich mehr als sonst (${acwr.toFixed(2).replace('.', ',')}×) – Verletzungsrisiko steigt, lieber locker.` };
  if (acwr > 1.3) return { ton: 'warn', text: `Mehr als gewohnt (${acwr.toFixed(2).replace('.', ',')}×) – Intensität im Blick behalten.` };
  if (acwr < 0.8) return { ton: 'good', text: `Weniger als sonst (${acwr.toFixed(2).replace('.', ',')}×) – Luft für eine harte Einheit.` };
  return { ton: 'good', text: `Im grünen Bereich (${acwr.toFixed(2).replace('.', ',')}×)${isNum(recovery) && recovery >= 67 ? ' und gut erholt – hart trainieren passt.' : '.'}` };
}

/** Bestwerte je Sportart: längste Einheit, weiteste Strecke, schnellstes Tempo (ab 1 km). */
export function bestwerte(liste) {
  const map = new Map();
  for (const w of liste) {
    if (w.stress) continue;
    const id = w.sport || w.kind || 'andere';
    const b = map.get(id) || { id, n: 0, laengste: null, weiteste: null, schnellste: null };
    b.n++;
    if (isNum(w.durMin) && (!b.laengste || w.durMin > b.laengste.durMin)) b.laengste = w;
    if (isNum(w.km) && w.km > 0 && (!b.weiteste || w.km > b.weiteste.km)) b.weiteste = w;
    if (isNum(w.km) && w.km >= 1 && isNum(w.durMin) && w.durMin > 0) {
      const p = w.durMin / w.km;
      if (!b.schnellste || p < b.schnellste.durMin / b.schnellste.km) b.schnellste = w;
    }
    map.set(id, b);
  }
  return [...map.values()].sort((a, b) => b.n - a.n);
}
