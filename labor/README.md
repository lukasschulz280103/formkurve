# Formkurve Labor – Backend

Ein kleiner Server, der die Daten aus der App annimmt, speichert und in **HL7 FHIR R4**
wieder herausgibt. Gedacht für den eigenen Rechner oder einen kleinen Server, nicht für
die Cloud: die App selbst braucht ihn nicht, sie läuft weiter ohne.

Wozu dann? Damit am PC alles zusammenliegt und mit richtigen Werkzeugen auswertbar ist –
SQL, Python, R, ein FHIR-Client, ein Analysewerkzeug. Und damit die Daten in einem
Format liegen, das eine Praxis oder eine Studie lesen kann.

## Starten

```bash
cd labor
ADMIN_TOKEN=$(openssl rand -base64 32) DB=labor.sqlite node src/server.mjs
# Labor hört auf http://localhost:8787 (FHIR R4)
```

Keine Abhängigkeiten: `node:http`, `node:sqlite`, `node:crypto`. Node 22 oder neuer.

Erste Person und erstes Token anlegen:

```bash
curl -s -X POST http://localhost:8787/api/v1/person \
  -H "authorization: Bearer $ADMIN_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"geburtsjahr":1998,"geschlecht":"male"}'
# {"id":"…","token":"…"}   ← dieses Token benutzt die App
```

## Endpunkte

| Methode | Pfad | Was |
| --- | --- | --- |
| `GET` | `/gesund` | Lebenszeichen, ohne Zugang |
| `GET` | `/fhir/metadata` | CapabilityStatement – was der Server kann |
| `POST` | `/fhir` | ein Bundle übernehmen (genau das, was die App exportiert) |
| `GET` | `/fhir/Observation` | Suche: `code`, `date` (`ge`/`le`/`gt`/`lt`), `_since`, `_count` |
| `GET` | `/api/v1/tage` | Tageswerte verdichtet: `von`, `bis`, `codes` |
| `POST` | `/api/v1/sicherung` | Sicherung ablegen (Bytes, der Server schaut nicht hinein) |
| `GET` | `/api/v1/sicherung` | die letzte Sicherung holen |
| `GET` | `/api/v1/zugriffe` | das eigene Zugriffsprotokoll |
| `POST` | `/api/v1/person` | neue Person + Token (nur mit `ADMIN_TOKEN`) |

Beispiel: den Export der App einspielen und wieder abfragen.

```bash
TOKEN=…
curl -s -X POST http://localhost:8787/fhir \
  -H "authorization: Bearer $TOKEN" \
  -H 'content-type: application/fhir+json' \
  --data-binary @formkurve-fhir-2026-11-10.json

curl -s "http://localhost:8787/fhir/Observation?code=40443-4&date=ge2026-10-01" \
  -H "authorization: Bearer $TOKEN" | jq '.total'

curl -s "http://localhost:8787/api/v1/tage?codes=40443-4,80404-7,93832-4" \
  -H "authorization: Bearer $TOKEN" | jq '.tage[-3:]'
```

Direkt in SQL, wenn es schneller gehen soll:

```sql
SELECT tag, AVG(wert) AS ruhepuls
FROM observation WHERE code = '40443-4' AND person = ?
GROUP BY tag ORDER BY tag DESC LIMIT 30;
```

## Was drin steckt

| Datei | Rolle |
| --- | --- |
| `src/db.mjs` | Schema: `person`, `token`, `observation`, `sicherung`, `zugriff` |
| `src/auth.mjs` | Token je Gerät, auf dem Server nur als SHA-256-Hash, Vergleich in konstanter Zeit |
| `src/fhir.mjs` | Bundle annehmen, Suche, Tageswerte, CapabilityStatement |
| `src/server.mjs` | die Endpunkte, Protokollierung, Kopfzeilen (`no-store`, `nosniff`) |
| `test/labor.test.mjs` | 12 Tests: Zugang, Mandantentrennung, doppelte Bundles, kaputte Beobachtungen, Protokoll |

```bash
node --test test/*.test.mjs
```

## Regeln, die hier von Anfang an gelten

- **Mandantentrennung:** jede Abfrage filtert auf die Person des Tokens. Ein Test prüft,
  dass B nichts von A sieht.
- **Protokoll:** jeder Zugriff – auch jeder abgewiesene – landet in `zugriff` und wird
  nur angefügt, nie geändert.
- **Keine Geheimnisse im Klartext:** Token nur als Hash; eine gestohlene Datenbank gibt
  keine Zugänge her.
- **Doppeltes bleibt einfach:** dasselbe Bundle zweimal eingespielt ändert nichts
  (eindeutiger Index über Person, Code, Zeitpunkt und Quelle).
- **Kaputtes wird abgelehnt, nicht verschluckt:** eine Beobachtung ohne UCUM-Einheit,
  ohne Codesystem oder ohne Zeitangabe kommt nicht in die Datenbank, und die Antwort
  sagt, wie viele abgelehnt wurden.
- **Kein Zwischenspeichern:** `cache-control: no-store` auf allen Antworten.

## Was fehlt, bevor das irgendwo offen steht

TLS über einen Reverse Proxy, PostgreSQL statt SQLite, Rollen und Ablaufdaten für
Freigaben, Serversicherung samt geprüfter Wiederherstellung. Die Liste steht vollständig
in [`../docs/standards.md`](../docs/standards.md).
