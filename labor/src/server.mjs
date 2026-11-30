// Labor-Backend: ein kleiner HTTP-Server ohne Fremdpakete.
//
// Warum ohne Framework: der Server soll in zehn Jahren noch starten. node:http,
// node:sqlite, node:crypto – das ist alles. Wer Fastify oder Express möchte, kann die
// Routen unverändert dort einhängen; die Logik steckt in fhir.mjs und db.mjs.
//
// Endpunkte
//   GET  /gesund                      Lebenszeichen, ohne Zugang
//   GET  /fhir/metadata               CapabilityStatement (FHIR verlangt das)
//   POST /fhir                        Bundle übernehmen (transaction/collection)
//   GET  /fhir/Observation            Suche: code, date, _since, _count
//   GET  /api/v1/tage                 Tageswerte verdichtet (für die Oberfläche)
//   POST /api/v1/sicherung            verschlüsselte Sicherung ablegen (Bytes)
//   GET  /api/v1/sicherung            die letzte Sicherung holen
//   GET  /api/v1/zugriffe             das eigene Zugriffsprotokoll
//   POST /api/v1/person               neue Person + erstes Token (nur mit ADMIN_TOKEN)
//
// Jede Antwort wird protokolliert. Ohne gültiges Token gibt es außer /gesund und
// /fhir/metadata nichts – auch keine Auskunft darüber, ob eine Person existiert.
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.mjs';
import { bearer, wer, anlegen, hashToken } from './auth.mjs';
import { bundleSpeichern, suche, tage, capabilityStatement, problem, FHIR_VERSION } from './fhir.mjs';

const MAX_BODY = 32 * 1024 * 1024; // 32 MB: eine Sicherung mit Bildern passt hinein

async function leseBody(req) {
  const teile = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > MAX_BODY) throw new Error('Der Inhalt ist zu groß.');
    teile.push(c);
  }
  return Buffer.concat(teile);
}

const WEB = fileURLToPath(new URL('../web/', import.meta.url));
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json' };

export function createLabor({ db = openDb(), adminToken = process.env.ADMIN_TOKEN || null, basis = '', web = true, origin = process.env.LABOR_ORIGIN || '*' } = {}) {
  const log = (req, person, rolle, status, anzahl = null) => {
    db.prepare('INSERT INTO zugriff (zeit, person, rolle, methode, pfad, status, anzahl, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(Date.now(), person, rolle, req.method, (req.url || '').split('?')[0], status, anzahl, req.socket?.remoteAddress || null);
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'labor'}`);
    const pfad = url.pathname.replace(/\/+$/, '') || '/';
    let ident = null;
    const sende = (status, body, typ = 'application/json') => {
      const text = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
      res.writeHead(status, {
        'content-type': typ,
        'content-length': Buffer.byteLength(text),
        // Die App läuft auf einer anderen Adresse (GitHub Pages) und muss hierher dürfen.
        // Der Zugang hängt am Token, nicht am Cookie – deshalb ist „*“ hier ungefährlich;
        // mit LABOR_ORIGIN lässt sich das trotzdem auf eine Adresse festnageln.
        'access-control-allow-origin': origin,
        vary: 'Origin',
        // Kein Zwischenspeichern von Gesundheitsdaten, kein Verraten über Fremdseiten
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
      });
      res.end(text);
      log(req, ident?.person || null, ident?.rolle || null, status, Array.isArray(body?.entry) ? body.entry.length : null);
    };

    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'GET, POST, OPTIONS',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-max-age': '600',
          vary: 'Origin',
        });
        res.end();
        return log(req, null, null, 204);
      }
      if (pfad === '/gesund') return sende(200, { ok: true, fhir: FHIR_VERSION, zeit: new Date().toISOString() });

      // Die Labor-Oberfläche: eine Datei, ohne Build, ohne Zugang (sie fragt das Token selbst)
      if (web && (req.method === 'GET' || req.method === 'HEAD') && !pfad.startsWith('/api') && !pfad.startsWith('/fhir')) {
        const rel = pfad === '/' ? 'index.html' : normalize(pfad).replace(/^([/\\.]+)/, '');
        try {
          const datei = await readFile(join(WEB, rel));
          return sende(200, datei, TYPEN[extname(rel)] || 'application/octet-stream');
        } catch {
          if (pfad !== '/') return sende(404, problem(404, 'Diese Datei gibt es nicht.', 'not-found').body);
        }
      }
      if (pfad === '/fhir/metadata') return sende(200, capabilityStatement({ basis }), 'application/fhir+json');

      if (pfad === '/api/v1/person' && req.method === 'POST') {
        if (!adminToken || bearer(req.headers.authorization) !== adminToken) return sende(401, problem(401, 'Dafür braucht es das Admin-Token.', 'login').body);
        const b = JSON.parse((await leseBody(req)).toString() || '{}');
        const out = anlegen(db, { id: b.id || randomUUID(), geburtsjahr: b.geburtsjahr ?? null, geschlecht: b.geschlecht ?? null });
        return sende(201, out);
      }

      ident = wer(db, bearer(req.headers.authorization));
      if (!ident) return sende(401, problem(401, 'Kein gültiges Token.', 'login').body);

      if (pfad === '/fhir' && req.method === 'POST') {
        const b = JSON.parse((await leseBody(req)).toString() || '{}');
        const out = bundleSpeichern(db, ident.person, b);
        if (out.fehler) return sende(out.fehler.status, out.fehler.body, 'application/fhir+json');
        if (out.fehlerAnzahl) console.warn('abgelehnte Beobachtungen:', out.funde.join('; '));
        return sende(200, {
          resourceType: 'Bundle', type: 'transaction-response',
          total: out.neu,
          entry: [{ response: { status: '200 OK', outcome: { resourceType: 'OperationOutcome', issue: [{ severity: 'information', code: 'informational', diagnostics: `${out.neu} Beobachtungen übernommen, ${out.fehlerAnzahl} abgelehnt` }] } } }],
        }, 'application/fhir+json');
      }

      if (pfad === '/fhir/Observation' && req.method === 'GET') {
        const p = Object.fromEntries(url.searchParams);
        if (url.searchParams.getAll('date').length > 1) p.date = url.searchParams.getAll('date');
        return sende(200, suche(db, ident.person, p, { basis }), 'application/fhir+json');
      }

      if (pfad === '/api/v1/tage' && req.method === 'GET') {
        const codes = url.searchParams.get('codes');
        return sende(200, {
          person: ident.person,
          tage: tage(db, ident.person, {
            von: url.searchParams.get('von'),
            bis: url.searchParams.get('bis'),
            codes: codes ? codes.split(',') : null,
          }),
        });
      }

      if (pfad === '/api/v1/sicherung' && req.method === 'POST') {
        const bytes = await leseBody(req);
        if (!bytes.length) return sende(400, problem(400, 'Leere Sicherung.').body);
        const id = randomUUID();
        db.prepare('INSERT INTO sicherung (id, person, erfasst, groesse, inhalt) VALUES (?, ?, ?, ?, ?)')
          .run(id, ident.person, Date.now(), bytes.length, bytes);
        return sende(201, { id, groesse: bytes.length });
      }

      if (pfad === '/api/v1/sicherung' && req.method === 'GET') {
        const row = db.prepare('SELECT id, erfasst, groesse, inhalt FROM sicherung WHERE person = ? ORDER BY erfasst DESC LIMIT 1').get(ident.person);
        if (!row) return sende(404, problem(404, 'Noch keine Sicherung abgelegt.', 'not-found').body);
        res.writeHead(200, { 'content-type': 'application/zip', 'content-length': row.groesse, 'cache-control': 'no-store', 'content-disposition': `attachment; filename="formkurve-${new Date(row.erfasst).toISOString().slice(0, 10)}.zip"` });
        res.end(Buffer.from(row.inhalt));
        return log(req, ident.person, ident.rolle, 200, 1);
      }

      if (pfad === '/api/v1/zugriffe' && req.method === 'GET') {
        const rows = db.prepare('SELECT zeit, methode, pfad, status, anzahl FROM zugriff WHERE person = ? ORDER BY id DESC LIMIT 200').all(ident.person);
        return sende(200, { zugriffe: rows });
      }

      return sende(404, problem(404, 'Diesen Endpunkt gibt es nicht.', 'not-found').body);
    } catch (e) {
      if (process.env.LABOR_DEBUG) console.error(e);
      return sende(e.message?.includes('zu groß') ? 413 : 400, problem(400, e.message || 'Anfrage nicht lesbar').body);
    }
  });

  return { server, db, hashToken };
}

// Direkt gestartet: zuhören.
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const port = Number(process.env.PORT || 8787);
  const { server } = createLabor({ db: openDb(process.env.DB || 'labor.sqlite') });
  server.listen(port, () => console.log(`Labor hört auf http://localhost:${port} (FHIR R${FHIR_VERSION.split('.')[0]})`));
}
