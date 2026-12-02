// Elliptische Kurve NIST B-163 (sect163r2) über GF(2^163), nur für den Schlüsseltausch
// mit Zepp-OS-Geräten. WebCrypto kennt keine Kurven über binären Körpern, deshalb hier
// von Hand – mit BigInt, ohne Fremdcode. Geschwindigkeit ist unwichtig: ein Tausch je Verbindung.
//
// Kurve: y² + xy = x³ + a·x² + b, a = 1, Reduktionspolynom x^163 + x^7 + x^6 + x^3 + 1.
// Schlüssel auf der Leitung: 24 Byte je Zahl, little-endian (Layout von tiny-ECDH-c).
// Achtung: Das ist keine allgemeine Krypto-Bibliothek. Sie läuft nicht in konstanter Zeit –
// für den Zweck (ein flüchtiger Schlüssel je Verbindung zum eigenen Band) ist das vertretbar.

const M = 163n;
const POLY = (1n << 163n) | (1n << 7n) | (1n << 6n) | (1n << 3n) | 1n;
export const CURVE = {
  a: 1n,
  b: 0x020a601907b8c953ca1481eb10512f78744a3205fdn,
  gx: 0x03f0eba16286a2d57ea0991168d4994637e8343e36n,
  gy: 0x00d51fbc6c71a0094fa2cdd545b11c5c0c797324f1n,
  n: 0x040000000000000000000292fe77e70c12a4234c33n,
};

const deg = (a) => (a === 0n ? -1 : a.toString(2).length - 1);

/** Multiplikation im Körper: carry-less, dann modulo POLY. */
export function fmul(a, b) {
  let r = 0n;
  while (b) {
    if (b & 1n) r ^= a;
    b >>= 1n;
    a <<= 1n;
    if (a >> M) a ^= POLY;
  }
  return r;
}

const fsq = (a) => fmul(a, a);

/** Inverses über den erweiterten euklidischen Algorithmus für Polynome. */
export function finv(a) {
  if (a === 0n) throw new Error('Null hat kein Inverses');
  let u = a;
  let v = POLY;
  let g1 = 1n;
  let g2 = 0n;
  while (u !== 1n) {
    let j = deg(u) - deg(v);
    if (j < 0) {
      [u, v] = [v, u];
      [g1, g2] = [g2, g1];
      j = -j;
    }
    u ^= v << BigInt(j);
    g1 ^= g2 << BigInt(j);
  }
  // g1 kann noch Grad ≥ 163 haben
  let r = g1;
  while (deg(r) >= 163) r ^= POLY << BigInt(deg(r) - 163);
  return r;
}

const INF = null;

export function onCurve(P) {
  if (P === INF) return false;
  const { x, y } = P;
  const links = fsq(y) ^ fmul(x, y);
  const rechts = fmul(fsq(x), x) ^ fmul(CURVE.a, fsq(x)) ^ CURVE.b;
  return links === rechts;
}

function dbl(P) {
  if (P === INF || P.x === 0n) return INF;
  const l = P.x ^ fmul(P.y, finv(P.x));
  const x3 = fsq(l) ^ l ^ CURVE.a;
  const y3 = fsq(P.x) ^ fmul(l ^ 1n, x3);
  return { x: x3, y: y3 };
}

function add(P, Q) {
  if (P === INF) return Q;
  if (Q === INF) return P;
  if (P.x === Q.x) return P.y === Q.y ? dbl(P) : INF;
  const l = fmul(P.y ^ Q.y, finv(P.x ^ Q.x));
  const x3 = fsq(l) ^ l ^ P.x ^ Q.x ^ CURVE.a;
  const y3 = fmul(l, P.x ^ x3) ^ x3 ^ P.y;
  return { x: x3, y: y3 };
}

export function mul(k, P) {
  let R = INF;
  let Q = P;
  while (k > 0n) {
    if (k & 1n) R = add(R, Q);
    Q = dbl(Q);
    k >>= 1n;
  }
  return R;
}

// --- Bytes ⟷ Zahl, 24 Byte little-endian ---------------------------------------------

export function fromLE(bytes) {
  let r = 0n;
  for (let i = bytes.length - 1; i >= 0; i--) r = (r << 8n) | BigInt(bytes[i]);
  return r;
}

export function toLE(x, len = 24) {
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = Number(x & 0xffn);
    x >>= 8n;
  }
  return out;
}

/** Wirksamer Skalar: alle Bits ab 162 gelöscht (wie tiny-ECDH-c, damit beide Seiten gleich rechnen). */
export function skalar(priv) {
  return fromLE(priv) & ((1n << 162n) - 1n);
}

/** Zufälliger privater Schlüssel: 24 Byte, höchstes Bit mindestens 81 (wie die Referenzen). */
export function neuerPrivaterSchluessel(rand = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  for (;;) {
    const p = rand(24);
    if (deg(fromLE(p)) >= 81) return p;
  }
}

/** Öffentlicher Schlüssel: 48 Byte, X dann Y. */
export function oeffentlich(priv) {
  const P = mul(skalar(priv), { x: CURVE.gx, y: CURVE.gy });
  const out = new Uint8Array(48);
  out.set(toLE(P.x), 0);
  out.set(toLE(P.y), 24);
  return out;
}

/** Gemeinsames Geheimnis: der ganze Punkt, 48 Byte, X dann Y. Wirft bei ungültigem Gegenschlüssel. */
export function gemeinsam(priv, pub48) {
  const Q = { x: fromLE(pub48.subarray(0, 24)), y: fromLE(pub48.subarray(24, 48)) };
  if (!onCurve(Q)) throw new Error('Der Schlüssel des Bandes liegt nicht auf der Kurve');
  const S = mul(skalar(priv), Q);
  if (S === INF) throw new Error('Schlüsseltausch ergab keinen Punkt');
  const out = new Uint8Array(48);
  out.set(toLE(S.x), 0);
  out.set(toLE(S.y), 24);
  return out;
}
