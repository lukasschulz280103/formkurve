// Zeitreihen-Diagramm (Linien, Balken, Normalbereich) mit Fadenkreuz-Tooltip und Tastaturbedienung.
import { html, useRef, useState, useEffect, useLayoutEffect } from '../vendor/preact-htm.js';
import { dateShort, dateLong, num } from './format.js';
import { weekday } from '../core/time.js';

/** Zusammenhängende Wochenend-Spalten (Sa, So) als [erster, letzter] Index. */
export function weekendRuns(dates) {
  const runs = [];
  let start = null;
  dates.forEach((d, i) => {
    const wd = weekday(d);
    const we = wd === 0 || wd === 6;
    if (we && start === null) start = i;
    if (!we && start !== null) {
      runs.push([start, i - 1]);
      start = null;
    }
  });
  if (start !== null) runs.push([start, dates.length - 1]);
  return runs;
}

function useWidth(ref, fallback = 340) {
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setW(Math.max(200, Math.round(el.getBoundingClientRect().width)));
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return w;
}

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

function linePath(points) {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (!p) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`;
    pen = true;
  }
  return d;
}

function bandPaths(xs, lo, hi, y) {
  const out = [];
  let seg = [];
  const flush = () => {
    if (seg.length > 1) {
      const top = seg.map((i) => `${xs[i].toFixed(1)},${y(hi[i]).toFixed(1)}`);
      const bot = seg.slice().reverse().map((i) => `${xs[i].toFixed(1)},${y(lo[i]).toFixed(1)}`);
      out.push(`M${top.join('L')}L${bot.join('L')}Z`);
    }
    seg = [];
  };
  for (let i = 0; i < xs.length; i++) {
    if (isNum(lo[i]) && isNum(hi[i])) seg.push(i);
    else flush();
  }
  flush();
  return out;
}

function barPath(x, w, y0, y1) {
  const h = y0 - y1;
  if (h <= 0.5) return '';
  const r = w >= 8 ? Math.min(4, w / 2, h) : 0;
  if (!r) return `M${x},${y0}V${y1}H${x + w}V${y0}Z`;
  return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
}

/**
 * series: [{ key, label, values, color, type, colorFn?, strong?, lo?, hi?, q1?, q3? }]
 *   type 'line'   Linie
 *   type 'bar'    Säule je Tag
 *   type 'range'  Kapsel von lo bis hi je Tag, Punkt beim Wert (wie Apple Health)
 *   type 'candle' Kerze: Docht lo–hi, Körper q1–q3, Strich beim Wert
 * band: { lo, hi, label } in y-Einheiten
 */
export function TimeChart({ dates, series, band = null, yDomain, yTicks, height = 168, fmt = (v) => num(v), tickFmt = null, refLines = [], label = 'Diagramm', endLabel = true, weekends = true }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const [hover, setHover] = useState(null);
  const n = dates.length;
  const m = { l: 34, r: endLabel ? 36 : 10, t: 10, b: 24 };
  const pw = Math.max(10, width - m.l - m.r);
  const ph = height - m.t - m.b;
  const step = pw / Math.max(1, n);
  const xs = dates.map((_, i) => m.l + (i + 0.5) * step);

  let [y0, y1] = yDomain || [0, 1];
  const datenWerte = series.flatMap((s) => [...s.values, ...(s.lo || []), ...(s.hi || [])]).filter(isNum);
  if (!yDomain) {
    const vals = datenWerte.concat(band ? band.lo.concat(band.hi) : []).filter(isNum);
    if (vals.length) for (const r of refLines) if (isNum(r.y)) vals.push(r.y);
    const lo = vals.length ? Math.min(...vals) : 0;
    const hi = vals.length ? Math.max(...vals) : 1;
    const pad = (hi - lo) * 0.12 || 1;
    // Runde Grenzen auf das Raster der Achse, damit oben und unten eine Linie liegt
    const st = niceStep(lo - pad, hi + pad);
    y0 = Math.floor((lo - pad) / st) * st;
    y1 = Math.ceil((hi + pad) / st) * st;
    if (lo >= 0 && y0 < 0) y0 = 0;
  }
  // Ein fester Bereich darf die Daten nicht abschneiden: sonst läuft die Linie über die Karte
  let erweitert = false;
  if (datenWerte.length) {
    const dMax = Math.max(...datenWerte);
    const dMin = Math.min(...datenWerte);
    if (dMax > y1) { const st = niceStep(y0, dMax); y1 = Math.ceil((dMax * 1.02) / st) * st; erweitert = true; }
    if (dMin < y0) { const st = niceStep(dMin, y1); y0 = Math.floor(dMin / st) * st; erweitert = true; }
  }
  const y = (v) => m.t + ph - ((v - y0) / (y1 - y0 || 1)) * ph;
  const ticks = yTicks && !erweitert ? yTicks : niceTicks(y0, y1);

  const labelIdx = xLabelIndices(n, pw);

  useEffect(() => setHover(null), [n]);

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * width;
    const i = Math.floor((x - m.l) / step);
    if (i >= 0 && i < n) setHover(i);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? n) - 1));
    else if (e.key === 'ArrowRight') setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  };

  const bars = series.filter((s) => s.type === 'bar');
  const kerzen = series.filter((s) => s.type === 'range' || s.type === 'candle');
  const lines = series.filter((s) => s.type !== 'bar' && s.type !== 'range' && s.type !== 'candle');
  const kw = Math.max(3, Math.min(12, step * 0.55));
  const clipId = useRef(`c${Math.random().toString(36).slice(2, 8)}`).current;
  const bw = bars.length ? Math.max(1, Math.min(24, step >= 6 ? step * 0.66 : step - 1)) : 0;
  const zeroY = y(Math.max(y0, 0));

  let lastIdx = -1;
  if (lines[0]) for (let i = n - 1; i >= 0; i--) if (isNum(lines[0].values[i])) { lastIdx = i; break; }
  if (lastIdx < 0 && bars[0]) for (let i = n - 1; i >= 0; i--) if (isNum(bars[0].values[i])) { lastIdx = i; break; }
  if (lastIdx < 0 && kerzen[0]) for (let i = n - 1; i >= 0; i--) if (isNum(kerzen[0].values[i])) { lastIdx = i; break; }
  const endSeries = lines[0] || bars[0] || kerzen[0];

  const tipLeft = hover == null ? 0 : Math.min(Math.max(xs[hover] - 70, 0), width - 150);

  return html`<div class="chart" ref=${ref} tabindex="0" role="img" aria-label=${label}
      onPointerMove=${onMove} onPointerDown=${onMove} onPointerLeave=${() => setHover(null)} onKeyDown=${onKey} onBlur=${() => setHover(null)}>
    <svg viewBox=${`0 0 ${width} ${height}`} height=${height} preserveAspectRatio="none">
      <defs><clipPath id=${clipId}><rect x=${m.l} y=${m.t - 6} width=${pw + 6} height=${ph + 12} /></clipPath></defs>
      ${weekends ? weekendRuns(dates).map(([a, b]) => html`<rect class="weekend" x=${m.l + a * step} y=${m.t} width=${(b - a + 1) * step} height=${ph} />`) : null}
      ${ticks.map((t) => html`<line class=${t === y0 ? 'base' : 'grid'} x1=${m.l} x2=${m.l + pw} y1=${y(t)} y2=${y(t)} />
        <text class="tick-label" x=${m.l - 6} y=${y(t)} dy="0.32em" text-anchor="end">${(tickFmt || fmt)(t)}</text>`)}
      ${band && bandPaths(xs, band.lo, band.hi, y).map((d) => html`<path class="band" d=${d} />`)}
      ${refLines.filter((r) => isNum(r.y) && r.y >= y0 && r.y <= y1).map((r) => html`<line class="ref" x1=${m.l} x2=${m.l + pw} y1=${y(r.y)} y2=${y(r.y)} />`)}
      <g clip-path=${`url(#${clipId})`}>
      ${bars.map((s, k) => s.values.map((v, i) => {
        if (!isNum(v)) return null;
        const bx = xs[i] - bw / 2 + (bars.length > 1 ? (k - (bars.length - 1) / 2) * bw : 0);
        return html`<path d=${barPath(bx, bw, zeroY, y(Math.max(v, y0)))} style=${`fill:${s.colorFn ? s.colorFn(v, i) : s.color};opacity:${hover == null || hover === i ? 1 : 0.55}`} />`;
      }))}
      ${lines.map((s) => html`<path d=${linePath(s.values.map((v, i) => (isNum(v) ? [xs[i], y(v)] : null)))} fill="none" style=${`stroke:${s.color}`} stroke-width=${s.strong === false ? 1.5 : 2} stroke-linejoin="round" stroke-linecap="round" />`)}
      ${lines.map((s) => s.values.map((v, i) => (isNum(v) && (n <= 1 || (!isNum(s.values[i - 1]) && !isNum(s.values[i + 1]))) ? html`<circle cx=${xs[i]} cy=${y(v)} r="2.5" style=${`fill:${s.color}`} />` : null)))}
      ${kerzen.map((s) => s.values.map((v, i) => {
        const lo = s.lo?.[i];
        const hi = s.hi?.[i];
        if (!isNum(v) && !(isNum(lo) && isNum(hi))) return null;
        const farbe = s.colorFn && isNum(v) ? s.colorFn(v, i) : s.color;
        const deck = hover == null || hover === i ? 1 : 0.4;
        const a = isNum(lo) ? lo : v;
        const b = isNum(hi) ? hi : v;
        if (s.type === 'range') {
          return html`<g style=${`opacity:${deck}`}>
            <line x1=${xs[i]} x2=${xs[i]} y1=${y(b)} y2=${y(a)} style=${`stroke:${farbe}`} stroke-opacity="0.35" stroke-width=${kw} stroke-linecap="round" />
            ${isNum(v) ? html`<circle cx=${xs[i]} cy=${y(v)} r=${Math.max(2, Math.min(4, kw / 2.4))} style=${`fill:${farbe}`} />` : null}
          </g>`;
        }
        const q1 = isNum(s.q1?.[i]) ? s.q1[i] : a;
        const q3 = isNum(s.q3?.[i]) ? s.q3[i] : b;
        const kh = Math.max(2, y(q1) - y(q3));
        return html`<g style=${`opacity:${deck}`}>
          <line x1=${xs[i]} x2=${xs[i]} y1=${y(b)} y2=${y(a)} style=${`stroke:${farbe}`} stroke-width="1.5" stroke-linecap="round" />
          <rect x=${xs[i] - kw / 2} y=${y(q3) - (kh === 2 ? 1 : 0)} width=${kw} height=${kh} rx=${Math.min(3, kw / 3)} style=${`fill:${farbe}`} fill-opacity="0.85" />
          ${isNum(v) ? html`<line x1=${xs[i] - kw / 2 - 1.5} x2=${xs[i] + kw / 2 + 1.5} y1=${y(v)} y2=${y(v)} style="stroke:var(--surface)" stroke-width="2" />
            <line x1=${xs[i] - kw / 2 - 1.5} x2=${xs[i] + kw / 2 + 1.5} y1=${y(v)} y2=${y(v)} style=${`stroke:${farbe}`} stroke-width="1" />` : null}
        </g>`;
      }))}
      </g>
      ${labelIdx.map((i) => html`<text class="tick-label" x=${xs[i]} y=${height - 6} text-anchor="middle">${dateShort(dates[i])}</text>`)}
      ${endLabel && lastIdx >= 0 && hover == null && endSeries && html`
        ${lines[0] && !kerzen.includes(endSeries) && html`<circle cx=${xs[lastIdx]} cy=${y(endSeries.values[lastIdx])} r="4" style=${`fill:${endSeries.color};stroke:var(--surface);stroke-width:2`} />`}
        <text class="end-label" x=${m.l + pw + 6} y=${Math.min(m.t + ph, Math.max(m.t + 6, y(endSeries.values[lastIdx])))} dy="0.32em">${fmt(endSeries.values[lastIdx])}</text>`}
      ${hover != null && html`<line class="hair" x1=${xs[hover]} x2=${xs[hover]} y1=${m.t} y2=${m.t + ph} />
        ${lines.map((s) => (isNum(s.values[hover]) ? html`<circle cx=${xs[hover]} cy=${y(s.values[hover])} r="4.5" style=${`fill:${s.color};stroke:var(--surface);stroke-width:2`} />` : null))}`}
    </svg>
    ${hover != null && html`<div class="tooltip" style=${`left:${tipLeft}px`}>
      <div class="tt-date">${dateLong(dates[hover])}</div>
      ${series.map((s) => html`<div class="tt-row" style=${`--c:${s.colorFn && isNum(s.values[hover]) ? s.colorFn(s.values[hover], hover) : s.color}`}>
        <i class="key"></i><b>${isNum(s.values[hover]) ? fmt(s.values[hover]) : '–'}</b><span>${s.label}</span>
      </div>
      ${(s.type === 'range' || s.type === 'candle') && isNum(s.lo?.[hover]) && isNum(s.hi?.[hover]) ? html`<div class="tt-row"><i></i><span class="muted">${s.spanLabel || 'Spanne'}: ${fmt(s.lo[hover])}–${fmt(s.hi[hover])}${s.n?.[hover] ? ` · ${s.n[hover]} Messungen` : ''}</span><span></span></div>` : null}`)}
      ${band && isNum(band.lo[hover]) && html`<div class="tt-row"><i></i><span class="muted">${band.label || 'Normal'}: ${fmt(band.lo[hover])}–${fmt(band.hi[hover])}</span><span></span></div>`}
    </div>`}
  </div>`;
}

/**
 * Säulen je Woche oder Monat (Durchschnitt eines Tageswerts) mit Zonenlinien, Tooltip und Tastaturbedienung.
 * periods: [{ label, range, mean, min, max, n, partial }]
 */
export function PeriodChart({ periods, yDomain = [0, 100], yTicks = null, refLines = [], height = 176, fmt = (v) => num(v), label = 'Diagramm', unitWord = 'Woche' }) {
  const ref = useRef(null);
  const width = useWidth(ref);
  const [hover, setHover] = useState(null);
  const n = periods.length;
  const m = { l: 34, r: 8, t: 20, b: 24 };
  const pw = Math.max(10, width - m.l - m.r);
  const ph = height - m.t - m.b;
  const step = pw / Math.max(1, n);
  const bw = Math.max(4, Math.min(24, step * 0.62));
  const [y0, y1] = yDomain;
  const y = (v) => m.t + ph - ((v - y0) / (y1 - y0 || 1)) * ph;
  const ticks = yTicks || niceTicks(y0, y1);
  const xs = periods.map((_, i) => m.l + (i + 0.5) * step);
  const labelIdx = xLabelIndices(n, pw);
  const withData = periods.map((p, i) => (p.mean != null ? i : -1)).filter((i) => i >= 0);
  const valueLabels = new Set(withData.slice(-2));
  useEffect(() => setHover(null), [n, periods[0]?.key]);
  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * width;
    const i = Math.floor((x - m.l) / step);
    if (i >= 0 && i < n) setHover(i);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? n) - 1));
    else if (e.key === 'ArrowRight') setHover((h) => Math.min(n - 1, (h ?? -1) + 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  };
  const p = hover != null ? periods[hover] : null;
  const tipLeft = hover == null ? 0 : Math.min(Math.max(xs[hover] - 80, 0), width - 170);
  return html`<div class="chart" ref=${ref} tabindex="0" role="img" aria-label=${label}
      onPointerMove=${onMove} onPointerDown=${onMove} onPointerLeave=${() => setHover(null)} onKeyDown=${onKey} onBlur=${() => setHover(null)}>
    <svg viewBox=${`0 0 ${width} ${height}`} height=${height} preserveAspectRatio="none">
      ${ticks.map((t) => html`<line class=${t === y0 ? 'base' : 'grid'} x1=${m.l} x2=${m.l + pw} y1=${y(t)} y2=${y(t)} />
        <text class="tick-label" x=${m.l - 6} y=${y(t)} dy="0.32em" text-anchor="end">${fmt(t)}</text>`)}
      ${refLines.filter((r) => isNum(r.y) && r.y > y0 && r.y < y1).map((r) => html`<line class="ref" x1=${m.l} x2=${m.l + pw} y1=${y(r.y)} y2=${y(r.y)} />`)}
      ${periods.map((q, i) => (q.mean == null ? null : html`<path class=${`pbar${q.partial ? ' partial' : ''}`} d=${barPath(xs[i] - bw / 2, bw, y(y0), y(Math.max(q.mean, y0)))} style=${hover == null || hover === i ? '' : 'opacity:0.5'} />`))}
      ${periods.map((q, i) => (valueLabels.has(i) && hover == null ? html`<text class="end-label" x=${xs[i]} y=${y(q.mean) - 6} text-anchor="middle">${fmt(q.mean)}</text>` : null))}
      ${labelIdx.map((i) => html`<text class="tick-label" x=${xs[i]} y=${height - 6} text-anchor="middle">${periods[i].label}</text>`)}
    </svg>
    ${p ? html`<div class="tooltip" style=${`left:${tipLeft}px`}>
      <div class="tt-date">${p.label} · ${p.range}${p.partial ? ' · läuft noch' : ''}</div>
      <div class="tt-row"><i></i><b>${p.mean == null ? '–' : `Ø ${fmt(p.mean)}`}</b><span>${p.n} ${p.n === 1 ? 'Tag' : 'Tage'} mit Wert</span></div>
      ${p.n > 1 ? html`<div class="tt-row"><i></i><span class="muted">Spanne ${fmt(p.min)} bis ${fmt(p.max)}</span><span></span></div>` : null}
    </div>` : null}
    <span class="sr">${periods.map((q) => `${q.label}: ${q.mean == null ? 'keine Werte' : `Durchschnitt ${fmt(q.mean)}`}`).join('; ')}. Je ${unitWord} der Durchschnitt.</span>
  </div>`;
}

export function Legend({ items }) {
  return html`<div class="legend">${items.map((it) => html`<span style=${`--c:${it.color}`}><i class=${`key${it.box ? ' box' : ''}`}></i>${it.label}</span>`)}</div>`;
}

/** Schrittweite der Achse wie in niceTicks, für runde Grenzen. */
export function niceStep(lo, hi, count = 4) {
  const span = hi - lo || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const factors = mag >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10];
  return factors.map((f) => f * mag).find((s) => span / s <= count + 0.5) || mag * 10;
}

export function niceTicks(lo, hi, count = 4) {
  const span = hi - lo || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  // 2,5er-Schritte nur ab Zehnern, sonst zeigen ganzzahlige Achsen gerundete, falsche Werte
  const factors = mag >= 10 ? [1, 2, 2.5, 5, 10] : [1, 2, 5, 10];
  const stepN = factors.map((f) => f * mag).find((s) => span / s <= count + 0.5) || mag * 10;
  const out = [];
  for (let t = Math.ceil(lo / stepN) * stepN; t <= hi + 1e-9; t += stepN) out.push(Math.round(t * 1e6) / 1e6);
  return out;
}

function xLabelIndices(n, pw) {
  if (n <= 1) return n ? [0] : [];
  const maxLabels = Math.max(2, Math.floor(pw / 64));
  const every = Math.ceil(n / maxLabels);
  const out = [];
  for (let i = n - 1; i >= 0; i -= every) out.push(i);
  return out.reverse();
}

/** Tabellenansicht als Alternative zu jedem Diagramm. */
export function DataTable({ dates, columns }) {
  const rows = dates.map((d, i) => [d, i]).reverse();
  return html`<div class="tablewrap"><table class="data">
    <thead><tr><th>Datum</th>${columns.map((c) => html`<th>${c.label}</th>`)}</tr></thead>
    <tbody>${rows.map(([d, i]) => html`<tr><td>${dateLong(d)}</td>${columns.map((c) => html`<td>${isNum(c.values[i]) ? c.fmt(c.values[i]) : '–'}</td>`)}</tr>`)}</tbody>
  </table></div>`;
}
