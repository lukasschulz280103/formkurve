// Eine Schicht zwischen der App und dem, worauf sie läuft.
//
// Heute läuft Formkurve als Web-App im Browser. Als iPhone-App (Gerüst in `native/`)
// und als Labor-Oberfläche am PC braucht sie an genau vier Stellen etwas anderes:
//
//   bluetooth   Browser: Web Bluetooth. iPhone: CoreBluetooth über ein Capacitor-Plugin.
//   health      Browser: Import aus Datei oder Kurzbefehl. iPhone: HealthKit direkt.
//   files       Browser: Download. iPhone: Teilen-Dialog. Labor: Server.
//   hintergrund Browser: nur während die Seite offen ist. iPhone: Background-Fetch.
//
// Alles andere – Modell, Oberfläche, Speicher, Abgleich – bleibt gleich. Die App fragt
// `capabilities()`, statt den Browser zu raten, und ruft die Adapter über `platform()`.
// Ein Adapter, den es nicht gibt, meldet sich mit `verfügbar: false` und einem Grund,
// den man anzeigen kann; es gibt keine stillen Ausfälle.
import { bleStatus, connect as bleConnect } from '../devices/ble.js';

export const UMGEBUNG = {
  web: 'web', // Browser, auch als installierte PWA
  ios: 'ios', // native App über Capacitor
  android: 'android',
  labor: 'labor', // Oberfläche am PC gegen ein eigenes Backend
};

/** Wo laufen wir? Native Hüllen setzen `globalThis.Capacitor`. */
export function umgebung(global = globalThis) {
  const cap = global.Capacitor;
  if (cap?.getPlatform) {
    const p = cap.getPlatform();
    if (p === 'ios') return UMGEBUNG.ios;
    if (p === 'android') return UMGEBUNG.android;
  }
  if (global.FORMKURVE_LABOR) return UMGEBUNG.labor;
  return UMGEBUNG.web;
}

/** Was hier geht und was nicht – mit Grund, damit die Oberfläche es sagen kann. */
export function capabilities(global = globalThis) {
  const env = umgebung(global);
  const ble = bleStatus(global.navigator);
  const nativeBle = Boolean(global.Capacitor?.isPluginAvailable?.('BluetoothLe'));
  const nativeHealth = Boolean(global.Capacitor?.isPluginAvailable?.('Health'));
  return {
    umgebung: env,
    bluetooth: {
      verfügbar: ble.ok || nativeBle,
      weg: nativeBle ? 'native' : ble.ok ? 'web' : null,
      grund: ble.ok || nativeBle ? null : ble.grund,
    },
    health: {
      // Lesen direkt aus HealthKit gibt es nur native; im Browser bleibt der Import
      verfügbar: true,
      weg: nativeHealth ? 'healthkit' : 'import',
    },
    // Amazfit Helio Strap über das Zepp-OS-Protokoll: native immer, im Browser nur mit Web Bluetooth (Chrome)
    zepp: {
      verfügbar: ble.ok || nativeBle,
      weg: nativeBle ? 'native' : ble.ok ? 'web' : null,
      grund: ble.ok || nativeBle ? null : ble.grund,
    },
    hintergrund: { verfügbar: env === UMGEBUNG.ios || env === UMGEBUNG.android, weg: nativeBle ? 'native' : null },
    dateien: { verfügbar: true, weg: env === UMGEBUNG.ios || env === UMGEBUNG.android ? 'share' : 'download' },
    backend: { verfügbar: env === UMGEBUNG.labor, weg: env === UMGEBUNG.labor ? 'api' : null },
  };
}

/**
 * Die Adapter. Jeder hat dieselbe Form, egal wer ihn erfüllt:
 *   bluetooth.connect(opts) → { name, trennen() }
 *   health.read({ von, bis, typen }) → { samples, workouts }
 */
export function platform(global = globalThis) {
  const caps = capabilities(global);
  return {
    caps,
    bluetooth: {
      async connect(opts) {
        if (caps.bluetooth.weg === 'native') {
          const plugin = global.Capacitor.Plugins.BluetoothLe;
          const { nativeBleAdapter } = await import('./native-ble.js');
          return nativeBleAdapter(plugin).connect(opts);
        }
        return bleConnect({ nav: global.navigator, ...opts });
      },
    },
    zepp: {
      /**
       * Verbinden, anmelden, Uhr stellen. Liefert { session, akku, name, deviceId }.
       * `deviceId` (nur native) verbindet ein bekanntes Band ohne Auswahl wieder.
       */
      async verbinden({ authKey, deviceId = null, onDisconnect = null, log } = {}) {
        const { verbinden, webTransport } = await import('../devices/zepp/session.js');
        let transport;
        if (caps.zepp.weg === 'native') {
          const { nativeZeppTransport } = await import('./native-ble.js');
          transport = await nativeZeppTransport(global.Capacitor.Plugins.BluetoothLe, { deviceId, onDisconnect });
        } else if (caps.zepp.weg === 'web') {
          transport = await webTransport(global.navigator, { onDisconnect, deviceId });
        } else {
          throw new Error('Bluetooth ist hier nicht verfügbar');
        }
        try {
          const { session, akku } = await verbinden(transport, authKey, { log });
          return { session, akku, name: transport.name, deviceId: transport.deviceId || null };
        } catch (e) {
          await Promise.resolve(transport.disconnect?.()).catch(() => {});
          throw e;
        }
      },
    },
    health: {
      /** Leserechte erbitten (iOS fragt nur beim ersten Mal; danach steht es in den Einstellungen). */
      async verbinden() {
        if (caps.health.weg !== 'healthkit') throw new Error('Apple Health direkt geht nur in der App. Im Browser: Health-Export importieren.');
        const { healthKitAdapter } = await import('./native-health.js');
        const hk = healthKitAdapter(global.Capacitor.Plugins.Health);
        if (!(await hk.verfuegbar())) throw new Error('Health ist auf diesem Gerät nicht verfügbar.');
        await hk.authorize();
        return hk;
      },
      async read(args) {
        if (caps.health.weg !== 'healthkit') throw new Error('Hier liest die App Apple Health nur über den Export oder den Kurzbefehl.');
        const { healthKitAdapter } = await import('./native-health.js');
        const hk = healthKitAdapter(global.Capacitor.Plugins.Health);
        // Ohne Freigabe liefert Health stumm nichts – also sicherstellen (fragt nur beim ersten Mal)
        await hk.authorize().catch(() => {});
        return hk.read(args);
      },
    },
  };
}
