// Export in HL7 FHIR R4: Struktur, Codes, Einheiten – und was nicht hinausgeht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fhirBundle, fhirNdjson, validateBundle, dayObservations, patientResource, CODES, LOINC, UCUM, EIGEN } from '../js/standards/fhir.js';
import { mergeSettings } from '../js/core/config.js';

const T0 = Date.UTC(2026, 9, 24, 22, 30);
const tag = () => ({
  date: '2026-10-25',
  window: [T0, T0 + 8 * 3600000],
  rhr: 48, hrv: 62.4, resp: 13.6, spo2: 96.8, temp: 33.9,
  sleep: { asleepMin: 426, deepMin: 78, remMin: 96, coreMin: 252, awakeMin: 24, efficiency: 0.92 },
  steps: 9412, energy: 512.3, mass: 82.4,
  form: 71, recovery: 64, sleepScore: 78, load: 58, strain: 41, fitness: 66,
  workouts: [{ t: T0 + 20 * 3600000, durMin: 62, km: 8.4, avgHr: 148, kcal: 540, trimp: 58, src: 'Zepp', sport: 'laufen' }],
});

test('Jede Beobachtung trägt System, Code, Einheit und Zeit', () => {
  const b = fhirBundle({ settings: mergeSettings(), days: [tag()], quellen: ['Zepp', 'iPhone'] });
  assert.deepEqual(validateBundle(b), []);
  assert.equal(b.resourceType, 'Bundle');
  assert.equal(b.type, 'collection');
  assert.ok(b.total > 15, `${b.total} Beobachtungen`);
  assert.equal(b.entry[0].resource.resourceType, 'Patient');
  assert.equal(b.entry.filter((e) => e.resource.resourceType === 'Device').length, 2);
});

test('Die Codes sind die geprüften LOINC-Codes', () => {
  const erwartet = {
    rhr: '40443-4', hr: '8867-4', hrMax: '8873-2', hrv: '80404-7', resp: '9279-1',
    spo2: '59408-5', temp: '8310-5', mass: '29463-7', height: '8302-2', bmi: '39156-5',
    steps: '41950-7', energy: '41979-6', sleep: '93832-4', deep: '93831-6', light: '93830-8', rem: '93829-0',
  };
  for (const [k, code] of Object.entries(erwartet)) {
    assert.equal(CODES[k].code, code, k);
    assert.equal(CODES[k].system, LOINC, `${k} muss LOINC sein`);
  }
  // Was keinen LOINC-Code hat, bekommt einen eigenen – und behauptet keinen fremden
  for (const k of ['form', 'recovery', 'sleepScore', 'load', 'strain', 'fitness', 'awake', 'efficiency', 'training', 'distance']) {
    assert.equal(CODES[k].system, EIGEN, `${k} darf keinen LOINC-Code vorgeben`);
  }
});

test('Einheiten sind UCUM-Codes, nicht Beschriftungen', () => {
  const b = fhirBundle({ settings: mergeSettings(), days: [tag()] });
  for (const e of b.entry) {
    const q = e.resource.valueQuantity;
    if (!q) continue;
    assert.equal(q.system, UCUM);
    assert.ok(/^[-+*/0-9a-zA-Z{}%.]+$/.test(q.code), `${q.code} sieht nicht wie UCUM aus`);
  }
  const spo2 = b.entry.find((e) => e.resource.code?.coding?.[0].code === '59408-5').resource;
  assert.equal(spo2.valueQuantity.code, '%');
  const temp = b.entry.find((e) => e.resource.code?.coding?.[0].code === '8310-5').resource;
  assert.equal(temp.valueQuantity.code, 'Cel', 'Grad Celsius heißt in UCUM „Cel“');
  const schritte = b.entry.find((e) => e.resource.code?.coding?.[0].code === '41950-7').resource;
  assert.equal(schritte.valueQuantity.code, '{steps}');
});

test('Schlafphasen kommen in Stunden, nicht in Minuten', () => {
  const obs = dayObservations(tag());
  const dauer = obs.find((o) => o.code.coding[0].code === '93832-4');
  assert.equal(dauer.valueQuantity.code, 'h');
  assert.ok(Math.abs(dauer.valueQuantity.value - 7.1) < 0.01, `${dauer.valueQuantity.value} h`);
  const tief = obs.find((o) => o.code.coding[0].code === '93831-6');
  assert.ok(Math.abs(tief.valueQuantity.value - 1.3) < 0.01);
  // Die Nacht ist ein Zeitraum, kein Zeitpunkt
  assert.ok(dauer.effectivePeriod?.start && dauer.effectivePeriod.end);
});

test('Eigene Scores sind als berechnet gekennzeichnet', () => {
  const obs = dayObservations(tag());
  const form = obs.find((o) => o.code.coding[0].code === 'tagesform');
  assert.ok(form.method?.text.includes('berechnet'));
  assert.equal(form.category[0].coding[0].code, 'survey');
  const rhr = obs.find((o) => o.code.coding[0].code === '40443-4');
  assert.equal(rhr.category[0].coding[0].code, 'vital-signs');
  assert.equal(rhr.method, undefined, 'ein Messwert ist nicht „berechnet“');
});

test('Ohne Scores bleiben nur Messwerte übrig', () => {
  const mit = dayObservations(tag(), { scores: true }).length;
  const ohne = dayObservations(tag(), { scores: false }).length;
  assert.equal(mit - ohne, 6);
  assert.ok(!dayObservations(tag(), { scores: false }).some((o) => o.code.coding[0].system === EIGEN && o.code.coding[0].code === 'tagesform'));
});

test('Ein Training wird mit Strecke, Puls und Energie abgebildet', () => {
  const obs = dayObservations(tag());
  const t = obs.find((o) => o.code.coding[0].code === 'training');
  assert.equal(t.valueQuantity.value, 62);
  assert.equal(t.valueQuantity.code, 'min');
  assert.equal(t.device.display, 'Zepp');
  const strecke = t.component.find((c) => c.code.coding[0].code === 'strecke');
  assert.equal(strecke.valueQuantity.value, 8.4);
  assert.equal(strecke.valueQuantity.code, 'km');
  assert.ok(t.note[0].text.includes('laufen'));
});

test('Tagebuch, Notizen, Orte und Bilder gehen nicht mit', () => {
  const d = tag();
  d.workouts[0] = { ...d.workouts[0], note: 'war hart, Streit mit X', place: 'Volkspark', photos: [{ id: 'p1' }] };
  d.journal = { text: 'Geheimes Tagebuch' };
  d.answers = { A3: true };
  const text = JSON.stringify(fhirBundle({ settings: mergeSettings(), days: [d] }));
  for (const w of ['Geheimes', 'Streit', 'Volkspark', 'p1', 'A3']) {
    assert.ok(!text.includes(w), `„${w}“ darf nicht im Export stehen`);
  }
});

test('Der Patient hat keinen Namen, aber den Hinweis auf kein Medizinprodukt', () => {
  const p = patientResource(mergeSettings({ profile: { birthYear: 1998, sex: 'm' } }));
  assert.equal(p.resourceType, 'Patient');
  assert.equal(p.gender, 'male');
  assert.equal(p.birthDate, '1998');
  assert.equal(p.name, undefined);
  assert.ok(p.extension[0].valueString.includes('Kein Medizinprodukt'));
});

test('NDJSON: eine Ressource je Zeile, jede einzeln lesbar', () => {
  const b = fhirBundle({ settings: mergeSettings(), days: [tag(), { ...tag(), date: '2026-10-26' }] });
  const zeilen = fhirNdjson(b).split('\n');
  assert.equal(zeilen.length, b.entry.length);
  for (const z of zeilen) assert.ok(JSON.parse(z).resourceType);
});

test('Der Zeitraum lässt sich einschränken', () => {
  const days = ['2026-10-23', '2026-10-24', '2026-10-25'].map((date) => ({ ...tag(), date }));
  const b = fhirBundle({ settings: mergeSettings(), days, from: '2026-10-24', to: '2026-10-24' });
  const tage = new Set(b.entry.filter((e) => e.resource.effectiveDateTime).map((e) => e.resource.effectiveDateTime.slice(0, 10)));
  assert.deepEqual([...tage], ['2026-10-24']);
});

test('Fehlende Werte erzeugen keine leeren Beobachtungen', () => {
  const obs = dayObservations({ date: '2026-10-25', rhr: null, hrv: undefined, steps: 0 });
  assert.ok(obs.every((o) => typeof o.valueQuantity.value === 'number'));
  assert.ok(obs.some((o) => o.code.coding[0].code === '41950-7'), '0 Schritte sind ein Wert');
  assert.ok(!obs.some((o) => o.code.coding[0].code === '40443-4'));
});

test('Die Prüfung findet kaputte Bundles', () => {
  const b = fhirBundle({ settings: mergeSettings(), days: [tag()] });
  const kaputt = structuredClone(b);
  const obs = kaputt.entry.find((e) => e.resource.resourceType === 'Observation').resource;
  delete obs.valueQuantity.code;
  delete obs.subject;
  const fehler = validateBundle(kaputt);
  assert.ok(fehler.length >= 2, fehler.join(', '));
  assert.ok(fehler.some((f) => f.includes('UCUM')));
});
