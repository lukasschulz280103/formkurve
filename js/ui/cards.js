// Welche Karten auf „Heute“ erscheinen. Ausgeblendete stehen in display.cards auf false,
// damit neue Karten künftiger Versionen von selbst sichtbar sind.
// `needs` nennt die Messwerte, ohne die eine Karte leer bliebe – daran erkennt die App,
// welche Karten sich zum Ausblenden anbieten.

export const HOME_CARDS = [
  { id: 'rings', label: 'Ringe: Recovery, Schlaf, Belastung', needs: [], hint: 'Die drei Ringe unter der Tagesform.' },
  { id: 'journal', label: 'Logbuch heute', needs: [], hint: 'Wasser, Koffein, Glück, Sport und Arbeit von heute mit Schnelleingabe.', nurVoll: true },
  { id: 'periods', label: 'Tagesform im Schnitt', needs: [], hint: 'Säulen je Woche oder Monat.' },
  { id: 'contrib', label: 'Was deine Recovery bewegt', needs: [], hint: 'Anteile von HRV, Puls, Schlaf und Gefühl.' },
  { id: 'hints', label: 'Hinweise des Tages', needs: [], hint: 'Kurze Beobachtungen zum Tag.' },
  { id: 'daily', label: 'Stress & Tagesverlauf', needs: ['hr'], hint: 'Stresslevel, Puls und auflaufende Last über den Tag, Stunde für Stunde.' },
  { id: 'night', label: 'Letzte Nacht', needs: ['hrv', 'hr', 'rhr', 'resp', 'spo2', 'wtemp'], hint: 'HRV, Ruhepuls, Atemfrequenz, Blutsauerstoff, Hauttemperatur.' },
  { id: 'sleep', label: 'Schlaf', needs: ['sleep'], hint: 'Dauer, Effizienz, Tiefschlaf und REM.' },
  { id: 'detect', label: 'War das Sport?', needs: ['hr'], hint: 'Fragt nach, wenn der Puls lange erhöht war, ohne dass ein Training eingetragen ist.' },
  { id: 'workouts', label: 'Letzte Trainings', needs: [], hint: 'Die letzten Einheiten mit Dauer, Strecke, Puls und Energie.' },
  { id: 'load', label: 'Belastung', needs: ['hr', 'steps', 'energy'], hint: 'Last, Aktivminuten, Schritte, Energie, Trainings.' },
  { id: 'environment', label: 'Umwelt', needs: [], hint: 'Wetter, Luft und Pollen am Ort.' },
];

export const CARD = Object.fromEntries(HOME_CARDS.map((c) => [c.id, c]));

/**
 * Kachelgrößen wie auf dem Startbildschirm des iPhones. Die Maße ergeben sich aus der
 * Breite des Inhalts: „klein“ ist ein Quadrat über die halbe Breite, „mittel“ ist genauso
 * hoch, aber über die ganze Breite, „groß“ ist ein Quadrat über die ganze Breite.
 * „Voll“ ist die gewohnte Karte: ganze Breite, Höhe nach Inhalt.
 */
export const CARD_SIZES = [
  { id: 'klein', label: 'Klein', hint: 'Halbe Breite, quadratisch. Nur der wichtigste Wert.' },
  { id: 'mittel', label: 'Mittel', hint: 'Ganze Breite, so hoch wie eine kleine Kachel.' },
  { id: 'gross', label: 'Groß', hint: 'Ganze Breite, quadratisch.' },
  { id: 'voll', label: 'Voll', hint: 'Ganze Breite, Höhe nach Inhalt.' },
];
export const SIZE_IDS = CARD_SIZES.map((s) => s.id);
/** Kachelgrößen, bei denen nur eine Kurzfassung hineinpasst. */
export const KURZ_SIZES = new Set(['klein', 'mittel']);

/** Welche Größe hat diese Karte? Ohne Angabe die gewohnte volle Breite. */
export function cardSize(settings, id) {
  const v = settings?.display?.cardSizes?.[id];
  return SIZE_IDS.includes(v) ? v : 'voll';
}

/** Neue Einstellungen mit geänderter Kachelgröße. */
export function withCardSize(settings, id, size) {
  const next = SIZE_IDS.includes(size) ? size : 'voll';
  return { ...settings, display: { ...settings.display, cardSizes: { ...settings.display?.cardSizes, [id]: next } } };
}

/** Ist die Karte eingeschaltet? Unbekannt oder nicht gesetzt heißt sichtbar. */
export function cardOn(settings, id) {
  return settings?.display?.cards?.[id] !== false;
}

/** Neue Einstellungen mit geänderter Sichtbarkeit einer Karte. */
export function withCard(settings, id, on) {
  return { ...settings, display: { ...settings.display, cards: { ...settings.display.cards, [id]: on } } };
}

/**
 * Karten, für die gar keine Messwerte ankommen. `report` ist der Bericht aus
 * model/coverage.js; ohne Bericht gibt es nichts zu empfehlen.
 */
export function emptyCards(report) {
  if (!report?.rows?.length) return [];
  const ok = new Set(report.rows.filter((r) => r.status === 'ok' || r.status === 'partial').map((r) => r.type));
  return HOME_CARDS.filter((c) => c.needs.length && !c.needs.some((t) => ok.has(t))).map((c) => c.id);
}

/** Größen, die eine Karte annehmen kann; manche Karten gibt es nur in voller Breite. */
export function sizesOf(id) {
  return CARD[id]?.nurVoll ? ['voll'] : SIZE_IDS;
}

/** Nächste Größe beim Tippen auf den Größenknopf im Bearbeiten-Modus. */
export function nextSize(id, current) {
  const list = sizesOf(id);
  const i = list.indexOf(current);
  return list[(i + 1) % list.length];
}

/**
 * Reihenfolge der Karten. Gespeichert in display.cardOrder; Karten, die dort fehlen
 * (etwa neue einer späteren Version), stehen an ihrer gewohnten Stelle.
 */
export function cardOrder(settings) {
  const saved = (settings?.display?.cardOrder || []).filter((id) => CARD[id]);
  const out = [...new Set(saved)];
  HOME_CARDS.forEach((c, i) => {
    if (out.includes(c.id)) return;
    // vor die erste Karte setzen, die im Standard nach ihr kommt
    const nach = HOME_CARDS.slice(i + 1).map((x) => x.id).find((id) => out.includes(id));
    if (nach) out.splice(out.indexOf(nach), 0, c.id);
    else out.push(c.id);
  });
  return out;
}

/** Neue Reihenfolge der sichtbaren Karten übernehmen; ausgeblendete behalten ihren Platz. */
export function withCardOrder(settings, visible) {
  const alt = cardOrder(settings);
  const vis = new Set(visible);
  const it = visible[Symbol.iterator]();
  const neu = alt.map((id) => (vis.has(id) ? it.next().value : id));
  return { ...settings, display: { ...settings.display, cardOrder: neu } };
}
