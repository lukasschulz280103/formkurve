// Apple Health direkt (Plugin @capgo/capacitor-health) und die Reise-Erkennung.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { healthKitAdapter, sampleAusHealth, trainingAusHealth } from '../js/platform/native-health.js';
import { healthAbgleich, abWann, autoFaellig, ERSTER_ABGLEICH_TAGE, UEBERLAPPUNG_H } from '../js/data/healthSync.js';
import { zonenWechsel, ortsSprung, verschiebungsKlasse, zonenName, jetlagTage, zeitzoneJetzt } from '../js/context/travel.js';
import { SLEEP } from '../js/data/normalize.js';

const ISO = (ms) => new Date(ms).toISOString();
const T = Date.UTC(2026, 11, 1, 22, 0);

test('Health: Werte, Schlafphasen (iOS und Android), Sauerstoff als Anteil, Trainings', () => {
  assert.deepEqual(sampleAusHealth({ value: 58, startDate: ISO(T), endDate: ISO(T), sourceName: 'Apple Watch von Lukas' }, 'hr'),
    [{ type: 'hr', t: T, e: T, v: 58, src: 'Apple Watch von Lukas' }]);
  assert.equal(sampleAusHealth({ value: 0.97, startDate: ISO(T), sourceName: 'Watch' }, 'spo2')[0].v, 97);
  assert.equal(sampleAusHealth({ value: 96, startDate: ISO(T), sourceName: 'Watch' }, 'spo2')[0].v, 96);
  assert.equal(sampleAusHealth({ value: 0, sleepState: 'deep', startDate: ISO(T), endDate: ISO(T + 3600000), sourceName: 'Zepp' }, 'sleep')[0].v, SLEEP.DEEP);
  const android = sampleAusHealth({ startDate: ISO(T), endDate: ISO(T + 7200000), sourceName: 'Garmin', stages: [
    { stage: 'light', startDate: ISO(T), endDate: ISO(T + 3600000) }, { stage: 'rem', startDate: ISO(T + 3600000), endDate: ISO(T + 7200000) },
  ] }, 'sleep');
  assert.deepEqual(android.map((x) => x.v), [SLEEP.CORE, SLEEP.REM]);
  assert.deepEqual(sampleAusHealth({ value: 'x', startDate: ISO(T) }, 'hr'), []);
  const w = trainingAusHealth({ workoutType: 'running', duration: 1800, totalEnergyBurned: 310.4, totalDistance: 5230, startDate: ISO(T), endDate: ISO(T + 1800000), sourceName: 'Connect' });
  assert.deepEqual([w.sport, w.kind, w.durMin, w.kcal, w.km, w.src], ['laufen', 'ausdauer', 30, 310, 5.23, 'Connect']);
});

test('Health: Adapter liest in Wochenstücken, ohne Grenze, und übersteht abgelehnte Typen', async () => {
  const aufrufe = [];
  const plugin = {
    isAvailable: async () => ({ available: true }),
    requestAuthorization: async (o) => { aufrufe.push(['auth', o.read.length]); return {}; },
    readSamples: async (o) => {
      aufrufe.push([o.dataType, o.limit]);
      if (o.dataType === 'bodyTemperature') throw new Error('nicht freigegeben');
      return { samples: o.dataType === 'heartRate' ? [{ value: 60, startDate: o.startDate, endDate: o.startDate, sourceName: 'Watch' }] : [] };
    },
    queryWorkouts: async () => ({ workouts: [] }),
  };
  const hk = healthKitAdapter(plugin);
  assert.ok(await hk.verfuegbar());
  await hk.authorize();
  const r = await hk.read({ von: ISO(T - 20 * 86400000), bis: ISO(T) });
  assert.equal(r.samples.filter((x) => x.type === 'hr').length, 3, '20 Tage = 3 Wochenstücke');
  assert.ok(aufrufe.filter(([t]) => t === 'heartRate').every(([, l]) => l === 0), 'limit 0 = alles');
});

test('Health-Abgleich: erster Abgleich 120 Tage, danach ab letztem Stand mit 36 h Überlappung', async () => {
  assert.equal(abWann({}, T), T - ERSTER_ABGLEICH_TAGE * 86400000);
  assert.equal(abWann({ bis: T - 86400000 }, T), T - 86400000 - UEBERLAPPUNG_H * 3600000);
  assert.equal(autoFaellig({ verbunden: true, zuletzt: T - 5 * 60000 }, T), false);
  assert.equal(autoFaellig({ verbunden: true, zuletzt: T - 20 * 60000 }, T), true);
  assert.equal(autoFaellig({ verbunden: true, auto: false }, T), false);
  assert.equal(autoFaellig({}, T), false);
  let gelesenAb = null;
  const adapter = { read: async ({ von }) => { gelesenAb = Date.parse(von); return { samples: [{ type: 'hr', t: T, e: T, v: 60, src: 'Watch' }, { type: 'hrv', t: T, e: T, v: 40, src: 'Zepp' }], workouts: [] }; } };
  const { zustand, zusammenfassung } = await healthAbgleich({ adapter, zustand: {}, speichern: async (s) => s.length, jetzt: T });
  assert.equal(gelesenAb, T - 120 * 86400000);
  assert.equal(zustand.bis, T);
  assert.deepEqual(zusammenfassung.quellen, { Watch: 1, Zepp: 1 });
  assert.equal(zusammenfassung.neu, 2);
});

test('Reise: Zonenwechsel ja, Sommerzeit und Nachbarland ohne Zeitunterschied nein', () => {
  const berlin = { zone: 'Europe/Berlin', offsetMin: 60 };
  assert.deepEqual(zonenWechsel(berlin, { zone: 'America/New_York', offsetMin: -300 }), { von: 'Europe/Berlin', nach: 'America/New_York', diffMin: -360 });
  assert.equal(zonenWechsel(berlin, { zone: 'Europe/Berlin', offsetMin: 120 }), null, 'Sommerzeit');
  assert.equal(zonenWechsel(berlin, { zone: 'Europe/Paris', offsetMin: 60 }), null, 'gleiche Uhrzeit');
  assert.equal(zonenWechsel(null, berlin), null, 'erster Start');
  assert.equal(verschiebungsKlasse(-360), 'gt3');
  assert.equal(verschiebungsKlasse(120), '1-3');
  assert.equal(zonenName('America/New_York'), 'New York');
  assert.ok(jetlagTage(360) > jetlagTage(-360), 'nach Osten dauert es länger');
  assert.deepEqual(ortsSprung({ lat: 53.55, lon: 9.99 }, { lat: 40.42, lon: -3.7 }).km > 1500, true);
  assert.equal(ortsSprung({ lat: 53.55, lon: 9.99 }, { lat: 53.6, lon: 10.1 }), null);
  const jetzt = zeitzoneJetzt(new Date(2026, 6, 1));
  assert.equal(jetzt.offsetMin, 120, 'Testlauf in Europe/Berlin, Sommer');
});
