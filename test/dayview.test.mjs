import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dauer, wischRichtung } from '../js/ui/dayView.js';

test('Dauer kurz und eindeutig', () => {
  assert.equal(dauer(55), '55 min');
  assert.equal(dauer(60), '1 h');
  assert.equal(dauer(220), '3 h 40 min');
  assert.equal(dauer(660), '11 h');
  assert.equal(dauer(null), '–');
});

test('Wischen: nur schnell und waagrecht blättert', () => {
  assert.equal(wischRichtung(-120, 10, 180), 1, 'nach links = nächster Tag');
  assert.equal(wischRichtung(120, 5, 180), -1, 'nach rechts = Tag davor');
  assert.equal(wischRichtung(-120, 10, 900), 0, 'langsames Ziehen liest nur ab');
  assert.equal(wischRichtung(-30, 0, 80), 0, 'zu kurz');
  assert.equal(wischRichtung(-80, 90, 150), 0, 'eher senkrecht');
});
