// Kopf jeder Seite im Stil von Apple Health: großer Titel im Inhalt, darüber eine schmale
// Leiste. Beim Hochscrollen wandert der große Titel unter die Leiste, die dann milchig wird
// und den Titel klein in der Mitte zeigt. Zieht man oben über den Rand, wächst der Titel leicht.
import { html, useEffect, useRef } from '../vendor/preact-htm.js';
import { state, navigate } from './state.js';
import { Icon } from './icons.js';

/** Initialen aus dem Kontonamen; ohne Namen ein Personensymbol. */
export function initialen(name) {
  const teile = String(name || '').trim().split(/[\s._@-]+/).filter(Boolean);
  if (!teile.length) return '';
  const a = teile[0][0] || '';
  const b = teile.length > 1 ? teile[teile.length - 1][0] : '';
  return (a + b).toUpperCase();
}

/** Rundes Profilbild oben rechts – öffnet das Profil (früher ein eigener Reiter). */
export function ProfilKnopf({ klein = false }) {
  const ini = state.demo ? 'DE' : initialen(state.account?.name);
  return html`<button type="button" class=${`lt-profil${klein ? ' klein' : ''}`} aria-label="Profil, Daten und Einstellungen"
    tabIndex=${klein ? -1 : 0} aria-hidden=${klein ? 'true' : null} onClick=${() => navigate('profil')}>
    ${ini ? html`<span>${ini}</span>` : html`<${Icon} name="user" size=${klein ? 17 : 20} />`}
  </button>`;
}

/**
 * Verfolgt den Bildlauf. Schreibt nur Klassen und eine CSS-Variable, kein Neuzeichnen:
 * --lt-p 0…1 = wie weit der große Titel unter der Leiste liegt.
 */
function useGrossTitel(bar, titel) {
  useEffect(() => {
    let raf = 0;
    const lauf = () => {
      raf = 0;
      const b = bar.current;
      const h = titel.current;
      if (!b || !h) return;
      const unten = b.getBoundingClientRect().bottom;
      const r = h.getBoundingClientRect();
      const p = Math.max(0, Math.min(1, (unten - r.top) / Math.max(1, r.height)));
      b.style.setProperty('--lt-p', p.toFixed(3));
      b.classList.toggle('zu', p >= 0.9);
      // Gummiband oben (iOS): großer Titel wächst mit, wie in Health
      const y = window.scrollY;
      h.style.transform = y < 0 ? `scale(${(1 + Math.min(0.14, -y / 500)).toFixed(4)})` : '';
    };
    const an = () => {
      if (!raf) raf = requestAnimationFrame(lauf);
    };
    lauf();
    window.addEventListener('scroll', an, { passive: true });
    window.addEventListener('resize', an);
    return () => {
      window.removeEventListener('scroll', an);
      window.removeEventListener('resize', an);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
}

/**
 * Kopf einer Seite.
 * prev/next = { label, disabled, onClick } für Tag- oder Monatswechsel neben `sub`,
 * back = { label, onClick } für Unterseiten, above = Zusatz rechts unter dem Titel (z. B. Tag/Monat),
 * profil = Profilbild oben rechts.
 */
export function Topbar({ title, sub, above = null, prev = null, next = null, back = null, profil = false }) {
  const bar = useRef(null);
  const titel = useRef(null);
  useGrossTitel(bar, titel);
  const nachOben = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  return html`
    <header class="topbar lt-bar" ref=${bar}>
      <div class="lt-seite">${back ? html`<button type="button" class="lt-back" aria-label=${`Zurück zu ${back.label}`} onClick=${back.onClick}><${Icon} name="left" size=${22} /><span>${back.label}</span></button>` : null}</div>
      <button type="button" class="lt-klein" tabIndex="-1" aria-hidden="true" onClick=${nachOben}>${title}</button>
      <div class="lt-seite rechts">${profil ? html`<${ProfilKnopf} klein />` : null}</div>
    </header>
    <div class="lt-kopf">
      <div class="lt-zeile">
        <h1 class="lt-titel" ref=${titel}>${title}</h1>
        ${profil ? html`<${ProfilKnopf} />` : null}
      </div>
      ${sub || prev || next || above ? html`<div class="lt-unter">
        ${prev || next ? html`<div class="lt-nav">
          ${prev ? html`<button class="iconbtn" aria-label=${prev.label} disabled=${prev.disabled} onClick=${prev.onClick}><${Icon} name="left" size=${18} /></button>` : null}
          <span class="lt-sub tnum">${sub}</span>
          ${next ? html`<button class="iconbtn" aria-label=${next.label} disabled=${next.disabled} onClick=${next.onClick}><${Icon} name="right" size=${18} /></button>` : null}
        </div>` : sub ? html`<span class="lt-sub">${sub}</span>` : html`<span></span>`}
        ${above}
      </div>` : null}
    </div>`;
}

/** Unterseite mit Zurück-Knopf oben links („‹ Profil“ oder „‹ Heute“). */
export function SubTopbar({ title, sub, back = 'profil' }) {
  const label = back === 'heute' ? 'Heute' : back === 'profil' ? 'Profil' : 'Zurück';
  return html`<${Topbar} title=${title} sub=${sub} back=${{ label, onClick: () => navigate(back) }} />`;
}
