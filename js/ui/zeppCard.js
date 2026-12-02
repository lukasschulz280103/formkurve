// Profil → Geräte → Amazfit Helio Strap direkt: Schlüssel eintragen, verbinden, Verlauf holen,
// Puls live. Der Schlüssel bleibt auf diesem Gerät (verschlüsselter Gerätespeicher, kein Abgleich).
import { html, useState, useRef, useEffect } from '../vendor/preact-htm.js';
import { state, update, toast, recompute } from './state.js';
import { Icon } from './icons.js';
import { Switch } from './components.js';
import { num } from './format.js';
import { capabilities, platform } from '../platform/index.js';
import { parseAuthKey, FETCH_LABEL } from '../devices/zepp/protocol.js';
import { syncHelio, SYNC_TYPEN } from '../devices/zepp/sync.js';

const KV = 'zepp-helio';
const SCHLUESSEL_HILFE = 'https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/';

export function ZeppCard() {
  const caps = capabilities();
  const [z, setZ] = useState(null); // gespeicherter Zustand: { key, deviceId, name, cursor, zuletzt, loeschen }
  const [eingabe, setEingabe] = useState('');
  const [verb, setVerb] = useState(null); // { name, akku }
  const [läuft, setLäuft] = useState(false);
  const [fort, setFort] = useState({});
  const [puls, setPuls] = useState(null);
  const [fehler, setFehler] = useState(null);
  const sess = useRef(null);

  useEffect(() => {
    state.repo.getKv(KV).then((v) => setZ(v || {})).catch(() => setZ({}));
    return () => sess.current?.trennen?.().catch(() => {});
  }, []);

  const speichernZ = async (neu) => {
    const n = { ...(z || {}), ...neu };
    setZ(n);
    await state.repo.putKv(KV, n);
    return n;
  };

  const schluesselSichern = async () => {
    const k = parseAuthKey(eingabe);
    if (!k) {
      toast('Der Schlüssel hat 32 Hex-Zeichen (0–9, a–f), optional mit 0x davor', 'error');
      return;
    }
    await speichernZ({ key: eingabe.trim().replace(/^0x/i, '').toLowerCase() });
    setEingabe('');
    toast('Schlüssel gespeichert');
  };

  const verbinden = async () => {
    setFehler(null);
    const key = parseAuthKey(z?.key);
    if (!key) return;
    update({ busy: 'Mit dem Band verbinden …' });
    try {
      const r = await platform().zepp.verbinden({
        authKey: key,
        deviceId: z?.deviceId || null,
        onDisconnect: () => {
          sess.current = null;
          setVerb(null);
          setPuls(null);
        },
      });
      sess.current = r.session;
      setVerb({ name: r.name, akku: r.akku });
      await speichernZ({ deviceId: r.deviceId || z?.deviceId || null, name: r.name });
      toast(`${r.name} verbunden${r.akku ? `, Akku ${r.akku.prozent} %` : ''}`);
    } catch (e) {
      if (e?.name === 'NotFoundError') return;
      setFehler(e.code === 'schluessel' ? e.message : `${e.message || 'Verbinden hat nicht geklappt'}. Läuft die Zepp-App noch? Sie hält das Band oft selbst verbunden.`);
    } finally {
      update({ busy: null });
    }
  };

  const holen = async () => {
    if (!sess.current) return;
    setLäuft(true);
    setFort({});
    let gesamt = 0;
    try {
      const { zustand, ergebnis } = await syncHelio(sess.current, {
        zustand: z || {},
        loeschen: Boolean(z?.loeschen),
        speichern: async (samples) => {
          gesamt += samples.length;
          await state.repo.addSamples(samples, []);
        },
        onFortschritt: (x) => setFort((f) => ({ ...f, [x.typ]: x })),
      });
      await speichernZ({ cursor: zustand.cursor, zuletzt: zustand.zuletzt });
      recompute();
      const fehl = ergebnis.filter((e) => !e.ok);
      toast(fehl.length ? `${num(gesamt)} Werte übernommen, ${fehl.length} Bereiche mit Fehler` : `${num(gesamt)} Werte vom Band übernommen`, fehl.length ? 'error' : undefined);
    } catch (e) {
      setFehler(e.message);
    } finally {
      setLäuft(false);
    }
  };

  const pulsUmschalten = async () => {
    if (!sess.current) return;
    if (puls !== null) {
      await sess.current.pulsStopp();
      setPuls(null);
      return;
    }
    setPuls(0);
    await sess.current.pulsStart((m) => setPuls(m.bpm)).catch((e) => {
      setPuls(null);
      toast(e.message, 'error');
    });
  };

  const trennen = async () => {
    await sess.current?.trennen?.().catch(() => {});
    sess.current = null;
    setVerb(null);
    setPuls(null);
  };

  const vergessen = async () => {
    await trennen();
    await state.repo.delKv(KV);
    setZ({});
    toast('Schlüssel und Band vergessen');
  };

  if (!z) return null;
  const hatKey = Boolean(parseAuthKey(z.key));
  return html`<section class="card stack" aria-labelledby="zepp-h">
    <div class="card-head" style="margin-bottom:0"><h2 id="zepp-h" class="row" style="gap:6px"><${Icon} name="pulse" size=${20} />Amazfit Helio Strap direkt</h2></div>
    <p class="small ink2">Holt Schlaf mit Phasen, HRV, Puls und Schritte je Minute, Ruhepuls, Atemfrequenz, Sauerstoff und Hauttemperatur direkt vom Band – ohne Zepp und Apple Health.</p>
    ${!caps.zepp.verfügbar ? html`<p class="small muted">Geht in der App fürs iPhone und Android sowie in Chrome am Rechner. Safari auf dem iPhone kann kein Bluetooth.</p>` : null}

    ${!hatKey ? html`
      <div class="stack-s">
        <label class="field-label" for="zepp-key">Schlüssel des Bandes (32 Zeichen)</label>
        <input id="zepp-key" class="field" type="password" autocomplete="off" spellcheck="false" placeholder="z. B. 0x1a2b…" value=${eingabe} onInput=${(e) => setEingabe(e.currentTarget.value)} />
        <button class="btn small primary" style="justify-self:start" onClick=${schluesselSichern}>Schlüssel speichern</button>
        <p class="tiny muted">Das Band nimmt nur Verbindungen an, die seinen Schlüssel kennen. Zepp vergibt ihn beim Koppeln; auslesen lässt er sich mit dem Zepp-Konto, siehe <a href=${SCHLUESSEL_HILFE} target="_blank" rel="noopener">Anleitung bei Gadgetbridge</a>. Er bleibt nur auf diesem Gerät.</p>
      </div>` : html`
      <div class="row wrap">
        ${verb
          ? html`<button class="btn small primary" disabled=${läuft} onClick=${holen}>${läuft ? 'Holt Verlauf …' : 'Verlauf holen'}</button>
              <button class="btn small ghost" disabled=${läuft} onClick=${pulsUmschalten}>${puls !== null ? 'Puls live aus' : 'Puls live'}</button>
              <button class="btn small ghost" disabled=${läuft} onClick=${trennen}>Trennen</button>`
          : html`<button class="btn small primary" disabled=${!caps.zepp.verfügbar} onClick=${verbinden}>${z.deviceId ? `Mit ${z.name || 'dem Band'} verbinden` : 'Band suchen und verbinden'}</button>`}
      </div>
      ${verb ? html`<p class="small ink2 tnum">${verb.name} verbunden${verb.akku ? ` · Akku ${verb.akku.prozent} %${verb.akku.laedt ? ', lädt' : ''}` : ''}${puls ? ` · Puls ${puls} bpm` : puls === 0 ? ' · Puls startet …' : ''}</p>` : null}
      ${fehler ? html`<p class="small" style="color:var(--crit)">${fehler}</p>` : null}
      ${Object.keys(fort).length ? html`<div class="list">${SYNC_TYPEN.filter((t) => fort[t]).map((t) => html`<div class="list-row" key=${t}>
        <span class="t">${FETCH_LABEL[t]}</span>
        <span class="num tnum">${fort[t].phase === 'fehler' ? '⚠︎' : fort[t].phase === 'fertig' ? `${num(fort[t].werte || 0)}` : '…'}</span>
        ${fort[t].fehler ? html`<span class="d">${fort[t].fehler}</span>` : null}
      </div>`)}</div>` : null}
      ${z.zuletzt ? html`<p class="tiny muted">Zuletzt geholt: ${new Date(z.zuletzt).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}. Beim nächsten Mal geht es dort weiter.</p>` : null}
      <div class="list">
        <div class="list-row"><span class="t">Daten nach dem Speichern vom Band löschen</span>
          <${Switch} id="zepp-loeschen" label="Daten nach dem Speichern vom Band löschen" checked=${Boolean(z.loeschen)} onChange=${(v) => speichernZ({ loeschen: v })} />
          <span class="d">Aus: Das Band behält alles, auch Zepp bekommt es noch. An: nur nach geprüfter Prüfsumme und erst, wenn Formkurve gespeichert hat.</span></div>
      </div>
      <button class="btn small ghost" style="justify-self:start" onClick=${vergessen}>Schlüssel und Band vergessen</button>`}

    <details class="tiny muted">
      <summary>Wichtig zu wissen</summary>
      <ul style="padding-left:1.2em;display:grid;gap:4px;margin:6px 0">
        <li>Das Band nicht in der Zepp-App entkoppeln oder zurücksetzen – dann ist der Schlüssel ungültig.</li>
        <li>Immer nur ein Telefon gleichzeitig: Läuft Zepp, schließen oder dort Bluetooth aus, sonst verbindet sich Zepp zuerst.</li>
        <li>Nach jedem Verbinden stellt Formkurve die Uhr des Bandes – ohne Zepp macht das sonst niemand.</li>
        <li>Das Protokoll ist nicht offiziell. Es ist offen beschrieben (OpenCircuit, Gadgetbridge) und am Helio Strap erprobt, kann sich aber mit einer neuen Firmware ändern.</li>
      </ul>
    </details>
  </section>`;
}
