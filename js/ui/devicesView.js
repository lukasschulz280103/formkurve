// Profil → Geräte: ein Bluetooth-Gerät direkt verbinden und live messen.
import { html, useState, useRef, useEffect } from '../vendor/preact-htm.js';
import { state, update, toast, recompute } from './state.js';
import { SubTopbar, DemoBanner } from './today.js';
import { Icon } from './icons.js';
import { Switch, Segmented } from './components.js';
import { num, hours } from './format.js';
import { SPORTS } from '../model/sports.js';
import { bleStatus, BLE_GRUND, Recording, sdnn } from '../devices/ble.js';
import { capabilities, platform } from '../platform/index.js';
import { ZeppCard } from './zeppCard.js';

/** Ein Wert groß, mit Einheit darunter. */
function Live({ label, wert, einheit, hinweis = null }) {
  return html`<div class="live">
    <span class="live-num tnum">${wert == null ? '–' : wert}</span>
    <span class="live-unit">${einheit}</span>
    <span class="live-label">${label}</span>
    ${hinweis ? html`<span class="tiny muted">${hinweis}</span>` : null}
  </div>`;
}

export function DevicesPage() {
  // In der nativen App geht Bluetooth über CoreBluetooth, auch wenn der eingebettete Browser keins hat
  const caps = capabilities();
  const st = caps.bluetooth.verfügbar ? { ok: true } : bleStatus();
  const [verbunden, setVerbunden] = useState(null);
  const [bpm, setBpm] = useState(null);
  const [akku, setAkku] = useState(null);
  const [kontakt, setKontakt] = useState(null);
  const [spo2, setSpo2] = useState(null);
  const [hrv, setHrv] = useState(null);
  const [läuft, setLäuft] = useState(false);
  const [stand, setStand] = useState(null);
  const [alsTraining, setAlsTraining] = useState(true);
  const [sport, setSport] = useState('laufen');
  const rec = useRef(null);
  const verb = useRef(null);

  useEffect(() => () => verb.current?.trennen?.(), []);

  const verbinden = async () => {
    try {
      const c = await platform().bluetooth.connect({
        onHeartRate: (m) => {
          setBpm(m.bpm);
          if (m.kontakt !== null) setKontakt(m.kontakt);
          if (rec.current) {
            rec.current.addHeartRate(m);
            const s = rec.current.summary();
            setStand(s);
            if (s.sdnn) setHrv(s.sdnn);
          } else if (m.rr?.length) {
            const v = sdnn(m.rr);
            if (v.sdnn) setHrv(v.sdnn);
          }
        },
        onPulseOx: (m) => {
          if (m.spo2) setSpo2(m.spo2);
          if (rec.current) rec.current.addPulseOx(m);
        },
        onBattery: setAkku,
        onDisconnect: () => {
          setVerbunden(null);
          verb.current = null;
          if (läuft) toast('Verbindung verloren. Die Aufnahme bleibt bis hier gespeichert.', 'error');
        },
      });
      verb.current = c;
      setVerbunden({ name: c.name });
      toast(`${c.name} verbunden`);
    } catch (e) {
      if (e?.name === 'NotFoundError') return; // Dialog abgebrochen
      toast(e.message || 'Verbinden hat nicht geklappt', 'error');
    }
  };

  const trennen = async () => {
    await verb.current?.trennen?.();
    verb.current = null;
    setVerbunden(null);
    setLäuft(false);
    rec.current = null;
  };

  const startAufnahme = () => {
    rec.current = new Recording({ quelle: verbunden?.name || 'Bluetooth' });
    setStand(null);
    setLäuft(true);
  };

  const stoppAufnahme = async () => {
    const r = rec.current;
    rec.current = null;
    setLäuft(false);
    if (!r) return;
    const { samples, workouts, summary } = r.toSamples({ alsTraining, sport });
    if (!samples.length) {
      toast('Nichts aufgenommen', 'error');
      return;
    }
    update({ busy: 'Messung speichern …' });
    try {
      const res = await state.repo.addSamples(samples, workouts);
      recompute();
      toast(`${num(summary.n)} Pulswerte über ${hours(summary.dauerMin)} gespeichert${summary.sdnn ? `, HRV ${num(summary.sdnn)} ms` : ''}`);
      void res;
    } catch (e) {
      toast(e.message || 'Speichern hat nicht geklappt', 'error');
    } finally {
      update({ busy: null });
    }
  };

  const s = stand;
  return html`
    <${SubTopbar} title="Geräte" sub=${verbunden ? verbunden.name : st.ok ? 'Bluetooth bereit' : 'Bluetooth hier nicht verfügbar'} />
    <main class="view">
      <${DemoBanner} />

      <section class="card stack">
        <div class="card-head" style="margin-bottom:0"><h2 class="row" style="gap:6px"><${Icon} name="pulse" size=${20} />Direkt über Bluetooth</h2></div>
        ${!st.ok ? html`<p class="small ink2">${BLE_GRUND[st.grund]}</p>` : html`
          <p class="small ink2">Formkurve liest die <b>Standardprofile</b> der Bluetooth SIG: Puls samt RR-Intervallen, Batterie, Pulsoxymetrie, Temperatur, Gewicht. Alles, was ein Pulsgurt oder ein Sportgerät sprechen kann, geht damit – ohne Umweg über Apple Health.</p>
          ${verbunden ? html`<div class="row wrap">
            <button class="btn small ghost" onClick=${trennen}>Trennen</button>
            ${läuft
              ? html`<button class="btn small danger" onClick=${stoppAufnahme}>Aufnahme beenden und speichern</button>`
              : html`<button class="btn small primary" onClick=${startAufnahme}>Aufnahme starten</button>`}
          </div>` : html`<button class="btn small primary" style="justify-self:start" onClick=${verbinden}><${Icon} name="pulse" size=${16} />Gerät verbinden</button>`}
        `}
        ${verbunden ? html`<div class="livegrid">
          <${Live} label="Puls" wert=${bpm} einheit="bpm" hinweis=${kontakt === false ? 'kein Hautkontakt' : null} />
          <${Live} label="HRV (SDNN)" wert=${hrv} einheit="ms" hinweis=${hrv ? null : 'braucht RR-Intervalle'} />
          ${spo2 ? html`<${Live} label="Sauerstoff" wert=${spo2} einheit="%" />` : null}
          ${akku != null ? html`<${Live} label="Batterie" wert=${akku} einheit="%" />` : null}
        </div>` : null}
        ${läuft && s ? html`<p class="small ink2 tnum">Aufnahme: ${hours(s.dauerMin)} · ${num(s.n)} Werte · Ø ${num(s.avgHr)} bpm · max ${num(s.maxHr)}${s.sdnn ? ` · HRV ${num(s.sdnn)} ms aus ${num(s.rrN)} Intervallen` : ''}${s.kontaktLuecken ? ` · ${num(s.kontaktLuecken)}× ohne Hautkontakt` : ''}</p>` : null}
        ${verbunden && !läuft ? html`<div class="list">
          <div class="list-row"><span class="t">Als Training eintragen</span>
            <${Switch} id="ble-training" label="Als Training eintragen" checked=${alsTraining} onChange=${setAlsTraining} />
            <span class="d">Sonst landen die Werte nur als Messwerte im Tag.</span></div>
          ${alsTraining ? html`<div class="list-row"><span class="t">Sportart</span><span></span>
            <div style="grid-column:1 / -1"><${Segmented} label="Sportart" value=${sport} onChange=${setSport}
              options=${['laufen', 'radfahren', 'kraft', 'andere'].map((id) => ({ value: id, label: SPORTS.find((x) => x.id === id)?.label || id }))} /></div></div>` : null}
        </div>` : null}
      </section>

      <${ZeppCard} />

      <section class="card stack">
        <div class="card-head" style="margin-bottom:0"><h2>Was damit geht – und was nicht</h2></div>
        <dl class="textlist">
          <div><dt>Pulsgurte und Sportgeräte</dt><dd>Polar, Garmin, Wahoo, Coospo u. a.: Puls und RR-Intervalle live, daraus die HRV.</dd></div>
          <div><dt>Amazfit Helio Strap</dt><dd>Direkt mit Schlüssel (Karte oben): Schlaf, HRV, Puls, Schritte und mehr ohne Umweg. Ohne Schlüssel: in Zepp die <b>Pulsübertragung</b> einschalten, dann geht nur der Puls live.</dd></div>
          <div><dt>Pulsoxymeter, Waagen, Thermometer</dt><dd>Mit Standardprofil lesbar.</dd></div>
          <div><dt>iPhone</dt><dd>Safari kann kein Bluetooth. Direkt geht es erst in der App (Ordner <code>native/</code>); bis dahin über Apple Health.</dd></div>
        </dl>
        <p class="tiny muted">Verbunden wird nur nach deinem Klick, nie im Hintergrund.</p>
      </section>
    </main>`;
}
