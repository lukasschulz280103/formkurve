// Reiter „Training“: Wochenbilanz, Bestwerte, GPX/TCX, doppelte Einheiten, 5-Minuten-Zeiten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wochenBilanz, bestwerte, belastungsHinweis, montagVon } from '../js/model/trainingWeek.js';
import { readTrack, istTrack, sportAus } from '../js/import/track.js';
import { ohneDoppelte } from '../js/journal/sessions.js';
import { rund5 } from '../js/ui/components.js';

const w = (date, sport, durMin, extra = {}) => ({ date, sport, kind: sport === 'kraft' ? 'kraft' : 'ausdauer', durMin, t: Date.parse(`${date}T18:00:00`), ...extra });

test('Woche: Montag bis Sonntag, Stress zählt nicht, Kraft-Tage einzeln', () => {
  assert.equal(montagVon('2026-12-06'), '2026-11-30'); // Sonntag → Montag davor
  const l = [w('2026-11-30', 'laufen', 40, { km: 8 }), w('2026-12-01', 'kraft', 60), w('2026-12-01', 'kraft', 20), w('2026-12-03', 'kraft', 45),
    w('2026-12-02', 'andere', 90, { stress: true }), w('2026-11-29', 'laufen', 30)];
  const b = wochenBilanz(l, '2026-12-04');
  assert.equal(b.minuten, 165);
  assert.equal(b.einheiten, 4);
  assert.equal(b.kraftTage, 2);
  assert.equal(b.km, 8);
  assert.equal(b.anteil, 1);
  assert.equal(wochenBilanz(l, '2026-12-04', -1).minuten, 30);
  assert.equal(belastungsHinweis(1.6, 80).ton, 'warn');
  assert.equal(belastungsHinweis(1.0, 20).ton, 'warn', 'niedrige Erholung geht vor');
});

test('Bestwerte: längste, weiteste, schnellste (ab 1 km)', () => {
  const b = bestwerte([w('2026-11-01', 'laufen', 30, { km: 6 }), w('2026-11-08', 'laufen', 60, { km: 10 }), w('2026-11-09', 'laufen', 5, { km: 0.5 })]);
  assert.equal(b[0].laengste.durMin, 60);
  assert.equal(b[0].weiteste.km, 10);
  assert.equal(b[0].schnellste.date, '2026-11-01', '5:00/km schlägt 6:00/km, 0,5 km zählt nicht');
});

test('GPX (Strava) und TCX (Garmin): Training mit Strecke und Puls', () => {
  const pts = Array.from({ length: 31 }, (_, i) => `<trkpt lat="${(47.37 + i * 0.001).toFixed(4)}" lon="8.54"><time>2026-12-01T17:${String(i).padStart(2, '0')}:00Z</time><extensions><gpxtpx:TrackPointExtension><gpxtpx:hr>${130 + i}</gpxtpx:hr></gpxtpx:TrackPointExtension></extensions></trkpt>`).join('');
  const gpx = `<?xml version="1.0"?><gpx creator="StravaGPX" version="1.1"><trk><name>Abendlauf</name><type>running</type><trkseg>${pts}</trkseg></trk></gpx>`;
  assert.ok(istTrack(gpx));
  const g = readTrack(gpx);
  assert.equal(g.quelle, 'Strava');
  assert.deepEqual([g.workouts[0].sport, g.workouts[0].durMin, g.workouts[0].maxHr], ['laufen', 30, 160]);
  assert.ok(Math.abs(g.workouts[0].km - 3.34) < 0.05, `Strecke ${g.workouts[0].km}`);
  assert.equal(g.samples.length, 31);
  const tcx = `<TrainingCenterDatabase><Activities><Activity Sport="Biking"><Lap StartTime="2026-12-01T07:00:00Z"><TotalTimeSeconds>3600</TotalTimeSeconds><DistanceMeters>25000</DistanceMeters><Calories>620</Calories><Track>
    <Trackpoint><Time>2026-12-01T07:00:00Z</Time><DistanceMeters>0</DistanceMeters><HeartRateBpm><Value>120</Value></HeartRateBpm></Trackpoint>
    <Trackpoint><Time>2026-12-01T07:59:00Z</Time><DistanceMeters>24900</DistanceMeters><HeartRateBpm><Value>150</Value></HeartRateBpm></Trackpoint>
    </Track></Lap></Activity></Activities><Author><Name>Garmin Connect</Name></Author></TrainingCenterDatabase>`;
  const t = readTrack(tcx).workouts[0];
  assert.deepEqual([t.sport, t.durMin, t.km, t.kcal, t.avgHr, t.src], ['radfahren', 60, 25, 620, 135, 'Garmin Connect']);
  assert.equal(sportAus('Padel Match'), 'padel');
});

test('Dieselbe Einheit aus zwei Quellen erscheint einmal – die mit mehr Angaben', () => {
  const t = Date.parse('2026-12-01T18:00:00');
  const health = { src: 'Strava', t: t + 20000, e: t + 1800000, durMin: 30, sport: 'laufen' };
  const datei = { src: 'Strava Datei', t, e: t + 1810000, durMin: 30, sport: 'laufen', km: 5.2, avgHr: 150 };
  const anderes = { src: 'Zepp', t: t + 3600000, e: t + 5400000, durMin: 30 };
  const r = ohneDoppelte([health, datei, anderes]);
  assert.equal(r.length, 2);
  assert.equal(r[0].km, 5.2);
  // Was der Nutzer bearbeitet hat, bleibt
  assert.equal(ohneDoppelte([health, datei], { [`Strava|${t + 20000}`]: { sport: 'laufen' } })[0].src, 'Strava');
});

test('Uhrzeiten nur in 5-Minuten-Schritten', () => {
  assert.equal(rund5('07:23'), '07:25');
  assert.equal(rund5('07:22'), '07:20');
  assert.equal(rund5('23:58'), '23:55');
  assert.equal(rund5('9:05'), '09:05');
  assert.equal(rund5(''), '');
});

import { num } from '../js/ui/format.js';
test('Zahlen mit drei Nachkommastellen (p- und q-Werte der Einsichten)', () => {
  assert.equal(num(0.0123, 3), '0,012');
  assert.equal(num(1234.5, 0), '1.235');
  assert.equal(num(1, 9), '1,000000', 'mehr als 6 Stellen wird gedeckelt statt zu werfen');
});
