// Zepp-OS-Protokoll (Helio Strap): Testvektoren aus der offenen Beschreibung von OpenCircuit
// (docs/ZEPP_PROTOCOL.md, dort selbst konstruiert) und ein simuliertes Band für den ganzen Ablauf.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../js/devices/zepp/b163.js';
import { aesEcbEncrypt, aesEcbDecrypt } from '../js/devices/zepp/aes.js';
import { crc32 } from '../js/devices/zepp/crc32.js';
import * as P from '../js/devices/zepp/protocol.js';
import { ZeppSession, verbinden } from '../js/devices/zepp/session.js';
import { syncHelio } from '../js/devices/zepp/sync.js';
import { SLEEP } from '../js/data/normalize.js';

const h = P.fromHex;
const hx = P.hex;
const PHONE_PRIV = Uint8Array.from({ length: 24 }, (_, i) => i + 1);
const STRAP_PRIV = Uint8Array.from({ length: 24 }, (_, i) => 0x81 + i);
const AUTH = h('00 11 22 33 44 55 66 77 88 99 aa bb cc dd ee ff');
const RND = h('f0 f1 f2 f3 f4 f5 f6 f7 f8 f9 fa fb fc fd fe ff');
const SESS = h('8c 45 6e 06 23 92 2f ab 73 ce 01 a0 cd dd ee ff');

test('B-163: öffentliche Schlüssel und gemeinsames Geheimnis wie im Beispiel C', () => {
  const pub = B.oeffentlich(PHONE_PRIV);
  assert.equal(hx(pub.subarray(0, 24)), 'a1 e4 ad 02 c2 a4 4e a2 41 52 96 2c 14 0e a0 63 c6 9b 2e 5c 07 00 00 00');
  assert.equal(hx(pub.subarray(24)), 'cd 50 73 a0 6d 67 b7 8a 3b c5 f5 19 ab 85 fb 9c f5 85 5d c8 01 00 00 00');
  const strapPub = B.oeffentlich(STRAP_PRIV);
  const s1 = B.gemeinsam(PHONE_PRIV, strapPub);
  assert.deepEqual(s1, B.gemeinsam(STRAP_PRIV, pub), 'beide Seiten rechnen dasselbe');
  assert.equal(hx(s1.subarray(0, 24)), '31 d2 33 29 56 1a c3 f2 8c 54 4c 35 67 c7 49 dc fb 57 ab 1b 01 00 00 00');
  const { sessionKey, seq } = P.sessionFrom(s1, AUTH);
  assert.deepEqual(sessionKey, SESS);
  assert.equal(seq, 0x2933d231);
  assert.throws(() => B.gemeinsam(PHONE_PRIV, new Uint8Array(48).fill(1)), /Kurve/);
});

test('AES-128-ECB nach FIPS-197 und die Anmeldenachricht', () => {
  const k = h('00 01 02 03 04 05 06 07 08 09 0a 0b 0c 0d 0e 0f');
  const c = aesEcbEncrypt(k, h('00 11 22 33 44 55 66 77 88 99 aa bb cc dd ee ff'));
  assert.equal(hx(c), '69 c4 e0 d8 6a 7b 04 30 d8 cd b7 80 70 b4 c5 5a');
  assert.equal(hx(aesEcbDecrypt(k, c)), '00 11 22 33 44 55 66 77 88 99 aa bb cc dd ee ff');
  const fin = P.encodeMessage(P.EP.auth, P.authFinish(AUTH, SESS, RND), { handle: 2, nutzlast: 244 });
  assert.equal(fin.length, 1);
  assert.equal(hx(fin[0]), '03 07 00 02 00 21 00 00 00 82 00 05 e8 55 41 bb 23 2f 07 09 90 89 75 3d 86 c0 dd f0 e0 f4 c3 cc 1c 86 76 7b dd 16 70 a2 1d 60 d5 4f');
});

test('Rahmen: Klartext in vier Stücken (Beispiel A) und verschlüsselt (Beispiel B)', () => {
  const pub = B.oeffentlich(PHONE_PRIV);
  const a = P.encodeMessage(P.EP.auth, P.authStart(pub), { handle: 1, nutzlast: 20 });
  assert.deepEqual(a.map(hx), [
    '03 01 00 01 00 34 00 00 00 82 00 04 02 00 02 a1 e4 ad 02 c2',
    '03 00 00 01 01 a4 4e a2 41 52 96 2c 14 0e a0 63 c6 9b 2e 5c',
    '03 00 00 01 02 07 00 00 00 cd 50 73 a0 6d 67 b7 8a 3b c5 f5',
    '03 06 00 01 03 19 ab 85 fb 9c f5 85 5d c8 01 00 00 00',
  ]);
  const b = P.encodeMessage(P.EP.activityFetch, h('01 01 ea 07 09 1e 0c 00 00 08'), { handle: 3, nutzlast: 20, encrypted: true, sessionKey: SESS, seq: 0x2933d231 });
  assert.deepEqual(b.map(hx), [
    '03 09 00 03 00 0a 00 00 00 4b 00 f9 54 ea 42 20 6c b5 96 23',
    '03 08 00 03 01 e5 3d c0 11 39 f3 ea e7 6b 3a b5 34 16 39 ae',
    '03 0e 00 03 02 d3 4b de 6d 1c 3b 34 37',
  ]);
  // Rückweg: zusammensetzen und entschlüsseln, mit Quittung
  const dec = new P.ChunkDecoder();
  let m = null;
  for (const s of b) m = dec.push(s, { sessionKey: SESS }) || m;
  assert.equal(hx(m.payload), '01 01 ea 07 09 1e 0c 00 00 08');
  assert.equal(m.endpoint, 0x4b);
  assert.equal(hx(m.ack), '04 00 03 01 02');
  assert.equal(crc32(h('01 01 ea 07 09 1e 0c 00 00 08 31 d2 33 29')), 0x9530d05f);
});

test('Schlüssel aus Text: nur 32 Hex-Ziffern', () => {
  assert.deepEqual(P.parseAuthKey(' 0x00112233445566778899AABBCCDDEEFF '), AUTH);
  assert.equal(P.parseAuthKey('00112233'), null);
  assert.equal(P.parseAuthKey('zz112233445566778899aabbccddeeff'), null);
});

test('Uhrzeit und Zeitstempel (Beispiel aus §5.1, Mitteleuropa im Sommer)', () => {
  const d = new Date(2026, 8, 30, 12, 34, 56, 0);
  assert.equal(hx(P.setTimePayload(d)), '05 ea 07 09 1e 0c 22 38 03 00 08 08');
  assert.equal(hx(P.fetchStart(P.FETCH.hrv, new Date(2026, 8, 29, 0, 0))), '01 49 ea 07 09 1d 00 00 00 08');
  // Startantwort mit eigenem Abstand des Bandes (−04:00) wird richtig umgerechnet
  assert.equal(P.readStamp8(h('ea 07 09 1e 0b 37 00 f0')), Date.UTC(2026, 8, 30, 15, 55));
});

test('Verlauf: HRV aus Beispiel D, Aktivität je Minute, eine Nacht mit Phasen', () => {
  const start = P.parseFetchStartReply(h('10 01 01 0c 00 00 00 ea 07 09 1d 00 05 00 08 00'));
  assert.equal(start.length, 12);
  const hrv = P.decodeRecords(P.FETCH.hrv, h('8c e4 ba 6a 08 2a b8 e5 ba 6a 08 39'), { start: start.start });
  assert.deepEqual(hrv.map((x) => [x.type, x.t / 1000, x.v]), [['hrv', 1790633100, 42], ['hrv', 1790633400, 57]]);
  assert.equal(crc32(h('8c e4 ba 6a 08 2a b8 e5 ba 6a 08 39')), 0xd7bb6239);

  const t0 = Date.UTC(2026, 8, 30, 10, 0);
  const akt = P.decodeRecords(P.FETCH.activity, h('01 10 0c 48 00 00 00 00  01 10 ff ff 00 00 00 00  01 10 00 00 00 00 00 00'), { start: t0 });
  assert.deepEqual(akt.map((x) => [x.type, (x.t - t0) / 60000, x.v]), [['steps', 0, 12], ['hr', 0, 72]], 'ff und 00 sind keine Werte');

  // Synthetische Nacht aus §6.6: 23:00–07:00, leicht, tief, REM, leicht
  const r = new Uint8Array(594);
  const mitternacht = Date.UTC(2026, 8, 30, 22) / 1000; // lokale Mitternacht als Unix-Sekunden
  new DataView(r.buffer).setUint32(4, mitternacht, true);
  const dvw = new DataView(r.buffer);
  dvw.setUint16(0x0a, 1380, true);
  dvw.setUint16(0x0c, 1860, true);
  r[0x54] = 4;
  [[1380, 1499, 4], [1500, 1559, 5], [1560, 1619, 8], [1620, 1859, 4]].forEach(([a, b, s], k) => {
    dvw.setUint16(0x56 + 5 * k, a, true);
    dvw.setUint16(0x58 + 5 * k, b, true);
    r[0x5a + 5 * k] = s;
  });
  const nacht = P.decodeSleepSession(r);
  assert.equal(nacht[0].v, SLEEP.INBED);
  assert.equal((nacht[0].e - nacht[0].t) / 60000, 480);
  assert.deepEqual(nacht.slice(1).map((x) => [x.v, (x.e - x.t) / 60000]), [[SLEEP.CORE, 120], [SLEEP.DEEP, 60], [SLEEP.REM, 60], [SLEEP.CORE, 240]]);
  assert.equal(nacht[1].e, nacht[2].t, 'keine Lücke zwischen den Phasen');
});

// --- Ein simuliertes Band ---------------------------------------------------------------

function simuliertesBand({ authKey = AUTH, daten = {} } = {}) {
  const abos = new Map();
  const dec = new P.ChunkDecoder();
  let sess = null;
  let seq = 0;
  let handle = 0x40;
  let random = null;
  let fetch = null;
  const log = [];
  const melden = (uuid, b) => abos.get(uuid)?.(b);
  const senden = (ep, payload, enc = false) => {
    handle = (handle + 1) & 0xff;
    for (const s of P.encodeMessage(ep, payload, { handle, nutzlast: 20, encrypted: enc, sessionKey: sess, seq })) melden(P.UUID.chunkedRead, s);
    if (enc) seq++;
  };
  const services = [[0x0000, 0], [0x0082, 0], [0x0047, 0], [0x0029, 0], [0x000a, 1], [0x001d, 0], [0x004b, 0]];
  return {
    log,
    nutzlast: 20,
    async subscribe(uuid, cb) { abos.set(uuid, cb); },
    async disconnect() {},
    async write(uuid, bytes) {
      queueMicrotask(() => {
        if (uuid === P.UUID.chunkedWrite) {
          const m = dec.push(bytes, { sessionKey: sess });
          if (!m) return;
          log.push([m.endpoint, P.hex(m.payload.subarray(0, 2))]);
          const p = m.payload;
          if (m.endpoint === P.EP.auth && p[0] === 0x04) {
            const shared = B.gemeinsam(STRAP_PRIV, p.subarray(4, 52));
            ({ sessionKey: sess, seq } = P.sessionFrom(shared, authKey));
            random = RND;
            senden(P.EP.auth, Uint8Array.of(0x10, 0x04, 0x01, ...random, ...B.oeffentlich(STRAP_PRIV)));
          } else if (m.endpoint === P.EP.auth && p[0] === 0x05) {
            const ok = P.hex(p.subarray(1, 17)) === P.hex(aesEcbEncrypt(authKey, random));
            senden(P.EP.auth, Uint8Array.of(0x10, 0x05, ok ? 0x01 : 0x25));
          } else if (m.endpoint === P.EP.services) {
            senden(0, Uint8Array.of(0x04, services.length, 0, ...services.flatMap(([e, f]) => [e & 0xff, e >> 8, f])));
          } else if (m.endpoint === P.EP.time) {
            senden(P.EP.time, Uint8Array.of(0x06, 0x01));
          } else if (m.endpoint === P.EP.battery) {
            senden(P.EP.battery, Uint8Array.of(0x04, 0x0f, 87, 0, ...new Array(17).fill(0)));
          }
        } else if (uuid === P.UUID.activityControl) {
          log.push(['0004', P.hex(bytes)]);
          if (bytes[0] === 0x01) {
            const typ = bytes[1];
            const d = daten[typ];
            fetch = d && !fetch?.geliefert?.[typ] ? { typ, d } : null;
            const len = fetch ? (typ === P.FETCH.activity ? d.bytes.length / 8 : d.bytes.length) : 0;
            const lenB = [len & 0xff, (len >> 8) & 0xff, 0, 0];
            melden(P.UUID.activityControl, Uint8Array.of(0x10, 0x01, 0x01, ...lenB, ...(fetch ? P.stamp8(new Date(d.start)) : new Uint8Array(8)), 0));
          } else if (bytes[0] === 0x02 && fetch) {
            const b = fetch.d.bytes;
            let z = 0;
            for (let i = 0; i < b.length; i += 19) melden(P.UUID.activityData, Uint8Array.of(z++ & 0xff, ...b.subarray(i, i + 19)));
            const c = crc32(b);
            melden(P.UUID.activityControl, Uint8Array.of(0x10, 0x02, 0x01, c & 0xff, (c >>> 8) & 0xff, (c >>> 16) & 0xff, c >>> 24));
            daten[fetch.typ] = null; // einmal liefern, dann leer
          } else if (bytes[0] === 0x03) {
            melden(P.UUID.activityControl, Uint8Array.of(0x10, 0x03, 0x01));
          }
        }
      });
    },
  };
}

test('Simuliertes Band: anmelden, Uhr, Akku, Verlauf holen und speichern', async () => {
  const start = new Date(2026, 9, 1, 8, 0).getTime();
  const akt = new Uint8Array(8 * 30);
  for (let i = 0; i < 30; i++) akt.set([1, 20, 50, 80 + (i % 5), 0, 0, 0, 0], i * 8);
  const hrv = h('8c e4 ba 6a 08 2a b8 e5 ba 6a 08 39');
  const band = simuliertesBand({ daten: { [P.FETCH.activity]: { bytes: akt, start }, [P.FETCH.hrv]: { bytes: hrv, start } } });
  const { session, akku } = await verbinden(band, AUTH);
  assert.equal(akku.prozent, 87);
  assert.ok(session.angemeldet);
  assert.ok(band.log.some(([ep]) => ep === P.EP.time), 'Uhr gestellt');
  const gespeichert = [];
  const { zustand, ergebnis } = await syncHelio(session, { speichern: async (s) => gespeichert.push(...s), jetzt: start + 86400000 });
  const typen = new Set(gespeichert.map((x) => x.type));
  assert.ok(typen.has('hr') && typen.has('steps') && typen.has('hrv'));
  assert.equal(gespeichert.filter((x) => x.type === 'hr').length, 30);
  assert.ok(ergebnis.every((e) => e.ok), JSON.stringify(ergebnis));
  assert.equal(zustand.cursor[P.FETCH.activity], start + 30 * 60000, 'weiter ab letzter Minute + 1');
  // Standard: Daten bleiben auf dem Band (Quittung 03 09)
  assert.ok(band.log.filter(([k, v]) => k === '0004' && v.startsWith('03')).every(([, v]) => v === '03 09'));
});

test('Simuliertes Band: falscher Schlüssel ist ein klarer Fehler', async () => {
  const band = simuliertesBand({ authKey: h('ff 11 22 33 44 55 66 77 88 99 aa bb cc dd ee 00') });
  const s = new ZeppSession(band);
  await s.oeffnen();
  await assert.rejects(s.anmelden(AUTH), (e) => e.code === 'schluessel');
});
