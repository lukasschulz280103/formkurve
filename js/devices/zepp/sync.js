// Den Verlauf des Helio Strap in Formkurve übernehmen: je Datentyp ab dem letzten Stand,
// Runde für Runde gespeichert, Stand je Typ gemerkt. Unabhängig von Oberfläche und Bluetooth.
import { FETCH, FETCH_LABEL } from './protocol.js';

/** Reihenfolge: erst das, was Tagesform und Schlaf brauchen. */
export const SYNC_TYPEN = [FETCH.sleep, FETCH.hrv, FETCH.activity, FETCH.rhr, FETCH.resp, FETCH.spo2, FETCH.temperature];

/** Erster Abruf: so weit zurück. Das Band hält ohnehin nur einige Tage bis Wochen. */
export const ERSTER_ABRUF_TAGE = 30;

/**
 * `zustand` = { cursor: { [typ]: ms } } aus dem Gerätespeicher, wird verändert zurückgegeben.
 * `speichern(samples)` legt Messwerte ab (repo.addSamples). Ein Fehler bei einem Typ hält
 * die anderen nicht auf; er steht im Ergebnis.
 */
export async function syncHelio(session, { zustand = {}, speichern, loeschen = false, jetzt = Date.now(), onFortschritt = () => {} } = {}) {
  const cursor = { ...(zustand.cursor || {}) };
  const ergebnis = [];
  for (const typ of SYNC_TYPEN) {
    const seit = cursor[typ] || jetzt - ERSTER_ABRUF_TAGE * 86400000;
    onFortschritt({ typ, label: FETCH_LABEL[typ], phase: 'läuft' });
    try {
      const r = await session.holen(typ, seit, {
        loeschen,
        speichern: async (samples) => { if (samples.length) await speichern(samples); },
        onRunde: (x) => onFortschritt({ typ, label: FETCH_LABEL[typ], phase: 'läuft', werte: x.werte }),
      });
      cursor[typ] = Math.max(seit, r.cursor);
      ergebnis.push({ typ, label: FETCH_LABEL[typ], werte: r.werte, ok: true });
      onFortschritt({ typ, label: FETCH_LABEL[typ], phase: 'fertig', werte: r.werte });
    } catch (e) {
      ergebnis.push({ typ, label: FETCH_LABEL[typ], werte: 0, ok: false, fehler: e.message });
      onFortschritt({ typ, label: FETCH_LABEL[typ], phase: 'fehler', fehler: e.message });
      if (e.code === 'zeit' && /Verbindung|getrennt/i.test(e.message)) break;
    }
  }
  return { zustand: { ...zustand, cursor, zuletzt: jetzt }, ergebnis };
}
