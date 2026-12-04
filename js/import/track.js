// GPX- und TCX-Dateien: das Austauschformat fast aller Sport-Apps (Strava, Komoot, Polar Flow,
// Suunto, Runtastic/adidas, Nike Run Club, Garmin Connect, Wahoo). Daraus werden ein Training
// (Sportart, Beginn, Dauer, Strecke, kcal, Ø/Max-Puls) und die Pulswerte als Messwerte.
// Bewusst ohne XML-Parser: so läuft es im Browser wie in den Tests unter Node.
import { coarseKind } from '../model/sports.js';

const SPORT = [
  [/run|lauf|jog/i, 'laufen'], [/bik|cycl|ride|rad|velo/i, 'radfahren'], [/swim|schwimm/i, 'schwimmen'],
  [/hik|wander/i, 'wandern'], [/walk|geh|spazier/i, 'gehen'], [/row|ruder/i, 'rudern'], [/ski/i, 'ski'],
  [/padel/i, 'padel'], [/tennis/i, 'tennis'], [/soccer|football|fußball|fussball/i, 'fussball'],
  [/strength|weight|kraft/i, 'kraft'], [/yoga/i, 'yoga'], [/climb|kletter/i, 'klettern'],
];
export const sportAus = (text) => SPORT.find(([re]) => re.test(String(text || '')))?.[1] || 'andere';

const alle = (xml, re) => [...xml.matchAll(re)];
const zahl = (s) => {
  const n = Number(String(s ?? '').trim());
  return Number.isFinite(n) ? n : null;
};

function km(a, b) {
  const R = 6371;
  const r = (x) => (x * Math.PI) / 180;
  const d = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(d)));
}

export const istTrack = (text) => /<gpx[\s>]/i.test(text) || /<TrainingCenterDatabase[\s>]/i.test(text);

/** Eine GPX- oder TCX-Datei als Text → { samples, workouts, quelle } oder null. */
export function readTrack(text, { dateiname = '' } = {}) {
  const tcx = /<TrainingCenterDatabase[\s>]/i.test(text);
  const quelle = (tcx ? /<Author[\s\S]*?<Name>([^<]+)<\/Name>/i.exec(text)?.[1] : /<gpx[^>]*creator="([^"]+)"/i.exec(text)?.[1])?.replace(/GPX$/i, '').trim() || 'GPX/TCX-Datei';
  const punkte = [];
  if (tcx) {
    for (const [, tp] of alle(text, /<Trackpoint>([\s\S]*?)<\/Trackpoint>/gi)) {
      const t = Date.parse(/<Time>([^<]+)<\/Time>/i.exec(tp)?.[1]);
      const hr = zahl(/<HeartRateBpm>\s*<Value>([^<]+)<\/Value>/i.exec(tp)?.[1]);
      const lat = zahl(/<LatitudeDegrees>([^<]+)</i.exec(tp)?.[1]);
      const lon = zahl(/<LongitudeDegrees>([^<]+)</i.exec(tp)?.[1]);
      if (Number.isFinite(t)) punkte.push({ t, hr, lat, lon });
    }
  } else {
    for (const [, attrs, inner] of alle(text, /<trkpt([^>]*)>([\s\S]*?)<\/trkpt>/gi)) {
      const t = Date.parse(/<time>([^<]+)<\/time>/i.exec(inner)?.[1]);
      const hr = zahl(/<(?:\w+:)?hr>([^<]+)<\/(?:\w+:)?hr>/i.exec(inner)?.[1]);
      const lat = zahl(/lat="([^"]+)"/i.exec(attrs)?.[1]);
      const lon = zahl(/lon="([^"]+)"/i.exec(attrs)?.[1]);
      if (Number.isFinite(t)) punkte.push({ t, hr, lat, lon });
    }
  }
  punkte.sort((a, b) => a.t - b.t);
  if (punkte.length < 2) return null;
  const t0 = punkte[0].t;
  const t1 = punkte[punkte.length - 1].t;
  let strecke = 0;
  for (let i = 1; i < punkte.length; i++) {
    const a = punkte[i - 1];
    const b = punkte[i];
    if (a.lat != null && b.lat != null) strecke += km(a, b);
  }
  // TCX nennt Zeit, Strecke und kcal je Runde – das ist genauer als das Nachrechnen
  let dauerS = (t1 - t0) / 1000;
  let kcal = null;
  if (tcx) {
    const laps = alle(text, /<Lap[\s\S]*?<\/Lap>/gi).map(([l]) => l);
    const sum = (re) => laps.reduce((s, l) => s + (zahl(re.exec(l)?.[1]) || 0), 0);
    const zeit = sum(/<TotalTimeSeconds>([^<]+)</i);
    // Die Rundenstrecke steht vor dem <Track>; dahinter folgen die Strecken der einzelnen Punkte
    const m = laps.reduce((s, l) => s + (zahl(/<DistanceMeters>([^<]+)</i.exec(l.split(/<Track>/i)[0])?.[1]) || 0), 0);
    if (zeit > 0) dauerS = zeit;
    if (m > 0) strecke = m / 1000;
    kcal = sum(/<Calories>([^<]+)</i) || null;
  }
  const art = tcx ? /<Activity[^>]*Sport="([^"]+)"/i.exec(text)?.[1] : /<trk>[\s\S]*?<type>([^<]+)<\/type>/i.exec(text)?.[1];
  const sport = sportAus(art || dateiname);
  const hrs = punkte.filter((p) => p.hr >= 30 && p.hr <= 230);
  // Höchstens ein Pulswert je 5 Sekunden: Uhren schreiben jede Sekunde, das bläht nur auf
  const samples = [];
  let letzt = -Infinity;
  for (const p of hrs) {
    if (p.t - letzt < 5000) continue;
    letzt = p.t;
    samples.push({ type: 'hr', t: p.t, e: p.t, v: p.hr, src: quelle });
  }
  const workouts = [{
    t: t0,
    e: t0 + dauerS * 1000,
    src: quelle,
    sport,
    kind: coarseKind(sport),
    durMin: Math.round(dauerS / 60),
    km: strecke > 0.05 ? Math.round(strecke * 1000) / 1000 : null,
    kcal,
    avgHr: hrs.length ? Math.round(hrs.reduce((s, p) => s + p.hr, 0) / hrs.length) : null,
    maxHr: hrs.length ? Math.max(...hrs.map((p) => p.hr)) : null,
  }];
  return { samples, workouts, quelle };
}
