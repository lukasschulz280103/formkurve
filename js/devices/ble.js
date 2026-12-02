// Geräte direkt über Bluetooth lesen – ohne Umweg über Apple Health.
//
// Benutzt werden ausschließlich die **standardisierten** GATT-Profile der Bluetooth SIG,
// so wie Sportgeräte und Pulsgurte sie sprechen:
//   0x180D Heart Rate        → 0x2A37 Heart Rate Measurement (Puls, RR-Intervalle)
//   0x180F Battery           → 0x2A19 Battery Level
//   0x1822 Pulse Oximeter    → 0x2A5F PLX Continuous, 0x2A5E PLX Spot-Check (SpO₂, Puls)
//   0x1809 Health Thermometer→ 0x2A1C Temperature Measurement
//   0x181D Weight Scale      → 0x2A9D Weight Measurement
//   0x1814 Running Speed     → 0x2A53 RSC Measurement (Schrittfrequenz, Tempo)
//
// Aus den RR-Intervallen lässt sich die HRV (SDNN) direkt berechnen – dieselbe Größe,
// die unter LOINC 80404-7 läuft. Das ist der eigentliche Gewinn: eine Messung, die
// sonst nur das Band nachts macht, geht hier live.
//
// Grenzen, die kein Code wegzaubert:
//   * Der Amazfit Helio Strap sendet seinen Puls nur im **Pulsübertragungs-Modus**
//     („Heart rate broadcast“, in der Zepp-App zu aktivieren). Dann ist er ein ganz
//     normaler Pulssensor und hier lesbar. Schlafphasen, nächtliche HRV, SpO₂ und
//     Schritte liegen dagegen in Zepps eigenem Protokoll – die kommen weiter nur
//     über Zepp und Apple Health.
//   * Web Bluetooth gibt es in Chrome und Edge (Windows, macOS, Linux, Android),
//     **nicht** in Safari und nicht auf dem iPhone. Dort braucht es die native App.
const UUID16 = (n) => `0000${n}-0000-1000-8000-00805f9b34fb`;

export const GATT = {
  heartRate: { service: 0x180d, measurement: 0x2a37 },
  battery: { service: 0x180f, level: 0x2a19 },
  pulseOx: { service: 0x1822, continuous: 0x2a5f, spot: 0x2a5e },
  thermometer: { service: 0x1809, measurement: 0x2a1c },
  weight: { service: 0x181d, measurement: 0x2a9d },
  running: { service: 0x1814, measurement: 0x2a53 },
};

export const uuidOf = (n) => (typeof n === 'number' ? UUID16(n.toString(16).padStart(4, '0')) : n);

/** Gibt es Web Bluetooth hier? Sonst sagt die App, woran es liegt. */
export function bleStatus(nav = globalThis.navigator) {
  const ua = String(nav?.userAgent || '');
  const iOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (nav?.maxTouchPoints || 0) > 1);
  if (nav?.bluetooth) return { ok: true, grund: null, iOS };
  if (iOS) return { ok: false, grund: 'ios', iOS };
  if (!globalThis.isSecureContext) return { ok: false, grund: 'unsicher', iOS };
  return { ok: false, grund: 'fehlt', iOS };
}

export const BLE_GRUND = {
  ios: 'Safari auf iPhone und iPad kann kein Bluetooth. Daten kommen hier über Zepp → Apple Health.',
  unsicher: 'Bluetooth geht nur über HTTPS. Auf der GitHub-Pages-Adresse ist das erfüllt.',
  fehlt: 'Dieser Browser kann kein Web Bluetooth. Chrome oder Edge auf Windows, macOS, Linux oder Android können es.',
};

// ---------------------------------------------------------------------------
// Die Datenformate der Bluetooth SIG

/**
 * 0x2A37 Heart Rate Measurement.
 * Flags: Bit0 Puls 16-bit, Bit1/2 Sensorkontakt, Bit3 Energie, Bit4 RR-Intervalle.
 */
export function parseHeartRate(view) {
  const flags = view.getUint8(0);
  let i = 1;
  const bpm = flags & 0x01 ? view.getUint16(i, true) : view.getUint8(i);
  i += flags & 0x01 ? 2 : 1;
  const kontaktBekannt = Boolean(flags & 0x04);
  const kontakt = kontaktBekannt ? Boolean(flags & 0x02) : null;
  let energie = null;
  if (flags & 0x08) {
    energie = view.getUint16(i, true);
    i += 2;
  }
  const rr = [];
  if (flags & 0x10) {
    for (; i + 1 < view.byteLength; i += 2) {
      // RR kommt in 1/1024 Sekunden
      rr.push(Math.round((view.getUint16(i, true) / 1024) * 1000));
    }
  }
  return { bpm, kontakt, energie, rr };
}

/** SFLOAT nach IEEE 11073-20601: 12 Bit Mantisse, 4 Bit Exponent. */
export function sfloat(raw) {
  let mantisse = raw & 0x0fff;
  let exponent = raw >> 12;
  if (exponent >= 0x8) exponent -= 0x10;
  if (mantisse >= 0x0800) mantisse -= 0x1000;
  if (mantisse === 0x07ff) return NaN;
  return mantisse * 10 ** exponent;
}

/** FLOAT nach IEEE 11073-20601: 24 Bit Mantisse, 8 Bit Exponent. */
export function ieeeFloat(raw) {
  let mantisse = raw & 0x00ffffff;
  let exponent = raw >> 24;
  if (exponent >= 0x80) exponent -= 0x100;
  if (mantisse >= 0x800000) mantisse -= 0x1000000;
  return mantisse * 10 ** exponent;
}

/** 0x2A5F / 0x2A5E Pulsoxymetrie: SpO₂ und Puls als SFLOAT. */
export function parsePulseOx(view) {
  const spo2 = sfloat(view.getUint16(1, true));
  const pr = sfloat(view.getUint16(3, true));
  return {
    spo2: Number.isFinite(spo2) ? Math.round(spo2 * 10) / 10 : null,
    bpm: Number.isFinite(pr) ? Math.round(pr) : null,
  };
}

/** 0x2A1C Temperatur: FLOAT, Bit0 der Flags sagt Fahrenheit. */
export function parseTemperature(view) {
  const flags = view.getUint8(0);
  const wert = ieeeFloat(view.getUint32(1, true));
  if (!Number.isFinite(wert)) return null;
  return flags & 0x01 ? Math.round(((wert - 32) / 1.8) * 100) / 100 : Math.round(wert * 100) / 100;
}

/** 0x2A9D Gewicht: Bit0 der Flags sagt Pfund, sonst Kilogramm in 5-Gramm-Schritten. */
export function parseWeight(view) {
  const flags = view.getUint8(0);
  const roh = view.getUint16(1, true);
  const kg = flags & 0x01 ? roh * 0.01 * 0.45359237 : roh * 0.005;
  return Math.round(kg * 100) / 100;
}

/** 0x2A53 Laufen: Tempo in m/s und Schrittfrequenz je Minute. */
export function parseRunning(view) {
  const flags = view.getUint8(0);
  const tempo = view.getUint16(1, true) / 256;
  const kadenz = view.getUint8(3);
  const out = { mps: Math.round(tempo * 100) / 100, spm: kadenz };
  if (flags & 0x01) out.schrittlaengeCm = view.getUint16(4, true);
  if (flags & 0x02) out.distanzM = view.getUint32(flags & 0x01 ? 6 : 4, true) / 10;
  return out;
}

// ---------------------------------------------------------------------------
// HRV aus RR-Intervallen

/**
 * SDNN: Standardabweichung der RR-Intervalle in Millisekunden – dieselbe Größe,
 * die das Band nachts meldet (LOINC 80404-7). Unplausible Intervalle fliegen raus,
 * sonst machen ein paar Aussetzer aus einer ruhigen Messung eine wilde.
 */
export function sdnn(rr, { min = 300, max = 2000, maxSprung = 0.25 } = {}) {
  const gut = [];
  let vorher = null;
  for (const x of rr) {
    if (!Number.isFinite(x) || x < min || x > max) continue;
    if (vorher !== null && Math.abs(x - vorher) / vorher > maxSprung) {
      vorher = x;
      continue;
    }
    gut.push(x);
    vorher = x;
  }
  if (gut.length < 20) return { sdnn: null, rmssd: null, n: gut.length };
  const m = gut.reduce((a, b) => a + b, 0) / gut.length;
  const varianz = gut.reduce((a, b) => a + (b - m) ** 2, 0) / (gut.length - 1);
  let quad = 0;
  for (let i = 1; i < gut.length; i++) quad += (gut[i] - gut[i - 1]) ** 2;
  return {
    sdnn: Math.round(Math.sqrt(varianz) * 10) / 10,
    rmssd: Math.round(Math.sqrt(quad / (gut.length - 1)) * 10) / 10,
    n: gut.length,
    hr: Math.round(60000 / m),
  };
}

// ---------------------------------------------------------------------------
// Eine Aufnahme

/**
 * Sammelt, was während einer Messung hereinkommt, und macht daraus Messwerte
 * im Format der App – dieselben Pakete, die auch ein Import liefert.
 */
export class Recording {
  constructor({ quelle = 'Bluetooth', now = () => Date.now() } = {}) {
    this.quelle = quelle;
    this.now = now;
    this.start = now();
    this.ende = null;
    this.hr = []; // { t, bpm }
    this.rr = [];
    this.spo2 = [];
    this.kontaktLuecken = 0;
  }

  addHeartRate(mess, t = this.now()) {
    if (!mess || !Number.isFinite(mess.bpm) || mess.bpm < 25 || mess.bpm > 240) return;
    this.hr.push({ t, bpm: mess.bpm });
    if (mess.kontakt === false) this.kontaktLuecken++;
    for (const x of mess.rr || []) this.rr.push(x);
    this.ende = t;
  }

  addPulseOx(mess, t = this.now()) {
    if (Number.isFinite(mess?.spo2) && mess.spo2 > 50 && mess.spo2 <= 100) this.spo2.push({ t, v: mess.spo2 });
    if (Number.isFinite(mess?.bpm)) this.addHeartRate({ bpm: mess.bpm, rr: [] }, t);
  }

  get dauerMin() {
    return this.ende ? (this.ende - this.start) / 60000 : 0;
  }

  /** Mittelwert, Höchstwert und HRV der Aufnahme. */
  summary() {
    const bpm = this.hr.map((x) => x.bpm);
    const v = sdnn(this.rr);
    return {
      n: bpm.length,
      dauerMin: Math.round(this.dauerMin * 10) / 10,
      avgHr: bpm.length ? Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length) : null,
      maxHr: bpm.length ? Math.max(...bpm) : null,
      minHr: bpm.length ? Math.min(...bpm) : null,
      sdnn: v.sdnn,
      rmssd: v.rmssd,
      rrN: v.n,
      spo2: this.spo2.length ? Math.round((this.spo2.reduce((a, x) => a + x.v, 0) / this.spo2.length) * 10) / 10 : null,
      kontaktLuecken: this.kontaktLuecken,
    };
  }

  /**
   * Die Aufnahme als Messwerte und, wenn gewünscht, als Training.
   * Puls wird zu Sekundenwerten, HRV und SpO₂ als je ein Wert für das Fenster.
   */
  toSamples({ alsTraining = false, sport = 'andere' } = {}) {
    const src = this.quelle;
    const samples = this.hr.map((x) => ({ type: 'hr', t: x.t, e: x.t, v: x.bpm, src }));
    for (const x of this.spo2) samples.push({ type: 'spo2', t: x.t, e: x.t, v: x.v, src });
    const s = this.summary();
    if (Number.isFinite(s.sdnn)) samples.push({ type: 'hrv', t: this.start, e: this.ende || this.start, v: s.sdnn, src });
    const workouts = [];
    if (alsTraining && s.dauerMin >= 1) {
      workouts.push({
        t: this.start,
        e: this.ende || this.start,
        src,
        kind: sport === 'laufen' || sport === 'radfahren' ? 'ausdauer' : 'andere',
        sport,
        durMin: Math.round(s.dauerMin),
        avgHr: s.avgHr,
        maxHr: s.maxHr,
        live: true,
      });
    }
    return { samples, workouts, summary: s };
  }
}

// ---------------------------------------------------------------------------
// Verbinden

/**
 * Ein Gerät auswählen und die Dienste öffnen, die es hat.
 * Der Browser zeigt dafür seinen eigenen Auswahldialog – ohne Klick des Nutzers
 * geht hier nichts, und gescannt wird nichts im Hintergrund.
 */
export async function connect({
  nav = globalThis.navigator,
  onHeartRate = null,
  onPulseOx = null,
  onBattery = null,
  onDisconnect = null,
  dienste = ['heartRate'],
  deviceId = null,
} = {}) {
  const st = bleStatus(nav);
  if (!st.ok) throw new Error(BLE_GRUND[st.grund] || 'Bluetooth geht hier nicht.');
  const haupt = dienste.map((k) => uuidOf(GATT[k].service));
  // Ein bekanntes Gerät ohne Auswahldialog wieder verbinden, wo der Browser das erlaubt
  const bekannt = deviceId && nav.bluetooth.getDevices ? (await nav.bluetooth.getDevices().catch(() => [])).find((d) => d.id === deviceId) : null;
  const device = bekannt || await nav.bluetooth.requestDevice({
    filters: haupt.map((s) => ({ services: [s] })),
    optionalServices: [uuidOf(GATT.battery.service), uuidOf(GATT.pulseOx.service), uuidOf(GATT.running.service)],
  });
  const server = await device.gatt.connect();
  const abos = [];
  const sicher = async (fn) => {
    try {
      return await fn();
    } catch {
      return null; // Dienst nicht vorhanden: das ist normal, nicht jedes Gerät hat alles
    }
  };
  if (onHeartRate) {
    await sicher(async () => {
      const svc = await server.getPrimaryService(uuidOf(GATT.heartRate.service));
      const ch = await svc.getCharacteristic(uuidOf(GATT.heartRate.measurement));
      ch.addEventListener('characteristicvaluechanged', (e) => onHeartRate(parseHeartRate(e.target.value)));
      await ch.startNotifications();
      abos.push(ch);
    });
  }
  if (onPulseOx) {
    await sicher(async () => {
      const svc = await server.getPrimaryService(uuidOf(GATT.pulseOx.service));
      const ch = await svc.getCharacteristic(uuidOf(GATT.pulseOx.continuous));
      ch.addEventListener('characteristicvaluechanged', (e) => onPulseOx(parsePulseOx(e.target.value)));
      await ch.startNotifications();
      abos.push(ch);
    });
  }
  if (onBattery) {
    await sicher(async () => {
      const svc = await server.getPrimaryService(uuidOf(GATT.battery.service));
      const ch = await svc.getCharacteristic(uuidOf(GATT.battery.level));
      const v = await ch.readValue();
      onBattery(v.getUint8(0));
      ch.addEventListener('characteristicvaluechanged', (e) => onBattery(e.target.value.getUint8(0)));
      await sicher(() => ch.startNotifications());
    });
  }
  if (onDisconnect) device.addEventListener('gattserverdisconnected', onDisconnect);
  return {
    name: device.name || 'Unbenanntes Gerät',
    id: device.id,
    device,
    async trennen() {
      for (const ch of abos) {
        try {
          await ch.stopNotifications();
        } catch {
          // schon getrennt
        }
      }
      if (device.gatt.connected) device.gatt.disconnect();
    },
  };
}
