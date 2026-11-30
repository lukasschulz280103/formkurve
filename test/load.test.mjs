// Tageslast und Stresslevel: beide leben vom Pulsverlauf über den ganzen Tag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPerMinute, hrLoad, dayLoad, loadSeries, REST_FRACTION, B_MALE } from '../js/model/load.js';
import { stressPoint, stressSeries, stressSummary, restingDayHr, levelOf, STRESS_P } from '../js/model/stress.js';
import { strainFromLoad } from '../js/model/scores.js';
import { mergeSettings } from '../js/core/config.js';

const RHR = 45;
const HRMAX = 190;
const T0 = Date.UTC(2026, 10, 13, 0, 0);
const MIN = 60000;

/** Eine Pulsreihe: Minutenwerte ab `vonMin` nach Mitternacht. */
function reihe(stücke) {
  const t = [];
  const e = [];
  const v = [];
  for (const [vonMin, dauerMin, hr] of stücke) {
    for (let i = 0; i < dauerMin; i++) {
      const ts = T0 + (vonMin + i) * MIN;
      t.push(ts);
      e.push(ts);
      v.push(typeof hr === 'function' ? hr(i) : hr);
    }
  }
  return { t, e, v };
}

test('Ein Puls unter der Ruheschwelle kostet nichts, darüber steigt es steil', () => {
  const o = { rhr: RHR, hrMax: HRMAX };
  assert.equal(loadPerMinute(60, o), 0, '60 bpm liegen unter der Schwelle');
  assert.equal(loadPerMinute(RHR, o), 0);
  const l75 = loadPerMinute(75, o);
  const l100 = loadPerMinute(100, o);
  const l150 = loadPerMinute(150, o);
  assert.ok(l75 > 0 && l75 < 0.1, `75 bpm: ${l75.toFixed(3)}`);
  assert.ok(l100 > 5 * l75, `100 bpm (${l100.toFixed(2)}) deutlich teurer als 75 (${l75.toFixed(3)})`);
  assert.ok(l150 > 4 * l100, `150 bpm (${l150.toFixed(2)}) nochmals viel teurer als 100 (${l100.toFixed(2)})`);
  // Ohne vernünftige Grenzen keine erfundene Last
  assert.equal(loadPerMinute(120, { rhr: 60, hrMax: 50 }), 0);
  assert.equal(loadPerMinute(null, o), 0);
});

test('Der Reisetag zählt jetzt – früher war er null', () => {
  // Acht Stunden zwischen 95 und 110 bpm, kein Training, keine Zone erreicht
  const reise = reihe([[8 * 60, 480, (i) => 95 + (i % 16)]]);
  const { load, coveredMin } = hrLoad(reise.t, reise.e, reise.v, { rhr: RHR, hrMax: HRMAX });
  assert.equal(coveredMin, 480);
  assert.ok(load > 80, `Reisetag ergibt ${load.toFixed(0)} Last`);
  const strain = strainFromLoad(load, 250);
  assert.ok(strain > 20 && strain < 60, `Strain ${strain.toFixed(0)} – spürbar, aber kein Training`);

  // Zum Vergleich: dieselbe Zeit ruhig im Sitzen
  const ruhig = reihe([[8 * 60, 480, 68]]);
  const r2 = hrLoad(ruhig.t, ruhig.e, ruhig.v, { rhr: RHR, hrMax: HRMAX });
  assert.ok(r2.load < load / 5, `ruhiger Tag ${r2.load.toFixed(0)} gegen Reisetag ${load.toFixed(0)}`);
});

test('Eine Stunde Training wiegt schwerer als eine Stunde unterwegs', () => {
  const unterwegs = reihe([[8 * 60, 60, 102]]);
  const training = reihe([[17 * 60, 60, 155]]);
  const a = hrLoad(unterwegs.t, unterwegs.e, unterwegs.v, { rhr: RHR, hrMax: HRMAX }).load;
  const b = hrLoad(training.t, training.e, training.v, { rhr: RHR, hrMax: HRMAX }).load;
  assert.ok(b > a * 4, `Training ${b.toFixed(0)} gegen eine Stunde unterwegs ${a.toFixed(0)}`);

  // Über den ganzen Tag gerechnet zählt die Dauer aber mit: ein langer Tag auf
  // mittlerem Puls kann eine kurze harte Einheit übertreffen – genau das war der Punkt.
  const reisetag = reihe([[8 * 60, 480, 102]]);
  const trainingstag = reihe([[17 * 60, 60, 155], [18 * 60, 600, 70]]);
  const r = hrLoad(reisetag.t, reisetag.e, reisetag.v, { rhr: RHR, hrMax: HRMAX }).load;
  const tt = hrLoad(trainingstag.t, trainingstag.e, trainingstag.v, { rhr: RHR, hrMax: HRMAX }).load;
  assert.ok(r > tt, `Reisetag ${r.toFixed(0)} über Trainingstag mit viel Ruhe ${tt.toFixed(0)}`);
  assert.ok(strainFromLoad(r, 250) < 85, 'trotzdem bleibt der Strain unter dem Anschlag');
});

test('Lücken im Puls werden nicht zu Belastung', () => {
  const t = [T0, T0 + 60 * MIN];
  const r = hrLoad(t, t, [140, 140], { rhr: RHR, hrMax: HRMAX, gapCapMin: 10 });
  assert.equal(r.coveredMin, 11, 'die Stunde Lücke zählt nur mit dem Deckel von 10 Minuten');
});

test('Ohne Puls schätzt die App aus Schritten – und sagt es getrennt', () => {
  const steps = { t: [T0 + 9 * 60 * MIN, T0 + 15 * 60 * MIN], e: [T0 + 10 * 60 * MIN, T0 + 16 * 60 * MIN], v: [4000, 2000] };
  const ohne = dayLoad({ hr: null, steps, rhr: RHR, hrMax: HRMAX });
  assert.equal(ohne.loadHr, 0);
  assert.equal(ohne.loadSteps, 18, '6000 Schritte zu 3 je 1000');
  assert.equal(ohne.load, 18);
  // Liegt für die Zeit Puls vor, zählen die Schritte dort nicht noch einmal
  const hr = reihe([[9 * 60, 60, 110]]);
  const mit = dayLoad({ hr, steps, rhr: RHR, hrMax: HRMAX });
  assert.ok(mit.loadHr > 0);
  assert.equal(mit.loadSteps, 6, 'nur die 2000 Schritte ohne Pulsabdeckung');
});

test('Als Stress markierte Einheiten werden abgezogen', () => {
  const hr = reihe([[10 * 60, 60, 130]]);
  const voll = dayLoad({ hr, rhr: RHR, hrMax: HRMAX });
  const mitAbzug = dayLoad({ hr, rhr: RHR, hrMax: HRMAX, abzug: [voll.loadHr] });
  assert.equal(mitAbzug.load, 0);
  assert.ok(voll.load > 20);
});

test('Der Verlauf zeigt, wo der Tag teuer wurde', () => {
  const hr = reihe([[8 * 60, 60, 80], [12 * 60, 60, 150]]);
  const serie = loadSeries({ hr, rhr: RHR, hrMax: HRMAX, from: T0, to: T0 + 86400000, binMin: 60 });
  assert.equal(serie.length, 24);
  const acht = serie[8];
  const zwölf = serie[12];
  assert.equal(acht.hr, 80);
  assert.equal(zwölf.hr, 150);
  assert.ok(zwölf.load > acht.load * 10, 'die Stunde mit 150 bpm kostet ein Vielfaches');
  // Die auflaufende Last steigt monoton und endet bei der Tagessumme
  let vorher = -1;
  for (const b of serie) {
    assert.ok(b.kum >= vorher, 'kumuliert fällt nie');
    vorher = b.kum;
  }
  const ganz = hrLoad(hr.t, hr.e, hr.v, { rhr: RHR, hrMax: HRMAX }).load;
  assert.ok(Math.abs(serie[23].kum - ganz) < 1, `${serie[23].kum} gegen ${ganz.toFixed(1)}`);
});

// ---------- Stress ----------

test('Stress misst den Puls über der Tagesruhe, nicht über dem Nachtwert', () => {
  const p = STRESS_P;
  const ruhe = 70;
  const sitzen = stressPoint({ hr: 70, spm: 0, rest: ruhe, hrMax: HRMAX, p });
  const angespannt = stressPoint({ hr: 105, spm: 0, rest: ruhe, hrMax: HRMAX, p });
  assert.equal(sitzen.score, 0, 'auf Tagesruhe ist der Stress null');
  assert.ok(angespannt.score > 40, `105 bpm im Sitzen: ${angespannt.score}`);
  assert.equal(levelOf(angespannt.score).stufe >= 2, true);
});

test('Derselbe Puls beim Gehen ist kein Stress', () => {
  const p = STRESS_P;
  const sitzend = stressPoint({ hr: 110, spm: 0, rest: 70, hrMax: HRMAX, p });
  const gehend = stressPoint({ hr: 110, spm: 100, rest: 70, hrMax: HRMAX, p });
  assert.ok(sitzend.score > 40);
  assert.equal(gehend.score, 0, 'die Bewegung erklärt den Puls vollständig');
  assert.ok(gehend.movePart >= 100);
  // Langsames Schlendern erklärt nur einen Teil
  const schlendernd = stressPoint({ hr: 110, spm: 20, rest: 70, hrMax: HRMAX, p });
  assert.ok(schlendernd.score > 0 && schlendernd.score < sitzend.score);
});

test('Niedrige HRV erhöht den Stress, fehlende HRV verschiebt die Skala nicht', () => {
  const p = STRESS_P;
  const ohne = stressPoint({ hr: 95, spm: 0, rest: 70, hrMax: HRMAX, p });
  const mitNormal = stressPoint({ hr: 95, spm: 0, hrvZ: 0, rest: 70, hrMax: HRMAX, p });
  const mitTief = stressPoint({ hr: 95, spm: 0, hrvZ: -2, rest: 70, hrMax: HRMAX, p });
  assert.equal(ohne.mitHrv, false);
  assert.equal(mitNormal.mitHrv, true);
  assert.ok(mitTief.score > mitNormal.score, 'eingebrochene HRV zählt');
  assert.ok(Math.abs(ohne.score - mitNormal.score) < 30, 'ohne HRV trägt der Puls die ganze Skala');
  assert.ok(ohne.score <= 100 && mitTief.score <= 100);
});

test('Die Tagesruhe kommt aus den ruhigen Minuten des Tages', () => {
  const bins = [
    { hr: 68, spm: 0 }, { hr: 72, spm: 1 }, { hr: 70, spm: 0 },
    { hr: 130, spm: 90 }, { hr: 140, spm: 110 },
  ];
  const ruhe = restingDayHr(bins, STRESS_P);
  assert.ok(ruhe >= 68 && ruhe <= 72, `Tagesruhe ${ruhe} – die Laufminuten zählen nicht`);
  assert.equal(restingDayHr([{ hr: 120, spm: 80 }], STRESS_P), null, 'ohne ruhige Minuten keine Tagesruhe');
});

test('Der Stressverlauf lässt den Schlaf aus und fasst zusammen', () => {
  const hr = reihe([
    [0, 360, 52], // Schlaf
    [8 * 60, 120, 72], // ruhiger Vormittag
    [13 * 60, 60, 105], // angespannt, ohne Bewegung
    [18 * 60, 45, 150], // Training
  ]);
  const steps = { t: [T0 + 18 * 60 * MIN], e: [T0 + 18 * 60 * MIN + 45 * MIN], v: [5000] };
  const serie = stressSeries({
    hr, steps, rhr: RHR, hrMax: HRMAX, from: T0, to: T0 + 86400000,
    sleepWindow: [T0, T0 + 6 * 3600000],
  });
  assert.ok(serie.length > 0);
  assert.ok(serie.every((b) => b.t >= T0 + 6 * 3600000), 'der Schlaf fehlt im Verlauf');
  const mittag = serie.find((b) => b.t === T0 + 13 * 3600000);
  const training = serie.find((b) => b.t === T0 + 18 * 3600000);
  assert.ok(mittag.score > 30, `13 Uhr: ${mittag.score}`);
  assert.ok(training.score < mittag.score, `Training ${training.score} zählt nicht als Stress`);

  const sum = stressSummary(serie);
  assert.ok(isFinite(sum.mean) && sum.mean >= 0 && sum.mean <= 100);
  assert.equal(sum.rest > 0, true);
  assert.equal(sum.minutes.ruhig + sum.minutes.leicht + sum.minutes.erhoeht + sum.minutes.hoch, sum.coverageMin);
  assert.ok(['ruhig', 'leicht', 'erhoeht', 'hoch'].includes(sum.level));
  assert.ok(sum.max >= sum.mean);
});

test('Ein bekanntes Training zählt nie als Stress – auch ohne Schritte', () => {
  // Rudern oder Radfahren macht kaum Schritte; die Bewegungsdämpfung allein greift dort nicht
  const hr = reihe([[8 * 60, 120, 70], [12 * 60, 60, 155]]);
  const ohne = stressSeries({ hr, rhr: RHR, hrMax: HRMAX, from: T0, to: T0 + 86400000 });
  const mit = stressSeries({
    hr, rhr: RHR, hrMax: HRMAX, from: T0, to: T0 + 86400000,
    workouts: [{ t: T0 + 12 * 3600000, e: T0 + 13 * 3600000, kind: 'rudern' }],
  });
  const beiZwölf = (s) => s.filter((x) => x.t >= T0 + 12 * 3600000 && x.t < T0 + 13 * 3600000);
  assert.ok(beiZwölf(ohne).every((x) => x.score > 50), 'ohne Kenntnis der Einheit sähe das nach Anspannung aus');
  assert.ok(beiZwölf(mit).every((x) => x.score === 0 && x.sport), 'als Training erkannt');
  // Der Rest des Tages bleibt unberührt
  const früh = (s) => s.find((x) => x.t === T0 + 8 * 3600000);
  assert.equal(früh(mit).score, früh(ohne).score);
  assert.ok(stressSummary(mit).mean < stressSummary(ohne).mean);
});

test('Ohne Puls gibt es weder Verlauf noch Zusammenfassung', () => {
  assert.deepEqual(stressSeries({ hr: null, rhr: RHR, hrMax: HRMAX, from: T0, to: T0 + 1000 }), []);
  assert.equal(stressSummary([]), null);
});

test('Die Pipeline rechnet Last und Stress für jeden Tag', async () => {
  const { computeAll } = await import('../js/model/pipeline.js');
  const { RawIndex, groupSamples, mergeBucket } = await import('../js/data/rawindex.js');
  const { generateDemo } = await import('../js/demo/generate.js');
  const END = '2026-11-10';
  const demo = generateDemo({ days: 40, endDate: END, nowMs: new Date(2026, 10, 10, 12, 0).getTime() });
  const buckets = [];
  for (const [key, list] of groupSamples(demo.samples)) {
    const [type, date, src] = key.split('|');
    const m = mergeBucket(null, list);
    buckets.push({ type, date, src, t: m.t, e: m.e, v: m.v });
  }
  const S = mergeSettings();
  const res = computeAll({
    index: new RawIndex(buckets, S.import.sourcePriority),
    workouts: demo.workouts, survey: demo.survey, journal: demo.journal, context: demo.context, settings: S, today: END,
  });
  const tage = res.dates.map((d) => res.days.get(d)).filter((d) => d.loadHr != null);
  assert.ok(tage.length > 30, `${tage.length} Tage mit Last`);
  // Kein Tag mit Pulsverlauf steht mehr auf null
  for (const d of tage) {
    assert.ok(d.load >= 0);
    assert.ok(d.strain >= 0 && d.strain <= 100);
  }
  // Ruhetage liegen deutlich unter Trainingstagen, aber nicht bei null
  const mitSport = tage.filter((d) => d.workouts.length).map((d) => d.strain);
  const ohne = tage.filter((d) => !d.workouts.length).map((d) => d.strain);
  if (mitSport.length && ohne.length) {
    const mw = (a) => a.reduce((s, x) => s + x, 0) / a.length;
    assert.ok(mw(mitSport) > mw(ohne) * 1.5, `${mw(mitSport).toFixed(0)} gegen ${mw(ohne).toFixed(0)}`);
    assert.ok(mw(ohne) > 2, 'auch ein Tag ohne Training ist nicht null');
  }
  // Stress wird mitgeführt
  const mitStress = tage.filter((d) => d.stress);
  assert.ok(mitStress.length > 20, `${mitStress.length} Tage mit Stresswerten`);
  for (const d of mitStress) {
    assert.ok(d.stress.mean >= 0 && d.stress.mean <= 100);
    assert.ok(d.stress.rest > 0);
  }
});

test('Die Ruheschwelle ist einstellbar', () => {
  const hr = reihe([[8 * 60, 120, 95]]);
  const streng = dayLoad({ hr, rhr: RHR, hrMax: HRMAX, p: { restFraction: 0.35 } });
  const locker = dayLoad({ hr, rhr: RHR, hrMax: HRMAX, p: { restFraction: 0.05 } });
  assert.ok(locker.load > streng.load, `${locker.load.toFixed(0)} gegen ${streng.load.toFixed(0)}`);
  assert.ok(streng.load >= 0);
  assert.equal(REST_FRACTION > 0 && REST_FRACTION < 0.5, true);
  assert.equal(B_MALE > 1.5, true);
});
