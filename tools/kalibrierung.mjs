#!/usr/bin/env node
// Anonyme Testdaten vieler Nutzer auswerten und bessere Startwerte vorschlagen.
//
//   node tools/kalibrierung.mjs testdaten/*.json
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
    return { name: `virtuell: ${name} (Wahrheit: Schlaf ${p.schlafBedarfH} h, k ${p.kStrain})`, zeilen: anonymeZeilen(res, settings) };
  });
}

const dateien = process.argv.slice(2);
const nutzer = dateien.length
  ? dateien.map((f) => {
    const d = JSON.parse(readFileSync(f, 'utf8'));
    if (d.format !== 'formkurve-testdaten') throw new Error(`${f}: kein Formkurve-Testdatensatz`);
    return { name: basename(f), zeilen: d.zeilen };
  })
  : await virtuelle();

const f = (v, d = 2) => (isNum(v) ? v.toFixed(d).replace('.', ',') : '–');
const ergebnisse = [];
for (const u of nutzer) {
  const k = kalibriere(u.zeilen, { settings });
  ergebnisse.push(k);
  console.log(`\n${u.name}  (${u.zeilen.length} Tage)`);
  console.log(`  Recovery  ρ ${f(k.recovery.rho)}  n ${k.recovery.n}  ${k.recovery.genug ? `Steilheit ${f(k.recovery.roh.spread)} (jetzt ${settings.model.recovery.spread}), Lage ${f(k.recovery.roh.offset)} → ${urteil(k.recovery.reaktion)}` : 'zu wenig'}`);
  console.log(`  Strain    ρ ${f(k.strain.rho)}  n ${k.strain.n}  ${k.strain.genug ? `k ${k.strain.roh.k} (jetzt ${settings.model.strain.k}) → ${urteil(k.strain.reaktion)}` : 'zu wenig'}`);
  console.log(`  Schlaf    ohne Wecker ${f(k.schlaf.nat.h)} h (n ${k.schlaf.nat.n}), Knick ${f(k.schlaf.kurve.h)} h → ${k.schlaf.genug ? `${f(k.schlaf.roh.sleepBase)} h` : 'zu wenig'}`);
}

const med = (sel) => {
  const v = ergebnisse.map(sel).filter(isNum);
  return v.length ? median(v) : null;
};
console.log(`\nVorschlag neue Startwerte (Median über ${ergebnisse.length} Nutzer):`);
console.log(`  model.recovery.spread  ${f(med((k) => k.recovery.genug && k.recovery.roh.spread))}   (jetzt ${settings.model.recovery.spread})`);
console.log(`  model.recovery.offset  ${f(med((k) => k.recovery.genug && k.recovery.roh.offset))}   (jetzt ${settings.model.recovery.offset})`);
console.log(`  model.strain.k         ${f(med((k) => k.strain.genug && k.strain.roh.k), 0)}   (jetzt ${settings.model.strain.k})`);
console.log(`  profile.sleepNeedBase  ${f(med((k) => k.schlaf.genug && k.schlaf.roh.sleepBase))}   (jetzt ${settings.profile.sleepNeedBase})`);
