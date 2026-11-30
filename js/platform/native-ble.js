// Bluetooth in der nativen App (iOS, Android) über @capacitor-community/bluetooth-le.
//
// Dieselbe Form wie js/devices/ble.js, damit die Oberfläche nicht weiß, wer liefert:
// Dienste und Merkmale sind dieselben GATT-UUIDs, die Rohbytes gehen durch dieselben
// Parser. Nur das Abonnieren sieht anders aus.
import { GATT, uuidOf, parseHeartRate, parsePulseOx } from '../devices/ble.js';

const dv = (value) => (value instanceof DataView ? value : new DataView(value.buffer || value));

export function nativeBleAdapter(plugin) {
  return {
    async connect({ onHeartRate = null, onPulseOx = null, onBattery = null, onDisconnect = null } = {}) {
      await plugin.initialize();
      const device = await plugin.requestDevice({ services: [uuidOf(GATT.heartRate.service)], optionalServices: [uuidOf(GATT.battery.service), uuidOf(GATT.pulseOx.service)] });
      await plugin.connect({ deviceId: device.deviceId, onDisconnect });
      const offen = [];
      const abo = async (svc, chr, fn) => {
        try {
          await plugin.startNotifications({ deviceId: device.deviceId, service: uuidOf(svc), characteristic: uuidOf(chr) }, (v) => fn(dv(v)));
          offen.push([svc, chr]);
        } catch {
          // Dienst nicht vorhanden – wie im Browser kein Fehler
        }
      };
      if (onHeartRate) await abo(GATT.heartRate.service, GATT.heartRate.measurement, (v) => onHeartRate(parseHeartRate(v)));
      if (onPulseOx) await abo(GATT.pulseOx.service, GATT.pulseOx.continuous, (v) => onPulseOx(parsePulseOx(v)));
      if (onBattery) {
        try {
          const v = await plugin.read({ deviceId: device.deviceId, service: uuidOf(GATT.battery.service), characteristic: uuidOf(GATT.battery.level) });
          onBattery(dv(v).getUint8(0));
        } catch {
          // kein Batteriedienst
        }
      }
      return {
        name: device.name || 'Gerät',
        id: device.deviceId,
        async trennen() {
          for (const [svc, chr] of offen) {
            try {
              await plugin.stopNotifications({ deviceId: device.deviceId, service: uuidOf(svc), characteristic: uuidOf(chr) });
            } catch {
              // schon getrennt
            }
          }
          await plugin.disconnect({ deviceId: device.deviceId }).catch(() => {});
        },
      };
    },
  };
}
