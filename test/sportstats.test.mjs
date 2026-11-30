// Durchschnitte je Sportart und ihr Verlauf über die Monate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sportStats, sportTrend } from '../js/ui/workouts.js';

const w = (date, sport, durMin, extra = {}) => ({
  date, sport, durMin, t: new Date(`${date}T18:00:00`).getTime(), key: `${date}-${sport}-${durMin}`, ...extra,
});

const liste = [
  w('2026-09-02', 'laufen', 30, { km: 5, avgHr: 150, kcal: 320 }),
  w('2026-09-20', 'laufen', 50, { km: 10, avgHr: 158, kcal: 620 }),
  w('2026-10-05', 'laufen', 60, { km: 12, avgHr: 152 }),
  w('2026-10-12', 'kraft', 45, { avgHr: 110 }),
  w('2026-11-01', 'kraft', 60),
  w('2026-11-03', 'radfahren', 90, { km: 40, avgHr: 130 }),
  w('2026-11-04', 'laufen', 20, { km: 3, avgHr: 170, stress: true }), // als Stress markiert
];

test('Je Sportart kommen Anzahl, Dauer, Strecke, Tempo und Puls zusammen', () => {
  const s = sportStats(liste);
  const ids = s.map((x) => x.id);
  assert.deepEqual(ids, ['laufen', 'kraft', 'radfahren'], 'nach Gesamtminuten sortiert: 140, 105, 90');

  const lauf = s.find((x) => x.id === 'laufen');
  assert.equal(lauf.n, 3, 'die als Stress markierte Einheit zählt nicht mit');
  assert.equal(lauf.min, 140);
  assert.equal(lauf.km, 27);
  assert.equal(lauf.dauerØ, 140 / 3);
  assert.equal(lauf.kmØ, 9);
  // Tempo aus den Summen, nicht als Mittel der Einzeltempos
  assert.equal(lauf.tempo, '5:11 min/km', `Tempo war ${lauf.tempo}`);
  // Puls nach Dauer gewichtet: eine kurze schnelle Einheit zieht den Schnitt nicht hoch
  const erwartet = (150 * 30 + 158 * 50 + 152 * 60) / 140;
  assert.ok(Math.abs(lauf.hrØ - erwartet) < 1e-9);
  assert.equal(lauf.erste, '2026-09-02');
  assert.equal(lauf.letzte, '2026-10-05');
  // Energie nur über die Einheiten, die welche haben
  assert.equal(lauf.kcal, 940);

  const rad = s.find((x) => x.id === 'radfahren');
  assert.equal(rad.tempo, '26,7 km/h', `Radtempo war ${rad.tempo}`);

  const kraft = s.find((x) => x.id === 'kraft');
  assert.equal(kraft.kmØ, null, 'ohne Strecke keine erfundene Strecke');
  assert.equal(kraft.tempo, null);
  assert.equal(kraft.kcalØ, null);
});

test('Der Verlauf zeigt Monat für Monat, ob es besser wird', () => {
  const t = sportTrend(liste, 'laufen');
  assert.deepEqual(t.map((x) => x.monat), ['2026-09', '2026-10'], 'der Stress-Eintrag im November fällt raus');
  assert.equal(t[0].n, 2);
  assert.equal(t[0].min, 80);
  assert.equal(t[0].kmØ, 7.5);
  assert.equal(t[1].n, 1);
  assert.equal(t[1].kmØ, 12);
  assert.ok(t[1].dauerØ > t[0].dauerØ);

  // Ohne Filter zählen alle Sportarten zusammen
  const alle = sportTrend(liste, null);
  assert.deepEqual(alle.map((x) => x.monat), ['2026-09', '2026-10', '2026-11']);
  assert.equal(alle[2].n, 2, 'November: Kraft und Rad, ohne die Stress-Einheit');
});

test('Ohne Einheiten gibt es keine Statistik', () => {
  assert.deepEqual(sportStats([]), []);
  assert.deepEqual(sportTrend([], 'laufen'), []);
  assert.deepEqual(sportStats([w('2026-11-01', 'laufen', 30, { stress: true })]), []);
});
