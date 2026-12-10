// Training aufnehmen: Startblatt, Vollbild während der Aufnahme, kleine Leiste, wenn man
// währenddessen durch die App geht, und das Speichern-Blatt danach. Ablauf wie bei
// Strava, Aussehen wie Apple Health/Fitness: große runde Ziffern, runde Knöpfe.
import { html, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { state, update, toast, recompute, navigate } from './state.js';
import { Icon } from './icons.js';
import { Switch } from './components.js';
import { num } from './format.js';
import { SportPicker, zuletztSportarten } from './workouts.js';
import { sportLabel, SPORT } from '../model/sports.js';
import * as A from '../workout/aufnahme.js';
import { livePuls, pulsFuerAufnahme, verbundeneLiveGeraete } from './devicesView.js';
import { Karte, karteAn } from './karte.js';
import { patchSettings } from './state.js';

// ---------------------------------------------------------------------------
// Steuerung: hält die Aufnahme, GPS, Puls und die Bildschirmsperre

let aufnahme = null;
let gpsWatch = null;
let pulsTimer = null;
let wakeLock = null;
let letztesSpeichern = 0;

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Kurzfassung für Oberfläche und Reiter-Animation. */
function melden() {
  update({ aufnahme: aufnahme ? { status: aufnahme.status, sport: aufnahme.sport, id: aufnahme.id } : null });
}

function sichern(sofort = false) {
  const jetzt = Date.now();
  if (!sofort && jetzt - letztesSpeichern < 4000) return;
  letztesSpeichern = jetzt;
  A.speichern(aufnahme);
}

function setze(neu, sofort = false) {
  const statusAnders = neu?.status !== aufnahme?.status;
  aufnahme = neu;
  sichern(sofort || statusAnders);
  if (statusAnders) melden();
}

async function wachHalten(an) {
  try {
    if (an && !wakeLock && navigator.wakeLock && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener?.('release', () => { wakeLock = null; });
    } else if (!an && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}

function sensorenAn() {
  if (!aufnahme) return;
  if (aufnahme.gps && gpsWatch === null && navigator.geolocation) {
    gpsWatch = navigator.geolocation.watchPosition(
      (pos) => {
        if (!aufnahme) return;
        const c = pos.coords;
        setze(A.punktDazu(aufnahme, { t: pos.timestamp || Date.now(), lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, speed: c.speed }));
        gpsZustand = c.accuracy <= A.MAX_GENAUIGKEIT ? 'gut' : 'schwach';
      },
      (e) => { gpsZustand = e.code === 1 ? 'verweigert' : 'suche'; },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
    );
  }
  if (!pulsTimer) {
    pulsTimer = setInterval(() => {
      const p = livePuls();
      if (p && aufnahme) setze(A.pulsDazu(aufnahme, Date.now(), p.bpm, p.name));
    }, 1000);
  }
  wachHalten(true);
}

function sensorenAus() {
  if (gpsWatch !== null) navigator.geolocation?.clearWatch(gpsWatch);
  gpsWatch = null;
  clearInterval(pulsTimer);
  pulsTimer = null;
  wachHalten(false);
}

export let gpsZustand = 'suche';

/** Beim Start der App: eine laufende Aufnahme wieder aufnehmen. */
export function aufnahmeWiederherstellen() {
  const a = A.laden();
  if (!a) return;
  aufnahme = a;
  melden();
  if (a.status === 'fertig') update({ aufnahmeBlatt: 'speichern' });
  else {
    sensorenAn();
    update({ aufnahmeBlatt: 'voll' });
  }
}

safe(() => document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && aufnahme && aufnahme.status !== 'fertig') wachHalten(true);
}));
function safe(fn) {
  try {
    fn();
  } catch {
    // ohne Dokument (Tests)
  }
}

export const aufnahmeJetzt = () => aufnahme;

export async function starten(sport, gps) {
  aufnahme = A.neueAufnahme({ sport, gps });
  gpsZustand = gps ? 'suche' : 'aus';
  sichern(true);
  melden();
  update({ aufnahmeBlatt: 'voll' });
  sensorenAn();
  pulsFuerAufnahme().catch(() => {});
}
export const pause = () => { setze(A.pausieren(aufnahme), true); wachHalten(false); };
export const weiter = () => { setze(A.fortsetzen(aufnahme), true); wachHalten(true); };
export const neueRunde = () => {
  setze(A.runde(aufnahme), true);
  navigator.vibrate?.(30);
};
export function beenden() {
  setze(A.beenden(aufnahme), true);
  sensorenAus();
  update({ aufnahmeBlatt: 'speichern' });
}
/** Aus dem Speichern-Blatt zurück: die Pause vor dem Beenden gilt weiter. */
export function zurueck() {
  const a = { ...aufnahme, status: 'pause', ende: undefined, pausen: aufnahme.pausen.map((p, i) => (i === aufnahme.pausen.length - 1 && p.bis === aufnahme.ende ? { ...p, bis: null } : p)) };
  if (!a.pausen.length || isNum(a.pausen[a.pausen.length - 1].bis)) a.pausen = [...a.pausen, { von: aufnahme.ende, bis: null }];
  aufnahme = a;
  sichern(true);
  melden();
  sensorenAn();
  update({ aufnahmeBlatt: 'voll' });
}
export function verwerfen() {
  sensorenAus();
  aufnahme = null;
  A.speichern(null);
  update({ aufnahme: null, aufnahmeBlatt: null });
}
export async function sichernAlsTraining(daten) {
  const { workout, samples } = A.alsTraining(aufnahme, { ...daten, profil: state.repo.settings.profile });
  await state.repo.addSamples(samples, [workout]);
  await state.repo.finishImport({ kind: 'aufnahme', parsed: samples.length, added: samples.length, at: Date.now(), workouts: 1 });
  recompute();
  verwerfen();
  toast(`„${workout.titel}“ gespeichert`);
  navigate('training');
}

// ---------------------------------------------------------------------------
// Bausteine

/** Strecke als Linie – ohne Kartenkacheln, damit nichts an fremde Server geht. */
export function StreckeBild({ punkte, hoehe = 160, live = false }) {
  if (!punkte || punkte.length < 2) return null;
  const lat = punkte.map((p) => p.lat);
  const lon = punkte.map((p) => p.lon);
  const k = Math.cos(((Math.min(...lat) + Math.max(...lat)) / 2) * (Math.PI / 180));
  const x0 = Math.min(...lon) * k;
  const x1 = Math.max(...lon) * k;
  const y0 = Math.min(...lat);
  const y1 = Math.max(...lat);
  const W = 300;
  const H = hoehe;
  const rand = 14;
  const s = Math.min((W - 2 * rand) / Math.max(1e-9, x1 - x0), (H - 2 * rand) / Math.max(1e-9, y1 - y0));
  const ox = (W - (x1 - x0) * s) / 2;
  const oy = (H - (y1 - y0) * s) / 2;
  const P = (p) => [ox + (p.lon * k - x0) * s, H - (oy + (p.lat - y0) * s)];
  const d = punkte.map((p, i) => `${i ? 'L' : 'M'}${P(p).map((v) => v.toFixed(1)).join(' ')}`).join('');
  const [ax, ay] = P(punkte[0]);
  const [ex, ey] = P(punkte[punkte.length - 1]);
  return html`<svg class="strecke" viewBox=${`0 0 ${W} ${H}`} role="img" aria-label="Strecke">
    <path d=${d} fill="none" stroke="var(--accent)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" />
    <circle cx=${ax} cy=${ay} r="5" fill="var(--good)" stroke="var(--surface)" stroke-width="2" />
    <circle cx=${ex} cy=${ey} r=${live ? 7 : 5} fill=${live ? 'var(--accent)' : 'var(--ink)'} stroke="var(--surface)" stroke-width="2" class=${live ? 'strecke-jetzt' : ''} />
  </svg>`;
}

function Wert({ label, wert, einheit, klein = false, puls = false }) {
  return html`<div class=${`aw${klein ? ' klein' : ''}`}>
    <span class="aw-label">${puls ? html`<i class="aw-herz" aria-hidden="true">♥</i>` : null}${label}</span>
    <span class="aw-wert tnum">${wert}<small>${einheit}</small></span>
  </div>`;
}

function useTakt(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, []);
}

const RPE = ['', 'Sehr leicht', 'Leicht', 'Leicht', 'Moderat', 'Moderat', 'Anstrengend', 'Anstrengend', 'Schwer', 'Sehr schwer', 'Maximal'];

// ---------------------------------------------------------------------------
// Startblatt

export function AufnahmeStart({ onClose }) {
  const zuletzt = zuletztSportarten(6);
  const erste = zuletzt.find((x) => SPORT[x]) || 'laufen';
  const [sport, setSport] = useState(erste);
  const [gps, setGps] = useState(A.mitStrecke(erste));
  const [zaehlt, setZaehlt] = useState(null);
  const geraete = verbundeneLiveGeraete();
  useEffect(() => {
    if (zaehlt === null) return undefined;
    if (zaehlt === 0) {
      starten(sport, gps);
      onClose();
      return undefined;
    }
    const t = setTimeout(() => setZaehlt(zaehlt - 1), 800);
    return () => clearTimeout(t);
  }, [zaehlt]);
  const waehle = (s) => {
    setSport(s);
    setGps(A.mitStrecke(s));
  };
  if (zaehlt !== null) {
    return html`<div class="aufnahme-voll countdown" role="status" aria-live="assertive">
      <div class="cd-ring"><span class="tnum" key=${zaehlt}>${zaehlt || 'Los'}</span></div>
      <button type="button" class="btn ghost" onClick=${() => setZaehlt(null)}>Abbrechen</button>
    </div>`;
  }
  return html`<div class="sheet-backdrop" onClick=${onClose}>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="as-h" onClick=${(e) => e.stopPropagation()}>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="row between"><h2 id="as-h">Training aufnehmen</h2>
        <button class="iconbtn" aria-label="Schließen" onClick=${onClose}><${Icon} name="close" /></button></div>
      <${SportPicker} id="as-sport" value=${sport} onChange=${waehle} top=${['laufen', 'radfahren', 'gehen']} />
      <div class="list">
        <div class="list-row"><span class="t">Strecke mit GPS</span>
          <${Switch} id="as-gps" checked=${gps} onChange=${setGps} label="Strecke mit GPS aufzeichnen" />
          <span class="d">${gps ? 'Distanz, Tempo, Kilometer-Abschnitte und Strecke.' : 'Ohne Strecke, etwa im Studio.'}</span></div>
        ${gps ? html`<div class="list-row"><span class="t">Karte anzeigen</span>
          <${Switch} id="as-karte" checked=${karteAn()} onChange=${(v) => patchSettings('display.karte', v)} label="Karte anzeigen" />
          <span class="d">Kartenbilder von OpenFreeMap (frei, ohne Konto und Cookies). Der Server sieht dabei, welchen Kartenausschnitt du lädst. Aus: nur die Linie.</span></div>` : null}
        <div class="list-row"><span class="t">Puls</span>
          <span class="num tnum">${geraete.length ? `${geraete[0].bpm || '–'} bpm` : ''}</span>
          <span class="d">${geraete.length ? `Live von ${geraete.map((g) => g.name).join(', ')}` : html`Kein Pulsgerät verbunden. <button type="button" class="linkbtn" onClick=${() => { onClose(); navigate('profil', 'geraete'); }}>Gerät verbinden</button> – sonst rechnet die App mit den Daten aus Apple Health oder vom Band, sobald sie da sind.`}</span></div>
      </div>
      <button type="button" class="startknopf" onClick=${() => setZaehlt(3)} aria-label=${`${sportLabel(sport)} starten`}>
        <span>Start</span></button>
    </section>
  </div>`;
}

// ---------------------------------------------------------------------------
// Vollbild während der Aufnahme

export function AufnahmeVoll() {
  useTakt(1000);
  const a = aufnahme;
  if (!a) return null;
  const st = A.stand(a, { profil: state.repo.settings.profile });
  const pausiert = a.status === 'pause';
  const runden = A.rundenListe(a);
  const schliessen = () => update({ aufnahmeBlatt: null });
  return html`<div class=${`aufnahme-voll${pausiert ? ' pausiert' : ''}`} role="dialog" aria-modal="true" aria-label=${`${sportLabel(a.sport)} wird aufgenommen`}>
    <header class="av-kopf">
      <button type="button" class="round" onClick=${schliessen} aria-label="Verkleinern"><${Icon} name="down" size=${20} /></button>
      <div class="av-titel"><b>${sportLabel(a.sport)}</b>
        <span class="tiny muted">${pausiert ? 'Pausiert' : a.gps ? { gut: 'GPS gut', schwach: 'GPS schwach', suche: 'GPS wird gesucht …', verweigert: 'GPS nicht erlaubt', aus: '' }[gpsZustand] : 'Ohne GPS'}</span></div>
      <span class="av-punkt" aria-hidden="true"></span>
    </header>
    <div class="av-zeit tnum" aria-live="off">${A.uhr(st.ms)}</div>
    <div class="av-werte">
      ${a.gps ? html`<${Wert} label="Distanz" wert=${num(st.km, 2)} einheit=" km" />
        <${Wert} label=${A.alsKmh(a.sport) ? 'Tempo' : 'Pace'} wert=${A.tempoText(st.tempo, a.sport)} einheit=${` ${A.tempoEinheit(a.sport)}`} />` : null}
      <${Wert} label="Puls" puls wert=${st.puls ?? '–'} einheit=" bpm" />
      ${a.gps ? html`<${Wert} label=${A.alsKmh(a.sport) ? 'Ø Tempo' : 'Ø Pace'} klein wert=${A.tempoText(st.tempoSchnitt, a.sport)} einheit=${` ${A.tempoEinheit(a.sport)}`} />` : null}
      <${Wert} label="Ø Puls" klein wert=${st.avgHr ?? '–'} einheit=" bpm" />
      <${Wert} label="Aktive kcal" klein wert=${num(st.kcal)} einheit="" />
    </div>
    ${a.gps && a.punkte.length ? html`<div class="av-karte"><${Karte} punkte=${a.punkte} hoehe=${200} live ersatz=${html`<${StreckeBild} punkte=${a.punkte} hoehe=${150} live />`} /></div>` : null}
    ${runden.length > 1 ? html`<ol class="av-runden">${runden.slice(-4).reverse().map((r) => html`<li key=${r.nr}><span>Runde ${r.nr}</span><b class="tnum">${A.uhr(r.ms)}</b>
      ${a.gps ? html`<span class="tnum">${num(r.m / 1000, 2)} km</span>` : null}${r.avgHr ? html`<span class="tnum">${r.avgHr} bpm</span>` : null}</li>`)}</ol>` : null}
    <div class="av-knoepfe">
      ${pausiert
        ? html`<button type="button" class="rk rot" onClick=${beenden}><span><${Icon} name="close" size=${30} /></span>Beenden</button>
          <button type="button" class="rk gruen gross" onClick=${weiter}><span><svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span>Weiter</button>`
        : html`<button type="button" class="rk grau" onClick=${neueRunde}><span><svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" /></svg></span>Runde</button>
          <button type="button" class="rk gelb gross" onClick=${pause}><span><svg viewBox="0 0 24 24" width="38" height="38" aria-hidden="true"><path d="M8 5h3v14H8zM13 5h3v14h-3z" fill="currentColor" /></svg></span>Pause</button>`}
    </div>
  </div>`;
}

/** Kleine Leiste über den Reitern, solange man während der Aufnahme durch die App geht. */
export function AufnahmeLeiste() {
  useTakt(1000);
  const a = aufnahme;
  if (!a || a.status === 'fertig') return null;
  const st = A.stand(a, { profil: state.repo.settings.profile });
  return html`<button type="button" class=${`aufnahme-leiste${a.status === 'pause' ? ' pausiert' : ''}`} onClick=${() => update({ aufnahmeBlatt: 'voll' })}
    aria-label=${`${sportLabel(a.sport)} ${a.status === 'pause' ? 'pausiert' : 'läuft'}, ${A.uhr(st.ms)} – öffnen`}>
    <span class="av-punkt" aria-hidden="true"></span>
    <b>${sportLabel(a.sport)}</b>
    <span class="tnum">${A.uhr(st.ms)}</span>
    ${a.gps ? html`<span class="tnum muted">${num(st.km, 2)} km</span>` : null}
    ${st.puls ? html`<span class="tnum muted">♥ ${st.puls}</span>` : null}
    <${Icon} name="up" size=${16} />
  </button>`;
}

// ---------------------------------------------------------------------------
// Speichern wie bei Strava: Titel, Beschreibung, Sportart, Anstrengung

export function AufnahmeSpeichern() {
  const a = aufnahme;
  const [titel, setTitel] = useState(() => (a ? A.titelVorschlag(a.sport, a.start) : ''));
  const [beschreibung, setBeschreibung] = useState('');
  const [sport, setSport] = useState(a?.sport || 'andere');
  const [rpe, setRpe] = useState(null);
  const [frage, setFrage] = useState(false);
  const [busy, setBusy] = useState(false);
  const titelGeaendert = useRef(false);
  if (!a) return null;
  const st = A.stand(a, { jetzt: a.ende, profil: state.repo.settings.profile });
  const sp = a.gps ? A.splits(a) : [];
  const schnellster = sp.length ? Math.min(...sp.map((x) => x.sek)) : null;
  const wechsel = (s) => {
    setSport(s);
    if (!titelGeaendert.current) setTitel(A.titelVorschlag(s, a.start));
  };
  const speichern = async () => {
    setBusy(true);
    try {
      await sichernAlsTraining({ titel: titel.trim() || A.titelVorschlag(sport, a.start), beschreibung, rpe, sport });
    } catch (e) {
      toast(`Speichern fehlgeschlagen: ${e.message}`, 'error');
      setBusy(false);
    }
  };
  return html`<div class="sheet-backdrop">
    <section class="sheet aufnahme-sp" role="dialog" aria-modal="true" aria-labelledby="sp-h">
      <div class="row between" style="align-items:center">
        <button type="button" class="linkbtn" onClick=${zurueck}>Fortsetzen</button>
        <h2 id="sp-h" style="font-size:17px">Training speichern</h2>
        <button type="button" class="linkbtn fett" disabled=${busy} onClick=${speichern}>Speichern</button>
      </div>
      <div class="sp-kopf">
        <div><span class="tiny muted">Zeit</span><b class="tnum">${A.uhr(st.ms)}</b></div>
        ${a.gps ? html`<div><span class="tiny muted">Distanz</span><b class="tnum">${num(st.km, 2)} km</b></div>` : null}
        ${st.avgHr ? html`<div><span class="tiny muted">Ø Puls</span><b class="tnum">${st.avgHr}</b></div>` : null}
        <div><span class="tiny muted">kcal</span><b class="tnum">${num(st.kcal)}</b></div>
      </div>
      ${a.punkte.length >= 2 ? html`<div class="av-karte"><${Karte} punkte=${a.punkte} hoehe=${190} ersatz=${html`<${StreckeBild} punkte=${a.punkte} hoehe=${140} />`} /></div>` : null}
      <label class="field-label">Titel <input class="field" type="text" value=${titel} onInput=${(e) => { titelGeaendert.current = true; setTitel(e.currentTarget.value); }} /></label>
      <label class="field-label">Beschreibung <textarea class="field" rows="3" placeholder="Wie lief es? Mit wem, wo, was war besonders?" value=${beschreibung} onInput=${(e) => setBeschreibung(e.currentTarget.value)}></textarea></label>
      <${SportPicker} id="sp-sport" value=${sport} onChange=${wechsel} top=${[a.sport]} />
      <div class="stack-s">
        <div class="row between"><b class="small">Wie anstrengend war es?</b><span class="small muted">${rpe ? `${rpe} · ${RPE[rpe]}` : 'nicht angegeben'}</span></div>
        <input type="range" class="rpe" min="1" max="10" step="1" value=${rpe || 5} aria-label="Anstrengung von 1 bis 10"
          onInput=${(e) => setRpe(Number(e.currentTarget.value))} style=${`--p:${((rpe || 5) - 1) / 9}`} />
        <div class="row between tiny muted"><span>Leicht</span><span>Moderat</span><span>Schwer</span><span>Maximal</span></div>
      </div>
      ${sp.length ? html`<details class="more"><summary class="small">Kilometer-Abschnitte (${sp.length}) <${Icon} name="down" size=${16} /></summary>
        <div class="splits">${sp.map((x) => html`<div key=${x.km}><span class="tnum">${x.km}</span><i style=${`width:${Math.round((schnellster / x.sek) * 100)}%`}></i><b class="tnum">${Math.floor(x.sek / 60)}:${String(x.sek % 60).padStart(2, '0')}</b></div>`)}</div>
      </details>` : null}
      <button type="button" class="btn primary" disabled=${busy} onClick=${speichern}>Speichern</button>
      ${frage ? html`<div class="confirm"><b>Training verwerfen?</b><p class="small ink2">Die Aufnahme wird gelöscht und lässt sich nicht zurückholen.</p>
        <div class="row"><button class="btn small danger" onClick=${verwerfen}>Verwerfen</button><button class="btn small ghost" onClick=${() => setFrage(false)}>Behalten</button></div></div>`
        : html`<button type="button" class="btn ghost danger-text" onClick=${() => setFrage(true)}>Training verwerfen</button>`}
    </section>
  </div>`;
}

/** Alles zusammen, eingehängt in app.js. */
export function AufnahmeRahmen() {
  const blatt = state.aufnahmeBlatt;
  return html`
    ${blatt === 'start' ? html`<${AufnahmeStart} onClose=${() => update({ aufnahmeBlatt: aufnahme ? 'voll' : null })} />` : null}
    ${blatt === 'voll' && aufnahme ? html`<${AufnahmeVoll} />` : null}
    ${blatt === 'speichern' && aufnahme ? html`<${AufnahmeSpeichern} />` : null}
    ${!blatt && aufnahme ? html`<${AufnahmeLeiste} />` : null}`;
}

export const aufnahmeOeffnen = () => update({ aufnahmeBlatt: aufnahme ? (aufnahme.status === 'fertig' ? 'speichern' : 'voll') : 'start' });
