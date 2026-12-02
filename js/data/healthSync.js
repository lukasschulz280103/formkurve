// Abgleich mit Apple Health (bzw. Health Connect): ab dem letzten Stand lesen, mit etwas
// Überlappung, weil Geräte oft verspätet nachliefern (Zepp schreibt die Nacht erst nach dem
// Öffnen der App). Doppelte Werte verwirft der Speicher ohnehin (repo.addSamples).

export const ERSTER_ABGLEICH_TAGE = 120;
export const UEBERLAPPUNG_H = 36;
export const AUTO_ABSTAND_MIN = 15;

/** Ab wann gelesen wird. */
export function abWann(zustand, jetzt = Date.now()) {
  if (!zustand?.bis) return jetzt - ERSTER_ABGLEICH_TAGE * 86400000;
  return Math.max(jetzt - ERSTER_ABGLEICH_TAGE * 86400000, zustand.bis - UEBERLAPPUNG_H * 3600000);
}

/** Lohnt sich ein automatischer Abgleich gerade? */
export function autoFaellig(zustand, jetzt = Date.now()) {
  if (!zustand?.verbunden || zustand.auto === false) return false;
  return !zustand.zuletzt || jetzt - zustand.zuletzt > AUTO_ABSTAND_MIN * 60000;
}

/**
 * Ein Abgleich. `adapter` = healthKitAdapter(...), `speichern(samples, workouts)` legt ab.
 * Liefert den neuen Zustand und eine Zusammenfassung je Typ und Quelle.
 */
export async function healthAbgleich({ adapter, zustand = {}, speichern, jetzt = Date.now(), onFortschritt }) {
  const von = abWann(zustand, jetzt);
  const { samples, workouts } = await adapter.read({ von: new Date(von).toISOString(), bis: new Date(jetzt).toISOString(), onFortschritt });
  const neu = await speichern(samples, workouts);
  const jeTyp = {};
  const quellen = {};
  for (const s of samples) {
    jeTyp[s.type] = (jeTyp[s.type] || 0) + 1;
    quellen[s.src] = (quellen[s.src] || 0) + 1;
  }
  return {
    zustand: { ...zustand, verbunden: true, bis: jetzt, zuletzt: jetzt, erst: zustand.erst || jetzt },
    zusammenfassung: { gelesen: samples.length, neu, trainings: workouts.length, jeTyp, quellen, von, bis: jetzt },
  };
}
