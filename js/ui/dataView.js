// Unterseiten im Reiter „Profil“: Konto, Daten importieren, Körperdaten, Umwelt, Einstellungen, Backup, Über Formkurve.
import { html, useState, useRef, useEffect } from '../vendor/preact-htm.js';
import { APP_VERSION } from '../version.js';
import { connectHealth, syncHealth, setHealth, healthZustand, navigate, state, update, sharePool, withdrawPool, loadPoolModel, poolModelNow, importShortcutText, importHealthExport, saveSettings, refreshContext, useCurrentLocation, leaveDemo, resetDemo, toast, recompute, signOut, deleteCurrentAccount, accounts, linkOnline, runSync, onlineReauth, onlineUnlink, onlineDelete, renewRecovery, wipeAllData } from './state.js';
import { InfoButton } from './info.js';
import { ProfileFields, Avatar, PasswordField, validEmail } from './auth.js';
import { syncConfig, configSource, parseFirebaseConfig, saveDeviceConfig, clearDeviceConfig, configFileContent, FIRESTORE_RULES } from '../sync/config.js';
import { formatPlace } from '../context/location.js';
import { SubTopbar, DemoBanner } from './today.js';
import { JournalSettings } from './journalView.js';
import { Segmented, Switch, Stepper, Progress } from './components.js';
import { Icon } from './icons.js';
import { num, ago, mb, hours, dateShort } from './format.js';
import { TYPES } from '../data/normalize.js';
import { dataReport, rejectText } from '../model/coverage.js';
import { TimeChart } from './charts.js';
import { isNum, mean } from '../core/stats.js';
import { addDays, todayKey } from '../core/time.js';
import { HOME_CARDS, CARD_SIZES, cardOn, withCard, cardSize, withCardSize, emptyCards, sizesOf } from './cards.js';
import { PARAMS, DEFAULTS, getPath, setPath, hrMaxOf, clone, ageOf, bmiOf } from '../core/config.js';
import { searchPlace, ATTRIBUTION } from '../context/weather.js';
import { buildBackupZip, readBackup, backupSummary } from '../data/backup.js';
import { startTour } from './tour.js';
import { CHANGELOG } from './changelog.js';
import { platform } from '../platform/index.js';
import { contribution, contributionSummary, MIN_N, MIN_SOURCES } from '../model/pool.js';
import { forgetNegatives } from '../model/detect.js';
import { sportLabel } from '../model/sports.js';

const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const EXAMPLE = 'Herzfrequenz;2026-10-26T03:12:00+01:00;2026-10-26T03:12:00+01:00;54;count/min;Zepp';

function ImportSummary({ s }) {
  if (!s) return null;
  const types = Object.entries(s.byType || {});
  const unknown = Object.entries(s.unknownTypes || {});
  return html`<div class="stack small">
    <div class="row between"><b>${s.kind === 'export' ? 'Health-Export' : s.kind === 'demo' ? 'Beispieldaten' : s.kind === 'fit' ? `FIT-Dateien${s.quellen?.length ? ` (${s.quellen.join(', ')})` : ''}` : s.kind === 'strava' ? 'Strava' : s.kind === 'health' ? `Apple Health${s.quellen?.length ? ` (${s.quellen.slice(0, 3).join(', ')})` : ''}` : 'Kurzbefehl'}</b><span class="muted">${ago(s.at)}</span></div>
    <p class="ink2">${num(s.parsed ?? s.used ?? 0)} Werte gelesen, davon ${num(s.added ?? 0)} neu${s.implausible ? `, ${num(s.implausible)} unplausible verworfen` : ''}${s.old ? `, ${num(s.old)} zu alt` : ''}${s.workouts ? `, ${num(s.workouts)} Workouts` : ''}.</p>
    ${types.length ? html`<div class="typegrid">${types.map(([t, n]) => html`<span>${TYPES[t]?.label || t}</span><span class="tnum">${num(n)}</span><span></span>`)}</div>` : null}
    ${unknown.length ? html`<p class="muted">Nicht erkannt: ${unknown.map(([k, n]) => `${k} (${n})`).join(', ')}</p>` : null}
  </div>`;
}

const ROW_ICON = { ok: 'ok', partial: 'ok', stale: 'alert', none: 'info', dropped: 'alert' };

/** Ein Wert in der Prüfliste: Zustand, Umfang und – wenn er fehlt – die Folge. */
function CheckRow({ row }) {
  const { status, need, blocks } = row;
  const broken = status !== 'ok' && status !== 'partial';
  // Ohne Folge keine Farbe: ein Wert, den das Band nie geliefert hat, ist kein Fehler
  const costs = broken && (blocks.length || (need !== 'extra' && row.shared.length));
  const tone = !broken ? 'ok' : !costs ? 'muted' : need === 'core' && status !== 'stale' ? 'bad' : 'warn-ink';
  const state_ = status === 'stale'
    ? `keine neuen Werte seit ${dateShort(row.to)}`
    : status === 'dropped'
      ? 'kommt an, ließ sich aber nicht lesen'
      : status === 'none'
        ? (costs ? (row.plural ? 'fehlen' : 'fehlt') : 'nicht vorhanden')
        : `${num(row.total)} Werte · ${dateShort(row.from)}–${dateShort(row.to)}`;
  return html`<li>
    <span class=${`s ${tone}`}><${Icon} name=${broken && !costs ? 'info' : ROW_ICON[status]} size=${17} /></span>
    <span class="grow stack-s">
      <span><b>${row.label}</b> <span class="muted small">${state_}</span></span>
      ${blocks.length ? html`<span class="small why">Dadurch nicht möglich: ${blocks.join(', ')}.</span>` : null}
      ${!blocks.length && row.shared.length ? html`<span class="small why">Zusammen mit den anderen fehlenden Werten nötig für ${row.shared.length === 1 ? row.shared[0] : `${row.shared.length} Berechnungen`} – siehe unten.</span>` : null}
      ${broken && row.hint ? html`<span class="tiny muted">${row.hint}</span>` : null}
      ${row.dropped ? html`<span class="tiny muted">Beim letzten Import verworfen: ${rejectText(row.type, row.reject)}.</span>` : null}
    </span>
  </li>`;
}

function DataCheck() {
  const repo = state.repo;
  const rep = dataReport({ index: repo.index, results: state.results, settings: repo.settings, lastImport: state.lastImport, today: state.today });
  if (rep.level === 'none') return null;
  const n = rep.matters.length;
  const broken = (r) => r.status !== 'ok' && r.status !== 'partial';
  const rows = [...rep.rows].sort((a, b) => Number(broken(b)) - Number(broken(a)));
  return html`<section class="card" aria-labelledby="h-dcheck">
    <div class="card-head"><h2 id="h-dcheck">Datenprüfung</h2><span class="tiny muted">${n ? `${n} ${n === 1 ? 'Wert kostet' : 'Werte kosten'} eine Berechnung` : 'alles Wichtige da'}</span></div>
    <p class="small ink2" style="margin-bottom:8px">Welche Messwerte in Formkurve ankommen und welche Berechnungen ohne sie nicht gehen. Ein fehlender Wert ist kein Fehler der App: meist misst das Band ihn nicht oder er ist in Apple Health nicht freigegeben.</p>
    ${rep.outdated ? html`<p class="small warn-ink" style="margin-bottom:8px">Die neuesten Messwerte sind vom ${dateShort(rep.outdated)} – was hier steht, gilt bis dahin. Für die Tage danach fehlt alles; importiere zuerst.</p>` : null}
    <ul class="dcheck">
      ${rows.map((r) => html`<${CheckRow} key=${r.type} row=${r} />`)}
    </ul>
    ${rep.unknown.length ? html`<p class="tiny muted" style="margin-top:8px">Beim letzten Import nicht erkannt: ${rep.unknown.map(([k, n]) => `${k} (${num(n)})`).join(', ')}. Diese Typen braucht Formkurve nicht; melde sie, wenn ein wichtiger darunter ist.</p>` : null}
    ${rep.blocked.length ? html`<hr class="divider" />
      <div class="stack-s"><b class="small">Diese Berechnungen laufen gerade nicht</b>
        <ul class="bullets small">${rep.blocked.map((b) => html`<li key=${b.id}><b>${b.label}</b> – braucht ${b.why}; fehlt: ${b.missing.join(', ')}.</li>`)}</ul></div>` : null}
    ${rep.pending.length ? html`<hr class="divider" />
      <div class="stack-s"><b class="small">Werte sind da, es fehlt noch Verlauf</b>
        <ul class="bullets small">${rep.pending.map((b) => html`<li key=${b.id}><b>${b.label}</b> – ${b.why}.</li>`)}</ul>
        <p class="tiny muted">Ein Apple-Health-Export mit älteren Nächten füllt den Vergleich sofort auf.</p></div>` : null}
    ${rep.nights?.missing ? html`<p class="tiny muted" style="margin-top:8px">In ${rep.nights.missing} der letzten ${rep.nights.total} Nächte gab es weder HRV noch Puls: für diese Tage bleiben Recovery und Tagesform leer.</p>` : null}
  </section>`;
}

/**
 * Die letzten Nächte mit genau den Werten, die Recovery braucht. Zeigt auf einen Blick,
 * ob ein Wert fehlt oder ob nur der Vergleich mit den Nächten davor noch zu kurz ist.
 */
/**
 * Liegt die HRV im Schlaffenster oder erst am Vortag? Vergleicht beide Fenster direkt in den
 * Rohdaten, unabhängig davon, wie der Tagesversatz gerade steht.
 */
function hrvAlignment(dates) {
  const idx = state.repo.index;
  const DAY = 86400000;
  let nights = 0;
  let imFenster = 0;
  let amVortag = 0;
  for (const k of dates) {
    const d = state.results.days.get(k);
    if (!d?.realNight || !d.window) continue;
    nights++;
    const [from, to] = d.window;
    if (idx.window('hrv', from, to).v.length) imFenster++;
    if (idx.window('hrv', from - DAY, to - DAY).v.length) amVortag++;
  }
  return { nights, imFenster, amVortag };
}

function DayShiftCheck({ dates }) {
  const s = state.repo.settings;
  const an = (s.import.hrvDayShift || 0) === 1;
  const { nights, imFenster, amVortag } = hrvAlignment(dates);
  if (nights < 2 || (!imFenster && !amVortag)) return null;
  const passt = imFenster >= amVortag;
  const ok = passt !== an;
  const text = passt
    ? `HRV liegt bei ${imFenster} von ${nights} Nächten im Schlaffenster${an ? '. Der Tagesversatz darf aus bleiben.' : ' – der Tagesversatz ist richtig aus.'}`
    : `HRV liegt bei ${amVortag} von ${nights} Nächten erst am Vortag${an ? ' – der Tagesversatz ist richtig auf „+1 Tag“.' : '. Stell den HRV-Tagesversatz unten auf „+1 Tag“.'}`;
  return html`<div class="row small" style="margin-top:10px;align-items:flex-start;gap:8px">
    <span class=${ok ? 'ok' : 'bad'}><${Icon} name=${ok ? 'ok' : 'alert'} size=${16} /></span><span>${text}</span>
  </div>`;
}

function NightCheck() {
  const dates = state.results.dates.slice(-14).reverse();
  if (!dates.length) return null;
  const min = state.repo.settings.model.baselineMinUsable ?? 5;
  const fehlt = (v, text) => (v == null ? html`<span class="bad">fehlt</span>` : text);
  return html`<section class="card">
    <div class="card-head"><h2>Die letzten Nächte</h2><span class="tiny muted">Grundlage der Recovery</span></div>
    <p class="small ink2" style="margin-bottom:10px">Recovery und Tagesform brauchen je Nacht <b>HRV oder Ruhepuls</b> und dazu mindestens ${min} Nächte davor zum Vergleich. Fehlt eine Spalte durchgehend, kommt der Wert nicht aus Apple Health; steht in „Vgl.“ (Vergleichsnächte) eine kleine Zahl, fehlt nur noch Geschichte.</p>
    <div class="tablewrap"><table class="data compact">
      <thead><tr><th>Nacht</th><th>HRV<br /><span class="tiny muted">ms</span></th><th>Puls<br /><span class="tiny muted">bpm</span></th><th>Schlaf</th><th>Vgl.</th><th>Reco.</th></tr></thead>
      <tbody>${dates.map((k) => {
        const d = state.results.days.get(k);
        return html`<tr>
          <td>${dateShort(k)}</td>
          <td class="tnum">${fehlt(d.hrv, num(d.hrv))}</td>
          <td class="tnum">${fehlt(d.rhr, `${num(d.rhr)}${d.rhrSource === 'Apple Health' ? '*' : ''}`)}</td>
          <td class="tnum">${d.sleep ? hours(d.sleep.asleepMin).replace(' h', '') : html`<span class="muted">–</span>`}</td>
          <td class="tnum">${d.baselineDays || 0}</td>
          <td class="tnum">${d.recovery == null ? html`<span class="muted">–</span>` : num(d.recovery)}</td>
        </tr>`;
      })}</tbody>
    </table></div>
    <${DayShiftCheck} dates=${dates} />
    <p class="tiny muted" style="margin-top:8px">Ruhepuls ohne Stern stammt aus dem Puls im Schlaf, mit Stern aus dem Feld „Ruhepuls“ von Apple Health.</p>
  </section>`;
}

function Sources() {
  const idx = state.repo.index;
  const all = new Map();
  for (const [t, c] of Object.entries(idx.counts)) for (const [src, n] of Object.entries(c)) all.set(src, (all.get(src) || 0) + n);
  if (all.size < 2) return null;
  const settings = state.repo.settings;
  const current = settings.import.sourcePriority?.length ? settings.import.sourcePriority.filter((s) => all.has(s)) : [];
  const order = [...current, ...[...all.keys()].sort((a, b) => (/zepp|amazfit/i.test(b) ? 1 : 0) - (/zepp|amazfit/i.test(a) ? 1 : 0) || all.get(b) - all.get(a)).filter((s) => !current.includes(s))];
  const move = async (i, dir) => {
    const next = order.slice();
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    await saveSettings(setPath(settings, 'import.sourcePriority', next));
    toast('Reihenfolge gespeichert');
  };
  return html`<section class="card">
    <div class="card-head"><h2>Quellen</h2></div>
    <p class="small muted" style="margin-bottom:8px">Je Typ und Tag zählt nur die oberste Quelle mit Daten. So verdoppeln sich Schritte von iPhone und Strap nicht.</p>
    <div class="list">${order.map((src, i) => html`<div class="list-row">
      <span class="t">${i + 1}. ${src}</span>
      <span class="row" style="gap:2px">
        <button class="iconbtn" aria-label=${`${src} nach oben`} disabled=${i === 0} onClick=${() => move(i, -1)}><${Icon} name="up" size=${18} /></button>
        <button class="iconbtn" aria-label=${`${src} nach unten`} disabled=${i === order.length - 1} onClick=${() => move(i, 1)}><${Icon} name="down" size=${18} /></button>
      </span>
      <span class="d">${num(all.get(src))} Werte</span>
    </div>`)}</div>
  </section>`;
}

function ShortcutGuide() {
  return html`<details class="card more" id="kurzbefehl">
    <summary>Kurzbefehl „Formkurve Sync“ einrichten <${Icon} name="down" size=${18} /></summary>
    <div class="stack small ink2" style="margin-top:10px">
      <p>Ein Browser darf Apple Health nicht lesen. Der Kurzbefehl holt die Werte der letzten zwei Tage und kopiert sie als Text; die App liest ihn ein. Einmal einrichten dauert etwa 10 Minuten.</p>
      <ol class="steps">
        <li><span>Öffne die App <b>Kurzbefehle</b>, tippe auf <b>+</b> und nenne den Kurzbefehl <b>Formkurve Sync</b>.</span></li>
        <li><span>Suche bei „Aktion hinzufügen“ nach <b>Health</b> und wähle die Aktion zum Suchen von Health-Daten (englisch „Find Health Samples“). Filter: <b>Typ ist Herzfrequenz</b> und <b>Startdatum ist in den letzten 2 Tagen</b>, sortiert nach Startdatum.</span></li>
        <li><span>Füge <b>Zu Variable hinzufügen</b> an und nenne die Variable <code>Proben</code>.</span></li>
        <li><span>Wiederhole Schritt 2 und 3 für <b>Herzfrequenzvariabilität, Ruheherzfrequenz, Atemfrequenz, Blutsauerstoff, Schritte</b> und <b>Schlafanalyse</b>.</span></li>
        <li><span>Füge <b>Wiederholen mit jedem Objekt</b> hinzu, Eingabe: <code>Proben</code>.</span></li>
        <li><span>Lege in die Wiederholung eine <b>Text</b>-Aktion mit sechs Eigenschaften von <b>Wiederholungsobjekt</b>, getrennt durch Semikolon: Typ ; Startdatum ; Enddatum ; Wert ; Einheit ; Quelle. Bei den beiden Daten als Format <b>ISO 8601</b> wählen, falls angeboten.</span></li>
        <li><span>Nach „Ende der Wiederholung“: <b>Text kombinieren</b> mit den Wiederholungsergebnissen, Trennzeichen <b>Neue Zeilen</b>, danach <b>In Zwischenablage kopieren</b>.</span></li>
        <li><span>Beim ersten Start fragt iOS nach dem Zugriff auf Health. Erlaube alle Typen.</span></li>
      </ol>
      <p>Jede Zeile sieht dann etwa so aus:</p>
      <pre class="code">${EXAMPLE}</pre>
      <p>Täglich: Kurzbefehl ausführen, Formkurve öffnen, <b>Einfügen und importieren</b> (der Hinweis auf „Heute“ oder hier oben). Das Datumsformat darf auch deutsch sein (25.10.2026, 07:59); Werte mit Komma werden erkannt. Doppelte Zeilen schaden nicht.</p>
      <p class="muted">Tipp: Eine Automation „Wenn Wecker gestoppt wird“ kann den Kurzbefehl starten. Läuft er dir zu langsam, stelle den Zeitraum auf 1 Tag. Für die Historie oder Lücken nimm den Health-Export.</p>
    </div>
  </details>`;
}

function PasteImport() {
  const [text, setText] = useState('');
  const [err, setErr] = useState(null);
  const fileRef = useRef(null);
  const run = async (t) => {
    setErr(null);
    try {
      const s = await importShortcutText(t);
      setText('');
      toast(s.added ? `${num(s.added)} neue Werte importiert` : 'Keine neuen Werte, alles war schon da');
    } catch (e) {
      setErr(e.message);
    }
  };
  const fromClipboard = async () => {
    setErr(null);
    try {
      const t = await navigator.clipboard.readText();
      if (!t) throw new Error('leer');
      await run(t);
    } catch {
      setErr('Die Zwischenablage ließ sich nicht direkt lesen. Tippe lange in das Feld und wähle „Einsetzen“.');
      document.getElementById('paste')?.focus();
    }
  };
  const fromFile = async (e) => {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!f) return;
    await run(await f.text());
  };
  return html`<div class="stack">
    <button class="btn primary block" onClick=${fromClipboard}><${Icon} name="clipboard" size=${18} />Einfügen und importieren</button>
    <textarea id="paste" class="field mono" rows="3" placeholder="Oder hier einsetzen: Typ;Start;Ende;Wert;Einheit;Quelle" value=${text}
      onInput=${(e) => setText(e.currentTarget.value)} onPaste=${(e) => {
        const t = e.clipboardData?.getData('text');
        if (t && t.length > 2000) {
          e.preventDefault();
          run(t);
        }
      }}></textarea>
    <div class="row wrap">
      <button class="btn small" disabled=${!text.trim()} onClick=${() => run(text)}>Text importieren</button>
      <button class="btn small ghost" onClick=${() => fileRef.current?.click()}><${Icon} name="file" size=${16} />Datei wählen</button>
      <input ref=${fileRef} type="file" accept=".txt,.json,.csv,text/plain,application/json" hidden onChange=${fromFile} />
    </div>
    <p class="tiny muted">Hier passt auch die <b>activities.csv</b> aus dem Strava-Export: Strava → Einstellungen → Mein Konto → „Eine Kopie deiner Daten herunterladen“. Das ZIP entpacken und die Datei wählen; daraus werden Trainings samt Strecke, Puls und Energie. Einfacher geht es, wenn du in der Strava-App „Gesundheit“ einschaltest – dann kommen die Trainings über Apple Health von selbst mit.</p>
    ${err ? html`<p class="small" style="color:var(--crit)">${err}</p>` : null}
  </div>`;
}

function ExportImport() {
  const fileRef = useRef(null);
  const [err, setErr] = useState(null);
  const pick = async (e) => {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!f) return;
    setErr(null);
    try {
      const s = await importHealthExport(f);
      toast(s.added ? `${num(s.added)} neue Werte aus dem Export` : 'Keine neuen Werte, alles war schon da');
    } catch (x) {
      console.error(x);
      setErr(x.message || 'Import fehlgeschlagen');
    }
  };
  const p = state.progress;
  return html`<div class="stack">
    <button class="btn block" onClick=${() => fileRef.current?.click()}><${Icon} name="import" size=${18} />Apple-Health-Export wählen</button>
    <input ref=${fileRef} type="file" accept=".zip,.xml,application/zip,text/xml" hidden onChange=${pick} />
    <p class="small muted">Health-App → Profilbild → „Alle Gesundheitsdaten exportieren“ → in Dateien sichern, dann hier die export.zip wählen. Gelesen werden die letzten ${state.repo.settings.import.windowDays} Tage.</p>
    ${p ? html`<div class="stack small"><${Progress} ratio=${p.ratio} /><span class="muted tnum">${mb(p.ratio * p.total)} von ${mb(p.total)} · ${num(p.used || 0)} Werte</span></div>` : null}
    ${err ? html`<p class="small" style="color:var(--crit)">${err}</p>` : null}
  </div>`;
}

function BodyData() {
  const s = state.repo.settings;
  const set = (path, v) => saveSettings(setPath(s, path, v));
  const age = ageOf(s);
  const bmi = bmiOf(s);
  return html`<section class="card" id="profil">
    <div class="card-head"><h2>Über dich</h2><span class="tiny muted">alles freiwillig</span></div>
    <p class="small muted" style="margin-bottom:10px">Macht Normalwerte (Schlafdauer, Schritte, Maximalpuls) passend zu dir. Die Angaben bleiben verschlüsselt auf diesem Gerät.</p>
    <${ProfileFields} profile=${s.profile} onChange=${(k, v) => set(`profile.${k}`, v)} />
    <div class="list" style="margin-top:10px">
      ${bmi ? html`<div class="list-row"><span class="t row" style="gap:4px">BMI<${InfoButton} k="bmi" value=${bmi} label="BMI" /></span><span class="num">${num(bmi, 1)}</span></div>` : null}
      <div class="list-row"><span class="t row" style="gap:4px">Maximalpuls<${InfoButton} k="hrMax" value=${hrMaxOf(s)} label="Maximalpuls" /></span><${Stepper} id="hrmax" value=${s.profile.hrMax ?? hrMaxOf(s)} min=${130} max=${220} step=${1} onChange=${(v) => set('profile.hrMax', v || null)} />
        <span class="d">${s.profile.hrMax ? html`eigener Wert · <button class="linkbtn" onClick=${() => set('profile.hrMax', null)}>Schätzung nutzen</button>` : age ? 'geschätzt: 208 − 0,7 × Alter' : 'Standardwert 190, bis du dein Geburtsjahr einträgst'}</span></div>
      <div class="list-row"><span class="t row" style="gap:4px">Schlafbedarf (Basis)<${InfoButton} k="sleepNeed" value=${s.profile.sleepNeedBase} label="Schlafbedarf" /></span><${Stepper} id="need" value=${s.profile.sleepNeedBase} min=${5} max=${11} step=${0.25} unit="h" onChange=${(v) => v && set('profile.sleepNeedBase', v)} /></div>
    </div>
  </section>`;
}

/**
 * Gewicht als Verlauf: jede Eingabe ist eine Messung mit Datum und landet als Messwert
 * neben den Daten aus Health. Die letzte Messung füllt zugleich das Profil für den BMI.
 */
function WeightLog() {
  const [kg, setKg] = useState('');
  const [day, setDay] = useState(state.today);
  const [busy, setBusy] = useState(false);
  const res = state.results;
  const dates = res?.dates || [];
  const points = [];
  for (const k of dates) {
    const v = res.days.get(k)?.mass;
    if (isNum(v)) points.push({ date: k, kg: v });
  }
  const letzte = points[points.length - 1] || null;
  const window90 = dates.slice(-90);
  let carry = null;
  let age = 0;
  const line = window90.map((k) => {
    const v = res.days.get(k)?.mass;
    if (isNum(v)) {
      carry = v;
      age = 0;
      return v;
    }
    age++;
    return carry != null && age <= 21 ? carry : null;
  });
  const hat = line.some(isNum);
  const letzte30 = points.filter((x) => x.date > addDays(state.today, -30));
  const davor = points.filter((x) => x.date <= addDays(state.today, -30) && x.date > addDays(state.today, -60));
  const trend = letzte30.length && davor.length ? mean(letzte30.map((x) => x.kg)) - mean(davor.map((x) => x.kg)) : null;

  const speichern = async (e) => {
    e.preventDefault();
    const v = Number(String(kg).replace(',', '.'));
    if (!Number.isFinite(v) || v < 25 || v > 300) {
      toast('Bitte ein Gewicht zwischen 25 und 300 kg eintragen', 'error');
      return;
    }
    if (day > state.today) {
      toast('Ein Datum in der Zukunft geht nicht', 'error');
      return;
    }
    setBusy(true);
    try {
      // 8 Uhr morgens: Gewicht wird üblicherweise nach dem Aufstehen gemessen
      const t = new Date(`${day}T08:00:00`).getTime();
      await state.repo.addSamples([{ type: 'mass', t, e: t, v, src: 'Hand' }]);
      await saveSettings({ ...state.repo.settings, profile: { ...state.repo.settings.profile, weightKg: v } });
      recompute();
      setKg('');
      toast(`${num(v, 1)} kg für den ${dateShort(day)} gespeichert`);
    } finally {
      setBusy(false);
    }
  };

  return html`<section class="card" aria-labelledby="h-weight">
    <div class="card-head"><h2 id="h-weight">Gewicht</h2>${letzte ? html`<span class="tiny muted">zuletzt ${dateShort(letzte.date)}</span>` : null}</div>
    <form class="row" style="gap:8px;flex-wrap:wrap;align-items:flex-end" onSubmit=${speichern}>
      <label class="grow field-label" style="min-width:120px">Gewicht
        <input id="w-kg" class="field" type="text" inputmode="decimal" autocomplete="off" placeholder=${letzte ? num(letzte.kg, 1) : '78,0'}
          value=${kg} onInput=${(e) => setKg(e.currentTarget.value)} />
      </label>
      <label class="field-label" style="min-width:140px">Tag
        <input id="w-day" class="field" type="date" max=${todayKey()} value=${day} onInput=${(e) => setDay(e.currentTarget.value)} />
      </label>
      <button class="btn primary" type="submit" disabled=${busy}>Eintragen</button>
    </form>
    ${hat ? html`<div style="margin-top:12px">
      <${TimeChart} label="Gewicht der letzten 90 Tage" dates=${window90} weekends=${false}
        series=${[{ key: 'kg', label: 'Gewicht', values: line, color: 'var(--ink)' }]} fmt=${(v) => `${num(v, 1)} kg`} tickFmt=${(v) => num(v, 1)} height=${140} />
      <div class="list" style="margin-top:8px">
        <div class="list-row"><span class="t">Letzte Messung</span><span class="num">${num(letzte.kg, 1)} kg</span><span class="d">${dateShort(letzte.date)}</span></div>
        ${isNum(trend) ? html`<div class="list-row"><span class="t">Letzte 30 Tage</span><span class="num">${trend > 0 ? '+' : '−'}${num(Math.abs(trend), 1)} kg</span>
          <span class="d">Schnitt gegen die 30 Tage davor</span></div>` : null}
        <div class="list-row"><span class="t">Messungen</span><span class="num">${num(points.length)}</span><span class="d">aus Health und von Hand</span></div>
      </div>
    </div>` : html`<p class="small muted" style="margin-top:10px">Noch keine Messung. Trage dein Gewicht ein, dann zeichnet die App den Verlauf – hier und im Reiter „Verlauf“. Eine Waage, die an Apple Health schreibt, füllt ihn von selbst.</p>`}
  </section>`;
}

function ImportSettings() {
  const s = state.repo.settings;
  return html`<section class="card">
    <div class="card-head"><h2>Beim Import</h2></div>
    <div class="list">
      <div class="list-row"><span class="t">HRV-Tagesversatz</span><span></span>
        <span class="d">Einschalten, falls Zepp HRV-Werte einen Tag zu früh einträgt.</span>
        <div style="grid-column:1 / -1"><${Segmented} label="HRV-Tagesversatz" value=${s.import.hrvDayShift} onChange=${(v) => saveSettings(setPath(s, 'import.hrvDayShift', v))} options=${[{ value: 0, label: 'aus' }, { value: 1, label: '+1 Tag' }]} /></div></div>
    </div>
  </section>`;
}

function DayPicker({ value, onChange, label }) {
  return html`<div class="daygrid" role="group" aria-label=${label}>${[1, 2, 3, 4, 5, 6, 0].map((d) => html`<button type="button" class="chip" aria-pressed=${value.includes(d) ? 'true' : 'false'}
    onClick=${() => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d].sort())}>${WEEKDAYS[d]}</button>`)}</div>`;
}

/** Welche Karten auf „Heute“ erscheinen. Karten ohne Daten lassen sich zusammen ausblenden. */
function HomeCards() {
  const s = state.repo.settings;
  const rep = dataReport({ index: state.repo.index, results: state.results, settings: s, lastImport: state.lastImport, today: state.today });
  const leer = new Set(emptyCards(rep));
  const offen = HOME_CARDS.filter((c) => leer.has(c.id) && cardOn(s, c.id));
  const alleAus = async () => {
    let next = s;
    for (const c of offen) next = withCard(next, c.id, false);
    await saveSettings(next);
    toast(`${offen.length} ${offen.length === 1 ? 'Karte' : 'Karten'} ausgeblendet`);
  };
  return html`<section class="card" aria-labelledby="h-cards">
    <div class="card-head"><h2 id="h-cards">Karten auf „Heute“</h2></div>
    <p class="small ink2" style="margin-bottom:8px"><b>Schneller direkt auf „Heute“:</b> lange auf eine Karte drücken, dann verschieben, Größe ändern oder ausblenden. Was du nicht brauchst, blendest du hier aus. Mit der Größe bestimmst du, wie viel Platz eine Karte bekommt: <b>klein</b> ist ein Quadrat über die halbe Breite und zeigt nur den wichtigsten Wert, <b>mittel</b> dasselbe über die ganze Breite, <b>groß</b> ein Quadrat über die ganze Breite, <b>voll</b> die gewohnte Karte. Zwei kleine Kacheln stehen nebeneinander. Die Tagesform und die Karten für Import, Check-in und Frühwarnungen bleiben immer.</p>
    ${offen.length ? html`<div class="banner" style="margin-bottom:10px">
      <${Icon} name="info" size=${18} />
      <div class="grow stack-s">
        <span><b>${offen.length} ${offen.length === 1 ? 'Karte hat' : 'Karten haben'} keine Daten:</b> ${offen.map((c) => c.label).join(', ')}.</span>
        <button type="button" class="btn small" style="justify-self:start" onClick=${alleAus}>Diese ausblenden</button>
      </div>
    </div>` : null}
    <div class="list">
      ${HOME_CARDS.map((c) => html`<div class="list-row" key=${c.id}>
        <span class="t">${c.label}</span>
        <${Switch} id=${`card-${c.id}`} label=${c.label} checked=${cardOn(s, c.id)} onChange=${(v) => saveSettings(withCard(s, c.id, v))} />
        <span class="d">${c.hint}${leer.has(c.id) ? ' · Zurzeit ohne Daten.' : ''}</span>
        ${cardOn(s, c.id) && sizesOf(c.id).length > 1 ? html`<div class="sizepick" role="group" aria-label=${`Größe von „${c.label}“`}>
          ${CARD_SIZES.map((g) => html`<button type="button" key=${g.id}
            class=${`chip tiny${cardSize(s, c.id) === g.id ? ' on' : ''}`}
            aria-pressed=${cardSize(s, c.id) === g.id ? 'true' : 'false'} title=${g.hint}
            onClick=${() => saveSettings(withCardSize(s, c.id, g.id))}>
            <span class=${`sizeicon s-${g.id}`} aria-hidden="true"></span>${g.label}</button>`)}
        </div>` : null}
      </div>`)}
    </div>
  </section>`;
}

function Preferences() {
  const s = state.repo.settings;
  const set = (path, v) => saveSettings(setPath(s, path, v));
  return html`<section class="card">
    <div class="card-head"><h2>Anzeige und Check-in</h2>
      <button type="button" class="btn small ghost" onClick=${() => { navigate('heute'); startTour(); }}>Rundgang starten</button></div>
    <div class="list">
      <div class="list-row"><span class="t">Erscheinungsbild</span><span></span>
        <div style="grid-column:1 / -1"><${Segmented} label="Erscheinungsbild" value=${s.display.theme} onChange=${(v) => set('display.theme', v)} options=${[{ value: 'auto', label: 'Auto' }, { value: 'dark', label: 'Dunkel' }, { value: 'light', label: 'Hell' }]} /></div></div>
      <div class="list-row"><span class="t">Farben</span><span></span>
        <div style="grid-column:1 / -1"><${Segmented} label="Farbvariante" value=${s.display.palette} onChange=${(v) => set('display.palette', v)}
          options=${[{ value: 'rot', label: 'Rot' }, { value: 'schiefer', label: 'Schiefer' }]} /></div>
        <span class="d">„Rot“ ist weiß mit Rottönen, „Schiefer“ das ruhige Nachtblau der ersten Versionen. Hell oder dunkel stellst du oben ein.</span></div>
      <div class="list-row"><span class="t">Scores erst nach dem Morgencheck</span><${Switch} id="gate" label="Scores erst nach dem Morgencheck" checked=${s.display.hideScoresUntilMorning} onChange=${(v) => set('display.hideScoresUntilMorning', v)} />
        <span class="d">Verhindert, dass die Zahl dein Gefühl beeinflusst.</span></div>
      <div class="list-row"><span class="t">Frühwarnungen auf „Heute“</span><${Switch} id="warn" label="Frühwarnungen" checked=${s.display.warnings} onChange=${(v) => set('display.warnings', v)} />
        <span class="d">Meldet dauerhafte Abweichungen bei Ruhepuls, HRV, Atemfrequenz, Blutsauerstoff, Schlafdauer und Stimmung. Grenzen unter „Modell und Gewichte“.</span></div>
      <div class="list-row"><span class="t">Sport aus dem Puls erkennen</span><${Switch} id="det" label="Sport aus dem Puls erkennen" checked=${s.model.detect.on} onChange=${(v) => set('model.detect.on', v)} />
        <span class="d">Fragt auf „Heute“ nach, wenn der Puls über ${num(s.model.detect.minMin)} Minuten erhöht war, ohne dass ein Training eingetragen ist. Jede Antwort verbessert die Schätzung.</span></div>
      <div class="list-row"><span class="t">Intimität zur Auswahl anbieten</span><${Switch} id="priv" label="Intimität zur Auswahl anbieten" checked=${s.survey.askPrivate} onChange=${(v) => set('survey.askPrivate', v)} />
        <span class="d">Erhöhter Puls hat nicht immer mit Sport zu tun. Ist das aus, taucht die Art nirgends auf.</span></div>
      <div class="list-row"><span class="t">Gelerntes zurücksetzen</span>
        <button type="button" class="btn small ghost" onClick=${async () => { await saveSettings({ ...state.repo.settings, learned: { sport: { v: 1, byId: {}, n: 0 }, notSport: [] } }); toast('Die Erkennung beginnt wieder von vorn'); }}>Zurücksetzen</button>
        <span class="d">${(() => { const n = Object.keys(s.learned?.sport?.byId || {}).length; return n ? `Die App kennt ${n} ${n === 1 ? 'Sportart' : 'Sportarten'} aus ${num(s.learned.sport.n)} Einträgen.` : 'Noch nichts gelernt.'; })()} Verwirft auch die Zeiträume, die du als „Kein Sport“ markiert hast.</span></div>
      <div class="list-row"><span class="t">Logbuch zählt zur Tagesform</span><${Switch} id="lifest" label="Logbuch zählt zur Tagesform" checked=${s.model.form.lifestyle.on} onChange=${(v) => set('model.form.lifestyle.on', v)} />
        <span class="d">Alkohol, Koffein und Wasser des Vortags verschieben die Tagesform um höchstens ${num(s.model.form.lifestyle.cap)} Punkte nach unten und ${num(s.model.form.lifestyle.bonus)} nach oben. Die Gründe stehen unter „Was deine Werte bewegt“.</span></div>
      <div class="list-row"><span class="t">Hinweis bei fehlenden Messwerten</span><${Switch} id="dchk" label="Hinweis bei fehlenden Messwerten" checked=${s.display.dataCheck} onChange=${(v) => set('display.dataCheck', v)} />
        <span class="d">Meldet auf „Heute“, welche Werte nicht ankommen und welche Berechnungen dadurch ausfallen. Die ganze Prüfung steht unter „Daten importieren“.</span></div>
      <div class="list-row"><span class="t">Nikotin und Cannabis abfragen</span><${Switch} id="nic" label="Nikotin und Cannabis abfragen" checked=${s.survey.askNicotine} onChange=${(v) => set('survey.askNicotine', v)} /></div>
      <div class="list-row"><span class="t">Sensible Fragen</span><${Switch} id="sens" label="Sensible Fragen" checked=${s.survey.sensitive} onChange=${(v) => set('survey.sensitive', v)} />
        <span class="d">Zum Beispiel Intimität. Bleibt nur auf deinem Gerät.</span></div>
      <div class="list-row"><span class="t">Umfang des Check-ins</span><span></span>
        <div style="grid-column:1 / -1"><${Segmented} label="Umfang des Check-ins" value=${s.survey.depth} onChange=${(v) => set('survey.depth', v)} options=${[{ value: 'kurz', label: 'Kurz' }, { value: 'standard', label: 'Standard' }, { value: 'ausfuehrlich', label: 'Ausführlich' }]} /></div>
        <span class="d">${{ kurz: 'Nur die Kernfragen; alles Weitere hinter „Weitere Fragen“.', standard: 'Kernfragen und die drei wichtigsten optionalen Fragen.', ausfuehrlich: 'Alle Fragen, die wichtigsten zuerst.' }[s.survey.depth] || ''}</span></div>
      <div class="list-row"><span class="t">Ernährungsfragen vorziehen am</span><span></span><span class="d"><${DayPicker} label="Ernährungsfragen" value=${s.survey.nutritionDays} onChange=${(v) => set('survey.nutritionDays', v)} /></span></div>
      <div class="list-row"><span class="t">Stressfragen vorziehen am</span><span></span><span class="d"><${DayPicker} label="Stressfragen" value=${s.survey.stressDays} onChange=${(v) => set('survey.stressDays', v)} /></span></div>
      <div class="list-row"><span class="t">Wochenrückblick am</span><span></span><span class="d"><div class="daygrid" role="group" aria-label="Wochenrückblick">${[1, 2, 3, 4, 5, 6, 0].map((d) => html`<button type="button" class="chip" aria-pressed=${s.survey.weeklyDay === d ? 'true' : 'false'} onClick=${() => set('survey.weeklyDay', d)}>${WEEKDAYS[d]}</button>`)}</div></span></div>
      ${s.survey.customSupplements?.some((c) => !c.hidden) ? html`<div class="list-row"><span class="t">Eigene Supplements</span><span></span>
        <span class="d"><span class="chips">${s.survey.customSupplements.filter((c) => !c.hidden).map((c) => html`<button type="button" class="chip" aria-label=${`${c.label} entfernen`} onClick=${() => set('survey.customSupplements', s.survey.customSupplements.map((x) => (x.id === c.id ? { ...x, hidden: true } : x)))}>${c.label}<${Icon} name="close" size=${14} /></button>`)}</span>
        <span style="display:block;margin-top:6px">Entfernen blendet das Mittel nur in der Auswahl aus; gespeicherte Antworten bleiben.</span></span></div>` : null}
    </div>
  </section>`;
}

function Environment() {
  const s = state.repo.settings;
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [err, setErr] = useState(null);
  const offline = (what) => (state.preview ? `In der Vorschau sind externe Abfragen gesperrt; in der installierten App funktioniert ${what}.` : `${what[0].toUpperCase()}${what.slice(1)} gerade nicht möglich. Prüfe die Internetverbindung.`);
  const search = async () => {
    setErr(null);
    try {
      setResults(await searchPlace(q));
    } catch {
      setErr(offline('die Ortssuche'));
    }
  };
  const load = async () => {
    setErr(null);
    try {
      // Bei automatischem Standort zuerst den Ort auffrischen; klappt das nicht, bleibt der letzte Ort
      if (s.context.auto) await useCurrentLocation({ prompt: true, refresh: false }).catch(() => {});
      const n = await refreshContext();
      toast(`${n} Tage Wetter und Luftqualität geladen`);
    } catch {
      setErr(offline('das Laden'));
    }
  };
  const choose = async (p) => {
    let next = setPath(s, 'context.place', { name: p.name, region: p.region, lat: Math.round(p.lat * 100) / 100, lon: Math.round(p.lon * 100) / 100, source: 'manual' });
    next = setPath(setPath(next, 'context.enabled', true), 'context.auto', false);
    await saveSettings(next);
    setResults(null);
    await load();
  };
  const toggleAuto = async (on) => {
    setErr(null);
    if (!on) return saveSettings(setPath(s, 'context.auto', false));
    update({ busy: 'Standort wird abgefragt …' });
    try {
      await useCurrentLocation({ prompt: true });
      toast('Standort gespeichert, Umweltdaten werden geladen');
    } catch (e) {
      setErr(state.preview ? 'In der Vorschau ist der Standort gesperrt.' : e.message);
    } finally {
      update({ busy: null });
    }
  };
  const days = state.repo.context.size;
  return html`<section class="card">
    <div class="card-head"><h2>Umwelt</h2></div>
    <div class="list">
      <div class="list-row"><span class="t">Standort automatisch</span><${Switch} id="autoloc" label="Standort automatisch" checked=${Boolean(s.context.auto)} onChange=${toggleAuto} />
        <span class="d">Wetter, Feinstaub und Pollen für deinen aktuellen Ort, auch unterwegs. Gerundet auf etwa 1 km; nur diese Koordinate geht an Open-Meteo.</span></div>
      ${s.context.place ? html`<div class="list-row"><span class="t small">${formatPlace(s.context.place)}</span><button class="btn small" onClick=${load}><${Icon} name="sync" size=${16} />Laden</button>
        <span class="d">${days} Tage gespeichert${state.repo.meta.lastContext ? `, zuletzt ${ago(state.repo.meta.lastContext)}` : ''}</span></div>` : null}
    </div>
    <details class="more" style="margin-top:8px">
      <summary class="small">Ort lieber von Hand wählen <${Icon} name="down" size=${16} /></summary>
      <div class="row" style="margin-top:8px">
        <input class="field grow" type="search" placeholder="Ort suchen, z. B. Berlin" value=${q} onInput=${(e) => setQ(e.currentTarget.value)} onKeyDown=${(e) => e.key === 'Enter' && search()} aria-label="Ort suchen" />
        <button class="btn small" disabled=${q.trim().length < 2} onClick=${search}>Suchen</button>
      </div>
      ${results ? html`<div class="list" style="margin-top:8px">${results.length ? results.map((p) => html`<button class="list-row" style="background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;color:inherit" onClick=${() => choose(p)}><span class="t">${p.name}</span><span></span><span class="d">${p.region}</span></button>`) : html`<p class="small muted">Nichts gefunden.</p>`}</div>` : null}
    </details>
    ${err ? html`<p class="small error-text" style="margin-top:8px">${err}</p>` : null}
    <p class="tiny muted" style="margin-top:10px">Open-Meteo liefert bis zu 92 Tage rückwirkend; öffne die App also mindestens alle drei Monate. ${ATTRIBUTION}</p>
  </section>`;
}

function Account() {
  const [mode, setMode] = useState(null);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState(null);
  const [err, setErr] = useState(null);
  if (state.demo) {
    return html`<section class="card stack">
      <div class="card-head" style="margin-bottom:0"><h2>Konto</h2></div>
      <p class="small ink2">${state.preview ? 'Das ist die Vorschau mit Beispieldaten. Konten mit Name und PIN gibt es in der installierten App.' : 'Du siehst Beispieldaten ohne Konto.'}</p>
      ${state.preview ? null : html`<button class="btn small primary" onClick=${leaveDemo}>Konto anlegen oder anmelden</button>`}
    </section>`;
  }
  const a = state.account;
  const reset = () => {
    setMode(null);
    setOldPin('');
    setNewPin('');
    setConfirm('');
    setErr(null);
  };
  const changePin = async () => {
    setErr(null);
    try {
      await accounts.changePin(a.id, oldPin, newPin);
      reset();
      toast('PIN geändert');
    } catch (e) {
      setErr(e.message);
    }
  };
  const renewCode = async () => {
    setErr(null);
    try {
      setCode(await renewRecovery(oldPin));
      setOldPin('');
    } catch (e) {
      setErr(e.message);
    }
  };
  const linked = Boolean(state.sync?.linked);
  const pinInput = (id, label, value, set) => html`<label class="field-label" for=${id}>${label}<input id=${id} class="field pin" type="password" inputmode="numeric" autocomplete="off" maxlength="8" value=${value} onInput=${(e) => set(e.currentTarget.value.replace(/\D/g, '').slice(0, 8))} /></label>`;
  return html`<section class="card stack">
    <div class="row" style="gap:12px"><${Avatar} a=${a} size=${44} /><div class="grow"><h2>${a.name}</h2><p class="tiny muted">${linked ? 'Online-Konto · Ende-zu-Ende verschlüsselt' : 'Konto auf diesem Gerät · Daten verschlüsselt'}</p></div></div>
    ${mode === 'pin' ? html`<div class="stack">
      ${pinInput('old-pin', 'Bisherige PIN', oldPin, setOldPin)}
      ${pinInput('new-pin', 'Neue PIN (4 bis 8 Ziffern)', newPin, setNewPin)}
      ${err ? html`<p class="small error-text">${err}</p>` : null}
      <div class="row"><button class="btn small primary" disabled=${oldPin.length < 4 || newPin.length < 4} onClick=${changePin}>PIN ändern</button><button class="btn small ghost" onClick=${reset}>Abbrechen</button></div>
    </div>` : mode === 'code' ? html`<div class="stack">
      ${code ? html`<p class="small ink2">Dein neuer Wiederherstellungscode. Der alte gilt nicht mehr${linked ? ', auch nicht für neue Geräte' : ''}.</p><div class="code-box">${code}</div>
        <button class="btn small" onClick=${() => { setCode(null); reset(); }}>Gesichert, fertig</button>` : html`
        ${pinInput('code-pin', 'PIN zur Bestätigung', oldPin, setOldPin)}
        ${err ? html`<p class="small error-text">${err}</p>` : null}
        <div class="row"><button class="btn small primary" disabled=${oldPin.length < 4} onClick=${renewCode}>Neuen Code erzeugen</button><button class="btn small ghost" onClick=${reset}>Abbrechen</button></div>`}
    </div>` : mode === 'delete' ? html`<div class="confirm">
      <b>Konto „${a.name}“ ${linked ? 'von diesem Gerät löschen?' : 'und alle Daten löschen?'}</b>
      <p class="small ink2">${linked ? 'Messwerte, Antworten, Logbuch und Einstellungen verschwinden von diesem Gerät. Das Online-Konto und die anderen Geräte bleiben; löschen kannst du es unten bei „Auf mehreren Geräten“.' : 'Messwerte, Antworten, Logbuch und Einstellungen dieses Kontos verschwinden von diesem Gerät.'} Tippe den Namen zur Bestätigung.</p>
      <input class="field" value=${confirm} onInput=${(e) => setConfirm(e.currentTarget.value)} aria-label="Name zur Bestätigung" autocomplete="off" />
      <div class="row"><button class="btn small danger" disabled=${confirm.trim().toLocaleLowerCase('de-DE') !== a.name.toLocaleLowerCase('de-DE')} onClick=${deleteCurrentAccount}>Endgültig löschen</button><button class="btn small ghost" onClick=${reset}>Abbrechen</button></div>
    </div>` : html`<div class="row wrap">
      <button class="btn small" onClick=${signOut}>Abmelden</button>
      <button class="btn small ghost" onClick=${() => setMode('pin')}>PIN ändern</button>
      <button class="btn small ghost" onClick=${() => setMode('code')}>Neuer Wiederherstellungscode</button>
      <button class="btn small danger" onClick=${() => setMode('delete')}>Konto löschen</button>
    </div>`}
  </section>`;
}

function SyncState({ sync }) {
  const st = sync.state;
  if (st === 'syncing') return html`<span class="sync-state"><i class="dot info"></i>gleicht ab …</span>`;
  if (st === 'offline') return html`<span class="sync-state"><i class="dot warn"></i>offline, gleicht später ab</span>`;
  if (st === 'reauth') return html`<span class="sync-state"><i class="dot warn"></i>Anmeldung nötig</span>`;
  if (st === 'error') return html`<span class="sync-state"><i class="dot crit"></i>Fehler</span>`;
  return html`<span class="sync-state"><i class="dot good"></i>${sync.lastSync ? `abgeglichen ${ago(sync.lastSync)}` : 'verbunden'}</span>`;
}

/** Einrichtung für Betreiber: Firebase-Zugang einfügen, Datei und Regeln für das Repository anzeigen. */
function SyncSetup() {
  const [text, setText] = useState('');
  const [err, setErr] = useState(null);
  const cfg = syncConfig();
  const source = configSource();
  const copy = async (t, what) => {
    try {
      await navigator.clipboard.writeText(t);
      toast(`${what} kopiert`);
    } catch {
      toast('Kopieren nicht möglich, bitte markieren und kopieren.', 'error');
    }
  };
  const save = () => {
    setErr(null);
    const parsed = parseFirebaseConfig(text);
    if (!parsed) return setErr('apiKey und projectId nicht gefunden. Füge den ganzen Abschnitt „const firebaseConfig = { … }“ ein.');
    try {
      saveDeviceConfig(parsed);
      location.reload();
    } catch (e) {
      setErr(e.message);
    }
  };
  return html`<details class="more" style="margin-top:8px">
    <summary class="small">Online-Konten einrichten (für Betreiber) <${Icon} name="down" size=${16} /></summary>
    <div class="stack small ink2" style="margin-top:8px">
      ${cfg ? html`<p>Firebase-Projekt <b>${cfg.projectId}</b> ist ${source === 'site' ? 'für alle eingerichtet (Datei sync-config.js)' : 'nur auf diesem Gerät eingetragen'}.</p>` : html`<p>Einmalig ein kostenloses Firebase-Projekt anlegen; die Schritte stehen in der README. Dann hier den Abschnitt „const firebaseConfig = { … }“ aus Firebase einfügen.</p>`}
      ${!cfg || source === 'device' ? html`<textarea class="field mono" rows="5" placeholder="const firebaseConfig = { apiKey: …, projectId: … }" value=${text} onInput=${(e) => setText(e.currentTarget.value)} aria-label="Firebase-Konfiguration"></textarea>
        ${err ? html`<p class="error-text">${err}</p>` : null}
        <button class="btn small" disabled=${text.trim().length < 20} onClick=${save}>Auf diesem Gerät verwenden</button>` : null}
      ${cfg && source === 'device' ? html`<p>Damit alle Geräte und Freunde es nutzen: im Repository <b>Add file → Create new file</b>, Name <code>sync-config.js</code>, diesen Inhalt einfügen, <b>Commit changes</b>.</p>
        <pre class="codeblock">${configFileContent(cfg)}</pre>
        <div class="row wrap"><button class="btn small" onClick=${() => copy(configFileContent(cfg), 'Inhalt')}><${Icon} name="clipboard" size=${16} />Inhalt kopieren</button>
        <button class="btn small ghost" onClick=${() => { clearDeviceConfig(); location.reload(); }}>Eintrag auf diesem Gerät entfernen</button></div>` : null}
      <p>Firestore-Regeln (Firestore Database → Regeln):</p>
      <pre class="codeblock">${FIRESTORE_RULES}</pre>
      <button class="btn small ghost" style="justify-self:start" onClick=${() => copy(FIRESTORE_RULES, 'Regeln')}><${Icon} name="clipboard" size=${16} />Regeln kopieren</button>
    </div>
  </details>`;
}

/** Auf mehreren Geräten: Online-Konto verbinden, Status, neu anmelden, lösen, löschen. */
function Online() {
  const [mode, setMode] = useState(null);
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState(null);
  if (state.demo || state.preview) return null;
  const cfg = syncConfig();
  const sync = state.sync;
  const linked = Boolean(sync?.linked);
  const reset = () => {
    setMode(null);
    setPw('');
    setPw2('');
    setErr(null);
  };
  const run = async (fn) => {
    setErr(null);
    try {
      await fn();
      reset();
    } catch (e) {
      setErr(e.message);
    }
  };
  const head = html`<div class="card-head" style="margin-bottom:0"><h2 class="row" style="gap:6px"><${Icon} name="cloud" size=${20} />Auf mehreren Geräten</h2>${linked ? html`<${SyncState} sync=${sync} />` : null}</div>`;
  if (!cfg) {
    return html`<section class="card stack">
      ${head}
      <p class="small ink2">Mit einem Online-Konto (E-Mail und Passwort) nutzt du dieselben Daten auf iPhone, iPad und Mac, auch gleichzeitig. Dafür braucht diese Seite einmalig ein kostenloses Firebase-Projekt.</p>
      <${SyncSetup} />
    </section>`;
  }
  if (!linked) {
    return html`<section class="card stack">
      ${head}
      <p class="small ink2">Verbinde dieses Konto mit E-Mail und Passwort. Alles wird auf diesem Gerät verschlüsselt und dann hochgeladen; der Server sieht nur unlesbare Blöcke. Weitere Geräte melden sich mit E-Mail, Passwort und einmal deinem Wiederherstellungscode an.</p>
      <p class="small ink2">Hochgeladen wird der ganze Bestand: Messwerte aller Tage, Trainings mit deinen Änderungen, Notizen und Bildern, Check-in-Antworten, Logbuch, Umweltdaten und Einstellungen. Am PC steht danach dasselbe wie hier. Beim ersten Mal kann das ein paar Minuten dauern – die App zeigt den Fortschritt.</p>
      ${mode === 'link' ? html`<form class="stack" onSubmit=${(e) => { e.preventDefault(); if (pw !== pw2) return setErr('Die beiden Passwörter stimmen nicht überein.'); run(() => linkOnline(email, pw)); }}>
        <label class="field-label" for="d-email">E-Mail<input id="d-email" class="field" type="email" inputmode="email" autocomplete="username" autocapitalize="off" spellcheck="false" value=${email} onInput=${(e) => setEmail(e.currentTarget.value)} /></label>
        <${PasswordField} id="d-pw" label="Passwort (mindestens 8 Zeichen)" value=${pw} onInput=${setPw} autoComplete="new-password" />
        <${PasswordField} id="d-pw2" label="Passwort wiederholen" value=${pw2} onInput=${setPw2} autoComplete="new-password" />
        ${err ? html`<p class="small error-text" role="alert">${err}</p>` : null}
        <div class="row"><button class="btn small primary" type="submit" disabled=${!validEmail(email) || pw.length < 8 || pw2.length < 8}>Verbinden und hochladen</button><button type="button" class="btn small ghost" onClick=${reset}>Abbrechen</button></div>
      </form>` : html`<button class="btn small primary" style="justify-self:start" onClick=${() => setMode('link')}><${Icon} name="cloud" size=${16} />Online-Konto verbinden</button>`}
      <p class="tiny muted">Gibt es schon ein Online-Konto (etwa vom iPad)? Dann hier abmelden und auf der Startseite „Mit Online-Konto anmelden“ wählen.</p>
      ${configSource() === 'device' ? html`<${SyncSetup} />` : null}
    </section>`;
  }
  return html`<section class="card stack">
    ${head}
    <dl class="kv">
      <dt>E-Mail</dt><dd class="small">${sync.email}</dd>
      ${sync.error && sync.state !== 'idle' && sync.state !== 'syncing' ? html`<dt>Hinweis</dt><dd class="small">${sync.error}</dd>` : null}
    </dl>
    ${sync.state === 'reauth' ? html`<form class="stack" onSubmit=${(e) => { e.preventDefault(); run(() => onlineReauth(pw)); }}>
      <p class="small ink2">Das Passwort wurde geändert oder die Anmeldung ist abgelaufen. Melde dich neu an; die Daten bleiben.</p>
      <${PasswordField} id="d-re" label="Passwort" value=${pw} onInput=${setPw} />
      ${err ? html`<p class="small error-text" role="alert">${err}</p>` : null}
      <button class="btn small primary" type="submit" style="justify-self:start" disabled=${pw.length < 6}>Neu anmelden</button>
    </form>` : null}
    ${mode === 'unlink' ? html`<div class="confirm">
      <b>Verbindung auf diesem Gerät lösen?</b>
      <p class="small ink2">Die Daten bleiben hier und in der Cloud. Dieses Gerät gleicht dann nicht mehr ab.</p>
      ${err ? html`<p class="small error-text">${err}</p>` : null}
      <div class="row"><button class="btn small" onClick=${() => run(onlineUnlink)}>Verbindung lösen</button><button class="btn small ghost" onClick=${reset}>Abbrechen</button></div>
    </div>` : mode === 'delete' ? html`<form class="confirm" onSubmit=${(e) => { e.preventDefault(); run(() => onlineDelete(pw)); }}>
      <b>Online-Konto und alle Daten in der Cloud löschen?</b>
      <p class="small ink2">Andere Geräte gleichen danach nicht mehr ab; ihre Daten bleiben dort. Dieses Gerät behält seine Daten als Konto nur auf diesem Gerät.</p>
      <${PasswordField} id="d-del" label="Passwort zur Bestätigung" value=${pw} onInput=${setPw} />
      ${err ? html`<p class="small error-text" role="alert">${err}</p>` : null}
      <div class="row"><button class="btn small danger" type="submit" disabled=${pw.length < 6}>Online-Konto löschen</button><button type="button" class="btn small ghost" onClick=${reset}>Abbrechen</button></div>
    </form>` : html`<div class="row wrap">
      <button class="btn small" disabled=${sync.state === 'syncing' || sync.state === 'reauth'} onClick=${() => runSync()}><${Icon} name="sync" size=${16} />Jetzt abgleichen</button>
      <button class="btn small ghost" onClick=${() => setMode('unlink')}>Verbindung lösen</button>
      <button class="btn small danger" onClick=${() => setMode('delete')}>Online-Konto löschen</button>
    </div>`}
    <${SyncScope} />
    <p class="tiny muted">Neues Gerät: dort „Mit Online-Konto anmelden“, dann E-Mail, Passwort und einmal der Wiederherstellungscode. Danach holt es sich alles – auch rückwirkend.</p>
  </section>`;
}

/** Was das Konto abgleicht. Das meiste immer, zwei Dinge auf Wunsch. */
function SyncScope() {
  const s = state.repo.settings;
  const set = async (k, v) => {
    await saveSettings({ ...s, sync: { ...s.sync, [k]: v } });
    update({ version: state.version + 1 });
  };
  return html`<details class="disclose">
    <summary>Was abgeglichen wird <${Icon} name="down" size=${18} /></summary>
    <p class="small muted" style="margin:8px 0">Messwerte, Trainings samt deinen Änderungen, Check-in-Antworten, Logbuch und Einstellungen gehen immer mit – verschlüsselt, der Server sieht nur Blöcke. Zwei Dinge kannst du zurückhalten:</p>
    <div class="list">
      <div class="list-row"><span class="t">Bilder zu Trainings</span>
        <${Switch} id="sy-fotos" label="Bilder abgleichen" checked=${s.sync?.photos !== false} onChange=${(v) => set('photos', v)} />
        <span class="d">Jedes Bild wird einmal übertragen und liegt dann auf allen Geräten. Aus: die Bilder bleiben nur hier (und in der Sicherung).</span></div>
      <div class="list-row"><span class="t">Umweltdaten</span>
        <${Switch} id="sy-umwelt" label="Umweltdaten abgleichen" checked=${s.sync?.context !== false} onChange=${(v) => set('context', v)} />
        <span class="d">Wetter, Feinstaub und Pollen je Tag. Aus: jedes Gerät holt sie selbst – sinnvoll, wenn die Geräte an verschiedenen Orten stehen.</span></div>
    </div>
  </details>`;
}

function ModelParams() {
  const s = state.repo.settings;
  const groups = [...new Set(PARAMS.map((p) => p.group))];
  const set = async (path, raw, p) => {
    const n = Number(String(raw).replace(',', '.'));
    if (!Number.isFinite(n)) return;
    const v = Math.min(p.max, Math.max(p.min, n));
    await saveSettings(setPath(s, path, v));
  };
  const reset = async () => {
    const next = clone(s);
    next.model = clone(DEFAULTS.model);
    next.analysis = clone(DEFAULTS.analysis);
    await saveSettings(next);
    toast('Modell zurückgesetzt');
  };
  return html`<details class="card more">
    <summary>Modell und Gewichte <${Icon} name="down" size=${18} /></summary>
    <p class="small muted" style="margin:8px 0">Startwerte aus dem Konzept. Fehlt ein Messwert, verteilt die App sein Gewicht auf die anderen. Alle Tage werden sofort neu berechnet.</p>
    ${groups.map((g) => html`<div style="margin-top:10px"><div class="eyebrow">${g}</div>
      ${PARAMS.filter((p) => p.group === g).map((p) => html`<label class="param"><span>${p.label}</span>
        <input class="field" type="number" inputmode="decimal" step=${p.step} min=${p.min} max=${p.max} value=${getPath(s, p.path)} onChange=${(e) => set(p.path, e.currentTarget.value, p)} /></label>`)}
    </div>`)}
    <button class="btn small" style="margin-top:12px" onClick=${reset}>Standard wiederherstellen</button>
  </details>`;
}

export async function downloadFile(file) {
  try {
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: file.name });
      return true;
    }
  } catch (e) {
    if (e?.name === 'AbortError') return false;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}

function Backup() {
  const [raw, setRaw] = useState(true);
  const [fotos, setFotos] = useState(true);
  const [confirm, setConfirm] = useState('');
  const [asking, setAsking] = useState(false);
  const [found, setFound] = useState(null);
  const fileRef = useRef(null);
  const exportNow = async () => {
    try {
      update({ busy: 'Sicherung wird gepackt …' });
      const { bytes, bilder } = await buildBackupZip(state.repo, { includeRaw: raw, includePhotos: fotos });
      const name = `formkurve-${state.today}.zip`;
      const ok = await downloadFile(new File([bytes], name, { type: 'application/zip' }));
      if (ok && !state.demo) {
        await state.repo.noteBackup();
        update({ version: state.version + 1 });
      }
      if (ok) toast(`Sicherung gepackt${bilder ? `, ${bilder} ${bilder === 1 ? 'Bild' : 'Bilder'} dabei` : ''}`);
    } catch (e) {
      toast(e.message || 'Download hier nicht möglich', 'error');
    } finally {
      update({ busy: null });
    }
  };
  const pick = async (e) => {
    const f = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!f) return;
    try {
      update({ busy: 'Sicherung wird gelesen …' });
      const { data, photos } = await readBackup(f);
      if (data?.app !== 'formkurve') throw new Error('Das ist keine Formkurve-Sicherung.');
      setFound({ data, photos, info: backupSummary(data, photos), name: f.name });
    } catch (x) {
      toast(x.message || 'Sicherung ungültig', 'error');
    } finally {
      update({ busy: null });
    }
  };
  const loadNow = async () => {
    const { data, photos } = found;
    setFound(null);
    try {
      update({ busy: 'Sicherung wird geladen …' });
      await state.repo.importBackup(data);
      if (photos.length) await state.repo.putPhotos(photos);
      recompute();
      toast('Sicherung geladen');
    } catch (x) {
      toast(x.message || 'Sicherung ungültig', 'error');
    } finally {
      update({ busy: null });
    }
  };
  const linked = Boolean(state.sync?.linked);
  const wipe = async () => {
    try {
      await wipeAllData();
      setAsking(false);
      setConfirm('');
      toast(linked ? 'Daten auf allen Geräten gelöscht' : 'Alle Daten gelöscht');
    } catch (e) {
      toast(e.message || 'Löschen fehlgeschlagen', 'error');
    }
  };
  const last = state.repo.meta.lastBackup;
  const i = found?.info;
  return html`<section class="card" id="backup">
    <div class="card-head"><h2>Backup</h2>${last ? html`<span class="tiny muted">zuletzt ${ago(last)}</span>` : null}</div>
    <p class="small muted" style="margin-bottom:10px">Eine ZIP-Datei mit allem: Einstellungen, Check-ins, Logbuch, Trainings samt Notizen und Bildern, Umweltdaten und – wenn du magst – den Messwerten. Damit lässt sich die App auf einem anderen Gerät vollständig weiterführen.${linked ? ' Dein Online-Konto hält die Geräte ohnehin aktuell; die Datei ist die Kopie für die Hand.' : ''}</p>
    <div class="list">
      <div class="list-row"><span class="t">Messwerte einschließen</span><${Switch} id="raw" label="Messwerte einschließen" checked=${raw} onChange=${setRaw} /><span class="d">Puls, HRV, Schlaf, Schritte. Macht die Datei größer, ist aber nötig, wenn du am anderen Gerät nicht neu aus Apple Health importieren willst.</span></div>
      <div class="list-row"><span class="t">Bilder einschließen</span><${Switch} id="fotos" label="Bilder einschließen" checked=${fotos} onChange=${setFotos} /><span class="d">Die Fotos zu deinen Trainings liegen im Ordner „fotos“ der ZIP-Datei.</span></div>
    </div>
    ${state.preview ? html`<p class="small muted" style="margin-top:8px">In der Vorschau sind Downloads gesperrt.</p>` : null}
    <div class="row wrap" style="margin-top:10px">
      <button class="btn small" disabled=${state.preview} onClick=${exportNow}><${Icon} name="import" size=${16} />Sicherung exportieren</button>
      <button class="btn small ghost" onClick=${() => fileRef.current?.click()}><${Icon} name="file" size=${16} />Sicherung laden</button>
      <input ref=${fileRef} type="file" accept=".zip,.json,application/zip,application/json" hidden onChange=${pick} />
    </div>
    ${i ? html`<div class="confirm" style="margin-top:10px">
      <b>${found.name} laden?</b>
      <p class="small ink2">Darin stecken ${i.tage} ${i.tage === 1 ? 'Tag' : 'Tage'} mit Logbuch oder Check-in, ${i.workouts} ${i.workouts === 1 ? 'Training' : 'Trainings'}, ${i.fotos} ${i.fotos === 1 ? 'Bild' : 'Bilder'}${i.hatMesswerte ? `, Messwerte aus ${i.raw} Paketen` : ', keine Messwerte'}${i.exportedAt ? `. Erstellt am ${new Date(i.exportedAt).toLocaleDateString('de-DE')}` : ''}.</p>
      <p class="small ink2">Vorhandene Tage werden zusammengeführt – neuere Einträge auf diesem Gerät bleiben erhalten.</p>
      <div class="row"><button class="btn small primary" onClick=${loadNow}>Laden</button><button class="btn small ghost" onClick=${() => setFound(null)}>Abbrechen</button></div>
    </div>` : null}
    <hr class="divider" />
    <${FhirExport} />
    <hr class="divider" />
    ${!asking ? html`<button class="btn small danger" onClick=${() => setAsking(true)}>Alle Daten löschen</button>` : html`<div class="confirm">
      <b>Wirklich alle ${state.demo ? 'Beispieldaten' : 'Daten'} löschen?</b>
      <p class="small ink2">${linked ? 'Messwerte, Workouts, Antworten und Logbuch auf allen verbundenen Geräten und in der Cloud, dazu die Umweltdaten hier. Einstellungen und Konto bleiben.' : html`Messwerte, Antworten, Logbuch, Umweltdaten und Einstellungen ${state.demo ? 'der Beispieldaten' : html`im Konto „${state.account?.name}“`}. Das Konto selbst bleibt.`} Tippe LÖSCHEN zur Bestätigung.</p>
      <input class="field" value=${confirm} onInput=${(e) => setConfirm(e.currentTarget.value)} aria-label="Bestätigung" autocomplete="off" />
      <div class="row"><button class="btn small danger" disabled=${confirm.trim().toUpperCase() !== 'LÖSCHEN'} onClick=${wipe}>Endgültig löschen</button><button class="btn small ghost" onClick=${() => { setAsking(false); setConfirm(''); }}>Abbrechen</button></div>
    </div>`}
  </section>`;
}

/** Export in HL7 FHIR R4 – für Arzt, Klinik oder eine Studie. */
function FhirExport() {
  const [scores, setScores] = useState(true);
  const [tage, setTage] = useState(90);
  const [form, setForm] = useState('bundle');
  const [busy, setBusy] = useState(false);
  const res = state.results;
  const vorhanden = res?.dates?.length || 0;
  const raus = async () => {
    setBusy(true);
    try {
      const { fhirBundle, fhirNdjson, validateBundle } = await import('../standards/fhir.js');
      const dates = tage === 0 ? res.dates : res.dates.slice(-tage);
      const days = dates.map((d) => res.days.get(d)).filter(Boolean);
      const quellen = [...new Set([...state.repo.buckets.values()].map((b) => b.src))];
      const bundle = fhirBundle({ settings: state.repo.settings, days, scores, quellen });
      const fehler = validateBundle(bundle);
      if (fehler.length) {
        toast(`Export abgebrochen: ${fehler[0]}`, 'error');
        return;
      }
      const ndjson = form === 'ndjson';
      const text = ndjson ? fhirNdjson(bundle) : JSON.stringify(bundle, null, 1);
      const name = `formkurve-fhir-${state.today}.${ndjson ? 'ndjson' : 'json'}`;
      const ok = await downloadFile(new File([text], name, { type: ndjson ? 'application/fhir+ndjson' : 'application/fhir+json' }));
      if (ok) toast(`${num(bundle.total)} Beobachtungen aus ${num(days.length)} Tagen`);
    } catch (e) {
      toast(e.message || 'Export hat nicht geklappt', 'error');
    } finally {
      setBusy(false);
    }
  };
  return html`<details class="disclose" id="fhir">
    <summary>Export für Arzt oder Forschung (FHIR R4) <${Icon} name="down" size=${18} /></summary>
    <p class="small muted" style="margin:8px 0">HL7 FHIR R4 ist das Format, in dem Praxen, Kliniken und Forschungsdatenbanken Messwerte austauschen; Einheiten nach UCUM, Codes nach LOINC. Herauskommt eine Datei, die ein beliebiger FHIR-Server einlesen kann – ohne dass jemand Formkurve kennen muss.</p>
    <div class="list">
      <div class="list-row"><span class="t">Zeitraum</span><span></span>
        <div style="grid-column:1 / -1"><${Segmented} label="Zeitraum" value=${String(tage)} onChange=${(v) => setTage(Number(v))}
          options=${[{ value: '30', label: '30 Tage' }, { value: '90', label: '90 Tage' }, { value: '365', label: '1 Jahr' }, { value: '0', label: 'alles' }]} /></div>
        <span class="d">Vorhanden sind ${num(vorhanden)} Tage.</span></div>
      <div class="list-row"><span class="t">Format</span><span></span>
        <div style="grid-column:1 / -1"><${Segmented} label="Format" value=${form} onChange=${setForm}
          options=${[{ value: 'bundle', label: 'Bundle (JSON)' }, { value: 'ndjson', label: 'NDJSON' }]} /></div>
        <span class="d">Bundle ist eine Datei zum Hochladen, NDJSON das Zeilenformat für FHIR Bulk Data.</span></div>
      <div class="list-row"><span class="t">Eigene Scores mitgeben</span>
        <${Switch} id="fhir-scores" label="Scores mitgeben" checked=${scores} onChange=${setScores} />
        <span class="d">Tagesform, Erholung, Schlafscore und Last sind Rechnungen dieser App, keine Messwerte. Sie bekommen deshalb eigene Codes und den Hinweis „berechnet“.</span></div>
    </div>
    <div class="row wrap" style="margin-top:10px">
      <button class="btn small" disabled=${busy || state.preview || !vorhanden} onClick=${raus}><${Icon} name="import" size=${16} />FHIR-Datei exportieren</button>
    </div>
    <p class="tiny muted" style="margin-top:8px">Enthalten sind Messwerte, Schlaf, Trainings und – wenn der Schalter an ist – die Scores. <b>Nicht</b> enthalten: Tagebuch, Notizen, Orte, Bilder und Check-in-Antworten. Formkurve ist kein Medizinprodukt; das steht auch in der Datei.</p>
    <hr class="divider" />
    <${LaborSenden} scores=${scores} tage=${tage} />
  </details>`;
}

/** Dieselben Daten direkt an das eigene Labor-Backend schicken. */
function LaborSenden({ scores, tage }) {
  const s = state.repo.settings;
  const [url, setUrl] = useState(s.labor?.url || '');
  const [token, setToken] = useState(s.labor?.token || '');
  const [busy, setBusy] = useState(false);
  const [stand, setStand] = useState(null);
  const speichern = async (patch) => {
    await saveSettings({ ...s, labor: { ...s.labor, ...patch } });
    update({ version: state.version + 1 });
  };
  const senden = async () => {
    const ziel = url.trim().replace(/\/$/, '');
    if (!ziel || !token.trim()) {
      toast('Adresse und Token fehlen', 'error');
      return;
    }
    setBusy(true);
    try {
      await speichern({ url: ziel, token: token.trim() });
      const { fhirBundle } = await import('../standards/fhir.js');
      const res = state.results;
      const dates = tage === 0 ? res.dates : res.dates.slice(-tage);
      const days = dates.map((d) => res.days.get(d)).filter(Boolean);
      const quellen = [...new Set([...state.repo.buckets.values()].map((b) => b.src))];
      const bundle = fhirBundle({ settings: s, days, scores, quellen });
      const antwort = await fetch(`${ziel}/fhir`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token.trim()}`, 'content-type': 'application/fhir+json' },
        body: JSON.stringify(bundle),
      });
      const body = await antwort.json().catch(() => null);
      if (!antwort.ok) throw new Error(body?.issue?.[0]?.diagnostics || `Der Server antwortet mit ${antwort.status}.`);
      const text = body?.entry?.[0]?.response?.outcome?.issue?.[0]?.diagnostics || `${body?.total ?? 0} übernommen`;
      setStand(text);
      toast(`Ans Labor geschickt: ${text}`);
    } catch (e) {
      const text = /Failed to fetch|NetworkError/i.test(e.message)
        ? 'Der Server war nicht erreichbar. Läuft er, und erlaubt er diese Adresse (CORS)?'
        : e.message;
      setStand(text);
      toast(text, 'error');
    } finally {
      setBusy(false);
    }
  };
  return html`<div class="stack-s">
    <span class="small"><b>An das eigene Labor-Backend schicken</b></span>
    <p class="small muted" style="margin:0">Wer den Server aus <code>labor/</code> betreibt, schickt dieselben Daten direkt dorthin – dann liegt am PC alles beisammen und lässt sich mit SQL, Python oder einem FHIR-Werkzeug auswerten.</p>
    <label class="field-label" for="lab-url">Adresse<input id="lab-url" class="field" type="url" inputmode="url" placeholder="http://localhost:8787" value=${url} onInput=${(e) => setUrl(e.currentTarget.value)} /></label>
    <label class="field-label" for="lab-token">Token<input id="lab-token" class="field" type="password" placeholder="vom Server beim Anlegen der Person" value=${token} onInput=${(e) => setToken(e.currentTarget.value)} /></label>
    <div class="row wrap">
      <button class="btn small" disabled=${busy || state.preview} onClick=${senden}><${Icon} name="cloud" size=${16} />Jetzt schicken</button>
      ${s.labor?.url ? html`<button class="btn small ghost" disabled=${busy} onClick=${() => { setUrl(''); setToken(''); speichern({ url: '', token: '' }); }}>Verbindung vergessen</button>` : null}
    </div>
    ${stand ? html`<p class="small ink2">${stand}</p>` : null}
    <p class="tiny muted">Das Token liegt in den Einstellungen und wird mit ihnen abgeglichen – es gehört also auf einen Server, den nur du erreichst.</p>
  </div>`;
}

/** Apple Health direkt (App) – im Browser nur ein Hinweis auf den Export. */
function HealthDirekt() {
  const p = platform();
  const z = healthZustand();
  const [busy, setBusy] = useState(false);
  const nativ = p.caps.health.weg === 'healthkit';
  const tu = (fn) => async () => {
    setBusy(true);
    try {
      const r = await fn();
      if (r) toast(`Apple Health: ${num(r.gelesen)} Werte gelesen, ${num(r.neu || 0)} neu${r.trainings ? `, ${num(r.trainings)} Trainings` : ''}`);
    } catch (e) {
      toast(e.message || 'Hat nicht geklappt', 'error');
    } finally {
      setBusy(false);
    }
  };
  const quellen = Object.entries(z.letzte?.quellen || {}).sort((a, b) => b[1] - a[1]);
  return html`<section class="card stack" aria-labelledby="hd-h">
    <div class="card-head" style="margin-bottom:0"><h2 id="hd-h" class="row" style="gap:6px"><${Icon} name="import" size=${20} />Apple Health direkt</h2>
      ${z.verbunden ? html`<span class="pill good">verbunden</span>` : null}</div>
    ${!nativ ? html`<p class="small ink2">Direkt aus Health lesen geht in der App fürs iPhone (und über Health Connect auf Android). Im Browser bleiben Export und Kurzbefehl unten.</p>` : z.verbunden ? html`
      <p class="small ink2">${z.zuletzt ? `Zuletzt abgeglichen ${ago(z.zuletzt)}.` : 'Noch nicht abgeglichen.'} Beim Öffnen der App holt Formkurve neue Werte von selbst${z.auto === false ? ' – das ist gerade aus' : ''}.</p>
      <div class="row wrap"><button class="btn small primary" disabled=${busy || state.healthBusy} onClick=${tu(() => syncHealth())}>Jetzt abgleichen</button></div>
      <div class="list"><div class="list-row"><span class="t">Beim Öffnen automatisch abgleichen</span>
        <${Switch} id="hd-auto" label="Automatisch abgleichen" checked=${z.auto !== false} onChange=${(v) => setHealth({ auto: v })} />
        <span class="d">Höchstens alle 15 Minuten, die letzten 36 Stunden noch einmal – Geräte liefern oft verspätet nach.</span></div></div>
      ${quellen.length ? html`<p class="tiny muted">Quellen beim letzten Abgleich: ${quellen.slice(0, 6).map(([q, n]) => `${q} (${num(n)})`).join(', ')}. Welche gewinnt, wenn zwei dasselbe messen, steht unten unter Quellen.</p>` : null}
      <p class="tiny muted">Freigaben ändern: iPhone-Einstellungen → Health → Datenzugriff → Formkurve.</p>`
    : html`
      <p class="small ink2">Liest Schlaf mit Phasen, HRV, Puls, Ruhepuls, Atmung, Sauerstoff, Schritte, Energie, Gewicht und Trainings direkt aus Health – von allen Geräten, die dorthin schreiben: Apple Watch, Garmin Connect, Zepp, Oura, Withings, Polar und mehr. Gelesen wird nur, geschrieben nichts.</p>
      <button class="btn small primary" style="justify-self:start" disabled=${busy} onClick=${tu(() => connectHealth())}>Mit Apple Health verbinden</button>
      <p class="tiny muted">Beim ersten Mal reicht der Abgleich 120 Tage zurück.</p>`}
  </section>`;
}

// ---------- Unterseiten ----------

export function AccountPage() {
  return html`
    <${SubTopbar} title="Konto" sub=${state.demo ? 'Beispieldaten' : state.account?.name} />
    <main class="view">
      <${DemoBanner} />
      <${Account} />
      <${Online} />
    </main>`;
}

export function DataPage() {
  const repo = state.repo;
  return html`
    <${SubTopbar} title="Daten importieren" sub=${repo.index.lastSample ? `Letzte Messung ${ago(repo.index.lastSample)}` : 'Noch keine Messwerte'} />
    <main class="view">
      <${DemoBanner} />
      ${state.preview || state.demo ? null : html`<${HealthDirekt} />`}
      <section class="card stack">
        ${state.preview ? html`<p class="small ink2">In dieser Vorschau laufen nur Beispieldaten. Deine echten Daten importierst du in der installierten App auf deinem iPhone; die Anleitung steht in der README.</p>` : html`
        <${PasteImport} />
        <hr class="divider" style="margin:4px 0" />
        <${ExportImport} />`}
        ${state.lastImport ? html`<hr class="divider" style="margin:4px 0" /><${ImportSummary} s=${state.lastImport} />` : null}
      </section>
      <${ShortcutGuide} />
      <${DataCheck} />
      <${NightCheck} />
      <${Sources} />
      <${ImportSettings} />
    </main>`;
}

export function BodyPage() {
  return html`
    <${SubTopbar} title="Körperdaten" sub="Alter, Geschlecht, Größe, Gewichtsverlauf" />
    <main class="view">
      <${DemoBanner} />
      <${BodyData} />
      <${WeightLog} />
    </main>`;
}

export function EnvironmentPage() {
  const place = state.repo.settings.context.place;
  return html`
    <${SubTopbar} title="Umwelt und Standort" sub=${place ? formatPlace(place) : 'Wetter, Feinstaub, Pollen'} />
    <main class="view">
      <${DemoBanner} />
      <${Environment} />
    </main>`;
}


/** Was die App gelernt hat – und ob daraus etwas anonym zurückfließen darf. */
function Learning() {
  const s = state.repo.settings;
  const [pool, setPool] = useState(poolModelNow());
  const [busy, setBusy] = useState(false);
  const [fragen, setFragen] = useState(false);
  useEffect(() => { loadPoolModel().then(setPool).catch(() => {}); }, []);
  const gelernt = s.learned?.sport || {};
  const arten = Object.entries(gelernt.byId || {}).filter(([, v]) => (v.n || 0) > 0);
  const neg = gelernt.nicht?.length || 0;
  const c = contribution(s.learned, { settings: s });
  const info = contributionSummary(c);
  const linked = Boolean(state.sync?.linked);

  const set = async (k, v) => {
    await saveSettings({ ...s, pool: { ...s.pool, [k]: v, asked: true } });
    update({ version: state.version + 1 });
  };
  const teilen = async () => {
    setFragen(false);
    await set('share', true);
    setBusy(true);
    try {
      const out = await sharePool({ force: true });
      toast(out?.geteilt ? 'Beitrag abgegeben. Danke.' : 'Gespeichert. Abgegeben wird beim nächsten Abgleich.');
      setPool(poolModelNow());
    } catch (e) {
      toast(e.message || 'Abgeben hat nicht geklappt', 'error');
    } finally {
      setBusy(false);
    }
  };
  const zurueckziehen = async () => {
    setBusy(true);
    try {
      const weg = await withdrawPool();
      await set('share', false);
      toast(weg ? 'Beitrag gelöscht' : 'Es war nichts abgegeben');
    } catch (e) {
      toast(e.message || 'Zurückziehen hat nicht geklappt', 'error');
    } finally {
      setBusy(false);
    }
  };
  const vergessen = async () => {
    await saveSettings({ ...s, learned: { ...s.learned, sport: forgetNegatives(gelernt), notSport: [] } });
    update({ version: state.version + 1 });
    toast('Abgelehnte Muster verworfen. Die App fragt wieder bei allem nach.');
  };

  return html`<section class="card stack" id="lernen">
    <div class="card-head" style="margin-bottom:0"><h2>Was die App gelernt hat</h2></div>
    <dl class="kv">
      <dt>Sportarten</dt><dd class="small">${arten.length ? arten.map(([id, v]) => `${sportLabel(id)} (${v.n})`).join(', ') : 'noch nichts'}</dd>
      <dt>Als „kein Sport“ abgelehnt</dt><dd class="small">${neg ? `${neg} ${neg === 1 ? 'Muster' : 'Muster'} aus ${num(gelernt.nNicht || neg)} Ablehnungen – ähnliche Abschnitte fragt die App nicht mehr` : 'noch nichts'}</dd>
      ${pool?.beitraege ? html`<dt>Durchschnittsmodell</dt><dd class="small">aus ${num(pool.beitraege)} anonymen Beiträgen, ${Object.keys(pool.byId || {}).length} Sportarten${pool.kalib ? `, Startwerte für Recovery, Strain und Schlaf aus ${num(pool.kalib.n)} Abgleichen` : ''}${pool.gebaut ? `, geholt ${ago(pool.gebaut)}` : ''}</dd>` : null}
    </dl>
    ${neg ? html`<button type="button" class="btn small ghost" style="justify-self:start" onClick=${vergessen}>Abgelehnte Muster verwerfen</button>` : null}

    <hr class="divider" />
    <h3 style="margin:0;font-size:15px">Gemeinsam besser erkennen</h3>
    <p class="small ink2">Die Erkennung startet mit Lehrbuchzahlen. Wer möchte, gibt eine <b>anonyme Zusammenfassung</b> seines Lernstands ab; daraus entsteht ein Durchschnittsmodell, das allen bessere Startwerte gibt. Eigene Einträge wiegen immer schwerer als der Durchschnitt.</p>
    <div class="list">
      <div class="list-row"><span class="t">Durchschnittsmodell nutzen</span>
        <${Switch} id="pool-use" label="Durchschnittsmodell nutzen" checked=${s.pool?.use !== false} onChange=${(v) => set('use', v)} />
        <span class="d">Verbessert nur die Startwerte. Kostet nichts und gibt nichts ab.</span></div>
      <div class="list-row"><span class="t">Eigenen Lernstand anonym abgeben</span>
        <${Switch} id="pool-share" label="Lernstand anonym abgeben" checked=${Boolean(s.pool?.share)} disabled=${!linked}
          onChange=${(v) => (v ? setFragen(true) : set('share', false))} />
        <span class="d">${linked ? 'Freiwillig, jederzeit widerrufbar.' : 'Dafür braucht es ein verbundenes Online-Konto – ohne Konto gibt es keinen Weg, auf dem etwas abgehen könnte.'}</span></div>
    </div>
    ${fragen ? html`<div class="confirm">
      <b>Das würde abgegeben</b>
      <p class="small ink2">${info.sports} ${info.sports === 1 ? 'Sportart' : 'Sportarten'} mit gerundeten Mittelwerten (Puls auf 5 bpm, Dauer auf 5 min, Tageszeit auf halbe Stunden), ${info.nicht} Alltagsmuster, zusammen ${info.zahlen} Zahlen, dazu der Monat „${info.monat || '–'}“.${c?.kalib ? ` Dazu der Abgleich mit deinem Gefühl, grob gerundet: ${Object.entries(c.kalib).map(([k, v]) => `${{ spread: 'Recovery-Steilheit', offset: 'Recovery-Lage', k: 'Strain-Sättigung', sleepBase: 'Schlafbedarf' }[k]} ${String(v).replace('.', ',')}`).join(', ')}.` : ''}</p>
      <p class="small ink2">Nicht dabei: Name, E-Mail, Gerät, einzelne Tage, Zeitstempel, Messwerte, Logbuch, Ort. Jede Abgabe bekommt eine neue Zufallsnummer, die vorherige wird gelöscht – zwei Abgaben lassen sich nicht derselben Person zuordnen. Eine Sportart fließt erst ins Durchschnittsmodell ein, wenn ${MIN_SOURCES} verschiedene Beiträge sie enthalten. Private Arten (etwa Intimität) bleiben immer hier.</p>
      ${c ? null : html`<p class="small ink2">Im Moment ist noch nichts abgabefähig: dafür braucht eine Sportart mindestens ${MIN_N} eigene Einträge oder der Abgleich mit deinem Gefühl genug Tage.</p>`}
      <div class="row"><button class="btn small primary" disabled=${busy || !c} onClick=${teilen}>Einverstanden, abgeben</button><button class="btn small ghost" onClick=${() => setFragen(false)}>Abbrechen</button></div>
    </div>` : null}
    ${s.pool?.share && linked ? html`<div class="row wrap">
      <button class="btn small" disabled=${busy} onClick=${() => sharePool({ force: true }).then(() => toast('Abgeglichen')).catch((e) => toast(e.message, 'error'))}>Jetzt abgeben und holen</button>
      <button class="btn small ghost" disabled=${busy} onClick=${zurueckziehen}>Beitrag zurückziehen</button>
    </div>` : null}
    <p class="tiny muted">Die Beiträge liegen in einer eigenen Sammlung deines Firebase-Projekts, getrennt von den verschlüsselten Nutzerdaten. Wer die Sammlung nicht will, lässt die vier Regelzeilen weg – die App läuft ohne sie.</p>
  </section>`;
}

export function SettingsPage() {
  return html`
    <${SubTopbar} title="Einstellungen" sub="Farben, Karten, Check-in, Logbuch, Modell" />
    <main class="view">
      <${DemoBanner} />
      <${Preferences} />
      <${HomeCards} />
      <${Learning} />
      <${JournalSettings} settings=${state.repo.settings} />
      <${ModelParams} />
    </main>`;
}

export function BackupPage() {
  const last = state.repo.meta.lastBackup;
  return html`
    <${SubTopbar} title="Backup und Löschen" sub=${last ? `Letztes Backup ${ago(last)}` : 'Noch kein Backup'} />
    <main class="view">
      <${DemoBanner} />
      <${Backup} />
      ${state.demo && !state.preview ? html`<section class="card stack">
        <div class="card-head" style="margin-bottom:0"><h2>Beispieldaten</h2></div>
        <p class="small muted">90 erfundene Tage mit eingebauten Effekten, getrennt von allen Konten gespeichert.</p>
        <button class="btn small ghost" onClick=${resetDemo}>Neu erzeugen</button>
      </section>` : null}
    </main>`;
}

export function AboutPage() {
  const repo = state.repo;
  return html`
    <${SubTopbar} title="Über Formkurve" sub=${`Version ${APP_VERSION}`} />
    <main class="view">
      <section class="card stack small ink2">
        <p>Eine private Web-App. Konten und Daten liegen verschlüsselt in diesem Browser auf deinem Gerät${repo.persistent ? '' : ' (hier nur im Arbeitsspeicher, nach dem Schließen weg)'}; mit Online-Konto zusätzlich Ende-zu-Ende verschlüsselt bei Firebase, damit mehrere Geräte denselben Stand haben. Freunde nutzen denselben Link und legen ein eigenes Konto an.</p>
        <p>Das Logbuch hält fest, was die Messung nicht sieht: Wasser, Koffein, Glück, Sport, Arbeitszeit und dein Tagebuch. Was dort steht, fragt der Abendcheck nicht noch einmal.</p>
        <p>Die Scores sind eine eigene Heuristik und keine medizinische Bewertung. Die Normalwerte hinter den (i)-Punkten stammen von offiziellen Stellen oder sind als Studie gekennzeichnet. Bei Beschwerden zählt ärztlicher Rat, nicht die App.</p>
        <p class="tiny muted">Enthält Preact und htm (MIT) sowie fflate (MIT). ${ATTRIBUTION}</p>
      </section>
      <section class="card stack" aria-label="Versionshistorie">
        <div class="card-head" style="margin-bottom:0"><h2>Versionshistorie</h2></div>
        ${CHANGELOG.map((e, i) => html`<details class="changelog" open=${i === 0} key=${e.v}>
          <summary><b>${e.v}</b>${i === 0 ? html` <span class="tiny muted">aktuell</span>` : null}</summary>
          <ul class="small ink2">${e.items.map((t) => html`<li>${t}</li>`)}</ul>
        </details>`)}
      </section>
    </main>`;
}
