// Ein simuliertes Helio Strap für Tests: beantwortet Anmeldung, Dienste, Uhr, Akku und Verlauf.
import * as B from '../../js/devices/zepp/b163.js';
import { aesEcbEncrypt } from '../../js/devices/zepp/aes.js';
import { crc32 } from '../../js/devices/zepp/crc32.js';
import * as P from '../../js/devices/zepp/protocol.js';

const h = P.fromHex;
export const AUTH = h('00 11 22 33 44 55 66 77 88 99 aa bb cc dd ee ff');
const STRAP_PRIV = Uint8Array.from({ length: 24 }, (_, i) => 0x81 + i);
const RND = h('f0 f1 f2 f3 f4 f5 f6 f7 f8 f9 fa fb fc fd fe ff');


export function simuliertesBand({ authKey = AUTH, daten = {} } = {}) {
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

