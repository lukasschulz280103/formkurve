// Standardeinstellungen. Alles, was das Modell beeinflusst, ist hier konfigurierbar
// und in der App unter "Daten -> Modell" änderbar.
export const DEFAULTS = {
  version: 1,
  profile: {
    birthYear: null, // optional; macht Normalwerte und Maximalpuls genauer
    sex: null, // 'w' | 'm' | 'd' | 'x' (keine Angabe) | null (nicht gefragt)
    heightCm: null,
    weightKg: null,
    age: null, // veraltet (Version 0.1), wird in Geburtsjahr umgerechnet
    hrMax: null, // null = 208 - 0,7 x Alter, ohne Alter 190
    sleepNeedBase: 8.0,
  },
  display: {
    theme: 'auto', // auto | dark | light
    palette: 'rot', // Farbvariante: rot (Weiß und Rottöne) | schiefer (ruhiges Nacht-Blau)
    cards: {}, // Karten auf „Heute“, die ausgeblendet sind: { [id]: false }
    // Kachelgröße je Karte: klein | mittel | gross | voll. Ohne Eintrag „voll“.
    cardSizes: {},
    hideScoresUntilMorning: true,
    warnings: true, // Frühwarnungen auf „Heute“
    dataCheck: true, // Meldung auf „Heute“, wenn Messwerte fehlen
    profileHintDismissed: false,
    formPeriod: 'week', // Tagesform im Schnitt auf „Heute“: week | month
    calendarMetric: 'form', // Wert, nach dem der Monatskalender die Tage einfärbt
  },
  import: {
    hrvDayShift: 0, // 0 oder 1 Tag (bekannter Zepp-Versatz)
    sourcePriority: [], // leer = Zepp/Amazfit zuerst, dann nach Datenmenge
    windowDays: 400, // so weit zurück wird ein Health-Export gelesen
  },
  model: {
    baselineWindow: 28,
    baselineMinDays: 14,
    baselineMinUsable: 5,
    recovery: {
      wHrv: 0.4, wRhr: 0.25, wSleep: 0.2, wVital: 0.1, wSubj: 0.05,
      // Wie stark die Ausfüllzeit des Morgenchecks das Gewicht des Gefühls verändert
      // (survey/timing.js). timing.on = false lässt es immer voll zählen.
      timing: {
        on: true,
        inertiaH: 0.25, inertiaWeight: 0.8,
        goodUntilH: 3, fadeToH: 8, lateWeight: 0.4,
        backfillWeight: 0.3, eveningLeadH: 4,
      },
      spread: 1.5, offset: 0, sleepNeutral: 75, sleepScale: 12.5,
      red: 34, green: 67,
    },
    sleep: {
      wDuration: 0.35, wEfficiency: 0.18, wStages: 0.17, wRegularity: 0.15,
      effLow: 0.7, effHigh: 0.92, stageLow: 0.15, stageHigh: 0.4,
      regGood: 20, regBad: 120,
      wCalm: 0.15,
      calmLow: -1.5, calmHigh: 1.0,
      strainNeedFrom: 40, strainNeedPerPoint: 0.01, strainPrev2Weight: 0.5,
      recNeedFrom: 55, recNeedPerPoint: 0.012, recNights: 2,
      debtFactor: 0.25, extraCap: 2.5, napCap: 1.0,
      sessionGapMin: 90, minSleepH: 4,
    },
    strain: {
      k: 250, strengthFactor: 0.4, defaultRpe: 6, gapCapMin: 10,
      zoneEdges: [0.5, 0.6, 0.7, 0.8, 0.9],
      // Tageslast (model/load.js): ab diesem Anteil der Herzfrequenzreserve zählt es,
      // darunter ist es Ruhe. Für Zeiträume ohne Puls wird aus Schritten geschätzt.
      restFraction: 0.18, stepLoadPer1000: 3,
    },
    balance: { lo: 0.8, hi: 1.3, minDays: 14 },
    // Abgleich mit dem Gefühl: gelernte Werte automatisch verwenden
    kalib: { auto: true },
    // Frühwarnungen: Startwerte aus dem Konzept, alle einstellbar
    // Erkennung von Sport aus dem Puls
    detect: {
      on: true,
      overRhr: 30, ofMax: 0.55, gapMin: 5, minMin: 12, nearMin: 12, mergeMin: 15,
      // Aus „kein Sport“ gelernt: ab notSportHigh fragt die App gar nicht mehr,
      // ab notSportHint sagt sie dazu, dass es nach Alltag aussieht.
      notSportHigh: 0.78, notSportHint: 0.5,
    },
    warn: {
      z: 1.5, // Abweichung von der eigenen Baseline, ab der ein Nachtwert auffällt
      nights: 2, // so viele Nächte nacheinander
      minBaselineDays: 14, // ohne so viele Nächte Verlauf keine Baseline-Warnung
      hardStrain: 70, // ab diesem Strain gilt der Vortag als harter Trainingstag
      rhrAbs: 100, // 7-Tage-Median des Ruhepulses darüber
      rhrRise: 8, // bpm über der 90-Tage-Baseline, zwei Wochen lang
      spo2Min: 90, // nächtlicher Median darunter
      spo2Nights: 3, // in so vielen der letzten 7 Nächte
      sleepH: 6, // Nächte unter so vielen Stunden
      sleepNights: 4, // in so vielen von 7 Nächten
      sleepWeeks: 3, // über so viele Wochen
      moodMax: 4, // Glück bis hierhin gilt als niedrig
      moodDays: 10, // an so vielen von 14 Tagen
      snoozeDays: 7, // Pause, nachdem eine Warnung quittiert wurde
    },
    // Stresslevel über den Tag (model/stress.js): Puls über Ruhe, bereinigt um Bewegung,
    // mit HRV, wenn das Band tagsüber welche liefert.
    stress: {
      binMin: 5,
      hrWeight: 75,
      hrvWeight: 35,
      moveDamp: 1.1,
      moveFull: 60,
      restQuantile: 0.1,
      restOverNight: 12,
      quietSpm: 2,
      fullAt: 0.55,
      hrvDropZ: -1.5,
    },
    fitness: {
      halfLife: 42,
      rhrBest: 42, rhrWorst: 78,
      hrvLow: 20, hrvHigh: 100,
      activeTarget: 300, regularTarget: 4, regularStrain: 30,
      vo2Low: 30, vo2High: 60,
      wRhr: 0.3, wHrv: 0.2, wActive: 0.3, wRegular: 0.1, wVo2: 0.1,
    },
    form: {
      wR: 0.5, wS: 0.25, wB: 0.1, wF: 0.15, lag0: 0.6, lag1: 0.25, lag2: 0.15,
      // Deckel: Liegt die Recovery heute unter capFrom, kann die Tagesform höchstens
      // capAdd darüber liegen. Sonst tragen Fitness und Belastungsbalance über eine
      // zerstörte Nacht hinweg, und ein Katertag sieht besser aus als ein normaler.
      capFrom: 40, capAdd: 15,
      // Zuschlag aus dem Logbuch, in Punkten der Tagesform. Klein und gedeckelt, weil
      // Alkohol, Koffein und Wasser zum Teil schon in HRV, Puls und Schlaf stecken.
      lifestyle: {
        on: true,
        alcohol: 3, alcoholPerDrink: 1, alcoholCap: 5,
        water: 2, waterFrac: 0.6, waterGood: 0.9,
        caffeineHigh: 1, highMg: 400,
        // Spätes Koffein wird am Restkoffein zum Einschlafen gemessen (model/caffeine.js):
        // Halbwertszeit 5 h, ab residualSoft zählt es, ab residualHard voll.
        // lateHour ist nur noch der Notnagel, wenn die Einschlafzeit fehlt.
        caffeineLate: 2, lateHour: 17,
        halfLifeH: 5, residualSoft: 40, residualHard: 150,
        shiftSmall: 1.5, shiftBig: 3, shiftSmallPts: 2, shiftBigPts: 4,
        bonus: 1, cap: 6,
      },
    },
  },
  survey: {
    depth: 'standard', // kurz: nur Kernfragen | standard: dazu die 3 wichtigsten optionalen | ausfuehrlich: alle
    customSupplements: [], // eigene Mittel: [{ id: 'c_...', label }]
    nutritionDays: [2, 5], // Ernährungsfragen rücken an diesen Tagen nach vorn (Di, Fr)
    stressDays: [1, 3, 5], // Stressfragen rücken an diesen Tagen nach vorn (Mo, Mi, Fr)
    weeklyDay: 0, // Wochenrückblick (So)
    askPrivate: true, // „Intimität“ in der Sportauswahl anbieten
    askNicotine: false,
    sensitive: false,
    backfillDays: 3,
    morningUntilHour: 14,
  },
  journal: {
    // Startwert fürs Trinkziel: zwischen den DGE-Richtwerten für Getränke (rund 1,5 l) und dem
    // Gesamtwasser laut EFSA (2,0 l Frauen, 2,5 l Männer, inklusive Wasser aus dem Essen)
    waterGoalMl: 2000,
    glassMl: 250,
    bottleMl: 500,
    showOnToday: true,
  },
  analysis: { minN: 10, permutations: 2000, bootstrap: 1000, qThreshold: 0.1 },
  context: { enabled: false, auto: false, place: null },
  // Labor-Backend (optional, siehe labor/README.md): wohin die App ihre Werte als FHIR schicken darf
  labor: { url: '', token: '', auto: false },
  // Gemeinsames Lernen: anonyme Zusammenfassung abgeben, Durchschnittsmodell nutzen.
  // „share“ ist aus, bis der Nutzer ausdrücklich zustimmt.
  // testdaten: null = noch nicht gefragt, true/false = Antwort (anonyme Testdaten automatisch abgeben)
  pool: { share: false, use: true, asked: false, testdaten: null },
  // Was das Online-Konto zwischen den Geräten abgleicht. Messwerte, Logbuch, Check-ins,
  // Trainings und Einstellungen sind immer dabei; diese zwei lassen sich abschalten.
  sync: {
    photos: true, // Bilder zu Trainings (jedes Bild wird einmal übertragen)
    context: true, // Wetter, Feinstaub, Pollen – sonst holt sie jedes Gerät selbst
  },
  // Was die App aus eigenen Einträgen gelernt hat. Wächst mit jedem bestätigten Sport.
  learned: {
    sport: { v: 1, byId: {}, n: 0 },
    notSport: [],
    // Abgleich mit dem Gefühl (model/kalibrierung.js): persönliche Steilheit der Recovery,
    // Sättigung des Strain und Schlafbedarf. null = noch nichts gelernt.
    kalib: null,
  },
};

export const PARAMS = [
/** Parameter, die im Einstellungs-Editor angezeigt werden. */

  { group: 'Recovery', path: 'model.recovery.wHrv', label: 'Gewicht HRV', min: 0, max: 1, step: 0.05 },
  { group: 'Recovery', path: 'model.recovery.wRhr', label: 'Gewicht Ruhepuls', min: 0, max: 1, step: 0.05 },
  { group: 'Recovery', path: 'model.recovery.wSleep', label: 'Gewicht Schlaf', min: 0, max: 1, step: 0.05 },
  { group: 'Recovery', path: 'model.recovery.wVital', label: 'Gewicht Vitalwerte', min: 0, max: 1, step: 0.05 },
  { group: 'Recovery', path: 'model.recovery.wSubj', label: 'Gewicht Gefühl (Morgencheck)', min: 0, max: 1, step: 0.05 },
  { group: 'Recovery', path: 'model.recovery.timing.goodUntilH', label: 'Morgencheck: Stunden mit vollem Gewicht', min: 1, max: 6, step: 0.5 },
  { group: 'Recovery', path: 'model.recovery.timing.lateWeight', label: 'Gewicht bei spätem Morgencheck', min: 0, max: 1, step: 0.05 },
  { group: 'Tagesform', path: 'model.form.lifestyle.halfLifeH', label: 'Halbwertszeit Koffein (h)', min: 3, max: 7, step: 0.5 },
  { group: 'Tagesform', path: 'model.form.lifestyle.residualSoft', label: 'Restkoffein, ab dem es zählt (mg)', min: 0, max: 150, step: 10 },
  { group: 'Recovery', path: 'model.recovery.spread', label: 'Spreizfaktor', min: 0.5, max: 3, step: 0.1 },
  { group: 'Recovery', path: 'model.recovery.red', label: 'Grenze rot unter', min: 10, max: 50, step: 1 },
  { group: 'Recovery', path: 'model.recovery.green', label: 'Grenze grün ab', min: 50, max: 90, step: 1 },
  { group: 'Sporterkennung', path: 'model.detect.overRhr', label: 'Puls über Ruhepuls', min: 10, max: 60, step: 5 },
  { group: 'Sporterkennung', path: 'model.detect.ofMax', label: 'oder Anteil des Maximalpulses', min: 0.4, max: 0.8, step: 0.05 },
  { group: 'Sporterkennung', path: 'model.detect.minMin', label: 'Mindestdauer (min)', min: 5, max: 60, step: 1 },
  { group: 'Sporterkennung', path: 'model.detect.gapMin', label: 'Pause überbrücken (min)', min: 1, max: 15, step: 1 },
  { group: 'Frühwarnung', path: 'model.warn.z', label: 'Abweichung für Infektwarnung (σ)', min: 0.5, max: 3, step: 0.1 },
  { group: 'Frühwarnung', path: 'model.warn.nights', label: 'Nächte nacheinander', min: 1, max: 5, step: 1 },
  { group: 'Frühwarnung', path: 'model.warn.rhrAbs', label: 'Ruhepuls-Wochenmedian über (bpm)', min: 70, max: 130, step: 1 },
  { group: 'Frühwarnung', path: 'model.warn.rhrRise', label: 'Anstieg über die 90-Tage-Baseline (bpm)', min: 3, max: 20, step: 1 },
  { group: 'Frühwarnung', path: 'model.warn.spo2Min', label: 'Blutsauerstoff nachts unter (%)', min: 80, max: 95, step: 1 },
  { group: 'Frühwarnung', path: 'model.warn.sleepH', label: 'Kurze Nacht unter (h)', min: 4, max: 8, step: 0.5 },
  { group: 'Frühwarnung', path: 'model.warn.moodMax', label: 'Glück gilt als niedrig bis', min: 0, max: 8, step: 1 },
  { group: 'Frühwarnung', path: 'model.warn.snoozeDays', label: 'Pause nach „Verstanden“ (Tage)', min: 1, max: 30, step: 1 },
  { group: 'Schlaf', path: 'model.sleep.wDuration', label: 'Gewicht Dauer', min: 0, max: 1, step: 0.05 },
  { group: 'Schlaf', path: 'model.sleep.wEfficiency', label: 'Gewicht Effizienz', min: 0, max: 1, step: 0.05 },
  { group: 'Schlaf', path: 'model.sleep.wStages', label: 'Gewicht Tief + REM', min: 0, max: 1, step: 0.05 },
  { group: 'Schlaf', path: 'model.sleep.wRegularity', label: 'Gewicht Regelmäßigkeit', min: 0, max: 1, step: 0.05 },
  { group: 'Schlaf', path: 'model.sleep.wCalm', label: 'Gewicht nächtliche Ruhe', min: 0, max: 1, step: 0.05 },
  { group: 'Schlaf', path: 'model.sleep.recNeedFrom', label: 'Mehrbedarf ab Recovery unter', min: 0, max: 100, step: 5 },
  { group: 'Schlaf', path: 'model.sleep.recNeedPerPoint', label: 'Mehrbedarf je Recovery-Punkt (h)', min: 0, max: 0.05, step: 0.002 },
  { group: 'Schlaf', path: 'model.sleep.debtFactor', label: 'Anteil der Schlafschuld', min: 0, max: 1, step: 0.05 },
  { group: 'Schlaf', path: 'model.sleep.extraCap', label: 'Mehrbedarf höchstens (h)', min: 0, max: 4, step: 0.25 },
  { group: 'Strain', path: 'model.strain.k', label: 'Teiler (Skalierung)', min: 100, max: 500, step: 10 },
  { group: 'Strain', path: 'model.strain.strengthFactor', label: 'Kraft-Zuschlag je Minute × RPE', min: 0, max: 1.5, step: 0.05 },
  { group: 'Strain', path: 'model.strain.defaultRpe', label: 'RPE, wenn nicht angegeben', min: 1, max: 10, step: 1 },
  { group: 'Tagesform', path: 'model.form.wR', label: 'Gewicht Recovery', min: 0, max: 1, step: 0.05 },
  { group: 'Tagesform', path: 'model.form.wS', label: 'Gewicht Schlaf', min: 0, max: 1, step: 0.05 },
  { group: 'Tagesform', path: 'model.form.wB', label: 'Gewicht Belastungsbalance', min: 0, max: 1, step: 0.05 },
  { group: 'Tagesform', path: 'model.form.wF', label: 'Gewicht Langzeit-Fitness', min: 0, max: 1, step: 0.05 },
  { group: 'Tagesform', path: 'model.form.lifestyle.alcohol', label: 'Abzug für Alkohol', min: 0, max: 10, step: 1 },
  { group: 'Tagesform', path: 'model.form.lifestyle.caffeineLate', label: 'Abzug für spätes Koffein', min: 0, max: 10, step: 1 },
  { group: 'Tagesform', path: 'model.form.lifestyle.water', label: 'Abzug für wenig Wasser', min: 0, max: 10, step: 1 },
  { group: 'Tagesform', path: 'model.form.lifestyle.cap', label: 'Logbuch-Abzug höchstens', min: 0, max: 20, step: 1 },
  { group: 'Tagesform', path: 'model.form.capFrom', label: 'Deckel ab Recovery unter', min: 0, max: 100, step: 5 },
  { group: 'Tagesform', path: 'model.form.capAdd', label: 'Deckel: Abstand zur Recovery', min: 0, max: 50, step: 5 },
  { group: 'Langzeit-Fitness', path: 'model.fitness.halfLife', label: 'Halbwertszeit (Tage)', min: 14, max: 120, step: 1 },
  { group: 'Langzeit-Fitness', path: 'model.fitness.activeTarget', label: 'Ziel Aktivminuten pro Woche', min: 60, max: 600, step: 10 },
  { group: 'Baseline', path: 'model.baselineWindow', label: 'Fenster (Tage)', min: 14, max: 60, step: 1 },
  { group: 'Baseline', path: 'model.baselineMinDays', label: 'Kalibriert ab (Tagen)', min: 5, max: 28, step: 1 },
  { group: 'Einsichten', path: 'analysis.minN', label: 'Mindestens Tage je Gruppe', min: 5, max: 30, step: 1 },
  { group: 'Einsichten', path: 'analysis.qThreshold', label: 'Fehlerrate (q) für „belastbar“', min: 0.01, max: 0.25, step: 0.01 },
];

export function clone(x) {
  return x == null ? x : JSON.parse(JSON.stringify(x));
}

function isObj(x) {
  return x && typeof x === 'object' && !Array.isArray(x);
}

export function deepMerge(base, over) {
  const out = clone(base);
  if (!isObj(over)) return out;
  for (const [k, v] of Object.entries(over)) {
    if (isObj(v) && isObj(out[k])) out[k] = deepMerge(out[k], v);
    else if (v !== undefined) out[k] = clone(v);
  }
  return out;
}

export function mergeSettings(saved) {
  return deepMerge(DEFAULTS, saved || {});
}

export function getPath(obj, path) {
  return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export function setPath(obj, path, value) {
  const keys = path.split('.');
  const out = clone(obj);
  let o = out;
  for (let i = 0; i < keys.length - 1; i++) {
    if (!isObj(o[keys[i]])) o[keys[i]] = {};
    o = o[keys[i]];
  }
  o[keys[keys.length - 1]] = value;
  return out;
}

/** Alter aus dem Geburtsjahr (oder dem alten Altersfeld); null, wenn nicht angegeben. */
export function ageOf(settings, now = new Date()) {
  const p = settings?.profile || {};
  if (p.birthYear) return now.getFullYear() - p.birthYear;
  if (p.age) return p.age;
  return null;
}

export function hrMaxOf(settings) {
  const p = settings.profile || {};
  if (p.hrMax) return p.hrMax;
  const age = ageOf(settings);
  return age ? Math.round(208 - 0.7 * age) : 190;
}

export function bmiOf(settings) {
  const { heightCm, weightKg } = settings?.profile || {};
  if (!heightCm || !weightKg) return null;
  return weightKg / (heightCm / 100) ** 2;
}
