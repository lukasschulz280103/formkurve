// Karte „Passt die Rechnung zu dir?“: Abgleich von Recovery, Strain und Schlafbedarf mit
// dem Gefühl aus den Checks (model/kalibrierung.js), Schalter für die Automatik und
// Export der anonymen Testdaten.
import { html } from '../vendor/preact-htm.js';
import { state, saveSettings, testdatenZustimmen } from './state.js';
import { Switch } from './components.js';
import { num } from './format.js';
import { isNum } from '../core/stats.js';
import { urteil, MIN, demografie } from '../model/kalibrierung.js';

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
  const linked = Boolean(state.sync?.linked);
  const td = s.pool?.testdaten === true;
  const demo = demografie(s, { quelle: state.repo.index.sourceOrder('hr')[0] || null });
  const demoText = [demo.geschlecht && { m: 'männlich', w: 'weiblich', d: 'divers' }[demo.geschlecht], demo.alter != null && `${demo.alter}–${demo.alter + 4} Jahre`,
    demo.groesse && `≈ ${demo.groesse} cm`, demo.gewicht && `≈ ${demo.gewicht} kg`, demo.bmi && `BMI ≈ ${demo.bmi}`, demo.geraet].filter(Boolean).join(', ');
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
    <div class="row between" style="gap:12px">
      <span class="small"><b>Anonyme Testdaten beitragen</b><br /><span class="muted tiny">${!linked ? 'Braucht ein verbundenes Online-Konto.' : td ? `Läuft automatisch einmal am Tag. Gruppe: ${demoText || 'ohne Körperdaten'}.` : 'Aus.'}</span></span>
      <${Switch} id="kalib-td" label="Anonyme Testdaten beitragen" checked=${td} disabled=${!linked} onChange=${(v) => testdatenZustimmen(v)} />
    </div>
    ${k ? html`<button type="button" class="btn small ghost" style="justify-self:start" onClick=${() => saveSettings({ ...s, learned: { ...s.learned, kalib: null } })}>Neu lernen</button>` : null}
    <p class="tiny muted">Abgegeben werden je Tag nur gerundete Zahlen (Recovery, Last, Schlafdauer, deine 1–5-Antworten) und grobe Körperdaten (Geschlecht, Alter in 5-Jahres-Gruppen, Größe und Gewicht auf 5 gerundet, BMI, Gerätetyp) – kein Name, keine E-Mail, kein Datum, keine Uhrzeit, kein Ort. Jede Abgabe ersetzt die vorige unter einer neuen Zufallsnummer. Lesen kann das nur der Betreiber, nicht andere Nutzer. Ausschalten löscht die Abgabe.</p>
  </section>`;
}
