// Speicher des Labor-Backends.
//
// SQLite über das eingebaute node:sqlite – kein zusätzliches Paket, läuft sofort.
// Das Schema ist so geschnitten, dass es ohne Änderung auf PostgreSQL passt (siehe
// labor/README.md): nur Text, Integer und Blob, keine SQLite-Eigenheiten.
//
// Zwei Dinge sind Pflicht in der Medizintechnik und darum hier von Anfang an drin:
//   * jeder Zugriff wird protokolliert (Tabelle `zugriff`, unveränderlich fortgeschrieben)
//   * Daten gehören einem Mandanten (`person`), und jede Abfrage filtert darauf
import { DatabaseSync } from 'node:sqlite';

export const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Eine Person (Mandant). Kein Name, keine E-Mail: das Labor kennt nur eine Kennung.
CREATE TABLE IF NOT EXISTS person (
  id          TEXT PRIMARY KEY,
  angelegt    INTEGER NOT NULL,
  geburtsjahr INTEGER,
  geschlecht  TEXT
);

-- Zugangstoken, nur als Hash. Ein verlorener Server gibt keine Zugänge her.
CREATE TABLE IF NOT EXISTS token (
  hash      TEXT PRIMARY KEY,
  person    TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  rolle     TEXT NOT NULL DEFAULT 'eigner',
  angelegt  INTEGER NOT NULL,
  laeuft_ab INTEGER
);

-- Eine Beobachtung, wie FHIR sie kennt: Code, System, Wert, Einheit, Zeit.
CREATE TABLE IF NOT EXISTS observation (
  id        TEXT PRIMARY KEY,
  person    TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  system    TEXT NOT NULL,
  code      TEXT NOT NULL,
  wert      REAL NOT NULL,
  einheit   TEXT NOT NULL,
  ucum      TEXT NOT NULL,
  von       INTEGER NOT NULL,
  bis       INTEGER,
  tag       TEXT NOT NULL,
  quelle    TEXT,
  berechnet INTEGER NOT NULL DEFAULT 0,
  roh       TEXT NOT NULL,
  erfasst   INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS observation_eindeutig ON observation(person, code, von, quelle);
CREATE INDEX IF NOT EXISTS observation_tag ON observation(person, tag);
CREATE INDEX IF NOT EXISTS observation_code ON observation(person, code, von);

-- Verschlüsselte Sicherungen, die die App hochlädt. Der Server sieht nur Bytes.
CREATE TABLE IF NOT EXISTS sicherung (
  id      TEXT PRIMARY KEY,
  person  TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  erfasst INTEGER NOT NULL,
  groesse INTEGER NOT NULL,
  inhalt  BLOB NOT NULL
);

-- Wer hat wann was gelesen oder geschrieben. Wird nur angefügt, nie geändert.
CREATE TABLE IF NOT EXISTS zugriff (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  zeit    INTEGER NOT NULL,
  person  TEXT,
  rolle   TEXT,
  methode TEXT NOT NULL,
  pfad    TEXT NOT NULL,
  status  INTEGER NOT NULL,
  anzahl  INTEGER,
  ip      TEXT
);
`;

export function openDb(pfad = ':memory:') {
  const db = new DatabaseSync(pfad);
  db.exec(SCHEMA);
  return db;
}
