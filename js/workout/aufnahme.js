// Ein Training direkt in der App aufnehmen – Ablauf wie bei Strava (Sportart wählen,
// Start, Pause, Runden, Beenden, Speichern mit Titel, Beschreibung und Anstrengung).
//
// Hier steht nur Rechnen und Speichern, keine Oberfläche. Die Aufnahme ist ein schlichtes
// Objekt, das nach jeder Änderung im Gerätespeicher landet: beendet iOS die Web-App im
// Hintergrund, läuft die Uhr beim nächsten Öffnen einfach weiter – die Zeit wird immer
// aus Zeitstempeln gerechnet, nie mitgezählt.
//
//   { v, id, sport, start, pausen: [{ von, bis }], status: 'laeuft'|'pause',
//     gps: true|false, punkte: [{ t, lat, lon, acc, alt }], roh (letzter GPS-Rohwert), puls: [{ t, v }],
//     runden: [t], pulsQuelle }
import { coarseKind, SPORT } from '../model/sports.js';

export const AUFNAHME_KEY = 'formkurve.aufnahme';
export const AUFNAHME_V = 1;
const MIN = 60000;
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Sportarten, bei denen eine Strecke Sinn ergibt (GPS standardmäßig an). */
const DRAUSSEN = new Set(['laufen', 'radfahren', 'gehen', 'wandern', 'rudern', 'ski', 'golf']);
export const mitStrecke = (sport) => DRAUSSEN.has(sport);
/** Tempo als min/km (Laufen, Gehen, Wandern) oder km/h (Rad, Ski, Rudern). */
export const alsKmh = (sport) => ['radfahren', 'ski', 'rudern'].includes(sport);
/** Höchstgeschwindigkeit, darüber ist ein GPS-Punkt ein Sprung (m/s). */
const MAX_MS = (sport) => (alsKmh(sport) ? 30 : 12);
/** Ungenaue GPS-Punkte fallen weg (Meter). */
export const MAX_GENAUIGKEIT = 30;

export function neueAufnahme({ sport, gps = mitStrecke(sport), jetzt = Date.now() }) {
  return {
    v: AUFNAHME_V,
    id: `a${jetzt.toString(36)}`,
    sport,
    start: jetzt,
    pausen: [],
    status: 'laeuft',
    gps,
    punkte: [],
    puls: [],
    runden: [],
    pulsQuelle: null,
  };
}

/** Bewegte Zeit in Millisekunden: alles seit Start abzüglich der Pausen. */
export function bewegtMs(a, jetzt = Date.now()) {
  if (!a) return 0;
  const ende = a.status === 'fertig' && isNum(a.ende) ? a.ende : jetzt;
  let pause = 0;
  for (const p of a.pausen) pause += (isNum(p.bis) ? p.bis : ende) - p.von;
  return Math.max(0, ende - a.start - pause);
}

const inPause = (a, t) => a.pausen.some((p) => t >= p.von && t < (isNum(p.bis) ? p.bis : Infinity));

export function pausieren(a, jetzt = Date.now()) {
  if (a.status !== 'laeuft') return a;
  return { ...a, status: 'pause', pausen: [...a.pausen, { von: jetzt, bis: null }] };
}

export function fortsetzen(a, jetzt = Date.now()) {
  if (a.status !== 'pause') return a;
  const pausen = a.pausen.map((p, i) => (i === a.pausen.length - 1 && !isNum(p.bis) ? { ...p, bis: jetzt } : p));
  return { ...a, status: 'laeuft', pausen };
}

export function runde(a, jetzt = Date.now()) {
  return { ...a, runden: [...a.runden, jetzt] };
}

/** Beenden: Uhr anhalten, eine offene Pause schließen. */
export function beenden(a, jetzt = Date.now()) {
  const pausen = a.pausen.map((p) => (isNum(p.bis) ? p : { ...p, bis: jetzt }));
  return { ...a, status: 'fertig', ende: jetzt, pausen };
}

/** Abstand zweier Punkte in Metern (Haversine). */
export function meter(a, b) {
  const R = 6371000;
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLon = (b.lon - a.lon) * r;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Unter dieser Geschwindigkeit laut GPS (Doppler) steht man (m/s). */
export const STILL_MS = 0.6;
/** Mindestschritt zwischen zwei gespeicherten Punkten (m). */
export const MIN_SCHRITT = 5;

/** Rohwerte der letzten Sekunden, aus denen der Mittelpunkt gebildet wird. */
const FENSTER_MS = 20000;
const FENSTER_N = 5;

/**
 * GPS-Punkt aufnehmen, wenn er taugt. Am Schreibtisch „wandert“ die Position um 5 bis 50 m,
 * obwohl sich nichts bewegt. Deshalb:
 *   - zu ungenaue Werte (> MAX_GENAUIGKEIT) fallen weg,
 *   - meldet das GPS selbst Ruhe (Doppler-Geschwindigkeit < STILL_MS), zählt nichts,
 *   - meldet es Bewegung, zählt der Punkt ab MIN_SCHRITT Abstand,
 *   - ohne Geschwindigkeit (manche Browser) zählt der **Mittelpunkt der letzten Werte**
 *     (ohne den größten Ausreißer),
 *     und nur, wenn er deutlich weiter weg ist als die Ungenauigkeit – viermal hintereinander.
 *     Rauschen mittelt sich so heraus, echte Bewegung nicht.
 * Strecke geht dabei nicht verloren: gemessen wird immer vom letzten gespeicherten Punkt.
 */
export function punktDazu(a, p) {
  if (!a?.gps || a.status !== 'laeuft' || !isNum(p.lat) || !isNum(p.lon)) return a;
  if (isNum(p.acc) && p.acc > MAX_GENAUIGKEIT) return a;
  const roh = { t: p.t, lat: p.lat, lon: p.lon, acc: isNum(p.acc) ? p.acc : 15, v: isNum(p.speed) ? p.speed : null };
  const fenster = [...(a.fenster || []), roh].filter((x) => p.t - x.t <= FENSTER_MS).slice(-FENSTER_N);
  const neu = { ...a, fenster };
  const punkt = (x) => {
    const q = { t: p.t, lat: Math.round(x.lat * 1e6) / 1e6, lon: Math.round(x.lon * 1e6) / 1e6 };
    if (isNum(p.acc)) q.acc = Math.round(p.acc);
    if (isNum(p.alt)) q.alt = Math.round(p.alt);
    return q;
  };
  const letzter = a.punkte[a.punkte.length - 1];
  if (!letzter) return { ...neu, punkte: [punkt(p)], weg: 0 };
  // Doppler: zuverlässigste Auskunft, ob man sich bewegt
  if (isNum(p.speed) && p.speed >= 0) {
    if (p.speed < STILL_MS) return { ...neu, weg: 0 };
    // Bewegung erst glauben, wenn auch die vorigen zwei Werte sie gemeldet haben
    const vorher = fenster.slice(-3, -1);
    if (vorher.length < 2 || vorher.some((x) => !isNum(x.v) || x.v < STILL_MS)) return neu;
    const m = meter(letzter, p);
    if (m < Math.max(MIN_SCHRITT, roh.acc)) return neu;
    const ms = m / Math.max(0.5, (p.t - letzter.t) / 1000);
    // Passt der Sprung nicht zur gemeldeten Geschwindigkeit, ist es Rauschen
    if (ms > MAX_MS(a.sport) || ms > 3 * p.speed + 2) return neu;
    return { ...neu, punkte: [...a.punkte, punkt(p)] };
  }
  // Ohne Geschwindigkeit: Mittelpunkt der letzten Werte
  if (fenster.length < 2) return neu;
  // Mittelwert ohne den Wert, der am weitesten vom Median liegt: Rauschen mittelt sich
  // heraus, ein einzelner Ausreißer fällt weg
  const med = (v) => {
    const x = [...v].sort((p1, p2) => p1 - p2);
    const k = Math.floor(x.length / 2);
    return x.length % 2 ? x[k] : (x[k - 1] + x[k]) / 2;
  };
  const m0 = { lat: med(fenster.map((x) => x.lat)), lon: med(fenster.map((x) => x.lon)) };
  let kern = fenster;
  if (fenster.length >= 4) {
    const weit = fenster.reduce((best, x) => (meter(m0, x) > meter(m0, best) ? x : best), fenster[0]);
    // nur echte Ausreißer weglassen: weiter weg als das Doppelte ihrer eigenen Ungenauigkeit
    if (meter(m0, weit) > 2 * weit.acc) kern = fenster.filter((x) => x !== weit);
  }
  const mitte = { lat: kern.reduce((s1, x) => s1 + x.lat, 0) / kern.length, lon: kern.reduce((s1, x) => s1 + x.lon, 0) / kern.length };
  const ungenau = fenster.reduce((s, x) => s + x.acc, 0) / fenster.length;
  const m = meter(letzter, mitte);
  const schwelle = Math.max(MIN_SCHRITT, 1.25 * ungenau);
  if (m < schwelle) return { ...neu, weg: 0 };
  if (m / Math.max(0.5, (p.t - letzter.t) / 1000) > MAX_MS(a.sport)) return { ...neu, weg: 0 };
  // Mehrmals hintereinander weit genug weg – Ausreißer reichen nicht
  if (!(a.weg >= 3)) return { ...neu, weg: (a.weg || 0) + 1 };
  return { ...neu, punkte: [...a.punkte, punkt(mitte)], weg: 0 };
}

/** Pulswert aufnehmen: höchstens einer alle fünf Sekunden, nicht in Pausen. */
export function pulsDazu(a, t, bpm, quelle = null) {
  if (!a || a.status !== 'laeuft' || !isNum(bpm) || bpm < 30 || bpm > 230) return a;
  const letzter = a.puls[a.puls.length - 1];
  if (letzter && t - letzter.t < 5000) return a;
  return { ...a, puls: [...a.puls, { t, v: Math.round(bpm) }], pulsQuelle: a.pulsQuelle || quelle };
}

/** Strecke in Metern, Pausen unterbrechen die Linie. */
export function streckeM(punkte, a = null) {
  let m = 0;
  for (let i = 1; i < punkte.length; i++) {
    if (a && a.pausen.some((p) => p.von >= punkte[i - 1].t && p.von <= punkte[i].t)) continue;
    m += meter(punkte[i - 1], punkte[i]);
  }
  return m;
}

/** Kilometer-Abschnitte wie bei Strava: Zeit je voller Kilometer (bewegte Zeit). */
export function splits(a) {
  const out = [];
  let m = 0;
  let marke = 1000;
  let tVorher = a.start;
  for (let i = 1; i < a.punkte.length; i++) {
    const p0 = a.punkte[i - 1];
    const p1 = a.punkte[i];
    if (a.pausen.some((p) => p.von >= p0.t && p.von <= p1.t)) continue;
    const d = meter(p0, p1);
    while (m + d >= marke) {
      const anteil = (marke - m) / d;
      const t = p0.t + anteil * (p1.t - p0.t);
      const pause = a.pausen.reduce((s, p) => s + Math.max(0, Math.min(t, p.bis ?? t) - Math.max(tVorher, p.von)), 0);
      out.push({ km: marke / 1000, sek: Math.round((t - tVorher - pause) / 1000) });
      tVorher = t;
      marke += 1000;
    }
    m += d;
  }
  return out;
}

/** Aktuelles Tempo aus den letzten 60 Sekunden (m/s), null wenn zu wenig Bewegung. */
export function tempoJetzt(a, jetzt = Date.now()) {
  // Seit 15 Sekunden kein neuer Punkt: man steht
  const letzter = a.punkte[a.punkte.length - 1];
  if (!letzter || jetzt - letzter.t > 15000) return null;
  const p = a.punkte.filter((x) => x.t >= jetzt - 60000);
  if (p.length < 2) return null;
  const m = streckeM(p, a);
  const s = (p[p.length - 1].t - p[0].t) / 1000;
  return s >= 10 && m >= 10 ? m / s : null;
}

/** Tempo für die Anzeige: „5:12 /km“ oder „24,3 km/h“. */
export function tempoText(ms, sport) {
  if (!isNum(ms) || ms <= 0) return '–';
  if (alsKmh(sport)) return `${(ms * 3.6).toFixed(1).replace('.', ',')}`;
  const sekJeKm = 1000 / ms;
  if (sekJeKm > 60 * 30) return '–';
  return `${Math.floor(sekJeKm / 60)}:${String(Math.round(sekJeKm % 60)).padStart(2, '0')}`;
}
export const tempoEinheit = (sport) => (alsKmh(sport) ? 'km/h' : '/km');

/** Uhrzeitformat für die große Stoppuhr: 1:02:03 oder 12:03. */
export function uhr(ms) {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Runden: Dauer und Strecke je Runde. */
export function rundenListe(a, jetzt = Date.now()) {
  const grenzen = [a.start, ...a.runden, a.status === 'fertig' ? a.ende : jetzt];
  const out = [];
  for (let i = 1; i < grenzen.length; i++) {
    const von = grenzen[i - 1];
    const bis = grenzen[i];
    const pause = a.pausen.reduce((s, p) => s + Math.max(0, Math.min(bis, p.bis ?? bis) - Math.max(von, p.von)), 0);
    const pkt = a.punkte.filter((p) => p.t >= von && p.t <= bis);
    const hr = a.puls.filter((p) => p.t >= von && p.t <= bis).map((p) => p.v);
    out.push({ nr: i, ms: bis - von - pause, m: streckeM(pkt, a), avgHr: hr.length ? Math.round(hr.reduce((x, y) => x + y, 0) / hr.length) : null });
  }
  return out;
}

/**
 * Energie: mit Puls nach Keytel et al. (2005), sonst über MET der Sportart.
 * Gewicht, Alter und Geschlecht aus den Körperdaten, ohne Angaben Mittelwerte.
 */
export function kcal({ minuten, avgHr = null, sport, profil = {}, jetzt = new Date() }) {
  const kg = isNum(profil.weightKg) ? profil.weightKg : 75;
  const alter = profil.birthYear ? jetzt.getFullYear() - profil.birthYear : 35;
  if (isNum(avgHr) && avgHr > 60) {
    const proMin = profil.sex === 'w'
      ? (-20.4022 + 0.4472 * avgHr - 0.1263 * kg + 0.074 * alter) / 4.184
      : (-55.0969 + 0.6309 * avgHr + 0.1988 * kg + 0.2017 * alter) / 4.184;
    return Math.max(0, Math.round(proMin * minuten));
  }
  const met = MET[sport] || (mitStrecke(sport) ? 7 : 5);
  return Math.round(met * kg * (minuten / 60));
}

/** Zwischenstand für die Anzeige. */
export function stand(a, { jetzt = Date.now(), profil = {} } = {}) {
  const ms = bewegtMs(a, jetzt);
  const m = streckeM(a.punkte, a);
  const hr = a.puls.map((p) => p.v);
  const avgHr = hr.length ? Math.round(hr.reduce((x, y) => x + y, 0) / hr.length) : null;
  const letzterPuls = a.puls[a.puls.length - 1];
  return {
    ms,
    km: m / 1000,
    tempo: tempoJetzt(a, jetzt),
    tempoSchnitt: ms > 0 && m > 0 ? m / (ms / 1000) : null,
    puls: letzterPuls && jetzt - letzterPuls.t < 15000 ? letzterPuls.v : null,
    avgHr,
    maxHr: hr.length ? Math.max(...hr) : null,
    kcal: kcal({ minuten: ms / MIN, avgHr, sport: a.sport, profil }),
  };
}

// ---------------------------------------------------------------------------
// Strecke kompakt speichern (Google-Polyline-Verfahren, 5 Nachkommastellen ≈ 1 m)

export function polylineKodieren(punkte) {
  let out = '';
  let pLat = 0;
  let pLon = 0;
  const zahl = (v) => {
    let x = v < 0 ? ~(v << 1) : v << 1;
    let s = '';
    while (x >= 0x20) {
      s += String.fromCharCode((0x20 | (x & 0x1f)) + 63);
      x >>= 5;
    }
    return s + String.fromCharCode(x + 63);
  };
  for (const p of punkte) {
    const lat = Math.round(p.lat * 1e5);
    const lon = Math.round(p.lon * 1e5);
    out += zahl(lat - pLat) + zahl(lon - pLon);
    pLat = lat;
    pLon = lon;
  }
  return out;
}

export function polylineLesen(str) {
  const out = [];
  let i = 0;
  let lat = 0;
  let lon = 0;
  const zahl = () => {
    let r = 0;
    let s = 0;
    let b;
    do {
      b = str.charCodeAt(i++) - 63;
      r |= (b & 0x1f) << s;
      s += 5;
    } while (b >= 0x20 && i <= str.length);
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < (str || '').length) {
    lat += zahl();
    lon += zahl();
    out.push({ lat: lat / 1e5, lon: lon / 1e5 });
  }
  return out;
}

/** Strecke ausdünnen: höchstens `max` Punkte, gleichmäßig über die Zeit. */
export function ausduennen(punkte, max = 600) {
  if (punkte.length <= max) return punkte;
  const schritt = punkte.length / max;
  const out = [];
  for (let i = 0; i < max; i++) out.push(punkte[Math.floor(i * schritt)]);
  out.push(punkte[punkte.length - 1]);
  return out;
}

/** MET-Werte (Ainsworth-Kompendium, gerundet) für die Energie ohne Puls. */
const MET = { laufen: 9.8, radfahren: 7.5, schwimmen: 7, rudern: 7, wandern: 6, gehen: 3.5, kraft: 5, hiit: 8, crossfit: 8, crosstrainer: 6.5, fussball: 7, basketball: 6.5, tennis: 7, yoga: 2.8, pilates: 3, dehnen: 2.3, tanzen: 5.5, kampfsport: 10, klettern: 8, ski: 6 };

/** Vorschlag für den Titel wie bei Strava: „Morgenlauf“, „Abendradfahrt“, „Kraft am Mittag“. */
export function titelVorschlag(sport, t, label = null) {
  const h = new Date(t).getHours();
  const zeit = h < 5 ? 'Nacht' : h < 11 ? 'Morgen' : h < 14 ? 'Mittag' : h < 18 ? 'Nachmittag' : h < 22 ? 'Abend' : 'Nacht';
  const wort = { laufen: 'lauf', radfahren: 'radfahrt', gehen: 'spaziergang', wandern: 'wanderung', schwimmen: 'schwimmen', rudern: 'rudern' }[sport];
  if (wort) return `${zeit}${wort}`;
  const name = label || SPORT[sport]?.label || 'Training';
  return zeit === 'Nacht' ? `${name} in der Nacht` : `${name} am ${zeit}`;
}

/**
 * Aus der fertigen Aufnahme ein Training und Pulsmesswerte machen – im selben Format wie
 * ein Import, damit Last, Zonen und Wochenpensum es von selbst mitrechnen.
 */
export function alsTraining(a, { titel, beschreibung = '', rpe = null, sport = a.sport, profil = {}, jetzt = new Date() } = {}) {
  const ende = a.status === 'fertig' ? a.ende : Date.now();
  const ms = bewegtMs({ ...a, status: 'fertig', ende });
  const m = streckeM(a.punkte, a);
  const hr = a.puls.map((p) => p.v);
  const avgHr = hr.length ? Math.round(hr.reduce((x, y) => x + y, 0) / hr.length) : null;
  const SRC = 'Formkurve';
  const workout = {
    t: a.start,
    e: ende,
    src: SRC,
    sport,
    kind: coarseKind(sport),
    durMin: Math.max(1, Math.round(ms / MIN)),
    km: m > 50 ? Math.round(m) / 1000 : null,
    avgHr,
    maxHr: hr.length ? Math.max(...hr) : null,
    kcal: kcal({ minuten: ms / MIN, avgHr, sport, profil, jetzt }),
    titel: titel || titelVorschlag(sport, a.start),
    beschreibung: beschreibung.trim() || undefined,
    rpe: isNum(rpe) ? rpe : undefined,
    aufgenommen: true,
    pausenMin: Math.round(((ende - a.start) - ms) / MIN) || undefined,
    route: a.punkte.length >= 2 ? polylineKodieren(ausduennen(a.punkte)) : undefined,
    splits: a.gps ? splits(a) : undefined,
    runden: a.runden.length ? rundenListe({ ...a, status: 'fertig', ende }).map((r) => ({ ms: r.ms, m: Math.round(r.m), avgHr: r.avgHr })) : undefined,
    hoehe: hoehenmeter(a.punkte) || undefined,
  };
  for (const k of Object.keys(workout)) if (workout[k] === undefined) delete workout[k];
  const quelle = a.pulsQuelle || SRC;
  const samples = a.puls.filter((p) => !inPause(a, p.t)).map((p) => ({ type: 'hr', t: p.t, e: p.t, v: p.v, src: quelle }));
  return { workout, samples };
}

/** Bergauf gesammelte Höhenmeter, geglättet gegen GPS-Rauschen (erst ab 3 m zählt es). */
export function hoehenmeter(punkte) {
  const h = punkte.map((p) => p.alt).filter(isNum);
  if (h.length < 5) return null;
  let auf = 0;
  let ref = h[0];
  for (const x of h) {
    if (x - ref >= 3) {
      auf += x - ref;
      ref = x;
    } else if (ref - x >= 3) ref = x;
  }
  return Math.round(auf);
}

// ---------------------------------------------------------------------------
// Gerätespeicher

export function laden(speicher = globalThis.localStorage) {
  try {
    const a = JSON.parse(speicher?.getItem(AUFNAHME_KEY) || 'null');
    return a && a.v === AUFNAHME_V && isNum(a.start) ? a : null;
  } catch {
    return null;
  }
}

export function speichern(a, speicher = globalThis.localStorage) {
  try {
    if (a) speicher?.setItem(AUFNAHME_KEY, JSON.stringify(a));
    else speicher?.removeItem(AUFNAHME_KEY);
  } catch {
    // Speicher voll: Strecke ausdünnen und erneut versuchen
    if (a) speicher?.setItem(AUFNAHME_KEY, JSON.stringify({ ...a, punkte: ausduennen(a.punkte, 2000) }));
  }
}
