// Wann ein Check ausgefüllt wurde – und was das für seine Antworten bedeutet.
//
// Der Morgencheck fragt nach Gefühl, Energie und Muskelkater. Diese Antworten messen
// etwas anderes, je nachdem wann sie fallen:
//
//   * **Direkt nach dem Wecker** (unter ~15 min) steckt die Schlafträgheit drin.
//     Sie dauert bei den meisten 15 bis 60 Minuten und verschwindet von selbst; ein
//     „gar nicht erholt“ aus dieser Phase beschreibt nicht den Tag.
//   * **Nach einer halben bis drei Stunden** ist das Urteil am brauchbarsten.
//   * **Nach fünf Stunden** beantwortet man den halben Tag mit: Kaffee, Arbeit, Streit,
//     Sport – nichts davon hat mit der Nacht zu tun.
//   * **Am nächsten Tag nachgetragen** ist Erinnerung, nicht Messung.
//
// Deshalb geht die subjektive Komponente mit einem **Gewicht** in die Erholung ein,
// statt entweder voll zu zählen oder zu fehlen. Die Messwerte bleiben unberührt.
//
// Beim Abendcheck zählt die andere Richtung: wer um 18 Uhr ausfüllt und um 1 Uhr ins Bett
// geht, hat sieben Stunden nicht erfasst – Alkohol, Koffein und Bildschirmzeit danach
// fehlen in den Antworten. Das Logbuch mit seinen echten Uhrzeiten füllt die Lücke; der
// Abstand wird gemessen und gesagt, damit niemand die Antwort für vollständig hält.
import { isNum } from '../core/stats.js';

const HOUR = 3600000;

/** Grenzen und Gewichte. Stehen in den Einstellungen unter „Modell“. */
export const TIMING = {
  inertiaH: 0.25, // darunter: Schlafträgheit
  inertiaWeight: 0.8,
  goodUntilH: 3, // bis hier volles Gewicht
  fadeToH: 8, // danach linear fallend bis …
  lateWeight: 0.4, // … auf dieses Gewicht
  backfillWeight: 0.3, // nachgetragen an einem anderen Tag
  eveningLeadH: 4, // Abendcheck so lange vor dem Einschlafen gilt als früh
};

/**
 * Zeitlage der beiden Checks eines Tages.
 * `rec` ist der Check-in-Datensatz ({ a, ts, backfilled }), `wake` das Aufwachen dieses
 * Morgens, `sleepOnset` das Einschlafen am Abend desselben Tages.
 */
export function surveyTiming({ rec, wake = null, sleepOnset = null, p = TIMING } = {}) {
  const ts = rec?.ts || {};
  const bf = rec?.backfilled || {};
  const morgenNach = bf.morning === true;
  const abendNach = bf.evening === true;
  // Nachgetragen heißt: die Uhrzeit sagt nichts über den Abstand zum Aufwachen aus
  const morningLagH = !morgenNach && isNum(ts.morning) && isNum(wake)
    ? Math.round(((ts.morning - wake) / HOUR) * 10) / 10 : null;
  const roheLead = !abendNach && isNum(ts.evening) && isNum(sleepOnset)
    ? Math.round(((sleepOnset - ts.evening) / HOUR) * 10) / 10 : null;
  // Ein negativer Abstand heißt: ausgefüllt, als die Nacht schon lief – also im Rückblick
  const nachSchlaf = isNum(roheLead) && roheLead < 0;
  return {
    morningAt: isNum(ts.morning) ? ts.morning : null,
    eveningAt: isNum(ts.evening) ? ts.evening : null,
    morningLagH,
    eveningLeadH: nachSchlaf ? null : roheLead,
    morningBackfilled: morgenNach,
    eveningBackfilled: abendNach,
    eveningAfterSleep: nachSchlaf,
    // Abendcheck lange vor dem Schlafen: was danach kam, steht nicht in den Antworten
    eveningEarly: isNum(roheLead) && roheLead > p.eveningLeadH,
    subjWeight: subjectiveWeight({ lagH: morningLagH, backfilled: morgenNach, p }),
  };
}

/**
 * Gewicht der Morgenantworten: 0 bis 1.
 * Ohne bekannte Zeiten bleibt es bei 1 – lieber die Antwort nehmen, als sie wegen einer
 * fehlenden Uhrzeit abzuwerten.
 */
export function subjectiveWeight({ lagH, backfilled = false, p = TIMING } = {}) {
  if (backfilled) return p.backfillWeight;
  if (!isNum(lagH)) return 1;
  if (lagH < 0) return 1; // vor dem errechneten Aufwachen: Zeiten können leicht auseinanderliegen
  if (lagH < p.inertiaH) return p.inertiaWeight;
  if (lagH <= p.goodUntilH) return 1;
  if (lagH >= p.fadeToH) return p.lateWeight;
  const t = (lagH - p.goodUntilH) / (p.fadeToH - p.goodUntilH);
  return Math.round((1 - t * (1 - p.lateWeight)) * 100) / 100;
}

const std = (h) => `${h.toFixed(1).replace('.', ',')} h`;

/** Erklärt die Zeitlage in einem Satz, oder null, wenn es nichts zu sagen gibt. */
export function timingNote(t, p = TIMING) {
  if (!t) return null;
  if (t.morningBackfilled) return 'Der Morgencheck wurde nachgetragen – die Antworten zählen für die Erholung nur zu einem Drittel.';
  if (!isNum(t.morningLagH)) return null;
  if (t.morningLagH < p.inertiaH) {
    return `Morgencheck ${std(Math.max(0, t.morningLagH))} nach dem Aufwachen – in der ersten Viertelstunde steckt noch Schlafträgheit, das Gefühl zählt deshalb etwas weniger.`;
  }
  if (t.morningLagH > p.goodUntilH) {
    return `Morgencheck erst ${std(t.morningLagH)} nach dem Aufwachen – dann beschreibt das Gefühl schon den halben Tag und zählt für die Erholung weniger (${Math.round(t.subjWeight * 100)} %).`;
  }
  return null;
}

/** Hinweis zum Abendcheck, falls er lange vor dem Einschlafen oder erst danach kam. */
export function eveningNote(t) {
  if (t?.eveningAfterSleep) {
    return 'Der Abendcheck wurde erst nach dem Einschlafen ausgefüllt – die Antworten sind Rückblick. Zum Zeitpunkt gehörende Einträge im Logbuch (Koffein, Wasser, Sport) zählen mit ihrer echten Uhrzeit weiter.';
  }
  if (!t?.eveningEarly) return null;
  return `Abendcheck ${std(t.eveningLeadH)} vor dem Einschlafen – Alkohol, Koffein oder Bildschirmzeit danach stehen nicht in den Antworten. Was du ins Logbuch einträgst, zählt mit seiner echten Uhrzeit.`;
}
