// Reisen erkennen: an einem Wechsel der Zeitzone (oder einem großen Ortssprung) – dann fragt
// die App, ob es eine Reise war und wie stark der Jetlag ist. Reisetage zählen nicht zur
// Baseline (Antwort „Reise“ im Abendcheck, Frage A12), die Zeitverschiebung steht in S11.
import { distanceKm } from './location.js';

/** Zeitzone und Abstand zu UTC (Minuten, mit Sommerzeit) dieses Geräts. */
export function zeitzoneJetzt(d = new Date()) {
  let zone = null;
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    zone = null;
  }
  return { zone, offsetMin: -d.getTimezoneOffset() };
}

/**
 * Ist zwischen zwei Ständen eine Reise wahrscheinlich? Eine Sommerzeitumstellung (gleiche
 * Zone, anderer Abstand) ist keine; ein Zonenwechsel ohne Zeitunterschied (Berlin → Paris)
 * auch nicht. Liefert `{ von, nach, diffMin }` oder null.
 */
export function zonenWechsel(alt, neu) {
  if (!alt || !neu) return null;
  if (alt.zone && neu.zone && alt.zone === neu.zone) return null;
  const diffMin = neu.offsetMin - alt.offsetMin;
  if (Math.abs(diffMin) < 60) return null;
  return { von: alt.zone, nach: neu.zone, diffMin };
}

/** Großer Ortssprung ohne Zeitzonenwechsel (z. B. Hamburg → Lissabon im Sommer ist −1 h, Hamburg → Madrid 0 h). */
export const ORTSSPRUNG_KM = 300;
export function ortsSprung(alt, neu) {
  if (!alt || !neu) return null;
  const km = distanceKm(alt, neu);
  return km >= ORTSSPRUNG_KM ? { km: Math.round(km) } : null;
}

/** Zeitverschiebung als Antwort auf S11 („Zeitzone oder Jetlag“). */
export function verschiebungsKlasse(diffMin) {
  const h = Math.abs(diffMin || 0) / 60;
  if (h < 1) return 'keine';
  return h <= 3 ? '1-3' : 'gt3';
}

/** „Berlin“ aus „Europe/Berlin“, „New York“ aus „America/New_York“. */
export function zonenName(zone) {
  if (!zone) return 'unbekannt';
  return zone.split('/').pop().replace(/_/g, ' ');
}

/** Faustregel: der Körper braucht etwa einen Tag je Stunde Zeitverschiebung, nach Osten länger. */
export function jetlagTage(diffMin) {
  const h = Math.abs(diffMin || 0) / 60;
  if (h < 2) return 0;
  return Math.round(diffMin > 0 ? h * 1.2 : h * 0.8);
}
