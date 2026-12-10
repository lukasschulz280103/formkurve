// Gemeinsames Lernen, anonym.
//
// Jeder Nutzer sammelt auf seinem Gerät, wie seine Sportarten aussehen (Puls, Dauer,
// Schritte je Minute, Tageszeit) und welche Pulsanstiege bei ihm Alltag sind. Wer möchte,
// gibt daraus eine **Zusammenfassung** ab: gerundete Mittelwerte je Sportart, keine
// einzelnen Tage, keine Zeitstempel, kein Gerät, kein Name, kein Datum feiner als der Monat.
//
// Was zurückkommt, ist ein Durchschnittsmodell: Startwerte, die besser passen als die
// Lehrbuchzahlen in sports.js. Es verdrängt nichts, was der Nutzer selbst eingetragen hat –
// eigene Einträge wiegen immer schwerer (siehe predict in detect.js).
//
// Schutzregeln, die hier hart im Code stehen:
//   * Abgegeben wird nur, was mindestens MIN_N eigene Einträge hinter sich hat.
//   * Zahlen werden in Stufen gerundet, damit sie niemanden kennzeichnen.
//   * Zurückgespielt wird eine Sportart erst ab MIN_SOURCES verschiedenen Beiträgen.
//   * Keine Kennung, die zwei Abgaben derselben Person verbindet: jede Abgabe
//     bekommt eine neue, zufällige Nummer, die alte wird gelöscht.
import { isNum, median } from '../core/stats.js';
import { SPORTS } from './sports.js';
import { kalibBeitrag, kalibGruppe } from './kalibrierung.js';

export const POOL_VERSION = 1;

// Ab so vielen eigenen Einträgen je Sportart ist ein Mittelwert stabil genug zum Abgeben
export const MIN_N = 3;
// So viele verschiedene Beiträge braucht eine Sportart, bevor sie zurückgespielt wird
export const MIN_SOURCES = 5;
// Höchstens so viele Einträge zählt ein einzelner Beitrag – sonst prägt einer alles
const N_CAP = 50;
const NEG_CAP = 12;

const FIELDS = ['hr', 'dur', 'spm', 'hour'];
// Stufen, in denen gerundet wird: grob genug, dass niemand daran erkennbar ist
const STEP = { hr: 5, dur: 5, spm: 5, hour: 0.5 };

const grob = (k, v) => (isNum(v) ? Math.round(v / STEP[k]) * STEP[k] : null);
const monat = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 7);

/**
 * Den eigenen Lernstand in einen anonymen Beitrag verwandeln.
 * Gibt null, wenn noch nichts Abgabefähiges da ist.
 */
export function contribution(learned, { now = Date.now(), settings = null } = {}) {
  const byId = learned?.sport?.byId || {};
  const sports = [];
  for (const s of SPORTS) {
    const l = byId[s.id];
    if (!l || (l.n || 0) < MIN_N) continue;
    if (s.private) continue; // „Intimität“ und Ähnliches bleibt auf dem Gerät
    const row = { id: s.id, n: Math.min(l.n, N_CAP) };
    let felder = 0;
    for (const k of FIELDS) {
      const v = grob(k, l[k]);
      if (v !== null) {
        row[k] = v;
        felder++;
      }
    }
    if (felder >= 2) sports.push(row);
  }
  const negRoh = learned?.sport?.nicht || [];
  const nicht = negRoh.slice(0, NEG_CAP)
    .map((x) => {
      const row = {};
      for (const k of FIELDS) {
        const v = grob(k, x[k]);
        if (v !== null) row[k] = v;
      }
      return row;
    })
    .filter((row) => Object.keys(row).length >= 2);
  // Abgleich mit dem Gefühl: nur die gelernten Werte, grob gerundet (model/kalibrierung.js)
  const kalib = kalibBeitrag(learned?.kalib, settings ? kalibGruppe(settings) : null);
  if (!sports.length && nicht.length < 3 && !kalib) return null;
  const out = {
    v: POOL_VERSION,
    monat: monat(now),
    sports,
    nicht,
    nNicht: Math.min(learned?.sport?.nNicht || 0, N_CAP),
  };
  if (kalib) out.kalib = kalib;
  return out;
}

/** Was genau abgegeben würde – für die Anzeige vor dem Zustimmen. */
export function contributionSummary(c) {
  if (!c) return { sports: 0, nicht: 0, zahlen: 0 };
  const zahlen = c.sports.reduce((a, s) => a + FIELDS.filter((k) => isNum(s[k])).length, 0)
    + c.nicht.reduce((a, x) => a + FIELDS.filter((k) => isNum(x[k])).length, 0);
  return { sports: c.sports.length, nicht: c.nicht.length, zahlen, monat: c.monat };
}

/**
 * Viele Beiträge zu einem Durchschnittsmodell zusammenfassen.
 * Je Sportart der Median über die Beiträge – ein Ausreißer verschiebt also nichts.
 */
export function poolModel(contributions, { minSources = MIN_SOURCES } = {}) {
  const roh = new Map();
  let negativ = [];
  let beitraege = 0;
  for (const c of contributions || []) {
    if (!c || c.v !== POOL_VERSION) continue;
    beitraege++;
    for (const s of c.sports || []) {
      if (!roh.has(s.id)) roh.set(s.id, []);
      roh.get(s.id).push(s);
    }
    negativ = negativ.concat((c.nicht || []).slice(0, NEG_CAP));
  }
  // Gelernte Kalibrierung: Median je Wert, erst ab minSources Beiträgen
  const kalibRoh = (contributions || []).filter((c) => c && c.v === POOL_VERSION && c.kalib).map((c) => c.kalib);
  const mediane = (list) => {
    const o = { n: list.length };
    for (const k of ['spread', 'offset', 'k', 'sleepBase']) {
      const vals = list.map((x) => x[k]).filter(isNum);
      if (vals.length >= minSources) o[k] = median(vals);
    }
    return o;
  };
  const kalib = kalibRoh.length >= minSources ? mediane(kalibRoh) : null;
  // Je Gruppe (Geschlecht, Jahrzehnt) nur, wenn sie selbst genug Beiträge hat
  const kalibGruppen = {};
  const nachGruppe = new Map();
  for (const x of kalibRoh) if (typeof x.gruppe === 'string') nachGruppe.set(x.gruppe, [...(nachGruppe.get(x.gruppe) || []), x]);
  for (const [g, list] of nachGruppe) if (list.length >= minSources) kalibGruppen[g] = mediane(list);
  const byId = {};
  let verworfen = 0;
  for (const [id, list] of roh) {
    if (list.length < minSources) {
      verworfen++;
      continue;
    }
    const row = { sources: list.length, n: list.reduce((a, x) => a + (x.n || 0), 0) };
    for (const k of FIELDS) {
      const vals = list.map((x) => x[k]).filter(isNum);
      if (vals.length >= minSources) row[k] = Math.round(median(vals) * 10) / 10;
    }
    byId[id] = row;
  }
  return {
    v: POOL_VERSION,
    gebaut: Date.now(),
    beitraege,
    byId,
    // Gegenbeispiele nur als Gesamtbild, und nur wenn genug Leute mitgemacht haben
    nicht: beitraege >= minSources ? negativ.slice(0, 200) : [],
    verworfen,
    kalib,
    kalibGruppen,
  };
}

/**
 * Startwerte einer Sportart: erst das Durchschnittsmodell, sonst die Werte aus sports.js.
 * Wird in predict als Basis benutzt – eigene Einträge liegen immer darüber.
 */
export function poolPrior(pool, sport, key) {
  const row = pool?.byId?.[sport.id];
  return isNum(row?.[key]) ? row[key] : sport[key];
}

/** Taugt das heruntergeladene Modell etwas? */
export const poolUsable = (pool) => Boolean(pool && pool.v === POOL_VERSION && (Object.keys(pool.byId || {}).length || pool.kalib));
