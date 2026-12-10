// Karten auf „Heute“ direkt vor Ort bearbeiten, wie Widgets auf dem iPhone:
// lange auf eine Karte drücken → alles wackelt. Dann am Griff ziehen zum Verschieben,
// „–“ blendet aus, der Größenknopf schaltet klein → mittel → groß → voll weiter.
// Läuft mit Zeigerereignissen und damit in Safari, in der installierten Web-App und in der App.
import { html, useState, useEffect, useLayoutEffect, useRef } from '../vendor/preact-htm.js';
import { state, update, saveSettings, toast } from './state.js';
import { Icon } from './icons.js';
import { CARD, CARD_SIZES, HOME_CARDS, cardOn, cardSize, withCard, withCardSize, withCardOrder, nextSize, sizesOf } from './cards.js';

/** Wie lange gedrückt werden muss, bis der Bearbeiten-Modus beginnt. */
export const HALTEN_MS = 550;
const RUHE_PX = 10;

export const bearbeiten = (an) => update({ kartenEdit: Boolean(an) });

/** Neue Reihenfolge: `id` an die Stelle von `ziel` schieben. */
export function verschiebe(liste, id, ziel) {
  const von = liste.indexOf(id);
  const nach = liste.indexOf(ziel);
  if (von < 0 || nach < 0 || von === nach) return liste;
  const out = liste.slice();
  out.splice(von, 1);
  out.splice(nach, 0, id);
  return out;
}

/**
 * Raster der Karten. `ids` = sichtbare Karten in gespeicherter Reihenfolge,
 * `inhalt(id)` = die Karte selbst (oder null, wenn sie heute nichts zu zeigen hat).
 */
export function KartenListe({ ids, inhalt }) {
  const edit = Boolean(state.kartenEdit);
  const [ordnung, setOrdnung] = useState(null);
  const [zieht, setZieht] = useState(null);
  const els = useRef(new Map());
  const vorher = useRef(null); // Positionen vor einer Umordnung, für die Gleitbewegung
  const halten = useRef(null);
  const gerade = useRef(false);
  const zug = useRef(null);
  const liste = ordnung || ids;
  const settings = state.repo.settings;

  // Beim Verlassen von „Heute“ den Modus beenden
  useEffect(() => () => { if (state.kartenEdit) bearbeiten(false); }, []);
  useEffect(() => {
    if (!edit) return undefined;
    const esc = (e) => { if (e.key === 'Escape') bearbeiten(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [edit]);

  // FLIP: alte Lage merken, neue messen, Unterschied weich auslaufen lassen
  const merken = () => {
    const m = new Map();
    for (const [id, el] of els.current) if (el) m.set(id, el.getBoundingClientRect());
    vorher.current = m;
  };
  useLayoutEffect(() => {
    const m = vorher.current;
    vorher.current = null;
    if (!m) return;
    for (const [id, el] of els.current) {
      if (!el || id === zug.current?.id) continue;
      const a = m.get(id);
      if (!a) continue;
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (!dx && !dy) continue;
      el.style.transition = 'none';
      el.style.translate = `${dx}px ${dy}px`;
      el.getBoundingClientRect();
      el.style.transition = 'translate 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)';
      el.style.translate = '';
    }
    // die gezogene Karte bleibt unter dem Finger
    if (zug.current) folgen(zug.current.cx, zug.current.cy);
  }, [liste.join(',')]);

  // ---- langes Drücken
  const druckStart = (e) => {
    if (edit || e.button > 0) return;
    const x0 = e.clientX;
    const y0 = e.clientY;
    clearTimeout(halten.current?.timer);
    halten.current = {
      x0,
      y0,
      timer: setTimeout(() => {
        halten.current = null;
        gerade.current = 'halten';
        navigator.vibrate?.(12);
        bearbeiten(true);
      }, HALTEN_MS),
    };
  };
  const druckWeg = () => {
    // Nach dem Loslassen nur den einen Klick schlucken, der zum langen Drücken gehört
    if (gerade.current === 'halten') gerade.current = Date.now() + 400;
    if (halten.current) clearTimeout(halten.current.timer);
    halten.current = null;
  };
  const druckBewegt = (e) => {
    const h = halten.current;
    if (h && Math.hypot(e.clientX - h.x0, e.clientY - h.y0) > RUHE_PX) druckWeg();
  };

  // ---- Ziehen am Griff
  const folgen = (cx, cy) => {
    const z = zug.current;
    const el = z && els.current.get(z.id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const lageX = r.left - z.offX;
    const lageY = r.top - z.offY;
    z.offX = cx - z.px + z.r0.left - lageX;
    z.offY = cy - z.py + z.r0.top - lageY;
    el.style.transform = `translate(${z.offX}px, ${z.offY}px) scale(1.04)`;
  };
  const zugStart = (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    const el = els.current.get(id);
    if (!el) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    zug.current = { id, px: e.clientX, py: e.clientY, cx: e.clientX, cy: e.clientY, r0: el.getBoundingClientRect(), offX: 0, offY: 0, liste: liste.slice() };
    setZieht(id);
    navigator.vibrate?.(8);
  };
  const zugBewegt = (e) => {
    const z = zug.current;
    if (!z) return;
    z.cx = e.clientX;
    z.cy = e.clientY;
    folgen(e.clientX, e.clientY);
    // Am Rand weiterblättern
    if (e.clientY < 90) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 150) window.scrollBy(0, 14);
    // Über welcher Karte steht der Finger?
    for (const [id, el] of els.current) {
      if (!el || id === z.id) continue;
      const r = el.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const neu = verschiebe(z.liste, z.id, id);
        if (neu !== z.liste) {
          merken();
          z.liste = neu;
          setOrdnung(neu);
        }
        break;
      }
    }
  };
  const zugEnde = async () => {
    const z = zug.current;
    if (!z) return;
    zug.current = null;
    const el = els.current.get(z.id);
    if (el) {
      el.style.transition = 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)';
      el.style.transform = '';
      setTimeout(() => { if (el) el.style.transition = ''; }, 260);
    }
    setZieht(null);
    if (z.liste.join(',') !== ids.join(',')) await saveSettings(withCardOrder(state.repo.settings, z.liste));
    setOrdnung(null);
  };

  const ausblenden = async (id) => {
    const alt = state.repo.settings;
    await saveSettings(withCard(alt, id, false));
    toast(`„${CARD[id]?.label || id}“ ausgeblendet`, 'ok', { label: 'Rückgängig', run: () => saveSettings(withCard(state.repo.settings, id, true)) });
  };
  const groesse = (id) => saveSettings(withCardSize(state.repo.settings, id, nextSize(id, cardSize(settings, id))));

  const sichtbar = liste.map((id) => [id, inhalt(id)]).filter(([, v]) => v);
  const versteckt = HOME_CARDS.filter((c) => !cardOn(settings, c.id));

  return html`
    ${edit ? html`<div class="kw-kopf" role="status">
      <span class="small ink2">Am Griff <${Icon} name="grip" size=${14} /> ziehen zum Verschieben, Größe antippen zum Ändern.</span>
    </div>` : null}
    ${sichtbar.map(([id, v], i) => {
      const gr = cardSize(settings, id);
      const label = CARD[id]?.label || id;
      const gl = CARD_SIZES.find((g) => g.id === gr)?.label || gr;
      return html`<div key=${id} ref=${(el) => { if (el) els.current.set(id, el); else els.current.delete(id); }}
        data-label=${label} class=${`kw kw-${gr}${edit ? ' wackelt' : ''}${zieht === id ? ' zieht' : ''}`} style=${edit ? `--wi:${i % 3}` : null}
        onPointerDown=${druckStart} onPointerMove=${druckBewegt} onPointerUp=${druckWeg} onPointerCancel=${druckWeg} onPointerLeave=${druckWeg}
        onContextMenu=${(e) => { if (halten.current || edit) e.preventDefault(); }}
        onClickCapture=${(e) => {
          const g = gerade.current;
          gerade.current = null;
          if (g === 'halten' || (typeof g === 'number' && Date.now() < g)) { e.preventDefault(); e.stopPropagation(); }
        }}>
        ${v}
        ${edit ? html`<div class="kw-schild">
          <button type="button" class="kw-weg" aria-label=${`„${label}“ ausblenden`} onClick=${() => ausblenden(id)}><span aria-hidden="true">–</span></button>
          ${sizesOf(id).length > 1 ? html`<button type="button" class="kw-groesse" aria-label=${`Größe von „${label}“: ${gl}. Antippen für die nächste`} onClick=${() => groesse(id)}>
            <span class=${`sizeicon s-${gr}`} aria-hidden="true"></span>${gl}</button>` : null}
          <button type="button" class="kw-griff" aria-label=${`„${label}“ verschieben`}
            onPointerDown=${(e) => zugStart(e, id)} onPointerMove=${zugBewegt} onPointerUp=${zugEnde} onPointerCancel=${zugEnde}
            onKeyDown=${(e) => {
              const d = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
              if (!d) return;
              e.preventDefault();
              const j = ids.indexOf(id) + d;
              if (j < 0 || j >= ids.length) return;
              merken();
              saveSettings(withCardOrder(state.repo.settings, verschiebe(ids, id, ids[j])));
            }}>
            <${Icon} name="grip" size=${18} />
          </button>
        </div>` : null}
      </div>`;
    })}
    ${edit && versteckt.length ? html`<section class="card kw-versteckt" aria-labelledby="kw-v">
      <h2 id="kw-v" style="font-size:15px">Ausgeblendet</h2>
      <div class="row wrap" style="gap:6px">${versteckt.map((c) => html`<button type="button" class="chip" key=${c.id}
        onClick=${() => saveSettings(withCard(state.repo.settings, c.id, true))}><${Icon} name="plus" size=${14} />${c.label}</button>`)}</div>
    </section>` : null}
    ${edit ? html`<button type="button" class="btn primary kw-fertig" onClick=${() => bearbeiten(false)}>Fertig</button>` : null}`;
}
