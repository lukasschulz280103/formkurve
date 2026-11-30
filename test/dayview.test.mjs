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

import { achse, inAbschnitte } from '../js/ui/dayView.js';

test('Achse: runde Grenzen, die alle Werte umfassen', () => {
  const [lo, hi] = achse(37, 197);
  assert.ok(lo <= 37 && hi >= 197);
  assert.equal(lo % 50, 0);
  assert.equal(hi % 50, 0);
  assert.deepEqual(achse(0, 100, true), [0, 100]);
});

test('Abschnitte: Summe je Stunde und Spanne je Abschnitt', () => {
  const pts = [{ t: 0, v: 10 }, { t: 1000, v: 30 }, { t: 3600000, v: 5 }];
  assert.deepEqual(inAbschnitte(pts, [0, 3600000, 7200000], 'balken').map((x) => x.v), [40, 5]);
  const sp = inAbschnitte(pts, [0, 3600000, 7200000], 'spanne');
  assert.equal(sp[0].lo, 10);
  assert.equal(sp[0].hi, 30);
  assert.equal(sp[1].n, 1);
});
