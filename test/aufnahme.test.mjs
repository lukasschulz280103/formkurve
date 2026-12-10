import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  neueAufnahme, pausieren, fortsetzen, runde, beenden, bewegtMs, punktDazu, pulsDazu, streckeM, splits,
  tempoText, uhr, rundenListe, kcal, stand, polylineKodieren, polylineLesen, alsTraining, titelVorschlag,
  hoehenmeter, laden, speichern, AUFNAHME_KEY,
} from '../js/workout/aufnahme.js';

const T0 = new Date(2026, 11, 10, 18, 30).getTime();
// Gerade nach Norden: 0,001° Breite ≈ 111 m
const lauf = (a, von, bis, schrittS = 5, mps = 3.33) => {
  let x = a;
  for (let s = von; s <= bis; s += schrittS) x = punktDazu(x, { t: T0 + s * 1000, lat: 52.5 + (s * mps) / 111195, lon: 13.4, acc: 8, alt: 40 + s / 100 });
  return x;
};

test('Zeit läuft aus Zeitstempeln, Pausen zählen nicht', () => {
  let a = neueAufnahme({ sport: 'laufen', jetzt: T0 });
  assert.equal(a.gps, true);
  assert.equal(neueAufnahme({ sport: 'kraft', jetzt: T0 }).gps, false);
  a = pausieren(a, T0 + 10 * 60000);
  assert.equal(bewegtMs(a, T0 + 15 * 60000), 10 * 60000);
  a = fortsetzen(a, T0 + 15 * 60000);
  assert.equal(bewegtMs(a, T0 + 20 * 60000), 15 * 60000);
  a = beenden(a, T0 + 30 * 60000);
  assert.equal(bewegtMs(a, T0 + 99 * 60000), 25 * 60000, 'nach dem Beenden steht die Uhr');
  assert.equal(uhr(25 * 60000), '25:00');
  assert.equal(uhr(3723000), '1:02:03');
});

test('GPS: Strecke, Sprünge und ungenaue Punkte fallen weg, Kilometer-Abschnitte', () => {
  let a = neueAufnahme({ sport: 'laufen', jetzt: T0 });
  a = lauf(a, 0, 660); // 11 min mit 3,33 m/s ≈ 2,2 km
  a = punktDazu(a, { t: T0 + 665000, lat: 53, lon: 13.4, acc: 5 }); // Sprung
  a = punktDazu(a, { t: T0 + 670000, lat: 52.52, lon: 13.4, acc: 80 }); // ungenau
  assert.ok(a.punkte.every((p) => p.lat < 52.6), 'kein Sprung in der Strecke');
  const km = streckeM(a.punkte, a) / 1000;
  assert.ok(Math.abs(km - 2.2) < 0.1, `${km} km`);
  const sp = splits(a);
  assert.equal(sp.length, 2);
  // ohne Doppler-Geschwindigkeit gemittelt: der erste Kilometer hinkt ein paar Sekunden nach
  assert.ok(Math.abs(sp[0].sek - 300) < 20 && Math.abs(sp[1].sek - 300) < 5, `${sp.map((x) => x.sek)} s je km`);
  assert.equal(tempoText(1000 / 300, 'laufen'), '5:00');
  assert.equal(tempoText(25 / 3.6, 'radfahren'), '25,0');
  assert.ok(hoehenmeter(a.punkte) >= 3);
});

test('Puls höchstens alle fünf Sekunden, nicht in Pausen; Runden', () => {
  let a = neueAufnahme({ sport: 'kraft', jetzt: T0 });
  for (let s = 0; s < 60; s++) a = pulsDazu(a, T0 + s * 1000, 120 + s, 'Helio');
  assert.equal(a.puls.length, 12);
  assert.equal(a.pulsQuelle, 'Helio');
  a = pausieren(a, T0 + 60000);
  a = pulsDazu(a, T0 + 70000, 100);
  assert.equal(a.puls.length, 12);
  a = fortsetzen(a, T0 + 120000);
  a = runde(a, T0 + 180000);
  const r = rundenListe(a, T0 + 240000);
  assert.equal(r.length, 2);
  assert.equal(r[0].ms, 120000, 'erste Runde ohne die Pause');
  assert.equal(r[1].ms, 60000);
  const st = stand(a, { jetzt: T0 + 240000, profil: { weightKg: 80, sex: 'm', birthYear: 1993 } });
  assert.equal(st.avgHr, Math.round((120 + 175) / 2));
  assert.ok(st.kcal > 0);
});

test('Energie mit und ohne Puls', () => {
  const mit = kcal({ minuten: 60, avgHr: 150, sport: 'laufen', profil: { weightKg: 75, sex: 'm', birthYear: 1990 }, jetzt: new Date(2026, 0, 1) });
  assert.ok(mit > 600 && mit < 1000, `${mit}`);
  const ohne = kcal({ minuten: 60, sport: 'yoga', profil: { weightKg: 70 } });
  assert.equal(ohne, Math.round(2.8 * 70));
});

test('Strecke als Polyline: kompakt und verlustarm', () => {
  const p = [{ lat: 38.5, lon: -120.2 }, { lat: 40.7, lon: -120.95 }, { lat: 43.252, lon: -126.453 }];
  assert.equal(polylineKodieren(p), '_p~iF~ps|U_ulLnnqC_mqNvxq`@');
  assert.deepEqual(polylineLesen('_p~iF~ps|U_ulLnnqC_mqNvxq`@'), p);
});

test('Als Training: Format wie ein Import, Titel wie bei Strava, Puls als Messwerte', () => {
  let a = neueAufnahme({ sport: 'laufen', jetzt: T0 });
  a = lauf(a, 0, 1200);
  for (let s = 0; s <= 1200; s += 5) a = pulsDazu(a, T0 + s * 1000, 150, 'Helio Strap');
  a = beenden(a, T0 + 1200000);
  const { workout, samples } = alsTraining(a, { rpe: 6, beschreibung: ' locker ' });
  assert.equal(workout.src, 'Formkurve');
  assert.equal(workout.durMin, 20);
  assert.equal(workout.titel, 'Abendlauf');
  assert.equal(workout.beschreibung, 'locker');
  assert.equal(workout.rpe, 6);
  assert.equal(workout.avgHr, 150);
  assert.ok(workout.km > 3.9 && workout.km < 4.1);
  assert.ok(polylineLesen(workout.route).length >= 2);
  assert.equal(workout.splits.length, 3);
  assert.ok(samples.length > 200 && samples.every((x) => x.type === 'hr' && x.src === 'Helio Strap'));
  assert.equal(titelVorschlag('kraft', new Date(2026, 0, 1, 7).getTime()), 'Kraft am Morgen');
});

test('Gerätespeicher: übersteht einen Neustart', () => {
  const m = new Map();
  const sp = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  const a = neueAufnahme({ sport: 'laufen', jetzt: T0 });
  speichern(a, sp);
  assert.deepEqual(laden(sp), a);
  speichern(null, sp);
  assert.equal(laden(sp), null);
  assert.equal(m.has(AUFNAHME_KEY), false);
});

test('Am Schreibtisch: GPS-Rauschen ergibt keine Strecke', async () => {
  const { mulberry32 } = await import('../js/core/stats.js');
  const rnd = mulberry32(7);
  const g = () => (rnd() - 0.5) * 2;
  // 10 Minuten sitzen, jede Sekunde ein Wert, Position springt bis ±25 m, Genauigkeit 10–30 m
  for (const mitSpeed of [false, true]) {
    let a = neueAufnahme({ sport: 'laufen', jetzt: T0 });
    for (let s = 0; s < 600; s++) {
      a = punktDazu(a, { t: T0 + s * 1000, lat: 52.5 + (g() * 25) / 111195, lon: 13.4 + (g() * 25) / 67700, acc: 10 + rnd() * 20, speed: mitSpeed ? rnd() * 0.3 : null });
    }
    const m = streckeM(a.punkte, a);
    assert.ok(m < 150, `${mitSpeed ? 'mit' : 'ohne'} Geschwindigkeit: ${Math.round(m)} m statt etwa 0`);
    assert.equal(tempoText(stand(a, { jetzt: T0 + 600000 }).tempo, 'laufen'), '–', 'kein Tempo im Stand');
  }
  // Einzelne Ausreißer von 60 m mit guter Genauigkeit zählen nicht
  let b = neueAufnahme({ sport: 'laufen', jetzt: T0 });
  for (let s = 0; s < 120; s++) {
    const ausreisser = s % 20 === 10;
    b = punktDazu(b, { t: T0 + s * 1000, lat: 52.5 + (ausreisser ? 60 / 111195 : 0), lon: 13.4, acc: 8 });
  }
  assert.equal(streckeM(b.punkte, b), 0);
});

test('Am Schreibtisch mit iPhone-GPS: langsam wandernde Position, Doppler meldet fast Ruhe', async () => {
  const { mulberry32 } = await import('../js/core/stats.js');
  const rnd = mulberry32(3);
  let a = neueAufnahme({ sport: 'laufen', jetzt: T0 });
  let dx = 0;
  let dy = 0;
  for (let s = 0; s < 900; s++) {
    // Drift: Zufallsweg, zieht zurück zur Mitte, bis etwa 30 m
    dx = dx * 0.97 + (rnd() - 0.5) * 6;
    dy = dy * 0.97 + (rnd() - 0.5) * 6;
    a = punktDazu(a, { t: T0 + s * 1000, lat: 52.5 + dy / 111195, lon: 13.4 + dx / 67700, acc: 12 + rnd() * 15, speed: rnd() < 0.85 ? rnd() * 0.45 : 0.5 + rnd() * 0.6 });
  }
  const m = streckeM(a.punkte, a);
  assert.ok(m < 40, `${Math.round(m)} m statt etwa 0`);
});

test('Gehen mit echtem GPS (Doppler) wird voll gezählt', () => {
  let a = neueAufnahme({ sport: 'gehen', jetzt: T0 });
  for (let s = 0; s <= 600; s++) a = punktDazu(a, { t: T0 + s * 1000, lat: 52.5 + (s * 1.4) / 111195, lon: 13.4, acc: 6, speed: 1.4 });
  const km = streckeM(a.punkte, a) / 1000;
  assert.ok(Math.abs(km - 0.84) < 0.02, `${km} km`);
});
