// Fragen auf „Heute“, die nur einmal (oder nur bei Anlass) kommen:
// Reise erkannt, Apple Health verbinden, Standort für Wetter erlauben.
import { html, useState } from '../vendor/preact-htm.js';
import { state, update, toast, answerTravel, connectHealth, healthZustand, setHealth, useCurrentLocation } from './state.js';
import { Icon } from './icons.js';
import { num } from './format.js';
import { platform } from '../platform/index.js';
import { zonenName, jetlagTage } from '../context/travel.js';

const neuZeichnen = () => update({ version: state.version + 1 });

export function ReiseKarte() {
  const r = state.repo?.meta?.reise;
  const [schritt, setSchritt] = useState('reise');
  if (!r || state.demo) return null;
  const h = (r.diffMin || 0) / 60;
  const richtung = h > 0 ? 'vor' : 'zurück';
  const titel = r.grund === 'ort'
    ? `Neuer Ort, ${num(r.km)} km entfernt`
    : `Neue Zeitzone: ${zonenName(r.von)} → ${zonenName(r.nach)}`;
  const fertig = async (reise, jetlag = null) => {
    await answerTravel(reise, jetlag);
    toast(reise ? 'Als Reisetag vermerkt – er zählt nicht zu deinen Normalwerten' : 'Alles klar');
  };
  const tage = jetlagTage(r.diffMin);
  return html`<section class="card stack" aria-labelledby="reise-h">
    <div class="row between" style="align-items:flex-start"><h3 id="reise-h">${titel}</h3><${Icon} name="location" size=${18} /></div>
    ${schritt === 'reise' ? html`
      <p class="small ink2">${r.grund === 'ort' ? 'Dein Standort hat sich stark verändert.' : `Die Uhr geht hier ${num(Math.abs(h), Math.abs(h) % 1 ? 1 : 0)} h ${richtung}.`} Bist du gereist? Dann zählt der Tag nicht zu deinen Normalwerten, und auffällige Nachtwerte bekommen eine Erklärung.</p>
      <div class="row wrap">
        <button class="btn small primary" onClick=${() => (Math.abs(h) >= 2 ? setSchritt('jetlag') : fertig(true))}>Ja, Reise</button>
        <button class="btn small ghost" onClick=${() => fertig(false)}>Nein</button>
      </div>` : html`
      <p class="small ink2">Spürst du den Jetlag?${tage ? ` Bei ${num(Math.abs(h))} h ${h > 0 ? 'nach Osten' : 'nach Westen'} braucht der Körper meist rund ${num(tage)} Tage.` : ''}</p>
      <div class="row wrap">
        <button class="btn small" onClick=${() => fertig(true, 0)}>Kaum</button>
        <button class="btn small" onClick=${() => fertig(true, 1)}>Etwas</button>
        <button class="btn small" onClick=${() => fertig(true, 2)}>Stark</button>
      </div>`}
  </section>`;
}

export function HealthFrage() {
  const [busy, setBusy] = useState(false);
  if (state.demo || state.preview) return null;
  const p = platform();
  const z = healthZustand();
  if (p.caps.health.weg !== 'healthkit' || z.verbunden || z.gefragt) return null;
  const verbinden = async () => {
    setBusy(true);
    try {
      const r = await connectHealth();
      toast(`Apple Health verbunden: ${num(r?.neu || 0)} neue Werte`);
    } catch (e) {
      toast(e.message || 'Verbinden hat nicht geklappt', 'error');
    } finally {
      setBusy(false);
    }
  };
  return html`<section class="card stack" aria-labelledby="hf-h">
    <div class="row between" style="align-items:flex-start"><h3 id="hf-h">Mit Apple Health verbinden?</h3><${Icon} name="import" size=${18} /></div>
    <p class="small ink2">Dann liest Formkurve Schlaf, HRV, Puls, Schritte und Trainings direkt aus Health – auch von Geräten ohne offene Verbindung wie Apple Watch, Garmin, Oura oder Zepp. Kein Export, kein Kurzbefehl mehr. Gelesen wird nur, geschrieben nichts.</p>
    <div class="row wrap">
      <button class="btn small primary" disabled=${busy} onClick=${verbinden}>Verbinden</button>
      <button class="btn small ghost" onClick=${async () => { await setHealth({ gefragt: true }); }}>Später</button>
    </div>
  </section>`;
}

export function StandortFrage() {
  const [busy, setBusy] = useState(false);
  const repo = state.repo;
  if (!repo || state.demo || state.preview) return null;
  if (repo.settings.context?.enabled || repo.meta.standortGefragt) return null;
  const erlauben = async () => {
    setBusy(true);
    try {
      await useCurrentLocation({ prompt: true });
      await repo.patchMeta({ standortGefragt: true });
      toast('Standort erlaubt – Wetter, Luft und Pollen werden geladen');
    } catch (e) {
      toast(e.message || 'Standort nicht verfügbar', 'error');
    } finally {
      setBusy(false);
      neuZeichnen();
    }
  };
  return html`<section class="card stack" aria-labelledby="sf-h">
    <div class="row between" style="align-items:flex-start"><h3 id="sf-h">Standort für Wetter erlauben?</h3><${Icon} name="location" size=${18} /></div>
    <p class="small ink2">Mit deinem ungefähren Ort (auf etwa 1 km gerundet) holt Formkurve Temperatur, Luftfeuchte, Feinstaub und Pollen – und merkt, wenn du verreist bist, um nach dem Jetlag zu fragen. Der Ort bleibt auf dem Gerät; nur die gerundete Koordinate geht an den Wetterdienst.</p>
    <div class="row wrap">
      <button class="btn small primary" disabled=${busy} onClick=${erlauben}>Erlauben</button>
      <button class="btn small ghost" onClick=${async () => { await repo.patchMeta({ standortGefragt: true }); neuZeichnen(); }}>Nein danke</button>
    </div>
  </section>`;
}
