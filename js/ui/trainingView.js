// Reiter „Training“: diese Woche, schnell eintragen, offene Fragen der Erkennung,
// Daten aus anderen Apps, alle Einheiten mit Filter und Bestwerte je Sportart.
import { html, useState, useMemo, useRef } from '../vendor/preact-htm.js';
import { state, toast, navigate, importDateien, connectHealth, syncHealth, healthZustand } from './state.js';
import { Topbar, DemoBanner, Card } from './today.js';
import { DetectCard, WorkoutsCard, WorkoutSheet, allWorkouts, zuletztSportarten, ueblicheDauer } from './workouts.js';
import { SessionEdit, blankSession } from './sessionEdit.js';
import { Icon } from './icons.js';
import { rund5 } from './components.js';
import { num, hours, ago } from './format.js';
import { sportLabel } from '../model/sports.js';
import { addDays } from '../core/time.js';
import { WHO, wochenBilanz, belastungsHinweis, bestwerte } from '../model/trainingWeek.js';
import { platform } from '../platform/index.js';
import * as J from '../journal/journal.js';

const TAGE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const jetzt5 = () => {
  const d = new Date();
  return rund5(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
};

function WochenKarte({ liste }) {
  const [versatz, setVersatz] = useState(0);
  const w = wochenBilanz(liste, state.today, versatz);
  const vor = wochenBilanz(liste, state.today, versatz - 1);
  const d = state.results?.days?.get(state.today);
  const hinweis = versatz === 0 ? belastungsHinweis(d?.acwr, d?.recovery) : null;
  const max = Math.max(60, ...w.tage.map((t) => t.min));
  const r = 30;
  const u = 2 * Math.PI * r;
  return html`<section class="card stack" aria-labelledby="tw-h">
    <div class="card-head" style="margin-bottom:0">
      <h2 id="tw-h">${versatz === 0 ? 'Diese Woche' : versatz === -1 ? 'Letzte Woche' : `Woche ab ${new Date(`${w.montag}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`}</h2>
      <div class="row" style="gap:4px">
        <button class="iconbtn" aria-label="Woche davor" onClick=${() => setVersatz(versatz - 1)}><${Icon} name="left" size=${18} /></button>
        <button class="iconbtn" aria-label="Woche danach" disabled=${versatz >= 0} onClick=${() => setVersatz(versatz + 1)}><${Icon} name="right" size=${18} /></button>
      </div>
    </div>
    <div class="tw-top">
      <svg viewBox="0 0 80 80" width="84" height="84" role="img" aria-label=${`${num(w.minuten)} von ${WHO.minuten} Minuten`}>
        <circle cx="40" cy="40" r=${r} fill="none" stroke="var(--line)" stroke-width="9" />
        <circle cx="40" cy="40" r=${r} fill="none" stroke=${w.anteil >= 1 ? 'var(--good)' : 'var(--accent)'} stroke-width="9" stroke-linecap="round"
          stroke-dasharray=${`${(u * w.anteil).toFixed(1)} ${u.toFixed(1)}`} transform="rotate(-90 40 40)" />
        <text x="40" y="38" text-anchor="middle" class="tw-ring-num">${num(w.minuten)}</text>
        <text x="40" y="52" text-anchor="middle" class="tw-ring-unit">von ${WHO.minuten}</text>
      </svg>
      <div class="kpis tnum grow">
        <div><span class="k">Einheiten</span><b>${w.einheiten}</b></div>
        <div><span class="k">Kraft-Tage</span><b class=${w.kraftTage >= WHO.kraftTage ? 'c-good' : ''}>${w.kraftTage} / ${WHO.kraftTage}</b></div>
        ${w.km > 0 ? html`<div><span class="k">Strecke</span><b>${num(w.km, 1)} km</b></div>` : null}
        <div><span class="k">Vorwoche</span><b>${num(vor.minuten)} min</b></div>
      </div>
    </div>
    <div class="tw-bars" role="img" aria-label="Minuten je Tag">
      ${w.tage.map((t, i) => html`<div class="tw-day" key=${t.date} title=${t.sport.map(sportLabel).join(', ')}>
        <div class="tw-col"><div class=${`tw-fill${t.date === state.today ? ' heute' : ''}`} style=${`height:${(t.min / max) * 100}%`}></div></div>
        <span class="tiny tnum">${t.min ? num(t.min) : ''}</span>
        <span class=${`tiny ${t.date === state.today ? '' : 'muted'}`}>${TAGE[i]}</span>
      </div>`)}
    </div>
    ${hinweis ? html`<p class=${`small c-${hinweis.ton}`} style="margin:0">${hinweis.text}</p>` : null}
    <p class="tiny muted" style="margin:0">Ziel nach WHO: 150–300 Minuten moderat je Woche, dazu an 2 Tagen Kraft.</p>
  </section>`;
}

function Schnell({ onNeu }) {
  const zuletzt = zuletztSportarten(4);
  const neu = (sport = null) => onNeu(blankSession(J.journalToday(), jetzt5(), sport));
  return html`<section class="card stack" aria-labelledby="ts-h">
    <div class="card-head" style="margin-bottom:0"><h2 id="ts-h">Training eintragen</h2></div>
    ${zuletzt.length ? html`<div class="schnell">
      ${zuletzt.map((s) => html`<button type="button" key=${s} class="schnell-btn" onClick=${() => neu(s)}>
        <b>${sportLabel(s)}</b><span class="tiny muted tnum">${num(ueblicheDauer(s))} min</span></button>`)}
    </div>` : null}
    <button type="button" class="btn primary" onClick=${() => neu()}><${Icon} name="plus" size=${18} />${zuletzt.length ? 'Andere Einheit' : 'Einheit eintragen'}</button>
    <p class="tiny muted" style="margin:0">Ein Tipp öffnet die Einheit mit der üblichen Dauer, Beginn jetzt – alles lässt sich vor dem Speichern ändern, auch der Tag.</p>
  </section>`;
}

function AndereApps() {
  const p = platform();
  const h = healthZustand();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const nativ = p.caps.health.weg === 'healthkit';
  const tu = (fn, ok) => async () => {
    setBusy(true);
    try {
      const r = await fn();
      if (r) toast(ok(r));
    } catch (e) {
      toast(e.message || 'Hat nicht geklappt', 'error');
    } finally {
      setBusy(false);
    }
  };
  const dateien = async (e) => {
    const files = [...(e.currentTarget.files || [])];
    e.currentTarget.value = '';
    if (!files.length) return;
    await tu(() => importDateien(files), (r) => `${num(r.files)} ${r.files === 1 ? 'Datei' : 'Dateien'}${r.quellen?.length ? ` (${r.quellen.join(', ')})` : ''}: ${num(r.workouts)} Trainings, ${num(r.added)} neue Werte`)();
  };
  return html`<section class="card stack" aria-labelledby="ta-h">
    <div class="card-head" style="margin-bottom:0"><h2 id="ta-h">Aus anderen Apps</h2></div>
    <div class="app-row">
      <div class="grow"><b>Apple Health</b><div class="tiny muted">${nativ
        ? (h.verbunden ? `Verbunden${h.zuletzt ? `, zuletzt ${ago(h.zuletzt)}` : ''}. Holt Trainings aus Strava, Garmin, Apple Watch, Komoot, Runtastic und allen Apps, die dorthin schreiben.` : 'Ein Mal verbinden, danach kommen Trainings aus allen Apps, die nach Health schreiben, von selbst.')
        : 'Direkt lesen geht in der App. Im Browser: Health-Export unter Profil → Daten importieren.'}</div></div>
      ${nativ ? html`<button class="btn small" disabled=${busy || state.healthBusy} onClick=${h.verbunden
        ? tu(() => syncHealth(), (r) => `${num(r.trainings || 0)} Trainings, ${num(r.neu || 0)} neue Werte`)
        : tu(() => connectHealth(), (r) => `Verbunden: ${num(r?.trainings || 0)} Trainings`)}>${h.verbunden ? 'Abgleichen' : 'Verbinden'}</button>`
      : html`<button class="btn small ghost" onClick=${() => navigate('profil', 'daten')}>Öffnen</button>`}
    </div>
    <div class="app-row">
      <div class="grow"><b>Dateien aus jeder Sport-App</b><div class="tiny muted">FIT, GPX, TCX oder ZIP – die App erkennt selbst, was es ist. Mehrere auf einmal gehen.</div></div>
      <button class="btn small primary" disabled=${busy} onClick=${() => ref.current?.click()}><${Icon} name="file" size=${16} />Wählen</button>
      <input ref=${ref} type="file" multiple hidden accept=".fit,.gpx,.tcx,.csv,.zip,.gz,.xml,application/zip,application/gpx+xml,application/octet-stream,text/csv" onChange=${dateien} />
    </div>
    <details class="small">
      <summary class="muted">Woher bekomme ich die Dateien?</summary>
      <dl class="textlist" style="margin-top:8px">
        <div><dt>Strava</dt><dd>Am einfachsten: in der Strava-App „Gesundheit“ einschalten, dann kommen die Trainings über Apple Health. Alles auf einmal: strava.com → Einstellungen → Mein Konto → „Eine Kopie deiner Daten herunterladen“, das ZIP hier wählen. Einzeln: Aktivität → ⋯ → „GPX exportieren“.</dd></div>
        <div><dt>Garmin</dt><dd>Garmin Connect → Aktivität → ⚙ → „Original exportieren“ (FIT). Oder per Kabel die Ordner GARMIN/Activity, Monitor und Sleep – darin stehen auch Schlaf und HRV.</dd></div>
        <div><dt>Komoot, Polar Flow, Suunto, Coros, Wahoo, Runtastic</dt><dd>Jeweils „Export als GPX/TCX/FIT“ an der Aktivität, oder die App mit Apple Health verbinden.</dd></div>
        <div><dt>Apple Watch</dt><dd>Schreibt von selbst nach Health – in der App reicht „Verbinden“ oben.</dd></div>
      </dl>
      <p class="tiny muted">Dieselbe Einheit aus zwei Quellen (etwa die Strava-Datei und Strava über Health) erscheint nur einmal; es bleibt die mit mehr Angaben.</p>
    </details>
  </section>`;
}

function Bestwerte({ liste }) {
  const b = useMemo(() => bestwerte(liste).filter((x) => x.n >= 2).slice(0, 4), [liste]);
  if (!b.length) return null;
  const tag = (w) => new Date(`${w.date}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short', year: '2-digit' });
  return html`<section class="card stack" aria-labelledby="tb-h">
    <div class="card-head" style="margin-bottom:0"><h2 id="tb-h">Bestwerte</h2><span class="tiny muted">seit Beginn</span></div>
    ${b.map((x) => html`<div class="best" key=${x.id}>
      <b>${sportLabel(x.id)} <span class="tiny muted">${x.n} Einheiten</span></b>
      <div class="kpis tnum">
        ${x.laengste ? html`<div><span class="k">Längste</span><b>${hours(x.laengste.durMin)}</b><span class="tiny muted">${tag(x.laengste)}</span></div>` : null}
        ${x.weiteste ? html`<div><span class="k">Weiteste</span><b>${num(x.weiteste.km, 1)} km</b><span class="tiny muted">${tag(x.weiteste)}</span></div>` : null}
        ${x.schnellste && x.id !== 'radfahren' ? html`<div><span class="k">Schnellste</span><b>${(() => { const s = (x.schnellste.durMin * 60) / x.schnellste.km; return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')} /km`; })()}</b><span class="tiny muted">${tag(x.schnellste)}</span></div>` : null}
        ${x.schnellste && x.id === 'radfahren' ? html`<div><span class="k">Schnellste</span><b>${num(x.schnellste.km / (x.schnellste.durMin / 60), 1)} km/h</b><span class="tiny muted">${tag(x.schnellste)}</span></div>` : null}
      </div>
    </div>`)}
  </section>`;
}

export function TrainingView() {
  const [openWk, setOpenWk] = useState(null);
  const [neu, setNeu] = useState(null);
  const liste = useMemo(() => allWorkouts(state.results, state.repo, state.today), [state.version, state.journalVersion]);
  const gestern = addDays(state.today, -1);
  return html`
    <${Topbar} title="Training" sub=${`${liste.length} ${liste.length === 1 ? 'Einheit' : 'Einheiten'} insgesamt`} />
    <main class="view">
      <${DemoBanner} />
      <${WochenKarte} liste=${liste} />
      <${Schnell} onNeu=${setNeu} />
      <${DetectCard} date=${state.today} />
      <${DetectCard} date=${gestern} />
      <${WorkoutsCard} onOpen=${setOpenWk} full=${true} Card=${Card} />
      <${Bestwerte} liste=${liste} />
      ${state.preview ? null : html`<${AndereApps} />`}
      ${openWk ? html`<${WorkoutSheet} item=${openWk} date=${openWk.date || state.date} onClose=${() => setOpenWk(null)} />` : null}
      ${neu ? html`<${SessionEdit} item=${neu} onClose=${() => setNeu(null)} />` : null}
    </main>`;
}
