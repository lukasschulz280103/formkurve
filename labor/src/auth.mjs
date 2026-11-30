// Zugang: ein Token je Gerät, auf dem Server nur als Hash.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');
export const neuesToken = () => randomBytes(32).toString('base64url');

/** Token aus dem Authorization-Kopf lesen. */
export function bearer(header) {
  const m = /^Bearer\s+(.+)$/i.exec(String(header || ''));
  return m ? m[1].trim() : null;
}

/** Wer ist das? null heißt: kein Zugang. */
export function wer(db, token) {
  if (!token) return null;
  const hash = hashToken(token);
  const row = db.prepare('SELECT hash, person, rolle, laeuft_ab FROM token WHERE hash = ?').get(hash);
  if (!row) return null;
  // Konstante Zeit, damit die Antwortdauer nichts verrät
  const a = Buffer.from(row.hash, 'hex');
  const b = Buffer.from(hash, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (row.laeuft_ab && row.laeuft_ab < Date.now()) return null;
  return { person: row.person, rolle: row.rolle };
}

/** Eine Person mit erstem Token anlegen. */
export function anlegen(db, { id, geburtsjahr = null, geschlecht = null, now = Date.now() }) {
  db.prepare('INSERT INTO person (id, angelegt, geburtsjahr, geschlecht) VALUES (?, ?, ?, ?)').run(id, now, geburtsjahr, geschlecht);
  const token = neuesToken();
  db.prepare('INSERT INTO token (hash, person, rolle, angelegt) VALUES (?, ?, ?, ?)').run(hashToken(token), id, 'eigner', now);
  return { id, token };
}
