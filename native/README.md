# Formkurve als iPhone-App

Die App läuft heute als Web-App. Als iPhone-App bringt sie drei Dinge, die der Browser
nicht kann: **Bluetooth direkt** (CoreBluetooth statt Web Bluetooth, das es in Safari nicht
gibt), **HealthKit direkt** (statt Exportdatei oder Kurzbefehl) und **Hintergrundarbeit**
(nachts Werte holen, ohne dass jemand die App öffnet).

Dieser Ordner ist das Gerüst dafür. Gebaut wird es auf einem Mac mit Xcode; in dieser
Umgebung lässt sich das nicht erzeugen, deshalb steht hier der Weg und nicht das Ergebnis.

## Der Weg

```bash
npm i -D @capacitor/cli @capacitor/core @capacitor/ios
npx cap init Formkurve app.formkurve --web-dir ../dist/pages
npx cap add ios
npm i @capacitor-community/bluetooth-le        # CoreBluetooth
npm i @capgo/capacitor-health                  # Apple Health (iOS) und Health Connect (Android) lesen
npx cap sync ios && npx cap open ios           # danach in Xcode signieren und starten
```

`--web-dir ../dist/pages` ist der gebündelte Stand aus `node tools/build.mjs`: dieselben
elf Dateien, die auch auf GitHub Pages liegen. Die App ist also nicht neu geschrieben,
sondern dieselbe – nur in einer Hülle, die an die Geräte darf.

## Was im Code schon vorbereitet ist

| Datei | Rolle |
| --- | --- |
| `js/platform/index.js` | `capabilities()` sagt, was hier geht und warum nicht; `platform()` gibt die passenden Adapter |
| `js/platform/native-ble.js` | Bluetooth über `@capacitor-community/bluetooth-le`, dieselben GATT-UUIDs und Parser wie im Browser |
| `js/platform/native-health.js` | Apple Health / Health Connect lesen über `@capgo/capacitor-health` (Plugin-Name `Health`), Ergebnis im Format des Imports (`{ samples, workouts }`) |
| `js/devices/ble.js` | die Datenformate der Bluetooth SIG – plattformunabhängig, voll getestet |
| `js/devices/zepp/` | Amazfit Helio Strap über das Zepp-OS-Protokoll; der Transport dafür ist `nativeZeppTransport` in `js/platform/native-ble.js` |

Die Oberfläche fragt nie den Browser ab, sondern `capabilities()`. Darum bleibt sie
unverändert, wenn die native Hülle dazukommt.

## Was in die App-Konfiguration muss

`Info.plist` (Xcode legt die Datei an, diese Schlüssel kommen dazu):

| Schlüssel | Text, der dem Nutzer gezeigt wird |
| --- | --- |
| `NSBluetoothAlwaysUsageDescription` | „Formkurve verbindet sich mit deinem Band oder Pulsgurt, um Puls und HRV zu messen.“ |
| `NSHealthShareUsageDescription` | „Formkurve liest Puls, HRV, Schlaf, Schritte und Energie aus Health, um deine Tagesform zu berechnen.“ |
| `NSHealthUpdateUsageDescription` | verlangt das Plugin, auch wenn Formkurve nichts schreibt: „Formkurve schreibt keine Daten nach Health.“ |
| `NSLocationWhenInUseUsageDescription` | „Formkurve nutzt deinen ungefähren Ort (auf 1 km gerundet) für Wetter, Luftqualität und Pollen und um Reisen zu erkennen.“ |
| `UIBackgroundModes` | `bluetooth-central`, wenn während einer Messung oder beim Holen des Verlaufs vom Helio Strap der Bildschirm aus sein darf |

HealthKit braucht außerdem die Capability „HealthKit“ im Xcode-Projekt und einen
Eintrag in `entitlements`.

## Was Apple prüft

- **Zweck der Health-Daten:** Apple verlangt, dass Gesundheitsdaten nur für die
  angegebene Funktion benutzt werden und nicht in Werbung oder an Dritte gehen. Das ist
  hier ohnehin so: die Daten liegen auf dem Gerät, der Abgleich ist Ende-zu-Ende
  verschlüsselt.
- **Kein Medizinprodukt:** Die Beschreibung darf keine Diagnose, Behandlung oder
  Überwachung von Krankheiten versprechen. Die Texte in der App halten das ein
  (`docs/standards.md`, Abschnitt „Was Formkurve nicht ist“).
- **Kontolöschung in der App:** Pflicht, wenn es ein Konto gibt – vorhanden unter
  Profil → Konto.

## Was bleibt, wie es ist

Speicher (IndexedDB), Verschlüsselung, Abgleich, Modell und Oberfläche. Die native App
ist kein zweites Produkt, sondern dieselbe App mit mehr Zugängen.

## Helio Strap in der App testen

1. App wie oben bauen und auf dem iPhone starten (echtes Gerät, der Simulator hat kein Bluetooth).
2. Zepp-App schließen oder dort Bluetooth ausschalten – sonst hält Zepp die Verbindung.
3. Profil → Geräte → Amazfit Helio Strap direkt: Schlüssel eintragen, „Band suchen und verbinden“, dann „Verlauf holen“.
4. Klappt die Anmeldung nicht: „Schlüssel passt nicht“ heißt neu auslesen; eine Zeitüberschreitung heißt meist, dass ein anderes Telefon verbunden ist.

Das Plugin gibt Werte als Hex-Text weiter; `rohClient` in `native-ble.js` übersetzt das. Gebraucht wird nur das rohe Plugin (`Capacitor.Plugins.BluetoothLe`), kein npm-Import im Web-Code.
