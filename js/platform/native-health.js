// Apple Health (iPhone) und Health Connect (Android) in der nativen App, über das Plugin
// @capgo/capacitor-health (MPL-2.0, registriert als `Health`). Herauskommt dasselbe wie beim
// Import: Messwerte `{ type, t, e, v, src }` und Trainings – `src` ist die Quelle, die das Gerät
// in Health eingetragen hat (z. B. „Apple Watch von Lukas“, „Zepp“, „Connect“).
//
// So kommen auch Geräte ohne offene Bluetooth-Schnittstelle in die App: Sie schreiben in Health
// (Apple Watch, Garmin Connect, Oura, Withings, Polar Flow, Zepp …), Formkurve liest dort.
import { SLEEP } from '../data/normalize.js';
import { coarseKind } from '../model/sports.js';

/** Health-Datentyp des Plugins → Typ in Formkurve. */
export const HEALTH_TYPEN = {
  heartRate: 'hr',
  restingHeartRate: 'rhr',
  heartRateVariability: 'hrv', // iOS: SDNN in ms
  respiratoryRate: 'resp',
  oxygenSaturation: 'spo2',
  steps: 'steps',
  calories: 'energy', // aktive Energie
  weight: 'mass',
  bodyTemperature: 'btemp',
  sleep: 'sleep',
};

const SCHLAF = { inBed: SLEEP.INBED, asleep: SLEEP.ASLEEP, awake: SLEEP.AWAKE, rem: SLEEP.REM, deep: SLEEP.DEEP, light: SLEEP.CORE };

const SPORT = {
  running: 'laufen', cycling: 'radfahren', swimming: 'schwimmen', rowing: 'rudern', hiking: 'wandern', walking: 'gehen',
  functionalStrengthTraining: 'kraft', traditionalStrengthTraining: 'kraft', highIntensityIntervalTraining: 'hiit', crossTraining: 'crossfit',
  elliptical: 'crosstrainer', soccer: 'fussball', basketball: 'basketball', volleyball: 'volleyball', handball: 'handball', tennis: 'tennis',
  tableTennis: 'tischtennis', badminton: 'badminton', squash: 'squash', paddleSports: 'padel', hockey: 'hockey', golf: 'golf', yoga: 'yoga',
  pilates: 'pilates', flexibility: 'dehnen', dance: 'tanzen', martialArts: 'kampfsport', boxing: 'kampfsport', kickboxing: 'kampfsport',
  climbing: 'klettern', equestrianSports: 'reiten', downhillSkiing: 'ski', crossCountrySkiing: 'ski', snowboarding: 'ski',
};

const TAG = 86400000;

/** Einen Health-Messwert in das Format von Formkurve übersetzen (null = unbrauchbar). */
export function sampleAusHealth(r, typ) {
  const t = Date.parse(r.startDate);
  const e = Date.parse(r.endDate || r.startDate);
  const src = r.sourceName || 'Apple Health';
  if (!Number.isFinite(t)) return [];
  if (typ === 'sleep') {
    // Android liefert Phasen in `stages`, iOS je Phase einen eigenen Eintrag mit `sleepState`
    if (Array.isArray(r.stages) && r.stages.length) {
      return r.stages.map((s) => ({ type: 'sleep', t: Date.parse(s.startDate), e: Date.parse(s.endDate), v: SCHLAF[s.stage] ?? SLEEP.ASLEEP, src }))
        .filter((x) => Number.isFinite(x.t) && x.e > x.t);
    }
    return e > t ? [{ type: 'sleep', t, e, v: SCHLAF[r.sleepState] ?? SLEEP.ASLEEP, src }] : [];
  }
  let v = Number(r.value);
  if (!Number.isFinite(v)) return [];
  // Sauerstoff kommt je nach Plattform als Anteil (0,97) oder in Prozent
  if (typ === 'spo2' && v <= 1) v *= 100;
  return [{ type: typ, t, e, v, src }];
}

export function trainingAusHealth(w) {
  const t = Date.parse(w.startDate);
  const e = Date.parse(w.endDate);
  if (!Number.isFinite(t) || !Number.isFinite(e)) return null;
  const sport = SPORT[w.workoutType] || 'andere';
  return {
    t, e,
    src: w.sourceName || 'Apple Health',
    sport,
    kind: coarseKind(sport),
    durMin: Math.round((w.duration || (e - t) / 1000) / 60),
    kcal: Number.isFinite(w.totalEnergyBurned) ? Math.round(w.totalEnergyBurned) : null,
    km: Number.isFinite(w.totalDistance) && w.totalDistance > 0 ? Math.round(w.totalDistance) / 1000 : null,
  };
}

export function healthKitAdapter(plugin) {
  return {
    async verfuegbar() {
      try {
        const r = await plugin.isAvailable();
        return r?.available !== false;
      } catch {
        return false;
      }
    },

    /** Leserechte erbitten. iOS sagt aus Datenschutzgründen nicht, was abgelehnt wurde – abgelehnte Typen liefern einfach nichts. */
    async authorize() {
      return plugin.requestAuthorization({ read: [...Object.keys(HEALTH_TYPEN), 'workouts'], write: [] });
    },

    /**
     * Alles im Zeitraum lesen, in Wochenstücken (Pulsreihen einer Uhr sind groß).
     * `onFortschritt(anteil)` meldet den Stand.
     */
    async read({ von, bis = new Date().toISOString(), typen = Object.keys(HEALTH_TYPEN), onFortschritt = () => {} } = {}) {
      const start = Date.parse(von);
      const ende = Date.parse(bis);
      const stuecke = [];
      for (let a = start; a < ende; a += 7 * TAG) stuecke.push([a, Math.min(ende, a + 7 * TAG)]);
      const samples = [];
      const schritte = typen.length * stuecke.length + 1;
      let n = 0;
      for (const ht of typen) {
        const typ = HEALTH_TYPEN[ht];
        if (!typ) continue;
        for (const [a, b] of stuecke) {
          const r = await plugin.readSamples({ dataType: ht, startDate: new Date(a).toISOString(), endDate: new Date(b).toISOString(), limit: 0, ascending: true })
            .catch(() => null); // nicht freigegeben oder auf dieser Plattform unbekannt
          for (const x of r?.samples || []) samples.push(...sampleAusHealth(x, typ));
          onFortschritt(++n / schritte);
        }
      }
      const tr = await plugin.queryWorkouts({ startDate: new Date(start).toISOString(), endDate: new Date(ende).toISOString(), limit: 0, ascending: true }).catch(() => null);
      const workouts = (tr?.workouts || []).map(trainingAusHealth).filter(Boolean);
      onFortschritt(1);
      return { samples, workouts };
    },
  };
}
