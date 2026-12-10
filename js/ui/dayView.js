// Der Tag im Verlauf: Puls, Stress, auflaufende Last, Schritte und Energie –
// in Fenstern von zehn Minuten, mit den Schlafphasen darunter und den Trainings
// markiert. Geöffnet über die Karte „Tagesverlauf“ auf „Heute“.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { state } from './state.js';
import { num } from './format.js';
import { isNum } from '../core/stats.js';
import { dayStart, addDays } from '../core/time.js';
import { hrMaxOf } from '../core/config.js';
import { loadSeries } from '../model/load.js';
import { stressSeries, stressSummary, levelOf, LEVELS } from '../model/stress.js';
import { sportLabel } from '../model/sports.js';
import { Icon } from './icons.js';
import { nightSegments, STAGES } from './nightView.js';

const MIN = 60000;
const clock = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const wtag = (ms) => new Date(ms).toLocaleDateString('de-DE', { weekday: 'short' });

/** Dauer kurz und eindeutig: „55 min“, „3 h 40 min“, „11 h“. */
export function dauer(min) {
  if (!isNum(min)) return '–';
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Schnelles Wischen erkennen: weit genug, schnell genug und eher waagrecht als senkrecht. */
export function wischRichtung(dx, dy, ms) {
  if (Math.abs(dx) < 50 || ms > 400 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  if (Math.abs(dx) / Math.max(1, ms) < 0.3) return 0;
  return dx < 0 ? 1 : -1;
}

/**
 * Was sich über den Tag ansehen lässt – dargestellt wie in Apple Health:
 * - `spanne`: je Zeitabschnitt eine Kapsel von Minimum bis Maximum (Puls, Atmung, Sauerstoff)
 * - `balken`: Summen je Stunde, in der Woche je Tag (Schritte, Energie)
 * - `punkte`: Einzelmessungen (HRV, kommt nur alle ein bis zwei Stunden)
 * - `linie`:  gerechnete Verläufe (Stress, Last)
 * `woche` legt die Darstellung über sieben Tage fest, `binMin` die Abschnittslänge am Tag.
 */
export const DAY_METRICS = [
  { id: 'hr', label: 'Puls', unit: 'bpm', color: 'var(--accent)', fmt: (v) => num(v), art: 'spanne', binMin: 10, woche: 'spanne' },
  { id: 'stress', label: 'Stress', unit: '', color: 'var(--warn)', fmt: (v) => num(v), max: 100, art: 'linie' },
  { id: 'hrv', label: 'HRV', unit: 'ms', color: 'var(--good)', fmt: (v) => num(v, 0), art: 'punkte', woche: 'spanne' },
  { id: 'resp', label: 'Atmung', lang: 'Atemfrequenz', unit: '/min', color: '#3a86c8', fmt: (v) => num(v, 1), art: 'spanne', binMin: 20, woche: 'spanne', nurMitDaten: true },
  { id: 'spo2', label: 'SpO₂', lang: 'Blutsauerstoff', unit: '%', color: '#3a86c8', fmt: (v) => num(v, 0), deckel: 100, art: 'spanne', binMin: 20, woche: 'spanne', nurMitDaten: true },
  { id: 'kum', label: 'Last', lang: 'Last, auflaufend', unit: '', color: 'var(--good)', fmt: (v) => num(v), art: 'linie' },
  { id: 'steps', label: 'Schritte', unit: '', color: 'var(--ink-2)', fmt: (v) => num(v), art: 'balken', binMin: 60, woche: 'balken' },
  { id: 'energy', label: 'Energie', lang: 'Aktive Energie', unit: 'kcal', color: 'var(--ink-2)', fmt: (v) => num(v), art: 'balken', binMin: 60, woche: 'balken' },
];

/** Messungen in Abschnitte fassen: Summe oder Spanne je Abschnitt. Grenzen als Zeitstempel. */
export function inAbschnitte(points, grenzen, art) {
  const out = [];
  let j = 0;
  const sorted = points.slice().sort((a, b) => a.t - b.t);
  for (let i = 0; i < grenzen.length - 1; i++) {
    const t0 = grenzen[i];
    const t1 = grenzen[i + 1];
    let n = 0;
    let sum = 0;
    let lo = Infinity;
    let hi = -Infinity;
    while (j < sorted.length && sorted[j].t < t0) j++;
    let k = j;
    while (k < sorted.length && sorted[k].t < t1) {
      const v = sorted[k].v;
      if (isNum(v)) { n++; sum += v; if (v < lo) lo = v; if (v > hi) hi = v; }
      k++;
    }
    j = k;
    if (!n) continue;
    out.push(art === 'balken' ? { t: t0, t1, v: Math.round(sum * 10) / 10, n } : { t: t0, t1, lo, hi, v: hi, n });
  }
  return out;
}

/**
 * Alle Reihen eines Tages auf einmal: Puls und Last aus model/load.js, Stress aus
 * model/stress.js, Schritte und Energie direkt aus den Rohdaten.
 */
/** Abschnittslänge der Tageskurven: zehn Minuten – feiner zappelt die Linie nur. */
export const TAG_BIN_MIN = 10;

export function daySeries(date, { binMin = TAG_BIN_MIN } = {}) {
  const repo = state.repo;
  const res = state.results;
  const d = res?.days?.get(date);
  if (!d) return null;
  const index = repo.index;
  const from = dayStart(date);
  const to = from + 86400000;
  const p = repo.settings.model;
  const hr = index.picked('hr', date);
  const steps = index.picked('steps', date);
  const energy = index.picked('energy', date);
  const hrvB = index.picked('hrv', date);
  // Rohwerte nach Uhrzeit statt nach Kalendertag des Pakets: so erscheinen auch Nachtwerte,
  // die ein Gerät dem Vortag oder Folgetag zugeordnet hat
  const roh = (type) => {
    const w = index.window(type, from, to);
    return Array.from(w.t, (t, i) => ({ t, v: w.v[i] })).filter((x) => isNum(x.v));
  };
  // Dieselben Bezugswerte wie die Pipeline: der Ruhepuls aus der Baseline (nicht der
  // Wert dieser Nacht) und der Maximalpuls aus dem Profil oder aus dem Alter.
  const rhr = d.base?.rhr?.median ?? d.rhr ?? d.rhrApple ?? null;
  const hrMax = hrMaxOf(repo.settings);

  const last = hr?.t?.length && isNum(rhr) && isNum(hrMax)
    ? loadSeries({ hr, rhr, hrMax, sex: repo.settings.profile.sex, from, to, binMin, p: p.strain })
    : [];
  const stress = hr?.t?.length && isNum(rhr) && isNum(hrMax)
    ? stressSeries({
      hr,
      steps,
      hrv: hrvB,
      rhr,
      hrMax,
      from,
      to,
      sleepWindow: d.window || null,
      workouts: d.workouts || null,
      baseHrv: d.base?.lnHrv ? { median: Math.exp(d.base.lnHrv.median), mad: d.base.lnHrv.mad } : null,
      rest: d.stress?.rest ?? null, // dieselbe Tagesruhe wie in der Zusammenfassung
      p: { ...p.stress, binMin },
    })
    : [];

  // Schritte und Energie je Stunde – feiner liefern die Geräte sie meist nicht
  const perHour = (bucket) => {
    if (!bucket?.t?.length) return [];
    const out = new Array(24).fill(0);
    for (let i = 0; i < bucket.t.length; i++) {
      const h = Math.floor((bucket.t[i] - from) / 3600000);
      if (h >= 0 && h < 24) out[h] += bucket.v[i];
    }
    return out.map((v, h) => ({ t: from + h * 3600000, v: Math.round(v * 10) / 10 }));
  };

  return {
    date,
    from,
    to,
    binMin,
    rhr,
    hrMax,
    last,
    stress,
    // HRV als Einzelmessungen, nicht gemittelt: so viele Punkte, wie das Gerät liefert
    hrv: roh('hrv'),
    hrRoh: roh('hr'),
    resp: roh('resp'),
    spo2: roh('spo2'),
    steps: perHour(steps),
    energy: perHour(energy),
    sleep: d.window || null,
    // Schlafphasen der Nacht, die in diesen Tag hineinreicht – statt eines grauen Balkens
    phasen: d.window ? nightSegments(index, { start: d.window[0], end: d.window[1] }).map((x) => ({ ...x, t: Math.max(x.t, from) })).filter((x) => x.e > x.t) : [],
    workouts: d.workouts || [],
    summary: d.stress || null,
    day: d,
  };
}

/**
 * Mehrere Tage am Stück, etwa eine ganze Woche. Die Reihen werden aneinandergehängt;
 * die auflaufende Last beginnt an jedem Tag neu, denn sie ist ein Tageswert.
 */
export function spanSeries(vonDate, bisDate, { binMin = TAG_BIN_MIN } = {}) {
  const tage = [];
  for (let d = vonDate; d <= bisDate; d = addDays(d, 1)) tage.push(d);
  const teile = tage.map((d) => daySeries(d, { binMin })).filter(Boolean);
  if (!teile.length) return null;
  const alles = (k) => teile.flatMap((t) => t[k]);
  return {
    date: vonDate,
    bisDate,
    tage: teile.map((t) => t.from),
    from: dayStart(vonDate),
    to: dayStart(bisDate) + 86400000,
    binMin,
    rhr: teile[teile.length - 1].rhr,
    hrMax: teile[teile.length - 1].hrMax,
    last: alles('last'),
    stress: alles('stress'),
    hrv: alles('hrv'),
    hrRoh: alles('hrRoh'),
    resp: alles('resp'),
    spo2: alles('spo2'),
    steps: alles('steps'),
    energy: alles('energy'),
    sleep: null,
    schlafzeiten: teile.map((t) => t.sleep).filter(Boolean),
    phasen: alles('phasen'),
    workouts: alles('workouts'),
    summary: null,
    day: teile[teile.length - 1].day,
    teile,
  };
}

/** Punkte einer Größe für das Diagramm. */
function pointsOf(series, metric) {
  if (!series) return [];
  if (metric.id === 'hr') {
    return series.hrRoh?.length ? series.hrRoh : series.last.filter((b) => isNum(b.hr)).map((b) => ({ t: b.t, v: b.hr }));
  }
  if (metric.id === 'resp') return series.resp || [];
  if (metric.id === 'spo2') return series.spo2 || [];
  if (metric.id === 'kum') return series.last.map((b) => ({ t: b.t, v: b.kum }));
  if (metric.id === 'stress') return series.stress.map((b) => ({ t: b.t, v: b.score }));
  if (metric.id === 'hrv') return series.hrv;
  if (metric.id === 'steps') return series.steps.map((b) => ({ t: b.t, v: b.v }));
  if (metric.id === 'energy') return series.energy.map((b) => ({ t: b.t, v: b.v }));
  return [];
}

/** Achse auf runde Werte: Schritt 1, 2 oder 5 mal einer Zehnerpotenz, Mitte ebenfalls rund. */
export function achse(lo, hi, fest = false) {
  if (fest) return [lo, hi];
  const spanne = Math.max(1e-9, hi - lo);
  const roh = spanne / 3;
  const p = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 2, 5, 10].map((f) => f * p).find((s) => s >= roh) || 10 * p;
  const a = Math.floor(lo / schritt) * schritt;
  return [a, Math.max(a + 2 * schritt, Math.ceil(hi / schritt) * schritt)];
}

/** Grenzen der Abschnitte: am Tag in festen Minuten, über eine Woche je Kalendertag. */
function grenzenOf(series, woche, binMin) {
  if (woche) return [...series.tage, series.to];
  const out = [];
  for (let t = series.from; t < series.to; t += binMin * MIN) out.push(t);
  out.push(series.to);
  return out;
}

/** Kurzer Trainingsabschnitt? Dann kein Band über die ganze Höhe – das wären nur Striche. */
const sichtbaresTraining = (w) => (w.durMin || 0) >= 10;

/**
 * Ein Tag (oder eine Woche) als Diagramm im Stil von Apple Health: Schlaf hinterlegt,
 * Trainings markiert, je nach Größe Kapseln, Balken, Punkte oder eine Linie.
 */
export function DayCurve({ series, metric, höhe = 150, kompakt = false, onWisch = null }) {
  // Welcher Abschnitt gerade abgelesen wird: Maus, Finger oder Pfeiltasten
  const [cursor, setCursor] = useState(null);
  const [breitePx, setBreitePx] = useState(320);
  const boxRef = useRef(null);
  const svgRef = useRef(null);
  const start = useRef(null);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setBreitePx(el.getBoundingClientRect().width || 320));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const roh = pointsOf(series, metric);
  const woche = series.tage?.length > 1;
  const art = (woche ? metric.woche : null) || metric.art || 'linie';
  // Abschnitte (Kapseln, Balken) oder Einzelpunkte; beides als Liste mit t (Beginn) und v
  const items = art === 'spanne' || art === 'balken'
    ? inAbschnitte(roh, grenzenOf(series, woche, metric.binMin || 60), art)
    : roh;
  if (!items.length || (items.length < 2 && art === 'linie')) return html`<p class="small muted">Für diesen Zeitraum gibt es keine Messwerte.</p>`;

  const W = 1000;
  const H = höhe;
  const unten = items.map((p) => (art === 'spanne' ? p.lo : p.v));
  const oben = items.map((p) => p.v);
  const minV = Math.min(...unten);
  const maxV = Math.max(...oben);
  // Balken und Linien stehen auf null; Kapseln und Punkte bekommen Luft und runde Achsenwerte
  const [lo, hiRoh] = achse(art === 'balken' || art === 'linie' ? Math.min(0, minV) : Math.max(0, minV - (maxV - minV) * 0.1),
    metric.max ?? (maxV * 1.04 || 1), metric.max != null);
  const hi = metric.deckel != null && hiRoh > metric.deckel && maxV <= metric.deckel ? metric.deckel : hiRoh;
  const x = (t) => ((t - series.from) / Math.max(1, series.to - series.from)) * W;
  const y = (v) => H - ((v - lo) / Math.max(1e-9, hi - lo)) * H;
  const pxJeEinheit = breitePx / W;

  // Linie: Lücken über 20 Minuten nicht überbrücken
  let d = '';
  if (art === 'linie') {
    const lücke = (metric.gapMin ?? 20) * MIN;
    items.forEach((p, i) => {
      const neu = i === 0 || p.t - items[i - 1].t > lücke;
      d += `${neu ? 'M' : 'L'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`;
    });
  }
  const flaeche = art === 'linie' && metric.id === 'kum'
    ? `${d} L${x(items[items.length - 1].t).toFixed(1)} ${H} L${x(items[0].t).toFixed(1)} ${H} Z` : null;

  // Den Abschnitt (oder Punkt) unter dem Zeiger finden
  const ablesen = (clientX) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || !box.width) return;
    const anteil = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const t = series.from + anteil * (series.to - series.from);
    let best = null;
    let dist = Infinity;
    for (const p of items) {
      const mitte = p.t1 ? (p.t + p.t1) / 2 : p.t;
      const dt = p.t1 && t >= p.t && t < p.t1 ? 0 : Math.abs(mitte - t);
      if (dt < dist) { dist = dt; best = p; }
    }
    const grenze = woche ? 12 * 3600000 : Math.max(30 * MIN, (metric.binMin || 0) * MIN, art === 'punkte' ? 90 * MIN : 0);
    setCursor(best && dist <= grenze ? best.t : null);
  };
  // Gemerkt wird der Zeitpunkt, nicht das Objekt: die Liste wird bei jedem Render neu gebaut
  const aktiv = isNum(cursor) ? items.find((p) => p.t === cursor) || null : null;
  const wertText = (p) => (art === 'spanne' && p.n > 1 && p.lo !== p.hi
    ? `${metric.fmt(p.lo)}–${metric.fmt(p.hi)}` : metric.fmt(art === 'spanne' ? p.lo : p.v));
  const zeitText = (p) => {
    if (woche) return p.t1 ? new Date(p.t).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' }) : `${wtag(p.t)} ${clock(p.t)}`;
    return p.t1 ? `${clock(p.t)}–${clock(p.t1)}` : clock(p.t);
  };

  // Breiten in echten Pixeln: das SVG ist in der Breite gestreckt, Striche mit
  // vector-effect bleiben aber pixelgenau – so werden Kapselenden rund statt oval.
  const abschnittPx = (p) => (x(p.t1) - x(p.t)) * pxJeEinheit;
  const kapselPx = (p) => Math.max(2.5, Math.min(woche ? 16 : 7, abschnittPx(p) * 0.62));

  const trainings = (series.workouts || []).filter(sichtbaresTraining);

  return html`<div class=${`daychart${kompakt ? '' : ' lesbar'}`} ref=${boxRef}
    onPointerMove=${kompakt ? null : (e) => ablesen(e.clientX)}
    onPointerDown=${kompakt ? null : (e) => {
      e.currentTarget.setPointerCapture?.(e.pointerId);
      start.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      ablesen(e.clientX);
    }}
    onPointerUp=${kompakt ? null : (e) => {
      const s0 = start.current;
      start.current = null;
      if (!s0 || !onWisch) return;
      const r = wischRichtung(e.clientX - s0.x, e.clientY - s0.y, e.timeStamp - s0.t);
      if (r) { setCursor(null); onWisch(r); }
    }}
    onPointerCancel=${kompakt ? null : () => { start.current = null; setCursor(null); }}
    onPointerLeave=${kompakt ? null : (e) => { if (e.pointerType === 'mouse') setCursor(null); }}
    onKeyDown=${kompakt ? null : (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = aktiv ? items.indexOf(aktiv) : (e.key === 'ArrowRight' ? -1 : items.length);
      setCursor(items[Math.max(0, Math.min(items.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]?.t ?? null);
    }}
    tabIndex=${kompakt ? null : 0}
    role=${kompakt ? null : 'group'}
    aria-label=${kompakt ? null : `${metric.lang || metric.label} ablesen, mit den Pfeiltasten Abschnitt für Abschnitt`}>
    ${!kompakt && aktiv ? html`<div class="readout tnum" style=${`left:${Math.max(10, Math.min(90, (x(aktiv.t1 ? (aktiv.t + aktiv.t1) / 2 : aktiv.t) / W) * 100))}%`}>
      <b>${wertText(aktiv)}${metric.unit ? ` ${metric.unit}` : ''}</b><span>${zeitText(aktiv)}</span>
    </div>` : null}
    ${kompakt ? null : html`<div class="axis-y">${[hi, (hi + lo) / 2, lo].map((v, i) => html`<span key=${i}>${metric.max != null || art === 'linie' ? metric.fmt(v) : num(v, Number.isInteger(v) ? 0 : 1)}</span>`)}</div>`}
    <svg ref=${svgRef} viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" style=${`height:${H}px`}
      aria-label=${`${metric.lang || metric.label}, ${metric.fmt(minV)} bis ${metric.fmt(maxV)}`}>
      ${/* Hilfslinien wie in Apple Health: oben, Mitte, unten */ [0, 0.5, 1].map((f) => html`<line key=${f} x1="0" x2=${W} y1=${f * H} y2=${f * H}
        stroke="var(--line)" stroke-width="1" stroke-dasharray=${f === 1 ? null : '2 3'} vector-effect="non-scaling-stroke" />`)}
      ${(series.tage || []).slice(1).map((t) => html`<line key=${t} x1=${x(t)} x2=${x(t)} y1="0" y2=${H}
        stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke" />`)}
      ${metric.id === 'stress' ? LEVELS.filter((l) => l.ab > 0).map((l) => html`<line key=${l.id} x1="0" x2=${W} y1=${y(l.ab)} y2=${y(l.ab)} stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke" />`) : null}
      ${trainings.map((w) => html`<rect key=${w.t} x=${x(w.t)} y="0" width=${Math.max(2, x(w.t + (w.durMin || 0) * MIN) - x(w.t))} height="4"
        fill=${w.stress ? 'var(--warn)' : 'var(--accent)'} fill-opacity="0.7" />`)}
      ${aktiv ? html`<line x1=${x(aktiv.t1 ? (aktiv.t + aktiv.t1) / 2 : aktiv.t).toFixed(1)} x2=${x(aktiv.t1 ? (aktiv.t + aktiv.t1) / 2 : aktiv.t).toFixed(1)} y1="0" y2=${H}
          stroke="var(--ink-2)" stroke-width="1" stroke-opacity="0.5" vector-effect="non-scaling-stroke" />` : null}
      ${flaeche ? html`<path d=${flaeche} fill=${metric.color} fill-opacity="0.18" />` : null}
      ${art === 'linie' ? html`<path d=${d} fill="none" stroke=${metric.color} stroke-width="2"
        stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />` : null}
      ${art === 'balken' ? items.map((p) => {
        const breite = x(p.t1) - x(p.t);
        const an = aktiv && aktiv.t === p.t;
        return html`<rect key=${p.t} x=${(x(p.t) + breite * 0.14).toFixed(1)} y=${y(p.v).toFixed(1)} width=${(breite * 0.72).toFixed(1)}
          height=${Math.max(0.8, y(lo) - y(p.v)).toFixed(1)} fill=${metric.color} fill-opacity=${aktiv ? (an ? 1 : 0.35) : 0.75} />`;
      }) : null}
      ${art === 'spanne' ? items.map((p) => {
        const xm = x((p.t + p.t1) / 2).toFixed(1);
        const an = aktiv && aktiv.t === p.t;
        return html`<path key=${p.t} d=${`M${xm} ${y(p.hi).toFixed(1)}L${xm} ${y(p.lo).toFixed(1)}`}
          stroke=${metric.color} stroke-width=${kapselPx(p)} stroke-linecap="round" stroke-opacity=${aktiv ? (an ? 1 : 0.35) : 0.85}
          vector-effect="non-scaling-stroke" />`;
      }) : null}
      ${art === 'punkte' ? items.map((p) => html`<path key=${p.t} d=${`M${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}l0 0`}
          stroke=${metric.color} stroke-width=${aktiv && aktiv.t === p.t ? 12 : 8} stroke-linecap="round" vector-effect="non-scaling-stroke">
          <title>${clock(p.t)}: ${metric.fmt(p.v)}${metric.unit ? ` ${metric.unit}` : ''}</title>
        </path>`) : null}
      ${aktiv && art === 'linie' ? html`<path d=${`M${x(aktiv.t).toFixed(1)} ${y(aktiv.v).toFixed(1)}l0 0`} stroke=${metric.color}
          stroke-width="10" stroke-linecap="round" vector-effect="non-scaling-stroke" />` : null}
    </svg>
    <${PhasenStreifen} phasen=${series.phasen} x=${x} W=${W} kompakt=${kompakt} />
    ${kompakt ? null : woche
      ? html`<div class="ticks tage" style=${`grid-template-columns:repeat(${series.tage.length},1fr)`}>${series.tage.map((t) => html`<span key=${t}>${wtag(t)}</span>`)}</div>`
      : html`<div class="ticks">${['0', '6', '12', '18', '24'].map((h) => html`<span key=${h}>${h}</span>`)}</div>`}
  </div>`;
}

/**
 * Schlafphasen unter der Kurve, auf derselben Zeitachse: Wach oben, Tief unten, in den
 * Farben der Health-App. Ersetzt den grauen Schlafbalken.
 */
export function PhasenStreifen({ phasen, x, W, kompakt = false }) {
  if (!phasen?.length) return null;
  const SPUR = kompakt ? 3 : 5;
  const H = STAGES.length * (SPUR + 1);
  const spur = new Map(STAGES.map((st, i) => [st.code, i]));
  const farbe = new Map(STAGES.map((st) => [st.code, st.color]));
  return html`<svg class="phasen" viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="none" style=${`height:${H}px`}
    role="img" aria-label="Schlafphasen: Wach, REM, Kern, Tief">
    ${phasen.map((p) => html`<rect key=${p.t} x=${x(p.t).toFixed(1)} y=${(spur.get(p.v) ?? 2) * (SPUR + 1)}
      width=${Math.max(1.5, x(p.e) - x(p.t)).toFixed(1)} height=${SPUR} rx="1" fill=${farbe.get(p.v) || 'var(--st-core)'} />`)}
  </svg>`;
}

/**
 * Alle HRV-Messungen der letzten `stunden` Stunden – über Mitternacht hinweg, also
 * nicht an den Kalendertag gebunden. Dazu der eigene Normalbereich aus der Baseline.
 */
export function hrvWindow(stunden = 12, bis = null) {
  const res = state.results;
  const index = state.repo?.index;
  if (!res || !index) return null;
  const letzter = res.dates[res.dates.length - 1];
  const d = res.days.get(letzter);
  // Bis zur letzten Messung, nicht bis zur Uhrzeit des Geräts: sonst ist das Fenster
  // tagsüber leer, obwohl die Nacht voller Werte steckt.
  const alle = [];
  for (const date of res.dates.slice(-3)) {
    const b = index.picked('hrv', date);
    if (!b?.t?.length) continue;
    for (let i = 0; i < b.t.length; i++) if (isNum(b.v[i])) alle.push({ t: b.t[i], v: b.v[i] });
  }
  alle.sort((a, b) => a.t - b.t);
  const ende = isNum(bis) ? bis : (alle.length ? alle[alle.length - 1].t : Date.now());
  const von = ende - stunden * 3600000;
  const punkte = alle.filter((x) => x.t >= von && x.t <= ende);
  const werte = punkte.map((x) => x.v).sort((a, b) => a - b);
  const base = d?.base?.lnHrv;
  return {
    von,
    bis: ende,
    stunden,
    punkte,
    n: punkte.length,
    min: werte[0] ?? null,
    max: werte[werte.length - 1] ?? null,
    median: werte.length ? werte[Math.floor((werte.length - 1) / 2)] : null,
    normal: base ? [Math.exp(base.median - base.mad), Math.exp(base.median + base.mad)] : null,
    tageswert: d?.hrv ?? null,
    sleep: d?.window || null,
  };
}

/** Der HRV-Verlauf der letzten Stunden als Punkte mit Normalbereich. */
export function HrvCurve({ fenster, höhe = 110 }) {
  const f = fenster;
  if (!f?.punkte?.length) {
    return html`<p class="small muted">In den letzten ${f?.stunden ?? 12} Stunden hat dein Gerät keine HRV an Apple Health geschrieben.</p>`;
  }
  const W = 1000;
  const H = höhe;
  const vals = f.punkte.map((p) => p.v);
  const oben = Math.max(...vals, f.normal?.[1] ?? 0) * 1.08;
  const unten = Math.max(0, Math.min(...vals, f.normal?.[0] ?? Infinity) * 0.9);
  const x = (t) => ((t - f.von) / Math.max(1, f.bis - f.von)) * W;
  const y = (v) => H - ((v - unten) / Math.max(1e-9, oben - unten)) * H;
  let d = '';
  f.punkte.forEach((p, i) => { d += `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`; });
  const stundenMarken = [];
  for (let i = 0; i <= f.stunden; i += 3) stundenMarken.push(f.von + i * 3600000);
  return html`<div class="daychart">
    <div class="axis-y"><span>${num(oben, 0)}</span><span>${num(unten, 0)}</span></div>
    <svg viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" style=${`height:${H}px`}
      aria-label=${`HRV der letzten ${f.stunden} Stunden, ${f.n} Messungen zwischen ${num(f.min, 0)} und ${num(f.max, 0)} ms`}>
      ${f.normal ? html`<rect x="0" y=${y(f.normal[1])} width=${W} height=${Math.max(1, y(f.normal[0]) - y(f.normal[1]))}
        fill="var(--good)" fill-opacity="0.12" />` : null}
      ${f.sleep ? html`<rect x=${x(f.sleep[0])} y="0" width=${Math.max(1, x(f.sleep[1]) - x(f.sleep[0]))} height=${H} fill="var(--ink)" fill-opacity="0.07" />` : null}
      <path d=${d} fill="none" stroke="var(--good)" stroke-width="1" stroke-opacity="0.5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke" />
      ${f.punkte.map((p) => html`<path key=${p.t} d=${`M${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}l0 0`}
        stroke="var(--good)" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke">
        <title>${clock(p.t)}: ${num(p.v, 0)} ms</title>
      </path>`)}
    </svg>
    <div class="ticks">${stundenMarken.map((t) => html`<span key=${t}>${clock(t)}</span>`)}</div>
  </div>`;
}

/** Die Stunden eines Tages als Balken in den vier Stressstufen. */
function StressBand({ series }) {
  if (!series.stress.length) return null;
  const stunden = new Array(24).fill(null).map(() => []);
  for (const b of series.stress) {
    const h = Math.floor((b.t - series.from) / 3600000);
    if (h >= 0 && h < 24) stunden[h].push(b.score);
  }
  return html`<div class="stressband" role="img" aria-label="Stress je Stunde">
    ${stunden.map((list, h) => {
      const m = list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : null;
      const lvl = m == null ? null : levelOf(m);
      return html`<i key=${h} class=${`sb ${lvl ? lvl.id : 'leer'}`} title=${`${String(h).padStart(2, '0')} Uhr: ${m == null ? 'keine Messung' : `${m} (${lvl.label})`}`}></i>`;
    })}
  </div>`;
}

/** Das Blatt mit allem, was der Tag hergibt. */
export function DaySheet({ date, metric = 'stress', onClose }) {
  const [mid, setMid] = useState(metric);
  const [tag, setTag] = useState(date);
  const [spanne, setSpanne] = useState('tag');
  const [rutsch, setRutsch] = useState(0); // Richtung der letzten Blätterbewegung, für die Animation
  const ref = useRef(null);
  const heute = state.today;
  // Eine Woche endet am gewählten Tag, nicht am Sonntag: so bleibt beim Umschalten
  // der Tag sichtbar, den man gerade angesehen hat.
  const von = spanne === 'woche' ? addDays(tag, -6) : tag;
  const blättern = (richtung) => {
    const schritt = spanne === 'woche' ? 7 : 1;
    const ziel = addDays(tag, richtung * schritt);
    if (ziel > heute && tag === heute) return;
    setRutsch(richtung);
    setTag(ziel <= heute ? ziel : heute);
  };
  useEffect(() => {
    const esc = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft' && e.altKey) blättern(-1);
      else if (e.key === 'ArrowRight' && e.altKey) blättern(1);
    };
    window.addEventListener('keydown', esc);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', esc);
  }, [tag, spanne]);
  const series = useMemo(
    () => (spanne === 'woche' ? spanSeries(von, tag) : daySeries(tag)),
    [tag, spanne, von, state.version],
  );
  const m = DAY_METRICS.find((x) => x.id === mid) || DAY_METRICS[0];
  const d = series?.day;
  // Über eine Woche gibt es keine Tageszusammenfassung – sie wird aus allen Fenstern gerechnet
  const s = series?.summary ?? (series?.stress?.length ? stressSummary(series.stress) : null);
  const points = series ? pointsOf(series, m) : [];
  const werte = points.map((p) => p.v).filter(isNum);

  return html`<div class="sheet-backdrop" onClick=${onClose}>
    <section class="sheet day" role="dialog" aria-modal="true" aria-labelledby="day-title" tabIndex="-1" ref=${ref} onClick=${(e) => e.stopPropagation()}>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="row between" style="align-items:flex-start">
        <div class="grow">
          <h2 id="day-title">Stress & Tagesverlauf</h2>
          <span class="tiny muted">${spanne === 'woche'
            ? `${new Date(`${von}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })} bis ${new Date(`${tag}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`
            : new Date(`${tag}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
        </div>
        <button class="iconbtn" aria-label="Schließen" onClick=${onClose}><${Icon} name="close" /></button>
      </div>

      <div class="row" style="gap:6px">
        <button class="iconbtn" aria-label=${spanne === 'woche' ? 'Woche davor' : 'Tag davor'} onClick=${() => blättern(-1)}><${Icon} name="left" /></button>
        <div class="grow row" style="justify-content:center;gap:6px">
          <button type="button" class=${`chip${spanne === 'tag' ? ' on' : ''}`} aria-pressed=${spanne === 'tag' ? 'true' : 'false'}
            onClick=${() => setSpanne('tag')}>Tag</button>
          <button type="button" class=${`chip${spanne === 'woche' ? ' on' : ''}`} aria-pressed=${spanne === 'woche' ? 'true' : 'false'}
            onClick=${() => setSpanne('woche')}>Woche</button>
        </div>
        <button class="iconbtn" aria-label=${spanne === 'woche' ? 'Woche danach' : 'Tag danach'} disabled=${tag >= heute} onClick=${() => blättern(1)}><${Icon} name="right" /></button>
      </div>

      <div class="filterrow" role="group" aria-label="Größe">
        ${DAY_METRICS.filter((x) => !x.nurMitDaten || x.id === mid || (series && pointsOf(series, x).length)).map((x) => html`<button type="button" class="chip small" key=${x.id} title=${x.lang || x.label} aria-pressed=${x.id === mid ? 'true' : 'false'} onClick=${() => setMid(x.id)}>${x.label}</button>`)}
      </div>

      <div class=${`wischbar${rutsch ? (rutsch > 0 ? ' von-rechts' : ' von-links') : ''}`} key=${`${spanne}-${tag}`}>
        ${series ? html`<${DayCurve} series=${series} metric=${m} höhe=${130} onWisch=${blättern} />` : html`<p class="small muted">Für diesen Tag gibt es keine Daten.</p>`}
      </div>
      ${werte.length ? html`<p class="tiny muted tnum">${m.art === 'balken'
        ? `${spanne === 'woche' ? 'Woche' : 'Tag'}: ${m.fmt(werte.reduce((x, y) => x + y, 0))}${m.unit ? ` ${m.unit}` : ''}${spanne === 'woche' ? ` · Ø ${m.fmt(werte.reduce((x, y) => x + y, 0) / Math.max(1, series.teile?.length || 7))} je Tag` : ''}`
        : `${m.fmt(Math.min(...werte))}–${m.fmt(Math.max(...werte))}${m.unit ? ` ${m.unit}` : ''}${m.id === 'kum' ? ` · Ende ${m.fmt(werte[werte.length - 1])}` : ''}`}${' · '}${series.phasen?.length ? html`${STAGES.map((st) => html`<span class="leg" key=${st.id} style=${`background:${st.color}`}></span>${st.label} `)}` : null}<span class="leg training"></span>Training</p>` : null}

      ${s ? html`
        <hr class="divider" />
        <h3 style="margin:0;font-size:15px">Stress über ${spanne === 'woche' ? 'die Woche' : 'den Tag'}</h3>
        ${spanne === 'woche' ? null : html`<${StressBand} series=${series} />`}
        <div class="list">
          <div class="list-row"><span class="t">Im Mittel</span><span class="num tnum">${num(s.mean)}</span><span class="d">${s.levelLabel}</span></div>
          <div class="list-row"><span class="t">Spitze</span><span class="num tnum">${num(s.max)}</span><span class="d">${spanne === 'woche' ? `${wtag(s.maxAt)} ` : 'um '}${clock(s.maxAt)}</span></div>
          <div class="list-row"><span class="t">Erhöht oder hoch</span><span class="num tnum">${dauer(s.minutes.erhoeht + s.minutes.hoch)}</span><span class="d">von ${dauer(s.coverageMin)} gemessen</span></div>
          ${spanne === 'woche' ? null : html`<div class="list-row"><span class="t">Tagesruhe</span><span class="num tnum">${num(s.rest)} bpm</span><span class="d">Puls in ruhigen Minuten, Bezug für den Stress</span></div>`}
        </div>
        ${spanne === 'woche' ? html`<div class="list">
          ${(series.teile || []).map((t) => {
            const ts = t.summary ?? (t.stress?.length ? stressSummary(t.stress) : null);
            return html`<div class="list-row" key=${t.date}>
              <span class="t">${new Date(`${t.date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              <span class="num tnum">${ts ? num(ts.mean) : '–'}</span>
              <span class="d">${ts ? `${ts.levelLabel} · Spitze ${ts.max} (${clock(ts.maxAt)}) · ${dauer(ts.minutes.erhoeht + ts.minutes.hoch)} erhöht` : 'kein Pulsverlauf'}</span>
            </div>`;
          })}
        </div>` : null}
      ` : null}

      ${d ? html`
        <hr class="divider" />
        <div class="list">
          <div class="list-row"><span class="t">Belastung</span><span class="num tnum">${num(d.strain, 1)}</span>
            <span class="d">Last ${num(d.load, 0)}${isNum(d.loadSteps) && d.loadSteps > 0 ? ` (${num(d.loadSteps, 0)} aus Schritten)` : ''}${isNum(d.hrCoverageMin) ? ` · Puls ${dauer(d.hrCoverageMin)}` : ''}</span></div>
          ${d.workouts?.length ? html`<div class="list-row"><span class="t">Trainings</span><span class="num tnum">${d.workouts.length}</span>
            <span class="d">${d.workouts.map((w) => `${sportLabel(w.sport || w.kind)} ${clock(w.t)}`).join(', ')}</span></div>` : null}
          ${isNum(d.steps) ? html`<div class="list-row"><span class="t">Schritte</span><span class="num tnum">${num(d.steps)}</span><span class="d">${isNum(d.energy) ? `${num(d.energy)} kcal aktiv` : ''}</span></div>` : null}
        </div>
      ` : null}

      <p class="tiny muted">Stress = Puls über deiner Tagesruhe, den Bewegung nicht erklärt (plus HRV, falls gemessen). Kein Maß für die Laune.</p>
    </section>
  </div>`;
}
