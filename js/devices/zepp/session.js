// Eine Verbindung zum Helio Strap: anmelden, Uhr stellen, Verlauf holen, Puls live.
//
// Unabhängig davon, wer Bluetooth liefert. Gebraucht wird ein „Transport“ mit
//   write(uuid, bytes)          an ein Merkmal schreiben
//   subscribe(uuid, cb)         Benachrichtigungen abonnieren, cb(Uint8Array)
//   nutzlast                    Bytes je Schreibvorgang (ATT-MTU − 3), Standard 20
//   disconnect()
// Den liefern native-ble.js (iPhone, Android über Capacitor) und webTransport unten
// (Chrome mit Web Bluetooth – zum Ausprobieren am Rechner).
import { gemeinsam, neuerPrivaterSchluessel, oeffentlich } from './b163.js';
import { crc32 } from './crc32.js';
import {
  UUID, EP, DEFAULT_ENCRYPTED, ChunkDecoder, encodeMessage, authStart, parseAuthReply, sessionFrom, authFinish,
  parseAuthResult, parseServices, setTimePayload, fetchStart, FETCH_DATA, fetchAck, parseFetchStartReply, parseFetchDone,
  erwarteteBytes, laengeOk, decodeRecords, parseHrMeasurement, FETCH,
} from './protocol.js';

export class ZeppFehler extends Error {
  constructor(code, text) {
    super(text);
    this.code = code;
  }
}

const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/** Eine Warteschlange: wer auf eine Nachricht wartet, bekommt die nächste passende. */
class Postfach {
  constructor() {
    this.wartende = [];
  }

  liefern(x) {
    const i = this.wartende.findIndex((w) => w.passt(x));
    if (i < 0) return false;
    const [w] = this.wartende.splice(i, 1);
    clearTimeout(w.timer);
    w.resolve(x);
    return true;
  }

  warten(passt, ms, was) {
    return new Promise((resolve, reject) => {
      const w = { passt, resolve };
      w.timer = setTimeout(() => {
        this.wartende = this.wartende.filter((x) => x !== w);
        reject(new ZeppFehler('zeit', `Das Band antwortet nicht (${was})`));
      }, ms);
      this.wartende.push(w);
    });
  }

  abbrechen(fehler) {
    for (const w of this.wartende) clearTimeout(w.timer);
    this.wartende = [];
    void fehler;
  }
}

export class ZeppSession {
  constructor(transport, { log = () => {} } = {}) {
    this.t = transport;
    this.log = log;
    this.decoder = new ChunkDecoder();
    this.handle = 0;
    this.sessionKey = null;
    this.seq = 0;
    this.services = null;
    this.angemeldet = false;
    this.post = new Postfach(); // Nachrichten über Endpunkte
    this.steuer = new Postfach(); // Antworten auf …0004
    this.datenCb = null;
    this.hrCb = null;
    this.hrTimer = null;
  }

  /** Benachrichtigungen einschalten; vor allem anderen (§2). */
  async oeffnen() {
    await this.t.subscribe(UUID.chunkedRead, (b) => this.#stueck(b));
    // Quittungen des Bandes kommen auf …0016; wir brauchen sie nicht, abonnieren aber, damit nichts staut
    await this.t.subscribe(UUID.chunkedWrite, () => {}).catch(() => {});
  }

  #stueck(bytes) {
    const m = this.decoder.push(bytes, { sessionKey: this.sessionKey });
    if (!m) return;
    if (m.fehler) {
      this.log(`Nachricht verworfen: ${m.fehler}`);
      return;
    }
    if (m.ack) this.t.write(UUID.chunkedRead, m.ack).catch(() => {});
    // Verbindungs-Ping beantworten
    if (m.endpoint === EP.connection && m.payload[0] === 0x03) {
      this.senden(EP.connection, Uint8Array.of(0x04)).catch(() => {});
      return;
    }
    if (m.endpoint === EP.heartRate && m.payload[0] === 0x06) {
      this.log(m.payload[1] ? 'Band meldet: eingeschlafen' : 'Band meldet: aufgewacht');
    }
    this.post.liefern(m);
  }

  #verschluesselt(ep) {
    if (ep === EP.auth) return false;
    const v = this.services?.get(ep);
    return v == null ? DEFAULT_ENCRYPTED.has(ep) : v;
  }

  /** Eine Nachricht an einen Endpunkt schicken; verschlüsselt, wenn die Dienstliste es sagt. */
  async senden(ep, payload) {
    const enc = this.#verschluesselt(ep);
    if (enc && !this.angemeldet) throw new ZeppFehler('nicht-angemeldet', 'Erst anmelden');
    this.handle = (this.handle + 1) & 0xff;
    const stuecke = encodeMessage(ep, payload, {
      handle: this.handle, nutzlast: this.t.nutzlast || 20, encrypted: enc, sessionKey: this.sessionKey, seq: this.seq,
    });
    if (enc) this.seq = (this.seq + 1) >>> 0;
    for (const s of stuecke) await this.t.write(UUID.chunkedWrite, s);
  }

  antwort(ep, passt = () => true, ms = 8000, was = `Endpunkt ${ep}`) {
    return this.post.warten((m) => m.endpoint === ep && passt(m.payload), ms, was);
  }

  /**
   * Anmelden mit dem Schlüssel aus der Zepp-App (16 Byte). Falscher Schlüssel →
   * ZeppFehler('schluessel'). Danach gelten Sitzungsschlüssel und Folgenummer.
   */
  async anmelden(authKey) {
    this.handle = 0;
    this.seq = 0;
    this.sessionKey = null;
    this.angemeldet = false;
    const priv = neuerPrivaterSchluessel();
    const pub = oeffentlich(priv);
    const r1 = this.antwort(EP.auth, (p) => p[0] === 0x10 && p[1] === 0x04, 10000, 'Anmeldung');
    await this.senden(EP.auth, authStart(pub));
    const a = parseAuthReply((await r1).payload);
    if (!a?.ok) throw new ZeppFehler('anmeldung', `Das Band lehnt die Anmeldung ab (Status ${a?.status})`);
    const { sessionKey, seq } = sessionFrom(gemeinsam(priv, a.pub), authKey);
    this.sessionKey = sessionKey;
    this.seq = seq;
    const r2 = this.antwort(EP.auth, (p) => p[0] === 0x10 && p[1] === 0x05, 10000, 'Anmeldung');
    await this.senden(EP.auth, authFinish(authKey, sessionKey, a.random));
    const e = parseAuthResult((await r2).payload);
    if (e.falscherSchluessel) {
      throw new ZeppFehler('schluessel', 'Der Schlüssel passt nicht zu diesem Band. Er ändert sich, wenn das Band in der Zepp-App entkoppelt oder zurückgesetzt wird.');
    }
    if (!e.ok) throw new ZeppFehler('anmeldung', `Anmeldung fehlgeschlagen (Status ${e.status})`);
    this.angemeldet = true;
  }

  /** Dienstliste: welche Endpunkte es gibt und welche verschlüsselt sind (§5.2). */
  async dienste() {
    const r = this.antwort(EP.services, (p) => p[0] === 0x04);
    await this.senden(EP.services, Uint8Array.of(0x03));
    this.services = parseServices((await r).payload) || new Map();
    return this.services;
  }

  /** Uhr des Bandes stellen. Ohne Zepp-App macht das sonst niemand (§5.1). */
  async uhrStellen(jetzt = new Date()) {
    if (this.services && !this.services.has(EP.time)) return false;
    const r = this.antwort(EP.time, (p) => p[0] === 0x06, 5000, 'Uhr').catch(() => null);
    await this.senden(EP.time, setTimePayload(jetzt));
    return Boolean(await r);
  }

  /** Akkustand in Prozent und ob es lädt (§5.3). */
  async akku() {
    if (this.services && !this.services.has(EP.battery)) return null;
    const r = this.antwort(EP.battery, (p) => p[0] === 0x04, 5000, 'Akku').catch(() => null);
    await this.senden(EP.battery, Uint8Array.of(0x03));
    const m = await r;
    if (!m || m.payload.length < 4) return null;
    return { prozent: m.payload[2], laedt: m.payload[3] === 1 };
  }

  // --- Verlauf (§6, Weg A über …0004 / …0005) ---------------------------------------

  async #fetchKanal() {
    if (this.fetchOffen) return;
    await this.t.subscribe(UUID.activityControl, (b) => this.steuer.liefern(b));
    await this.t.subscribe(UUID.activityData, (b) => this.datenCb?.(b));
    this.fetchOffen = true;
  }

  #steuer(code, ms, was) {
    return this.steuer.warten((b) => b[0] === 0x10 && b[1] === code, ms, was);
  }

  /**
   * Eine Runde eines Typs. Liefert `{ samples, letzte, leer }` oder wirft.
   * Quittiert wird erst nach `speichern` und nur „behalten“, außer `loeschen` ist an
   * UND die Prüfsumme stimmte (§6.3).
   */
  async runde(type, seit, { speichern, loeschen = false } = {}) {
    await this.#fetchKanal();
    const startAntwort = this.#steuer(0x01, 10000, 'Verlauf');
    await this.t.write(UUID.activityControl, fetchStart(type, seit));
    const s = parseFetchStartReply(await startAntwort);
    if (!s?.ok) return { abgelehnt: true, samples: [] };
    if (s.length === 0) {
      const q = this.#steuer(0x03, 5000, 'Quittung').catch(() => null);
      await this.t.write(UUID.activityControl, fetchAck(true));
      await q;
      return { leer: true, samples: [] };
    }
    const soll = erwarteteBytes(type, s.length);
    const teile = [];
    let n = 0;
    let zaehler = 0;
    let luecke = false;
    this.datenCb = (b) => {
      if (!b.length) return;
      if (b[0] !== (zaehler & 0xff)) luecke = true;
      zaehler++;
      teile.push(b.slice(1));
      n += b.length - 1;
    };
    const fertig = this.#steuer(0x02, 60000 + soll * 5, 'Datenübertragung');
    await this.t.write(UUID.activityControl, FETCH_DATA);
    const done = parseFetchDone(await fertig);
    this.datenCb = null;
    const daten = new Uint8Array(n);
    let o = 0;
    for (const t of teile) {
      daten.set(t, o);
      o += t.length;
    }
    const crcOk = done?.crc == null ? null : crc32(daten) === done.crc;
    const gueltig = done?.ok && !luecke && n === soll && crcOk !== false && laengeOk(type, n);
    let samples = [];
    let gespeichert = false;
    if (gueltig) {
      samples = decodeRecords(type, daten, { start: s.start });
      if (speichern) {
        await speichern(samples, type);
        gespeichert = true;
      }
    }
    const q = this.#steuer(0x03, 5000, 'Quittung').catch(() => null);
    await this.t.write(UUID.activityControl, fetchAck(!(loeschen && gueltig && gespeichert && crcOk === true)));
    await q;
    if (!gueltig) throw new ZeppFehler('runde', `Übertragung unvollständig (${n} von ${soll} Byte${crcOk === false ? ', Prüfsumme falsch' : ''}${luecke ? ', Lücke' : ''})`);
    // Weiter ab dem letzten Datensatz + 1 Minute
    let letzte = null;
    if (type === FETCH.activity || type === FETCH.temperature) letzte = s.start + ((n / 8) - 1) * 60000;
    else if (type === FETCH.stress) letzte = s.start + (n - 1) * 60000;
    else for (const x of samples) letzte = Math.max(letzte ?? 0, x.e || x.t);
    return { samples, letzte, n };
  }

  /**
   * Alle Runden eines Typs ab `seit`, höchstens `maxRunden`. Fortschritt über `onRunde`.
   * Liefert den neuen Cursor (Zeitpunkt für das nächste Mal).
   */
  async holen(type, seit, { speichern, loeschen = false, maxRunden = 12, onRunde = () => {} } = {}) {
    let cursor = seit;
    let gesamt = 0;
    for (let i = 0; i < maxRunden; i++) {
      const r = await this.runde(type, new Date(cursor), { speichern, loeschen });
      if (r.abgelehnt || r.leer || !r.letzte) break;
      gesamt += r.samples.length;
      onRunde({ type, runde: i + 1, werte: gesamt });
      const next = r.letzte + 60000;
      if (next <= cursor + 1000 || next > Date.now()) {
        cursor = Math.min(next, Date.now());
        break;
      }
      cursor = next;
    }
    return { cursor, werte: gesamt };
  }

  // --- Puls live (§7.1) -------------------------------------------------------------

  async pulsStart(onHr) {
    this.hrCb = onHr;
    await this.t.subscribe(UUID.hrMeasurement, (b) => this.hrCb?.(parseHrMeasurement(b)));
    if (this.services && !this.services.has(EP.heartRate)) return;
    await this.senden(EP.heartRate, Uint8Array.of(0x04, 0x01));
    clearInterval(this.hrTimer);
    this.hrTimer = setInterval(() => this.senden(EP.heartRate, Uint8Array.of(0x04, 0x02)).catch(() => {}), 1000);
  }

  async pulsStopp() {
    clearInterval(this.hrTimer);
    this.hrTimer = null;
    this.hrCb = null;
    if (this.angemeldet) await this.senden(EP.heartRate, Uint8Array.of(0x04, 0x00)).catch(() => {});
  }

  async trennen() {
    await this.pulsStopp().catch(() => {});
    this.post.abbrechen();
    this.steuer.abbrechen();
    await this.t.disconnect?.();
  }
}

/** Standardreihenfolge beim Verbinden: anmelden, Dienste, Uhr, Akku (§5). */
export async function verbinden(transport, authKey, opts = {}) {
  const s = new ZeppSession(transport, opts);
  await s.oeffnen();
  await warte(300);
  await s.anmelden(authKey);
  await s.dienste();
  await s.uhrStellen().catch(() => false);
  const akku = await s.akku().catch(() => null);
  return { session: s, akku };
}

// --- Web Bluetooth (Chrome am Rechner, Android) --------------------------------------

export async function webTransport(nav = globalThis.navigator, { onDisconnect = null, deviceId = null } = {}) {
  if (!nav?.bluetooth) throw new ZeppFehler('kein-bluetooth', 'Dieser Browser kann kein Bluetooth');
  const bekannt = deviceId && nav.bluetooth.getDevices ? (await nav.bluetooth.getDevices().catch(() => [])).find((d) => d.id === deviceId) : null;
  const device = bekannt || await nav.bluetooth.requestDevice({
    filters: [{ namePrefix: 'Amazfit Helio' }],
    optionalServices: [0xfee0, 0xfee1, 0x180d, 0x180f, 0x180a],
  });
  if (onDisconnect) device.addEventListener('gattserverdisconnected', onDisconnect);
  const server = await device.gatt.connect();
  const chars = new Map();
  for (const svc of await server.getPrimaryServices()) {
    for (const c of await svc.getCharacteristics().catch(() => [])) chars.set(c.uuid, c);
  }
  const holen = (uuid) => {
    const c = chars.get(uuid);
    if (!c) throw new ZeppFehler('merkmal', `Merkmal ${uuid} fehlt`);
    return c;
  };
  return {
    name: device.name,
    deviceId: device.id,
    nutzlast: 20, // Chrome sagt die ausgehandelte MTU nicht; 20 ist immer sicher
    async write(uuid, bytes) {
      const c = holen(uuid);
      if (c.properties.writeWithoutResponse && c.writeValueWithoutResponse) await c.writeValueWithoutResponse(bytes);
      else await c.writeValue(bytes);
    },
    async subscribe(uuid, cb) {
      const c = holen(uuid);
      c.addEventListener('characteristicvaluechanged', (e) => {
        const v = e.target.value;
        cb(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      });
      await c.startNotifications();
    },
    async disconnect() {
      if (device.gatt.connected) device.gatt.disconnect();
    },
  };
}
