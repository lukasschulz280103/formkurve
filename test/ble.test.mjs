// Bluetooth: die Datenformate der Bluetooth SIG und was eine Aufnahme daraus macht.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseHeartRate, parsePulseOx, parseTemperature, parseWeight, parseRunning,
  sfloat, ieeeFloat, sdnn, Recording, bleStatus, BLE_GRUND, GATT, uuidOf, connect,
} from '../js/devices/ble.js';

const view = (...bytes) => new DataView(Uint8Array.from(bytes).buffer);

test('Puls: 8-Bit-Wert ohne Zusätze', () => {
  const m = parseHeartRate(view(0x00, 62));
  assert.equal(m.bpm, 62);
  assert.equal(m.kontakt, null, 'das Gerät sagt nichts über den Kontakt');
  assert.deepEqual(m.rr, []);
});

test('Puls: 16-Bit-Wert, Kontakt, Energie und RR-Intervalle', () => {
  // Flags 0x1F: 16-bit, Kontakt vorhanden und erkannt, Energie, RR
  // bpm 300 (0x012C), Energie 500 (0x01F4), RR 1024 und 972 (1/1024 s)
  const m = parseHeartRate(view(0x1f, 0x2c, 0x01, 0xf4, 0x01, 0x00, 0x04, 0xcc, 0x03));
  assert.equal(m.bpm, 300);
  assert.equal(m.kontakt, true);
  assert.equal(m.energie, 500);
  assert.deepEqual(m.rr, [1000, 949], 'in Millisekunden umgerechnet');
});

test('Puls: Kontakt verloren wird erkannt', () => {
  const m = parseHeartRate(view(0x04, 70));
  assert.equal(m.kontakt, false);
});

test('SFLOAT und FLOAT nach IEEE 11073', () => {
  assert.equal(sfloat(0x0064), 100, 'Mantisse 100, Exponent 0');
  assert.equal(Math.round(sfloat(0xf3e7) * 10) / 10, 99.9, 'Mantisse 999, Exponent -1');
  assert.ok(Number.isNaN(sfloat(0x07ff)), 'der Sonderwert heißt „kein Wert“');
  assert.equal(ieeeFloat(0x00000025), 37);
  assert.equal(Math.round(ieeeFloat(0xff000173) * 10) / 10, 37.1);
});

test('Pulsoxymetrie: SpO₂ und Puls', () => {
  // Flags, SpO2 = 96.5 (SFLOAT 0xF3C5 = 965e-1), Puls = 58
  const m = parsePulseOx(view(0x00, 0xc5, 0xf3, 0x3a, 0x00));
  assert.equal(m.spo2, 96.5);
  assert.equal(m.bpm, 58);
});

test('Temperatur: Celsius und Fahrenheit', () => {
  assert.equal(parseTemperature(view(0x00, 0x73, 0x01, 0x00, 0xff)), 37.1);
  // 98,6 °F = Mantisse 986, Exponent -1 (0xFF0003DA, little endian)
  const f = parseTemperature(view(0x01, 0xda, 0x03, 0x00, 0xff));
  assert.ok(Math.abs(f - 37) < 0.1, `${f} °C aus 98,6 °F`);
});

test('Gewicht: Kilogramm in 5-Gramm-Schritten, Pfund umgerechnet', () => {
  assert.equal(parseWeight(view(0x00, 0x60, 0x40)), 82.4, '16480 × 5 g');
  const lb = parseWeight(view(0x01, 0x9c, 0x46));
  assert.ok(Math.abs(lb - 81.9) < 0.2, `${lb} kg aus 180,4 lb`);
});

test('Laufen: Tempo und Schrittfrequenz', () => {
  const m = parseRunning(view(0x00, 0x00, 0x03, 170));
  assert.equal(m.mps, 3);
  assert.equal(m.spm, 170);
});

test('HRV aus RR-Intervallen: SDNN und RMSSD', () => {
  // 60 Intervalle um 1000 ms mit kleiner Schwankung
  const rr = [];
  for (let i = 0; i < 60; i++) rr.push(1000 + (i % 2 ? 40 : -40));
  const v = sdnn(rr);
  assert.equal(v.n, 60);
  assert.ok(Math.abs(v.sdnn - 40) < 2, `SDNN ${v.sdnn}`);
  assert.ok(Math.abs(v.rmssd - 80) < 3, `RMSSD ${v.rmssd}`);
  assert.equal(v.hr, 60, 'der mittlere Puls fällt mit ab');
});

test('HRV: Aussetzer und Sprünge fliegen raus', () => {
  const rr = [];
  for (let i = 0; i < 40; i++) rr.push(1000);
  const mit = [...rr.slice(0, 20), 150, 2500, 1000, ...rr.slice(20)];
  const a = sdnn(rr);
  const b = sdnn(mit);
  assert.ok(Math.abs(a.sdnn - b.sdnn) < 2, `ohne ${a.sdnn}, mit Ausreißern ${b.sdnn}`);
});

test('HRV: zu wenige Intervalle geben keinen Wert', () => {
  assert.equal(sdnn([1000, 1010, 990]).sdnn, null);
});

test('Eine Aufnahme wird zu Messwerten und einem Training', () => {
  let t = Date.UTC(2026, 10, 10, 18, 0);
  const r = new Recording({ quelle: 'Helio Strap', now: () => t });
  for (let i = 0; i < 1200; i++) {
    t += 1000;
    r.addHeartRate({ bpm: 140 + (i % 10), rr: [430, 440] });
  }
  r.addPulseOx({ spo2: 97.2, bpm: 142 });
  const s = r.summary();
  assert.equal(s.n, 1201);
  assert.ok(Math.abs(s.dauerMin - 20) < 0.1, `${s.dauerMin} min`);
  assert.ok(s.avgHr >= 140 && s.avgHr <= 150);
  assert.equal(s.maxHr, 149);
  assert.ok(Number.isFinite(s.sdnn), 'HRV aus den RR-Intervallen');
  assert.equal(s.spo2, 97.2);

  const { samples, workouts } = r.toSamples({ alsTraining: true, sport: 'laufen' });
  assert.equal(samples.filter((x) => x.type === 'hr').length, 1201);
  assert.equal(samples.filter((x) => x.type === 'hrv').length, 1);
  assert.equal(samples.filter((x) => x.type === 'spo2').length, 1);
  assert.ok(samples.every((x) => x.src === 'Helio Strap'));
  assert.equal(workouts.length, 1);
  assert.equal(workouts[0].sport, 'laufen');
  assert.equal(workouts[0].durMin, 20);
  assert.equal(workouts[0].kind, 'ausdauer');
});

test('Unplausible Pulswerte kommen nicht in die Aufnahme', () => {
  const r = new Recording();
  r.addHeartRate({ bpm: 0, rr: [] });
  r.addHeartRate({ bpm: 300, rr: [] });
  r.addHeartRate({ bpm: null, rr: [] });
  assert.equal(r.summary().n, 0);
});

test('Fehlender Hautkontakt wird gezählt, nicht verschwiegen', () => {
  const r = new Recording();
  for (let i = 0; i < 5; i++) r.addHeartRate({ bpm: 80, kontakt: false, rr: [] });
  assert.equal(r.summary().kontaktLuecken, 5);
});

test('Ohne Training kommt kein Training heraus', () => {
  let t = 0;
  const r = new Recording({ now: () => t });
  for (let i = 0; i < 30; i++) {
    t += 1000;
    r.addHeartRate({ bpm: 70, rr: [] });
  }
  assert.equal(r.toSamples({ alsTraining: true }).workouts.length, 0, 'eine halbe Minute ist kein Training');
});

test('Auf iPhone und iPad sagt die App, warum es nicht geht', () => {
  const st = bleStatus({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari' });
  assert.equal(st.ok, false);
  assert.equal(st.grund, 'ios');
  assert.ok(BLE_GRUND.ios.includes('Safari'));
  assert.equal(bleStatus({ userAgent: 'Chrome', bluetooth: {} }).ok, true);
});

test('Verbinden verlangt einen Klick und fragt nur nach bekannten Diensten', async () => {
  const gefragt = [];
  const nav = {
    userAgent: 'Chrome',
    bluetooth: {
      requestDevice: async (opts) => {
        gefragt.push(opts);
        return {
          name: 'Helio Strap',
          id: 'xy',
          addEventListener() {},
          gatt: {
            connected: true,
            connect: async () => ({
              getPrimaryService: async () => ({
                getCharacteristic: async () => ({
                  addEventListener() {},
                  startNotifications: async () => {},
                  stopNotifications: async () => {},
                  readValue: async () => view(88),
                }),
              }),
            }),
            disconnect() {},
          },
        };
      },
    },
  };
  let akku = null;
  const c = await connect({ nav, onHeartRate: () => {}, onBattery: (v) => { akku = v; } });
  assert.equal(c.name, 'Helio Strap');
  assert.equal(akku, 88);
  assert.deepEqual(gefragt[0].filters, [{ services: [uuidOf(GATT.heartRate.service)] }]);
  await c.trennen();
});

test('Ohne Bluetooth wirft Verbinden einen verständlichen Fehler', async () => {
  await assert.rejects(() => connect({ nav: { userAgent: 'Safari-iPhone; iPhone' } }), /Safari/);
});
