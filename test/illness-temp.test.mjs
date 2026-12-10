import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXPOSURES, illnessRisk, koerperTemp } from '../js/analysis/illness.js';

const tage = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
const res = (btemp) => ({ dates: tage, days: new Map(tage.map((d, i) => [d, { date: d, context: { tMin: -5 }, btemp: i === 4 ? btemp : undefined }])) });
const leer = new Map();

test('Infektgefahr: Außentemperatur der Nacht zählt nicht mehr', () => {
  assert.ok(!EXPOSURES.some((e) => e.id === 'cold'));
  const r = illnessRisk({ results: res(undefined), survey: leer, journal: leer });
  assert.equal(r.score, 0);
  assert.ok(!r.parts.some((p) => /temperatur/i.test(p.label)));
});

test('Infektgefahr: gemessene Körpertemperatur zählt nur, wenn vorhanden', () => {
  assert.equal(koerperTemp(res(undefined), tage[0], tage[4]), null);
  assert.equal(illnessRisk({ results: res(37.0), survey: leer, journal: leer }).score, 0);
  assert.equal(illnessRisk({ results: res(37.7), survey: leer, journal: leer }).score, 25);
  const f = illnessRisk({ results: res(38.6), survey: leer, journal: leer });
  assert.equal(f.score, 50);
  assert.match(f.parts[0].text, /Fieber/);
});
