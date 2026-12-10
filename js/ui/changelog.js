// Was sich mit jeder Version geändert hat, neueste zuerst. Beim Release oben einen Eintrag ergänzen;
// ein Test prüft, dass der erste Eintrag zur Versionsnummer passt.
export const CHANGELOG = [
  { v: '0.36.0', items: [
    'Karte bei der Aufnahme und in der Detailansicht: freie Karten von OpenFreeMap, ohne Konto und Cookies; abschaltbar im Startblatt.',
    'GPS wandert im Stand nicht mehr: Ruhe laut GPS-Geschwindigkeit, Mindestabstand nach Genauigkeit, Ausreißer- und Sprungfilter. Im Stand zeigt die Pace „–“.',
  ] },
  { v: '0.35.0', items: [
    'Training direkt in der App aufnehmen: Sportart wählen, Countdown, große Stoppuhr, Distanz und Pace per GPS, Puls live vom Band oder Gurt, Runden, Pause – und danach speichern wie bei Strava mit Titel, Beschreibung und Anstrengung.',
    'Während einer Aufnahme stemmt die Hantel im Reiter „Training“ Gewichte; verkleinert bleibt eine Leiste über den Reitern. Die Aufnahme übersteht das Schließen der App.',
    'Jede Einheit hat jetzt Titel, Beschreibung und Anstrengung (1–10); aufgenommene zeigen Strecke, Kilometer-Abschnitte und Runden.',
  ] },
  { v: '0.34.0', items: [
    'Anonyme Testdaten gehen nach einmaliger Zustimmung automatisch einmal am Tag ans Backend – mit groben Körperdaten (Geschlecht, Altersgruppe, Größe, Gewicht, BMI, Gerätetyp), damit sich nach Gruppen auswerten lässt. Kein Name, kein Datum, nur für den Betreiber lesbar.',
    'Startwerte aus dem Pool zuerst aus der eigenen Gruppe (Geschlecht, Jahrzehnt).',
    'Die App merkt sich Seite und Scrollhöhe: zurück aus Karten, Profil, Reitern und nach dem Check-in geht es an dieselbe Stelle, auch nach einem Neustart.',
  ] },
  { v: '0.33.0', items: [
    'Abgleich mit deinem Gefühl: Recovery, Strain und Schlafbedarf lernen aus deinen Checks, wie stark sie bei dir ausschlagen sollen, und passen sich automatisch an (Profil → Einsichten, abschaltbar).',
    'Neue Abendfrage „Wie anstrengend war der Tag körperlich?“ für den Strain; „Wie aufgewacht?“ steht im Morgencheck jetzt weiter vorn – Nächte ohne Wecker zeigen deinen echten Schlafbedarf.',
    'Anonyme Testdaten exportieren (je Tag gerundete Zahlen, kein Datum) und im Pool nur die gelernten Werte teilen; daraus entstehen bessere Startwerte für alle.',
  ] },
  { v: '0.32.0', items: [
    'Karten direkt auf „Heute“ bearbeiten: lange drücken, dann am Griff verschieben, Größe antippen oder mit „–“ ausblenden – wie Widgets auf dem iPhone. Auch das Logbuch von heute lässt sich verschieben.',
    'Stress & Tagesverlauf: statt des grauen Schlafbalkens stehen die Schlafphasen (Wach, REM, Kern, Tief) unter der Kurve. Kurven in 10-Minuten-Abschnitten statt 5, „Last je Minute“ entfällt – Last nur noch auflaufend.',
    'Profilbild oben rechts etwas größer.',
  ] },
  { v: '0.31.0', items: [
    'Temperatur: Die Außentemperatur der Nacht zählt nicht mehr zur Infektgefahr, die Hauttemperatur vom Band nicht mehr zu Erholung und Warnungen. Gerechnet wird nur mit gemessener Körpertemperatur (Thermometer, Apple Health) – und nur, wenn es sie gibt.',
    'Profil ist kein Reiter mehr: Profilbild oben rechts auf „Heute“, darüber der große Titel „Daily Overview“.',
    'Kopf wie in Apple Health: großer Titel, der beim Scrollen unter eine milchige Leiste wandert und dort klein erscheint; oben über den Rand ziehen lässt ihn wachsen. Unterseiten mit „‹ Profil“ bzw. „‹ Heute“.',
  ] },
  { v: '0.30.0', items: [
    '„War das Sport?“ neu: Tag und Uhrzeit groß oben, darunter der Puls rund um den Abschnitt mit dem Abschnitt hervorgehoben, Kennzahlen als kleine Marken; Zeit anpassen nur bei Bedarf.',
    'Uhrzeiten wieder mit Rädern wie in der Uhr-App des iPhones – Stunde und Minute drehen, Minuten in 5er-Schritten.',
    'Training → Diese Woche: Säulen stehen jetzt fest auf einer Linie, die Minuten darüber. Waagrecht wischen wechselt die Woche; ein Tipp auf einen Tag öffnet ihn mit seinen Einheiten, offenen Fragen der Erkennung und „Training eintragen“ für genau diesen Tag.',
  ] },
  { v: '0.29.1', items: [
    'Behoben: Ein Tipp auf „Details“ bei einem Zusammenhang unter Einsichten ließ die ganze App einfrieren (p- und q-Werte mit drei Nachkommastellen brachten die Zahlenformatierung zum Absturz).',
    'Stürzt künftig eine einzelne Ansicht ab, zeigt sie einen Hinweis mit „Noch einmal versuchen“ – die übrige App bleibt bedienbar.',
  ] },
  { v: '0.29.0', items: [
    'Neuer Reiter „Training“ in der Leiste unten: diese Woche gegen die WHO-Empfehlung (Ring, Säulen je Tag, Kraft-Tage, Hinweis zur Belastung), Eintragen mit einem Tipp, offene „War das Sport?“-Fragen, alle Einheiten mit Filter, Bestwerte je Sportart.',
    'Sportart: die zuletzt genutzten stehen überall oben als Knöpfe; eine neue Einheit ist mit der letzten Sportart und ihrer üblichen Dauer vorbelegt.',
    'Aus anderen Apps: ein Knopf für Dateien aus jeder Sport-App – FIT, GPX, TCX, der ganze Strava-Export als ZIP, Garmin-Ordner, auch der Apple-Health-Export. Erkennt selbst, was es ist.',
    'Dieselbe Einheit aus zwei Quellen (z. B. Strava-Datei und Strava über Health) erscheint nur einmal.',
    'Uhrzeiten werden in der ganzen App nur noch in 5-Minuten-Schritten eingegeben; Dauern ebenso.',
    'Der Trainings-Feed zeigt erst zehn Einheiten, weitere auf Wunsch.',
  ] },
  { v: '0.28.0', items: [
    'Apple Health direkt (in der App): einmal verbinden, dann liest Formkurve Schlaf, HRV, Puls, Ruhepuls, Atmung, Sauerstoff, Schritte, Energie, Gewicht und Trainings selbst – von allen Geräten, die in Health schreiben (Apple Watch, Garmin, Zepp, Oura, Withings, Polar …). Beim Öffnen automatisch, höchstens alle 15 Minuten.',
    'Frage nach dem Standort auf „Heute“: damit holt Formkurve Wetter, Luftqualität und Pollen.',
    'Reise erkannt: Wechselt die Zeitzone (oder springt der Ort um mehr als 300 km), fragt die App, ob du gereist bist und wie stark der Jetlag ist. Reisetage zählen nicht zu den Normalwerten.',
    'Android: dieselbe Health-Anbindung über Health Connect.',
  ] },
  { v: '0.27.0', items: [
    'Mehrere Geräte gleichzeitig: Band, Uhr und Pulsgurt bleiben zugleich verbunden, jedes mit eigener Anzeige und Aufnahme; jedes schreibt unter seinem eigenen Namen.',
    'Garmin, Coros, Wahoo, Suunto: FIT-Dateien einlesen – Puls, Schritte, Schlafphasen, HRV, Atmung, Sauerstoff, Ruhepuls und Trainings, auch als ZIP.',
    'Garmin und Apple Watch live über den Standard-Pulsdienst (Garmin „Herzfrequenz übertragen“, Apple Watch über eine Übertragungs-App).',
    'In der App: Apple Watch oder Garmin direkt aus Apple Health, gefiltert nach Quelle.',
    'Bekannte Geräte verbinden sich ohne erneute Auswahl, wo das System es erlaubt.',
  ] },
  { v: '0.26.0', items: [
    'Amazfit Helio Strap direkt: eigenes Zepp-OS-Protokoll (Anmeldung mit Schlüssel, verschlüsselte Nachrichten, Verlauf holen). Holt Schlaf mit Phasen, HRV, Puls und Schritte je Minute, Ruhepuls, Atemfrequenz, Sauerstoff und Hauttemperatur.',
    'Funktioniert in der kommenden iPhone-/Android-App und schon jetzt in Chrome am Rechner; Safari auf dem iPhone kann kein Bluetooth.',
    'Standard: Daten bleiben auf dem Band (Zepp bekommt sie weiter). Löschen vom Band nur auf Wunsch und erst nach geprüfter Prüfsumme und Speichern.',
    'Profil → Geräte nutzt in der nativen App jetzt CoreBluetooth statt Web Bluetooth.',
  ] },
  { v: '0.25.0', items: [
    'Eigene Einheit ersetzt die automatisch erkannte: überschneiden sich beide (ab 10 Minuten oder der halben Dauer), zählt nur noch dein Eintrag – auch Teilstücke der Erkennung fallen weg. Löschst du den Eintrag, ist die Messung wieder da.',
    'Verlauf: HRV als Kerze je Nacht (Docht alle Messungen, Körper mittlere Hälfte, Strich Nachtwert), grün im Normalbereich, orange darunter.',
    'Verlauf: neues Diagramm Puls als Spanne je Tag mit Ruhepuls; Atemfrequenz und Blutsauerstoff als Spanne der Nacht mit Mittelwert.',
    'Diagramme laufen nicht mehr über den Rand: ein fester Bereich wächst mit, wenn Werte darüber liegen (z. B. Belastungsbalance über 2).',
    'Gestrichelte Hilfslinien und blassere Wochenenden wie im Tagesverlauf.',
  ] },
  { v: '0.24.0', items: [
    'Tagesverlauf im Stil von Apple Health: Puls als Kapseln von Minimum bis Maximum je Viertelstunde, in der Woche je Tag.',
    'Schritte und Energie in der Woche als ein Balken je Tag statt vieler schmaler Stundenbalken; darunter Summe und Tagesschnitt.',
    'HRV über die Woche als Spanne je Tag, am Tag als gut sichtbare Punkte.',
    'Neu, sofern gemessen: Atemfrequenz und Blutsauerstoff aus der Nacht.',
    'Nachtwerte werden nach Uhrzeit gesammelt, nicht nach dem Kalendertag, dem das Gerät sie zuordnet.',
    'Runde Achsenwerte mit Mittellinie; Trainings als schmaler Streifen oben statt Striche über die ganze Höhe.',
  ] },
  { v: '0.23.0', items: [
    'Tagesverlauf: schnell waagrecht über das Diagramm wischen wechselt Tag oder Woche; langsames Ziehen liest weiter Werte ab.',
    'Schritte und Energie erscheinen als Stundenbalken – vorher blieb das Diagramm leer.',
    'HRV im Tagesverlauf korrigiert: die Punkte fehlten (Tag und Woche).',
    'Achsen passen zur Kurve, Wochenachse mit Tagen unter dem jeweiligen Tag.',
    'Kürzere Auswahl (Puls, Stress, HRV, Last, Last/min, Schritte, Energie) ohne Zeilenumbruch, kürzere Texte, Dauern als „3 h 40 min“.',
    'Geräte-Seite: Begriff über der Erklärung statt verrutschter Spalten, Text gekürzt.',
  ] },
  { v: '0.22.0', items: [
    'Unter Einstellungen → Über Formkurve steht jetzt diese Versionshistorie.',
  ] },
  { v: '0.21.0', items: [
    'Kachelgrößen auf „Heute“: Karten lassen sich klein (halbe Breite, quadratisch), mittel (volle Breite, gleiche Höhe), groß (Breite × Breite) oder als ganze Karte zeigen.',
    'Die Größe wählst du unter Einstellungen → Startseite je Karte.',
    'Kleine und mittlere Kacheln zeigen den Kernwert; ein Tipp öffnet die volle Karte.',
  ] },
  { v: '0.20.0', items: [
    'Eigene Einheiten eintragen, auch für einen anderen Tag.',
    'Trainings nach Sportart filtern, mit Alltime-Statistik und Monatsverlauf je Sportart.',
    'Tagesverläufe (Puls, Stress, HRV …): zwischen Tagen und Wochen blättern, beim Darüberfahren oder per Pfeiltasten den Wert zur Stunde ablesen.',
    'Wasser: Ohne Eintrag oder bei einem unvollständigen Tag zählt das als Messlücke, nicht mehr als „zu wenig getrunken“.',
    'Falsch eingefärbte Streifen beim Antippen von Feldern behoben (iOS-Tap-Markierung).',
  ] },
  { v: '0.19.0', items: [
    'Karte „Stress & Tagesverlauf“ steht sichtbar vor „Letzte Nacht“.',
    'HRV der letzten 12 Stunden als Verlauf mit jeder einzelnen Messung, Normalband und Schlaf im Hintergrund.',
    'Prüfung der HRV-Daten: Apple Health liefert von Zepp nur wenige Stichproben je Nacht; dichter wird es nur über die direkte Bluetooth-Verbindung.',
  ] },
  { v: '0.18.0', items: [
    'Strain neu gerechnet aus der Belastung über den ganzen Tag (Banister-Last), auch ein Tag ohne Training kostet etwas.',
    'Neues Stresslevel aus Puls, Bewegung und HRV: ruhig, leicht, erhöht, hoch.',
    'Tagesverlauf-Karte und -Blatt mit Puls, Stress und weiteren Werten.',
  ] },
  { v: '0.17.0', items: [
    'Feinschliff an Logbuch, Koffein und Check-in-Zeitpunkt in der Tagesform.',
  ] },
  { v: '0.16.0', items: [
    'Krankheitstage: Die App zeigt, was Infekten typischerweise vorausgeht, und eine persönliche Gefahrenzahl.',
  ] },
  { v: '0.15.0', items: [
    'Geräte direkt über Bluetooth verbinden (Pulssensor ohne Umweg über Apple Health).',
    'Sicherung: alle Daten in einer Datei, auch zurückspielbar.',
    'Export im Format HL7 FHIR R4.',
    'Rundgang durch die App beim ersten Start.',
    'Freiwillige, anonyme Erkennung von Sport gemeinsam mit anderen.',
  ] },
  { v: '0.14.0', items: [
    'Umweltdaten und Bilder zu Trainings werden zwischen Geräten abgeglichen.',
    'Beim ersten Start holt jedes verbundene Gerät die Einträge einmal neu.',
  ] },
  { v: '0.13.1', items: [
    'Korrektur: Aktive Energie aus dem Apple-Health-Export war tausendfach zu hoch. Gespeicherte Werte repariert die App beim Start selbst.',
  ] },
  { v: '0.13.0', items: [
    'Trainings bearbeiten: Sportart, Zeit, Dauer, Strecke, Ort, Notiz und bis zu vier Bilder.',
    'Training ausblenden, zusammenlegen oder als Stress einsortieren; Änderungen lassen sich zurücknehmen.',
  ] },
  { v: '0.12.0', items: [
    'Neue Nachtansicht mit Details zur letzten Nacht.',
    'Strava-Import.',
    'Startseite „Heute“ umgebaut.',
  ] },
  { v: '0.10.1', items: [
    'Prüfung der Erkennung an echten Nächten, kleine Korrekturen.',
  ] },
  { v: '0.10.0', items: [
    'Sport wird erkannt und gelernt: „War das Sport?“, mit Rückfrage und Sportarten.',
  ] },
  { v: '0.9.0', items: [
    'Karten auf „Heute“ ein- und ausblendbar.',
    'Datenprüfung: was fehlt und was deshalb nicht geht.',
    'Lebensstil (Alkohol, Koffein, Wasser) fließt begründet in die Tagesform ein.',
  ] },
  { v: '0.8.1', items: [
    'Frühwarnungen bei auffälligen Werten.',
  ] },
  { v: '0.7.0', items: [
    'Monatskalender und Logbuch mit Tagebuch.',
    'Online-Konto: Abgleich zwischen Geräten, Ende-zu-Ende verschlüsselt.',
    '0.7.1 und 0.7.2: Fehlerkorrekturen.',
  ] },
  { v: '0.1.0 – 0.6.0', items: [
    'Grundversion: Import aus Apple Health, Scores für Tagesform, Schlaf und Erholung, Morgen- und Abendcheck, Konten mit PIN auf dem Gerät, Trends und Einflussanalyse.',
    'Frühe Versionen sind nachträglich und deshalb knapp zusammengefasst.',
  ] },
];
