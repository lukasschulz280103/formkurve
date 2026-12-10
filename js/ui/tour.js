// Rundgang: führt einmal durch alle Reiter und erklärt, was wo passiert.
//
// Jeder Schritt sagt, wo er hingehört (Reiter, Unterseite, Tag- oder Monatsansicht) und
// welches Element er einrahmt. Fehlt das Element – weil eine Karte ausgeblendet ist oder
// an diesem Tag keine Daten hat –, wird der Schritt übersprungen, nicht ins Leere gezeigt.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { state, navigate, update, saveSettings, setHomeView } from './state.js';
import { Icon } from './icons.js';
import { APP_VERSION } from '../version.js';

/**
 * ziel: CSS-Auswahl des Elements, das eingerahmt wird (optional).
 * route/sub/home: wohin der Rundgang vorher springt.
 * wenn: Schritt nur zeigen, wenn das zutrifft.
 */
export const STEPS = [
  {
    id: 'start',
    titel: 'Kurzer Rundgang',
    text: 'In zwei Minuten einmal durch alles: was die Zahlen bedeuten, wo deine Einträge hinkommen und was die App mit beidem macht. Du kannst jederzeit abbrechen und ihn später in den Einstellungen neu starten.',
  },
  {
    id: 'form', route: 'heute', home: 'day', ziel: '.dial',
    titel: 'Tagesform',
    text: 'Die große Zahl fasst den Tag zusammen: Erholung von heute, der Schlaf davor, deine Fitness und wie die Belastung der letzten Tage zur Gewohnheit passt. Heute wiegt am schwersten, gestern zählt noch mit.',
  },
  {
    id: 'rings', route: 'heute', home: 'day', ziel: '.rings',
    titel: 'Erholung, Schlaf, Belastung',
    text: 'Die drei Ringe sind die Bausteine darunter. Erholung kommt aus HRV, Ruhepuls und Vitalwerten der Nacht, Schlaf aus Dauer, Phasen und Ruhe, Belastung aus Puls und Trainings des Tages.',
  },
  {
    id: 'night', route: 'heute', home: 'day', ziel: 'section.card[aria-label="Letzte Nacht"]',
    titel: 'Letzte Nacht',
    text: 'HRV, Ruhepuls, Atmung, Sauerstoff – jeweils mit deinem eigenen Normalbereich, nicht mit einem Lehrbuchwert. Ein Tipp auf einen Balken zeigt den Verlauf der Nacht und die Schlafphasen; die Zeitachse lässt sich auf Woche oder Monat ziehen.',
  },
  {
    id: 'zoom', route: 'heute', home: 'day', ziel: 'section.card[aria-label="Letzte Nacht"] .zoom',
    titel: 'Mehr zu einer Karte',
    text: 'In der Grundansicht steht nur das Nötigste. Der Knopf in der Ecke öffnet die Einzelheiten – bei kurzen Karten klappt er sie hier auf, bei langen öffnet er eine ganze Seite.',
  },
  {
    id: 'load', route: 'heute', home: 'day', ziel: 'section.card[aria-label="Belastung"]',
    titel: 'Belastung',
    text: 'Last des Tages, Schritte, aktive Kilokalorien und die Balance zur letzten Woche. Daran sieht man, ob ein Tag wirklich hart war oder nur lang.',
  },
  {
    id: 'workouts', route: 'heute', home: 'day', ziel: 'section.card[aria-label="Letzte Trainings"]',
    titel: 'Trainings',
    text: 'Gemessenes und selbst Eingetragenes zusammen, mit Dauer, Strecke, Puls und Pulszonen. In der ganzen Ansicht lässt sich jede Einheit bearbeiten, als Stress markieren, löschen oder mit einer anderen zusammenlegen – und du kannst Ort, Notiz und Bilder ergänzen.',
  },
  {
    id: 'hints', route: 'heute', home: 'day', ziel: 'section.card[aria-label="Hinweise"]',
    titel: 'Hinweise und Warnungen',
    text: 'Hier steht, was aufgefallen ist: eine Nacht weit unter deiner Baseline, ein Ruhepuls, der seit Tagen oben bleibt, zu wenig Schlaf über Wochen. Dazu die Erklärung, warum – etwa Alkohol am Abend davor.',
  },
  {
    id: 'month', route: 'heute', home: 'month', ziel: '.homeswitch',
    titel: 'Tag oder Monat',
    text: 'Derselbe Reiter zeigt auch den Monat: jeder Tag eingefärbt nach Tagesform, Erholung oder einem Wert deiner Wahl. Ein Tipp auf einen Tag öffnet ihn.',
  },
  {
    id: 'check', route: 'heute', home: 'day', ziel: '.fab',
    titel: 'Morgen- und Abendcheck',
    text: 'Zwei kurze Fragenrunden am Tag. Sie liefern das, was kein Armband messen kann: Gefühl, Stress, Alkohol, Koffein, Krankheit. Die Antworten gehen in Erholung und Tagesform ein.',
  },
  {
    id: 'logbuch', route: 'logbuch', ziel: '.tabbar .tab:nth-child(2)',
    titel: 'Logbuch',
    text: 'Wasser, Kaffee, Sport, Arbeitszeit, Gewicht und dein Tagebuch – mit einem Tipp erfasst. Was hier steht, fragt der Abendcheck nicht noch einmal, und es fließt in die Tagesform ein.',
  },
  {
    id: 'training', route: 'training', ziel: '.tabbar .tab:nth-child(3)',
    titel: 'Training',
    text: 'Deine Woche gegen die WHO-Empfehlung, Eintragen mit einem Tipp (die zuletzt genutzten Sportarten stehen oben), alle Einheiten mit Filter und Bestwerten – und Trainings aus Strava, Garmin, Komoot oder Apple Health.',
  },
  {
    id: 'verlauf', route: 'verlauf', ziel: '.tabbar .tab:nth-child(4)',
    titel: 'Verlauf',
    text: 'Deine Werte über Wochen und Monate. Hier siehst du Richtungen statt Tagesschwankungen – und ob eine Umstellung wirklich etwas gebracht hat.',
  },
  {
    id: 'profil', route: 'heute', home: 'day', ziel: '.lt-kopf .lt-profil',
    titel: 'Profil',
    text: 'Dein Profilbild oben rechts auf „Heute“ öffnet Einsichten, Datenimport, Geräte, Sicherung, Konto und Einstellungen.',
  },
  {
    id: 'einsichten', route: 'profil', sub: 'einsichten',
    titel: 'Einsichten',
    text: 'Die App rechnet nach, was bei dir wirklich zusammenhängt: Alkohol und Ruhepuls, späte Koffeindosis und Schlaf, Trainingslast und Erholung. Mit Stichprobengröße und Signifikanz, damit aus Zufall kein Rat wird.',
  },
  {
    id: 'daten', route: 'profil', sub: 'daten',
    titel: 'Daten importieren',
    text: 'Täglich über den Kurzbefehl, rückwirkend über den Apple-Health-Export, Trainings auch aus Strava. Darunter steht, welche Werte ankommen und welche Berechnungen ohne sie nicht gehen.',
  },
  {
    id: 'geraete', route: 'profil', sub: 'geraete',
    titel: 'Geräte',
    text: 'Ein Pulsgurt oder das Band im Pulsübertragungs-Modus lässt sich direkt über Bluetooth verbinden – mit Puls, HRV aus den RR-Intervallen und Sauerstoff in Echtzeit. Am iPhone geht das in Safari nicht; dort bleibt der Weg über Apple Health.',
  },
  {
    id: 'backup', route: 'profil', sub: 'backup',
    titel: 'Sicherung',
    text: 'Eine ZIP-Datei mit allem: Einstellungen, Check-ins, Logbuch, Trainings samt Notizen und Bildern, Umweltdaten und auf Wunsch den Messwerten. Daneben der Export in HL7 FHIR R4 – für Arzt, Studie oder das eigene Labor-Backend am PC.',
  },
  {
    id: 'konto', route: 'profil', sub: 'konto',
    titel: 'Mehrere Geräte',
    text: 'Mit einem Online-Konto liegt derselbe Stand auf iPhone und PC – Ende-zu-Ende verschlüsselt, der Server sieht nur unlesbare Blöcke. Abgeglichen wird alles; Bilder und Umweltdaten lassen sich zurückhalten.',
  },
  {
    id: 'einstellungen', route: 'profil', sub: 'einstellungen',
    titel: 'Einstellungen',
    text: 'Farben und Schrift, welche Karten auf „Heute“ erscheinen, wie ausführlich die Checks fragen – und ganz unten jedes Gewicht des Modells, falls du der Rechnung widersprechen willst.',
  },
  {
    id: 'ende', route: 'heute', home: 'day',
    titel: 'Fertig',
    text: 'Das war alles. Die ersten zwei Wochen baut die App deine Baseline auf; bis dahin sind einzelne Werte noch vorsichtig zu lesen. Den Rundgang findest du jederzeit über dein Profilbild oben rechts → Einstellungen.',
  },
];

const LUECKE = 8;

/** Sichtbar heißt: im Dokument und nicht auf Größe null. */
function sichtbar(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 4 && r.height > 4 ? r : null;
}

/** Den Schritt vorbereiten: Reiter wechseln, Ziel suchen, hinscrollen. */
async function zielRect(step) {
  if (step.route && (state.route !== step.route || (step.sub || null) !== (state.sub || null))) navigate(step.route, step.sub || null);
  if (step.home && state.homeView !== step.home) setHomeView(step.home);
  for (let versuch = 0; versuch < 12; versuch++) {
    await new Promise((r) => setTimeout(r, versuch < 2 ? 60 : 110));
    if (!step.ziel) return { rect: null, ok: true };
    const el = document.querySelector(step.ziel);
    if (!el) continue;
    const r = sichtbar(el);
    if (!r) continue;
    const mitte = r.top + r.height / 2;
    if (mitte < 120 || mitte > window.innerHeight - 220) {
      el.scrollIntoView({ block: 'center', behavior: 'auto' });
      await new Promise((r2) => setTimeout(r2, 120));
    }
    return { rect: sichtbar(el), ok: true };
  }
  return { rect: null, ok: false };
}

export async function startTour() {
  update({ tour: { i: 0 } });
}

export async function endTour({ merken = true } = {}) {
  update({ tour: null });
  if (merken && !state.preview) {
    const s = state.repo?.settings;
    if (s && s.tourSeen !== APP_VERSION) await saveSettings({ ...s, tourSeen: APP_VERSION });
  }
}

/** Soll der Rundgang beim Öffnen von allein starten? */
export const tourDue = (settings) => Boolean(settings) && !settings.tourSeen;

export function Tour({ i }) {
  const [rect, setRect] = useState(null);
  const [fehlt, setFehlt] = useState(false);
  const karte = useRef(null);
  const schritt = STEPS[i];

  useEffect(() => {
    let weg = false;
    setRect(null);
    setFehlt(false);
    (async () => {
      const { rect: r, ok } = await zielRect(schritt);
      if (weg) return;
      setRect(r);
      setFehlt(!ok);
    })();
    return () => { weg = true; };
  }, [i]);

  useEffect(() => {
    const taste = (e) => {
      if (e.key === 'Escape') endTour();
      if (e.key === 'ArrowRight' || e.key === 'Enter') weiter();
      if (e.key === 'ArrowLeft') zurueck();
    };
    window.addEventListener('keydown', taste);
    karte.current?.focus();
    return () => window.removeEventListener('keydown', taste);
  }, [i]);

  const weiter = () => (i + 1 < STEPS.length ? update({ tour: { i: i + 1 } }) : endTour());
  const zurueck = () => i > 0 && update({ tour: { i: i - 1 } });

  // Lage der Karte: unter dem Ziel, wenn darunter Platz ist, sonst darüber; ohne Ziel mittig
  const unten = rect ? window.innerHeight - rect.bottom : 0;
  const obenRaum = rect ? rect.top : 0;
  const lage = !rect ? 'mitte' : unten > 260 || unten > obenRaum ? 'unter' : 'ueber';
  const style = !rect
    ? ''
    : lage === 'unter'
      ? `top:${Math.round(rect.bottom + LUECKE)}px`
      : `bottom:${Math.round(window.innerHeight - rect.top + LUECKE)}px`;

  return html`<div class="tour" role="dialog" aria-modal="true" aria-labelledby="tour-titel">
    <div class="tour-dim" onClick=${() => endTour()}></div>
    ${rect ? html`<div class="tour-ring" style=${`top:${Math.round(rect.top - 4)}px;left:${Math.round(rect.left - 4)}px;width:${Math.round(rect.width + 8)}px;height:${Math.round(rect.height + 8)}px`}></div>` : null}
    <section class=${`tour-card ${lage}`} style=${style} ref=${karte} tabIndex="-1">
      <div class="row between" style="align-items:flex-start;gap:10px">
        <h2 id="tour-titel">${schritt.titel}</h2>
        <button type="button" class="iconbtn" aria-label="Rundgang beenden" onClick=${() => endTour()}><${Icon} name="close" size=${18} /></button>
      </div>
      <p class="small">${schritt.text}</p>
      ${fehlt && schritt.ziel ? html`<p class="tiny muted">Dieser Teil ist gerade nicht zu sehen – entweder fehlen die Daten dafür oder die Karte ist ausgeblendet.</p>` : null}
      <div class="row between" style="margin-top:4px">
        <span class="tiny muted tnum">${i + 1} von ${STEPS.length}</span>
        <div class="row" style="gap:8px">
          ${i > 0 ? html`<button type="button" class="btn small ghost" onClick=${zurueck}>Zurück</button>` : html`<button type="button" class="btn small ghost" onClick=${() => endTour()}>Überspringen</button>`}
          <button type="button" class="btn small primary" onClick=${weiter}>${i + 1 === STEPS.length ? 'Fertig' : 'Weiter'}</button>
        </div>
      </div>
    </section>
  </div>`;
}
