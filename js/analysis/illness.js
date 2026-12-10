// Krankheitstage auswerten: was ging deinen Infekten voraus – und wie steht es gerade?
//
// Kranke Tage fallen aus der Baseline, damit ein Infekt die Normalwerte nicht verbiegt.
// Verloren sind sie damit nicht: sie sind die einzigen Tage, an denen sich prüfen lässt,
// welche Gewohnheiten bei *diesem* Menschen einem Infekt vorausgingen.
//
// Das Verfahren ist eine Fall-Kontroll-Rechnung, so schlicht wie die Datenlage erlaubt:
//
//   1. Aus den Morgenchecks werden **Episoden** gebildet: aufeinanderfolgende Tage mit
//      Krankheitsgefühl, ein Tag Lücke wird überbrückt.
//   2. Vor jedem Beginn liegt ein **Vorlauffenster** (standardmäßig 5 Tage). Was dort an
//      Schlaf, Last, Alkohol, Stress und so weiter stand, ist der „Fall“.
//   3. Alle Fenster, die weit genug von jeder Episode entfernt liegen, sind die
//      **Kontrollen**. „Weit genug“ heißt: nicht im Vorlauf und nicht in der Krankheit.
//   4. Je Größe wird der Mittelwert der Fälle mit dem der Kontrollen verglichen, mit
//      Permutationstest und Korrektur für viele Vergleiche (Benjamini-Hochberg).
//
// Was dabei nicht herauskommt: eine Ursache. Mit drei oder fünf Episoden ist jede Zahl
// weich, und wer schlecht schläft, trinkt oft auch mehr – beides lässt sich nicht trennen.
// Deshalb steht an jedem Ergebnis, auf wie vielen Episoden es beruht, und die App nennt
// es „ging voraus“, nicht „verursacht“.
//
// Für die Gefahrenmeldung gilt: solange es zu wenige eigene Episoden gibt, rechnet die App
// mit **allgemeinem Wissen** (kurzer Schlaf, hohe Last, Stress, Alkohol) und sagt das auch.
import { addDays, diffDays } from '../core/time.js';
import { isNum, mean, sd, permutationTest, benjaminiHochberg, mulberry32 } from '../core/stats.js';
import { hasSymptom } from '../survey/catalog.js';
import { daySummary } from '../journal/journal.js';

/** Tage vor dem Beginn, die als Vorlauf gelten. */
export const PRODROM_DAYS = 5;
/** Abstand, den ein Kontrollfenster von jeder Episode halten muss. */
export const GUARD_DAYS = 10;
/** Ab so vielen eigenen Episoden rechnet die App mit eigenen Zahlen. */
export const MIN_EPISODES = 3;
/** Darunter wird nichts gezeigt – auch nicht „kein Zusammenhang“. */
export const MIN_CONTROL = 8;

const sym = (rec) => hasSymptom(rec?.a || {});

/** Alle Tage mit Krankheitsgefühl im Morgencheck. */
export function sickDays(survey) {
  const out = new Set();
  for (const [date, rec] of survey) if (sym(rec)) out.add(date);
  return out;
}

/**
 * Episoden: aufeinanderfolgende kranke Tage, ein Tag Lücke wird überbrückt
 * (wer am Mittwoch nichts eingetragen hat, war nicht gesund).
 */
export function episodes(survey, { gapDays = 1, dates = null } = {}) {
  const krank = sickDays(survey);
  const alle = (dates || [...survey.keys()]).slice().sort();
  const out = [];
  let cur = null;
  for (const date of alle) {
    if (!krank.has(date)) continue;
    if (cur && diffDays(cur.end, date) <= gapDays + 1) {
      cur.end = date;
      cur.tage.push(date);
      continue;
    }
    cur = { start: date, end: date, tage: [date] };
    out.push(cur);
  }
  for (const e of out) {
    e.days = e.tage.length;
    e.symptome = [...new Set(e.tage.flatMap((d) => {
      const v = survey.get(d)?.a?.M10;
      return Array.isArray(v) ? v.filter((x) => x && x !== 'keine') : [];
    }))];
  }
  return out;
}

// ---------------------------------------------------------------------------
// Was im Vorlauf gemessen wird

const zahl = (x) => (isNum(x) ? x : null);
const flag = (b) => (b === true ? 1 : b === false ? 0 : null);

/**
 * Größen je Tag. `get(d, j, a)` bekommt den Tag aus der Pipeline, die Logbuch-Summe
 * und die Check-in-Antworten. `dir: 'hoch'` heißt: mehr davon gilt als ungünstig.
 */
export const EXPOSURES = [
  { id: 'sleepH', group: 'Schlaf', label: 'Schlafdauer', unit: 'h', digits: 1, dir: 'niedrig', get: (d) => (isNum(d.sleep?.asleepMin) ? d.sleep.asleepMin / 60 : null) },
  { id: 'sleepDebt', group: 'Schlaf', label: 'Schlafschuld', unit: 'h', digits: 1, dir: 'hoch', get: (d) => zahl(d.sleepDebtH) },
  { id: 'shortNights', group: 'Schlaf', label: 'Nächte unter 6 h', unit: 'Anteil', digits: 2, dir: 'hoch', get: (d) => (isNum(d.sleep?.asleepMin) ? (d.sleep.asleepMin < 360 ? 1 : 0) : null) },
  { id: 'sleepScore', group: 'Schlaf', label: 'Schlaf-Score', unit: 'Punkte', digits: 0, dir: 'niedrig', get: (d) => zahl(d.sleepScore) },
  { id: 'shift', group: 'Schlaf', label: 'Verschobener Rhythmus', unit: 'h', digits: 1, dir: 'hoch', get: (d) => zahl(d.sleepShiftH) },
  { id: 'recovery', group: 'Messung', label: 'Erholung', unit: 'Punkte', digits: 0, dir: 'niedrig', get: (d) => zahl(d.recovery) },
  { id: 'hrvZ', group: 'Messung', label: 'HRV gegenüber deinem Normalwert', unit: 'z', digits: 2, dir: 'niedrig', get: (d) => zahl(d.z?.hrv) },
  { id: 'rhrZ', group: 'Messung', label: 'Ruhepuls gegenüber deinem Normalwert', unit: 'z', digits: 2, dir: 'hoch', get: (d) => zahl(d.z?.rhr) },
  { id: 'strain', group: 'Belastung', label: 'Belastung (Strain)', unit: 'Punkte', digits: 0, dir: 'hoch', get: (d) => zahl(d.strain) },
  { id: 'acwr', group: 'Belastung', label: 'Belastungsspitze (7 zu 28 Tage)', unit: '', digits: 2, dir: 'hoch', get: (d) => zahl(d.acwr) },
  { id: 'steps', group: 'Belastung', label: 'Schritte', unit: '', digits: 0, dir: 'niedrig', get: (d) => zahl(d.steps) },
  { id: 'alcohol', group: 'Gewohnheiten', label: 'Alkohol getrunken', unit: 'Anteil', digits: 2, dir: 'hoch', get: (d, j, a) => flag(a?.A3) },
  { id: 'caffResidual', group: 'Gewohnheiten', label: 'Restkoffein beim Einschlafen', unit: 'mg', digits: 0, dir: 'hoch', get: (d) => zahl(d.caffeine?.residualMg) },
  { id: 'water', group: 'Gewohnheiten', label: 'Getrunken', unit: 'l', digits: 1, dir: 'niedrig', get: (d, j) => (isNum(j?.waterMl) && j.waterComplete ? j.waterMl / 1000 : null) },
  { id: 'stress', group: 'Gewohnheiten', label: 'Stress (1–5)', unit: '', digits: 1, dir: 'hoch', get: (d, j, a) => zahl(a?.A1) },
  { id: 'daylight', group: 'Gewohnheiten', label: 'Wenig Tageslicht', unit: 'Anteil', digits: 2, dir: 'hoch', get: (d, j, a) => (a?.A9 ? (a.A9 === 'lt15' ? 1 : 0) : null) },
  { id: 'nicotine', group: 'Gewohnheiten', label: 'Nikotin', unit: 'Anteil', digits: 2, dir: 'hoch', get: (d, j, a) => {
    const v = a?.X5;
    if (v === undefined || v === null) return null;
    const list = Array.isArray(v) ? v : [v];
    if (!list.length) return null;
    return list.some((x) => x && x !== 'nein') ? 1 : 0;
  } },
  { id: 'travel', group: 'Ereignisse', label: 'Reise', unit: 'Anteil', digits: 2, dir: 'hoch', get: (d, j, a) => (Array.isArray(a?.A12) ? (a.A12.includes('reise') ? 1 : 0) : null) },
  { id: 'party', group: 'Ereignisse', label: 'Feier oder Party', unit: 'Anteil', digits: 2, dir: 'hoch', get: (d, j, a) => (Array.isArray(a?.A12) ? (a.A12.includes('party') ? 1 : 0) : null) },
  // Nur gemessene Körpertemperatur (Fieberthermometer, Apple Health). Außentemperatur und
  // Hauttemperatur im Schlaf hängen an Bettdecke und Zimmer und sagen über einen Infekt nichts.
  { id: 'btemp', group: 'Körper', label: 'Körpertemperatur (gemessen)', unit: '°C', digits: 1, dir: 'hoch', get: (d) => zahl(d.btemp) },
];

/** Ab hier gilt Körpertemperatur als erhöht bzw. als Fieber (NHS: ab 38 °C). */
export const TEMP_ERHOEHT = 37.5;
export const TEMP_FIEBER = 38;

/**
 * Höchste gemessene Körpertemperatur der Tage [von, bis] – null, wenn nicht gemessen.
 * Fließt nur ein, wenn es sie gibt; ohne Messung bleibt Temperatur ganz aus der Rechnung.
 */
export function koerperTemp(results, von, bis) {
  let max = null;
  for (let d = von; d <= bis; d = addDays(d, 1)) {
    const v = results.days.get(d)?.btemp;
    if (isNum(v) && (max === null || v > max)) max = v;
  }
  return max;
}

export const EXPOSURE = Object.fromEntries(EXPOSURES.map((e) => [e.id, e]));

/**
 * Allgemeines Wissen für den Fall, dass es zu wenige eigene Episoden gibt.
 * `schwelle` ist der Wert, ab dem es zählt, `punkte` das Gewicht in der Gefahrenzahl.
 * Die Zahlen sind bewusst grob: sie sollen eine Richtung geben, keine Prognose.
 */
export const PRIORS = [
  { id: 'shortNights', richtung: 'hoch', schwelle: 0.4, punkte: 30, text: 'Mehrere Nächte unter 6 Stunden. In Infektversuchen erkrankten Kurzschläfer deutlich häufiger als Menschen mit über sieben Stunden.' },
  { id: 'sleepDebt', richtung: 'hoch', schwelle: 1.2, punkte: 20, text: 'Anhaltende Schlafschuld.' },
  { id: 'stress', richtung: 'hoch', schwelle: 3.8, punkte: 20, text: 'Anhaltend hoher Stress. Dauerstress gilt als einer der besser belegten Faktoren für Infektanfälligkeit.' },
  { id: 'acwr', richtung: 'hoch', schwelle: 1.4, punkte: 15, text: 'Belastungsspitze gegenüber deinem Monatsschnitt.' },
  { id: 'recovery', richtung: 'niedrig', schwelle: 42, punkte: 15, text: 'Erholung mehrere Tage niedrig.' },
  { id: 'alcohol', richtung: 'hoch', schwelle: 0.5, punkte: 10, text: 'An der Hälfte der Tage Alkohol.' },
  { id: 'nicotine', richtung: 'hoch', schwelle: 0.5, punkte: 10, text: 'Regelmäßig Nikotin.' },
  { id: 'sleepScore', richtung: 'niedrig', schwelle: 55, punkte: 10, text: 'Schlafqualität mehrere Nächte niedrig.' },
];

/** Mittelwerte aller Größen in einem Fenster [von, bis]. */
export function windowExposure({ results, survey, journal, von, bis }) {
  const werte = {};
  const tage = [];
  for (let d = von; d <= bis; d = addDays(d, 1)) tage.push(d);
  for (const e of EXPOSURES) {
    const list = [];
    for (const date of tage) {
      const day = results.days.get(date);
      if (!day) continue;
      const v = e.get(day, daySummary(journal.get(date), date), day.answers || survey.get(date)?.a || null);
      if (isNum(v)) list.push(v);
    }
    werte[e.id] = list.length ? mean(list) : null;
    werte[`${e.id}_n`] = list.length;
  }
  werte.von = von;
  werte.bis = bis;
  return werte;
}

/**
 * Fall-Kontroll-Vergleich über alle Größen.
 * Gibt immer `episodes` und `nCase`/`nControl` zurück – auch wenn es für Zahlen zu wenig ist.
 */
export function illnessAnalysis({ results, survey, journal, settings = null, prodromDays = PRODROM_DAYS, guardDays = GUARD_DAYS } = {}) {
  const dates = results?.dates || [];
  const eps = episodes(survey, { dates });
  const krank = sickDays(survey);
  const out = {
    episodes: eps,
    prodromDays,
    nCase: 0,
    nControl: 0,
    factors: [],
    genug: false,
    grund: null,
  };
  if (!dates.length) {
    out.grund = 'keine Daten';
    return out;
  }
  // Fallfenster: die Tage direkt vor jedem Beginn
  const faelle = [];
  for (const e of eps) {
    const bis = addDays(e.start, -1);
    const von = addDays(e.start, -prodromDays);
    if (von < dates[0]) continue; // Vorlauf liegt vor dem ersten Tag
    const w = windowExposure({ results, survey, journal, von, bis });
    w.episode = e.start;
    faelle.push(w);
  }
  // Sperrzone: Vorlauf, Krankheit selbst und einige Tage danach
  const sperre = new Set();
  for (const e of eps) {
    for (let i = -prodromDays - guardDays; i <= e.days + guardDays; i++) sperre.add(addDays(e.start, i));
    for (const t of e.tage) sperre.add(t);
  }
  for (const t of krank) sperre.add(t);
  // Kontrollfenster: gleiche Länge, aus der Sperrzone heraus, ohne Überlappung
  const kontrollen = [];
  for (let i = prodromDays - 1; i < dates.length; i += prodromDays) {
    const bis = dates[i];
    const von = dates[i - prodromDays + 1];
    let frei = true;
    for (let k = i - prodromDays + 1; k <= i; k++) if (sperre.has(dates[k])) frei = false;
    if (!frei) continue;
    kontrollen.push(windowExposure({ results, survey, journal, von, bis }));
  }
  out.nCase = faelle.length;
  out.nControl = kontrollen.length;
  if (faelle.length < MIN_EPISODES || kontrollen.length < MIN_CONTROL) {
    out.grund = faelle.length < MIN_EPISODES
      ? `erst ${faelle.length} ${faelle.length === 1 ? 'Episode' : 'Episoden'} mit vollständigem Vorlauf (${MIN_EPISODES} nötig)`
      : `zu wenige Vergleichsfenster (${kontrollen.length} von ${MIN_CONTROL})`;
    return out;
  }

  const rng = mulberry32(42);
  const roh = [];
  for (const e of EXPOSURES) {
    const a = faelle.map((w) => w[e.id]).filter(isNum);
    const b = kontrollen.map((w) => w[e.id]).filter(isNum);
    if (a.length < MIN_EPISODES || b.length < MIN_CONTROL) continue;
    const mA = mean(a);
    const mB = mean(b);
    const streuung = sd(b);
    const p = permutationTest(a, b, 4000, rng);
    roh.push({
      id: e.id,
      group: e.group,
      label: e.label,
      unit: e.unit,
      digits: e.digits,
      dir: e.dir,
      case: mA,
      control: mB,
      diff: mA - mB,
      nCase: a.length,
      nControl: b.length,
      p,
      sdControl: streuung,
      // Standardisierter Unterschied: nur so lassen sich Stunden, Punkte und Milligramm
      // gegeneinander gewichten.
      std: isNum(streuung) && streuung > 0 ? (mA - mB) / streuung : null,
      // Zeigt der Unterschied in die ungünstige Richtung?
      ungünstig: e.dir === 'hoch' ? mA > mB : mA < mB,
    });
  }
  const q = benjaminiHochberg(roh.map((r) => r.p));
  roh.forEach((r, i) => {
    r.q = q[i];
    r.significant = q[i] <= 0.1;
  });
  roh.sort((a, b) => a.p - b.p);
  out.factors = roh;
  out.genug = true;
  return out;
}

// ---------------------------------------------------------------------------
// Wie steht es gerade?

const NIVEAU = [
  { ab: 65, id: 'hoch', label: 'hoch' },
  { ab: 38, id: 'erhoeht', label: 'erhöht' },
  { ab: 0, id: 'ruhig', label: 'ruhig' },
];

const fmt = (v, e) => `${v.toFixed(e.digits ?? 1).replace('.', ',')}${e.unit && e.unit !== 'Anteil' ? ` ${e.unit}` : ''}`;

/**
 * Gefahrenzahl 0 bis 100 für die letzten Tage.
 * Mit genug eigenen Episoden zählen die eigenen auffälligen Größen; sonst das allgemeine
 * Wissen aus PRIORS. Welche Grundlage benutzt wurde, steht in `basis`.
 */
export function illnessRisk({ results, survey, journal, analysis = null, today = null, prodromDays = PRODROM_DAYS } = {}) {
  const dates = results?.dates || [];
  if (!dates.length) return null;
  const bis = today && dates.includes(today) ? today : dates[dates.length - 1];
  const i = dates.indexOf(bis);
  const von = dates[Math.max(0, i - prodromDays + 1)];
  const jetzt = windowExposure({ results, survey, journal, von, bis });
  const eigen = analysis?.genug ? analysis.factors.filter((f) => f.significant && f.ungünstig) : [];
  const basis = eigen.length ? 'eigen' : 'allgemein';
  const parts = [];

  if (basis === 'eigen') {
    // Je eigener Faktor: liegt der aktuelle Wert so weit in der ungünstigen Richtung
    // wie damals vor den Infekten? Gewichtet nach dem standardisierten Unterschied,
    // damit Stunden, Punkte und Milligramm vergleichbar sind.
    const gewicht = (f) => Math.abs(isNum(f.std) ? f.std : 0) || 0.1;
    const summe = eigen.reduce((s, f) => s + gewicht(f), 0) || 1;
    for (const f of eigen) {
      const v = jetzt[f.id];
      if (!isNum(v)) continue;
      const weg = f.case - f.control;
      const anteil = weg === 0 ? 0 : Math.max(0, Math.min(1.25, (v - f.control) / weg));
      const punkte = Math.round((gewicht(f) / summe) * 100 * anteil);
      if (punkte <= 0) continue;
      const e = EXPOSURE[f.id];
      parts.push({
        id: f.id,
        label: f.label,
        punkte,
        text: `${f.label} liegt bei ${fmt(v, e)} – vor deinen Infekten im Mittel ${fmt(f.case, e)}, sonst ${fmt(f.control, e)}.`,
      });
    }
  } else {
    for (const pr of PRIORS) {
      const v = jetzt[pr.id];
      if (!isNum(v)) continue;
      const e = EXPOSURE[pr.id];
      const drüber = pr.richtung === 'hoch' ? v >= pr.schwelle : v <= pr.schwelle;
      if (!drüber) continue;
      parts.push({ id: pr.id, label: e.label, punkte: pr.punkte, text: `${pr.text} (${fmt(v, e)} im Schnitt der letzten ${prodromDays} Tage)` });
    }
  }
  // Gemessene Körpertemperatur zählt unabhängig von der Grundlage – aber nur, wenn gemessen.
  const temp = koerperTemp(results, von, bis);
  if (isNum(temp) && temp >= TEMP_ERHOEHT && !parts.some((x) => x.id === 'btemp')) {
    const fieber = temp >= TEMP_FIEBER;
    parts.push({
      id: 'btemp',
      label: EXPOSURE.btemp.label,
      punkte: fieber ? 50 : 25,
      text: fieber
        ? `Gemessene Körpertemperatur ${fmt(temp, EXPOSURE.btemp)} – das ist Fieber.`
        : `Gemessene Körpertemperatur leicht erhöht (${fmt(temp, EXPOSURE.btemp)}).`,
    });
  }
  const score = Math.min(100, parts.reduce((s, x) => s + x.punkte, 0));
  const niveau = NIVEAU.find((n) => score >= n.ab);
  parts.sort((a, b) => b.punkte - a.punkte);
  return {
    von,
    bis,
    score,
    level: niveau.id,
    levelLabel: niveau.label,
    basis,
    parts,
    episodes: analysis?.episodes?.length ?? 0,
    window: jetzt,
  };
}

/**
 * Meldung für die Frühwarnungen: kommt erst, wenn die Lage mehrere Tage so bleibt –
 * ein einzelner schlechter Tag ist kein Muster.
 */
export function illnessRiskWarning({ results, survey, journal, analysis, today, tage = 3, fenster = 4, schwelle = 38 } = {}) {
  const dates = results?.dates || [];
  if (!dates.length) return null;
  const bis = today && dates.includes(today) ? today : dates[dates.length - 1];
  const i = dates.indexOf(bis);
  const reihe = [];
  for (let k = 0; k < fenster; k++) {
    const d = dates[i - k];
    if (!d) break;
    const r = illnessRisk({ results, survey, journal, analysis, today: d });
    if (r) reihe.push(r);
  }
  if (reihe.length < tage) return null;
  // Heute muss drüber liegen, und insgesamt mindestens `tage` der letzten `fenster` –
  // ein einzelner schlechter Tag ist kein Muster, eine Delle mittendrin kein Freispruch.
  if (reihe[0].score < schwelle) return null;
  if (reihe.filter((r) => r.score >= schwelle).length < tage) return null;
  const heute = reihe[0];
  // Während eines Infekts nicht vor einem Infekt warnen
  if (sickDays(survey).has(bis)) return null;
  const grund = heute.parts.slice(0, 3).map((p) => p.text).join(' ');
  const eigen = heute.basis === 'eigen';
  return {
    id: 'infektrisiko',
    level: heute.level === 'hoch' ? 'warn' : 'info',
    title: eigen
      ? 'Deine Lage sieht aus wie vor früheren Infekten'
      : 'Mehrere Tage mit ungünstigem Muster',
    text: `${grund} ${eigen
      ? `Dasselbe Muster stand vor ${heute.episodes} deiner Krankheitsepisoden. Das ist ein Zusammenhang in deinen Daten, keine Ursache und keine Vorhersage.`
      : 'Für eigene Zahlen fehlen noch Krankheitsepisoden; das hier stützt sich auf allgemeines Wissen zu Schlaf, Stress und Belastung.'}`,
    advice: 'Schlaf hat den größten Hebel: zwei Nächte über sieben Stunden, Training locker, und wenn möglich die Stressquelle entschärfen. Bei Beschwerden zählt ärztlicher Rat, nicht die App.',
    score: heute.score,
  };
}
