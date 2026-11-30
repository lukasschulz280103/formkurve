// Kacheln: dieselben Karten, nur klein.
//
// Eine Kachel über die halbe Breite hat Platz für genau eine Zahl. Statt jede Karte
// umzubauen, liefert `cardSummary` je Karte den einen Wert, der sie ausmacht, und
// `Tile` zeichnet ihn. Ein Tipp öffnet die ganze Ansicht – nichts geht verloren.
import { html } from '../vendor/preact-htm.js';
import { state, navigate } from './state.js';
import { num, hours, clock } from './format.js';
import { isNum } from '../core/stats.js';
import { addDays } from '../core/time.js';
import { levelOf } from '../model/stress.js';
import { sportLabel } from '../model/sports.js';
import { CARD } from './cards.js';
import { Icon } from './icons.js';

/** Farbe nach Lage: gut, auffällig, kritisch – oder neutral. */
const ton = (v, { gut, warn }) => {
  if (!isNum(v)) return '';
  if (isNum(warn) && (warn > gut ? v >= warn : v <= warn)) return 'c-warn';
  if (isNum(gut)) return (warn > gut ? v < gut : v > gut) ? 'c-good' : '';
  return '';
};

/**
 * Der eine Wert je Karte: `{ wert, einheit, unten, ton, leer }`.
 * `leer` heißt: für diesen Tag gibt es nichts zu zeigen.
 */
export function cardSummary(id, { d, date } = {}) {
  const res = state.results;
  const tag = d || (date ? res?.days?.get(date) : null);
  const ctx = date ? state.repo?.context?.get(date) : null;
  const nacht = date ? state.repo?.context?.get(addDays(date, -1)) : null;
  const leer = { leer: true, unten: 'keine Daten' };

  switch (id) {
    case 'rings': {
      if (!isNum(tag?.recoveryScore)) return leer;
      return { wert: num(tag.recoveryScore), einheit: '', unten: 'Recovery', ton: ton(tag.recoveryScore, { gut: 66, warn: 40 }) };
    }
    case 'periods': {
      const w = tag?.formAvg7 ?? tag?.formScore;
      if (!isNum(w)) return leer;
      return { wert: num(w), einheit: '', unten: 'Tagesform' };
    }
    case 'contrib': {
      if (!isNum(tag?.hrv)) return leer;
      return { wert: num(tag.hrv), einheit: 'ms', unten: 'HRV heute' };
    }
    case 'hints': {
      const n = tag?.hints?.length || 0;
      if (!n) return { wert: '–', einheit: '', unten: 'nichts Auffälliges' };
      return { wert: String(n), einheit: '', unten: n === 1 ? 'Hinweis' : 'Hinweise', zeile: tag.hints[0]?.title || null };
    }
    case 'daily': {
      const s = tag?.stress;
      if (!s) return leer;
      const lvl = levelOf(s.mean);
      return { wert: num(s.mean), einheit: '', unten: `Stress ${lvl?.label || ''}`.trim(), ton: s.stufe >= 2 ? 'c-warn' : '', zeile: `Spitze ${s.max} um ${clock(s.maxAt)}` };
    }
    case 'night': {
      if (!isNum(tag?.hrv) && !isNum(tag?.rhr)) return leer;
      return isNum(tag.hrv)
        ? { wert: num(tag.hrv), einheit: 'ms', unten: 'HRV letzte Nacht', zeile: isNum(tag.rhr) ? `Ruhepuls ${num(tag.rhr)} bpm` : null }
        : { wert: num(tag.rhr), einheit: 'bpm', unten: 'Ruhepuls' };
    }
    case 'sleep': {
      if (!isNum(tag?.sleepMin)) return leer;
      return { wert: hours(tag.sleepMin), einheit: '', unten: 'geschlafen', zeile: isNum(tag.sleepScore) ? `Score ${num(tag.sleepScore)}` : null };
    }
    case 'detect': {
      const n = tag?.candidates?.length || 0;
      if (!n) return { wert: '–', einheit: '', unten: 'nichts offen' };
      return { wert: String(n), einheit: '', unten: n === 1 ? 'Abschnitt offen' : 'Abschnitte offen', ton: 'c-warn' };
    }
    case 'workouts': {
      const w = tag?.workouts?.[0];
      if (!w) return { wert: '–', einheit: '', unten: 'kein Training heute' };
      return { wert: hours(w.durMin), einheit: '', unten: sportLabel(w.sport || w.kind), zeile: isNum(w.avgHr) ? `Ø ${num(w.avgHr)} bpm` : null };
    }
    case 'load': {
      if (!isNum(tag?.strain)) return leer;
      return { wert: num(tag.strain, 1), einheit: '', unten: 'Belastung', zeile: isNum(tag.steps) ? `${num(tag.steps)} Schritte` : null };
    }
    case 'environment': {
      // Zuerst, was auffällt: Feinstaub über dem WHO-Richtwert, dann Pollen, dann Nacht
      const pm = ctx?.pm25;
      if (isNum(pm)) {
        return { wert: num(pm, 1), einheit: 'µg/m³', unten: 'Feinstaub PM2,5', ton: pm > 15 ? 'c-warn' : 'c-good', zeile: pm > 15 ? 'über WHO-Richtwert' : 'unter WHO-Richtwert' };
      }
      if (isNum(ctx?.pollenMax)) return { wert: num(ctx.pollenMax), einheit: '/m³', unten: 'Pollen', ton: ctx.pollenMax >= 50 ? 'c-warn' : '' };
      if (isNum(nacht?.nightTempMin)) return { wert: num(nacht.nightTempMin, 1), einheit: '°C', unten: 'Nacht, Tiefstwert', ton: nacht.nightTempMin >= 20 ? 'c-warn' : '' };
      return leer;
    }
    default:
      return leer;
  }
}

/** Eine Kachel: Titel, eine Zahl, eine Zeile. Der ganze Kasten ist der Knopf. */
export function Tile({ id, date, size }) {
  const karte = CARD[id];
  const s = cardSummary(id, { date });
  const breit = size === 'mittel';
  return html`<button type="button" class=${`card tile k-${size}`} aria-label=${`${karte?.label || id} öffnen`}
    onClick=${() => navigate('heute', id)}>
    <span class="tile-head">
      <span class="tile-titel">${karte?.label || id}</span>
      <${Icon} name="right" size=${14} />
    </span>
    <span class=${`tile-wert${s.ton ? ` ${s.ton}` : ''}`}>
      <b class="tnum">${s.leer ? '–' : s.wert}</b>${s.einheit ? html`<i>${s.einheit}</i>` : null}
    </span>
    <span class="tile-unten">${s.unten}</span>
    ${breit && s.zeile ? html`<span class="tile-zeile">${s.zeile}</span>` : null}
  </button>`;
}
