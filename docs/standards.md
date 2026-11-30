# Datenstandards, Recht und Grenzen

Dieses Dokument hält fest, nach welchen Standards Formkurve Daten speichert und abgibt,
was davon geprüft ist, und wo die Grenzen liegen. Es ist für den Fall geschrieben, dass
die Daten einmal eine Praxis, ein Labor oder eine Studie erreichen sollen.

## Was Formkurve nicht ist

**Kein Medizinprodukt.** Die App stellt keine Diagnose, überwacht keine Krankheit und
steuert keine Behandlung. Die Scores (Tagesform, Erholung, Schlafqualität, Last) sind
eine eigene Heuristik aus Consumer-Sensordaten, keine validierten Messgrößen. Damit
fällt die App nicht unter die EU-Medizinprodukteverordnung (MDR 2017/745), solange sie
genau so beschrieben wird – „Wellness“ und Selbstbeobachtung, nicht Medizin.

Die Grenze verläuft an der **Zweckbestimmung**, nicht an der Technik: Sobald die App
behauptet, eine Krankheit zu erkennen (etwa „Schlafapnoe-Warnung“), wäre sie ein
Medizinprodukt und bräuchte Konformitätsbewertung, Benannte Stelle und ein
Qualitätsmanagementsystem. Deshalb heißen die Frühwarnungen in der App ausdrücklich
Hinweise auf Auffälligkeiten und nennen keine Diagnose; der Satz „Bei Beschwerden zählt
ärztlicher Rat, nicht die App“ steht in der App selbst.

Im FHIR-Export steht derselbe Hinweis als Erweiterung an der Patient-Ressource und als
`method.text` an jedem berechneten Wert – damit ein empfangendes System nicht aus
Versehen einen Score für einen Messwert nimmt.

## Formate und Codesysteme

| Standard | Wofür | Stand in Formkurve |
| --- | --- | --- |
| **HL7 FHIR R4 (4.0.1)** | Austausch mit Praxis-, Klinik- und Forschungssystemen | umgesetzt: `js/standards/fhir.js` (Export), `labor/src/fhir.mjs` (Annahme, Suche, CapabilityStatement) |
| **LOINC** | Codes für Messgrößen | umgesetzt, Codes gegen die HL7-Implementierungsleitfäden geprüft (Tabelle unten) |
| **UCUM** | Einheiten maschinenlesbar (`/min`, `ms`, `Cel`, `kg`, `%`, `{steps}`) | umgesetzt, jede Beobachtung trägt `valueQuantity.system = http://unitsofmeasure.org` |
| **SNOMED CT** | klinische Begriffe (Diagnosen, Prozeduren) | nicht benutzt: Formkurve erfasst keine Diagnosen |
| **IEEE 11073-20601** | Datenformate der Bluetooth-Gesundheitsprofile (SFLOAT, FLOAT) | umgesetzt: `js/devices/ble.js` |
| **Bluetooth SIG GATT** | Pulsgurte, Pulsoxymeter, Waagen, Thermometer | umgesetzt: Heart Rate 0x180D, Battery 0x180F, Pulse Oximeter 0x1822, Health Thermometer 0x1809, Weight Scale 0x181D, RSC 0x1814 |
| **ISO 8601** | Zeitangaben | durchgehend, mit Zeitzone |
| **FHIR Bulk Data (NDJSON)** | große Abgaben | umgesetzt als Exportformat |

### Benutzte LOINC-Codes

| Größe | LOINC | UCUM |
| --- | --- | --- |
| Puls | 8867-4 | `/min` |
| Höchster Puls (24 h) | 8873-2 | `/min` |
| Ruhepuls | 40443-4 | `/min` |
| HRV (SDNN, R-R-Standardabweichung) | 80404-7 | `ms` |
| Atemfrequenz | 9279-1 | `/min` |
| Sauerstoffsättigung (Pulsoxymetrie) | 59408-5 | `%` |
| Körpertemperatur | 8310-5 | `Cel` |
| Körpergewicht | 29463-7 | `kg` |
| Körpergröße | 8302-2 | `cm` |
| Body-Mass-Index | 39156-5 | `kg/m2` |
| Schritte (24 h) | 41950-7 | `{steps}` |
| Aktive Energie (24 h) | 41979-6 | `kcal` |
| Schlafdauer | 93832-4 | `h` |
| Tiefschlafdauer | 93831-6 | `h` |
| Leichtschlafdauer | 93830-8 | `h` |
| REM-Schlafdauer | 93829-0 | `h` |

Quellen der Prüfung: HL7 Physical Activity IG (Steps, Energie, Ruhepuls, Maximalpuls),
HL7 Personal Health Record IG (Schlafphasen), LOINC selbst (80404-7, Vitalparameter).

**Wofür es keinen passenden Code gibt**, bekommt einen eigenen im CodeSystem
`https://formkurve.app/fhir/CodeSystem/formkurve`: Tagesform, Erholung, Schlafscore,
Last, Strain, Fitness, Wachzeit, Schlafeffizienz, Trainingseinheit, Strecke. Ein eigener
Code ist ehrlicher als ein fremder, der fast passt – ein empfangendes System weiß dann,
dass es eine App-Größe vor sich hat und keine standardisierte Messung.

## Datenschutz

| Anforderung | Umsetzung |
| --- | --- |
| **DSGVO Art. 9** (Gesundheitsdaten) | Verarbeitung allein durch die betroffene Person selbst, auf ihrem Gerät; kein Verantwortlicher im Sinne der Verordnung, solange niemand anderes Zugriff hat |
| **Datenminimierung** (Art. 5) | nur Werte, die in die Rechnung eingehen; keine Standortspuren, keine Kontakte, keine Werbe-Kennungen; der anonyme Beitrag zum gemeinsamen Lernen enthält gerundete Mittelwerte, keine Einzeltage |
| **Auskunft und Mitnahme** (Art. 15, 20) | Sicherung als ZIP, dazu FHIR-Export – beides vollständig und ohne Formkurve lesbar |
| **Löschung** (Art. 17) | Profil → Backup → Alle Daten löschen; mit Online-Konto auch in der Cloud; im Labor-Backend `DELETE` über die Person (Kaskade über alle Tabellen) |
| **Einwilligung** (Art. 7) | das anonyme Zurückspielen ist aus, bis der Nutzer zustimmt; die Zustimmung zeigt vorher, was genau abgegeben würde, und ist jederzeit widerrufbar |
| **Verschlüsselung** (Art. 32) | AES-GCM 256 auf dem Gerät; der Online-Abgleich ist Ende-zu-Ende verschlüsselt, auch die Namen der Einträge (HMAC); der Server sieht unlesbare Blöcke |
| **Protokollierung** | das Labor-Backend schreibt jeden Zugriff in eine fortgeschriebene Tabelle (`zugriff`), lesbar unter `/api/v1/zugriffe` |

## Was für ein echtes Backend noch fehlt

Das Labor-Backend in `labor/` ist lauffähig und getestet, aber es ist ein Anfang. Für
einen Betrieb mit mehreren Personen oder in einer Einrichtung käme dazu:

1. **PostgreSQL statt SQLite.** Das Schema ist dafür geschnitten (nur Text, Integer,
   Blob, keine SQLite-Eigenheiten). Umzug: Schema anlegen, `node:sqlite` gegen `pg`
   tauschen, Platzhalter von `?` auf `$1` – die Abfragen bleiben.
2. **TLS und ein Reverse Proxy** (nginx oder Caddy) mit HSTS; der Server selbst spricht
   absichtlich nur HTTP und gehört nicht ins offene Netz.
3. **Rollen über den Eigner hinaus** – die Tabelle `token` hat die Spalte `rolle` schon;
   eine Freigabe an eine Praxis wäre ein Token mit Rolle `lesend` und Ablaufdatum.
4. **Sicherung des Servers** (pg_dump mit Verschlüsselung, Aufbewahrungsfrist) und ein
   geprüftes Wiederherstellen.
5. **IEC 62304** (Softwarelebenszyklus für Medizinprodukte) und **IEC 82304-1**
   (Gesundheitssoftware) wären die Normen, falls aus der App doch ein Medizinprodukt
   werden soll. Was davon heute schon gelebt wird: Anforderungen und Entscheidungen
   stehen in `README.md`, jede Rechenregel hat Tests, jede Version ist nachvollziehbar
   (Versionsnummer, Änderungsliste), und Datenformate wandern nur über geprüfte
   Umwandlungen. Was fehlt: Risikomanagement nach ISO 14971, eine
   Software-Architekturbeschreibung im Normformat, Rückverfolgbarkeit von Anforderung zu
   Test, und ein Qualitätsmanagementsystem nach ISO 13485.
6. **ISO 27001** für den Betrieb: Zugriffskonzept, Schlüsselverwaltung,
   Notfallwiederherstellung, regelmäßige Prüfung.

Diese Punkte stehen hier, damit später niemand annimmt, sie seien erledigt.
