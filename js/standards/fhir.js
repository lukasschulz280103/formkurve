// Export in HL7 FHIR R4 – das Format, in dem Praxen, Kliniken und Forschungsdatenbanken
// Messwerte austauschen. Damit lässt sich ein Bestand aus Formkurve abgeben, ohne dass
// jemand ein eigenes Format verstehen muss.
//
// Einheiten nach UCUM, Codes nach LOINC, wo es einen passenden gibt. Die hier benutzten
// LOINC-Codes sind gegen die HL7-Implementierungsleitfäden geprüft:
//   8867-4   Heart rate
//   8873-2   Heart rate 24 hour maximum
//   40443-4  Heart rate --resting
//   80404-7  R-R interval.standard deviation (Heart rate variability)
//   9279-1   Respiratory rate
//   59408-5  Oxygen saturation in Arterial blood by Pulse oximetry
//   8310-5   Body temperature
//   29463-7  Body weight
//   8302-2   Body height
//   39156-5  Body mass index (BMI)
//   41950-7  Number of steps in 24 hour Measured
//   41979-6  Calories burned in 24 hour Calculated
//   93832-4  Sleep duration
//   93831-6  Deep sleep duration
//   93830-8  Light sleep duration
//   93829-0  REM sleep duration
//
// Für alles, wofür es keinen LOINC-Code gibt – die Scores dieser App, Wachzeit,
// Schlafeffizienz, Trainingslast –, steht ein eigenes CodeSystem. Ein eigener Code ist
// ehrlicher als ein fremder, der fast passt.
export const LOINC = 'http://loinc.org';
export const UCUM = 'http://unitsofmeasure.org';
export const EIGEN = 'https://formkurve.app/fhir/CodeSystem/formkurve';
export const FHIR_VERSION = '4.0.1';

/** code: LOINC oder eigener Code, unit: UCUM-Einheit, display: Klartext. */
export const CODES = {
  rhr: { system: LOINC, code: '40443-4', display: 'Ruhepuls', unit: '/min', ucum: '/min' },
  hr: { system: LOINC, code: '8867-4', display: 'Puls', unit: '/min', ucum: '/min' },
  hrMax: { system: LOINC, code: '8873-2', display: 'Höchster Puls (24 h)', unit: '/min', ucum: '/min' },
  hrv: { system: LOINC, code: '80404-7', display: 'Herzfrequenzvariabilität (SDNN)', unit: 'ms', ucum: 'ms' },
  resp: { system: LOINC, code: '9279-1', display: 'Atemfrequenz', unit: '/min', ucum: '/min' },
  spo2: { system: LOINC, code: '59408-5', display: 'Sauerstoffsättigung (Pulsoxymetrie)', unit: '%', ucum: '%' },
  temp: { system: LOINC, code: '8310-5', display: 'Körpertemperatur', unit: '°C', ucum: 'Cel' },
  mass: { system: LOINC, code: '29463-7', display: 'Körpergewicht', unit: 'kg', ucum: 'kg' },
  height: { system: LOINC, code: '8302-2', display: 'Körpergröße', unit: 'cm', ucum: 'cm' },
  bmi: { system: LOINC, code: '39156-5', display: 'Body-Mass-Index', unit: 'kg/m2', ucum: 'kg/m2' },
  steps: { system: LOINC, code: '41950-7', display: 'Schritte (24 h)', unit: 'Schritte', ucum: '{steps}' },
  energy: { system: LOINC, code: '41979-6', display: 'Aktive Energie (24 h)', unit: 'kcal', ucum: 'kcal' },
  sleep: { system: LOINC, code: '93832-4', display: 'Schlafdauer', unit: 'h', ucum: 'h' },
  deep: { system: LOINC, code: '93831-6', display: 'Tiefschlafdauer', unit: 'h', ucum: 'h' },
  light: { system: LOINC, code: '93830-8', display: 'Leichtschlafdauer', unit: 'h', ucum: 'h' },
  rem: { system: LOINC, code: '93829-0', display: 'REM-Schlafdauer', unit: 'h', ucum: 'h' },
  // Kein LOINC-Code bekannt: eigener Code, damit nichts Falsches behauptet wird
  awake: { system: EIGEN, code: 'wachzeit', display: 'Wachzeit im Schlaffenster', unit: 'h', ucum: 'h' },
  efficiency: { system: EIGEN, code: 'schlafeffizienz', display: 'Schlafeffizienz', unit: '%', ucum: '%' },
  form: { system: EIGEN, code: 'tagesform', display: 'Tagesform (Formkurve-Score)', unit: 'Punkte', ucum: '{score}' },
  recovery: { system: EIGEN, code: 'recovery', display: 'Erholung (Formkurve-Score)', unit: 'Punkte', ucum: '{score}' },
  sleepScore: { system: EIGEN, code: 'schlafscore', display: 'Schlafqualität (Formkurve-Score)', unit: 'Punkte', ucum: '{score}' },
  load: { system: EIGEN, code: 'last', display: 'Tageslast (Edwards-TRIMP)', unit: 'Punkte', ucum: '{score}' },
  strain: { system: EIGEN, code: 'strain', display: 'Belastung über die Woche', unit: 'Punkte', ucum: '{score}' },
  fitness: { system: EIGEN, code: 'fitness', display: 'Fitness (Formkurve-Score)', unit: 'Punkte', ucum: '{score}' },
  training: { system: EIGEN, code: 'training', display: 'Trainingseinheit', unit: 'min', ucum: 'min' },
  distance: { system: EIGEN, code: 'strecke', display: 'Strecke', unit: 'km', ucum: 'km' },
};

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const rund = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const iso = (ms) => new Date(ms).toISOString();

/** Gemessen (vom Gerät) oder gerechnet (von dieser App)? FHIR kennt dafür „derived“. */
const KATEGORIE = {
  vital: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs', display: 'Vital Signs' }] },
  activity: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'activity', display: 'Activity' }] },
  survey: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'survey', display: 'Survey' }] },
};

function codeable(c) {
  return { coding: [{ system: c.system, code: c.code, display: c.display }], text: c.display };
}

/**
 * Eine Beobachtung. `was` ist ein Schlüssel aus CODES.
 * `effective` ist entweder ein Tag (YYYY-MM-DD), ein Zeitpunkt oder ein Zeitraum.
 */
export function observation({ was, wert, effective, patient = 'Patient/formkurve', device = null, kategorie = 'vital', abgeleitet = false, id = null, komponenten = [] }) {
  const c = CODES[was];
  if (!c || !isNum(wert)) return null;
  const o = {
    resourceType: 'Observation',
    id: id || undefined,
    status: 'final',
    category: [KATEGORIE[kategorie] || KATEGORIE.vital],
    code: codeable(c),
    subject: { reference: patient },
    valueQuantity: { value: rund(wert, 3), unit: c.unit, system: UCUM, code: c.ucum },
  };
  if (typeof effective === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(effective)) o.effectiveDateTime = effective;
  else if (typeof effective === 'string') o.effectiveDateTime = effective;
  else if (effective?.start) o.effectivePeriod = { start: iso(effective.start), end: effective.end ? iso(effective.end) : undefined };
  else if (isNum(effective)) o.effectiveDateTime = iso(effective);
  if (device) o.device = { display: device };
  if (abgeleitet) {
    o.method = { text: 'Von Formkurve aus Messwerten berechnet (kein Messwert, keine medizinische Bewertung)' };
    o.category = [KATEGORIE.survey];
  }
  if (komponenten.length) {
    o.component = komponenten.filter((k) => isNum(k.wert)).map((k) => ({
      code: codeable(CODES[k.was]),
      valueQuantity: { value: rund(k.wert, 3), unit: CODES[k.was].unit, system: UCUM, code: CODES[k.was].ucum },
    }));
  }
  return o;
}

/** Die Person. Ohne Namen: Formkurve kennt keinen. */
export function patientResource(settings, { id = 'formkurve' } = {}) {
  const p = settings?.profile || {};
  const sex = { w: 'female', m: 'male', d: 'other', x: 'unknown' }[p.sex] || 'unknown';
  const out = { resourceType: 'Patient', id, gender: sex };
  if (p.birthYear) out.birthDate = String(p.birthYear);
  out.extension = [{
    url: 'https://formkurve.app/fhir/StructureDefinition/hinweis',
    valueString: 'Daten aus einem Consumer-Wearable, selbst erhoben. Kein Medizinprodukt, keine diagnostische Verwendung.',
  }];
  return out;
}

/** Die Quellen als Geräte – damit sichtbar ist, was womit gemessen wurde. */
export function deviceResources(quellen) {
  return [...new Set(quellen)].filter(Boolean).map((q, i) => ({
    resourceType: 'Device',
    id: `quelle-${i + 1}`,
    deviceName: [{ name: q, type: 'user-friendly-name' }],
    type: { text: 'Wearable / Gesundheits-App' },
  }));
}

/** Alle Beobachtungen eines Tages. */
export function dayObservations(d, { patient = 'Patient/formkurve', scores = true } = {}) {
  if (!d?.date) return [];
  const out = [];
  const add = (was, wert, opts = {}) => {
    const o = observation({ was, wert, effective: d.date, patient, ...opts });
    if (o) out.push(o);
  };
  // Nacht: der Zeitraum des Schlaffensters, wenn bekannt
  const nacht = d.window ? { start: d.window[0], end: d.window[1] } : d.date;
  const addNacht = (was, wert, opts = {}) => {
    const o = observation({ was, wert, effective: nacht, patient, ...opts });
    if (o) out.push(o);
  };
  addNacht('rhr', d.rhr);
  addNacht('hrv', d.hrv);
  addNacht('resp', d.resp);
  addNacht('spo2', d.spo2);
  addNacht('temp', d.temp);
  if (d.sleep) {
    const std = (min) => (isNum(min) ? min / 60 : null);
    addNacht('sleep', std(d.sleep.asleepMin));
    addNacht('deep', std(d.sleep.deepMin));
    addNacht('light', std(d.sleep.coreMin));
    addNacht('rem', std(d.sleep.remMin));
    addNacht('awake', std(d.sleep.awakeMin));
    addNacht('efficiency', isNum(d.sleep.efficiency) ? d.sleep.efficiency * 100 : null);
  }
  add('steps', d.steps, { kategorie: 'activity' });
  add('energy', d.energy, { kategorie: 'activity' });
  add('mass', d.mass);
  if (scores) {
    add('form', d.form, { abgeleitet: true });
    add('recovery', d.recovery, { abgeleitet: true });
    add('sleepScore', d.sleepScore, { abgeleitet: true });
    add('load', d.load, { kategorie: 'activity', abgeleitet: true });
    add('strain', d.strain, { kategorie: 'activity', abgeleitet: true });
    add('fitness', d.fitness, { abgeleitet: true });
  }
  // Trainings als eigene Beobachtungen mit Dauer, Strecke, Puls
  for (const w of d.workouts || []) {
    const o = observation({
      was: 'training',
      wert: w.durMin,
      effective: { start: w.t, end: w.t + (w.durMin || 0) * 60000 },
      patient,
      kategorie: 'activity',
      device: w.src,
      komponenten: [
        { was: 'distance', wert: isNum(w.km) ? w.km : null },
        { was: 'hr', wert: isNum(w.avgHr) ? w.avgHr : null },
        { was: 'energy', wert: isNum(w.kcal) ? w.kcal : null },
        { was: 'load', wert: isNum(w.trimp) ? w.trimp : null },
      ],
    });
    if (o) {
      o.bodySite = undefined;
      o.note = [{ text: `Sportart: ${w.sport || w.kind || 'unbekannt'}${w.stress ? ' (als Stress markiert, zählt nicht als Training)' : ''}` }];
      out.push(o);
    }
  }
  return out;
}

/**
 * Ein ganzer Bestand als FHIR-Bundle (type „collection“).
 * Tagebuchtext, Notizen, Orte und Bilder bleiben draußen – ein Bundle für Ärzte oder
 * Forschung soll Messwerte enthalten, nicht das Innenleben.
 */
export function fhirBundle({ settings, days, from = null, to = null, scores = true, quellen = [] }) {
  const patient = patientResource(settings);
  const geraete = deviceResources(quellen);
  const entries = [patient, ...geraete].map((r) => ({ resource: r }));
  let n = 0;
  for (const d of days) {
    if (from && d.date < from) continue;
    if (to && d.date > to) continue;
    for (const o of dayObservations(d, { scores })) {
      entries.push({ resource: o });
      n++;
    }
  }
  return {
    resourceType: 'Bundle',
    type: 'collection',
    timestamp: iso(Date.now()),
    meta: { profile: [], tag: [{ system: EIGEN, code: 'export', display: `Formkurve-Export, FHIR R${FHIR_VERSION.split('.')[0]}` }] },
    total: n,
    entry: entries,
  };
}

/** Dasselbe als NDJSON – eine Ressource je Zeile, wie es FHIR Bulk Data vorsieht. */
export function fhirNdjson(bundle) {
  return bundle.entry.map((e) => JSON.stringify(e.resource)).join('\n');
}

/**
 * Grobe Prüfung eines Bundles: alles, was ein Server mindestens erwartet.
 * Gibt eine Liste von Fundstellen zurück; leer heißt sauber.
 */
export function validateBundle(bundle) {
  const fehler = [];
  if (bundle?.resourceType !== 'Bundle') fehler.push('kein Bundle');
  if (!Array.isArray(bundle?.entry)) return ['Bundle ohne entry'];
  bundle.entry.forEach((e, i) => {
    const r = e.resource;
    if (!r?.resourceType) fehler.push(`entry ${i}: ohne resourceType`);
    if (r?.resourceType !== 'Observation') return;
    if (r.status !== 'final') fehler.push(`entry ${i}: status fehlt`);
    const c = r.code?.coding?.[0];
    if (!c?.system || !c?.code) fehler.push(`entry ${i}: Code ohne System`);
    if (!r.subject?.reference) fehler.push(`entry ${i}: ohne subject`);
    if (!r.effectiveDateTime && !r.effectivePeriod) fehler.push(`entry ${i}: ohne Zeitangabe`);
    const q = r.valueQuantity;
    if (!q || !isNum(q.value) || q.system !== UCUM || !q.code) fehler.push(`entry ${i}: Wert ohne UCUM-Einheit`);
  });
  return fehler;
}
