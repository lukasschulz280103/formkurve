// Profil → Geräte: mehrere Geräte koppeln und gleichzeitig verbunden halten.
// Die Verbindungen leben in einer Geräteverwaltung auf Modulebene – sie bleiben bestehen,
// wenn man die Seite verlässt, und jedes Gerät schreibt unter seinem eigenen Namen.
import { html, useState, useRef, useEffect } from '../vendor/preact-htm.js';
import { state, update, toast, recompute, navigate, importFitFiles } from './state.js';
import { SubTopbar, DemoBanner } from './today.js';
import { Icon } from './icons.js';
import { Switch, Segmented } from './components.js';
import { num, hours } from './format.js';
import { SPORTS } from '../model/sports.js';
import { BLE_GRUND } from '../devices/ble.js';
import { capabilities, platform } from '../platform/index.js';
import { GeraeteManager, ARTEN } from '../devices/manager.js';
import { FETCH_LABEL } from '../devices/zepp/protocol.js';
import { SYNC_TYPEN } from '../devices/zepp/sync.js';

const SCHLUESSEL_HILFE = 'https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/';

// Eine Verwaltung für die ganze App; die Seite meldet sich nur an und ab
let mgr = null;
const hoerer = new Set();
function verwaltung() {
  if (!mgr || mgr.repo !== state.repo) {
    mgr?.alleTrennen?.().catch(() => {});
    mgr = new GeraeteManager({
      repo: state.repo,
      plattform: platform(),
      onChange: (z) => hoerer.forEach((f) => f(z)),
      onDaten: () => recompute(),
    });
    mgr.laden().catch(() => {});
  }
  return mgr;
}

/**
 * Live-Puls für die Trainingsaufnahme: der frischeste Wert eines verbundenen Geräts.
 * Liefert { bpm, name } oder null. Beim Helio wird „Puls live“ bei Bedarf eingeschaltet.
 */
export function livePuls() {
  if (!mgr || mgr.repo !== state.repo) return null;
  const z = mgr.zustand().filter((g) => g.status === 'verbunden' && g.bpm);
  return z.length ? { bpm: z[0].bpm, name: z[0].name || 'Bluetooth' } : null;
}

/** Verbundene Geräte mit Puls live – Helio bekommt „Puls live“ eingeschaltet. */
export async function pulsFuerAufnahme() {
  const m = verwaltung();
  const verbunden = m.zustand().filter((g) => g.status === 'verbunden' && ARTEN[g.art]?.live);
  for (const g of verbunden) if (g.art === 'helio' && !g.liveAn) await m.liveUmschalten(g.id).catch(() => {});
  return verbunden.map((g) => g.name || ARTEN[g.art].label);
}

export function verbundeneLiveGeraete() {
  if (!mgr || mgr.repo !== state.repo) return [];
  return mgr.zustand().filter((g) => g.status === 'verbunden' && ARTEN[g.art]?.live).map((g) => ({ name: g.name || ARTEN[g.art].label, bpm: g.bpm || null }));
}

/** Ein Wert groß, mit Einheit darunter. */
function Live({ label, wert, einheit, hinweis = null }) {
  return html`<div class="live">
    <span class="live-num tnum">${wert == null ? '–' : wert}</span>
    <span class="live-unit">${einheit}</span>
    <span class="live-label">${label}</span>
    ${hinweis ? html`<span class="tiny muted">${hinweis}</span>` : null}
  </div>`;
}

const STATUS = { verbunden: ['verbunden', 'good'], verbinde: ['verbindet …', 'warn'], getrennt: ['getrennt', 'muted'] };

function GeraetZeile({ g, m, aufnahmeOpt }) {
  const art = ARTEN[g.art];
  const [st, ton] = art.verbindung ? (STATUS[g.status] || STATUS.getrennt) : ['bereit', 'muted'];
  const verbunden = g.status === 'verbunden';
  const tu = (fn, ok = null) => async () => {
    try {
      const r = await fn();
      if (ok) toast(typeof ok === 'function' ? ok(r) : ok);
    } catch (e) {
      if (e?.name !== 'NotFoundError') toast(e.message || 'Hat nicht geklappt', 'error');
    }
  };
  const holen = tu(() => m.holen(g.id), (r) => (r ? `${num(r.werte || 0)} Werte${r.trainings ? `, ${num(r.trainings)} Trainings` : ''} übernommen${r.fehler ? `, ${r.fehler} Bereiche mit Fehler` : ''}` : 'Fertig'));
  const stopp = tu(() => m.aufnahmeStopp(g.id, aufnahmeOpt), (s) => (s ? `${num(s.n)} Pulswerte über ${hours(s.dauerMin)} gespeichert${s.sdnn ? `, HRV ${num(s.sdnn)} ms` : ''}` : 'Nichts aufgenommen'));
  const a = g.aufnahme;
  return html`<div class="geraet" aria-label=${g.name}>
    <div class="row between" style="align-items:flex-start;gap:8px">
      <div class="grow">
        <b>${g.name}</b>
        <div class="tiny muted">${art.label}${g.quelle ? ` · Quelle „${g.quelle}“` : ''}${g.zuletzt ? ` · zuletzt geholt ${new Date(g.zuletzt).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' })}` : ''}</div>
      </div>
      <span class=${`pill ${ton}`}>${st}</span>
    </div>
    ${verbunden && art.live ? html`<div class="livegrid">
      <${Live} label="Puls" wert=${g.bpm || null} einheit="bpm" hinweis=${g.kontakt === false ? 'kein Hautkontakt' : g.art === 'helio' && !g.liveAn ? '„Puls live“ antippen' : null} />
      ${g.hrv ? html`<${Live} label="HRV (SDNN)" wert=${g.hrv} einheit="ms" />` : null}
      ${g.akku != null ? html`<${Live} label="Akku" wert=${g.akku} einheit="%" />` : null}
    </div>` : null}
    ${a ? html`<p class="small ink2 tnum">Aufnahme: ${hours(a.dauerMin || 0)} · ${num(a.n || 0)} Werte${a.avgHr ? ` · Ø ${num(a.avgHr)} bpm` : ''}${a.sdnn ? ` · HRV ${num(a.sdnn)} ms` : ''}</p>` : null}
    <div class="row wrap">
      ${art.verbindung ? (verbunden
        ? html`<button class="btn small ghost" onClick=${tu(() => m.trennen(g.id))}>Trennen</button>`
        : html`<button class="btn small primary" disabled=${g.status === 'verbinde'} onClick=${tu(() => m.verbinden(g.id), `${g.name} verbunden`)}>Verbinden</button>`) : null}
      ${art.verlauf && (verbunden || !art.verbindung) ? html`<button class="btn small" disabled=${g.holt} onClick=${holen}>${g.holt ? 'Holt …' : 'Verlauf holen'}</button>` : null}
      ${verbunden && g.art === 'helio' ? html`<button class="btn small ghost" onClick=${tu(() => m.liveUmschalten(g.id))}>${g.liveAn ? 'Puls live aus' : 'Puls live'}</button>` : null}
      ${verbunden && art.live ? (a
        ? html`<button class="btn small danger" onClick=${stopp}>Aufnahme speichern</button>`
        : html`<button class="btn small ghost" onClick=${() => m.aufnahmeStart(g.id)}>Aufnahme</button>`) : null}
    </div>
    ${g.fehler ? html`<p class="small" style="color:var(--crit)">${g.fehler}</p>` : null}
    ${g.fort && Object.keys(g.fort).length ? html`<div class="list">${SYNC_TYPEN.filter((t) => g.fort[t]).map((t) => html`<div class="list-row" key=${t}>
      <span class="t">${FETCH_LABEL[t]}</span>
      <span class="num tnum">${g.fort[t].phase === 'fehler' ? '⚠︎' : g.fort[t].phase === 'fertig' ? num(g.fort[t].werte || 0) : '…'}</span>
      ${g.fort[t].fehler ? html`<span class="d">${g.fort[t].fehler}</span>` : null}
    </div>`)}</div>` : null}
    <details class="tiny">
      <summary class="muted">Einstellungen</summary>
      <div class="stack-s" style="margin-top:6px">
        ${g.art === 'helio' ? html`<div class="list"><div class="list-row"><span class="t">Daten nach dem Speichern vom Band löschen</span>
          <${Switch} id=${`del-${g.id}`} label="Daten vom Band löschen" checked=${Boolean(g.loeschen)} onChange=${(v) => m.aendern(g.id, { loeschen: v })} />
          <span class="d">Aus: Das Band behält alles, auch Zepp bekommt es noch. An: nur nach geprüfter Prüfsumme und erst nach dem Speichern.</span></div></div>` : null}
        ${g.art === 'health' ? html`<label class="field-label">Nur diese Quelle (Teil des Namens, leer = alle)
          <input class="field" value=${g.quelle || ''} onChange=${(e) => m.aendern(g.id, { quelle: e.currentTarget.value.trim() || null })} /></label>` : null}
        <button class="btn small ghost" style="justify-self:start" onClick=${tu(() => m.entfernen(g.id), `${g.name} entfernt`)}>Gerät entfernen</button>
      </div>
    </details>
  </div>`;
}

function Hinzufuegen({ m, caps }) {
  const [offen, setOffen] = useState(null);
  const [key, setKey] = useState('');
  const fitRef = useRef(null);
  const neu = async (art, daten) => {
    try {
      const id = await m.hinzufuegen(art, daten);
      if (id) toast(`${m.geraet(id)?.name || 'Gerät'} hinzugefügt`);
      setOffen(null);
      setKey('');
    } catch (e) {
      if (e?.name !== 'NotFoundError') toast(e.message || 'Hat nicht geklappt', 'error');
    }
  };
  const fit = async (e) => {
    const files = [...(e.currentTarget.files || [])];
    e.currentTarget.value = '';
    if (!files.length) return;
    try {
      const s = await importFitFiles(files);
      toast(`${num(s.files)} FIT-Dateien: ${num(s.added)} neue Werte${s.workouts ? `, ${num(s.workouts)} Trainings` : ''}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  const bt = caps.bluetooth.verfügbar;
  const opt = (id, titel, text, inhalt) => html`<div class="add-opt">
    <button type="button" class="add-head" aria-expanded=${offen === id ? 'true' : 'false'} onClick=${() => setOffen(offen === id ? null : id)}>
      <span class="add-txt"><b>${titel}</b><span class="tiny muted">${text}</span></span>
    </button>
    ${offen === id ? html`<div class="stack-s add-body">${inhalt}</div>` : null}
  </div>`;
  return html`<section class="card stack" aria-labelledby="add-h">
    <div class="card-head" style="margin-bottom:0"><h2 id="add-h">Gerät hinzufügen</h2></div>
    ${opt('helio', 'Amazfit Helio Strap oder Ring', 'Alles direkt: Schlaf, HRV, Puls, Schritte, Sauerstoff', html`
      <label class="field-label" for="add-key">Schlüssel des Bandes (32 Zeichen)</label>
      <input id="add-key" class="field" type="password" autocomplete="off" spellcheck="false" placeholder="z. B. 0x1a2b…" value=${key} onInput=${(e) => setKey(e.currentTarget.value)} />
      <button class="btn small primary" style="justify-self:start" disabled=${!bt} onClick=${() => neu('helio', { key })}>Hinzufügen und verbinden</button>
      <p class="tiny muted">Zepp vergibt den Schlüssel beim Koppeln; auslesen lässt er sich mit dem Zepp-Konto (<a href=${SCHLUESSEL_HILFE} target="_blank" rel="noopener">Anleitung</a>). Das Band nicht in Zepp entkoppeln und beim Verbinden die Zepp-App schließen.</p>`)}
    ${opt('puls', 'Pulsgurt oder Uhr mit Pulsübertragung', 'Garmin, Apple Watch, Polar, Wahoo, Coros, Whoop: Puls live', html`
      <ul class="tiny ink2" style="padding-left:1.2em;margin:0;display:grid;gap:4px">
        <li><b>Garmin:</b> auf der Uhr „Herzfrequenz übertragen“ (Pulsmenü oder Einstellungen → Sensoren) einschalten.</li>
        <li><b>Apple Watch:</b> sendet von sich aus nicht. Eine Übertragungs-App auf der Uhr starten (z. B. HeartCast, HR Broadcast).</li>
        <li><b>Polar, Wahoo, Coros, Whoop, Pulsgurte:</b> Pulsübertragung bzw. „Broadcast“ einschalten oder den Gurt einfach anlegen.</li>
      </ul>
      <button class="btn small primary" style="justify-self:start" disabled=${!bt} onClick=${() => neu('puls', {})}>Suchen und verbinden</button>`)}
    ${opt('health', 'Apple Watch oder Garmin über Apple Health', 'Schlaf, HRV, Puls und Trainings aus Health – nur in der App', html`
      ${caps.health.weg === 'healthkit' ? html`
        <div class="row wrap">
          <button class="btn small primary" onClick=${() => neu('health', { name: 'Apple Watch', quelle: 'Watch' })}>Apple Watch</button>
          <button class="btn small" onClick=${() => neu('health', { name: 'Garmin (Health)', quelle: 'Connect' })}>Garmin Connect</button>
          <button class="btn small ghost" onClick=${() => neu('health', { name: 'Apple Health', quelle: null })}>Alle Quellen</button>
        </div>
        <p class="tiny muted">Liest direkt aus Health, gefiltert nach der Quelle. Beim ersten Mal fragt iOS nach der Freigabe.</p>`
      : html`<p class="tiny ink2">Im Browser geht Health nur über den Export: Profil → <a href="#" onClick=${(e) => { e.preventDefault(); navigate('profil', 'daten'); }}>Daten importieren</a>. Die Apple Watch und Garmin Connect schreiben dorthin, die Werte kommen also mit.</p>`}`)}
    ${opt('fit', 'Garmin, Coros, Wahoo, Suunto: FIT-Dateien', 'Puls, Schritte, Schlafphasen, HRV, Atmung, Trainings', html`
      <p class="tiny ink2">Garmin per Kabel: Ordner <code>GARMIN/Activity</code>, <code>Monitor</code> und <code>Sleep</code>. Oder aus Garmin Connect „Original exportieren“. Mehrere Dateien oder ein ZIP gehen auf einmal.</p>
      <button class="btn small primary" style="justify-self:start" onClick=${() => fitRef.current?.click()}><${Icon} name="file" size=${16} />FIT-Dateien wählen</button>
      <input ref=${fitRef} type="file" multiple accept=".fit,.FIT,.zip,application/zip,application/octet-stream" hidden onChange=${fit} />`)}
    ${!bt ? html`<p class="tiny muted">${BLE_GRUND[caps.bluetooth.grund] || 'Bluetooth ist hier nicht verfügbar.'} Direkt verbinden geht in der App fürs iPhone und Android sowie in Chrome am Rechner.</p>` : null}
  </section>`;
}

export function DevicesPage() {
  const caps = capabilities();
  const m = verwaltung();
  const [liste, setListe] = useState(() => m.zustand());
  const [alsTraining, setAlsTraining] = useState(true);
  const [sport, setSport] = useState('laufen');
  useEffect(() => {
    hoerer.add(setListe);
    setListe(m.zustand());
    return () => hoerer.delete(setListe);
  }, [m]);
  const verbunden = liste.filter((g) => g.status === 'verbunden');
  const nimmtAuf = liste.some((g) => g.aufnahme);
  const alle = async () => {
    update({ busy: 'Verbinde Geräte …' });
    try {
      for (const g of liste) if (ARTEN[g.art].verbindung && g.status !== 'verbunden') await m.verbinden(g.id).catch(() => {});
    } finally {
      update({ busy: null });
    }
  };
  const allesHolen = async () => {
    const r = await m.alleHolen();
    const werte = r.reduce((s, x) => s + (x.werte || 0), 0);
    toast(`${num(werte)} Werte von ${r.length} ${r.length === 1 ? 'Gerät' : 'Geräten'} übernommen`);
  };
  return html`
    <${SubTopbar} title="Geräte" sub=${verbunden.length ? `${verbunden.length} verbunden` : liste.length ? `${liste.length} gekoppelt` : 'Noch keine Geräte'} />
    <main class="view">
      <${DemoBanner} />

      <section class="card stack" aria-labelledby="geraete-h">
        <div class="card-head" style="margin-bottom:0"><h2 id="geraete-h" class="row" style="gap:6px"><${Icon} name="pulse" size=${20} />Meine Geräte</h2></div>
        ${liste.length ? liste.map((g) => html`<${GeraetZeile} key=${g.id} g=${g} m=${m} aufnahmeOpt=${{ alsTraining, sport }} />`)
          : html`<p class="small muted">Noch nichts gekoppelt. Unten ein Gerät hinzufügen – auch mehrere: Band, Uhr und Pulsgurt können gleichzeitig verbunden sein.</p>`}
        ${liste.length > 1 ? html`<div class="row wrap">
          <button class="btn small" onClick=${alle}>Alle verbinden</button>
          <button class="btn small" onClick=${allesHolen}>Alle Verläufe holen</button>
        </div>` : null}
        ${nimmtAuf || verbunden.some((g) => ARTEN[g.art].live) ? html`<div class="list">
          <div class="list-row"><span class="t">Aufnahmen als Training eintragen</span>
            <${Switch} id="ble-training" label="Als Training eintragen" checked=${alsTraining} onChange=${setAlsTraining} />
            <span class="d">Sonst landen die Werte nur als Messwerte im Tag.</span></div>
          ${alsTraining ? html`<div class="list-row"><span class="t">Sportart</span><span></span>
            <div style="grid-column:1 / -1"><${Segmented} label="Sportart" value=${sport} onChange=${setSport}
              options=${['laufen', 'radfahren', 'kraft', 'andere'].map((id) => ({ value: id, label: SPORTS.find((x) => x.id === id)?.label || id }))} /></div></div>` : null}
        </div>` : null}
        ${liste.length > 1 ? html`<p class="tiny muted">Jedes Gerät schreibt unter seinem eigenen Namen. Messen zwei dasselbe, entscheidet die Reihenfolge unter Profil → <a href="#" onClick=${(e) => { e.preventDefault(); navigate('profil', 'daten'); }}>Daten importieren</a> → Quellen.</p>` : null}
      </section>

      <${Hinzufuegen} m=${m} caps=${caps} />

      <section class="card stack">
        <div class="card-head" style="margin-bottom:0"><h2>Was mit welchem Gerät geht</h2></div>
        <dl class="textlist">
          <div><dt>Amazfit Helio Strap und Ring</dt><dd>Direkt mit Schlüssel: Schlaf mit Phasen, HRV, Puls und Schritte je Minute, Ruhepuls, Atmung, Sauerstoff, Hauttemperatur, Puls live.</dd></div>
          <div><dt>Garmin</dt><dd>Live: Puls über „Herzfrequenz übertragen“. Verlauf: FIT-Dateien (Puls, Schritte, Schlafphasen, HRV, Atmung, Sauerstoff, Trainings) oder über Apple Health. Garmins eigenes Bluetooth-Protokoll braucht eine Kopplung mit Garmin Connect und ist nicht offen beschrieben – deshalb hier nicht.</dd></div>
          <div><dt>Apple Watch</dt><dd>Verlauf über Apple Health (in der App direkt, im Browser per Export). Live nur über eine Übertragungs-App auf der Uhr – Apple gibt den Puls sonst nicht per Bluetooth heraus.</dd></div>
          <div><dt>Polar, Wahoo, Coros, Whoop, Pulsgurte</dt><dd>Puls live mit RR-Abständen, daraus HRV. Coros und Wahoo zusätzlich per FIT-Datei.</dd></div>
          <div><dt>Oura, Fitbit, Samsung</dt><dd>Kein offenes Bluetooth – über Apple Health.</dd></div>
        </dl>
        <p class="tiny muted">Verbunden wird nur nach deinem Klick, nie im Hintergrund. Schlüssel und Geräteliste bleiben auf diesem Gerät.</p>
      </section>
    </main>`;
}
