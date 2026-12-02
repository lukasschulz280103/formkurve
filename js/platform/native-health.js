// Apple Health in der nativen App: direkt aus HealthKit lesen, statt eine Exportdatei zu
// verlangen. Herauskommt genau das, was auch der Import liefert – Pakete mit
// { type, t, e, v, src } und Trainings –, damit dahinter nichts anders ist.
//
// Die HealthKit-Typen, die Formkurve braucht:
//   HKQuantityTypeIdentifierHeartRate                       → hr
//   HKQuantityTypeIdentifierRestingHeartRate                → rhr
//   HKQuantityTypeIdentifierHeartRateVariabilitySDNN        → hrv
//   HKQuantityTypeIdentifierRespiratoryRate                 → resp
//   HKQuantityTypeIdentifierOxygenSaturation                → spo2
//   HKQuantityTypeIdentifierAppleSleepingWristTemperature   → temp
//   HKQuantityTypeIdentifierStepCount                       → steps
//   HKQuantityTypeIdentifierActiveEnergyBurned              → energy
//   HKQuantityTypeIdentifierBodyMass                        → mass
//   HKQuantityTypeIdentifierVO2Max                          → vo2
//   HKCategoryTypeIdentifierSleepAnalysis                   → sleep (mit Phasen)
//   HKWorkoutType                                           → Trainings
import { normalizeValue } from '../data/normalize.js';

export const HK_TYPEN = {
  HKQuantityTypeIdentifierHeartRate: 'hr',
  HKQuantityTypeIdentifierRestingHeartRate: 'rhr',
  HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'hrv',
  HKQuantityTypeIdentifierRespiratoryRate: 'resp',
  HKQuantityTypeIdentifierOxygenSaturation: 'spo2',
  HKQuantityTypeIdentifierAppleSleepingWristTemperature: 'wtemp',
  HKQuantityTypeIdentifierStepCount: 'steps',
  HKQuantityTypeIdentifierActiveEnergyBurned: 'energy',
  HKQuantityTypeIdentifierBodyMass: 'mass',
  HKQuantityTypeIdentifierVO2Max: 'vo2',
};

export function healthKitAdapter(plugin) {
  return {
    /** Einmal die Freigabe erbitten – ohne sie liefert HealthKit nichts, ohne Fehler. */
    async authorize() {
      return plugin.requestAuthorization({ read: [...Object.keys(HK_TYPEN), 'HKCategoryTypeIdentifierSleepAnalysis', 'HKWorkoutTypeIdentifier'] });
    },
    async read({ von, bis = new Date().toISOString(), typen = Object.keys(HK_TYPEN) } = {}) {
      const samples = [];
      for (const hk of typen) {
        const art = HK_TYPEN[hk];
        if (!art) continue;
        const rows = await plugin.queryQuantitySamples({ sampleName: hk, startDate: von, endDate: bis, limit: 0 });
        for (const r of (rows?.resultData || rows || [])) {
          const info = {};
          const v = normalizeValue(art, r.value, r.unitName || r.unit, info);
          if (v === null) continue;
          samples.push({ type: art, t: Date.parse(r.startDate), e: Date.parse(r.endDate || r.startDate), v, src: r.sourceName || 'HealthKit' });
        }
      }
      const schlaf = await plugin.queryCategorySamples({ sampleName: 'HKCategoryTypeIdentifierSleepAnalysis', startDate: von, endDate: bis, limit: 0 }).catch(() => null);
      for (const r of (schlaf?.resultData || [])) {
        samples.push({ type: 'sleep', t: Date.parse(r.startDate), e: Date.parse(r.endDate), v: r.value, src: r.sourceName || 'HealthKit' });
      }
      const trainings = await plugin.queryWorkouts({ startDate: von, endDate: bis }).catch(() => null);
      const workouts = (trainings?.resultData || []).map((w) => ({
        t: Date.parse(w.startDate),
        e: Date.parse(w.endDate),
        src: w.sourceName || 'HealthKit',
        act: w.workoutActivityId ?? w.activityType ?? null,
        durMin: Math.round((Date.parse(w.endDate) - Date.parse(w.startDate)) / 60000),
        kcal: w.totalEnergyBurned ?? null,
        km: w.totalDistance ? w.totalDistance / 1000 : null,
      }));
      return { samples, workouts };
    },
  };
}
