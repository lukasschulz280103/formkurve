// Abgleich der Scores mit dem eigenen Gefühl – und daraus persönliche Parameter.
//
// Recovery, Strain und Schlafbedarf rechnen mit Startwerten, die für „einen typischen
// Menschen“ gewählt sind. Ob sie zu dir passen, sagen die Checks:
//
//   Recovery     ↔ Morgencheck „Wie erholt fühlst du dich?“ (M1)
//   Strain       ↔ Abendcheck „Wie anstrengend war der Tag körperlich?“ (A13)
//   Schlafbedarf ↔ Nächte, nach denen du ohne Wecker aufwachst (M12), und ab welcher
//                  Schlafdauer M1 und „Wie gut geschlafen?“ (M4) nicht mehr besser werden
//
// Gerechnet wird auf **anonymen Zeilen** (eine je Tag, ohne Datum, ohne Uhrzeit, gerundet).
// Dieselben Zeilen lassen sich exportieren und später mit vielen Nutzern zusammen
// auswerten (tools/kalibrierung.mjs). Jeder Wert wird zum Vorwert hin gezogen, solange
// es wenig Daten gibt (Schrumpfung), und in festen Grenzen gehalten.
import { isNum, clamp, mean, sd, median, sigmoid, weightedMean } from '../core/stats.js';

export const KALIB_VERSION = 1;

/** Gefühl 1–5 als Zielwert auf der Skala 0–100. */
export const ZIEL = { 1: 12, 2: 31, 3: 50, 4: 69, 5: 88 };

/** Mindestmengen, ab denen überhaupt angepasst wird. */
export const MIN = { recovery: 14, strain: 10, schlafNat: 5, schlafKurve: 21 };
/** Wie stark wenige Daten zum Vorwert gezogen werden: Gewicht = n / (n + SCHRUMPF). */
const SCHRUMPF = { recovery: 30, strain: 20, schlaf: 10 };
/** Grenzen, die keine Anpassung überschreitet. */
export const GRENZEN = { spread: [0.8, 4], offset: [-1, 1], k: [100, 600], sleepBase: [6, 10] };

const r1 = (v, f = 10) => (isNum(v) ? Math.round(v * f) / f : null);

/** Recovery-Rohwert ohne den Anteil des Gefühls – sonst prüfte das Gefühl sich selbst. */
export function rohOhneGefuehl(z, p) {
  if (!z) return null;
  return weightedMean([
    [z.hrv, p.wHrv],
    [isNum(z.rhr) ? -z.rhr : null, p.wRhr],
    [z.sleep, p.wSleep],
    [z.vital, p.wVital],
  ]);
}

/**
 * Anonyme Zeilen aus den Ergebnissen der Pipeline: je Tag ein Objekt mit gerundeten
 * Zahlen, ohne Datum. `i` zählt die Tage ab dem ersten, damit Abfolgen erhalten bleiben.
 */
export function anonymeZeilen(results, settings) {
  const p = settings.model.recovery;
  const out = [];
  const dates = results?.dates || [];
  dates.forEach((date, i) => {
    const d = results.days.get(date);
    if (!d) return;
    const a = d.survey?.a || {};
    const prev = results.days.get(dates[i - 1]);
    const row = {
      i,
      raw: r1(rohOhneGefuehl(d.z, p), 100),
      rec: r1(d.recovery, 1),
      load: r1(d.load, 1),
      strain: r1(d.strain, 1),
      teil: d.strainPartial ? 1 : undefined,
      schlafH: d.sleep ? r1(d.sleep.asleepMin / 60, 100) : null,
      bedarfH: r1(d.sleepNeedH, 100),
      schuldVorH: r1(prev?.sleepDebtH, 100),
      krank: d.excluded ? 1 : undefined,
      kal: d.calibrated ? 1 : undefined,
      M1: isNum(a.M1) ? a.M1 : undefined,
      M2: isNum(a.M2) ? a.M2 : undefined,
      M4: isNum(a.M4) ? a.M4 : undefined,
      nat: a.M12 === 'natuerlich' ? 1 : a.M12 === 'wecker' ? 0 : undefined,
      natVor: prev?.survey?.a?.M12 === 'natuerlich' ? 1 : undefined,
      A13: isNum(a.A13) ? a.A13 : undefined,
      alk: a.A3 === true ? 1 : undefined,
    };
    for (const k of Object.keys(row)) if (row[k] === undefined || row[k] === null) delete row[k];
    out.push(row);
  });
  return out;
}

/** Rangkorrelation (Spearman), robust gegen die groben 1–5-Antworten. */
export function spearman(xs, ys) {
  const n = xs.length;
  if (n < 5) return null;
  const rang = (v) => {
    const idx = v.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
    const r = new Array(n);
    for (let i = 0; i < n;) {
      let j = i;
      while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++;
      const m = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[idx[k][1]] = m;
      i = j + 1;
    }
    return r;
  };
  const a = rang(xs);
  const b = rang(ys);
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : null;
}

const schrumpf = (fit, prior, n, s) => prior + (n / (n + s)) * (fit - prior);

/** Recovery: Steilheit (spread) und Verschiebung (offset) der Kurve so, dass sie zum Gefühl passt. */
export function fitRecovery(rows, prior) {
  const paare = rows.filter((r) => r.kal && !r.krank && isNum(r.raw) && isNum(r.M1));
  const n = paare.length;
  const feel = paare.map((r) => r.M1);
  const out = { n, rho: n >= 5 ? spearman(paare.map((r) => r.rec ?? r.raw), feel) : null };
  if (n < MIN.recovery || sd(feel) < 0.3) return { ...out, genug: false };
  let best = null;
  for (let s = GRENZEN.spread[0]; s <= GRENZEN.spread[1] + 1e-9; s += 0.05) {
    for (let o = GRENZEN.offset[0]; o <= GRENZEN.offset[1] + 1e-9; o += 0.05) {
      let sse = 0;
      for (const r of paare) sse += (100 * sigmoid(s * r.raw + o) - ZIEL[r.M1]) ** 2;
      if (!best || sse < best.sse) best = { s, o, sse };
    }
  }
  const spread = clamp(schrumpf(best.s, prior.spread, n, SCHRUMPF.recovery), ...GRENZEN.spread);
  const offset = clamp(schrumpf(best.o, prior.offset, n, SCHRUMPF.recovery), ...GRENZEN.offset);
  return { ...out, genug: true, spread: r1(spread, 100), offset: r1(offset, 100), roh: { spread: r1(best.s, 100), offset: r1(best.o, 100) } };
}

/** Strain: Sättigungskonstante k, damit harte und leichte Tage zum Gefühl passen. */
export function fitStrain(rows, prior) {
  const paare = rows.filter((r) => !r.teil && !r.krank && isNum(r.load) && isNum(r.A13));
  const n = paare.length;
  const out = { n, rho: n >= 5 ? spearman(paare.map((r) => r.load), paare.map((r) => r.A13)) : null };
  if (n < MIN.strain || sd(paare.map((r) => r.A13)) < 0.3) return { ...out, genug: false };
  let best = null;
  for (let k = GRENZEN.k[0]; k <= GRENZEN.k[1]; k += 5) {
    let sse = 0;
    for (const r of paare) sse += (100 * (1 - Math.exp(-Math.max(0, r.load) / k)) - ZIEL[r.A13]) ** 2;
    if (!best || sse < best.sse) best = { k, sse };
  }
  const k = clamp(schrumpf(best.k, prior.k, n, SCHRUMPF.strain), ...GRENZEN.k);
  return { ...out, genug: true, k: Math.round(k / 5) * 5, roh: { k: best.k } };
}

/**
 * Schlafbedarf aus zwei Quellen:
 *  1. Zwei Nächte nacheinander ohne Wecker (die erste holt oft nur nach): so lange schläfst
 *     du, wenn man dich lässt. Die Schlafschuld der App zählt hier bewusst nicht – sie hängt
 *     selbst am angenommenen Bedarf, das wäre ein Zirkel.
 *  2. Knickkurve: bis zu welcher Schlafdauer wird das Gefühl am Morgen besser, ab wann nicht mehr?
 */
export function fitSchlaf(rows, prior) {
  const nat = rows.filter((r) => r.nat === 1 && r.natVor === 1 && isNum(r.schlafH) && !r.krank && !r.alk);
  const natH = nat.length >= MIN.schlafNat ? median(nat.map((r) => r.schlafH)) : null;

  const kurve = rows.filter((r) => isNum(r.schlafH) && !r.krank && (isNum(r.M1) || isNum(r.M4)));
  let knickH = null;
  if (kurve.length >= MIN.schlafKurve && sd(kurve.map((r) => r.schlafH)) >= 0.35) {
    const y = kurve.map((r) => mean([r.M1, r.M4].filter(isNum)));
    let best = null;
    for (let h = 6; h <= 10 + 1e-9; h += 0.25) {
      const x = kurve.map((r) => Math.min(r.schlafH, h));
      const mx = mean(x);
      const my = mean(y);
      let sxy = 0;
      let sxx = 0;
      for (let i = 0; i < x.length; i++) {
        sxy += (x[i] - mx) * (y[i] - my);
        sxx += (x[i] - mx) ** 2;
      }
      if (!sxx) continue;
      const b = sxy / sxx;
      if (b <= 0) continue;
      let sse = 0;
      for (let i = 0; i < x.length; i++) sse += (y[i] - (my + b * (x[i] - mx))) ** 2;
      if (!best || sse < best.sse - 1e-9) best = { h, sse, b };
    }
    // Ein Knick am Rand heißt: im gemessenen Bereich keiner zu sehen
    if (best && best.h > 6 && best.h < 10) knickH = best.h;
  }
  // Aufwachen ohne Wecker ist das direkte Maß. Die Knickkurve ist verrauscht und liegt in
  // Tests mit bekannter Wahrheit zu tief (wer selten lange schläft, zeigt keinen Knick) –
  // sie springt nur ein, wenn es zu wenige Nächte ohne Wecker gibt.
  const quellen = isNum(natH) ? [[natH, nat.length * 2]] : isNum(knickH) ? [[knickH, kurve.length / 8]] : [];
  const out = { nat: { n: nat.length, h: r1(natH, 100) }, kurve: { n: kurve.length, h: knickH } };
  if (!quellen.length) return { ...out, genug: false };
  const gewicht = quellen.reduce((s, [, w]) => s + w, 0);
  const schaetz = quellen.reduce((s, [v, w]) => s + v * w, 0) / gewicht;
  const base = clamp(schrumpf(schaetz, prior.sleepBase, gewicht, SCHRUMPF.schlaf), ...GRENZEN.sleepBase);
  return { ...out, genug: true, sleepBase: Math.round(base * 4) / 4, roh: { sleepBase: r1(schaetz, 100) } };
}

/** Startwerte: Durchschnitt aus dem anonymen Pool, sonst die Werte aus der Konfiguration. */
export function vorwerte(settings, pool = null) {
  const m = settings.model;
  // Zuerst die eigene Gruppe (Geschlecht, Jahrzehnt), dann alle
  const gruppe = kalibGruppe(settings);
  const g = (gruppe && pool?.kalibGruppen?.[gruppe]) || {};
  const alle = pool?.kalib || {};
  const k = Object.fromEntries(['spread', 'offset', 'k', 'sleepBase'].map((x) => [x, isNum(g[x]) ? g[x] : alle[x]]));
  return {
    spread: isNum(k.spread) ? k.spread : m.recovery.spread,
    offset: isNum(k.offset) ? k.offset : (m.recovery.offset ?? 0),
    k: isNum(k.k) ? k.k : m.strain.k,
    sleepBase: isNum(k.sleepBase) ? k.sleepBase : settings.profile.sleepNeedBase,
  };
}

/** Alles zusammen. `heute` nur als Stempel, die Rechnung kennt keine Daten. */
export function kalibriere(rows, { settings, pool = null, heute = null } = {}) {
  const prior = vorwerte(settings, pool);
  const rec = fitRecovery(rows, prior);
  const str = fitStrain(rows, prior);
  const sch = fitSchlaf(rows, prior);
  // Wie reagiert das Modell im Vergleich zum Gefühl? > 1 heißt: es sollte stärker ausschlagen
  const reaktion = (neu, alt) => (isNum(neu) && isNum(alt) && alt ? neu / alt : null);
  return {
    v: KALIB_VERSION,
    am: heute,
    prior,
    recovery: { ...rec, reaktion: rec.genug ? r1(reaktion(rec.spread, settings.model.recovery.spread), 100) : null },
    strain: { ...str, reaktion: str.genug ? r1(reaktion(settings.model.strain.k, str.k), 100) : null },
    schlaf: sch,
  };
}

/** Einordnung in Worte: träge, passt, zu heftig. */
export function urteil(reaktion) {
  if (!isNum(reaktion)) return null;
  if (reaktion >= 1.15) return 'zu träge';
  if (reaktion <= 0.87) return 'zu heftig';
  return 'passt';
}

/**
 * Einstellungen, mit denen die Pipeline rechnet: die gelernten Werte, wenn der
 * automatische Abgleich an ist (Standard). Die gespeicherten Startwerte bleiben unberührt.
 */
export function mitKalibrierung(settings) {
  const auto = settings?.model?.kalib?.auto !== false;
  const k = settings?.learned?.kalib;
  if (!auto || !k || k.v !== KALIB_VERSION) return settings;
  const m = settings.model;
  return {
    ...settings,
    profile: k.schlaf?.genug ? { ...settings.profile, sleepNeedBase: k.schlaf.sleepBase } : settings.profile,
    model: {
      ...m,
      recovery: k.recovery?.genug ? { ...m.recovery, spread: k.recovery.spread, offset: k.recovery.offset } : m.recovery,
      strain: k.strain?.genug ? { ...m.strain, k: k.strain.k } : m.strain,
    },
  };
}

/** Hat sich so viel geändert, dass neu gerechnet und gespeichert werden sollte? */
export function wesentlichAnders(alt, neu) {
  if (!alt || alt.v !== neu.v) return true;
  const d = (a, b, eps) => (isNum(a) || isNum(b) ? !(isNum(a) && isNum(b) && Math.abs(a - b) < eps) : false);
  return d(alt.recovery?.spread, neu.recovery?.spread, 0.05) || d(alt.recovery?.offset, neu.recovery?.offset, 0.05)
    || d(alt.strain?.k, neu.strain?.k, 10) || d(alt.schlaf?.sleepBase, neu.schlaf?.sleepBase, 0.2)
    || Boolean(alt.recovery?.genug) !== Boolean(neu.recovery?.genug) || Boolean(alt.strain?.genug) !== Boolean(neu.strain?.genug)
    || Boolean(alt.schlaf?.genug) !== Boolean(neu.schlaf?.genug);
}

/** Anonymer Beitrag zum Pool: nur die gelernten Werte, grob gerundet, dazu die Gruppe. */
export function kalibBeitrag(k, gruppe = null) {
  if (!k || k.v !== KALIB_VERSION) return null;
  const out = {};
  if (k.recovery?.genug) {
    out.spread = Math.round(k.recovery.roh.spread * 4) / 4;
    out.offset = Math.round(k.recovery.roh.offset * 10) / 10;
  }
  if (k.strain?.genug) out.k = Math.round(k.strain.roh.k / 25) * 25;
  if (k.schlaf?.genug) out.sleepBase = Math.round(k.schlaf.roh.sleepBase * 4) / 4;
  if (!Object.keys(out).length) return null;
  if (gruppe) out.gruppe = gruppe;
  return out;
}

// ---------------------------------------------------------------------------
// Anonyme Testdaten fürs Backend: automatisch, mit grober Demografie

/** Geräteklasse aus einem Quellnamen – nie der Name selbst („iPhone von Lukas“). */
export function geraeteKlasse(name) {
  const n = String(name || '').toLowerCase();
  if (/helio strap|helio/.test(n)) return 'Amazfit Helio';
  if (/zepp|amazfit/.test(n)) return 'Amazfit';
  if (/apple watch|watch/.test(n)) return 'Apple Watch';
  if (/garmin|forerunner|fenix|venu/.test(n)) return 'Garmin';
  if (/polar/.test(n)) return 'Polar';
  if (/whoop/.test(n)) return 'Whoop';
  if (/oura/.test(n)) return 'Oura';
  if (/fitbit|pixel watch/.test(n)) return 'Fitbit/Google';
  if (/samsung|galaxy/.test(n)) return 'Samsung';
  if (/iphone/.test(n)) return 'iPhone';
  return n ? 'andere' : null;
}

/**
 * Körperdaten in groben Stufen: Alter in 5-Jahres-Gruppen, Größe und Gewicht auf 5,
 * BMI auf eine ganze Zahl. Genug, um nach Gruppen zu sortieren; zu grob, um jemanden zu finden.
 */
export function demografie(settings, { quelle = null, jetzt = new Date() } = {}) {
  const p = settings?.profile || {};
  const alter = p.birthYear ? jetzt.getFullYear() - p.birthYear : p.age || null;
  const bmi = p.heightCm && p.weightKg ? p.weightKg / (p.heightCm / 100) ** 2 : null;
  const out = {
    geschlecht: ['m', 'w', 'd'].includes(p.sex) ? p.sex : null,
    alter: isNum(alter) && alter >= 14 && alter <= 100 ? Math.floor(alter / 5) * 5 : null,
    groesse: isNum(p.heightCm) ? Math.round(p.heightCm / 5) * 5 : null,
    gewicht: isNum(p.weightKg) ? Math.round(p.weightKg / 5) * 5 : null,
    bmi: isNum(bmi) ? Math.round(bmi) : null,
    geraet: geraeteKlasse(quelle),
  };
  for (const k of Object.keys(out)) if (out[k] === null) delete out[k];
  return out;
}

/** Höchstens so viele Tage gehen mit – das letzte Jahr. */
export const TESTDATEN_TAGE = 365;

/** Das Paket, das automatisch ans Backend geht. */
export function testdatenPaket({ results, settings, quelle = null, jetzt = new Date() }) {
  const zeilen = anonymeZeilen(results, mitKalibrierung(settings));
  const letzte = zeilen.slice(-TESTDATEN_TAGE);
  const start = letzte.length ? letzte[0].i : 0;
  // Tage neu ab 0 zählen, damit nichts auf den Beginn der Aufzeichnung schließen lässt
  const neu = letzte.map((r) => ({ ...r, i: r.i - start }));
  if (neu.filter((r) => isNum(r.M1) || isNum(r.A13)).length < 7) return null;
  return {
    format: 'formkurve-testdaten',
    v: KALIB_VERSION,
    monat: jetzt.toISOString().slice(0, 7),
    demografie: demografie(settings, { quelle, jetzt }),
    kalib: kalibBeitrag(settings.learned?.kalib),
    zeilen: neu,
  };
}

/** Demografische Gruppe für den Pool: Geschlecht und Jahrzehnt. */
export function kalibGruppe(settings) {
  const d = demografie(settings);
  if (!d.geschlecht || !isNum(d.alter)) return null;
  return `${d.geschlecht}|${Math.floor(d.alter / 10) * 10}`;
}
