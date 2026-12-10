import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HOME_CARDS, cardOn, withCard, emptyCards } from '../js/ui/cards.js';
import { mergeSettings, DEFAULTS } from '../js/core/config.js';

test('Karten sind sichtbar, bis man sie ausblendet', () => {
  const s = mergeSettings();
  for (const c of HOME_CARDS) assert.equal(cardOn(s, c.id), true);
  const aus = withCard(s, 'night', false);
  assert.equal(cardOn(aus, 'night'), false);
  assert.equal(cardOn(aus, 'sleep'), true, 'andere Karten bleiben unberührt');
  assert.equal(cardOn(withCard(aus, 'night', true), 'night'), true);
  // Eine Karte, die es noch nicht gibt, gilt als sichtbar
  assert.equal(cardOn(s, 'gibtesnicht'), true);
});

test('Ausgeblendete Karten überleben das Zusammenführen der Einstellungen', () => {
  const gespeichert = { display: { cards: { night: false }, theme: 'light' } };
  const s = mergeSettings(gespeichert);
  assert.equal(cardOn(s, 'night'), false);
  assert.equal(cardOn(s, 'load'), true);
  assert.equal(s.display.palette, 'rot', 'die neue Farbvariante kommt als Standard dazu');
  assert.equal(s.display.theme, 'light');
});

test('Farbvariante: rot als Standard, schiefer weiter wählbar', () => {
  assert.equal(DEFAULTS.display.palette, 'rot');
  assert.equal(mergeSettings({ display: { palette: 'schiefer' } }).display.palette, 'schiefer');
});

test('Karten ohne Daten erkennt die App aus dem Datenbericht', () => {
  const row = (type, status) => ({ type, status });
  const alles = { rows: ['hrv', 'hr', 'rhr', 'resp', 'spo2', 'wtemp', 'sleep', 'steps', 'energy'].map((t) => row(t, 'ok')) };
  assert.deepEqual(emptyCards(alles), []);
  // Ohne Schlafanalyse bietet sich die Schlafkarte zum Ausblenden an
  const ohneSchlaf = { rows: alles.rows.map((r) => (r.type === 'sleep' ? row('sleep', 'none') : r)) };
  assert.deepEqual(emptyCards(ohneSchlaf), ['sleep']);
  // Fehlen alle Nachtwerte, auch die Karte „Letzte Nacht“ – Belastung lebt noch von Schritten
  const ohneNacht = { rows: alles.rows.map((r) => (['hrv', 'hr', 'rhr', 'resp', 'spo2', 'wtemp'].includes(r.type) ? row(r.type, 'none') : r)) };
  assert.deepEqual(emptyCards(ohneNacht).sort(), ['daily', 'detect', 'night'], 'ohne Puls gibt es weder Erkennung noch Tagesverlauf');
  const ohneAlles = { rows: alles.rows.map((r) => row(r.type, 'none')) };
  assert.deepEqual(emptyCards(ohneAlles).sort(), ['daily', 'detect', 'load', 'night', 'sleep']);
  // Ein einziger vorhandener Wert reicht, damit die Karte etwas zeigt
  const nurPuls = { rows: alles.rows.map((r) => (r.type === 'hr' ? row('hr', 'ok') : row(r.type, 'none'))) };
  assert.ok(!emptyCards(nurPuls).includes('night'));
  assert.ok(!emptyCards(nurPuls).includes('load'));
  assert.ok(!emptyCards(nurPuls).includes('detect'), 'die Erkennung braucht nur den Puls');
  assert.ok(!emptyCards(nurPuls).includes('daily'), 'der Tagesverlauf lebt vom Puls');
  // Ohne Bericht gibt es keine Empfehlung
  assert.deepEqual(emptyCards(null), []);
  // Karten ohne Messwerte stehen nie auf der Liste
  for (const id of ['rings', 'periods', 'contrib', 'hints', 'environment']) {
    assert.ok(!emptyCards(ohneNacht).includes(id), id);
  }
});

test('Kachelgrößen lassen sich je Karte setzen', async () => {
  const { cardSize, withCardSize, CARD_SIZES, KURZ_SIZES, SIZE_IDS } = await import('../js/ui/cards.js');
  const { mergeSettings } = await import('../js/core/config.js');
  const s = mergeSettings();
  assert.equal(cardSize(s, 'environment'), 'voll', 'ohne Angabe bleibt alles wie bisher');
  const klein = withCardSize(s, 'environment', 'klein');
  assert.equal(cardSize(klein, 'environment'), 'klein');
  assert.equal(cardSize(klein, 'night'), 'voll', 'andere Karten bleiben unberührt');
  // Unsinnige Werte fallen auf „voll“ zurück, gespeicherte Größen überleben das Zusammenführen
  assert.equal(cardSize(withCardSize(s, 'night', 'riesig'), 'night'), 'voll');
  assert.equal(cardSize({}, 'night'), 'voll');
  assert.equal(cardSize(mergeSettings(klein), 'environment'), 'klein');
  // Zwei Größen zeigen nur die Kurzfassung
  assert.deepEqual([...KURZ_SIZES].sort(), ['klein', 'mittel']);
  assert.deepEqual(SIZE_IDS, CARD_SIZES.map((x) => x.id));
  assert.ok(CARD_SIZES.every((x) => x.label && x.hint));
});

test('Reihenfolge der Karten: gespeichert, neue an gewohnter Stelle, ausgeblendete bleiben', async () => {
  const { cardOrder, withCardOrder, HOME_CARDS, nextSize } = await import('../js/ui/cards.js');
  const std = HOME_CARDS.map((c) => c.id);
  assert.deepEqual(cardOrder({ display: {} }), std);
  // Gespeichert ohne „journal“ (ältere Version): taucht vor „periods“ wieder auf
  const alt = { display: { cardOrder: std.filter((x) => x !== 'journal').reverse() } };
  const o = cardOrder(alt);
  assert.equal(o.length, std.length);
  // Sichtbar sind nur drei; ihre neue Folge ersetzt ihre Plätze, der Rest bleibt
  const s0 = { display: {} };
  const s1 = withCardOrder(s0, ['load', 'rings', 'sleep']);
  const n = s1.display.cardOrder;
  assert.equal(n.length, std.length);
  assert.deepEqual(n.filter((x) => ['load', 'rings', 'sleep'].includes(x)), ['load', 'rings', 'sleep']);
  assert.equal(n.indexOf('periods'), std.indexOf('periods'));
  assert.equal(nextSize('journal', 'voll'), 'voll');
  assert.equal(nextSize('daily', 'voll'), 'klein');
});

test('Verschieben im Bearbeiten-Modus', async () => {
  const { verschiebe } = await import('../js/ui/bearbeiten.js');
  assert.deepEqual(verschiebe(['a', 'b', 'c', 'd'], 'a', 'c'), ['b', 'c', 'a', 'd']);
  assert.deepEqual(verschiebe(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c']);
  const l = ['a', 'b'];
  assert.equal(verschiebe(l, 'a', 'a'), l);
});
