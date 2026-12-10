#!/usr/bin/env node
// Anonyme Testdaten vieler Nutzer auswerten und bessere Startwerte vorschlagen.
//
//   node tools/kalibrierung.mjs testdaten/*.json [--nach geschlecht|alter|bmi|geraet] [--kurz]
//
// Die Dateien holt tools/testdaten-holen.mjs aus Firestore (automatische, anonyme Abgaben
// der App). `--nach` teilt die Vorschläge nach Demografie auf, `--kurz` lässt die
// Einzelausgabe je Nutzer weg.
//
// Jede Datei ist ein Export aus der App (Profil → Einsichten → „Anonyme Testdaten
// exportieren“): je Tag gerundete Zahlen, kein Datum. Das Skript rechnet für jede Datei
// denselben Abgleich wie die App, zeigt je Nutzer Zusammenhang und gelernte Werte und
// schlägt als neue Startwerte den Median über alle vor. Ohne Dateien laufen virtuelle
// Testnutzer aus dem Beispielgenerator mit bekannter Wahrheit.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { mergeSettings } from '../js/core/config.js';
import { kalibriere, urteil } from '../js/model/kalibrierung.js';
import { median, isNum } from '../js/core/stats.js';

const settings = mergeSettings();

async function virtuelle() {
  const { generateDemo } = await import('../js/demo/generate.js');
  const { RawIndex, groupSamples, mergeBucket } = await import('../js/data/rawindex.js');
  const { computeAll } = await import('../js/model/pipeline.js');
  const { anonymeZeilen } = await import('../js/model/kalibrierung.js');
  const personen = [
    { name: 'träge im Gefühl', p: { gefuehl: 0.3, kStrain: 400, schlafBedarfH: 7.5 } },
    { name: 'typisch', p: { gefuehl: 0.55, kStrain: 250, schlafBedarfH: 8 } },
    { name: 'empfindlich', p: { gefuehl: 1.1, kStrain: 140, schlafBedarfH: 8.75 } },
  ];
  const end = '2026-10-26';
  return personen.map(({ name, p }, i) => {
    const demo = generateDemo({ days: 120, endDate: end, nowMs: new Date(2026, 9, 26, 14).getTime(), seed: 11 + i, person: p });
    const buckets = [];
    for (const [key, list] of groupSamples(demo.samples)) {
      const [type, date, src] = key.split('|');
      const m = mergeBucket(null, list);
      buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
    }
    const index = new RawIndex(buckets, settings.import.sourcePriority);
    const res = computeAll({ index, workouts: demo.workouts, survey: demo.survey, context: demo.context, settings, today: end });
    return { name: `virtuell: ${name} (Wahrheit: Schlaf ${p.schlafBedarfH} h, k ${p.kStrain})`, zeilen: anonymeZeilen(res, settings), demografie: { geschlecht: 'm', alter: 30 } };
  });
}

const args = process.argv.slice(2);
const nachIdx = args.indexOf('--nach');
const nach = nachIdx >= 0 ? args[nachIdx + 1] : null;
const kurz = args.includes('--kurz');
const dateien = args.filter((a, i) => !a.startsWith('--') && (nachIdx < 0 || i !== nachIdx + 1));
const nutzer = dateien.length
  ? dateien.map((f) => {
    const d = JSON.parse(readFileSync(f, 'utf8'));
    if (d.format !== 'formkurve-testdaten') throw new Error(`${f}: kein Formkurve-Testdatensatz`);
    return { name: basename(f), zeilen: d.zeilen, demografie: d.demografie || {} };
  })
  : await virtuelle();

const f = (v, d = 2) => (isNum(v) ? v.toFixed(d).replace('.', ',') : '–');
const ergebnisse = [];
for (const u of nutzer) {
  const k = kalibriere(u.zeilen, { settings });
  ergebnisse.push({ ...k, demografie: u.demografie });
  if (kurz) continue;
  console.log(`\n${u.name}  (${u.zeilen.length} Tage)`);
  console.log(`  Recovery  ρ ${f(k.recovery.rho)}  n ${k.recovery.n}  ${k.recovery.genug ? `Steilheit ${f(k.recovery.roh.spread)} (jetzt ${settings.model.recovery.spread}), Lage ${f(k.recovery.roh.offset)} → ${urteil(k.recovery.reaktion)}` : 'zu wenig'}`);
  console.log(`  Strain    ρ ${f(k.strain.rho)}  n ${k.strain.n}  ${k.strain.genug ? `k ${k.strain.roh.k} (jetzt ${settings.model.strain.k}) → ${urteil(k.strain.reaktion)}` : 'zu wenig'}`);
  console.log(`  Schlaf    ohne Wecker ${f(k.schlaf.nat.h)} h (n ${k.schlaf.nat.n}), Knick ${f(k.schlaf.kurve.h)} h → ${k.schlaf.genug ? `${f(k.schlaf.roh.sleepBase)} h` : 'zu wenig'}`);
}

const med = (liste, sel) => {
  const v = liste.map(sel).filter(isNum);
  return v.length ? median(v) : null;
};
const vorschlag = (titel, liste) => {
  console.log(`\n${titel} (Median über ${liste.length} Nutzer):`);
  console.log(`  model.recovery.spread  ${f(med(liste, (k) => k.recovery.genug && k.recovery.roh.spread))}   (jetzt ${settings.model.recovery.spread})`);
  console.log(`  model.recovery.offset  ${f(med(liste, (k) => k.recovery.genug && k.recovery.roh.offset))}   (jetzt ${settings.model.recovery.offset})`);
  console.log(`  model.strain.k         ${f(med(liste, (k) => k.strain.genug && k.strain.roh.k), 0)}   (jetzt ${settings.model.strain.k})`);
  console.log(`  profile.sleepNeedBase  ${f(med(liste, (k) => k.schlaf.genug && k.schlaf.roh.sleepBase))}   (jetzt ${settings.profile.sleepNeedBase})`);
  console.log(`  Zusammenhang Recovery–Gefühl ρ ${f(med(liste, (k) => k.recovery.rho))}, Strain–Gefühl ρ ${f(med(liste, (k) => k.strain.rho))}`);
};
vorschlag('Vorschlag neue Startwerte', ergebnisse);
if (nach) {
  // Gruppen: BMI in Klassen, alles andere wie abgegeben
  const gruppeVon = (d) => {
    const v = d?.[nach];
    if (v == null) return 'unbekannt';
    if (nach === 'bmi') return v < 18.5 ? '< 18,5' : v < 25 ? '18,5–25' : v < 30 ? '25–30' : '≥ 30';
    if (nach === 'alter') return `${Math.floor(v / 10) * 10}er`;
    return String(v);
  };
  const gruppen = new Map();
  for (const k of ergebnisse) {
    const g = gruppeVon(k.demografie);
    gruppen.set(g, [...(gruppen.get(g) || []), k]);
  }
  for (const [g, liste] of [...gruppen].sort()) vorschlag(`Gruppe ${nach} = ${g}`, liste);
}
