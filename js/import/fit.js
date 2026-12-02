// FIT-Dateien lesen: das Format von Garmin, das auch Coros, Wahoo, Suunto, Polar und Zwift
// schreiben. Eigener, kleiner Leser nach der offenen FIT-Protokollbeschreibung; Nachrichten-
// und Feldnummern stimmen mit Garmins FIT-SDK-Profil (Profile.messages) überein.
//
// Was Formkurve daraus nimmt:
//   record (20)              Puls während eines Trainings            → hr
//   session (18)             das Training selbst                     → Training
//   monitoring (55)          Puls und Schritte über den Tag          → hr, steps
//   monitoring_hr_data (211) Ruhepuls                                → rhr
//   spo2_data (269)          Blutsauerstoff                          → spo2
//   sleep_level (275)        Schlafphasen                            → sleep
//   respiration_rate (297)   Atemfrequenz                            → resp
//   hrv_value (371)          HRV in der Nacht (5-Minuten-Werte, ms)  → hrv
//   hrv_status_summary (370) HRV-Nachtmittel                         → hrv (nur ohne Einzelwerte)
import { SLEEP } from '../data/normalize.js';
import { unzipSync } from '../vendor/fflate.js';
import { coarseKind } from '../model/sports.js';

/** FIT zählt Sekunden ab 31.12.1989 00:00 UTC. */
export const FIT_EPOCH = 631065600;
const fitMs = (s) => (FIT_EPOCH + s) * 1000;

// Basistypen: Größe, Lesen, ungültiger Wert
const BASE = {
  0x00: [1, 'u8', 0xff], 0x01: [1, 's8', 0x7f], 0x02: [1, 'u8', 0xff], 0x07: [1, 'str', null],
  0x0a: [1, 'u8', 0x00], 0x0d: [1, 'u8', null], 0x83: [2, 's16', 0x7fff], 0x84: [2, 'u16', 0xffff],
  0x85: [4, 's32', 0x7fffffff], 0x86: [4, 'u32', 0xffffffff], 0x88: [4, 'f32', null], 0x89: [8, 'f64', null],
  0x8b: [2, 'u16', 0x0000], 0x8c: [4, 'u32', 0x00000000], 0x8e: [8, 's64', null], 0x8f: [8, 'u64', null], 0x90: [8, 'u64', null],
};

function lesen(dv, o, art, le) {
  switch (art) {
    case 'u8': return dv.getUint8(o);
    case 's8': return dv.getInt8(o);
    case 'u16': return dv.getUint16(o, le);
    case 's16': return dv.getInt16(o, le);
    case 'u32': return dv.getUint32(o, le);
    case 's32': return dv.getInt32(o, le);
    case 'f32': return dv.getFloat32(o, le);
    case 'f64': return dv.getFloat64(o, le);
    default: return null; // 64-Bit-Ganzzahlen braucht Formkurve nicht
  }
}

/** Ist das eine FIT-Datei? */
export function istFit(bytes) {
  return bytes?.length > 12 && bytes[8] === 0x2e && bytes[9] === 0x46 && bytes[10] === 0x49 && bytes[11] === 0x54;
}

/**
 * Alle Datennachrichten einer FIT-Datei (auch aneinandergehängte), als
 * `{ num, f: { feldnummer: wert } }`. Ungültige Werte fehlen; Felder mit mehreren
 * Werten kommen als Array. Zeitstempel werden ergänzt (komprimiert und timestamp_16).
 */
export function decodeFit(bytes) {
  const out = [];
  let pos = 0;
  while (pos + 12 <= bytes.length && istFit(bytes.subarray(pos))) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset + pos, bytes.length - pos);
    const kopf = dv.getUint8(0);
    const datenLang = dv.getUint32(4, true);
    let o = kopf;
    const ende = kopf + datenLang;
    const defs = new Map();
    let letzterTs = null;
    while (o < ende && o < dv.byteLength) {
      const h = dv.getUint8(o++);
      let lokal;
      let tsKomprimiert = null;
      if (h & 0x80) {
        // Kompakter Zeitstempel: 5 Bit Versatz gegen den letzten vollen Zeitstempel
        lokal = (h >> 5) & 0x03;
        const versatz = h & 0x1f;
        if (letzterTs != null) {
          tsKomprimiert = letzterTs + ((versatz - (letzterTs & 0x1f)) & 0x1f);
          letzterTs = tsKomprimiert;
        }
      } else if (h & 0x40) {
        // Definition
        lokal = h & 0x0f;
        const entwickler = Boolean(h & 0x20);
        const le = dv.getUint8(o + 1) === 0;
        const num = dv.getUint16(o + 2, le);
        const n = dv.getUint8(o + 4);
        o += 5;
        const felder = [];
        for (let i = 0; i < n; i++, o += 3) felder.push({ nr: dv.getUint8(o), groesse: dv.getUint8(o + 1), basis: dv.getUint8(o + 2) });
        let dev = 0;
        if (entwickler) {
          const nd = dv.getUint8(o++);
          for (let i = 0; i < nd; i++, o += 3) dev += dv.getUint8(o + 1);
        }
        defs.set(lokal, { num, le, felder, dev });
        continue;
      } else {
        lokal = h & 0x0f;
      }
      const d = defs.get(lokal);
      if (!d) throw new Error('FIT-Datei beschädigt: Daten ohne Definition');
      const f = {};
      for (const fd of d.felder) {
        const [gr, art, ungueltig] = BASE[fd.basis] || [1, 'u8', null];
        if (art === 'str') {
          let s = '';
          for (let i = 0; i < fd.groesse; i++) {
            const c = dv.getUint8(o + i);
            if (!c) break;
            s += String.fromCharCode(c);
          }
          if (s) f[fd.nr] = s;
        } else if (fd.groesse === gr) {
          const v = lesen(dv, o, art, d.le);
          if (v != null && v !== ungueltig) f[fd.nr] = v;
        } else if (fd.groesse % gr === 0) {
          const arr = [];
          for (let i = 0; i < fd.groesse; i += gr) {
            const v = lesen(dv, o + i, art, d.le);
            if (v != null && v !== ungueltig) arr.push(v);
          }
          if (arr.length) f[fd.nr] = arr;
        }
        o += fd.groesse;
      }
      o += d.dev;
      if (f[253] != null) letzterTs = f[253];
      else if (tsKomprimiert != null) f[253] = tsKomprimiert;
      out.push({ num: d.num, f });
    }
    pos += ende + 2; // CRC
  }
  return out;
}

const SPORT = { 1: 'laufen', 2: 'radfahren', 5: 'schwimmen', 10: 'kraft', 11: 'gehen', 15: 'rudern', 17: 'wandern', 62: 'hiit', 6: 'basketball', 7: 'fussball', 8: 'tennis', 64: 'padel', 13: 'ski', 31: 'klettern', 47: 'kampfsport', 67: 'yoga', 4: 'crosstrainer', 25: 'golf' };
const STUFE = { 1: SLEEP.AWAKE, 2: SLEEP.CORE, 3: SLEEP.DEEP, 4: SLEEP.REM };

/**
 * Nachrichten in Messwerte und Trainings übersetzen, Format wie beim Apple-Health-Import.
 * `src` ist der Gerätename, sonst „Garmin“.
 */
export function fitToSamples(msgs, { src = null } = {}) {
  const samples = [];
  const workouts = [];
  const herst = msgs.find((m) => m.num === 0)?.f;
  const quelle = src || (herst?.[1] === 1 ? 'Garmin' : herst?.[1] === 294 ? 'Coros' : herst?.[1] === 32 ? 'Wahoo' : herst?.[1] === 23 ? 'Suunto' : herst?.[1] === 123 ? 'Polar' : 'FIT-Datei');
  const push = (type, t, v, e = t) => {
    if (Number.isFinite(t) && Number.isFinite(v)) samples.push({ type, t, e, v, src: quelle });
  };
  let letzterTs = null;
  const schritte = new Map(); // Aktivitätstyp → letzter Zählerstand (läuft je Tag hoch)
  const schlaf = [];
  let hrvEinzeln = false;
  for (const { num, f } of msgs) {
    if (f[253] != null) letzterTs = f[253];
    if (num === 20) {
      if (f[3] && f[253] != null) push('hr', fitMs(f[253]), f[3]);
    } else if (num === 55) {
      // timestamp_16: untere 16 Bit, gegen den letzten vollen Zeitstempel aufgelöst
      let ts = f[253];
      if (ts == null && f[26] != null && letzterTs != null) ts = letzterTs + ((f[26] - (letzterTs & 0xffff)) & 0xffff);
      if (ts == null) continue;
      if (f[27]) push('hr', fitMs(ts), f[27]);
      const typ = f[5];
      if (f[3] != null && (typ === 1 || typ === 6)) {
        // Zählerstand des Tages; der Zuwachs seit dem letzten Stand sind die neuen Schritte
        const alt = schritte.get(typ);
        const neu = f[3];
        const delta = alt == null ? 0 : neu >= alt ? neu - alt : neu;
        schritte.set(typ, neu);
        if (delta > 0 && delta < 20000) push('steps', fitMs(ts) - 60000, delta, fitMs(ts));
      }
    } else if (num === 211) {
      if (f[0] && f[253] != null) push('rhr', fitMs(f[253]), f[0]);
    } else if (num === 269) {
      if (f[0] && f[253] != null && f[0] >= 70 && f[0] <= 100) push('spo2', fitMs(f[253]), f[0]);
    } else if (num === 297) {
      if (f[0] != null && f[253] != null && f[0] > 0) push('resp', fitMs(f[253]), f[0] / 100);
    } else if (num === 371) {
      if (f[0] && f[253] != null) {
        hrvEinzeln = true;
        push('hrv', fitMs(f[253]), Math.round((f[0] / 128) * 10) / 10);
      }
    } else if (num === 275) {
      if (f[0] != null && f[253] != null) schlaf.push({ t: fitMs(f[253]), stufe: f[0] });
    } else if (num === 18) {
      const t0 = f[2] != null ? fitMs(f[2]) : null;
      const dauer = f[7] != null ? f[7] / 1000 : f[8] != null ? f[8] / 1000 : null;
      if (t0 == null || !dauer) continue;
      const sport = SPORT[f[5]] || 'andere';
      workouts.push({
        t: t0,
        e: t0 + dauer * 1000,
        src: quelle,
        sport,
        kind: coarseKind(sport),
        durMin: Math.round(dauer / 60),
        km: f[9] ? Math.round(f[9] / 100) / 1000 : null,
        kcal: f[11] ?? null,
        avgHr: f[16] ?? null,
        maxHr: f[17] ?? null,
      });
    }
  }
  // Nachtmittel nur, wenn es keine Einzelwerte gab – sonst stünde dieselbe Nacht doppelt da
  if (!hrvEinzeln) {
    for (const { num, f } of msgs) if (num === 370 && f[1] && f[253] != null) push('hrv', fitMs(f[253]), Math.round((f[1] / 128) * 10) / 10);
  }
  // Schlafphasen: jede Stufe gilt bis zur nächsten; die letzte endet mit der Datei (höchstens 1 h)
  schlaf.sort((a, b) => a.t - b.t);
  for (let i = 0; i < schlaf.length; i++) {
    const s = schlaf[i];
    const ende = schlaf[i + 1]?.t ?? s.t + 60000;
    const v = STUFE[s.stufe];
    if (v != null && ende > s.t && ende - s.t < 6 * 3600000) samples.push({ type: 'sleep', t: s.t, e: ende, v, src: quelle });
  }
  if (schlaf.length > 1) samples.push({ type: 'sleep', t: schlaf[0].t, e: schlaf[schlaf.length - 1].t, v: SLEEP.INBED, src: quelle });
  return { samples, workouts, quelle };
}

/** Eine oder mehrere Dateien (FIT oder ZIP voller FIT-Dateien) → Messwerte und Trainings. */
export function readFitFiles(dateien) {
  const samples = [];
  const workouts = [];
  const quellen = new Set();
  let n = 0;
  let fehler = 0;
  const eine = (bytes) => {
    try {
      const r = fitToSamples(decodeFit(bytes));
      samples.push(...r.samples);
      workouts.push(...r.workouts);
      quellen.add(r.quelle);
      n++;
    } catch {
      fehler++;
    }
  };
  for (const bytes of dateien) {
    if (istFit(bytes)) eine(bytes);
    else if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
      const inhalt = unzipSync(bytes, { filter: (d) => /\.fit$/i.test(d.name) || /\.zip$/i.test(d.name) });
      for (const [name, b] of Object.entries(inhalt)) {
        if (/\.zip$/i.test(name)) {
          for (const [, bb] of Object.entries(unzipSync(b, { filter: (d) => /\.fit$/i.test(d.name) }))) if (istFit(bb)) eine(bb);
        } else if (istFit(b)) eine(b);
      }
    }
  }
  return { samples, workouts, dateien: n, fehler, quellen: [...quellen] };
}
