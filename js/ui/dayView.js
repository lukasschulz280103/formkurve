// Der Tag im Verlauf: Puls, Stress, auflaufende Last, Schritte und Energie –
// in Fenstern von fünf Minuten, mit dem Schlaf grau hinterlegt und den Trainings
// markiert. Geöffnet über die Karte „Tagesverlauf“ auf „Heute“.
import { html, useState, useEffect, useRef, useMemo } from '../vendor/preact-htm.js';
import { state } from './state.js';
import { num, hours } from './format.js';
import { isNum } from '../core/stats.js';
import { dayStart, addDays } from '../core/time.js';
import { hrMaxOf } from '../core/config.js';
import { loadSeries } from '../model/load.js';
import { stressSeries, stressSummary, levelOf, LEVELS } from '../model/stress.js';
import { sportLabel } from '../model/sports.js';
import { Icon } from './icons.js';

const MIN = 60000;
const clock = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Was sich über den Tag ansehen lässt. */
export const DAY_METRICS = [
  { id: 'hr', label: 'Puls', unit: 'bpm', color: 'var(--accent)', fmt: (v) => num(v) },
  { id: 'stress', label: 'Stress', unit: '', color: 'var(--warn)', fmt: (v) => num(v), max: 100 },
  // HRV kommt nur alle ein bis zwei Stunden; als durchgezogene Linie wäre das gelogen,
  // deshalb Punkte mit einer dünnen Verbindung und einer großzügigeren Lückenregel.
  { id: 'hrv', label: 'HRV', unit: 'ms', color: 'var(--good)', fmt: (v) => num(v, 0), punkte: true, gapMin: 240 },
  { id: 'kum', label: 'Last (auflaufend)', unit: '', color: 'var(--good)', fmt: (v) => num(v) },
  { id: 'load', label: 'Last je Minute', unit: '', color: 'var(--good)', fmt: (v) => num(v, 2) },
  { id: 'steps', label: 'Schritte je Stunde', unit: '', color: 'var(--ink-2)', fmt: (v) => num(v) },
  { id: 'energy', label: 'Energie je Stunde', unit: 'kcal', color: 'var(--ink-2)', fmt: (v) => num(v) },
];

/**
 * Alle Reihen eines Tages auf einmal: Puls und Last aus model/load.js, Stress aus
 * model/stress.js, Schritte und Energie direkt aus den Rohdaten.
 */
export function daySeries(date, { binMin = 5 } = {}) {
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
      p: p.stress,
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
    hrv: hrvB?.t?.length ? hrvB.t.map((t, i) => ({ t, v: hrvB.v[i] })).filter((x) => isNum(x.v)) : [],
    steps: perHour(steps),
    energy: perHour(energy),
    sleep: d.window || null,
    workouts: d.workouts || [],
    summary: d.stress || null,
    day: d,
  };
}

/**
 * Mehrere Tage am Stück, etwa eine ganze Woche. Die Reihen werden aneinandergehängt;
 * die auflaufende Last beginnt an jedem Tag neu, denn sie ist ein Tageswert.
 */
export function spanSeries(vonDate, bisDate, { binMin = 5 } = {}) {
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
    steps: alles('steps'),
    energy: alles('energy'),
    sleep: null,
    schlafzeiten: teile.map((t) => t.sleep).filter(Boolean),
    workouts: alles('workouts'),
    summary: null,
    day: teile[teile.length - 1].day,
    teile,
  };
}

/** Punkte einer Größe für das Diagramm. */
function pointsOf(series, metric) {
  if (!series) return [];
  if (metric.id === 'hr') return series.last.filter((b) => isNum(b.hr)).map((b) => ({ t: b.t, v: b.hr }));
  if (metric.id === 'load') return series.last.map((b) => ({ t: b.t, v: b.load }));
  if (metric.id === 'kum') return series.last.map((b) => ({ t: b.t, v: b.kum }));
  if (metric.id === 'stress') return series.stress.map((b) => ({ t: b.t, v: b.score }));
  if (metric.id === 'hrv') return series.hrv;
  if (metric.id === 'steps') return series.steps.map((b) => ({ t: b.t, v: b.v }));
  if (metric.id === 'energy') return series.energy.map((b) => ({ t: b.t, v: b.v }));
  return [];
}

/** Ein Tag als Kurve, mit Schlaf hinterlegt und Trainings markiert. */
export function DayCurve({ series, metric, höhe = 150, kompakt = false }) {
  // Welcher Punkt gerade abgelesen wird: Maus, Finger oder Pfeiltasten
  const [cursor, setCursor] = useState(null);
  const boxRef = useRef(null);
  const points = pointsOf(series, metric);
  if (!points.length || (points.length < 2 && !metric.punkte)) return html`<p class="small muted">Für diesen Tag gibt es keine Messwerte.</p>`;
  const vals = points.map((p) => p.v);
  const hi = metric.max ?? (Math.max(...vals) * 1.05 || 1);
  // Einzelmessungen stauchen sich am oberen Rand, wenn die Achse bei 0 beginnt
  const lo = metric.punkte ? Math.max(0, Math.min(...vals) - (hi - Math.min(...vals)) * 0.15) : Math.min(0, ...vals);
  const W = 1000;
  const H = höhe;
  const x = (t) => ((t - series.from) / Math.max(1, series.to - series.from)) * W;
  const y = (v) => H - ((v - lo) / Math.max(1e-9, hi - lo)) * H;
  // Lücken nicht überbrücken: zwischen zwei Punkten mehr als 20 Minuten heißt „nichts gemessen“
  const lücke = (metric.gapMin ?? 20) * MIN;
  let d = '';
  points.forEach((p, i) => {
    const neu = i === 0 || p.t - points[i - 1].t > lücke;
    d += `${neu ? 'M' : 'L'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`;
  });
  const flaeche = metric.id === 'kum' ? `${d} L${x(points[points.length - 1].t).toFixed(1)} ${H} L${x(points[0].t).toFixed(1)} ${H} Z` : null;

  // Den Punkt unter dem Zeiger finden: der Anteil an der Breite wird zur Uhrzeit,
  // dazu die nächstgelegene Messung. Funktioniert mit Maus und Finger gleichermaßen.
  const ablesen = (clientX) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box || !box.width) return;
    const anteil = Math.max(0, Math.min(1, (clientX - box.left) / box.width));
    const t = series.from + anteil * (series.to - series.from);
    let best = null;
    let dist = Infinity;
    for (const p of points) {
      const dt = Math.abs(p.t - t);
      if (dt < dist) { dist = dt; best = p; }
    }
    // Zu weit weg heißt: dort wurde nichts gemessen
    setCursor(best && dist <= Math.max(lücke, 30 * MIN) ? best.t : null);
  };
  // Gemerkt wird der Zeitpunkt, nicht der Punkt: `pointsOf` baut bei jedem Render neue
  // Objekte, ein Vergleich über die Identität ginge immer schief.
  const aktiv = isNum(cursor) ? points.find((p) => p.t === cursor) || null : null;

  return html`<div class=${`daychart${kompakt ? '' : ' lesbar'}`} ref=${boxRef}
    onPointerMove=${kompakt ? null : (e) => ablesen(e.clientX)}
    onPointerDown=${kompakt ? null : (e) => { e.currentTarget.setPointerCapture?.(e.pointerId); ablesen(e.clientX); }}
    onPointerLeave=${kompakt ? null : () => setCursor(null)}
    onKeyDown=${kompakt ? null : (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const i = aktiv ? points.indexOf(aktiv) : (e.key === 'ArrowRight' ? -1 : points.length);
      setCursor(points[Math.max(0, Math.min(points.length - 1, i + (e.key === 'ArrowRight' ? 1 : -1)))]?.t ?? null);
    }}
    tabIndex=${kompakt ? null : 0}
    role=${kompakt ? null : 'group'}
    aria-label=${kompakt ? null : `${metric.label} über den Tag ablesen, mit den Pfeiltasten Stunde für Stunde`}>
    ${!kompakt && aktiv ? html`<div class="readout tnum" style=${`left:${Math.max(8, Math.min(92, (x(aktiv.t) / W) * 100))}%`}>
      <b>${metric.fmt(aktiv.v)}${metric.unit ? ` ${metric.unit}` : ''}</b><span>${clock(aktiv.t)}</span>
    </div>` : null}
    ${kompakt ? null : html`<div class="axis-y"><span>${metric.fmt(hi)}</span><span>${metric.fmt(lo)}</span></div>`}
    <svg viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
      aria-label=${`${metric.label} über den Tag, ${metric.fmt(Math.min(...vals))} bis ${metric.fmt(Math.max(...vals))}`}>
      ${(series.sleep ? [series.sleep] : series.schlafzeiten || []).map((w) => html`<rect key=${w[0]} x=${x(w[0])} y="0"
        width=${Math.max(1, x(w[1]) - x(w[0]))} height=${H} fill="var(--ink)" fill-opacity="0.08" />`)}
      ${/* Tagesgrenzen in der Wochenansicht */ (series.tage || []).slice(1).map((t) => html`<line key=${t} x1=${x(t)} x2=${x(t)} y1="0" y2=${H}
        stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke" />`)}
      ${metric.id === 'stress' ? LEVELS.filter((l) => l.ab > 0).map((l) => html`<line key=${l.id} x1="0" x2=${W} y1=${y(l.ab)} y2=${y(l.ab)} stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke" />`) : null}
      ${series.workouts.map((w) => html`<rect key=${w.t} x=${x(w.t)} y="0" width=${Math.max(2, x(w.t + (w.durMin || 0) * MIN) - x(w.t))} height=${H}
        fill=${w.stress ? 'var(--warn)' : 'var(--accent)'} fill-opacity="0.14" />`)}
      ${flaeche ? html`<path d=${flaeche} fill=${metric.color} fill-opacity="0.18" />` : null}
      <path d=${d} fill="none" stroke=${metric.color} stroke-width=${metric.punkte ? 1 : 2} stroke-opacity=${metric.punkte ? 0.5 : 1}
        stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"
        stroke-dasharray=${metric.punkte ? '4 4' : null} />
      ${/* Das Diagramm ist in der Breite gestreckt, ein <circle> käme als Ellipse heraus.
            Runde Strichenden auf Nullsegmenten werden dagegen in echten Pixeln gezeichnet. */
        metric.punkte ? points.map((pt) => html`<path key=${pt.t} d=${`M${x(pt.t).toFixed(1)} ${y(pt.v).toFixed(1)}l0 0`}
          stroke=${metric.color} stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke">
          <title>${clock(pt.t)}: ${metric.fmt(pt.v)}${metric.unit ? ` ${metric.unit}` : ''}</title>
        </path>`) : null}
      ${aktiv ? html`<line x1=${x(aktiv.t).toFixed(1)} x2=${x(aktiv.t).toFixed(1)} y1="0" y2=${H}
          stroke="var(--ink-2)" stroke-width="1" vector-effect="non-scaling-stroke" />
        <path d=${`M${x(aktiv.t).toFixed(1)} ${y(aktiv.v).toFixed(1)}l0 0`} stroke=${metric.color}
          stroke-width="10" stroke-linecap="round" vector-effect="non-scaling-stroke" />` : null}
    </svg>
    ${kompakt ? null : html`<div class="ticks">${series.tage?.length > 1
      ? series.tage.map((t) => html`<span key=${t}>${new Date(t).toLocaleDateString('de-DE', { weekday: 'short' })}</span>`)
      : ['00', '06', '12', '18', '24'].map((h) => html`<span key=${h}>${h}</span>`)}</div>`}
  </div>`;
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
    <svg viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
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
  const ref = useRef(null);
  const heute = state.today;
  // Eine Woche endet am gewählten Tag, nicht am Sonntag: so bleibt beim Umschalten
  // der Tag sichtbar, den man gerade angesehen hat.
  const von = spanne === 'woche' ? addDays(tag, -6) : tag;
  const blättern = (richtung) => {
    const schritt = spanne === 'woche' ? 7 : 1;
    const ziel = addDays(tag, richtung * schritt);
    if (ziel <= heute) setTag(ziel);
    else if (tag !== heute) setTag(heute);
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
        ${DAY_METRICS.map((x) => html`<button type="button" class="chip" key=${x.id} aria-pressed=${x.id === mid ? 'true' : 'false'} onClick=${() => setMid(x.id)}>${x.label}</button>`)}
      </div>

      ${series ? html`<${DayCurve} series=${series} metric=${m} />` : html`<p class="small muted">Für diesen Tag gibt es keine Daten.</p>`}
      ${werte.length ? html`<p class="tiny muted tnum">${m.label}: von ${m.fmt(Math.min(...werte))} bis ${m.fmt(Math.max(...werte))}${m.unit ? ` ${m.unit}` : ''}${m.id === 'kum' && werte.length ? ` · am Ende ${m.fmt(werte[werte.length - 1])}` : ''}. Grau hinterlegt der Schlaf, farbig die Trainings.</p>` : null}

      ${s ? html`
        <hr class="divider" />
        <h3 style="margin:0;font-size:15px">Stress über ${spanne === 'woche' ? 'die Woche' : 'den Tag'}</h3>
        ${spanne === 'woche' ? null : html`<${StressBand} series=${series} />`}
        <div class="list">
          <div class="list-row"><span class="t">Im Mittel</span><span class="num tnum">${num(s.mean)}</span><span class="d">${s.levelLabel} · Stufe ${s.stufe} von 3</span></div>
          <div class="list-row"><span class="t">Spitze</span><span class="num tnum">${num(s.max)}</span><span class="d">um ${clock(s.maxAt)}</span></div>
          <div class="list-row"><span class="t">Erhöht oder hoch</span><span class="num tnum">${hours(s.minutes.erhoeht + s.minutes.hoch)}</span><span class="d">von ${hours(s.coverageMin)} gemessener Zeit</span></div>
          ${spanne === 'woche' ? null : html`<div class="list-row"><span class="t">Tagesruhe</span><span class="num tnum">${num(s.rest)} bpm</span><span class="d">Bezugspunkt dieses Tages: der Puls in deinen ruhigen Minuten. Bewegung wird herausgerechnet.</span></div>`}
        </div>
        ${spanne === 'woche' ? html`<div class="list">
          ${(series.teile || []).map((t) => {
            const ts = t.summary ?? (t.stress?.length ? stressSummary(t.stress) : null);
            return html`<div class="list-row" key=${t.date}>
              <span class="t">${new Date(`${t.date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'short' })}</span>
              <span class="num tnum">${ts ? num(ts.mean) : '–'}</span>
              <span class="d">${ts ? `${ts.levelLabel} · Spitze ${ts.max} um ${clock(ts.maxAt)} · ${hours(ts.minutes.erhoeht + ts.minutes.hoch)} erhöht` : 'kein Pulsverlauf'}</span>
            </div>`;
          })}
        </div>` : null}
      ` : null}

      ${d ? html`
        <hr class="divider" />
        <div class="list">
          <div class="list-row"><span class="t">Belastung</span><span class="num tnum">${num(d.strain, 1)}</span>
            <span class="d">Last ${num(d.load, 0)}${isNum(d.loadSteps) && d.loadSteps > 0 ? `, davon ${num(d.loadSteps, 0)} aus Schritten (Zeit ohne Puls)` : ''}${isNum(d.hrCoverageMin) ? ` · Puls gemessen an ${hours(d.hrCoverageMin)}` : ''}</span></div>
          ${d.workouts?.length ? html`<div class="list-row"><span class="t">Trainings</span><span class="num tnum">${d.workouts.length}</span>
            <span class="d">${d.workouts.map((w) => `${sportLabel(w.sport || w.kind)} ${clock(w.t)}`).join(', ')}</span></div>` : null}
          ${isNum(d.steps) ? html`<div class="list-row"><span class="t">Schritte</span><span class="num tnum">${num(d.steps)}</span><span class="d">${isNum(d.energy) ? `${num(d.energy)} kcal aktiv` : ''}</span></div>` : null}
        </div>
      ` : null}

      <p class="tiny muted">Stress heißt hier: Puls über deiner Tagesruhe, ohne dass Bewegung ihn erklärt – mit HRV, wenn das Band tagsüber welche misst. Das beschreibt den Zustand deines Nervensystems, nicht deine Laune.</p>
    </section>
  </div>`;
}
