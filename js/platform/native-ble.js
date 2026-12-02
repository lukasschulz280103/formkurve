// Bluetooth in der nativen App (iOS, Android) über @capacitor-community/bluetooth-le.
//
// Die App ist ohne Build-Schritt gebaut und bekommt deshalb das rohe Plugin
// (`Capacitor.Plugins.BluetoothLe`), nicht den BleClient-Wrapper aus npm. Das rohe Plugin
// nimmt Werte als Hex-Text („01 02 0a“) und meldet Benachrichtigungen über Listener mit
// dem Namen `notification|<Gerät>|<Dienst>|<Merkmal>`. `rohClient` gleicht das aus.
//
// Zwei Wege:
//   nativeBleAdapter   Standardprofile (Pulsgurt, Oximeter, Akku) – dieselbe Form wie js/devices/ble.js
//   nativeZeppTransport Amazfit Helio Strap über das Zepp-OS-Protokoll (js/devices/zepp/)
import { GATT, uuidOf, parseHeartRate, parsePulseOx } from '../devices/ble.js';
import { UUID } from '../devices/zepp/protocol.js';

const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');

/** Wert aus dem Plugin als Uint8Array: Hex-Text (iOS, Android) oder DataView (Web-Fallback). */
export function toBytes(v) {
  if (v == null) return new Uint8Array(0);
  if (typeof v === 'string') {
    const s = v.replace(/[^0-9a-f]/gi, '');
    const out = new Uint8Array(s.length >> 1);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  if (v instanceof Uint8Array) return v;
  if (v instanceof DataView) return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
  if (v.buffer) return new Uint8Array(v.buffer);
  return new Uint8Array(0);
}

const dv = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Das rohe Plugin mit einer handlichen Oberfläche. */
export function rohClient(plugin) {
  const listener = [];
  return {
    async init() {
      await plugin.initialize({ androidNeverForLocation: true });
    },
    requestDevice: (opts) => plugin.requestDevice(opts),
    async connect(deviceId, onDisconnect) {
      if (onDisconnect) listener.push(await plugin.addListener(`disconnected|${deviceId}`, () => onDisconnect(deviceId)));
      await plugin.connect({ deviceId });
    },
    async services(deviceId) {
      const r = await plugin.getServices({ deviceId });
      return r?.services || [];
    },
    async mtu(deviceId) {
      try {
        const r = await plugin.getMtu({ deviceId });
        return r?.value || null;
      } catch {
        return null;
      }
    },
    async read(deviceId, service, characteristic) {
      const r = await plugin.read({ deviceId, service, characteristic });
      return toBytes(r?.value);
    },
    async write(deviceId, service, characteristic, bytes, ohneAntwort = false) {
      const fn = ohneAntwort && plugin.writeWithoutResponse ? plugin.writeWithoutResponse : plugin.write;
      await fn.call(plugin, { deviceId, service, characteristic, value: toHex(bytes) });
    },
    async notify(deviceId, service, characteristic, cb) {
      const key = `notification|${deviceId}|${service}|${characteristic}`;
      listener.push(await plugin.addListener(key, (r) => cb(toBytes(r?.value))));
      await plugin.startNotifications({ deviceId, service, characteristic });
    },
    async stop(deviceId, service, characteristic) {
      await plugin.stopNotifications({ deviceId, service, characteristic }).catch(() => {});
    },
    async disconnect(deviceId) {
      for (const l of listener.splice(0)) await l?.remove?.();
      await plugin.disconnect({ deviceId }).catch(() => {});
    },
  };
}

export function nativeBleAdapter(plugin) {
  const ble = rohClient(plugin);
  return {
    async connect({ onHeartRate = null, onPulseOx = null, onBattery = null, onDisconnect = null, deviceId = null } = {}) {
      await ble.init();
      // Bekanntes Gerät: direkt verbinden, ohne Auswahl
      const device = deviceId ? { deviceId, name: null } : await ble.requestDevice({ services: [uuidOf(GATT.heartRate.service)], optionalServices: [uuidOf(GATT.battery.service), uuidOf(GATT.pulseOx.service)] });
      await ble.connect(device.deviceId, onDisconnect);
      const offen = [];
      const abo = async (svc, chr, fn) => {
        try {
          await ble.notify(device.deviceId, uuidOf(svc), uuidOf(chr), (b) => fn(dv(b)));
          offen.push([svc, chr]);
        } catch {
          // Dienst nicht vorhanden – wie im Browser kein Fehler
        }
      };
      if (onHeartRate) await abo(GATT.heartRate.service, GATT.heartRate.measurement, (v) => onHeartRate(parseHeartRate(v)));
      if (onPulseOx) await abo(GATT.pulseOx.service, GATT.pulseOx.continuous, (v) => onPulseOx(parsePulseOx(v)));
      if (onBattery) {
        try {
          const b = await ble.read(device.deviceId, uuidOf(GATT.battery.service), uuidOf(GATT.battery.level));
          onBattery(b[0]);
        } catch {
          // kein Batteriedienst
        }
      }
      return {
        name: device.name || 'Gerät',
        id: device.deviceId,
        async trennen() {
          for (const [svc, chr] of offen) await ble.stop(device.deviceId, uuidOf(svc), uuidOf(chr));
          await ble.disconnect(device.deviceId);
        },
      };
    },
  };
}

/**
 * Transport für den Helio Strap (Form siehe js/devices/zepp/session.js).
 * Merkmale werden über alle Dienste gesucht, nicht in einem bestimmten vermutet.
 * `deviceId` aus einer früheren Verbindung verbindet ohne Auswahldialog wieder.
 */
export async function nativeZeppTransport(plugin, { deviceId = null, onDisconnect = null } = {}) {
  const ble = rohClient(plugin);
  await ble.init();
  let name = null;
  if (!deviceId) {
    const d = await ble.requestDevice({ namePrefix: 'Amazfit Helio', optionalServices: [UUID.service, UUID.hrService, UUID.battService] });
    deviceId = d.deviceId;
    name = d.name;
  }
  await ble.connect(deviceId, onDisconnect);
  const dienstVon = new Map();
  const eig = new Map();
  for (const s of await ble.services(deviceId)) {
    for (const c of s.characteristics || []) {
      const u = String(c.uuid).toLowerCase();
      dienstVon.set(u, String(s.uuid).toLowerCase());
      eig.set(u, c.properties || {});
    }
  }
  const svc = (uuid) => {
    const s = dienstVon.get(uuid);
    if (!s) throw new Error(`Merkmal ${uuid} fehlt am Band`);
    return s;
  };
  const mtu = await ble.mtu(deviceId);
  return {
    name: name || 'Amazfit Helio Strap',
    deviceId,
    nutzlast: Math.min(512, Math.max(20, (mtu || 23) - 3)),
    write: (uuid, bytes) => ble.write(deviceId, svc(uuid), uuid, bytes, Boolean(eig.get(uuid)?.writeWithoutResponse) && !eig.get(uuid)?.write),
    subscribe: (uuid, cb) => ble.notify(deviceId, svc(uuid), uuid, cb),
    disconnect: () => ble.disconnect(deviceId),
  };
}
