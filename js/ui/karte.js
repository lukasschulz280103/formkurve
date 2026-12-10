// Karte unter der Strecke: MapLibre GL JS (Open Source, liegt in karte/) mit den freien
// Kartenstilen von OpenFreeMap – ohne Schlüssel, ohne Konto, ohne Cookies. Die Bibliothek
// wird erst geladen, wenn eine Karte erscheint. Ohne Netz oder wenn die Karte in den
// Einstellungen aus ist, bleibt es bei der Linie ohne Hintergrund (StreckeBild).
import { html, useEffect, useRef, useState } from '../vendor/preact-htm.js';
import { state } from './state.js';

export const KARTEN_STIL = {
  hell: 'https://tiles.openfreemap.org/styles/positron',
  dunkel: 'https://tiles.openfreemap.org/styles/dark',
};

let laden = null;
/** MapLibre einmal nachladen (Skript und Stylesheet aus karte/). */
export function maplibreLaden() {
  if (globalThis.maplibregl) return Promise.resolve(globalThis.maplibregl);
  if (laden) return laden;
  laden = new Promise((ok, fehler) => {
    const basis = new URL('karte/', document.baseURI);
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('maplibre-gl.css', basis).href;
    document.head.appendChild(css);
    const js = document.createElement('script');
    js.src = new URL('maplibre-gl.js', basis).href;
    js.onload = () => (globalThis.maplibregl ? ok(globalThis.maplibregl) : fehler(new Error('MapLibre fehlt')));
    js.onerror = () => {
      laden = null;
      fehler(new Error('Karte ließ sich nicht laden'));
    };
    document.head.appendChild(js);
  });
  return laden;
}

const dunkel = () => {
  const t = document.documentElement.getAttribute('data-theme');
  if (t) return t === 'dark';
  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches;
};

export const karteAn = () => state.repo?.settings?.display?.karte !== false;

const geo = (punkte) => ({
  type: 'FeatureCollection',
  features: punkte.length >= 2 ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: punkte.map((p) => [p.lon, p.lat]) }, properties: {} }] : [],
});
const punktGeo = (p, art) => ({ type: 'FeatureCollection', features: p ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { art } }] : [] });

/**
 * Karte mit Strecke. `live`: folgt dem letzten Punkt und lässt sich nicht verschieben
 * (sonst rutscht beim Wischen die Seite nicht). Sonst: auf die ganze Strecke gezoomt,
 * mit zwei Fingern verschiebbar.
 */
export function Karte({ punkte, hoehe = 220, live = false, ersatz = null }) {
  const box = useRef(null);
  const karte = useRef(null);
  const [fehler, setFehler] = useState(!karteAn());
  const [bereit, setBereit] = useState(false);

  useEffect(() => {
    if (!karteAn()) return undefined;
    let tot = false;
    maplibreLaden().then((ml) => {
      if (tot || !box.current) return;
      const start = punkte[punkte.length - 1] || punkte[0];
      const m = new ml.Map({
        container: box.current,
        style: dunkel() ? KARTEN_STIL.dunkel : KARTEN_STIL.hell,
        center: start ? [start.lon, start.lat] : [13.4, 52.52],
        zoom: start ? 15.5 : 3,
        attributionControl: { compact: true },
        interactive: !live,
        cooperativeGestures: !live,
        pitchWithRotate: false,
        dragRotate: false,
      });
      karte.current = m;
      m.on('error', (e) => { if (!bereit && /style|Failed to fetch/i.test(String(e?.error?.message || ''))) setFehler(true); });
      m.on('load', () => {
        m.addSource('strecke', { type: 'geojson', data: geo(punkte) });
        m.addSource('start', { type: 'geojson', data: punktGeo(punkte[0], 'start') });
        m.addSource('jetzt', { type: 'geojson', data: punktGeo(punkte[punkte.length - 1], 'jetzt') });
        // Strecke wie in Apple Fitness: kräftige Linie mit hellem Rand
        m.addLayer({ id: 'strecke-rand', type: 'line', source: 'strecke', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 8, 'line-opacity': 0.9 } });
        m.addLayer({ id: 'strecke', type: 'line', source: 'strecke', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ff2d55', 'line-width': 5 } });
        m.addLayer({ id: 'start', type: 'circle', source: 'start', paint: { 'circle-radius': 6, 'circle-color': '#1f9d62', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
        m.addLayer({ id: 'jetzt', type: 'circle', source: 'jetzt', paint: { 'circle-radius': live ? 8 : 6, 'circle-color': live ? '#0a84ff' : '#1c1c1e', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } });
        setBereit(true);
        einpassen(m, punkte, live, true);
      });
    }).catch(() => { if (!tot) setFehler(true); });
    return () => {
      tot = true;
      karte.current?.remove();
      karte.current = null;
    };
  }, []);

  // Neue Punkte nachziehen, ohne die Karte neu zu bauen
  useEffect(() => {
    const m = karte.current;
    if (!m || !bereit) return;
    m.getSource('strecke')?.setData(geo(punkte));
    m.getSource('start')?.setData(punktGeo(punkte[0], 'start'));
    m.getSource('jetzt')?.setData(punktGeo(punkte[punkte.length - 1], 'jetzt'));
    if (live) einpassen(m, punkte, true, false);
  }, [punkte.length, bereit]);

  if (fehler) return ersatz;
  return html`<div class="karte" style=${`height:${hoehe}px`} ref=${box} role="img" aria-label=${live ? 'Karte mit deiner Strecke bis hier' : 'Karte mit der Strecke'}></div>`;
}

function einpassen(m, punkte, live, sofort) {
  if (!punkte.length) return;
  if (live) {
    const p = punkte[punkte.length - 1];
    m.easeTo({ center: [p.lon, p.lat], zoom: Math.max(m.getZoom(), 15.5), duration: sofort ? 0 : 800 });
    return;
  }
  if (punkte.length < 2) {
    m.jumpTo({ center: [punkte[0].lon, punkte[0].lat], zoom: 15.5 });
    return;
  }
  const lon = punkte.map((p) => p.lon);
  const lat = punkte.map((p) => p.lat);
  m.fitBounds([[Math.min(...lon), Math.min(...lat)], [Math.max(...lon), Math.max(...lat)]], { padding: 28, duration: 0, maxZoom: 17 });
}
