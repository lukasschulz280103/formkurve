// Vollständige Sicherung als ZIP: alles, was in der App steckt, in einer Datei.
//
// Aufbau des ZIP:
//   daten.json      Einstellungen, Check-ins, Logbuch, Umweltdaten, Trainings, Messwerte
//   fotos/<id>.jpg  Bilder zu Trainings (im Logbuch stehen nur ihre Nummern)
//   LIESMICH.txt    kurze Erklärung für den, der die Datei in zwei Jahren öffnet
//
// Ältere Sicherungen sind einzelne .json-Dateien ohne Bilder; die liest `readBackup` weiter.
import { zipSync, unzipSync, strToU8, strFromU8 } from '../vendor/fflate.js';
import { DATA_FORMAT } from './repo.js';
import { patchesOf } from '../journal/sessions.js';

export const BACKUP_VERSION = 2;

// Welche Merkposten aus dem Gerätespeicher mitkommen. Zugangsdaten und Sync-Zustand bleiben hier,
// sonst würde eine Sicherung ein anderes Gerät für dieses ausgeben.
const META_KEYS = ['dataFormat', 'lastBackup', 'lastContext', 'lastSummary', 'backupSnoozeUntil', 'snoozed'];

const ENDUNG = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TYP = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const LIESMICH = `Formkurve – Sicherung

daten.json    Alles in einer Datei: Einstellungen, Check-in-Antworten, Logbuch,
              Umweltdaten, Trainings und (falls eingeschlossen) die Messwerte.
fotos/        Die Bilder zu Trainings. Die Dateinamen stehen so auch im Logbuch.

Zurückladen: Formkurve öffnen, Profil -> Backup -> "Backup laden" und diese
ZIP-Datei auswählen. Vorhandene Tage werden zusammengeführt, nichts geht verloren.

Die Datei ist nicht verschlüsselt. Sie enthält Gesundheitsdaten – also so
aufbewahren, wie du ein Tagebuch aufbewahren würdest.
`;

/** Welche Bilder im Logbuch vorkommen. */
export function photoIds(journal) {
  const ids = new Set();
  for (const rec of journal.values()) {
    for (const p of Object.values(patchesOf(rec))) for (const f of p.photos || []) if (f?.id) ids.add(f.id);
    for (const e of Object.values(rec?.e || {})) for (const f of e?.photos || []) if (f?.id) ids.add(f.id);
  }
  return [...ids];
}

/** Die Daten als einfaches Objekt, ohne Bilder. */
export function backupData(repo, { includeRaw = true } = {}) {
  const out = {
    app: 'formkurve',
    version: BACKUP_VERSION,
    dataFormat: DATA_FORMAT,
    exportedAt: new Date().toISOString(),
    settings: repo.settings,
    survey: [...repo.survey.entries()],
    journal: [...repo.journal.entries()],
    context: [...repo.context.entries()],
    workouts: repo.workouts,
    meta: Object.fromEntries(META_KEYS.filter((k) => repo.meta?.[k] !== undefined).map((k) => [k, repo.meta[k]])),
  };
  if (includeRaw) {
    out.raw = [...repo.buckets.values()].map((b) => ({
      type: b.type, date: b.date, src: b.src, t: [...b.t], e: [...b.e], v: [...b.v],
    }));
  }
  return out;
}

/**
 * Sicherung als ZIP bauen. `photos` sind Paare [id, Blob]; fehlende Bilder werden einfach
 * ausgelassen und in `fehlend` gemeldet.
 */
export async function buildBackupZip(repo, { includeRaw = true, includePhotos = true } = {}) {
  const data = backupData(repo, { includeRaw });
  const ids = includePhotos ? photoIds(repo.journal) : [];
  const files = { 'LIESMICH.txt': strToU8(LIESMICH) };
  const fehlend = [];
  let bilder = 0;
  for (const id of ids) {
    const blob = await repo.getPhoto(id).catch(() => null);
    if (!blob) {
      fehlend.push(id);
      continue;
    }
    const name = `fotos/${id}.${ENDUNG[blob.type] || 'jpg'}`;
    files[name] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
    bilder++;
  }
  data.photos = { count: bilder, missing: fehlend };
  files['daten.json'] = [strToU8(JSON.stringify(data)), { level: 9 }];
  const bytes = zipSync(files, { level: 6 });
  return { bytes, data, bilder, fehlend };
}

/**
 * Eine Sicherung lesen – ZIP (neu) oder einzelne JSON-Datei (alt).
 * Liefert { data, photos: [[id, Blob]] }.
 */
export async function readBackup(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const istZip = buf[0] === 0x50 && buf[1] === 0x4b;
  if (!istZip) return { data: JSON.parse(strFromU8(buf)), photos: [] };
  const entries = unzipSync(buf);
  const jsonName = Object.keys(entries).find((n) => /(^|\/)(daten|data)\.json$/i.test(n));
  if (!jsonName) throw new Error('In dieser ZIP-Datei steckt keine Formkurve-Sicherung (daten.json fehlt).');
  const data = JSON.parse(strFromU8(entries[jsonName]));
  const photos = [];
  for (const [name, bytes] of Object.entries(entries)) {
    const m = /(?:^|\/)fotos\/([^/]+)\.(jpe?g|png|webp)$/i.exec(name);
    if (!m) continue;
    photos.push([m[1], new Blob([bytes], { type: TYP[m[2].toLowerCase()] || 'image/jpeg' })]);
  }
  return { data, photos };
}

/** Wie viel in einer Sicherung steckt – für die Rückfrage vor dem Laden. */
export function backupSummary(data, photos = []) {
  const n = (x) => (Array.isArray(x) ? x.length : 0);
  return {
    tage: new Set([...(data.journal || []).map(([d]) => d), ...(data.survey || []).map(([d]) => d)]).size,
    journal: n(data.journal),
    survey: n(data.survey),
    context: n(data.context),
    workouts: n(data.workouts),
    raw: n(data.raw),
    fotos: photos.length,
    hatMesswerte: n(data.raw) > 0,
    exportedAt: data.exportedAt || null,
    version: data.version || 1,
  };
}
