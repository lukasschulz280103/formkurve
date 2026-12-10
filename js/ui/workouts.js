// Sport: erkannte Abschnitte bestätigen, Art und Zeitraum wählen, Zusammenfassung lesen.
import { html, useState, useMemo, useEffect, useRef } from '../vendor/preact-htm.js';
import { state, changeJournal, toast, saveSettings, loadPoolModel, poolModelNow } from './state.js';
import { num, hours } from './format.js';
import { isNum } from '../core/stats.js';
import { addDays } from '../core/time.js';
import { hrMaxOf } from '../core/config.js';
import { zoneMinutes } from '../model/scores.js';
import { SPORTS, SPORT, SPORT_GROUPS, sportLabel, coarseKind } from '../model/sports.js';
import { learnNegative, sessionSuggestions, learn, stepsBetween } from '../model/detect.js';
import * as J from '../journal/journal.js';
import { sessionsOfDay, mergeSessions, setPatch } from '../journal/sessions.js';
import { Icon } from './icons.js';
import { Stepper, ZeitFeld, rund5 } from './components.js';
import { SessionEdit, Photo, blankSession } from './sessionEdit.js';
import { StreckeBild } from './aufnahmeView.js';
import { Karte } from './karte.js';
import { polylineLesen, uhr } from '../workout/aufnahme.js';

const MIN = 60000;
/** Pulsbereich einer Zone in Schlägen, aus Ruhepuls und Maximalpuls. */
function bpmRange(i, rhr, hrMax, edges) {
  if (!isNum(rhr) || !isNum(hrMax)) return '';
  const res = hrMax - rhr;
  const von = i === 0 ? rhr : Math.round(rhr + edges[i - 1] * res);
  const bis = i >= edges.length ? hrMax : Math.round(rhr + edges[i] * res);
  return i >= edges.length ? `ab ${von} bpm` : `${von}–${bis} bpm`;
}

const clock = (ms) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const hhmm = (ms) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const toMinutes = (s) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Zuletzt genutzte Sportarten, neueste zuerst; zwischengespeichert je Datenstand
let zuletztCache = { key: null, liste: [] };

/** Die zuletzt genutzten Sportarten (gemessen und eingetragen), jede einmal, neueste zuerst. */
export function zuletztSportarten(n = 5) {
  if (!state.repo) return [];
  const key = `${state.version}|${state.journalVersion}|${state.repo.journal?.size || 0}`;
  if (zuletztCache.key !== key) {
    const seen = new Set();
    for (const w of allWorkouts(state.results, state.repo, state.today)) {
      if (w.stress) continue;
      const id = w.sport || w.kind;
      if (id && !seen.has(id)) seen.add(id);
      if (seen.size >= 12) break;
    }
    zuletztCache = { key, liste: [...seen] };
  }
  return zuletztCache.liste.slice(0, n);
}

/** Übliche Dauer einer Sportart: Median der letzten zehn Einheiten, auf 5 Minuten gerundet. */
export function ueblicheDauer(sportId, fallback = 45) {
  const d = allWorkouts(state.results, state.repo, state.today)
    .filter((w) => (w.sport || w.kind) === sportId && isNum(w.durMin) && w.durMin >= 5).slice(0, 10).map((w) => w.durMin).sort((a, b) => a - b);
  if (!d.length) return fallback;
  return Math.max(5, Math.round(d[Math.floor(d.length / 2)] / 5) * 5);
}

/**
 * Auswahl der Sportart, nach Gruppen sortiert. Oben als Knöpfe: erst die Vorschläge des
 * Aufrufers (z. B. was die Erkennung vermutet), dann die zuletzt genutzten Sportarten.
 */
export function SportPicker({ value, onChange, top = [], id = 'sport' }) {
  const privat = state.repo.settings.survey?.askPrivate !== false;
  const liste = SPORTS.filter((s) => privat || !s.private);
  const zuletzt = zuletztSportarten(6);
  const chips = [...new Set([...top.slice(0, 2), ...zuletzt, ...top])].filter((x) => x && (privat || !SPORT[x]?.private)).slice(0, 6);
  return html`<div class="stack-s">
    ${chips.length ? html`<div class="chips" aria-label=${zuletzt.length ? 'Vorschläge und zuletzt genutzt' : 'Vorschläge'}>
      ${chips.map((t) => html`<button type="button" key=${t} class="chip small" aria-pressed=${value === t ? 'true' : 'false'}
        onClick=${() => onChange(t)}>${sportLabel(t)}</button>`)}
    </div>` : null}
    <label for=${id} class="small muted">Sportart</label>
    <select id=${id} class="field" value=${value} onChange=${(e) => onChange(e.currentTarget.value)}>
      ${SPORT_GROUPS.map((g) => html`<optgroup key=${g} label=${g}>
        ${liste.filter((s) => s.group === g).map((s) => html`<option key=${s.id} value=${s.id}>${s.label}</option>`)}
      </optgroup>`)}
    </select>
  </div>`;
}

/** Einen bestätigten Abschnitt ins Logbuch schreiben und die Schätzung lernen lassen. */
async function confirmSession(sess, sportId, startHHMM, minutes) {
  const s = SPORT[sportId] || SPORT.andere;
  await changeJournal(sess.date, (rec) => J.addEntry(rec, {
    type: 'sport',
    kind: coarseKind(sportId),
    sport: sportId,
    min: minutes,
    at: startHHMM,
    auto: true,
  }).rec);
  const cur = state.repo.settings.learned || {};
  const model = learn(cur.sport, sportId, { hr: sess.avgHr, dur: minutes, spm: sess.spm, hour: toMinutes(startHHMM) / 60 });
  await saveSettings({ ...state.repo.settings, learned: { ...cur, sport: model } });
  toast(`${s.label} eingetragen. Die Erkennung lernt daraus.`);
}

/**
 * „Kein Sport“: den Zeitraum nicht wieder fragen – und aus den Merkmalen lernen,
 * wie Alltag bei diesem Menschen aussieht, damit ähnliche Abschnitte künftig
 * gar nicht mehr gefragt werden.
 */
async function dismissSession(sess) {
  const cur = state.repo.settings.learned || {};
  const list = [...(cur.notSport || []), sess.key].slice(-200);
  const nein = learnNegative(cur.sport, sess);
  await saveSettings({ ...state.repo.settings, learned: { ...cur, notSport: list, sport: nein } });
  const n = nein.nicht?.length || 0;
  toast(n >= 4 ? 'Gemerkt. Ähnliche Abschnitte fragt die App künftig nicht mehr.' : 'Gemerkt: kein Sport');
}

/** Ein erkannter Abschnitt mit Vorschlag, Art und Zeitraum zum Ändern. */
/** „Heute“, „Gestern“ oder „Mo., 7. Dez.“ */
export function tagName(date) {
  if (date === state.today) return 'Heute';
  if (date === addDays(state.today, -1)) return 'Gestern';
  return new Date(`${date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Der Puls rund um einen erkannten Abschnitt, der Abschnitt farbig hinterlegt. */
function AbschnittKurve({ sess }) {
  const rand = 20 * MIN;
  const von = sess.from - rand;
  const bis = sess.to + rand;
  const w = state.repo?.index?.window?.('hr', von, bis);
  const pts = w?.t?.length ? Array.from(w.t, (t, i) => ({ t, v: w.v[i] })).filter((p) => isNum(p.v)) : [];
  if (pts.length < 3) return null;
  const W = 300;
  const H = 64;
  const lo = Math.min(...pts.map((p) => p.v)) - 5;
  const hi = Math.max(...pts.map((p) => p.v)) + 5;
  const x = (t) => ((t - von) / (bis - von)) * W;
  const y = (v) => H - ((v - lo) / (hi - lo)) * H;
  let d = '';
  pts.forEach((p, i) => {
    d += `${i && p.t - pts[i - 1].t < 10 * MIN ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`;
  });
  return html`<div class="cand-kurve">
    <svg viewBox=${`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label=${`Puls von ${clock(von)} bis ${clock(bis)}, der Abschnitt hervorgehoben`}>
      <rect x=${x(sess.from)} y="0" width=${Math.max(2, x(sess.to) - x(sess.from))} height=${H} fill="var(--accent)" fill-opacity="0.12" rx="4" />
      <path d=${d} fill="none" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" />
    </svg>
    <div class="cand-achse tiny muted tnum"><span>${clock(von)}</span><span>Puls ${num(lo + 5)}–${num(hi - 5)} bpm</span><span>${clock(bis)}</span></div>
  </div>`;
}

function Candidate({ sess, date }) {
  const [sport, setSport] = useState(sess.guess);
  const [von, setVon] = useState(rund5(hhmm(sess.from)));
  const [bis, setBis] = useState(rund5(hhmm(sess.to)));
  const [zeitOffen, setZeitOffen] = useState(false);
  const [busy, setBusy] = useState(false);
  const a = toMinutes(von);
  const b = toMinutes(bis);
  const dauer = isNum(a) && isNum(b) ? (b > a ? b - a : b + 1440 - a) : sess.durMin;
  const ok = async () => {
    if (!isNum(a) || dauer < 1 || dauer > 600) {
      toast('Bitte Uhrzeiten prüfen', 'error');
      return;
    }
    setBusy(true);
    try {
      await confirmSession(sess, sport, von, dauer);
    } finally {
      setBusy(false);
    }
  };
  const fakten = [
    `Ø ${num(sess.avgHr)} bpm`,
    `max ${num(sess.maxHr)}`,
    isNum(sess.steps) ? `${num(sess.spm, 0)} Schritte/min` : 'keine Schritte',
    sess.energy ? `${num(sess.energy)} kcal` : null,
  ].filter(Boolean);
  return html`<div class="cand">
    <div class="cand-kopf">
      <span class="tiny muted">${tagName(date)}</span>
      <b class="cand-zeit tnum">${von}–${bis} <span class="muted">· ${num(dauer)} min</span></b>
    </div>
    <${AbschnittKurve} sess=${sess} />
    <div class="cand-fakten tnum">${fakten.map((f, i) => html`<span key=${i}>${f}</span>`)}</div>
    ${sess.wohlKeinSport ? html`<p class="small muted" style="margin:0">Sieht aus wie Abschnitte, die du schon als „kein Sport“ abgelehnt hast. Noch einmal abgelehnt, und die App fragt bei solchen Mustern nicht mehr.</p>` : null}
    <div class="small"><b>Was war das?</b></div>
    <${SportPicker} id=${`cand-${sess.key}`} value=${sport} onChange=${setSport} top=${sess.ranked.map((r) => r.id)} />
    ${zeitOffen ? html`<div class="row" style="gap:12px;flex-wrap:wrap;align-items:flex-end">
      <div class="field-label">Von <${ZeitFeld} value=${von} onChange=${setVon} label="Beginn" /></div>
      <div class="field-label">Bis <${ZeitFeld} value=${bis} onChange=${setBis} label="Ende" /></div>
    </div>` : html`<button type="button" class="linkbtn" style="justify-self:start" onClick=${() => setZeitOffen(true)}>Zeit anpassen</button>`}
    <div class="row" style="gap:8px;flex-wrap:wrap">
      <button type="button" class="btn primary" disabled=${busy} onClick=${ok}>Als ${sportLabel(sport)} eintragen</button>
      <button type="button" class="btn ghost" disabled=${busy} onClick=${() => dismissSession(sess)}>Kein Sport</button>
    </div>
  </div>`;
}

/** Karte auf „Heute“: Abschnitte mit längerer Belastung, die noch niemand eingetragen hat. */
export function DetectCard({ date }) {
  const repo = state.repo;
  const s = repo.settings;
  // Das anonyme Durchschnittsmodell liegt im Gerätespeicher; es verbessert nur die Startwerte
  const [pool, setPool] = useState(poolModelNow());
  useEffect(() => {
    if (!pool && s.pool?.use !== false) loadPoolModel().then(setPool).catch(() => {});
  }, []);
  const res = state.results;
  const d = res?.days?.get(date);
  const liste = useMemo(() => {
    if (!d || s.model.detect?.on === false) return [];
    const rhr = d.base?.rhr?.median ?? d.rhr;
    if (!isNum(rhr)) return [];
    const known = [
      ...(d.workouts || []).map((w) => ({ from: w.t, to: w.t + (w.durMin || 0) * MIN })),
      ...J.entriesOf(repo.journal?.get(date), 'sport').map((e) => {
        const m = toMinutes(e.at);
        if (!isNum(m)) return null;
        const base = new Date(`${date}T00:00:00`).getTime();
        return { from: base + m * MIN, to: base + (m + (e.min || 0)) * MIN };
      }).filter(Boolean),
    ];
    try {
      return sessionSuggestions({
        index: repo.index,
        date,
        rhr,
        hrMax: hrMaxOf(s),
        known,
        sleep: d.sleep,
        model: s.learned?.sport,
        settings: s,
        pool,
        skip: s.learned?.notSport || [],
      });
    } catch {
      return [];
    }
  }, [date, state.version, d?.workouts?.length, pool]);
  if (!liste.length) return null;
  return html`<section class="card" aria-labelledby=${`h-detect-${date}`}>
    <div class="card-head"><h2 id=${`h-detect-${date}`}>War das Sport? <span class="muted" style="font-weight:500">· ${tagName(date)}</span></h2><span class="tiny muted">${liste.length} erkannt</span></div>
    <p class="small ink2" style="margin-bottom:10px">Dein Puls lag hier länger erhöht, ohne dass ein Training eingetragen ist. Sag, was es war – die Erkennung lernt davon.</p>
    <div class="stack">${liste.map((x) => html`<${Candidate} key=${x.key} sess=${x} date=${date} />`)}</div>
    ${liste[0]?.stillCount ? html`<p class="tiny muted" style="margin-top:8px">${liste[0].stillCount} weitere${liste[0].stillCount === 1 ? 'n' : ''} Abschnitt${liste[0].stillCount === 1 ? '' : 'e'} hat die App nicht gefragt: ${liste[0].stillCount === 1 ? 'er sieht' : 'sie sehen'} aus wie Alltag, den du schon abgelehnt hast.</p>` : null}
  </section>`;
}

/** Alle Einheiten der letzten Tage, gemessen wie eingetragen, neueste zuerst. */
export function recentWorkouts(results, repo, today, n = 12, tage = 120) {
  const out = [];
  for (let i = 0; i < tage && out.length < n * 3; i++) {
    const date = addDays(today, -i);
    const d = results?.days?.get(date);
    const rec = repo.journal?.get(date);
    if (!d && !rec) continue;
    for (const w of sessionsOfDay(d?.workouts || [], rec, date)) out.push({ ...w, quelle: w.eigen ? 'Logbuch' : w.src || 'Messung' });
  }
  return out.sort((a, b) => b.t - a.t).slice(0, n);
}

const tempo = (w) => {
  if (!isNum(w.km) || w.km <= 0 || !isNum(w.durMin)) return null;
  const sport = w.sport || w.kind;
  if (['radfahren', 'ski', 'rudern'].includes(sport)) return `${num(w.km / (w.durMin / 60), 1)} km/h`;
  const sec = (w.durMin * 60) / w.km;
  return `${Math.floor(sec / 60)}:${String(Math.round(sec % 60)).padStart(2, '0')} min/km`;
};

/** Eine Einheit im Feed: Kopf, Zahlen, Notiz, Ort, Bilder. */
function FeedItem({ w, onOpen, onEdit, pick, picked }) {
  const zahlen = [
    hours(w.durMin),
    isNum(w.km) && w.km > 0 ? `${num(w.km, 2)} km` : null,
    tempo(w),
    isNum(w.avgHr) ? `Ø ${num(w.avgHr)} bpm` : null,
    isNum(w.kcal) && w.kcal > 0 ? `${num(w.kcal)} kcal` : null,
  ].filter(Boolean);
  return html`<article class=${`feed-item${picked ? ' picked' : ''}${w.stress ? ' stress' : ''}`}>
    ${pick ? html`<label class="feed-pick"><input type="checkbox" checked=${picked} onChange=${() => pick(w)} aria-label=${`${sportLabel(w.sport || w.kind)} auswählen`} /></label>` : null}
    <div class="feed-main">
      <button type="button" class="feed-head" onClick=${() => onOpen(w)}>
        <span>${w.titel ? html`<b>${w.titel}</b> <span class="tiny muted">${sportLabel(w.sport || w.kind)}</span>` : html`<b>${sportLabel(w.sport || w.kind)}</b>`}${w.stress ? html` <span class="status c-warn" style="padding:1px 7px;font-size:11px">Stress</span>` : null}
          ${w.merged ? html` <span class="tiny muted">${w.merged + 1} Einheiten</span>` : null}
          <span class="muted block tiny">${new Date(`${w.date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })} · ${clock(w.t)} · ${w.quelle || w.src || 'Messung'}${w.edited ? ' · bearbeitet' : ''}</span></span>
        <${Icon} name="right" size=${15} />
      </button>
      <div class="feed-nums tnum">${zahlen.map((x, i) => html`<span key=${i}>${x}</span>`)}</div>
      ${w.route ? html`<div class="feed-strecke"><${StreckeBild} punkte=${polylineLesen(w.route)} hoehe=${110} /></div>` : null}
      ${w.place ? html`<div class="feed-place tiny muted"><${Icon} name="location" size=${13} />${w.place}</div>` : null}
      ${w.note ? html`<p class="feed-note small">${w.note}</p>` : null}
      ${w.photos?.length ? html`<div class="photos">${w.photos.map((p) => html`<${Photo} key=${p.id} id=${p.id} alt=${`Bild zu ${sportLabel(w.sport || w.kind)}`} />`)}</div>` : null}
      ${onEdit ? html`<div class="row" style="gap:8px;margin-top:6px">
        <button type="button" class="btn small ghost" onClick=${() => onEdit(w)}>Bearbeiten</button>
      </div>` : null}
    </div>
  </article>`;
}

export function WorkoutsCard({ onOpen, full = false, Card }) {
  const repo = state.repo;
  const alle = useMemo(() => recentWorkouts(state.results, repo, state.today, full ? 40 : 12), [state.version, state.journalVersion, full]);
  const list = full ? alle : alle.slice(0, 4);
  if (!list.length) return null;
  const woche = alle.filter((w) => w.date > addDays(state.today, -7));
  const kmWoche = woche.reduce((s, w) => s + (isNum(w.km) ? w.km : 0), 0);
  const minWoche = woche.reduce((s, w) => s + (w.durMin || 0), 0);
  const kopf = html`<span class="tiny muted tnum">7 Tage: ${num(Math.round(minWoche))} min${kmWoche > 0 ? ` · ${num(kmWoche, 1)} km` : ''}</span>`;
  if (!full) {
    return html`<${Card} id="workouts" full=${false} title="Letzte Trainings" sub=${kopf}>
      <div class="wk-list">
        ${list.map((w) => html`<button type="button" class="wk-item" key=${w.key} onClick=${() => onOpen(w)}>
          <span class="wk-when"><b>${w.titel || sportLabel(w.sport || w.kind)}</b>${w.stress ? ' · Stress' : ''}
            <span class="muted">${new Date(`${w.date}T12:00:00`).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' })} · ${clock(w.t)}</span></span>
          <span class="wk-num tnum">
            <b>${hours(w.durMin)}</b>
            <span class="muted">${[isNum(w.km) && w.km > 0 ? `${num(w.km, 2)} km` : null, tempo(w), isNum(w.avgHr) ? `Ø ${num(w.avgHr)}` : null].filter(Boolean).join(' · ') || w.quelle}</span>
          </span>
        </button>`)}
      </div>
      ${alle.length > list.length ? html`<p class="tiny muted" style="margin-top:6px">${alle.length - list.length} weitere in der Seitenansicht.</p>` : null}
    <//>`;
  }
  return html`<${WorkoutFeed} list=${alle} onOpen=${onOpen} kopf=${kopf} Card=${Card} />`;
}

/**
 * Durchschnitte je Sportart über den ganzen Zeitraum. Tempo wird aus den Summen
 * gerechnet, nicht als Mittel der Einzeltempos – sonst zählt eine 2-km-Runde so viel
 * wie ein Halbmarathon.
 */
export function sportStats(list) {
  const map = new Map();
  for (const w of list) {
    if (w.stress) continue;
    const id = w.sport || w.kind || 'andere';
    let s = map.get(id);
    if (!s) {
      s = { id, label: sportLabel(id), n: 0, min: 0, km: 0, hrSum: 0, hrMin: 0, kcal: 0, erste: w.date, letzte: w.date };
      map.set(id, s);
    }
    s.n++;
    s.min += w.durMin || 0;
    if (isNum(w.km)) s.km += w.km;
    if (isNum(w.kcal)) s.kcal += w.kcal;
    if (isNum(w.avgHr) && w.durMin > 0) { s.hrSum += w.avgHr * w.durMin; s.hrMin += w.durMin; }
    if (w.date < s.erste) s.erste = w.date;
    if (w.date > s.letzte) s.letzte = w.date;
  }
  return [...map.values()].map((s) => ({
    ...s,
    dauerØ: s.n ? s.min / s.n : null,
    kmØ: s.km > 0 ? s.km / s.n : null,
    hrØ: s.hrMin ? s.hrSum / s.hrMin : null,
    kcalØ: s.kcal > 0 ? s.kcal / s.n : null,
    tempo: s.km > 0 && s.min > 0 ? tempo({ km: s.km, durMin: s.min, sport: s.id }) : null,
  })).sort((a, b) => b.min - a.min);
}

/** Monatswerte einer Sportart: so wird sichtbar, ob es über die Jahre besser wird. */
export function sportTrend(list, sportId) {
  const map = new Map();
  for (const w of list) {
    if (w.stress) continue;
    if (sportId && (w.sport || w.kind) !== sportId) continue;
    const m = w.date.slice(0, 7);
    let s = map.get(m);
    if (!s) { s = { monat: m, n: 0, min: 0, km: 0, hrSum: 0, hrMin: 0 }; map.set(m, s); }
    s.n++;
    s.min += w.durMin || 0;
    if (isNum(w.km)) s.km += w.km;
    if (isNum(w.avgHr) && w.durMin > 0) { s.hrSum += w.avgHr * w.durMin; s.hrMin += w.durMin; }
  }
  return [...map.values()].sort((a, b) => (a.monat < b.monat ? -1 : 1)).map((s) => ({
    ...s,
    dauerØ: s.n ? s.min / s.n : null,
    kmØ: s.km > 0 ? s.km / s.n : null,
    hrØ: s.hrMin ? s.hrSum / s.hrMin : null,
    tempo: s.km > 0 && s.min > 0 ? tempo({ km: s.km, durMin: s.min, sport: sportId }) : null,
  }));
}

/** Eine Reihe Monatswerte als schlichter Balken mit Zahl darüber. */
function TrendBars({ reihe, feld, label, einheit, digits = 0 }) {
  const werte = reihe.map((r) => r[feld]).filter((x) => isNum(x));
  if (werte.length < 2) return null;
  const hi = Math.max(...werte);
  const min = Math.min(...werte);
  // Nicht bei null anfangen: zwischen 57 und 60 Minuten wäre sonst kein Unterschied zu
  // sehen. Die Spanne steht daneben, damit die Balken nicht mehr behaupten, als sie zeigen.
  const lo = min < hi * 0.25 ? 0 : min - (hi - min) * 0.4;
  const monat = (m) => new Date(`${m}-01T12:00:00`).toLocaleDateString('de-DE', { month: 'short', year: '2-digit' });
  return html`<div class="sporttrend">
    <div class="row between tiny"><span class="ink2">${label}</span>
      <span class="muted tnum">${num(werte[0], digits)} → ${num(werte[werte.length - 1], digits)} ${einheit}</span></div>
    <div class="bars" role="img" aria-label=${`${label} je Monat: ${reihe.map((r) => `${monat(r.monat)} ${isNum(r[feld]) ? `${num(r[feld], digits)} ${einheit}` : 'keine Daten'}`).join(', ')}`}>
      ${reihe.map((r, i) => html`<span key=${r.monat} class=${`bar${isNum(r[feld]) ? '' : ' leer'}${i === reihe.length - 1 ? ' jetzt' : ''}`}
        style=${`height:${isNum(r[feld]) ? Math.max(6, ((r[feld] - lo) / Math.max(1e-9, hi - lo)) * 100) : 6}%`}
        title=${`${monat(r.monat)}: ${isNum(r[feld]) ? `${num(r[feld], digits)} ${einheit}` : 'keine Einheit'}`}></span>`)}
    </div>
    <div class="row between tiny muted"><span>${monat(reihe[0].monat)}</span>
      <span class="tnum">Achse ${num(lo, digits)}–${num(hi, digits)}</span>
      <span>${monat(reihe[reihe.length - 1].monat)}</span></div>
  </div>`;
}

/** Alle Einheiten der gesamten Zeit – Grundlage für Filter und Statistik. */
export function allWorkouts(results, repo, today) {
  const out = [];
  const dates = new Set([...(results?.dates || []), ...(repo.journal ? [...repo.journal.keys()] : [])]);
  for (const date of dates) {
    if (!date || date > today) continue;
    const d = results?.days?.get(date);
    const rec = repo.journal?.get(date);
    for (const w of sessionsOfDay(d?.workouts || [], rec, date)) out.push({ ...w, quelle: w.eigen ? 'Logbuch' : w.src || 'Messung' });
  }
  return out.sort((a, b) => b.t - a.t);
}

/** Trainings als Feed: bearbeiten, ausblenden, als Stress markieren, zusammenlegen. */
function WorkoutFeed({ list, onOpen, kopf, Card }) {
  const [edit, setEdit] = useState(null);
  const [pickMode, setPickMode] = useState(false);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('alle');
  const [zeigeStats, setZeigeStats] = useState(false);
  // Erst zehn Einheiten, dann auf Wunsch mehr – sonst ist der Feed eine endlose Seite
  const [zeige, setZeige] = useState(10);
  const alle = useMemo(() => allWorkouts(state.results, state.repo, state.today), [state.version, state.journalVersion]);
  const stats = useMemo(() => sportStats(alle), [alle]);
  const gefiltert = filter === 'alle' ? list : alle.filter((w) => (w.sport || w.kind) === filter);
  const trend = useMemo(() => (filter === 'alle' ? [] : sportTrend(alle, filter)), [alle, filter]);
  const dieser = stats.find((s) => s.id === filter) || null;
  const toggle = (w) => setPicked((p) => (p.some((x) => x.key === w.key) ? p.filter((x) => x.key !== w.key) : [...p, w]));
  const tage = [...new Set(picked.map((x) => x.date))];
  const zusammen = async () => {
    if (picked.length < 2) return;
    if (tage.length > 1) {
      toast('Zusammenlegen geht nur innerhalb eines Tages', 'error');
      return;
    }
    setBusy(true);
    try {
      await changeJournal(tage[0], (rec) => mergeSessions(rec, picked));
      toast(`${picked.length} Einheiten zu einer zusammengelegt`);
      setPicked([]);
      setPickMode(false);
    } finally {
      setBusy(false);
    }
  };
  const alsStress = async () => {
    setBusy(true);
    try {
      for (const w of picked) {
        await changeJournal(w.date, (rec) => (w.eigen
          ? J.updateEntry(rec, w.entryId, { stress: true })
          : setPatch(rec, w.key, { stress: true })));
      }
      toast(`${picked.length} als Stress einsortiert`);
      setPicked([]);
      setPickMode(false);
    } finally {
      setBusy(false);
    }
  };
  return html`<${Card} id="workouts" full=${true} title="Trainings" sub=${kopf}>
    <div class="row between" style="margin-bottom:10px;gap:8px;flex-wrap:wrap">
      <span class="small muted">${gefiltert.length} ${gefiltert.length === 1 ? 'Einheit' : 'Einheiten'}${filter === 'alle' ? ' (letzte Monate)' : ' insgesamt'}</span>
      <div class="row" style="gap:8px">
        <button type="button" class="btn small" onClick=${() => setEdit(blankSession())}><${Icon} name="plus" size=${16} />Eintragen</button>
        <button type="button" class="btn small ghost" aria-pressed=${pickMode ? 'true' : 'false'}
          onClick=${() => { setPickMode(!pickMode); setPicked([]); }}>${pickMode ? 'Fertig' : 'Auswählen'}</button>
      </div>
    </div>

    ${stats.length > 1 ? html`<div class="filterrow" role="group" aria-label="Nach Sportart filtern">
      <button type="button" class=${`chip${filter === 'alle' ? ' on' : ''}`} aria-pressed=${filter === 'alle' ? 'true' : 'false'}
        onClick=${() => { setFilter('alle'); setZeige(10); }}>Alle</button>
      ${stats.map((s) => html`<button type="button" key=${s.id} class=${`chip${filter === s.id ? ' on' : ''}`}
        aria-pressed=${filter === s.id ? 'true' : 'false'} onClick=${() => { setFilter(s.id); setZeige(10); }}>${s.label} <span class="tnum muted">${s.n}</span></button>`)}
    </div>` : null}

    ${dieser ? html`<section class="sportsum" aria-label=${`Durchschnitt ${dieser.label}`}>
      <div class="row between">
        <b>${dieser.label}</b>
        <span class="tiny muted tnum">${dieser.n} ${dieser.n === 1 ? 'Einheit' : 'Einheiten'} · ${dieser.erste.slice(0, 7)} bis ${dieser.letzte.slice(0, 7)}</span>
      </div>
      <div class="kpis tnum">
        <div><span class="k">Ø Dauer</span><b>${hours(dieser.dauerØ)}</b></div>
        ${isNum(dieser.kmØ) ? html`<div><span class="k">Ø Strecke</span><b>${num(dieser.kmØ, 2)} km</b></div>` : null}
        ${dieser.tempo ? html`<div><span class="k">Ø Tempo</span><b>${dieser.tempo}</b></div>` : null}
        ${isNum(dieser.hrØ) ? html`<div><span class="k">Ø Puls</span><b>${num(dieser.hrØ)} bpm</b></div>` : null}
        ${isNum(dieser.kcalØ) ? html`<div><span class="k">Ø Energie</span><b>${num(dieser.kcalØ)} kcal</b></div>` : null}
        <div><span class="k">Gesamt</span><b>${hours(dieser.min)}${dieser.km > 0 ? ` · ${num(dieser.km, 1)} km` : ''}</b></div>
      </div>
      <button type="button" class="btn small ghost" aria-expanded=${zeigeStats ? 'true' : 'false'}
        onClick=${() => setZeigeStats(!zeigeStats)}>${zeigeStats ? 'Verlauf ausblenden' : 'Verlauf über die Monate'}</button>
      ${zeigeStats ? html`<div class="stack-s">
        <${TrendBars} reihe=${trend} feld="dauerØ" label="Dauer je Einheit" einheit="min" />
        <${TrendBars} reihe=${trend} feld="kmØ" label="Strecke je Einheit" einheit="km" digits=${2} />
        <${TrendBars} reihe=${trend} feld="hrØ" label="Puls im Schnitt" einheit="bpm" />
        <${TrendBars} reihe=${trend} feld="min" label="Minuten im Monat" einheit="min" />
        ${trend.length < 2 ? html`<p class="tiny muted">Für einen Verlauf braucht es Einheiten aus mindestens zwei Monaten.</p>` : null}
      </div>` : null}
    </section>` : null}
    ${pickMode ? html`<div class="banner" style="margin-bottom:10px">
      <${Icon} name="info" size=${18} />
      <div class="grow stack-s">
        <span>${picked.length === 0 ? 'Mehrere Einheiten eines Tages auswählen.' : `${picked.length} ausgewählt${tage.length > 1 ? ' – aus mehreren Tagen' : ''}.`}</span>
        <div class="row" style="gap:8px;flex-wrap:wrap">
          <button type="button" class="btn small" disabled=${picked.length < 2 || busy} onClick=${zusammen}>Zusammenlegen</button>
          <button type="button" class="btn small ghost" disabled=${!picked.length || busy} onClick=${alsStress}>Als Stress</button>
        </div>
      </div>
    </div>` : null}
    <div class="feed">
      ${gefiltert.slice(0, zeige).map((w) => html`<${FeedItem} key=${w.key} w=${w} onOpen=${onOpen} onEdit=${pickMode ? null : setEdit}
        pick=${pickMode ? toggle : null} picked=${picked.some((x) => x.key === w.key)} />`)}
    </div>
    ${gefiltert.length > zeige ? html`<button type="button" class="btn small ghost" style="margin-top:10px" onClick=${() => setZeige(zeige + 20)}>${Math.min(20, gefiltert.length - zeige)} weitere anzeigen</button>` : null}
    ${!gefiltert.length ? html`<p class="small muted">Noch keine Einheiten. Gemessene kommen aus Apple Health, Zepp oder Strava; eigene trägst du hier mit „Eintragen“ ein – auch für einen vergangenen Tag.</p>` : null}
    <p class="tiny muted" style="margin-top:10px">Gemessenes und selbst Eingetragenes zusammen. Änderungen lassen die Messwerte unberührt und lassen sich zurücknehmen. Bilder bleiben auf diesem Gerät.</p>
    ${edit ? html`<${SessionEdit} item=${edit} onClose=${() => setEdit(null)} />` : null}
  <//>`;
}

// Zonen nach Herzfrequenzreserve (Karvonen): Anteil zwischen Ruhepuls und Maximalpuls.
// Die Grenzen stehen in den Einstellungen unter „Modell und Gewichte“.
const ZONES = [
  { name: 'Unter Zone 1', was: 'Alltag', wirkt: 'Hier zählt die Zeit kaum als Training.' },
  { name: 'Zone 1', was: 'Erholung', wirkt: 'Lockeres Gehen. Fördert die Regeneration, kostet fast nichts.' },
  { name: 'Zone 2', was: 'Grundlage', wirkt: 'Unterhaltung möglich. Baut die Ausdauer-Grundlage und den Fettstoffwechsel.' },
  { name: 'Zone 3', was: 'Tempo', wirkt: 'Zügig, Sprechen wird knapp. Verbessert die Dauerleistung, kostet schon Erholung.' },
  { name: 'Zone 4', was: 'Schwelle', wirkt: 'An der Grenze zum Übersäuern. Hebt die Schwelle, braucht danach Erholung.' },
  { name: 'Zone 5', was: 'Maximal', wirkt: 'Intervalle, nur Minuten haltbar. Höchste Wirkung, höchste Kosten.' },
];
const ZONE_LABEL = ZONES.map((z) => z.name);

/** Zusammenfassung eines Trainings: Zeiten, Puls, Zonen, Schritte, Energie. */
export function WorkoutSheet({ item, date, onClose }) {
  const ref = useRef(null);
  const [bearbeiten, setBearbeiten] = useState(false);
  const repo = state.repo;
  const d = state.results.days.get(date);
  useEffect(() => {
    const esc = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const from = item.t;
  const to = item.t + (item.durMin || 0) * MIN;
  const detail = useMemo(() => {
    const win = repo.index.window('hr', from, to);
    const rhr = d?.base?.rhr?.median ?? d?.rhr ?? 60;
    const hrMax = hrMaxOf(repo.settings);
    const zm = win.t.length ? zoneMinutes(win.t, win.e, win.v, { rhr, hrMax, gapCapMin: repo.settings.model.strain.gapCapMin, edges: repo.settings.model.strain.zoneEdges }) : null;
    return { zones: zm?.zones || null, steps: stepsBetween(repo.index, from, to), n: win.t.length, rhr, hrMax };
  }, [from, to]);
  const zonen = detail.zones;
  const gesamt = zonen ? zonen.reduce((a, b) => a + b, 0) : 0;
  return html`<div class="sheet-backdrop" onClick=${onClose}>
    <section class="sheet" role="dialog" aria-modal="true" aria-labelledby="wk-title" tabIndex="-1" ref=${ref} onClick=${(e) => e.stopPropagation()}>
      <div class="sheet-grip" aria-hidden="true"></div>
      <div class="sheet-head">
        <div>
          <span class="tiny muted">${item.titel ? `${sportLabel(item.sport || item.kind)} · ` : ''}${clock(from)}–${clock(to)}${item.src ? ` · ${item.aufgenommen ? 'in Formkurve aufgenommen' : item.src}` : ''}</span>
          <h2 id="wk-title">${item.titel || sportLabel(item.sport || item.kind)}</h2>
        </div>
        <button type="button" class="linkbtn" onClick=${() => setBearbeiten(true)}>Bearbeiten</button>
        <button type="button" class="round" onClick=${onClose} aria-label="Schließen">
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" /></svg>
        </button>
      </div>
      ${item.note ? html`<p class="small ink2" style="white-space:pre-line;margin:0">${item.note}</p>` : null}
      ${item.route ? html`<div class="av-karte"><${Karte} punkte=${polylineLesen(item.route)} hoehe=${220} ersatz=${html`<${StreckeBild} punkte=${polylineLesen(item.route)} hoehe=${170} />`} /></div>` : null}
      <dl class="kv">
        <dt>Dauer</dt><dd>${hours(item.durMin)}${item.pausenMin ? html` <span class="muted">+ ${num(item.pausenMin)} min Pause</span>` : ''}</dd>
        ${isNum(item.rpe) ? html`<dt>Anstrengung</dt><dd>${item.rpe} von 10</dd>` : null}
        ${isNum(item.hoehe) && item.hoehe > 0 ? html`<dt>Höhenmeter</dt><dd>${num(item.hoehe)} m</dd>` : null}
        ${isNum(item.avgHr) ? html`<dt>Ø Puls</dt><dd>${num(item.avgHr)} bpm</dd>` : null}
        ${isNum(item.maxHr) ? html`<dt>Höchster Puls</dt><dd>${num(item.maxHr)} bpm</dd>` : null}
        ${isNum(detail.steps) ? html`<dt>Schritte</dt><dd>${num(detail.steps)}</dd>` : null}
        ${isNum(item.kcal) && item.kcal > 0 ? html`<dt>Energie</dt><dd>${num(item.kcal)} kcal</dd>` : null}
        ${isNum(item.km) && item.km > 0 ? html`<dt>Strecke</dt><dd>${num(item.km, 2)} km</dd>` : null}
        ${tempo(item) ? html`<dt>Tempo</dt><dd>${tempo(item)}</dd>` : null}
        ${isNum(item.trimp) ? html`<dt>Last dieser Einheit</dt><dd>${num(item.trimp)}</dd>` : null}
      </dl>
      ${gesamt > 0 ? html`<div>
        <b class="small">Zeit in den Pulszonen</b>
        <div class="zonebar" role="img" aria-label=${zonen.map((v, i) => `${ZONES[i].name} ${Math.round(v)} Minuten`).join(', ')}>
          ${zonen.map((v, i) => (v > 0 ? html`<span key=${i} class=${`z${i}`} style=${`flex:${v}`}></span>` : null))}
        </div>
        <dl class="zonelist">
          ${zonen.map((v, i) => (v >= 0.5 ? html`<div key=${i}>
            <dt><i class=${`z${i}`}></i><b>${ZONES[i].name}</b> <span class="muted">${ZONES[i].was}</span>
              <span class="tiny muted">${bpmRange(i, detail.rhr, detail.hrMax, repo.settings.model.strain.zoneEdges)}</span></dt>
            <dd>${num(v)} min<span class="muted"> · ${num((v / gesamt) * 100)} %</span></dd>
            <p class="tiny muted">${ZONES[i].wirkt}</p>
          </div>` : null))}
        </dl>
      </div>` : html`<p class="small muted">Für dieses Training liegen keine einzelnen Pulswerte vor.</p>`}
      ${item.splits?.length ? html`<div><b class="small">Kilometer-Abschnitte</b>
        <div class="splits">${item.splits.map((x) => html`<div key=${x.km}><span class="tnum">${x.km}</span><i style=${`width:${Math.round((Math.min(...item.splits.map((y) => y.sek)) / x.sek) * 100)}%`}></i><b class="tnum">${Math.floor(x.sek / 60)}:${String(x.sek % 60).padStart(2, '0')}</b></div>`)}</div></div>` : null}
      ${item.runden?.length > 1 ? html`<div><b class="small">Runden</b>
        <div class="list">${item.runden.map((r, i) => html`<div class="list-row" key=${i}><span class="t">Runde ${i + 1}</span><span class="num tnum">${uhr(r.ms)}</span>
          <span class="d">${[r.m > 0 ? `${num(r.m / 1000, 2)} km` : null, r.avgHr ? `Ø ${r.avgHr} bpm` : null].filter(Boolean).join(' · ')}</span></div>`)}</div></div>` : null}
      ${bearbeiten ? html`<${SessionEdit} item=${{ ...item, date: item.date || date }} onClose=${() => { setBearbeiten(false); onClose(); }} />` : null}
      <p class="tiny muted">Die Zonen rechnen nach Herzfrequenzreserve: Anteil zwischen deinem Ruhepuls (${num(detail.rhr)} bpm) und deinem geschätzten Maximalpuls (${num(detail.hrMax)} bpm) aus den Körperdaten.</p>
    </section>
  </div>`;
}
