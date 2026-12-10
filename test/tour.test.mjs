// Rundgang: Schritte, Ziele und wann er von allein startet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { STEPS, tourDue } from '../js/ui/tour.js';
import { mergeSettings } from '../js/core/config.js';
import { ROUTES, PROFILE_PAGES } from '../js/ui/state.js';

test('Jeder Schritt hat Titel, Text und eine gültige Route', () => {
  const ids = new Set();
  for (const s of STEPS) {
    assert.ok(s.id && !ids.has(s.id), `doppelte oder fehlende Nummer: ${s.id}`);
    ids.add(s.id);
    assert.ok(s.titel?.length > 2, `${s.id}: Titel`);
    assert.ok(s.text?.length > 40, `${s.id}: Text zu knapp`);
    if (s.route) assert.ok(ROUTES.includes(s.route), `${s.id}: Route ${s.route}`);
    if (s.sub && s.route === 'profil') assert.ok(PROFILE_PAGES.includes(s.sub), `${s.id}: Unterseite ${s.sub}`);
    if (s.home) assert.ok(['day', 'month'].includes(s.home), `${s.id}: Ansicht ${s.home}`);
  }
});

test('Der Rundgang kommt an allen vier Reitern vorbei', () => {
  const routen = new Set(STEPS.map((s) => s.route).filter(Boolean));
  for (const r of ROUTES) assert.ok(routen.has(r), `kein Schritt für ${r}`);
});

test('Er erklärt die wichtigen Stellen', () => {
  const ids = STEPS.map((s) => s.id);
  for (const muss of ['form', 'night', 'workouts', 'check', 'logbuch', 'verlauf', 'daten', 'backup', 'konto', 'einstellungen']) {
    assert.ok(ids.includes(muss), `Schritt ${muss} fehlt`);
  }
});

test('Die Ziele gibt es so auch in der Oberfläche', () => {
  // Grobe Gegenprobe: jede Auswahl muss als Klasse oder Beschriftung im Quelltext vorkommen
  const quelle = ['today.js', 'app.js', 'checkin.js', 'components.js', 'kopf.js']
    .map((f) => readFileSync(new URL(`../js/ui/${f}`, import.meta.url), 'utf8')).join('\n');
  for (const s of STEPS) {
    if (!s.ziel) continue;
    const klasse = /^\.([a-z-]+)/.exec(s.ziel);
    const label = /aria-label="([^"]+)"/.exec(s.ziel);
    if (label) assert.ok(quelle.includes(label[1]), `${s.id}: „${label[1]}“ kommt in der Oberfläche nicht vor`);
    else if (klasse) assert.ok(quelle.includes(`"${klasse[1]}`) || quelle.includes(`${klasse[1]}`), `${s.id}: Klasse ${klasse[1]} fehlt`);
  }
});

test('Von allein startet er nur, solange er nicht gesehen wurde', () => {
  assert.equal(tourDue(mergeSettings()), true);
  assert.equal(tourDue(mergeSettings({ tourSeen: '0.14.0' })), false);
  assert.equal(tourDue(null), false);
});

test('Die Karte des Rundgangs ist im Stylesheet vorgesehen', () => {
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  for (const k of ['.tour', '.tour-dim', '.tour-ring', '.tour-card']) assert.ok(css.includes(k), `${k} fehlt`);
});

test('Profil ist kein Reiter mehr, sondern das Bild oben rechts auf „Heute“', async () => {
  const app = readFileSync(new URL('../js/ui/app.js', import.meta.url), 'utf8');
  assert.ok(!/route: 'profil', label/.test(app));
  const heute = readFileSync(new URL('../js/ui/today.js', import.meta.url), 'utf8');
  assert.match(heute, /<\$\{Topbar\} profil title="Daily Overview"/);
  const { initialen } = await import('../js/ui/kopf.js');
  assert.equal(initialen('Lukas Schulz'), 'LS');
  assert.equal(initialen('lukas'), 'L');
  assert.equal(initialen(''), '');
});
