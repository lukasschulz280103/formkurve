// AES-128 im ECB-Modus, ohne Padding: jeder 16-Byte-Block für sich. So verlangt es das
// Zepp-OS-Protokoll. WebCrypto bietet kein ECB, und ein synchroner Block ist hier ohnehin
// handlicher. Eigene Umsetzung nach FIPS-197.

const SBOX = new Uint8Array(256);
const INV = new Uint8Array(256);
(() => {
  // S-Box aus dem multiplikativen Inversen in GF(2^8) und der affinen Abbildung
  let p = 1;
  let q = 1;
  do {
    p ^= (p << 1) ^ (p & 0x80 ? 0x1b : 0);
    p &= 0xff;
    q ^= q << 1;
    q ^= q << 2;
    q ^= q << 4;
    q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    SBOX[p] = (x ^ 0x63) & 0xff;
  } while (p !== 1);
  SBOX[0] = 0x63;
  for (let i = 0; i < 256; i++) INV[SBOX[i]] = i;
})();

const xt = (a) => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
const mul = (a, b) => {
  let r = 0;
  while (b) {
    if (b & 1) r ^= a;
    a = xt(a);
    b >>= 1;
  }
  return r;
};

/** Rundenschlüssel: 11 × 16 Byte. */
export function expandKey(key) {
  if (key.length !== 16) throw new Error('AES-128 braucht 16 Byte Schlüssel');
  const w = new Uint8Array(176);
  w.set(key);
  let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) {
      t = Uint8Array.of(SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]);
      rcon = xt(rcon);
    }
    for (let j = 0; j < 4; j++) w[i + j] = w[i - 16 + j] ^ t[j];
  }
  return w;
}

function encBlock(w, b) {
  const s = Uint8Array.from(b);
  for (let i = 0; i < 16; i++) s[i] ^= w[i];
  for (let r = 1; r <= 10; r++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    // ShiftRows (spaltenweise Ablage: s[c*4 + r])
    const t = s.slice();
    for (let c = 0; c < 4; c++) for (let z = 0; z < 4; z++) s[c * 4 + z] = t[((c + z) % 4) * 4 + z];
    if (r < 10) {
      for (let c = 0; c < 4; c++) {
        const [a0, a1, a2, a3] = s.subarray(c * 4, c * 4 + 4);
        s[c * 4] = xt(a0) ^ xt(a1) ^ a1 ^ a2 ^ a3;
        s[c * 4 + 1] = a0 ^ xt(a1) ^ xt(a2) ^ a2 ^ a3;
        s[c * 4 + 2] = a0 ^ a1 ^ xt(a2) ^ xt(a3) ^ a3;
        s[c * 4 + 3] = xt(a0) ^ a0 ^ a1 ^ a2 ^ xt(a3);
      }
    }
    for (let i = 0; i < 16; i++) s[i] ^= w[r * 16 + i];
  }
  return s;
}

function decBlock(w, b) {
  const s = Uint8Array.from(b);
  for (let i = 0; i < 16; i++) s[i] ^= w[160 + i];
  for (let r = 9; r >= 0; r--) {
    const t = s.slice();
    for (let c = 0; c < 4; c++) for (let z = 0; z < 4; z++) s[((c + z) % 4) * 4 + z] = t[c * 4 + z];
    for (let i = 0; i < 16; i++) s[i] = INV[s[i]];
    for (let i = 0; i < 16; i++) s[i] ^= w[r * 16 + i];
    if (r > 0) {
      for (let c = 0; c < 4; c++) {
        const [a0, a1, a2, a3] = s.subarray(c * 4, c * 4 + 4);
        s[c * 4] = mul(a0, 14) ^ mul(a1, 11) ^ mul(a2, 13) ^ mul(a3, 9);
        s[c * 4 + 1] = mul(a0, 9) ^ mul(a1, 14) ^ mul(a2, 11) ^ mul(a3, 13);
        s[c * 4 + 2] = mul(a0, 13) ^ mul(a1, 9) ^ mul(a2, 14) ^ mul(a3, 11);
        s[c * 4 + 3] = mul(a0, 11) ^ mul(a1, 13) ^ mul(a2, 9) ^ mul(a3, 14);
      }
    }
  }
  return s;
}

const ecb = (fn) => (key, data) => {
  if (data.length % 16) throw new Error('ECB ohne Padding braucht ein Vielfaches von 16 Byte');
  const w = expandKey(key);
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 16) out.set(fn(w, data.subarray(i, i + 16)), i);
  return out;
};

export const aesEcbEncrypt = ecb(encBlock);
export const aesEcbDecrypt = ecb(decBlock);
