// Zepp OS („Huami 2021“): das Bluetooth-Protokoll der Amazfit-Geräte, hier für den
// Helio Strap. Reine Funktionen ohne Bluetooth: Rahmen bauen und lesen, verschlüsseln,
// Zeitstempel, Datensätze des Verlaufs. Die Verbindung selbst steht in session.js.
//
// Grundlage sind die Fakten aus der offenen Protokollbeschreibung von OpenCircuit
// (docs/ZEPP_PROTOCOL.md, am Helio Strap geprüft) und der Arbeit von Gadgetbridge.
// Der Code hier ist eigenständig geschrieben; übernommen sind nur Protokollfakten
// (UUIDs, Endpunkte, Byte-Layouts) und die Testvektoren der Beschreibung.
import { aesEcbEncrypt, aesEcbDecrypt } from './aes.js';
import { crc32 } from './crc32.js';
import { SLEEP } from '../../data/normalize.js';

export const HUAMI = (kurz) => `0000${kurz}-0000-3512-2118-0009af100700`;
export const UUID = {
  service: '0000fee0-0000-1000-8000-00805f9b34fb',
  chunkedWrite: HUAMI('0016'),
  chunkedRead: HUAMI('0017'),
  activityControl: HUAMI('0004'),
  activityData: HUAMI('0005'),
  hrService: '0000180d-0000-1000-8000-00805f9b34fb',
  hrMeasurement: '00002a37-0000-1000-8000-00805f9b34fb',
  battService: '0000180f-0000-1000-8000-00805f9b34fb',
  battLevel: '00002a19-0000-1000-8000-00805f9b34fb',
};

export const EP = {
  services: 0x0000,
  config: 0x000a,
  connection: 0x0015,
  heartRate: 0x001d,
  battery: 0x0029,
  deviceInfo: 0x0043,
  time: 0x0047,
  activityFetch: 0x004b,
  auth: 0x0082,
};

/** Welche Endpunkte ohne Dienstliste verschlüsselt sind; die Dienstliste des Bandes gewinnt. */
export const DEFAULT_ENCRYPTED = new Set([0x000a, 0x0015, 0x0017, 0x0018, 0x0019, 0x001a, 0x001e, 0x0029, 0x004b]);

/** Gerätenamen: „Amazfit Helio Strap“, optional mit vierstelligem Suffix. Auch der Ring spricht so. */
export const NAME_PREFIX = ['Amazfit Helio Strap', 'Amazfit Helio Ring'];
export const istHelio = (name) => /^Amazfit Helio (Strap|Ring)([ -]+[A-Z0-9]{4})?$/.test(String(name || '').trim());

// --- Kleinkram -------------------------------------------------------------------------

export const hex = (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join(' ');
export const fromHex = (s) => Uint8Array.from(String(s).trim().split(/\s+/).filter(Boolean).map((x) => parseInt(x, 16)));
const u16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const u32 = (v) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
const rd16 = (b, i) => b[i] | (b[i + 1] << 8);
const rd32 = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const i8 = (v) => (v > 127 ? v - 256 : v);
const cat = (...teile) => {
  const n = teile.reduce((s, t) => s + t.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const t of teile) {
    out.set(t, o);
    o += t.length;
  }
  return out;
};

/**
 * Schlüssel des Bandes aus Text: 32 Hex-Ziffern, optional mit 0x davor. Alles andere ist ein
 * Fehler – kein stiller Ersatzschlüssel wie bei älteren Werkzeugen.
 */
export function parseAuthKey(text) {
  const s = String(text || '').trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]{32}$/.test(s)) return null;
  return Uint8Array.from(s.match(/../g).map((x) => parseInt(x, 16)));
}

// --- Verschlüsselung (§3.3) ------------------------------------------------------------

/** Nachrichtenschlüssel: Sitzungsschlüssel, jedes Byte mit der Nachrichtennummer verknüpft. */
export const messageKey = (sessionKey, handle) => sessionKey.map((b) => b ^ handle);

/** Klartext → P ‖ Folgenummer ‖ CRC-32 ‖ Nullen auf 16, dann AES-ECB. */
export function encryptPayload(payload, { sessionKey, handle, seq }) {
  const ps = cat(payload, Uint8Array.from(u32(seq)));
  const pc = cat(ps, Uint8Array.from(u32(crc32(ps))));
  const lang = Math.ceil(pc.length / 16) * 16;
  const buf = new Uint8Array(lang);
  buf.set(pc);
  return aesEcbEncrypt(messageKey(sessionKey, handle), buf);
}

export function decryptPayload(cipher, { sessionKey, handle, length }) {
  const plain = aesEcbDecrypt(messageKey(sessionKey, handle), cipher);
  return plain.subarray(0, length);
}

// --- Rahmen (§3.1, §3.2) ---------------------------------------------------------------

/**
 * Eine Nachricht in Stücke zerlegen. `nutzlast` = Bytes, die je Schreibvorgang gehen
 * (ATT-MTU − 3). Liefert die Stücke als Uint8Array-Liste.
 */
export function encodeMessage(endpoint, payload, { handle, nutzlast = 20, encrypted = false, sessionKey = null, seq = 0 }) {
  const daten = encrypted ? encryptPayload(payload, { sessionKey, handle, seq }) : payload;
  const stuecke = [];
  let pos = 0;
  let count = 0;
  while (pos < daten.length || count === 0) {
    const erst = count === 0;
    const kopf = erst ? 11 : 5;
    const platz = Math.max(1, nutzlast - kopf);
    const teil = daten.subarray(pos, pos + platz);
    pos += teil.length;
    const letzt = pos >= daten.length;
    let flags = (erst ? 0x01 : 0) | (letzt ? 0x06 : 0) | (encrypted ? 0x08 : 0);
    const head = erst
      ? [0x03, flags, 0x00, handle & 0xff, count & 0xff, ...u32(payload.length), ...u16(endpoint)]
      : [0x03, flags, 0x00, handle & 0xff, count & 0xff];
    stuecke.push(cat(Uint8Array.from(head), teil));
    count++;
    flags = 0;
  }
  return stuecke;
}

/**
 * Stücke vom Band zu Nachrichten zusammensetzen. `push` liefert `{ endpoint, payload, ack }`,
 * sobald eine Nachricht vollständig ist; `ack` sind die Bytes, die als Quittung an …0017 gehen.
 * Ein neues erstes Stück verwirft eine halbe Nachricht (strenger als Gadgetbridge, §9).
 */
export class ChunkDecoder {
  constructor() {
    this.reset();
  }

  reset() {
    this.cur = null;
  }

  push(bytes, { sessionKey = null } = {}) {
    if (!bytes?.length || bytes[0] !== 0x03 || bytes.length < 5) return null;
    const flags = bytes[1];
    const handle = bytes[3];
    const count = bytes[4];
    const erst = flags & 0x01;
    const verschl = Boolean(flags & 0x08);
    if (erst) {
      if (bytes.length < 11) return null;
      this.cur = { handle, length: rd32(bytes, 5), endpoint: rd16(bytes, 9), verschl, teile: [bytes.subarray(11)], next: count + 1 };
    } else {
      if (!this.cur || this.cur.handle !== handle) return null;
      if (count !== (this.cur.next & 0xff)) {
        // Lücke: diese Nachricht ist verloren
        this.cur = null;
        return { fehler: 'lücke' };
      }
      this.cur.teile.push(bytes.subarray(5));
      this.cur.next++;
    }
    if (!(flags & 0x02)) return null;
    const m = this.cur;
    this.cur = null;
    let daten = cat(...m.teile);
    if (m.verschl) {
      if (!sessionKey) return { fehler: 'verschlüsselt ohne Schlüssel', endpoint: m.endpoint };
      const lang = Math.ceil((m.length + 8) / 16) * 16;
      daten = decryptPayload(daten.subarray(0, lang), { sessionKey, handle: m.handle, length: m.length });
    } else {
      daten = daten.subarray(0, m.length);
    }
    const ack = flags & 0x04 ? Uint8Array.of(0x04, 0x00, m.handle, 0x01, count) : null;
    return { endpoint: m.endpoint, payload: daten, ack, encrypted: m.verschl };
  }
}

// --- Anmeldung (§4) --------------------------------------------------------------------

/** Erste Nachricht der Anmeldung: 04 02 00 02 ‖ öffentlicher Schlüssel (48 Byte). */
export const authStart = (pub48) => cat(Uint8Array.of(0x04, 0x02, 0x00, 0x02), pub48);

/** Antwort auf 04: Zufall des Bandes und sein öffentlicher Schlüssel. */
export function parseAuthReply(p) {
  if (p[0] !== 0x10 || p[1] !== 0x04) return null;
  if (p[2] !== 0x01) return { ok: false, status: p[2] };
  if (p.length < 67) return { ok: false, status: 'kurz' };
  return { ok: true, random: p.slice(3, 19), pub: p.slice(19, 67) };
}

/** Sitzungsschlüssel und Startwert der Folgenummer aus dem gemeinsamen Geheimnis. */
export function sessionFrom(shared48, authKey) {
  const sessionKey = new Uint8Array(16);
  for (let i = 0; i < 16; i++) sessionKey[i] = shared48[8 + i] ^ authKey[i];
  return { sessionKey, seq: rd32(shared48, 0) };
}

/** Zweite Nachricht: 05 ‖ AES(Schlüssel des Bandes, Zufall) ‖ AES(Sitzungsschlüssel, Zufall). */
export const authFinish = (authKey, sessionKey, random) => cat(Uint8Array.of(0x05), aesEcbEncrypt(authKey, random), aesEcbEncrypt(sessionKey, random));

/** 10 05 01 = angemeldet, 10 05 25 = falscher Schlüssel. */
export function parseAuthResult(p) {
  if (p[0] !== 0x10 || p[1] !== 0x05) return null;
  return { ok: p[2] === 0x01, falscherSchluessel: p[2] === 0x25, status: p[2] };
}

// --- Dienstliste (§5.2) ----------------------------------------------------------------

export function parseServices(p) {
  if (p[0] !== 0x04) return null;
  const n = rd16(p, 1);
  const out = new Map();
  for (let i = 0; i < n && 3 + i * 3 + 2 < p.length; i++) {
    const o = 3 + i * 3;
    const flag = p[o + 2];
    out.set(rd16(p, o), flag === 1 ? true : flag === 0 ? false : null);
  }
  return out;
}

// --- Zeit (§5.1, §6.2) -----------------------------------------------------------------

/** Abstand zu UTC in Viertelstunden, einschließlich Sommerzeit. */
const viertel = (d) => Math.round(-d.getTimezoneOffset() / 15);

/** 8-Byte-Zeitstempel: Jahr, Monat, Tag, Stunde, Minute (lokal), Sekunde, Abstand in ¼ h. */
export function stamp8(d, { sekunden = false } = {}) {
  return Uint8Array.of(...u16(d.getFullYear()), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), sekunden ? d.getSeconds() : 0, viertel(d) & 0xff);
}

/** Zurück in Millisekunden – mit dem Abstand, den das Band mitschickt, nicht dem des Telefons. */
export function readStamp8(b, i = 0) {
  const jahr = rd16(b, i);
  if (!jahr) return null;
  const lokal = Date.UTC(jahr, b[i + 2] - 1, b[i + 3], b[i + 4], b[i + 5], b[i + 6]);
  return lokal - i8(b[i + 7]) * 15 * 60000;
}

/** Uhr stellen: 05, Jahr … Sekunde, Wochentag (So = 0), 1/256 s, Sommerzeit-Flag, Abstand. */
export function setTimePayload(d) {
  const jan = new Date(d.getFullYear(), 0, 1).getTimezoneOffset();
  const jul = new Date(d.getFullYear(), 6, 1).getTimezoneOffset();
  const sommer = d.getTimezoneOffset() < Math.max(jan, jul);
  return Uint8Array.of(0x05, ...u16(d.getFullYear()), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(),
    d.getDay(), Math.floor((d.getMilliseconds() / 1000) * 256), sommer ? 0x08 : 0x00, viertel(d) & 0xff);
}

// --- Verlauf holen (§6) ----------------------------------------------------------------

export const FETCH = {
  activity: 0x01,
  stress: 0x13,
  spo2: 0x25,
  temperature: 0x2e,
  resp: 0x38,
  rhr: 0x3a,
  sleep: 0x48,
  hrv: 0x49,
};
export const FETCH_LABEL = {
  [FETCH.activity]: 'Puls und Schritte je Minute',
  [FETCH.stress]: 'Stress',
  [FETCH.spo2]: 'Blutsauerstoff',
  [FETCH.temperature]: 'Hauttemperatur',
  [FETCH.resp]: 'Atemfrequenz im Schlaf',
  [FETCH.rhr]: 'Ruhepuls',
  [FETCH.sleep]: 'Schlafphasen',
  [FETCH.hrv]: 'HRV',
};

export const fetchStart = (type, since) => cat(Uint8Array.of(0x01, type), stamp8(since));
export const FETCH_DATA = Uint8Array.of(0x02);
/** Quittung: 09 = behalten (Standard, zerstört nichts), 01 = gespeichert, das Band bietet es nicht mehr an. */
export const fetchAck = (behalten = true) => Uint8Array.of(0x03, behalten ? 0x09 : 0x01);

export function parseFetchStartReply(p) {
  if (p[0] !== 0x10 || p[1] !== 0x01) return null;
  if (p[2] !== 0x01) return { ok: false, status: p[2] };
  if (p.length < 15) return { ok: false, status: 'kurz' };
  return { ok: true, length: rd32(p, 3), start: readStamp8(p, 7) };
}

export function parseFetchDone(p) {
  if (p[0] !== 0x10 || p[1] !== 0x02) return null;
  return { ok: p[2] === 0x01, crc: p.length >= 7 ? rd32(p, 3) : null };
}

/** Erwartete Datenbytes: Aktivität zählt Datensätze zu 8 Byte, alles andere Bytes (§6.5). */
export const erwarteteBytes = (type, length) => (type === FETCH.activity ? length * 8 : length);

/** Prüfung der Länge vor dem Lesen; ein Verstoß verwirft die Runde. */
export function laengeOk(type, n) {
  switch (type) {
    case FETCH.activity: return n % 8 === 0;
    case FETCH.temperature:
    case FETCH.resp: return n % 8 === 0;
    case FETCH.rhr:
    case FETCH.hrv: return n % 6 === 0;
    case FETCH.spo2: return n === 0 || (n - 1) % 65 === 0;
    case FETCH.sleep: return n % 594 === 0;
    default: return true;
  }
}

/**
 * Datensätze einer Runde in Messwerte im Format von Formkurve übersetzen:
 * `{ type, t, e, v, src }`, wie sie auch der Apple-Health-Import liefert.
 * `start` ist der Zeitpunkt aus der Startantwort (für Typen mit einem Datensatz je Minute).
 */
export function decodeRecords(type, d, { start, src = 'Helio Strap' } = {}) {
  const out = [];
  const MIN = 60000;
  const plausibel = (t) => Number.isFinite(t) && t > Date.UTC(2020, 0, 1) && t < Date.now() + 36e5;
  const push = (typ, t, v, e = t) => {
    if (plausibel(t) && Number.isFinite(v)) out.push({ type: typ, t, e, v, src });
  };
  if (type === FETCH.activity) {
    for (let i = 0; i + 8 <= d.length; i += 8) {
      const t = start + (i / 8) * MIN;
      const steps = d[i + 2];
      const hr = d[i + 3];
      // ff heißt „kein Wert“ (Laden, nicht getragen) – nie 255 Schritte
      if (steps !== 0xff && steps > 0) push('steps', t, steps, t + MIN);
      if (hr !== 0xff && hr !== 0 && hr >= 30 && hr <= 230) push('hr', t, hr);
    }
  } else if (type === FETCH.temperature) {
    for (let i = 0; i + 8 <= d.length; i += 8) {
      const raw = (d[i + 2] | (d[i + 3] << 8)) << 16 >> 16;
      const c = raw / 100;
      if (raw !== 0x7fff && raw !== -0x8000 && c >= 20 && c <= 45) push('wtemp', start + (i / 8) * MIN, c);
    }
  } else if (type === FETCH.hrv) {
    for (let i = 0; i + 6 <= d.length; i += 6) {
      const v = d[i + 5];
      if (v >= 5) push('hrv', rd32(d, i) * 1000, v);
    }
  } else if (type === FETCH.rhr) {
    for (let i = 0; i + 6 <= d.length; i += 6) {
      const v = d[i + 5];
      if (v >= 25 && v <= 150) push('rhr', rd32(d, i) * 1000, v);
    }
  } else if (type === FETCH.resp) {
    for (let i = 0; i + 8 <= d.length; i += 8) {
      const v = d[i + 5];
      if (v >= 4 && v <= 40) push('resp', rd32(d, i) * 1000, v);
    }
  } else if (type === FETCH.spo2) {
    if (d.length && d[0] === 0x02) {
      for (let i = 1; i + 65 <= d.length; i += 65) {
        const v = d[i + 4] & 0x7f;
        if (v >= 70 && v <= 100) push('spo2', rd32(d, i) * 1000, v);
      }
    }
  } else if (type === FETCH.sleep) {
    for (let i = 0; i + 594 <= d.length; i += 594) out.push(...decodeSleepSession(d.subarray(i, i + 594), src));
  }
  return out;
}

const STUFE = { 0x04: SLEEP.CORE, 0x05: SLEEP.DEEP, 0x07: SLEEP.AWAKE, 0x08: SLEEP.REM };

/** Eine Nacht (594 Byte): Phasen als Schlafwerte wie aus Apple Health, dazu „im Bett“. */
export function decodeSleepSession(r, src = 'Helio Strap') {
  const mitternacht = rd32(r, 4) * 1000;
  const basis = mitternacht - 86400000;
  const zuT = (min) => basis + min * 60000;
  const n = r[0x54];
  if (!n || !mitternacht) return [];
  const out = [];
  const von = rd16(r, 0x0a);
  const bis = rd16(r, 0x0c);
  if (bis > von) out.push({ type: 'sleep', t: zuT(von), e: zuT(bis), v: SLEEP.INBED, src });
  for (let k = 0; k < n && 0x56 + 5 * k + 5 <= 0x24a; k++) {
    const o = 0x56 + 5 * k;
    const a = rd16(r, o);
    const b = rd16(r, o + 2);
    // Endminute zählt mit: die Phase endet eine Minute nach ihrem Endwert (§6.6)
    if (b >= a) out.push({ type: 'sleep', t: zuT(a), e: zuT(b + 1), v: STUFE[r[o + 4]] ?? SLEEP.ASLEEP, src });
  }
  return out;
}

/** Pulsmessung nach dem Bluetooth-Standard (0x2A37), auch mit RR-Abständen. */
export function parseHrMeasurement(b) {
  const flags = b[0];
  let i = 1;
  const bpm = flags & 1 ? rd16(b, i) : b[i];
  i += flags & 1 ? 2 : 1;
  if (flags & 0x08) i += 2;
  const rr = [];
  if (flags & 0x10) for (; i + 1 < b.length; i += 2) rr.push((rd16(b, i) / 1024) * 1000);
  return { bpm, rr };
}
