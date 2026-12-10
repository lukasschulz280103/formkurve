// Karte „Passt die Rechnung zu dir?“: Abgleich von Recovery, Strain und Schlafbedarf mit
// dem Gefühl aus den Checks (model/kalibrierung.js), Schalter für die Automatik und
// Export der anonymen Testdaten.
import { html } from '../vendor/preact-htm.js';
import { state, saveSettings, toast } from './state.js';
import { Switch } from './components.js';
import { num } from './format.js';
import { isNum } from '../core/stats.js';
import { anonymeZeilen, urteil, mitKalibrierung, MIN, KALIB_VERSION } from '../model/kalibrierung.js';
import { downloadFile } from './dataView.js';

const zus = (rho) => (!isNum(rho) ? '–' : rho >= 0.5 ? 'gut' : rho >= 0.3 ? 'mäßig' : 'schwach');

function Zeile({ titel, wert, vorher, einheit = '', n, min, rho, u, text }) {
  const offen = !isNum(wert);
  return html`<div class="list-row">
    <span class="t">${titel}</span>
    <span class="num tnum">${offen ? `${n} von ${min} Tagen` : `${num(wert, einheit === 'h' ? 2 : wert % 1 ? 2 : 0)}${einheit ? ` ${einheit}` : ''}`}</span>
    <span class="d">${offen ? text : html`${u ? html`<b>${u === 'passt' ? 'passte schon' : `bisher ${u}`}</b> · ` : null}vorher ${num(vorher, einheit === 'h' ? 2 : vorher % 1 ? 2 : 0)}${einheit ? ` ${einheit}` : ''} · ${n} Tage${isNum(rho) ? ` · Zusammenhang ${zus(rho)} (ρ ${num(rho, 2)})` : ''}`}</span>
  </div>`;
}

export function KalibCard() {
  const s = state.repo.settings;
  const k = s.learned?.kalib;
  const auto = s.model.kalib?.auto !== false;
  const p = k?.prior;
  const exportieren = async () => {
    const rows = anonymeZeilen(state.results, mitKalibrierung(s));
    const daten = { format: 'formkurve-testdaten', v: KALIB_VERSION, tage: rows.length, zeilen: rows };
    const file = new File([JSON.stringify(daten)], `formkurve-testdaten-${rows.length}-tage.json`, { type: 'application/json' });
    if (await downloadFile(file)) toast('Anonyme Testdaten exportiert');
  };
  return html`<section class="card stack" aria-labelledby="kalib-h">
    <div class="card-head" style="margin-bottom:0"><h2 id="kalib-h">Passt die Rechnung zu dir?</h2></div>
    <p class="small ink2">Die App vergleicht laufend Recovery mit „Wie erholt fühlst du dich?“, Strain mit „Wie anstrengend war der Tag körperlich?“ (Abendcheck) und den Schlafbedarf mit Nächten, nach denen du zwei Tage in Folge ohne Wecker aufwachst. Daraus lernt sie, wie steil deine Recovery reagieren soll, ab wann ein Tag für dich hart ist und wie viel Schlaf du brauchst.</p>
    <div class="list">
      <${Zeile} titel="Recovery: Steilheit" wert=${k?.recovery?.genug ? k.recovery.spread : null} vorher=${p?.spread} n=${k?.recovery?.n ?? 0} min=${MIN.recovery} rho=${k?.recovery?.rho}
        u=${urteil(k?.recovery?.reaktion)} text="Morgenchecks mit „Wie erholt?“ nach eingelaufener Baseline" />
      <${Zeile} titel="Strain: harter Tag ab Last" wert=${k?.strain?.genug ? k.strain.k : null} vorher=${p?.k} n=${k?.strain?.n ?? 0} min=${MIN.strain} rho=${k?.strain?.rho}
        u=${urteil(k?.strain?.reaktion)} text="Abendchecks mit „Wie anstrengend war der Tag?“" />
      <${Zeile} titel="Schlafbedarf" einheit="h" wert=${k?.schlaf?.genug ? k.schlaf.sleepBase : null} vorher=${p?.sleepBase} n=${k?.schlaf?.nat?.n ?? 0} min=${MIN.schlafNat}
        text="zweite Nacht in Folge ohne Wecker (Morgencheck „Wie aufgewacht?“)" />
    </div>
    <div class="row between" style="gap:12px">
      <span class="small"><b>Automatisch anpassen</b><br /><span class="muted tiny">${auto ? 'Gelernte Werte gelten, deine Startwerte bleiben gespeichert.' : 'Aus: es gelten deine Startwerte.'}</span></span>
      <${Switch} id="kalib-auto" label="Automatisch anpassen" checked=${auto} onChange=${(v) => saveSettings({ ...s, model: { ...s.model, kalib: { ...s.model.kalib, auto: v } } })} />
    </div>
    <div class="row wrap" style="gap:8px">
      <button type="button" class="btn small" onClick=${exportieren}>Anonyme Testdaten exportieren</button>
      ${k ? html`<button type="button" class="btn small ghost" onClick=${() => saveSettings({ ...s, learned: { ...s.learned, kalib: null } })}>Neu lernen</button>` : null}
    </div>
    <p class="tiny muted">Der Export enthält je Tag nur gerundete Zahlen (Recovery, Last, Schlafdauer, deine 1–5-Antworten) – kein Datum, keine Uhrzeit, kein Name, kein Gerät. Damit lassen sich die Startwerte für alle prüfen und verbessern. Wer unter Konto „Lernstand anonym abgeben“ an hat, gibt nur die gelernten Werte grob gerundet ab; neue Nutzer starten dann mit dem Durchschnitt.</p>
  </section>`;
}
