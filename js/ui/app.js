// Wurzelkomponente: Ansichten, Tab-Leiste, schwebender Check-in, Meldungen.
import { html, Component, useEffect } from '../vendor/preact-htm.js';
import { state, useAppState, navigate, update } from './state.js';
import { Icon } from './icons.js';
import { Progress } from './components.js';
import { HomeCardPage, TodayView } from './today.js';
import { MonthView } from './calendarView.js';
import { TrendsView } from './trends.js';
import { TrainingView } from './trainingView.js';
import { CheckSheet, CheckFab } from './checkin.js';
import { ProfileView } from './profileView.js';
import { JournalView } from './journalView.js';
import { mb } from './format.js';
import { AuthView, OnboardingView } from './auth.js';
import { InfoSheet } from './info.js';
import { Tour } from './tour.js';
import { AufnahmeRahmen, aufnahmeWiederherstellen } from './aufnahmeView.js';

const TABS = [
  { route: 'heute', label: 'Heute', icon: 'sun' },
  { route: 'logbuch', label: 'Logbuch', icon: 'book' },
  { route: 'training', label: 'Training', icon: 'dumbbell' },
  { route: 'verlauf', label: 'Verlauf', icon: 'trends' },
];

/** „Heute“ zeigt entweder den Tag oder den Monatskalender. */
function HomeView() {
  if (state.sub) return html`<${HomeCardPage} id=${state.sub} />`;
  return state.homeView === 'month' ? html`<${MonthView} />` : html`<${TodayView} />`;
}

const VIEWS = { heute: HomeView, logbuch: JournalView, training: TrainingView, verlauf: TrendsView, profil: ProfileView };

function TabBar({ s }) {
  return html`<nav class="tabbar" aria-label="Hauptnavigation"><div class="tabbar-inner">
    ${TABS.map((t) => {
      // Während einer Aufnahme stemmt die Hantel im Reiter „Training“ Gewichte
      const nimmtAuf = t.route === 'training' && s.aufnahme && s.aufnahme.status !== 'fertig';
      return html`<button type="button" class=${`tab${nimmtAuf ? ` nimmt-auf${s.aufnahme.status === 'pause' ? ' pausiert' : ''}` : ''}`}
        aria-current=${s.route === t.route || (t.route === 'heute' && s.route === 'profil') ? 'page' : null} onClick=${() => navigate(t.route)}
        aria-label=${nimmtAuf ? `${t.label}, Aufnahme ${s.aufnahme.status === 'pause' ? 'pausiert' : 'läuft'}` : null}>
        <span class="tab-icon"><${Icon} name=${t.icon} size=${24} />${nimmtAuf ? html`<i class="tab-punkt" aria-hidden="true"></i>` : null}</span>${t.label}
      </button>`;
    })}
  </div></nav>`;
}

function Overlays({ s }) {
  return html`
    ${s.toast ? html`<div class=${`toast ${s.toast.kind === 'error' ? 'error' : ''}${s.toast.action ? ' with-action' : ''}`} role="status">
      <span>${s.toast.text}</span>
      ${s.toast.action ? html`<button type="button" class="toast-btn" onClick=${() => {
        const { run } = s.toast.action;
        update({ toast: null });
        run();
      }}>${s.toast.action.label}</button>` : null}
    </div>` : null}
    ${s.busy ? html`<div class="overlay" role="alertdialog" aria-live="polite" aria-label=${s.busy}><div class="card">
      <div class="spinner"></div><p>${s.busy}</p>
      ${s.progress ? html`<${Progress} ratio=${s.progress.ratio} /><p class="small muted tnum">${mb(s.progress.ratio * s.progress.total)} von ${mb(s.progress.total)}</p>` : null}
    </div></div>` : null}`;
}

/**
 * Fängt Fehler beim Zeichnen einer Ansicht ab. Ohne das bleibt nach einem einzigen Fehler die
 * ganze App stehen – kein Knopf reagiert mehr. So bleibt die Leiste unten bedienbar.
 */
export class Fehlergrenze extends Component {
  constructor() {
    super();
    this.state = { fehler: null };
  }

  static getDerivedStateFromError(fehler) {
    return { fehler };
  }

  componentDidCatch(fehler) {
    console.error('Ansicht abgestürzt:', fehler);
  }

  render({ children }, { fehler }) {
    if (!fehler) return children;
    return html`<main class="view"><section class="card stack" role="alert">
      <h2>Hier ist etwas schiefgegangen</h2>
      <p class="small ink2">Diese Ansicht ließ sich nicht anzeigen. Deine Daten sind davon nicht betroffen; die anderen Reiter funktionieren weiter.</p>
      <p class="tiny muted" style="word-break:break-word">${String(fehler?.message || fehler)}</p>
      <div class="row wrap">
        <button class="btn small" onClick=${() => this.setState({ fehler: null })}>Noch einmal versuchen</button>
        <button class="btn small ghost" onClick=${() => navigate('heute')}>Zu „Heute“</button>
      </div>
    </section></main>`;
  }
}

export function App() {
  const s = useAppState();
  // Eine laufende Aufnahme übersteht das Schließen der App
  useEffect(() => { if (s.repo && s.ready) aufnahmeWiederherstellen(); }, [s.repo, s.ready]);
  if (!s.ready) return html`<div class="loading">Formkurve lädt …</div>`;
  if (s.auth === 'out') return html`<div class="app"><${AuthView} /><${Overlays} s=${s} /></div>`;
  if (s.onboarding) return html`<div class="app"><${OnboardingView} /><${Overlays} s=${s} /></div>`;
  const View = VIEWS[s.route] || TodayView;
  return html`<div class="app">
    <div inert=${s.checkOpen} aria-hidden=${s.checkOpen ? 'true' : null}>
      <${Fehlergrenze} key=${`${s.route}/${s.sub || ''}`}><${View} /><//>
      <${TabBar} s=${s} />
      ${s.kartenEdit || s.aufnahme ? null : html`<${CheckFab} />`}
    </div>
    ${s.checkOpen ? html`<${CheckSheet} />` : null}
    <${AufnahmeRahmen} />
    <${InfoSheet} />
    ${s.tour && !s.checkOpen ? html`<${Tour} i=${s.tour.i} />` : null}
    <${Overlays} s=${s} />
  </div>`;
}
