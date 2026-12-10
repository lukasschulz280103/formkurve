# Formkurve

Persönliche Tagesform, Recovery, Schlaf und Strain aus den Daten deines Amazfit Helio Strap, dazu ein kurzer Morgen- und Abendcheck, ein Logbuch für Wasser, Koffein, Glück, Sport, Arbeitszeit und Tagebuch und eine Analyse, welche Gewohnheiten und Umweltfaktoren deine Werte bewegen. Eine Web-App: Jedes Konto besteht aus Name und PIN und liegt verschlüsselt auf dem Gerät. Wer will, verbindet es mit einem Online-Konto (E-Mail und Passwort) und nutzt es auf mehreren Geräten gleichzeitig; die Daten werden vorher auf dem Gerät verschlüsselt. Freunde nutzen denselben Link und legen ihr eigenes Konto an.

Grundlage ist das Konzeptdokument „Helio Strap: Score- und Umfragekonzept“. Version 0.36.0.

## Auf GitHub Pages bringen (kostenlos)

GitHub Pages braucht die Datei `index.html` ganz oben im Repository. Liegt sie eine Ebene tiefer, zum Beispiel in einem Ordner `formkurve`, zeigt GitHub „404 File not found“.

### Zwei ZIP-Dateien – welche wofür

| Datei | Dateien | Wofür |
| --- | --- | --- |
| `formkurve-pages-0.17.0.zip` | **11** | **Zum Hochladen auf GitHub.** Dieselbe App, der Code ist in `app.js` gebündelt. |
| `formkurve-0.17.0.zip` | 109 | Der Quelltext in einzelnen Dateien: Sicherung, Nachlesen, Weiterarbeiten. Nicht nötig für den Betrieb. |

GitHub lässt im Browser nur **100 Dateien auf einmal** hochladen – die vollständige Fassung hat mehr. Darum gibt es die gebündelte: elf Dateien, ein Zug, ein Commit.

### Erstes Hochladen (Windows)

1. Auf github.com ein kostenloses Konto anlegen und ein neues Repository erstellen, Name zum Beispiel `formkurve`, Sichtbarkeit **Public** (GitHub Pages ist nur für öffentliche Repositories kostenlos; der Code enthält keine persönlichen Daten).
2. `formkurve-pages-0.17.0.zip` herunterladen, Rechtsklick → **Alle extrahieren** → **Extrahieren**. Es öffnet sich ein Ordner mit `index.html`, `app.js`, `sw.js`, `manifest.webmanifest` und den Ordnern `css` und `icons`.
3. Im Repository auf **Add file → Upload files** klicken.
4. Im geöffneten Ordner **alles markieren** (Strg + A) und in das Upload-Feld ziehen. Nicht den Ordner selbst ziehen und nicht die ZIP-Datei.
5. Warten, bis alle Dateien aufgelistet sind, dann unten **Commit changes**.
6. Prüfen: In der Dateiliste des Repositorys steht `index.html` direkt neben `app.js`, `css` und `icons`.
7. **Settings → Pages**: Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`, **Save**. Nach ein bis zwei Minuten erscheint oben „Your site is live at …“ mit **Visit site**. Diese Adresse in **Safari** auf dem iPhone öffnen, Teilen-Symbol → **Zum Home-Bildschirm**.
8. Den Link an Freunde schicken; sie machen Schritt 7 auf ihrem iPhone.

Die Datei `.nojekyll` ist unsichtbar eingestellt, wird aber mitgeliefert und mitgeladen. Fehlt sie, funktioniert die App trotzdem; sie verhindert nur, dass GitHub die Dateien durch einen Seitengenerator schickt. In Windows: Explorer → **Ansicht → Anzeigen → Ausgeblendete Elemente**.

### Wenn der Commit fehlschlägt

- **„Yowza, that's a lot of files“ oder nichts passiert**: mehr als 100 Dateien auf einmal. Die gebündelte ZIP nehmen (11 Dateien).
- **Commit bricht ab, nachdem einzelne Dateien hochgeladen wurden**: GitHub verträgt viele kleine Dateien im Browser schlecht. Auch hier hilft die gebündelte Fassung – in einem Zug, ein Commit.
- **Mehrere Uploads hintereinander**: Jeder Upload ist ein eigener Commit. Das ist erlaubt, aber zwischen zwei Commits kann die Seite kurz kaputt sein, weil `index.html` schon neu und `app.js` noch alt ist. Mit elf Dateien entfällt das.
- **Reste der alten Fassung**: Der Ordner `js` und die Ordner `test`, `tools`, `design` aus früheren Uploads dürfen liegen bleiben, die App lädt sie nicht mehr. Wer aufräumen mag: Ordner öffnen, oben rechts **…** → **Delete directory** → **Commit changes**. Erst nach dem erfolgreichen Upload der neuen Dateien.

### Wenn GitHub „404 File not found“ zeigt

- Im Repository liegt ein Ordner `formkurve` und darin erst `index.html`: Ordner öffnen, oben rechts **…** → **Delete directory** → **Commit changes**. Danach die Dateien wie oben hochladen.
- Im Repository liegt `formkurve.zip`: Datei öffnen, **…** → **Delete file** → **Commit changes**. GitHub entpackt ZIP-Dateien nicht; also wie oben entpacken und den Inhalt hochladen.
- Unter Settings → Pages ist ein anderer Ordner als `/ (root)` gewählt, etwa `/docs`: auf `/ (root)` stellen.
- Die Adresse von Hand eingetippt: besser über **Visit site** öffnen; Groß- und Kleinschreibung im Pfad zählt.

### Neue Version einspielen

Bei einem kleinen Update ändert sich meist **nur `app.js`**: der ganze Programmcode steckt dort, und `sw.js`, `index.html`, `css/app.css` und die Symbole bleiben, wie sie sind. Dann genügt diese eine Datei.

| Was sich geändert hat | Was hochzuladen ist |
| --- | --- |
| Programmlogik, Texte, Berechnungen – der Normalfall | `app.js` |
| Aussehen (Farben, Abstände, neue Klassen) | `app.js` und `css/app.css` |
| Offline-Verhalten, Dateiliste des Service Workers | dazu `sw.js` |
| Titel, Symbole, Startbild, Manifest | dazu `index.html`, `manifest.webmanifest`, `icons/` |

Die Build-Ausgabe nennt es beim Namen („geändert gegenüber dem letzten Build: app.js"), und `formkurve-update-<version>.zip` enthält genau diese Dateien.

**Eine Datei ersetzen:** im Repository auf `app.js` klicken → Stift (**Edit**) nur zum Ansehen; besser **Add file → Upload files** und die neue `app.js` hineinziehen, **Commit changes**. Gleicher Name heißt ersetzen.

Die Version steht im gebündelten Code, nicht im Service Worker. Deshalb bleibt `sw.js` von Version zu Version gleich, und die App meldet nach dem Update selbst „Auf Version 0.36.0 aktualisiert".

**Vollständig einspielen** (bei größeren Updates oder wenn etwas nicht stimmt):

1. `formkurve-pages-<version>.zip` entpacken, im Repository **Add file → Upload files**, die elf Dateien hineinziehen, **Commit changes**.
2. Dateien mit gleichem Namen werden ersetzt. Nichts vorher löschen, nichts deaktivieren. Die eigene Datei `sync-config.js` (Online-Konten) ist in keiner ZIP und bleibt deshalb erhalten.
3. Nach ein bis zwei Minuten lädt das iPhone beim nächsten Öffnen die neue Version. Die Nummer steht unter **Profil → Über Formkurve**. Das Symbol auf dem Home-Bildschirm bleibt, wie es ist.

Deine Daten liegen im Browser auf dem iPhone, nicht im Repository: ein Update ersetzt nur die App-Dateien.

## Deine Daten bei Updates

Ein Update ersetzt nur die App-Dateien auf GitHub. Konten, Messwerte, Antworten, Logbuch und Einstellungen liegen in der Datenbank der Web-App auf deinem Gerät; die neue Version liest sie beim Öffnen weiter.

- **Formatnummer und Umwandlung:** Die Daten tragen eine Formatnummer. Braucht eine neue Version ein anderes Format, wandelt sie einmal beim Öffnen um und ergänzt dabei nur. Antworten und Messwerte werden nie umgeschrieben. Daten einer neueren Version lässt eine ältere unangetastet.
- **Version 0.8 ergänzt nur Auswertung:** Die Frühwarnungen rechnen aus vorhandenen Tageswerten. Gespeichert werden nur die Pausen („Verstanden“) und die Einstellungen.
- **Version 0.7 ändert nur die Oberfläche:** Der Kalender rechnet aus den vorhandenen Tageswerten; gespeichert wird nur, welcher Wert die Farben bestimmt (eine Einstellung).
- **Version 0.6 ändert nur die Oberfläche:** Datenbank, Datenformat und Abgleich bleiben wie in 0.5. Alte Adressen wie `#daten`, `#einsichten` oder `#check` führen zur neuen Stelle.
- **Neue Bereiche kommen dazu, nichts wird umgebaut:** Version 0.5 ergänzt in der Datenbank einen eigenen Bereich für das Logbuch. Bestehende Bereiche bleiben, wie sie sind. Ab dieser Version öffnet die App auch eine Datenbank, die eine spätere Version schon erweitert hat. Ist beim Update noch ein zweites Fenster mit der alten Version offen, meldet es „Bitte die App neu laden“.
- **Fragen bleiben gültig:** Jede Frage behält ihre Kennung. Fragen, die es nicht mehr gibt, werden weiter ausgewertet; die Supplements aus dem früheren Ernährungsmodul zum Beispiel zählen jetzt zur neuen Supplement-Frage, alte Notizen aus dem Abendcheck zeigt das Logbuch beim jeweiligen Tag.
- **Kein stiller Ersatzspeicher:** Antwortet der Gerätespeicher nicht, zeigt die App „Neu laden“, statt leer zu starten. So landen Eingaben nie in einem flüchtigen Zwischenspeicher.
- **Passende Dateien:** Der Service Worker fragt bei jedem Öffnen nach geänderten Dateien und hält je Version einen eigenen Offline-Zwischenspeicher. Den alten löscht er erst, wenn die neue Version läuft; die Datenbank fasst er nie an.
- **Backup-Erinnerung:** Nach zwei Wochen ohne Backup und danach alle 30 Tage erinnert eine Karte auf „Heute“ daran. Antworten und Logbuch gibt es nur auf dem Gerät (oder im Online-Konto); Messwerte lassen sich jederzeit neu aus Apple Health holen. Das Backup enthält das Logbuch; beim Laden wird es mit dem Logbuch auf dem Gerät zusammengeführt.

Was trotzdem Daten kosten kann:

- das Symbol vom Home-Bildschirm löschen (für ein Update nie nötig),
- das Repository umbenennen oder einen neuen GitHub-Benutzernamen wählen (andere Adresse, also eine neue, leere App),
- ohne Backup das Gerät wechseln.

## Sicherung: alles in einer Datei

**Profil → Backup → Sicherung exportieren** schreibt eine ZIP-Datei mit dem vollständigen Bestand. Damit lässt sich die App auf einem anderen Gerät – etwa am PC – genau so weiterführen.

| Im ZIP | Was drinsteht |
| --- | --- |
| `daten.json` | Einstellungen samt gelernter Sporterkennung, Check-in-Antworten, Logbuch mit Tagebuch, deine Änderungen an Trainings (Sportart, Dauer, Notiz, Ort, Zusammenlegungen), Umweltdaten, Trainings und – wenn der Schalter an ist – alle Messwerte |
| `fotos/<nummer>.jpg` | die Bilder zu Trainings; im Logbuch stehen nur ihre Nummern |
| `LIESMICH.txt` | eine kurze Erklärung für den, der die Datei in zwei Jahren öffnet |

Zwei Schalter: **Messwerte einschließen** (Puls, HRV, Schlaf, Schritte – macht die Datei größer, erspart am anderen Gerät aber den Neu-Import aus Apple Health) und **Bilder einschließen**.

**Nicht enthalten:** PIN, Wiederherstellungscode, Zugangsdaten des Online-Kontos und der Sync-Zustand des Geräts. Eine Sicherung kann also kein Gerät für ein anderes ausgeben – sie enthält nur deine Daten.

**Laden:** **Sicherung laden** liest die ZIP-Datei (und weiterhin alte `.json`-Backups), zeigt erst, was drinsteht – Tage, Trainings, Bilder, Messwerte, Erstellungsdatum – und fragt nach. Danach wird **zusammengeführt**, nicht überschrieben: vorhandene Tage behalten neuere Einträge, Gelöschtes bleibt gelöscht, Messwerte werden vereinigt. Dieselbe Datei zweimal zu laden ändert nichts.

Die Datei ist **nicht verschlüsselt**, weil sie ohne die App lesbar sein soll. Sie enthält Gesundheitsdaten – also so aufbewahren wie ein Tagebuch.

## Auf mehreren Geräten (Online-Konto)

Mit einem Online-Konto nutzt du dieselben Daten auf iPhone, iPad und Mac, auch gleichzeitig. Die Geräte gleichen beim Öffnen, jede Minute während die App offen ist und ein paar Sekunden nach jeder Eingabe ab.

**So sieht es für dich und deine Freunde aus**

1. Erstes Gerät: Konto mit Name und PIN anlegen, dann im Schritt „Auf mehreren Geräten nutzen“ E-Mail und Passwort eingeben. Ein bestehendes Konto verbindest du unter **Profil → Konto → Auf mehreren Geräten → Online-Konto verbinden**. Die App lädt alles verschlüsselt hoch.
2. Weiteres Gerät: auf der Startseite **Mit Online-Konto anmelden**, E-Mail und Passwort, dann einmal den **Wiederherstellungscode**, dann eine PIN für dieses Gerät. Die App lädt alle Daten herunter.
3. Passwort vergessen: auf der Anmeldeseite **Passwort vergessen?**. Es kommt eine E-Mail mit einem Link zum Zurücksetzen. Die Daten bleiben, weil nicht das Passwort sie verschlüsselt. Andere Geräte fragen danach einmal nach dem neuen Passwort.

**Was abgeglichen wird:** alles, was die App hat – Messwerte aller Tage, Trainings mit deinen Änderungen, Check-in-Antworten, Logbuch samt Tagebuch, Einstellungen, dazu seit 0.14 die **Umweltdaten** und die **Bilder** zu Trainings. Am PC steht danach derselbe Bestand wie auf dem iPhone, auch rückwirkend. Unter **Profil → Konto → Was abgeglichen wird** lassen sich Bilder und Umweltdaten zurückhalten; sie bleiben dann auf dem Gerät (und in der Sicherung). Jedes Bild geht einmal hoch und liegt danach auf allen Geräten.

**Was der Server sieht:** Jeder Eintrag (Messwert-Paket eines Tages, Workout, Check-in-Tag, Logbuch-Tag samt Tagebuch, Umwelttag, Bild, Einstellungen) wird auf dem Gerät komprimiert und mit dem Datenschlüssel des Kontos (AES-GCM, 256 Bit) verschlüsselt. Auch die Namen der Einträge sind verschlüsselt (HMAC), sodass weder Datum noch Messart lesbar sind. Den Datenschlüssel kennt der Server nur verpackt mit deinem Wiederherstellungscode, den er nie erfährt. Firebase sieht also: deine E-Mail, Zeitpunkte, eine zufällige Gerätekennung (damit ein Gerät seine eigenen Einträge erkennt) und unlesbare Blöcke. Deine PIN und der Wiederherstellungscode verlassen das Gerät nie. Auch Bilder liegen nur verschlüsselt dort; ihr Typ und ihre Bytes stecken im verschlüsselten Block.

**Gleichzeitige Änderungen:** Messwerte zweier Geräte werden vereinigt. Beim Check-in gilt je Zeitpunkt (Morgen, Abend) das zuletzt gespeicherte Gerät. Im Logbuch bleiben die Einträge beider Geräte erhalten (Glas hier, Kaffee dort), Gelöschtes bleibt gelöscht; bei Glück, Arbeitszeit und Tagebuchtext gilt die letzte Änderung. Bei Einstellungen gilt die letzte Änderung.

Nach dem Update auf 0.14 schickt jedes verbundene Gerät einmal seine Umweltdaten und Bilder nach und holt alle Einträge neu. Nach dem Update auf 0.5 holt jedes verbundene Gerät einmal alle Einträge neu, damit Logbuch-Tage ankommen, die eine ältere Version übersprungen hat. Das dauert beim ersten Öffnen etwas länger und verbraucht einmalig Lesevorgänge; doppelt wird dabei nichts.

### Einrichten (einmalig, etwa 15 Minuten, kostenlos)

Das macht nur die Person, die die App auf GitHub betreibt. Freunde brauchen danach nichts einzurichten.

1. Auf [console.firebase.google.com](https://console.firebase.google.com) mit einem Google-Konto anmelden, **Projekt erstellen**, Name zum Beispiel `formkurve`. Google Analytics ist nicht nötig. Der kostenlose Spark-Tarif reicht; keine Zahlungsdaten angeben.
2. **Authentication → Jetzt starten → Anmeldemethode → E-Mail/Passwort** aktivieren und speichern. Unter **Vorlagen** lässt sich die Sprache der E-Mails auf Deutsch stellen.
3. **Firestore Database → Datenbank erstellen**, Standort zum Beispiel `europe-west3 (Frankfurt)` (lässt sich später nicht ändern), im Produktionsmodus starten. Dann im Tab **Regeln** diese Regeln einfügen und **Veröffentlichen**:

   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /users/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
       match /users/{uid}/{document=**} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```

4. **Projekteinstellungen** (Zahnrad) → **Allgemein** → **Meine Apps** → Web-App hinzufügen (Symbol `</>`), Name `Formkurve`, Firebase Hosting nicht nötig. Firebase zeigt einen Abschnitt `const firebaseConfig = { … }`; daraus brauchst du `apiKey` und `projectId`.
5. Im GitHub-Repository **Add file → Create new file**, Dateiname `sync-config.js`, Inhalt:

   ```js
   window.FORMKURVE_SYNC = {
     apiKey: 'DEIN-API-KEY',
     projectId: 'DEINE-PROJEKT-ID',
   };
   ```

   **Commit changes.** Einfacher: den ganzen `firebaseConfig`-Abschnitt in der App unter **Profil → Konto → Online-Konten einrichten** einfügen; die App prüft ihn und zeigt den fertigen Dateiinhalt zum Kopieren.
6. Nach ein bis zwei Minuten zeigt die Startseite **Mit Online-Konto anmelden**.

`apiKey` und `projectId` sind nicht geheim; den Zugriff regeln die Regeln aus Schritt 3 und die Anmeldung. Wer mag, beschränkt den Schlüssel in der Google Cloud Console (APIs & Dienste → Anmeldedaten) auf die eigene GitHub-Pages-Adresse.

**Kostenlose Grenzen (Spark-Tarif):** Firestore 1 GiB Speicher, 50.000 Lesevorgänge, 20.000 Schreibvorgänge und 20.000 Löschvorgänge am Tag, 10 GiB Datenübertragung im Monat; Firebase Authentication bis zu 150 E-Mails zum Zurücksetzen des Passworts am Tag. Ein Jahr Messwerte sind einige Tausend Einträge; für dich und ein paar Freunde reicht das deutlich. Wird ein Tageskontingent erreicht, gleicht die App am nächsten Tag weiter ab; nichts geht verloren.

## Konto anlegen

1. App öffnen → **Neues Konto anlegen** → Name und PIN (4 bis 8 Ziffern). Keine E-Mail, kein Passwort.
2. Die App zeigt einmalig einen **Wiederherstellungscode** (16 Zeichen). Ihn im Passwort-Manager oder in Notizen sichern. Damit setzt du eine neue PIN, falls du sie vergisst.
3. Wenn Online-Konten eingerichtet sind: **Auf mehreren Geräten nutzen** mit E-Mail und Passwort, oder „Später“.
4. **Standort erlauben** oder „Später“.
5. Optional Geburtsjahr, Geschlecht, Größe und Gewicht. Alles lässt sich überspringen und später unter **Profil → Körperdaten** nachtragen.

„Auf diesem Gerät angemeldet bleiben“ ist vorausgewählt. **Profil → Konto** bietet Abmelden, PIN ändern, einen neuen Wiederherstellungscode und Konto löschen. Nach fünf falschen PINs wartet die App erst 30 Sekunden, danach jeweils doppelt so lange, höchstens 15 Minuten. Wer erst schauen will, tippt auf **Ohne Konto ausprobieren**.

## Wo die Daten liegen

- **Lokal, verschlüsselt.** Jedes Konto hat eine eigene Datenbank im Speicher der Web-App (IndexedDB), Inhalte mit AES-GCM (256 Bit) verschlüsselt. Den Schlüssel sichern die PIN (PBKDF2-SHA-256, 310.000 Runden) und der Wiederherstellungscode.
- **Abgleich nur mit Online-Konto.** Ohne Online-Konto bleibt alles auf dem einen Gerät; für ein neues iPhone dann **Profil → Backup und Löschen → Backup exportieren**, dort ein Konto anlegen und **Backup laden**.
- **Warum Firebase und nicht GitHub?** GitHub Pages liefert nur die App-Dateien aus. Um Daten in ein Repository zu schreiben, bräuchte die App einen Zugangsschlüssel, der im öffentlichen Code für alle lesbar wäre. Firebase bietet Anmeldung mit E-Mail und eine Datenbank kostenlos, und die Mails zum Zurücksetzen des Passworts erreichen alle Nutzer.
- **Home-Bildschirm nutzen.** Safari löscht die gespeicherten Daten einer Website, wenn du sie an sieben Tagen mit Safari-Nutzung nicht besucht hast. Web-Apps auf dem Home-Bildschirm zählen laut WebKit nur ihre eigenen Nutzungstage und sollen ihre Daten behalten. Safari und die Home-Bildschirm-App haben getrennte Speicher, also auch getrennte Konten.
- **Grenzen der PIN.** Die PIN schützt vor anderen Personen am selben Gerät. Den eigentlichen Schutz liefert die Gerätesperre des iPhones; wer mehr will, nimmt eine 8-stellige PIN.

## Aufbau der App

Unten stehen vier Reiter: **Heute**, **Logbuch**, **Training** und **Verlauf**. **Profil** öffnet sich über das runde Profilbild oben rechts auf „Heute“ (Initialen des Kontos).

**Wo man war, bleibt:** Je Ansicht (Reiter, Unterseite, Tag/Monat) merkt sich die App die Scrollhöhe. Zurück aus einer Karte, dem Profil oder einem anderen Reiter geht es an dieselbe Stelle; eine Ebene tiefer beginnt oben. Seite und Höhen liegen auch im Gerätespeicher – startet iOS die Web-App neu, öffnet sie dieselbe Seite an derselben Stelle (Höhe bis 12 Stunden). Nach dem Check-in bleibt man, wo man war.

**Kopf wie in Apple Health** (`js/ui/kopf.js`): Jede Seite hat einen großen Titel – auf „Heute“ **Daily Overview** über der Tagesform, daneben das Profilbild, darunter Tag mit Pfeilen und Tag/Monat. Beim Hochscrollen wandert der Titel unter eine schmale Leiste, die milchig wird und ihn klein in der Mitte zeigt (Tipp darauf: nach oben); zieht man oben über den Rand, wächst der Titel leicht. Unterseiten haben oben links „‹ Profil“ bzw. „‹ Heute“. Bei „Bewegung reduzieren“ entfällt die Animation.

- **Check-in-Knopf:** Er schwebt unten rechts in jedem Reiter und öffnet den Check-in als Blatt über der aktuellen Ansicht. Ist ein Check fällig, steht „Morgencheck“ oder „Abendcheck“ darauf. Ein gelbes Abzeichen zeigt, wie viele Checks im Nachtragefenster noch offen sind (Morgen und Abend je Tag, sobald der Zeitpunkt vorbei ist); ein Tippen öffnet den ältesten davon. Beim Herunterscrollen schrumpft er auf das Symbol. Schließen geht über das X oder die Escape-Taste; angefangene Antworten bleiben bis zum Speichern erhalten, auch nach einem Abstecher ins Logbuch. Zwischen Mitternacht und 4 Uhr gehört der Abendcheck noch zum Vortag, wie im Logbuch.
- **Profil** (Profilbild oben rechts): oben das Konto und eine Karte mit den Einsichten, darunter je eine eigene Seite für **Daten importieren**, **Körperdaten**, **Umwelt und Standort**, **Backup und Löschen**, **Einstellungen** und **Über Formkurve**. Jede Unterseite hat oben links „‹ Profil“ zurück zur Übersicht und eine eigene Adresse, etwa `#profil/konto`.
- **Täglicher Import ohne Umweg:** Fehlt auf „Heute“ die letzte Nacht oder sind die Daten älter als 20 Stunden, steht oben ein Hinweis mit **Einfügen und importieren**.
- **Tag oder Monat:** Über dem Titel auf „Heute“ steht ein Umschalter. Siehe den nächsten Abschnitt.

## Rundgang

Beim ersten Öffnen führt ein Rundgang in achtzehn Schritten durch die App: Tagesform und die drei Ringe, die Nachtwerte und ihr Verlauf, Belastung, Trainings, Hinweise, Tag- und Monatsansicht, der Check-in, Logbuch, Verlauf, Einsichten, Datenimport, Sicherung, Online-Konto und Einstellungen. Jeder Schritt rahmt die Stelle ein, um die es geht, und springt dafür selbst in den richtigen Reiter.

- **Abbrechen** jederzeit über das Kreuz, „Überspringen“ oder Escape. Pfeiltasten blättern.
- **Neu starten** unter **Profil → Einstellungen → Rundgang starten**.
- Fehlt eine Stelle – weil eine Karte ausgeblendet ist oder an diesem Tag keine Daten hat –, sagt der Schritt das und zeigt nicht ins Leere.
- Dass du ihn gesehen hast, merkt sich die App in den Einstellungen (`tourSeen`), also auch auf dem zweiten Gerät.

## Farben und Karten

**Profil → Einstellungen → Farben:** zwei Varianten, unabhängig von hell und dunkel.

| Variante | Sieht aus wie |
| --- | --- |
| **Rot** (Standard) | Weiß mit Rottönen, Zeiger und Knöpfe in Rot – der Entwurf im Stil von Apple Health |
| **Schiefer** | das ruhige Nachtblau der ersten Versionen |

Semantische Farben bleiben in beiden Varianten gleich: Grün heißt gut, Gelb Vorsicht, Rot kritisch.

**Direkt auf „Heute“ bearbeiten** (`js/ui/bearbeiten.js`): lange auf eine Karte drücken (gut eine halbe Sekunde) – alle Karten wackeln wie Widgets auf dem iPhone. Am Griff oben rechts ziehen verschiebt eine Karte (die anderen gleiten zur Seite, am Bildschirmrand blättert es mit), der Knopf unten schaltet die Größe klein → mittel → groß → voll weiter, „–“ blendet aus (mit „Rückgängig“). Ausgeblendete Karten stehen darunter zum Wiedereinblenden; „Fertig“ oder Escape beendet. Die Reihenfolge liegt in `display.cardOrder`; neue Karten künftiger Versionen erscheinen an ihrer gewohnten Stelle. Funktioniert im Browser, als Web-App und in der App gleich. Auch das Logbuch von heute ist jetzt eine verschiebbare Karte (nur in voller Breite).

**Profil → Einstellungen → Karten auf „Heute“:** acht Karten lassen sich einzeln abschalten – Ringe, Tagesform im Schnitt, Was deine Recovery bewegt, Hinweise, Letzte Nacht, Schlaf, Belastung und Umwelt. Die Tagesform selbst und die Karten für Import, Check-in und Frühwarnungen bleiben immer.

Karten, für die gar keine Messwerte ankommen, erkennt die App aus der Datenprüfung und bietet sie oben in der Liste zum Ausblenden an („Diese ausblenden“ schaltet alle auf einmal ab). Steht eine solche Karte leer auf „Heute“, steht neben dem Hinweis direkt ein **Karte ausblenden**. Kommt der Wert später doch, schaltest du sie in den Einstellungen wieder ein.

## Kurze Karten, ganze Seiten

Auf „Heute“ steht in jeder Karte nur das Nötigste: der Wert, der zählt, und Warnungen. Oben rechts in der Ecke sitzt ein Knopf für die Einzelheiten. Was kurz bleibt – aufgeklappt gut unter einem Drittel des Bildschirms –, **klappt an derselben Stelle auf und zu**: „Hinweise“ und „Umwelt“. Alles Längere öffnet weiter eine **ganze Seite**, auch direkt über die Adresse, etwa `#heute/sleep`.

| Karte | Kurz | Auf der Seite |
| --- | --- | --- |
| Letzte Nacht | HRV und Ruhepuls, Auffälliges in einem Satz | alle fünf Werte, ausführliche Erklärung |
| Schlaf | geschlafen, was zum Bedarf fehlt | Effizienz, Tiefschlaf, REM, Latenz, Regelmäßigkeit, nächtliche Ruhe, Rechnung des Bedarfs |
| Belastung | Last und Schritte | Kraft-Zuschlag, Aktivminuten, 7 zu 28 Tage, Energie, Fitness, Trainings des Tages |
| Letzte Trainings | die letzten vier | Feed mit bis zu 40 Einheiten, bearbeiten, zusammenlegen |
| Was deine Werte bewegt | die drei stärksten Anteile, Deckel-Warnung, Logbuch-Summe | alle Anteile, Rechnung der Tagesform, alle Gründe |
| Hinweise | nur Warnungen, höchstens zwei | aufklappen: alle Hinweise mit Text |
| Umwelt | Nachttemperatur, Feinstaub und Pollen nur bei Auffälligkeit | aufklappen: Luftfeuchte, Höchstwert, Tageslänge |
| Tagesform im Schnitt | Durchschnitt und Unterschied zur Vorwoche | Diagramm, Tabelle, Wochen oder Monate |

Der Zurück-Pfeil führt auf „Heute“; welche Karten überhaupt erscheinen, bleibt unter **Profil → Einstellungen → Karten auf „Heute“** einstellbar.

### Kachelgrößen

Jede Karte lässt sich dort auch in der Größe ändern – wie die Widgets auf dem Startbildschirm des iPhones. Das lohnt sich vor allem für Nebenwerte wie Luftqualität: Feinstaub braucht keine ganze Karte, eine Zahl reicht.

| Größe | Maße | Inhalt |
| --- | --- | --- |
| **Klein** | halbe Breite, quadratisch (bei 390 px Bildschirm 172 × 172) | nur der wichtigste Wert mit Beschriftung |
| **Mittel** | ganze Breite, gleiche Höhe wie klein (358 × 172) | derselbe Wert, daneben eine zweite Zeile |
| **Groß** | ganze Breite, quadratisch (358 × 358) | die gewohnte Karte in fester quadratischer Form |
| **Voll** | ganze Breite, Höhe nach Inhalt | die Karte wie bisher (Standard) |

„Heute“ ist dafür ein Raster aus zwei Spalten. Zwei kleine Kacheln, die in der Liste aufeinanderfolgen, stehen nebeneinander; alles andere läuft über beide Spalten. Die Höhen rechnet CSS aus der Rasterbreite (`100cqw`), nicht aus der Fensterbreite – damit stimmen sie auch auf dem Tablet und im Querformat.

Eine Kachel zeigt pro Karte genau einen Wert (`cardSummary` in `js/ui/tiles.js`): Recovery, Tagesform, HRV, Stressmittel, Schlafdauer, Strain, offene Abschnitte, letztes Training, und bei Umwelt den auffälligsten Wert – Feinstaub mit grüner oder gelber Zahl je nach WHO-Richtwert, sonst Pollen, sonst die Nachttemperatur. Der ganze Kasten ist ein Knopf und öffnet die volle Ansicht, es geht also nichts verloren. Gespeichert wird das in `display.cardSizes`, ohne Eintrag bleibt alles wie bisher.

## Der Monatskalender

**Heute → Monat** zeigt den ganzen Monat als Raster von Montag bis Sonntag. Jeder Tag bekommt eine Farbe nach seinem Wert, wie eine Farbskala bei bedingter Formatierung in einer Tabelle. So fallen gute und schlechte Strecken sofort auf, und ein Tippen auf einen Tag öffnet ihn in der Tagesansicht.

- **Werte zur Auswahl:** Tagesform, Recovery, Schlaf, Strain und Glück. Die Wahl bleibt gespeichert.
- **Fünf Stufen:** Bei Tagesform, Recovery, Schlaf und Glück geht die Skala von Rot über Gelb nach Grün; die Grenzen liegen an den Schwellen aus den Einstellungen (Standard: unter 34 rot, ab 67 grün) und je einer Mitte darunter und darüber. Die Grenzen stehen unter dem Raster. Strain ist weder gut noch schlecht und läuft deshalb von hell nach kräftig.
- **Blättern:** Mit den Pfeilen oben einen Monat vor oder zurück, bis zum ersten Tag mit Daten. Unter dem Titel steht der Monatsdurchschnitt, unter dem Raster dazu der Unterschied zum Vormonat sowie der höchste und niedrigste Tag.
- **Markierungen:** Heute ist unterstrichen, der gewählte Tag umrandet. Ein gelber Punkt heißt, dass an dem Tag noch ein Check-in offen ist; Tage ohne Daten und künftige Tage bleiben grau.
- Auf sehr schmalen Bildschirmen (unter 360 Pixel) zeigen die Felder nur das Datum, die Farbe bleibt.

## Tagesform im Schnitt und Wochenenden

- **Heute → Tagesform im Schnitt:** Säulen mit dem Durchschnitt je Kalenderwoche (Montag bis Sonntag) oder je Monat, die letzten zwölf. Darüber der aktuelle Abschnitt mit dem Unterschied zum vorherigen; ein Tippen auf eine Säule zeigt Zeitraum, Anzahl der Tage und die Spanne. Die laufende Woche oder der laufende Monat ist heller. Auch als Tabelle.
- **Verlauf:** In allen Diagrammen sind Samstag und Sonntag farbig hinterlegt. Nachtwerte zählen zum Tag des Aufwachens; eine Freitagnacht erscheint also beim Samstag.

## Das Logbuch

Der Reiter **Logbuch** hält fest, was das Band nicht misst. Auf **Heute** steht eine kleine Karte mit den Werten des Tages und den Knöpfen **+ Glas Wasser** und **+ Kaffee** (oder dem Getränk, das du am häufigsten einträgst).

| Bereich | Eintragen | Richtwert im (i) |
| --- | --- | --- |
| Wasser | Glas oder Flasche mit einem Tippen, andere Mengen in 50-ml-Schritten | D-A-CH-Referenzwerte (DGE): 1,41 l aus Getränken mit 25 bis 50 Jahren; EFSA: 2,0 l (Frauen) und 2,5 l (Männer) Wasser insgesamt, also mit Essen |
| Koffein | Kaffee, Espresso, Cappuccino, Tee, Cola, Energydrink, Pre-Workout; Milligramm nach BfR, wo es einen Richtwert gibt, je Eintrag änderbar | EFSA: bis 400 mg am Tag, bis 200 mg auf einmal; schon 100 mg kurz vor dem Schlafen können stören |
| Glück | „Wie glücklich hast du dich heute insgesamt gefühlt?“, 0 bis 10 | Stufen des britischen Statistikamts ONS: 0–4 niedrig, 5–6 mittel, 7–8 hoch, 9–10 sehr hoch |
| Sport | Einheiten, die das Band nicht erfasst hat (Art, Dauer, Anstrengung); gemessene Workouts erscheinen von selbst | WHO: 150–300 min moderat oder 75–150 min intensiv pro Woche, Krafttraining an 2 Tagen |
| Arbeit | Stunden ohne Pausen, Schnellwahl frei, 4, 6, 8, 9, 10 h | Arbeitszeitgesetz: 8 h je Werktag, bis 10 h, 11 h Ruhe; WHO und ILO: ab 55 h pro Woche höheres Risiko für Schlaganfall und Herzkrankheit |
| Tagebuch | freier Text, speichert beim Tippen | — |

- **Ein Logbuch-Tag geht bis 4 Uhr früh.** Der Kaffee um halb eins zählt noch zum Vortag und gilt dort als „spät“.
- **Nachtragen:** oben mit den Pfeilen zum Vortag. Über den Stift neben jedem Eintrag änderst du Uhrzeit oder Menge oder löschst ihn; nach dem Eintragen und Löschen gibt es kurz **Rückgängig**.
- **Sport zählt nicht doppelt:** Passt ein Eintrag zeitlich (bis 30 Minuten daneben) zu einem gemessenen Workout derselben Art, gilt er als dieselbe Einheit: Dauer aus der Messung, Anstrengung aus dem Logbuch. Spaziergänge zählen zur Bewegung, aber nicht als Training.
- **Rückblick:** Diagramme für 14, 30 oder 90 Tage mit hinterlegten Wochenenden und Tabellenansicht, Durchschnittswerte, eine Tabelle „Wochen im Überblick“ und alle Tagebucheinträge mit Suche.
- **Einstellungen** unten im Logbuch oder unter **Profil → Einstellungen**: Trinkziel (Startwert 2 l), Größe von Glas und Flasche, Karte auf „Heute“ ein- oder ausblenden.

**Zusammenspiel mit dem Abendcheck:** Was im Logbuch steht, fragt der Abendcheck nicht noch einmal. Mit Wasser im Logbuch entfällt „Getrunken“, mit Koffein (oder „Heute kein Koffein“) die Koffein-Fragen, mit einer Trainingseinheit die Trainingsfragen; die Anstrengung fragt er nur, wenn sie im Logbuch fehlt. Oben im Abendcheck steht dann „Aus dem Logbuch“ mit einem Link zum Ändern. Die frühere Notiz im Abendcheck ist ins Tagebuch gewandert.

**In den Einsichten** (Profil → Einsichten) ist Glück ein eigener Zielwert (Filter „Glück“): Die App vergleicht Tage mit und ohne Sport, mit gutem und schlechtem Schlaf, mit langen Arbeitstagen, Stress, Natur, Tageslicht und mehr, jeweils am selben Tag, und Alkohol mit dem Glück am Tag danach. Dazu kommen Faktoren für die Nacht: lange Arbeitstage (ab 9 h), mehr als 300 mg Koffein und sehr glückliche Tage.

## Der Check-in

Der Check-in öffnet sich über den schwebenden Knopf unten rechts (siehe „Aufbau der App“) oder über die Karten auf „Heute“. Morgens und abends gibt es zuerst wenige **Kernfragen**, danach **optionale Fragen**, die wichtigsten zuerst.

| | Kernfragen | Folgefragen bei Bedarf |
| --- | --- | --- |
| Morgen | Erholung, Schlafgefühl, Muskelkater, Krankheitsgefühl | — |
| Abend | Stress, Alkohol, Koffein, Training | Anzahl Getränke, Uhrzeit des letzten Koffeins, Trainingsart, Dauer, Anstrengung |

Was du schon im Logbuch eingetragen hast, fällt abends weg (siehe oben). Supplements werden zur Kernfrage, sobald du in den letzten 14 Tagen welche angegeben hast; Nikotin und Cannabis, wenn du sie in den Einstellungen einschaltest. Die optionalen Fragen sind nach ihrer erwarteten Wirkung auf HRV, Ruhepuls und Schlaf sortiert: abends zum Beispiel besondere Ereignisse, Supplements, letzte Mahlzeit, Erholungsmaßnahmen, Bildschirm vor dem Schlafen. Ernährungs-, Stress- und Schlafumgebungsfragen rücken an ihren Vorschlagstagen nach vorn, der Wochenrückblick erscheint nur am gewählten Tag.

**Profil → Einstellungen → Anzeige und Check-in → Umfang:** „Kurz“ zeigt nur die Kernfragen, „Standard“ dazu die drei wichtigsten optionalen, „Ausführlich“ alle. Der Rest liegt immer hinter **Weitere Fragen**. Unbeantwortet bleibt leer und zählt nicht als „Nein“.

**Supplements:** über 50 Mittel in fünf Gruppen (Schlaf und Entspannung, Training und Leistung, Vitamine, Mineralstoffe, Weitere), mit Suche und eigenen Einträgen. Zuletzt genutzte stehen oben und sind vom Vortag vorbelegt. Die Einsichten vergleichen für jedes Mittel Tage mit und ohne.

## Standort und Umweltdaten

- Beim Anlegen „Standort erlauben“ oder später **Profil → Umwelt und Standort → Standort automatisch**.
- Die Koordinate wird auf etwa 1 km gerundet und nur auf dem Gerät gespeichert. Nur diese gerundete Koordinate geht an Open-Meteo.
- Beim ersten Mal lädt die App 92 Tage rückwirkend. Bei jedem Öffnen prüft sie still den Standort, wenn die Erlaubnis besteht; ab 25 km Abstand gilt der neue Ort. Wetter lädt sie höchstens alle drei Stunden neu.
- Ohne Standort-Erlaubnis: **Ort lieber von Hand wählen**.

## Infopunkte mit Normalwerten

Jeder Wert im Dashboard hat ein (i) mit dem allgemeinen Normal- oder Richtwert, der Quelle und der Einordnung deines Werts. Ein Etikett zeigt die Herkunft: offizielle Stelle (WHO, NHS, Royal College of Physicians, National Sleep Foundation, American Heart Association, Deutscher Wetterdienst, DGE mit den D-A-CH-Referenzwerten, EFSA, Bundesinstitut für Risikobewertung, britisches Statistikamt ONS, Arbeitszeitgesetz, WHO und ILO), Studie, Fachliteratur oder eigene Formkurve-Berechnung. Die Tabelle mit allen Werten steht im Konzeptdokument (Abschnitt 12).

## So kommen die Daten in die App

| Weg | Wofür | Wie |
| --- | --- | --- |
| Apple-Health-Export | Historie, Lücken nachholen | Health-App → Profilbild → „Alle Gesundheitsdaten exportieren“ → in Dateien sichern → in Formkurve unter **Profil → Daten importieren → Apple-Health-Export wählen** |
| Kurzbefehl „Formkurve Sync“ | täglich | Kurzbefehl ausführen → Formkurve öffnen → auf **Heute** im Hinweis **Einfügen und importieren** (sonst **Profil → Daten importieren**) |

Auf **Heute** zeigt die Karte „Belastung“ die **aktive Energie** des Tages in kcal (ohne Grundumsatz, wie Apple Health) und bei jedem Training die verbrannten kcal. Dafür muss Zepp „Aktive Energie“ an Apple Health schreiben.

### Wie die Zahlen zu Apple Health passen

Dieselben Messungen, andere Zusammenfassung. Apple Health zeigt je Nacht die **Spanne** aller Einzelmessungen mit Höchstwert, Formkurve braucht **eine Zahl je Nacht**, weil Baseline, Scores und Warnungen darauf rechnen. Deshalb stehen in der ganzen Ansicht von „Letzte Nacht“ jetzt beide: die Zahl und darunter die Spanne mit der Anzahl der Messungen.

| Wert | Formkurve | Apple Health zeigt | Beispiel aus echten Daten |
| --- | --- | --- | --- |
| HRV | geometrisches Mittel der Nachtmessungen (robust gegen einen Ausreißer nach oben) | Minimum bis Maximum der Einzelwerte | 56 ms, Spanne 22–92 ms aus 4 Messungen |
| Ruhepuls | 10. Perzentil des Pulses im Schlaf – der ruhigste Teil der Nacht, nicht das Minimum | den Wert, den das Band selbst als Ruhepuls meldet | 43 bpm, das Band meldet 43; Nachtpuls insgesamt 42–113 bpm |
| Atemfrequenz | Mittel über die Nacht | Spanne der Einzelmessungen | 13,3 /min, Spanne 11–18 /min aus 534 Messungen |
| Blutsauerstoff | Mittel; für die Frühwarnung zusätzlich Median und Minimum | Spanne | 97 %, Spanne 95–99 % |

Weicht der Ruhepuls des Bandes von unserem ab, steht das darunter („dein Gerät meldet 47 bpm an Apple Health“). Die Einheiten sind geprüft: HRV in ms (SDNN), Puls in bpm, Atmung in Atemzügen je Minute, SpO₂ in Prozent, Gewicht in kg, Temperatur in °C. Werte in °F, lb, kJ oder Sauerstoff als Anteil (0,97) werden beim Import umgerechnet.

**Korrigiert in 0.13.1:** Die aktive Energie aus dem Apple-Health-Export war tausendfach zu hoch. Apple schreibt kcal mit drei Dezimalstellen (`value="8.854"` für 8,854 kcal); der Punkt wurde als Tausendertrennung gelesen. Aus echten 165 kcal am Tag wurden so über 60 000. Beim ersten Start von 0.13.1 repariert die App die schon gespeicherten Werte selbst – erkannt an mehr als 20 kcal je Minute bei einer glatten Zahl –; ein neuer Import ist nicht nötig. Schritte bleiben unberührt, dort ist „1.234“ wirklich eine Tausendertrennung.

Die Anleitung für den Kurzbefehl steht in [KURZBEFEHL.md](KURZBEFEHL.md) und in der App unter **Profil → Daten importieren**. Importe landen immer im gerade angemeldeten Konto. Vorher in der Health-App unter Profilbild → Apps → Zepp alle Kategorien freigeben.

## Frühwarnungen

Auf „Heute“ erscheint eine Karte, wenn sich deine Werte über mehrere Tage von deinen eigenen entfernen. Grundlage ist das Konzeptdokument „Frühwarnsystem für Formkurve“. Abschaltbar unter **Profil → Einstellungen → Frühwarnungen**, alle Grenzen unter **Modell und Gewichte** änderbar.

| Warnung | Löst aus bei | Empfehlung im Text |
| --- | --- | --- |
| Beginnender Infekt | Ruhepuls und Atemfrequenz über, HRV unter deiner Baseline (1,5 σ), mindestens 2 der 3 Werte, 2 Nächte nacheinander | Schonen; bei Fieber, Atemnot oder mehr als 3 bis 5 Tagen zum Hausarzt |
| Ruhepuls dauerhaft hoch | 7-Tage-Median über 100 bpm, oder 8 bpm über der 90-Tage-Baseline über zwei Wochen | Hausarzt: Blutdruck, Schilddrüse, Blutbild |
| Blutsauerstoff nachts niedrig | Nächtlicher Median unter 90 % in mindestens 3 von 7 Nächten | Hausarzt oder Schlafmedizin, auch wegen Schlafapnoe |
| Schlaf chronisch kurz | Unter 6 h in mindestens 4 von 7 Nächten, und das 3 Wochen hintereinander | Schlafhygiene, danach Hausarzt |
| Stimmung dauerhaft niedrig | Glück 4 oder weniger an mindestens 10 von 14 Tagen | Hausarzt oder psychotherapeutische Sprechstunde, dazu die Telefonseelsorge |
| Infektgefahr aus dem Lebensstil | Gefahrenzahl an 3 der letzten 4 Tage über 38 (siehe unten) | Schlaf zuerst, Training locker, Stressquelle entschärfen |

**Die Regeln dahinter:**

- **Dauer statt Ausreißer.** Keine Warnung nach einer einzigen Nacht.
- **Störfaktoren zählen.** Alkohol im Logbuch oder ein harter Trainingstag davor machen aus der Infektwarnung eine Beobachtung („kann auch an … liegen“). Ein Krankheitsgefühl im Morgencheck hebt sie wieder an.
- **Erst mit Verlauf.** Warnungen, die auf der Baseline beruhen, brauchen mindestens 14 Vergleichsnächte. Ohne Historie bleibt es still.
- **Pause.** „Verstanden“ legt denselben Hinweis 7 Tage schlafen; die Pause gilt auch nach einem Neustart.
- **Keine Diagnose.** Die Texte benennen Abweichungen und raten zur ärztlichen Abklärung. In der Karte steht fest, dass bei Brustschmerz, Atemnot oder Ohnmacht der Notruf 112 gilt.
- **Temperatur:** Nur **gemessene Körpertemperatur** (Fieberthermometer, z. B. über Apple Health „Körpertemperatur“) zählt – ab 37,5 °C als Signal der Infektwarnung, im Vitalanteil der Recovery (−1 bzw. ab 38 °C −2) und in der Infektgefahr (+25 bzw. +50 Punkte). Ohne Messung bleibt Temperatur ganz draußen. Hauttemperatur vom Band und Außentemperatur der Nacht hängen an Decke und Zimmer und werden nur angezeigt.
- **Nicht umgesetzt:** Herzrhythmusstörungen (braucht ein zertifiziertes EKG).
- In den Beispieldaten erscheinen keine Warnungen, damit erfundene Werte niemanden beunruhigen.

## Training aufnehmen

Im Reiter **Training** ganz oben der grüne Startknopf (`js/ui/aufnahmeView.js`, Rechnung in `js/workout/aufnahme.js`). Ablauf wie bei Strava, Aussehen wie Apple Fitness/Health:

1. **Start:** Sportart wählen (zuletzt genutzte oben), Strecke mit GPS an oder aus (bei Laufen, Rad, Gehen, Wandern, Rudern, Ski von selbst an), Puls live von verbundenen Geräten (Pulsgurt, Uhr, Helio – bei diesem schaltet die App „Puls live“ selbst ein). Countdown 3-2-1.
2. **Während:** große Stoppuhr, Distanz, Pace bzw. km/h (letzte 60 s), Ø-Pace, Puls mit schlagendem Herz, Ø-Puls, aktive kcal (mit Puls nach Keytel, sonst MET), Karte mit Strecke (folgt dem aktuellen Punkt), Runden. Knöpfe: Runde, Pause; pausiert: Beenden, Weiter (Zeit blinkt gelb). Pfeil nach unten verkleinert zu einer Leiste über den Reitern; im Reiter „Training“ stemmt die **Hantel** solange Gewichte und ein roter Punkt pulsiert (pausiert: gelb, still).
3. **Speichern:** Titel-Vorschlag wie bei Strava („Morgenlauf“, „Kraft am Abend“), Beschreibung, Sportart, „Wie anstrengend war es?“ 1–10, Kilometer-Abschnitte. „Fortsetzen“ geht zurück in die Aufnahme, „Verwerfen“ fragt nach.

- **Übersteht das Schließen der App:** Die Aufnahme liegt nach jeder Änderung im Gerätespeicher; die Zeit wird immer aus Zeitstempeln gerechnet. Beendet iOS die Web-App, läuft sie beim Öffnen weiter. Der Bildschirm bleibt an (Wake Lock). **Grenze der Web-App:** Bei gesperrtem Bildschirm liefert Safari kein GPS – die Strecke hat dann eine Lücke, Zeit und Puls (vom Band) stimmen. Die native App kann später Hintergrund-GPS bekommen.
- **Karte:** MapLibre GL JS (Open Source, liegt in `karte/`, wird erst beim ersten Kartenbild geladen) mit den freien Stilen von OpenFreeMap (Positron hell, Dark dunkel) – ohne Schlüssel, Konto oder Cookies. Der Kartenserver sieht nur, welche Kacheln geladen werden. Abschaltbar im Startblatt („Karte anzeigen“), dann und ohne Netz bleibt es bei der Linie. Auch in der Detailansicht gespeicherter Einheiten.
- **Kein Wandern im Stand** (`punktDazu` in `js/workout/aufnahme.js`): Werte über 30 m Ungenauigkeit fallen weg. Meldet das GPS eine Geschwindigkeit (iPhone, Android), zählt Bewegung erst, wenn drei Werte in Folge über 0,6 m/s liegen, der Punkt weiter weg ist als seine Ungenauigkeit und der Sprung zur gemeldeten Geschwindigkeit passt. Ohne Geschwindigkeit (manche Browser) zählt der Mittelpunkt der letzten fünf Werte (ohne klaren Ausreißer), und nur, wenn er viermal hintereinander deutlich weiter weg ist als die Ungenauigkeit. Im Stand zeigt die Pace „–“. Getestet mit simuliertem Schreibtisch-Rauschen (weiß und langsam wandernd) und Ausreißern.
- **Wie ein Import gespeichert:** ein Training mit Quelle „Formkurve“ (Route als Polyline, Abschnitte, Runden, Höhenmeter, Pausen) plus die Pulswerte als Messwerte – Last, Zonen, Wochenpensum und Erkennung rechnen es von selbst mit; über das Online-Konto auf allen Geräten.
- **Später bearbeiten** wie bei Strava: im Feed oder in der Detailansicht „Bearbeiten“ – Titel, Beschreibung, Sportart, Anstrengung, Zeiten, Strecke, Ort, Bilder. Titel und Anstrengung gibt es jetzt für jede Einheit, auch gemessene und von Hand eingetragene.

## Abgleich mit deinem Gefühl (Kalibrierung)

Recovery, Strain und Schlafbedarf starten mit Werten für „einen typischen Menschen“. Ob sie zu dir passen, sagen die Checks (`js/model/kalibrierung.js`, Karte oben unter **Profil → Einsichten**):

| Größe | Verglichen mit | Gelernt wird | Ab |
|---|---|---|---|
| Recovery | Morgencheck „Wie erholt fühlst du dich?“ (1–5 → 12/31/50/69/88) | Steilheit `spread` und Lage `offset` der Kurve | 14 Morgen nach eingelaufener Baseline |
| Strain | Abendcheck „Wie anstrengend war der Tag körperlich?“ (neu, erste optionale Abendfrage) | Sättigung `k` in `100·(1−e^(−Last/k))` | 10 Abende |
| Schlafbedarf | zweite Nacht in Folge ohne Wecker („Wie aufgewacht?“, jetzt weit vorn im Morgencheck); sonst die Schlafdauer, ab der das Morgengefühl nicht mehr besser wird | Grundbedarf | 5 solche Nächte |

- **Gerechnet wird auf anonymen Zeilen**: je Tag gerundete Zahlen, kein Datum, keine Uhrzeit. Der Recovery-Rohwert ohne den Anteil des Gefühls, damit es sich nicht selbst bestätigt.
- **Schrumpfung und Grenzen:** wenige Daten ziehen zum Vorwert (Gewicht n/(n+30) bzw. 20 bzw. 10); Steilheit 0,8–4, Lage −1…1, k 100–600, Schlaf 6–10 h.
- **Automatisch** (Standard): gelernte Werte gelten, die eigenen Startwerte bleiben gespeichert. Abschaltbar, „Neu lernen“ verwirft den Stand. Neu gespeichert wird nur bei wesentlicher Änderung.
- **Anonyme Testdaten, automatisch:** Mit verbundenem Online-Konto fragt „Heute“ einmal, ob die App beitragen darf (Gesundheitsdaten nur mit ausdrücklicher Zustimmung). Bei Ja gehen einmal am Tag ohne weiteres Zutun die anonymen Zeilen des letzten Jahres (Tage ab 0 gezählt) nach `forschung/testdaten/items/<Zufallsnummer>` – mit grober Demografie als eigenen Feldern: Geschlecht, Alter in 5-Jahres-Gruppen, Größe und Gewicht auf 5, BMI ganzzahlig, Geräteklasse (nie der Gerätename). Jede Abgabe ersetzt die vorige unter neuer Nummer; Ausschalten (Profil → Einsichten) löscht sie. Die Regeln erlauben **kein Lesen** über die App.
- **Auswerten (Betreiber):** `node tools/testdaten-holen.mjs <projectId>` lädt alle Abgaben mit dem gcloud-Zugang des Projektbesitzers nach `testdaten/`, `node tools/kalibrierung.mjs testdaten/*.json --nach alter|geschlecht|bmi|geraet --kurz` rechnet je Nutzer den Abgleich und schlägt Startwerte vor – gesamt und je Gruppe. Ohne Dateien laufen drei virtuelle Testnutzer mit bekannter Wahrheit.
- **Pool:** Mit „Lernstand anonym abgeben“ gehen zusätzlich die gelernten Werte grob gerundet samt Gruppe (Geschlecht, Jahrzehnt) in den Pool; ab 5 Beiträgen je Gruppe starten neue Nutzer mit dem Median ihrer Gruppe, sonst mit dem aller.
- **Firestore-Regeln ergänzen:** für die Testdaten braucht es den neuen Block `match /forschung/testdaten/items/{item}` (steht in Profil → Konto → Online-Konten einrichten bzw. `FIRESTORE_RULES` in `js/sync/config.js`).
- **Tests** (`test/kalibrierung.test.mjs`): virtuelle Nutzer aus dem Beispielgenerator (`person: { gefuehl, kStrain, schlafBedarfH }`) – der Abgleich muss empfindliche von trägen, Lang- von Kurzschläfern unterscheiden und die Abweichung zum Gefühl um mindestens ein Drittel senken.

## Krankheitstage: was Infekten vorausgeht

Kranke Tage fallen aus der Baseline, damit ein Infekt die Normalwerte nicht verbiegt. Verloren sind sie damit nicht – sie sind die einzigen Tage, an denen sich prüfen lässt, welche Gewohnheiten bei **dir** einem Infekt vorausgingen (`js/analysis/illness.js`). Die Auswertung steht unter **Profil → Einsichten → Infekte und dein Lebensstil**.

### Wie gerechnet wird

1. Aus den Morgenchecks werden **Episoden** gebildet: aufeinanderfolgende Tage mit Krankheitsgefühl, ein Tag Lücke wird überbrückt (wer nichts eingetragen hat, war nicht gesund).
2. Vor jedem Beginn liegt ein **Vorlauffenster** von 5 Tagen. Was dort an Schlaf, Last, Alkohol, Stress, Koffein, Tageslicht, Nikotin, Reisen und Wetter stand, ist der „Fall“.
3. **Kontrollen** sind alle Fenster gleicher Länge, die mindestens 10 Tage von jeder Episode entfernt liegen – weder im Vorlauf noch in der Krankheit noch in der Erholung danach.
4. Je Größe vergleicht ein **Permutationstest** die Mittelwerte, die **Benjamini-Hochberg-Korrektur** berücksichtigt die vielen Vergleiche gleichzeitig. Angezeigt wird erst ab **3 Episoden** und 8 Kontrollfenstern; darunter steht, was fehlt.

Geprüft werden 20 Größen aus fünf Gruppen: Schlaf (Dauer, Schuld, Score, Nächte unter 6 h, verschobener Rhythmus), Messung (Erholung, HRV, Ruhepuls), Belastung (Strain, Belastungsspitze, Schritte), Gewohnheiten (Alkohol, Restkoffein, Wasser, Stress, Tageslicht, Nikotin), Ereignisse (Reise, Feier) und Körper (gemessene Körpertemperatur, nur wenn vorhanden). Die Außentemperatur der Nacht zählt seit 0.31 nicht mehr.

### Die persönliche Gefahrenzahl

Aus den letzten 5 Tagen entsteht eine Zahl von 0 bis 100 und daraus eine Lage: **ruhig** (unter 38), **erhöht**, **hoch** (ab 65).

- **Mit genug eigenen Episoden** zählen nur die Größen, die bei dir auffällig *und* in der ungünstigen Richtung waren. Gewichtet wird nach dem **standardisierten** Unterschied, damit Stunden, Punkte und Milligramm vergleichbar sind; der Beitrag richtet sich danach, wie weit der heutige Wert in Richtung „wie damals“ liegt. Jeder Punkt nennt seine Herkunft: „Schlafdauer liegt bei 6,4 h – vor deinen Infekten im Mittel 6,5 h, sonst 7,4 h.“
- **Ohne genug Episoden** rechnet die App mit **allgemeinem Wissen** – kurzer Schlaf, Schlafschuld, Dauerstress, Belastungsspitze, niedrige Erholung, Alkohol, Nikotin – und sagt ausdrücklich, dass es nicht die eigenen Zahlen sind. Die beiden am besten belegten Punkte: in Infektversuchen mit Rhinoviren erkrankten Kurzschläfer deutlich häufiger als Menschen mit über sieben Stunden ([Prather u. a. 2015](https://pubmed.ncbi.nlm.nih.gov/26118561/)), und anhaltender psychischer Stress erhöht die Infektwahrscheinlichkeit messbar ([Cohen u. a. 1991](https://pubmed.ncbi.nlm.nih.gov/1870641/)).

Die **Meldung** kommt erst, wenn die Zahl an 3 der letzten 4 Tage über 38 liegt und auch heute – ein einzelner schlechter Tag ist kein Muster. Während einer laufenden Krankheit warnt die App nicht vor Krankheit. In den Beispieldaten (400 Tage, drei eingebaute Infekte) liegt die Zahl im Median bei 8, am Tag vor den Episoden bei 61 bis 100, und an 13 von 401 Tagen kommt eine Meldung.

### Was das nicht ist

Keine Ursache und keine Vorhersage. Mit drei oder fünf Episoden ist jede Zahl weich, und die Faktoren hängen zusammen: wer schlecht schläft, trinkt oft auch mehr. Deshalb steht an jedem Ergebnis, auf wie vielen Episoden es beruht, die App schreibt „ging voraus“ statt „verursacht“, und gegenläufige Funde („sah vorher eher besser aus“) werden mit angezeigt statt verschwiegen.

## Datenprüfung: was fehlt und was deshalb nicht geht

**Profil → Daten importieren → Datenprüfung** listet jeden Messwert mit seinem Zustand und, wenn er fehlt, mit der Folge. Vier Zustände:

| Zustand | Heißt |
| --- | --- |
| Zahl und Zeitraum | kommt an und ist aktuell |
| „keine neuen Werte seit …“ | kam früher, fehlt aber seit mehr als 3 Tagen |
| „fehlt“ | nie angekommen, und es kostet eine Berechnung |
| „kommt an, ließ sich aber nicht lesen“ | Werte waren da, lagen aber außerhalb des Messbereichs oder hatten kein lesbares Datum oder keine Zahl |

Darunter steht, welche Berechnungen gerade nicht laufen und was ihnen fehlt, und getrennt davon, was nur noch auf Verlauf wartet (Recovery und Tagesform brauchen erst Vergleichsnächte). Verworfene Werte nennt die App mit Grund und Messbereich, etwa „40 außerhalb des Messbereichs (70–100 %)“; unbekannte Typen aus dem Kurzbefehl stehen mit Namen da.

Ein fehlender Wert ist nicht immer ein Fehler: Hauttemperatur, Körpertemperatur und Apples eigener Ruhepuls fehlen bei vielen Geräten, ohne dass etwas ausfällt. Solche Zeilen bleiben grau und lösen keine Meldung aus.

**Auf „Heute“** erscheint eine Meldung nur, wenn ein fehlender Wert wirklich eine Berechnung kostet; sie nennt die betroffenen Berechnungen und führt zur Prüfung. „Ausblenden“ merkt sich den Zustand, bis er sich ändert — fällt später ein weiterer Wert aus, meldet sie sich wieder. Ganz abschaltbar unter **Profil → Einstellungen → Hinweis bei fehlenden Messwerten**.

Die wichtigsten Abhängigkeiten:

| Fehlt | Dann fehlt |
| --- | --- |
| Herzfrequenz | Strain und Last, Aktivminuten, Belastungsbalance, Ruhepuls aus dem Schlaf |
| Schlafanalyse | Schlaf-Score, Schlafbedarf, Tiefschlaf und REM — und das Nachtfenster, also auch der Ruhepuls |
| HRV | der HRV-Anteil der Recovery; zusammen mit fehlendem Nachtpuls auch Recovery und Tagesform |
| Atemfrequenz, Blutsauerstoff, Hauttemperatur | je ein Teil des Vitalanteils; fehlen alle drei, fällt er ganz weg |
| Blutsauerstoff | die Frühwarnung „Blutsauerstoff niedrig“ |
| Schritte, Aktive Energie, VO₂max, Gewicht | nur die jeweilige Anzeige |

### Wenn die Tagesform leer bleibt

Schlaf-Score und Strain stehen oft schon da, während Tagesform und Recovery noch „–“ zeigen. Das ist kein Importfehler, sondern Absicht:

| | braucht |
| --- | --- |
| Schlaf-Score, Strain | nur die Nacht beziehungsweise den Tag selbst |
| Recovery | je Nacht **HRV oder Ruhepuls** und dazu **mindestens 5 Nächte davor** zum Vergleich (ab 14 gilt der Vergleich als eingespielt) |
| Tagesform | die Recovery dieses Tages |

Recovery misst keinen absoluten Wert, sondern den Abstand zu deinen eigenen Nächten. Ohne Vergleich gibt es deshalb keine Zahl. Die App schreibt den Grund direkt unter die Tagesform-Anzeige: fehlende Nachtwerte oder zu kurzer Vergleich.

**Nachsehen:** **Profil → Daten importieren → Die letzten Nächte** listet die letzten 14 Nächte mit HRV, Ruhepuls, Schlafdauer, der Zahl der Vergleichsnächte („Vgl.“) und der Recovery. Damit ist sofort sichtbar, ob ein Wert gar nicht ankommt oder nur die Geschichte fehlt. Darunter prüft die App selbst, ob die HRV im Schlaffenster liegt oder erst am Vortag, und sagt, ob der HRV-Tagesversatz richtig steht.

- **Eine Spalte durchgehend „fehlt“:** Der Wert kommt nicht aus Apple Health. In der Health-App unter Profilbild → Apps → **Zepp** alle Kategorien freigeben, in der Zepp-App synchronisieren und erst dann neu exportieren.
- **Ruhepuls:** Er stammt aus dem Puls im Schlaf (10. Perzentil); ein Stern in der Tabelle heißt, dass er aus dem Feld „Ruhepuls“ von Apple Health kommt. Dafür müssen Pulswerte in der Schlafphase liegen.
- **Nur wenige Vergleichsnächte:** Ein Apple-Health-Gesamtexport bringt die Historie auf einen Schlag mit (bis 400 Tage zurück); der Kurzbefehl liefert nur die letzten Tage.
- **HRV landet einen Tag zu früh:** Die Zeile unter der Tabelle sagt es. Dann unter **Beim Import** den HRV-Tagesversatz auf „+1 Tag“ stellen. Die Prüfung liest die Rohdaten und gilt unabhängig davon, wie der Schalter gerade steht.

## Sport: erkennen, eintragen, nachlesen

### „War das Sport?“

Lag dein Puls über längere Zeit erhöht, ohne dass ein Training eingetragen ist, fragt eine Karte auf „Heute“ nach. Erkannt wird ein Abschnitt, wenn der Puls mindestens 12 Minuten über deinem Ruhepuls + 30 bpm (oder über 55 % des Maximalpulses) liegt; Pausen bis 5 Minuten überbrückt die App, Schlafzeiten und bereits bekannte Trainings lässt sie aus. Die Karte zeigt Zeitraum, Dauer, Ø- und Höchstpuls, Schritte je Minute und Energie – daraus wird die Art geschätzt.

Du kannst alles ändern: die **Sportart** aus 33 Arten in fünf Gruppen (Ausdauer, Kraft und Studio, Ballsport, Beweglichkeit, Alltag), den **Zeitraum** über Von und Bis. **Eintragen** schreibt die Einheit ins Logbuch, **Kein Sport** merkt sich den Zeitraum und fragt nicht wieder.

Zum Ballsport gehören Fußball, Basketball, Volleyball, Handball, Tennis, Tischtennis, Badminton, Squash, Padel, Hockey und Golf. Unter Alltag stehen auch Hausarbeit, **Intimität** und **Stress, Aufregung** — erhöhter Puls hat nicht immer mit Sport zu tun, und was die App als das erkennt, was es war, verfälscht die Last nicht. Intimität lässt sich unter **Profil → Einstellungen → Intimität zur Auswahl anbieten** ausblenden; sie und Stress zählen nicht ins Trainingspensum.

### Die Schätzung lernt mit

Jede Sportart hat Startwerte für Puls, Dauer, Schritte je Minute und Tageszeit. Trägst du eine Einheit ein, wandern die Werte dieser Art auf deine eigenen zu; nach etwa zehn Einträgen zählt fast nur noch, was du selbst eingetragen hast. So unterscheidet die App mit der Zeit dein Krafttraining von deinem Fußball, auch wenn der Puls ähnlich aussieht. Auch die vorgeschlagene Dauer mischt sich aus Messung (65 %) und deiner Gewohnheit (35 %).

Das Gelernte liegt in den Einstellungen und gleicht sich mit deinen Geräten ab. **Profil → Einstellungen → Was die App gelernt hat** zeigt, wie viele Arten die App aus wie vielen Einträgen kennt, und beginnt auf Wunsch von vorn.

### „Kein Sport“ ist auch eine Antwort

Ein abgelehnter Abschnitt war bisher nur für diesen einen Zeitraum vergessen. Jetzt ist er ein **Gegenbeispiel**: gespeichert werden Puls, Dauer, Schritte je Minute und Tageszeit – ohne Datum –, und daraus lernt die App, wie Alltag bei dir aussieht.

| Ähnlichkeit zu Abgelehntem | Was passiert |
| --- | --- |
| hoch (ab 0,78) | Die App fragt **nicht mehr**. Die Karte sagt am Fuß, wie viele Abschnitte sie deshalb übergangen hat. |
| mittel (ab 0,5) | Sie fragt, sagt aber dazu: „Sieht aus wie Abschnitte, die du schon abgelehnt hast.“ |
| niedrig | normale Frage |

Verglichen wird mit dem nächsten Nachbarn unter den Gegenbeispielen, normiert auf die Streuung je Merkmal. Das Vertrauen wächst mit der **Zahl der Ablehnungen** (ab vier zählt es voll), nicht mit der Zahl der Muster – dreimal denselben Weg abzulehnen ist ein klares Nein. Fast gleiche Muster werden zusammengefasst, damit nicht ein Pendelweg alles überstimmt; höchstens 40 Muster bleiben gespeichert.

So verschwinden mit der Zeit die Fragen nach dem Treppenhaus, dem Pendeln und der Aufregung im Meeting – ohne dass die Erkennung unempfindlich wird: ein echtes Training sieht anders aus und wird weiter gefragt. **Profil → Einstellungen → Abgelehnte Muster verwerfen** macht es rückgängig, falls die App hartnäckig das Falsche verschweigt.

### Gemeinsam besser erkennen (freiwillig, anonym)

Die Startwerte je Sportart stehen im Code – Lehrbuchzahlen. Wer möchte, gibt eine **anonyme Zusammenfassung** seines Lernstands ab; daraus entsteht ein Durchschnittsmodell, das allen bessere Startwerte gibt. Der Schalter steht unter **Profil → Einstellungen → Gemeinsam besser erkennen** und ist **aus**, bis du ausdrücklich zustimmst; vorher zeigt die App genau, was abgehen würde.

| Regel | Wert |
| --- | --- |
| Eigene Einträge je Sportart, bevor sie abgegeben wird | mindestens 3 |
| Rundung | Puls auf 5 bpm, Dauer auf 5 min, Schritte je Minute auf 5, Tageszeit auf halbe Stunden |
| Zeitangabe | nur der Monat, kein Tag |
| Beiträge, bevor eine Sportart zurückgespielt wird | mindestens 5 verschiedene |
| Gegenbeispiele je Beitrag | höchstens 12, und nur ab 3 Mustern |
| Private Arten (Intimität) | gehen nie mit |
| Kennung | jede Abgabe bekommt eine neue Zufallsnummer, die vorherige wird gelöscht |

Nicht dabei: Name, E-Mail, Gerät, einzelne Tage, Zeitstempel, Messwerte, Logbuch, Ort. Zusammengefasst wird je Sportart über den **Median** der Beiträge – ein Ausreißer verschiebt also nichts. Fremde Gegenbeispiele zählen nur zur Hälfte und nur, solange eigene fehlen: Alltag sieht bei jedem anders aus. Eigene Einträge wiegen immer schwerer als der Durchschnitt.

Die Beiträge liegen in einer eigenen Sammlung `pool/beitraege` des Firebase-Projekts, getrennt von den Ende-zu-Ende verschlüsselten Nutzerdaten und ohne Personenbezug. Die vier zusätzlichen Regelzeilen stehen in den Firestore-Regeln unter **Profil → Konto**; wer die Sammlung nicht will, lässt sie weg – die App läuft ohne. **Beitrag zurückziehen** löscht die eigene Abgabe wieder.

### Was die Erkennung zusammenfasst

Zwei Abschnitte mit weniger als 15 Minuten Pause dazwischen gelten als eine Einheit: Hantelbank, zehn Minuten reden, weiter. Die Karte nennt die Pause, damit die Zusammenfassung nachvollziehbar bleibt.

### Zusammenfassung einer Einheit

Ein Tipp auf eine Trainingszeile unter **Belastung** öffnet die Zusammenfassung: Zeitraum und Quelle, Dauer, Ø- und Höchstpuls, Schritte im Zeitraum, Energie, die Last dieser Einheit und die Zeit in den sechs Pulszonen als Balken und Liste.

## Wie Schlaf, Erholung und Logbuch zusammenhängen

### Schlafbedarf

Der Bedarf ist keine feste Zahl, sondern wächst mit dem, was hinter dir liegt:

| Teil | Wirkung |
| --- | --- |
| Grundbedarf | aus den Körperdaten, Standard 8,0 h |
| Schlafschuld der letzten drei Nächte | 25 % des Fehlbetrags |
| Belastung | Strain über 40 am Vortag (voll) und am Tag davor (zur Hälfte) |
| Schwache Erholung | Recovery der letzten zwei Nächte unter 55, je Punkt 0,012 h |
| Mittagsschlaf | zieht bis zu 1 h ab |

Der Mehrbedarf ist zusammen auf 2,5 h gedeckelt. Zwei Nächte Party mit wenig Schlaf, hohem Strain und schwacher Erholung heben ihn also deutlich – in der Schlafkarte steht die Rechnung aufgeschlüsselt: „Bedarf 9:45 h = 8:00 h Grundbedarf + 1,0 h Schlafschuld + 0,5 h für die Belastung davor + 0,3 h für die schwache Erholung“.

### Warum eine durchzechte Nacht die Tagesform nicht rettet

Bis Version 0.9 zählte der heutige Tag nur zur Hälfte in die Tagesform, und Belastungsbalance und Langzeit-Fitness (zusammen 30 %) ändern sich kaum. Nach einer kurzen Nacht mit Alkohol konnte die Tagesform deshalb höher liegen als an einem normalen Tag davor — die langsamen Teile trugen darüber hinweg. Seit 0.10 gilt:

| | vorher | jetzt |
| --- | --- | --- |
| Heute zählt | 50 % | 60 % |
| Recovery | 45 % | 50 % |
| Belastungsbalance | 15 % | 10 % |
| **Deckel** | — | Liegt die Recovery heute unter 40, kann die Tagesform höchstens 15 Punkte darüber liegen |

Dazu zieht ein verschobener Rhythmus Punkte: Gehst du 1,5 h später schlafen als sonst −2, ab 3 h später −4. Beides steht mit Begründung in der Karte **Was deine Werte bewegt**, die jetzt auch zeigt, **woraus die Tagesform entsteht** — jeder Anteil mit Wert und Gewicht, und ob der Deckel gegriffen hat.

### Warum Schlaf-Score und Recovery auseinanderlaufen können

Der Schlaf-Score bewertet den **Schlaf**, die Recovery den **Zustand am Morgen**. Lange und durchgehend zu schlafen heißt nicht, dass die Nacht erholsam war. Damit der Score das nicht übersieht, zählt seit Version 0.9 ein fünfter Anteil mit:

| Anteil | Gewicht | Woraus |
| --- | --- | --- |
| Dauer | 0,35 | geschlafene Zeit gegen den Bedarf |
| Effizienz | 0,18 | Schlafzeit gegen Zeit im Bett |
| Tiefschlaf und REM | 0,17 | Anteil erholsamer Phasen |
| Regelmäßigkeit | 0,15 | Streuung von Einschlaf- und Aufwachzeit über 7 Tage |
| **Nächtliche Ruhe** | 0,15 | HRV über und Ruhepuls unter deiner Baseline |

Fällt die nächtliche Ruhe niedrig aus, während der Rest stimmt, schreibt die App es in die Schlafkarte: lang geschlafen, aber unruhig. Ohne Baseline bleibt der Anteil leer und die übrigen werden neu gewichtet. Ein Rest Überschneidung bleibt bewusst: HRV und Puls zählen über diesen Anteil mit etwa 3 % ein zweites Mal in die Recovery hinein.

### Logbuch in der Tagesform

Alkohol, Koffein und Wasser wirken auf HRV, Puls und Schlaf – und stecken damit schon in den Messwerten. Trotzdem zählen sie zusätzlich mit, aber klein und immer mit Begründung:

| Eintrag | Punkte |
| --- | --- |
| Alkohol am Abend davor | −3, je weiteres Getränk −1, höchstens −5 |
| Restkoffein beim Einschlafen | bis −2, gleitend ab 40 mg, voll ab 150 mg |
| Mehr als 400 mg Koffein am Tag | −1 |
| Unter 60 % des Trinkziels (nur an zu Ende notierten Tagen) | −2 |
| Trinkziel erreicht | +1 |

**Ein angefangener Tag ist eine Messlücke, kein Beleg.** Wer morgens ein Glas einträgt und danach vergisst, hat nicht zu wenig getrunken. Ein Trink-Tag zählt deshalb erst dann als erfasst, wenn **nach 18 Uhr noch etwas dazukam** (nach Mitternacht Eingetragenes gehört zum Vortag und ist spät genug). Bis dahin gibt es keinen Abzug, und der Tag fließt weder in die Einsichten noch in die Krankheitsanalyse ein – im Logbuch steht dann ein Hinweis darunter. Das Trinkziel zu erreichen gibt den Bonus trotzdem, denn dafür braucht es keinen Abendeintrag. Tage ganz ohne Eintrag waren schon vorher folgenlos (`waterMl: null`).

Zusammen höchstens −6 und +1 auf die Tagesform. Die Gründe stehen auf „Heute“ unter **Was deine Werte bewegt**. Abschaltbar unter **Profil → Einstellungen → Logbuch zählt zur Tagesform**, alle Punkte änderbar unter **Modell und Gewichte**.

### Koffein: wann, nicht nur wie viel

Die Summe allein sagt wenig. 300 mg bis mittags sind etwas anderes als 150 mg um 19 Uhr. Deshalb rechnet die App mit dem **Restkoffein zum Einschlafen**: jede Dosis baut sich mit ihrer Halbwertszeit ab (5 h, einstellbar 3–7), und was beim Einschlafen noch im Körper ist, wird aufsummiert.

```
Rest(t) = Σ mg_i · 2^(−(t − t_i) / Halbwertszeit)
```

Das ersetzt die starre Regel „nach 17 Uhr ist spät“ (`js/model/caffeine.js`). Wer um 2 Uhr ins Bett geht, hat um 17 Uhr neun Stunden Abstand; wer um 21 Uhr schläft, nur vier. Dieselbe Tasse, ganz andere Wirkung – und nur der Abstand zum Einschlafen kennt den Unterschied. Zwei Beispiele aus den Tests:

| Koffein | Einschlafen | Rest | Folge |
| --- | --- | --- | --- |
| 2 × 90 mg um 7 und 9 Uhr | 23:30 | 21 mg | kostet nichts |
| 2 × 90 mg um 18 und 20 Uhr | 23:30 | 97 mg | Abzug, mit Begründung |
| 160 mg um 17 Uhr | 21:30 | 86 mg | Abzug |
| 160 mg um 17 Uhr | 2:00 | 46 mg | kaum noch |

Fehlt die Einschlafzeit (etwa für den heutigen Abend, der noch nicht gelaufen ist), greift weiter die Stundenregel. Im Logbuch zeigt die Koffeinkarte darum eine Vorschau: **„Bei deiner üblichen Einschlafzeit wären noch etwa 25 mg im Körper“** – vor der Entscheidung, nicht danach.

Mitgemessen, aber **nicht bewertet**: der Abstand zwischen Aufwachen und dem **ersten** Schluck. Er steht in der Koffeinkarte und wird in den Einsichten geprüft („Erster Kaffee in der ersten halben Stunde“), bekommt aber keine Punkte – dafür gibt die Forschung keinen belastbaren Effekt her. Neu in den Einsichten sind außerdem „Viel Restkoffein beim Einschlafen (ab 75 mg)“ und „Letztes Koffein unter 4 h vor dem Einschlafen“.

### Wann der Check ausgefüllt wurde

Dieselbe Frage, zwei Antworten – je nachdem, wann sie fällt. Der Morgencheck fragt nach Gefühl, Energie und Muskelkater; diese Antworten messen etwas anderes, wenn sie fünf Stunden nach dem Aufwachen fallen. Also geht das **Gefühl mit einem Gewicht** in die Erholung ein, statt entweder voll zu zählen oder zu fehlen (`js/survey/timing.js`):

| Morgencheck | Gewicht | Warum |
| --- | --- | --- |
| unter 15 min nach dem Aufwachen | 80 % | Schlafträgheit: sie dauert 15 bis 60 Minuten und verschwindet von selbst |
| 15 min bis 3 h | 100 % | das brauchbarste Urteil über die Nacht |
| 3 bis 8 h | gleitend 100 → 40 % | beschreibt zunehmend den Tag statt die Nacht |
| über 8 h | 40 % | |
| an einem anderen Tag nachgetragen | 30 % | Erinnerung, nicht Messung |

Die **Messwerte bleiben unberührt** – HRV, Puls und Schlaf zählen immer gleich. Nur der subjektive Anteil schrumpft, und die Karte **Was deine Werte bewegt** sagt, warum: „Morgencheck erst 5,3 h nach dem Aufwachen – dann beschreibt das Gefühl schon den halben Tag und zählt für die Erholung weniger (72 %).“ Hinter „Gefühl“ steht das Gewicht. Abschaltbar unter **Modell → Recovery** (`timing.on`), Grenzen dort einstellbar.

Beim Abendcheck zählt die andere Richtung: wer um 18 Uhr ausfüllt und um 1 Uhr ins Bett geht, hat sieben Stunden nicht erfasst. Die App sagt das („Abendcheck 7,0 h vor dem Einschlafen – Alkohol, Koffein oder Bildschirmzeit danach stehen nicht in den Antworten“) und verlässt sich für diese Dinge auf das **Logbuch mit seinen echten Uhrzeiten**. Wurde der Abendcheck erst nach dem Einschlafen ausgefüllt, heißt es offen: Rückblick.

### Störfaktoren an den Nachtwerten

Fällt ein Nachtwert um mehr als eine Standardabweichung aus dem Rahmen, sucht die App nach einer bekannten Erklärung und schreibt sie unter die Werte:

| Erklärung | Betrifft |
| --- | --- |
| Alkohol am Abend davor | Ruhepuls, HRV |
| Hartes Training am Tag davor (Strain ab 70) | Ruhepuls, HRV, Atemfrequenz |
| Letztes Koffein nach 17 Uhr | HRV |
| Nacht unter 5 Stunden | Ruhepuls, HRV |

Dieselbe Liste benutzt die Infektwarnung: Gibt es eine Erklärung und kein Krankheitsgefühl, bleibt es eine Beobachtung statt einer Warnung, und der Text nennt den Grund samt Größenordnung („Alkohol hebt den Ruhepuls typischerweise um 5 bis 10 bpm“). Steht im Logbuch nichts, sagt die App auch das.

### Gewicht über die Zeit

**Profil → Körperdaten → Gewicht** nimmt einzelne Messungen mit Datum entgegen, statt einen festen Wert zu überschreiben. Jede Eingabe wird wie ein Messwert aus Apple Health gespeichert, gleicht sich also mit anderen Geräten ab und erscheint in der Datenprüfung. Darunter stehen der Verlauf der letzten 90 Tage, die letzte Messung und die Veränderung gegenüber den 30 Tagen davor; im Reiter **Verlauf** gibt es dieselbe Kurve über den gewählten Zeitraum. Eine Waage, die an Health schreibt, füllt den Verlauf von selbst. Zwischen zwei Messungen gilt die letzte, längstens 21 Tage.

## Last und Strain: auch ein Tag ohne Training kostet

Bis 0.17 zählte für die Tageslast nur, was in einer **Pulszone** lag. Zone 1 beginnt nach Karvonen bei der Hälfte der Herzfrequenzreserve – bei Ruhepuls 45 und Maximalpuls 190 also erst bei **117 bpm**. Ein Reisetag mit acht Stunden zwischen 90 und 110 bpm ergab damit exakt null. Das war falsch: anstrengend ist auch, was keine Zone erreicht.

Jetzt zählt jeder Schlag über einer Ruheschwelle, exponentiell gewichtet (Banister-TRIMP):

```
x        = (Puls − Ruhepuls) / (Maximalpuls − Ruhepuls)
über     = max(0, x − 0,18)
Last/min = über · e^(b · über)        b = 1,92 (m) / 1,67 (w)
```

Die Schwelle von 0,18 ist ruhiges Sitzen; darunter ist Alltag keine Belastung. Mit Ruhepuls 45 und Maximalpuls 190:

| Puls | was das ist | Last je Minute | eine Stunde davon |
| --- | --- | --- | --- |
| 75 | sitzen | 0,03 | 2 |
| 100 | unterwegs, Treppen, Hetze | 0,29 | 17 |
| 130 | zügig, leichtes Training | 0,86 | 51 |
| 150 | laufen | 1,53 | 92 |

Aus der Tagessumme wird der Strain wie bisher: `100 · (1 − e^(−Last/250))`. An echten Daten der letzten zehn Tage:

| Tag | alt (Zonen) | neu |
| --- | --- | --- |
| ruhiger Bürotag | 0,0 | 16–22 |
| viel unterwegs | 0,0 | 35 |
| aktiv, 8–12k Schritte | 0,0–1,3 | 42–62 |
| Training | 27,3 | 58–74 |

Die Schwellen in den Einstellungen (`regularStrain: 30`, `strainNeedFrom: 40`) bleiben damit gültig, und kein Tag ohne Training rutscht fälschlich in den Trainingsbereich.

Dazu:

- **Zonenminuten bleiben.** Für eine einzelne Einheit sind Grundlage, Schwelle und maximal die richtige Sprache; für den ganzen Tag sind sie es nicht.
- **Lücken zählen nicht.** Ein Messwert gilt bis zum nächsten, höchstens 10 Minuten. Ein Band, das zwei Stunden nichts liefert, erzeugt keine Last.
- **Ohne Puls wird geschätzt** – aber nur für die Zeiträume ohne Puls, mit 3 Last je 1000 Schritte, und getrennt ausgewiesen (`d.loadHr` gemessen, `d.loadSteps` gerechnet).
- **Als Stress markierte Einheiten** werden mit ihrer eigenen Last wieder abgezogen (`d.loadAbzug`).

## Das Stresslevel

Ein erhöhter Puls ist nur dann Anspannung, wenn er **nicht** vom Gehen kommt. Deshalb rechnet die App je Fünf-Minuten-Fenster:

1. **Puls über der Tagesruhe.** Bezug ist nicht der nächtliche Ruhepuls, sondern das 10. Perzentil der ruhigen Fenster **dieses Tages** (bis 2 Schritte je Minute). 60 bpm im Sitzen sind bei dem einen Anspannung, bei dem anderen Normalzustand.
2. **Bewegung zieht ab.** Schritte im selben Fenster erklären den Puls; ab etwa 60 Schritten je Minute bleibt nichts übrig. Dazu kommen die **bekannten Trainings**: ein Fenster innerhalb einer Einheit steht auf 0, denn Rudern und Radfahren machen kaum Schritte, und ein Puls von 155 beim Training ist Belastung, nicht Anspannung. Solche Fenster zählen auch nicht bei der Tagesruhe mit.
3. **HRV, wenn vorhanden.** Liegt sie im Fenster unter deinem nächtlichen Normalwert (z ≤ −1,5 voll), kommt das obendrauf. Viele Bänder messen tagsüber kaum HRV; fehlt sie, trägt der Puls die ganze Skala, statt dass geraten wird.

Heraus kommt 0 bis 100 und daraus vier Stufen: **ruhig** (unter 20), **leicht** (20), **erhöht** (40), **hoch** (ab 66). Die Skala ist an deinen echten Daten geeicht: ohne Bewegung geht der Puls selten über ein gutes Viertel der Reserve, deshalb gilt ein Anteil von 0,55 als voll. Das ergibt über alle Tage hinweg 43 % ruhig, 36 % leicht, 18 % erhöht, 3 % hoch – eine Skala, die oben und unten noch etwas zu sagen hat. Schlafzeiten bleiben außen vor.

Das ist **keine** Messung von Cortisol oder Psyche, sondern eine Beschreibung des autonomen Zustands: Puls hoch ohne Bewegung, HRV niedrig.

## HRV: was wirklich ankommt

Zepp misst die HRV die ganze Nacht, schreibt aber nur wenige Werte an Apple Health. In einem echten Export über elf Tage:

| Messgröße | Werte im Export |
| --- | --- |
| Puls | 42 077 |
| Atemfrequenz | 4 715 |
| Blutsauerstoff | 922 |
| **HRV** | **30** (2 bis 5 je Nacht, etwa alle zwei Stunden) |

Die Werte selbst kommen korrekt an: Typ `HeartRateVariabilitySDNN`, Einheit ms, verworfen wird nur, was außerhalb von 5–300 ms liegt. Dass die Zepp-App höhere Zahlen zeigt, hat zwei Gründe:

1. **Die App mittelt über eine viel dichtere Messreihe**, die Apple Health nie zu sehen bekommt. Die zwei bis fünf übertragenen Stichproben einer Nacht streuen stark – in einer einzigen Nacht lagen 22 und 92 ms nebeneinander.
2. **Der Tageswert ist ein geometrisches Mittel** über die Nachtmessungen, nicht der Höchstwert. Zepp zeigt eher den Durchschnitt der ganzen Nacht, in der die hohen Tiefschlafwerte überwiegen.

Deshalb zeigt die App jetzt nicht mehr nur eine Zahl: unter „Letzte Nacht“ steht der **HRV-Verlauf der letzten zwölf Stunden** mit jeder einzelnen Messung als Punkt, dem eigenen Normalbereich als grünem Band und dem Schlaf grau hinterlegt – dazu Anzahl, Median und Spanne. Sind es weniger als acht Messungen, sagt die App das auch. Das Fenster endet bei der letzten Messung, nicht bei der Uhrzeit, damit es tagsüber nicht leer ist. Dieselbe Größe gibt es im Tagesverlauf als eigene Kurve. Dicht wird die Reihe erst über die direkte Bluetooth-Verbindung.

## Tagesverlauf: alle Werte über den Tag

Die Karte **Stress & Tagesverlauf** auf „Heute“ zeigt Mittelwert und Stufe des Stresslevels, die Spitze mit Uhrzeit, wie lange der Tag erhöht war und die Tagesruhe – darunter eine kompakte Kurve. Ein Tipp öffnet das Blatt mit dem ganzen Tag:

- **Darstellung wie in Apple Health:** Puls, Atemfrequenz und Blutsauerstoff als Kapseln von Minimum bis Maximum (am Tag je 15 bzw. 20 Minuten, in der Woche je Tag), Schritte und Energie als Balken (Stunde bzw. Tag), HRV als Punkte (in der Woche als Spanne je Tag), Stress und Last als Linie. Atmung und Sauerstoff erscheinen nur, wenn es Messwerte gibt.
- **Nachtwerte nach Uhrzeit:** Die Rohwerte werden über die Uhrzeit gesammelt, nicht über den Kalendertag des Pakets – Werte, die ein Gerät dem Vortag zuordnet, fehlen also nicht. HRV erscheint als Punkte mit gestrichelter Verbindung, weil eine durchgezogene Linie bei zwei Messungen je Nacht eine Dichte vortäuschen würde, die es nicht gibt.
- **Das Schlaffenster ist hinterlegt**, Trainings sind markiert, Lücken über 20 Minuten werden nicht überbrückt, sondern bleiben Lücken.
- **Ein Stressband** über 24 Stunden zeigt auf einen Blick, wann der Tag ruhig und wann er angespannt war.
- **Woher die Last kommt** steht darunter: gemessene Minuten, aus Schritten geschätzter Anteil, Abzug für Stress-Einheiten.
- **Ablesen:** Mit der Maus über die Kurve fahren oder mit dem Finger darüberziehen zeigt eine senkrechte Linie, hebt den Punkt hervor und schreibt Wert und Uhrzeit darüber. Mit der Tastatur geht es über die Pfeiltasten Punkt für Punkt.
- **Tag oder Woche:** Oben lässt sich auf eine Woche umschalten. Dann hängen sieben Tage aneinander, die Tagesgrenzen sind als feine Linien gezogen, unter jedem Abschnitt steht der Wochentag, und die Liste zeigt je Tag Mittelwert, Spitze und Zeit im erhöhten Bereich. Pfeile links und rechts blättern tage- oder wochenweise (mit Alt auch über die Tastatur).
- **Wischen:** Schnell waagrecht über das Diagramm wischen wechselt zum Tag (bzw. zur Woche) davor oder danach. Langsames Ziehen liest weiter Werte ab.

### Verlauf-Reiter: Darstellung

- **HRV als Kerze je Nacht:** Docht = kleinste bis größte Messung, Körper = mittlere Hälfte (25.–75. Perzentil), Querstrich = Nachtwert (geometrisches Mittel). Grün im eigenen Normalbereich, orange darunter.
- **Puls** als Spanne je Tag mit dem Ruhepuls als Punkt; **Atemfrequenz** und **Blutsauerstoff** als Spanne der Nacht mit dem Mittel als Punkt.
- Feste Achsen (etwa 0–2 bei der Belastungsbalance) wachsen mit, wenn ein Wert darüber liegt; nichts läuft mehr über den Kartenrand.

## Täglicher Ablauf

1. Morgens: Kurzbefehl ausführen, Formkurve öffnen, auf „Heute“ **Einfügen und importieren** tippen.
2. Morgencheck über den Knopf unten rechts: vier Kernfragen, etwa 20 Sekunden. Erst danach zeigt die App die Scores, damit die Zahl dein Gefühl nicht beeinflusst.
3. Über den Tag: Wasser und Kaffee mit einem Tippen auf „Heute“ oder im Logbuch eintragen, Sport ohne Band dort ergänzen.
4. Abends: Glück, Arbeitszeit und ein paar Zeilen Tagebuch im Logbuch, dann der Abendcheck, etwa 30 Sekunden; was im Logbuch steht, fragt er nicht mehr. Erinnern kann eine Kurzbefehl-Automation „Tageszeit 21:00 → Mitteilung anzeigen“.
5. Nach etwa 6 Wochen werden die Einsichten belastbar.

## Die Nacht im Detail

Ein Tipp auf den Balken eines Werts unter **Letzte Nacht** – oder auf **Phasen ansehen** in der Schlafkarte – öffnet den Verlauf. Oben vier Zeiträume (**Nacht, Woche, Monat, 6 M**), darunter die Auswahl zwischen Schlaf, HRV, Puls, Atmung und Sauerstoff.

- **Nacht, Schlaf:** die Phasen als Spuren wie in der Health-App, Wach oben bis Tief unten, mit den Farben Rot, Türkis, Blau und Indigo. Darunter Dauer und Anteil je Phase.
- **Nacht, Messwert:** der Verlauf aus den Einzelmessungen, mit deinem Schnitt als gestrichelter Linie und dem üblichen Bereich grau hinterlegt.
- **Woche bis 6 Monate:** je Nacht eine Säule – beim Schlaf nach Phasen gestapelt, sonst ein Punkt je Nacht mit der Mittellinie. Ein Tipp auf eine Säule springt in diese Nacht.

Wie viele Messwerte dabei zusammenkommen, hängt vom Band ab: Puls, Atmung und Sauerstoff liefern pro Nacht Dutzende bis Hunderte Werte, HRV oft nur zwei bis fünf.

## Der Reiter „Training“

Alles rund ums Training an einer Stelle, ein Tipp in der Leiste unten (`js/ui/trainingView.js`):

| Bereich | Was er zeigt |
| --- | --- |
| **Diese Woche** | Minuten gegen das WHO-Ziel (150–300 min) als Ring, Säulen je Tag (antippen: der Tag mit seinen Einheiten, offenen Fragen und Eintragen für diesen Tag; waagrecht wischen: andere Woche), Einheiten, Kraft-Tage (Ziel 2), Strecke, Vorwoche; ein Satz zur Belastung aus 7 zu 28 Tagen und der Erholung von heute. Mit den Pfeilen in frühere Wochen. |
| **Training eintragen** | die vier zuletzt genutzten Sportarten als große Knöpfe mit ihrer üblichen Dauer (Median der letzten zehn, auf 5 min gerundet), Beginn jetzt; „Andere Einheit“ für alles andere |
| **War das Sport?** | die offenen Fragen der Erkennung für heute und gestern |
| **Trainings** | der Feed mit Filter je Sportart und Durchschnitten, erst zehn Einheiten, weitere auf Wunsch |
| **Bestwerte** | je Sportart (ab 2 Einheiten) die längste, weiteste und schnellste Einheit (ab 1 km) |
| **Aus anderen Apps** | Apple Health verbinden oder abgleichen; ein Dateiknopf für alles andere |

**Dateien aus jeder Sport-App** (`importDateien` in `js/ui/state.js`): FIT (Garmin, Coros, Wahoo, Suunto, Zwift), GPX und TCX (Strava, Komoot, Polar Flow, Runtastic, Nike, Garmin Connect; `js/import/track.js`), die `activities.csv` von Strava, ZIPs davon – auch der ganze Strava-Export mit `.gz`-Dateien – und der Apple-Health-Export (`export.zip`, geht an seinen eigenen Leser). Im Strava-Export kommen die Trainings aus der CSV, aus den Einzeldateien nur der Puls, damit nichts doppelt ist.

**Doppelte Einheiten:** Überschneiden sich zwei gemessene Einheiten aus verschiedenen Quellen zu mindestens 80 % der kürzeren, bleibt die mit mehr Angaben (Strecke, Puls, kcal, Sportart); eine bearbeitete gewinnt immer (`ohneDoppelte` in `js/journal/sessions.js`).

**Sportart wählen:** Überall stehen oben die zuletzt genutzten Sportarten als Knöpfe (bei der Erkennung zuerst ihre zwei Vermutungen).

**Uhrzeiten in 5-Minuten-Schritten:** Jedes Zeitfeld öffnet ein Blatt mit zwei Rädern wie in der Uhr-App des iPhones (Stunde, Minute in 5er-Schritten; `ZeitFeld` in `js/ui/components.js`, mit Scroll-Einrasten und Pfeiltasten) – Safari auf dem iPhone ignoriert `step` am normalen Zeitfeld. Dauern gehen in 5-Minuten-Schritten; gemessene Werte bleiben, wie sie sind.

## Trainings

Die Karte **Letzte Trainings** auf „Heute“ zeigt die letzten zwölf Einheiten – gemessene und selbst eingetragene zusammen, damit ein bestätigter Sport nicht aus dem Blick gerät. Je Zeile Art, Tag, Uhrzeit, Dauer und, wo vorhanden, **Strecke und Tempo** (min/km, beim Radfahren km/h), Ø-Puls und Energie. Oben rechts die Summe der letzten sieben Tage. Ein Tipp öffnet die Zusammenfassung mit Pulszonen; dort steht zu jeder Zone 1–5, was sie ist, wie sie sich anfühlt und in welchem Pulsbereich sie bei dir liegt (Karvonen, aus Ruhepuls und Maximalpuls).

### Bearbeiten, löschen, zusammenlegen

Die ganze Ansicht der Karte – über den Knopf in der Ecke oder unten im Reiter **Verlauf** – zeigt die Einheiten als **Feed**: Art, Zeit, Zahlen, dazu Ort, Notiz und Bilder.

| Was | Wie |
| --- | --- |
| **Bearbeiten** | „Bearbeiten“ an der Einheit: Sportart, Beginn, Dauer, Strecke, Ort, Notiz, bis zu vier Bilder. |
| **Löschen** | Im Bearbeiten-Blatt. Gemessene Einheiten werden nur **ausgeblendet** – die Messung bleibt, „Auf Messung zurücksetzen“ holt sie zurück. |
| **Als Stress markieren** | Schalter im Blatt oder „Auswählen → Als Stress“. Die Einheit bleibt mit Puls und Dauer sichtbar, ihr Anteil wird aber aus Last und Strain **herausgerechnet** (`d.stressTrimp` hält fest, wie viel). |
| **Zusammenlegen** | „Auswählen“, zwei oder mehr Einheiten **eines Tages** ankreuzen, „Zusammenlegen“. Die Dauer reicht vom frühesten Beginn bis zum spätesten Ende, Strecken werden addiert. |
| **Neu eintragen** | „Eintragen“ über dem Feed öffnet dasselbe Blatt leer. Es hat ein **Tagesfeld**: eine vergessene Einheit trägt man damit für jeden vergangenen Tag nach. Auch bei eigenen Einträgen lässt sich der Tag nachträglich ändern – die Einheit wandert dann mit allen Angaben und Bildern mit. |
| **Eigene Einheit gewinnt** | Überschneidet sich ein eigener Eintrag mit einer automatisch erkannten Einheit (mindestens 10 Minuten oder die halbe gemessene Dauer), wird die gemessene ausgeblendet – auch in Last, Stress und Tagesverlauf. Teilstücke der Erkennung fallen so mit weg. Wird der eigene Eintrag gelöscht, erscheint die Messung wieder. |

### Nach Sportart filtern

Über dem Feed steht je Sportart ein Knopf mit der Anzahl. Ein Tipp zeigt nur diese Einheiten – und zwar **über die gesamte Zeit**, nicht nur die letzten Monate – mit einem Kasten darüber:

| Wert | Wie er gerechnet wird |
| --- | --- |
| Ø Dauer, Ø Strecke, Ø Energie | Summe durch Anzahl der Einheiten |
| Ø Tempo | aus **Gesamtstrecke und Gesamtzeit**, nicht als Mittel der Einzeltempos – sonst zählt eine 2-km-Runde so viel wie ein Halbmarathon |
| Ø Puls | nach Dauer gewichtet, damit eine kurze harte Einheit den Schnitt nicht verzerrt |

„Verlauf über die Monate“ zeigt darunter Dauer, Strecke, Puls und Monatsminuten als Balken je Monat. Die Achse beginnt nicht bei null, wenn alle Werte dicht beieinanderliegen – sonst wäre zwischen 57 und 60 Minuten nichts zu sehen –, und ihre Spanne steht unter den Balken. Als Stress markierte Einheiten bleiben in der ganzen Statistik außen vor.

Änderungen fassen die Messdaten nie an. Sie liegen als kleines Feld im Logbuch-Tag (`wk:<Quelle>|<Startzeit>`, siehe `js/journal/sessions.js`) und gleichen sich darum wie jedes andere Logbuch-Feld zwischen Geräten ab – zuletzt gespeichert gewinnt. **Bilder bleiben auf dem Gerät**: sie liegen im Bereich `media` der lokalen Datenbank, werden beim Hinzufügen auf 1280 px verkleinert und nicht synchronisiert und nicht gesichert.

**Kilometer** liest die App aus dem Apple-Health-Export (`totalDistance` und die Statistiken je Einheit) und aus Strava. Der Helio Strap selbst liefert über Zepp keine Strecke – dort bleibt die Angabe leer.

### Strava

Eine direkte Verbindung zu Strava ist für diese App nicht möglich: Strava verlangt dafür einen Server mit geheimem Schlüssel, und Formkurve ist eine reine Seite auf GitHub Pages. Zwei Wege gibt es trotzdem:

| Weg | So geht es |
| --- | --- |
| **Über Apple Health** (einfacher) | In der Strava-App „Gesundheit“ einschalten. Strava schreibt die Trainings dann nach Health, und sie kommen mit dem normalen Export oder Kurzbefehl mit. |
| **Export-Datei** | Strava → Einstellungen → Mein Konto → „Eine Kopie deiner Daten herunterladen“. Im ZIP liegt `activities.csv`; entpacken und unter **Daten importieren → Datei wählen** auswählen. Daraus werden Trainings mit Art, Dauer, Strecke, Puls und Energie – auch rückwirkend über Jahre. |

Die Art wird übersetzt (Run → Laufen, Ride → Radfahren, WeightTraining → Kraft und so weiter), Unbekanntes landet bei „Anderes“.

## Geräte direkt über Bluetooth

**Profil → Geräte** verbindet einen Pulssensor unmittelbar, ohne Umweg über Apple Health. Gelesen werden ausschließlich die **Standardprofile der Bluetooth SIG**:

| Profil | UUID | Was kommt an |
| --- | --- | --- |
| Heart Rate | 0x180D / 0x2A37 | Puls, Sensorkontakt, Energie, **RR-Intervalle** |
| Battery | 0x180F / 0x2A19 | Ladestand |
| Pulse Oximeter | 0x1822 / 0x2A5F, 0x2A5E | Sauerstoffsättigung, Puls |
| Health Thermometer | 0x1809 / 0x2A1C | Temperatur (°C und °F) |
| Weight Scale | 0x181D / 0x2A9D | Gewicht (kg und lb) |
| Running Speed and Cadence | 0x1814 / 0x2A53 | Tempo, Schrittfrequenz |

Aus den RR-Intervallen rechnet die App **SDNN und RMSSD** – dieselbe HRV-Größe, die das Band nachts meldet (LOINC 80404-7). Unplausible Intervalle (unter 300 ms, über 2000 ms, Sprünge über 25 %) fliegen vorher heraus. Eine Aufnahme wird als Pulsreihe, HRV-Wert und auf Wunsch als Training gespeichert – also als dieselben Messwerte, die auch ein Import liefert. Zahlen nach IEEE 11073-20601 (SFLOAT, FLOAT) werden korrekt dekodiert.

**Was damit geht und was nicht:**

- **Pulsgurte und Sportgeräte** (Polar, Garmin, Wahoo, Coospo …) – vollständig.
- **Amazfit Helio Strap**: ohne Schlüssel nur als Pulssensor (in Zepp die **Pulsübertragung** einschalten). Mit Schlüssel kommt alles direkt, siehe nächster Abschnitt.
- **iPhone**: Safari hat kein Web Bluetooth. Dort braucht es die native App – ihr Gerüst liegt in [`native/`](native/README.md).
- Gescannt wird nie im Hintergrund: der Browser zeigt seinen eigenen Auswahldialog, ohne Klick verbindet sich nichts.

## Apple Health direkt (in der App)

In der App fürs iPhone liest Formkurve Health selbst – ohne Export und ohne Kurzbefehl. Das ist der Weg für alle Geräte ohne offene Bluetooth-Schnittstelle: Sie schreiben nach Health (Apple Watch, Garmin Connect, Zepp, Oura, Withings, Polar Flow, Whoop …), Formkurve liest dort. Auf Android geht dasselbe über Health Connect.

- **Verbinden:** auf „Heute“ (einmalige Frage) oder unter **Profil → Daten importieren → Apple Health direkt**. iOS fragt einmal nach den Leserechten; geschrieben wird nichts.
- **Was gelesen wird:** Puls, Ruhepuls, HRV (SDNN), Atemfrequenz, Sauerstoff, Schritte, aktive Energie, Gewicht, Körpertemperatur, Schlaf mit Phasen und Trainings – jeweils mit der Quelle, die das Gerät eingetragen hat. Messen zwei Quellen dasselbe, entscheidet die Reihenfolge unter **Quellen**.
- **Wann:** beim ersten Mal 120 Tage zurück; danach bei jedem Öffnen und jedem Zurückkehren in die App, höchstens alle 15 Minuten, ab dem letzten Stand mit 36 Stunden Überlappung (Geräte liefern oft verspätet nach). Abschaltbar.
- **Technik:** Plugin [`@capgo/capacitor-health`](https://capgo.app/docs/plugins/health/) (MPL-2.0, Name `Health`), Adapter in `js/platform/native-health.js`, Abgleich in `js/data/healthSync.js`. Gelesen wird in Wochenstücken ohne Mengengrenze; ein abgelehnter Typ liefert einfach nichts.

## Reise und Jetlag

Bei jedem Öffnen vergleicht die App die Zeitzone des Geräts mit dem letzten Stand (`js/context/travel.js`). Wechselt die Zone **und** die Uhrzeit um mindestens eine Stunde, kommt auf „Heute“ die Frage „Bist du gereist?“ – eine Sommerzeitumstellung oder Berlin → Paris löst nichts aus. Mit Standort-Erlaubnis zählt auch ein Ortssprung über 300 km.

- **Ja, Reise:** Der Tag steht als Reisetag im Abendcheck (`A12 = reise`) und zählt nicht zur Baseline; die Zeitverschiebung landet als `S11` (1–3 h oder mehr als 3 h). Der Abendcheck selbst bleibt offen.
- **Jetlag:** ab 2 h Verschiebung fragt die App nach dem Gefühl (kaum, etwas, stark → `JL` 0–2) und nennt die Faustregel: etwa einen Tag je Stunde, nach Osten länger.

## Standort und Wetter

Ist der Standort noch nicht freigegeben, fragt „Heute“ einmal danach. Mit Erlaubnis holt Formkurve Temperatur, Luftfeuchte, Feinstaub und Pollen (Open-Meteo) und erkennt Reisen; die Koordinate wird auf etwa 1 km gerundet und nur so verschickt. In der App braucht es dafür `NSLocationWhenInUseUsageDescription` (siehe `native/README.md`).

## Mehrere Geräte: Garmin, Apple Watch, Helio und Pulsgurte

**Profil → Geräte** hält eine Liste gekoppelter Geräte, und jedes hat seine eigene Verbindung. Band, Uhr und Pulsgurt können **gleichzeitig** verbunden sein, jedes mit eigener Live-Anzeige und eigener Aufnahme. Die Verbindungen bleiben bestehen, wenn man die Seite verlässt. Jedes Gerät schreibt unter seinem eigenen Namen als Quelle; messen zwei dasselbe, entscheidet die Reihenfolge der Quellen unter **Daten importieren**.

| Gerät | Live | Verlauf | Weg |
| --- | --- | --- | --- |
| Amazfit Helio Strap / Ring | Puls | Schlafphasen, HRV, Puls und Schritte je Minute, Ruhepuls, Atmung, SpO₂, Hauttemperatur | eigenes Zepp-OS-Protokoll mit Schlüssel (unten) |
| Garmin | Puls (Uhr: „Herzfrequenz übertragen“) | Puls, Schritte, Schlafphasen, HRV, Atmung, SpO₂, Ruhepuls, Trainings | Standard-Pulsdienst; Verlauf als **FIT-Dateien** oder über Apple Health |
| Apple Watch | Puls nur über eine Übertragungs-App auf der Uhr | alles, was die Uhr nach Health schreibt | Apple Health (in der App direkt, im Browser per Export) |
| Polar, Wahoo, Coros, Whoop, Pulsgurte | Puls mit RR-Abständen → HRV | Coros, Wahoo, Suunto: FIT-Dateien | Standard-Pulsdienst |
| Oura, Fitbit, Samsung | – | über Apple Health | kein offenes Bluetooth |

**Gerätearten** (`js/devices/manager.js`): `helio`, `puls` (Standard-Pulsdienst), `health` (Apple Health, nach Quellname gefiltert, nur nativ) und FIT-Dateien. Die Liste liegt im Gerätespeicher (`kv`, `geraete`), ohne Abgleich; ein Helio-Eintrag aus 0.26 wird beim ersten Öffnen übernommen. Bekannte Geräte verbinden sich in der App über ihre Geräte-ID ohne Auswahl, in Chrome über `navigator.bluetooth.getDevices()`, wo es das gibt.

**Warum Garmin nicht direkt per Bluetooth:** Garmins eigenes Protokoll (GFDI über „Multi-Link“) ist nur teilweise öffentlich beschrieben ([Gadgetbridge](https://gadgetbridge.org/internals/specifics/garmin-protocol/)); der Abruf der Tagesdateien steht dort nicht, und die einzige Umsetzung ist AGPL-lizenziert und an Garmins Kopplung gebunden. FIT-Dateien sind dagegen offen spezifiziert und liefern dieselben Daten.

### FIT-Dateien (Garmin, Coros, Wahoo, Suunto)

`js/import/fit.js` ist ein eigener kleiner Leser nach der offenen FIT-Protokollbeschreibung: Kopf, Definitions- und Datennachrichten, kompakte Zeitstempel, `timestamp_16`, Entwicklerfelder (übersprungen), aneinandergehängte Dateien und ZIPs. Nachrichten- und Feldnummern sind mit Garmins FIT-SDK-Profil abgeglichen; an dessen Beispieldateien liefert er dieselben Puls- und Zeitwerte wie das SDK.

| FIT-Nachricht | Feld | wird zu |
| --- | --- | --- |
| `record` (20) | `heart_rate` | `hr` |
| `session` (18) | Start, Dauer, Strecke, kcal, Ø/Max-Puls, Sportart | Training |
| `monitoring` (55) | `heart_rate`, Schrittzähler (Zuwachs je Eintrag) | `hr`, `steps` |
| `monitoring_hr_data` (211) | Ruhepuls | `rhr` |
| `spo2_data` (269) | SpO₂ | `spo2` |
| `sleep_level` (275) | wach, leicht, tief, REM | `sleep` mit Phasen |
| `respiration_rate` (297) | Atemzüge/min (÷100) | `resp` |
| `hrv_value` (371) | 5-Minuten-HRV (÷128 ms) | `hrv` |
| `hrv_status_summary` (370) | Nachtmittel, nur ohne Einzelwerte | `hrv` |

Garmin per Kabel: `GARMIN/Activity`, `GARMIN/Monitor`, `GARMIN/Sleep`; oder in Garmin Connect „Original exportieren“. Einzulesen unter **Profil → Geräte → FIT-Dateien**.

## Amazfit Helio Strap direkt (Zepp-OS-Protokoll)

**Profil → Geräte → Gerät hinzufügen → Amazfit Helio** spricht das eigene Protokoll des Bandes – nicht nur den Standard-Pulsdienst. Damit kommt alles, was sonst nur über Zepp und Apple Health ankommt, direkt in die App:

| Was | Typ im Band | landet als |
| --- | --- | --- |
| Schlafphasen (leicht, tief, REM, wach) | `0x48`, eine Nacht je 594 Byte | `sleep` mit Phasen und „im Bett“ |
| HRV | `0x49` | `hrv` (ms; laut Amazfit RMSSD) |
| Puls und Schritte je Minute | `0x01`, 8 Byte je Minute | `hr`, `steps` |
| Ruhepuls | `0x3a` | `rhr` |
| Atemfrequenz im Schlaf | `0x38` | `resp` |
| Blutsauerstoff | `0x25` | `spo2` |
| Hauttemperatur je Minute | `0x2e` | `wtemp` |

Quelle der Werte ist „Helio Strap“, getrennt von „Zepp“ aus Apple Health.

**Wo es geht:** in der nativen App (iPhone und Android, Capacitor-Plugin `@capacitor-community/bluetooth-le`, siehe `native/`) und in Chrome am Rechner. Safari auf dem iPhone hat kein Web Bluetooth.

**Der Schlüssel.** Das Band nimmt nur Verbindungen an, die seinen 16-Byte-Schlüssel kennen. Zepp erzeugt ihn beim Koppeln auf seinen Servern; auslesen lässt er sich mit dem eigenen Zepp-Konto ([Anleitung bei Gadgetbridge](https://gadgetbridge.org/basics/pairing/huami-xiaomi-server/)). Er wird als 32 Hex-Zeichen eingetragen und bleibt im verschlüsselten Gerätespeicher (`kv`, Geräteliste `geraete`), ohne Abgleich und ohne Sicherung. Entkoppeln in Zepp oder Zurücksetzen des Bandes macht ihn ungültig.

**Ablauf einer Verbindung:**

1. Benachrichtigungen auf `…0017` einschalten, Anmeldung über Endpunkt `0x0082`: Schlüsseltausch auf der Kurve **NIST B-163** (sect163r2), daraus Sitzungsschlüssel und Folgenummer; Bestätigung mit AES-128.
2. Dienstliste (`0x0000`): welche Endpunkte es gibt und welche verschlüsselt sind.
3. Uhr stellen (`0x0047`) – ohne Zepp tut das sonst niemand, und alle Zeitstempel im Verlauf hängen daran.
4. Akku (`0x0029`).
5. Verlauf je Typ über `…0004`/`…0005`: Start ab dem letzten Stand, Daten in nummerierten Paketen, Abschluss mit CRC-32. Gespeichert wird erst nach Prüfung von Länge, Paketfolge und Prüfsumme; danach geht es ab dem letzten Datensatz + 1 Minute weiter (höchstens 12 Runden je Typ). Der Stand je Typ wird gemerkt; der erste Abruf reicht 30 Tage zurück.

**Behalten oder löschen.** Standard ist die Quittung „behalten“ (`03 09`): das Band bietet die Daten weiter an, Zepp bekommt sie also auch noch. Wer „vom Band löschen“ einschaltet, quittiert mit `03 01` – aber nur für Runden mit stimmender Prüfsumme und erst, nachdem Formkurve gespeichert hat.

**Puls live** über den Standarddienst `0x2A37`, gestartet über Endpunkt `0x001D` und jede Sekunde wach gehalten.

**Code:** `js/devices/zepp/` – `b163.js` (Kurve, BigInt), `aes.js` (AES-128-ECB nach FIPS-197), `crc32.js`, `protocol.js` (Rahmen, Verschlüsselung, Zeitstempel, Datensätze), `session.js` (Ablauf über einen beliebigen Transport, dazu Web Bluetooth), `sync.js` (Typen, Stand, Speichern). Der native Transport steht in `js/platform/native-ble.js`. `test/zepp.test.mjs` prüft gegen die Testvektoren der Protokollbeschreibung und mit einem simulierten Band den ganzen Ablauf bis zum Speichern, auch den falschen Schlüssel.

**Herkunft und Rechte.** Das Protokoll ist nicht offiziell dokumentiert. Grundlage sind die Fakten aus der offenen Beschreibung von [OpenCircuit](https://github.com/perezjuanj/OpenCircuit) (`docs/ZEPP_PROTOCOL.md`, am Helio Strap geprüft; Lizenz PolyForm Noncommercial) und die Vorarbeit von [Gadgetbridge](https://codeberg.org/Freeyourgadget/Gadgetbridge) (AGPL-3.0). Übernommen sind nur Protokollfakten – UUIDs, Endpunkte, Byte-Layouts – und die dort selbst konstruierten Testvektoren in den Tests; der Code ist eigenständig geschrieben, aus keinem der beiden Projekte kopiert. Mit einer neuen Firmware kann sich das Protokoll ändern.

## Export in HL7 FHIR R4

**Profil → Backup → Export für Arzt oder Forschung** schreibt die Werte in HL7 FHIR R4 – das Format, in dem Praxen, Kliniken und Forschungsdatenbanken Messwerte austauschen. Einheiten nach **UCUM**, Codes nach **LOINC**, wo es einen passenden gibt; Wahl zwischen Bundle (eine JSON-Datei) und NDJSON (FHIR Bulk Data).

Benutzt werden geprüfte LOINC-Codes: 8867-4 Puls, 8873-2 Maximalpuls, 40443-4 Ruhepuls, 80404-7 HRV (SDNN), 9279-1 Atemfrequenz, 59408-5 Sauerstoffsättigung, 8310-5 Temperatur, 29463-7 Gewicht, 8302-2 Größe, 39156-5 BMI, 41950-7 Schritte, 41979-6 aktive Energie, 93832-4 Schlafdauer, 93831-6 Tiefschlaf, 93830-8 Leichtschlaf, 93829-0 REM.

Was keinen LOINC-Code hat – Tagesform, Erholung, Schlafscore, Last, Strain, Fitness, Wachzeit, Schlafeffizienz, Trainingseinheit, Strecke –, bekommt einen **eigenen Code** im CodeSystem `https://formkurve.app/fhir/CodeSystem/formkurve` und den Vermerk „von Formkurve berechnet“. Ein eigener Code ist ehrlicher als ein fremder, der fast passt.

**Nicht im Export**: Tagebuch, Notizen, Orte, Bilder, Check-in-Antworten. Der Patient-Eintrag trägt keinen Namen, aber den Hinweis, dass die Daten aus einem Consumer-Wearable kommen und kein Medizinprodukt sind. Vor dem Schreiben prüft die App jedes Bundle selbst (Code mit System, Wert mit UCUM-Einheit, Zeitangabe, Subjekt) und bricht ab, statt etwas Kaputtes abzugeben.

Alles zu Standards, Recht und Grenzen steht in [`docs/standards.md`](docs/standards.md).

## Labor: alles am PC, mit eigenem Backend

Im Ordner [`labor/`](labor/README.md) liegt ein kleiner Server, der die Daten annimmt und in FHIR R4 wieder herausgibt – für den eigenen Rechner, nicht für die Cloud. Die App läuft weiter ohne ihn.

```bash
cd labor
ADMIN_TOKEN=$(openssl rand -base64 32) DB=labor.sqlite node src/server.mjs
```

Keine Fremdpakete: `node:http`, `node:sqlite`, `node:crypto`. Unter `http://localhost:8787` liegt die **Labor-Oberfläche** – eine Datei, ohne Build: Kacheln für den letzten Tag, eine Kurve je Größe, die Tagestabelle über alle Codes, ein Feld für freie FHIR-Abfragen und das eigene Zugriffsprotokoll.

Die App schickt dieselben Daten direkt dorthin: **Profil → Backup → Export für Arzt oder Forschung → An das eigene Labor-Backend schicken** (Adresse und Token einmal eintragen).

| Endpunkt | Was |
| --- | --- |
| `POST /fhir` | Bundle übernehmen; dasselbe Bundle zweimal ändert nichts |
| `GET /fhir/Observation` | Suche nach `code`, `date` (`ge`/`le`/`gt`/`lt`), `_since`, `_count` |
| `GET /fhir/metadata` | CapabilityStatement |
| `GET /api/v1/tage` | Tageswerte verdichtet, für Tabellen und Kurven |
| `POST/GET /api/v1/sicherung` | die ZIP-Sicherung ablegen und holen |
| `GET /api/v1/zugriffe` | das eigene Zugriffsprotokoll |

Was von Anfang an gilt: Mandantentrennung (jede Abfrage filtert auf die Person des Tokens), Token nur als Hash gespeichert, jeder Zugriff protokolliert – auch jeder abgewiesene –, kaputte Beobachtungen abgelehnt statt verschluckt, `cache-control: no-store` auf allen Antworten. Was fehlt, bevor das irgendwo offen steht (TLS, PostgreSQL, Rollen, Serversicherung), steht ebenfalls in `docs/standards.md`.

## Als iPhone-App

Das Gerüst liegt in [`native/`](native/README.md): Capacitor-Konfiguration, die Plugin-Liste, die nötigen `Info.plist`-Schlüssel und der Weg über Xcode. Im Code vorbereitet ist die Plattformschicht:

| Datei | Rolle |
| --- | --- |
| `js/platform/index.js` | `capabilities()` sagt, was hier geht und warum nicht; `platform()` gibt die passenden Adapter |
| `js/platform/native-ble.js` | Bluetooth über CoreBluetooth, dieselben GATT-UUIDs und Parser wie im Browser |
| `js/platform/native-health.js` | HealthKit direkt lesen, Ergebnis im Format des Imports |

Die Oberfläche fragt nie den Browser ab, sondern `capabilities()`. Darum ändert sich an ihr nichts, wenn die native Hülle dazukommt. Was die App dort gewinnt: Bluetooth auf dem iPhone, HealthKit ohne Exportdatei, Werte holen im Hintergrund.

## Prüfung an echten Daten

Im Ordner `test/fixtures/echte-naechte.json` liegen zehn echte Nächte mit dem Helio Strap, anonymisiert: Datum um 364 Tage zurückgeschoben (Wochentage bleiben gleich), kein Tagebuchtext, Puls der neun älteren Tage auf ein 10-Minuten-Raster ausgedünnt. `test/echtedaten.test.mjs` hält damit fest, was an diesen Tagen herauskommen muss — unter anderem, dass die Nacht nach sieben Getränken eine Tagesform unter 25 ergibt und nicht wie früher um die 40.

Diese Testdaten haben zwei Fehler aufgedeckt, die mit erfundenen Daten unsichtbar blieben:

- **Alkohol auf der falschen Nacht.** Der Abendcheck wird am Abend ausgefüllt, also nach der Nacht, die der Tag misst. Die Tagesform zog den Alkohol deshalb vom falschen Tag ab — und ein „nein“ am Folgetag verdeckte das „ja“ vom Vortag ganz. Jetzt gilt für die Nacht von Tag d der Abendcheck von d−1.
- **Eine Einheit als zwei gezählt.** Eine Trainingspause von zehn Minuten teilte den Abschnitt in zwei Nachfragen.

## Was wo im Code steht

| Datei | Inhalt |
| --- | --- |
| `js/version.js` | Versionsnummer (muss zu `sw.js` passen; ein Test prüft das) |
| `js/journal/journal.js` | Logbuch: Einträge, Tageswerte, Zusammenführen zweier Geräte, Antworten für Abendcheck und Einsichten |
| `js/analysis/illness.js` | Krankheitsepisoden, Fall-Kontroll-Vergleich, persönliche Gefahrenzahl und Meldung |
| `js/model/load.js` | Tageslast aus dem Pulsverlauf (Banister), Schätzung aus Schritten, Verlauf je Fenster |
| `js/model/stress.js` | Stresslevel: Tagesruhe, Bewegungsabzug, HRV-Anteil, Stufen, Tageszusammenfassung |
| `js/ui/dayView.js` | Tagesverlauf: Kurven, Stressband, Blatt mit Tages- und Wochennavigation |
| `js/ui/tiles.js` | Kacheln: ein Wert je Karte, Knopf zur vollen Ansicht |
| `js/model/caffeine.js` | Koffein über den Tag: Restkoffein zum Einschlafen, Abstände, Erklärtext |
| `js/survey/timing.js` | Ausfüllzeit der Checks: Gewicht des Gefühls, Hinweise zur Abendlücke |
| `js/model/pool.js` | Gemeinsames Lernen: anonymen Beitrag bauen, Beiträge zum Durchschnittsmodell verrechnen |
| `js/sync/poolsync.js` | Beitrag abgeben und Modell holen (eigene Sammlung, ohne Personenbezug) |
| `js/standards/fhir.js` | Export in HL7 FHIR R4: LOINC-Codes, UCUM-Einheiten, Prüfung |
| `js/devices/ble.js` | Bluetooth: GATT-Profile, IEEE-11073-Zahlen, HRV aus RR-Intervallen, Aufnahme |
| `js/devices/zepp/` | Helio Strap direkt: Zepp-OS-Protokoll (Anmeldung, Verschlüsselung, Verlauf, Puls live) |
| `js/devices/manager.js` | Geräteliste und mehrere gleichzeitige Verbindungen, Aufnahmen, Verlauf holen |
| `js/import/fit.js` | FIT-Dateien (Garmin, Coros, Wahoo, Suunto) lesen |
| `js/data/healthSync.js` | Abgleich mit Apple Health / Health Connect: Zeitraum, Überlappung, Automatik |
| `js/context/travel.js` | Zeitzonen- und Ortswechsel erkennen, Jetlag-Faustregel |
| `js/ui/prompts.js` | Fragen auf „Heute“: Reise, Apple Health, Standort |
| `js/ui/trainingView.js` | Reiter „Training“ |
| `js/model/trainingWeek.js` | Wochenbilanz, Belastungshinweis, Bestwerte |
| `js/import/track.js` | GPX- und TCX-Dateien lesen |
| `js/platform/*` | Plattformschicht für die native App (Bluetooth, HealthKit) |
| `js/ui/devicesView.js` | Profil → Geräte: verbinden, live sehen, aufnehmen |
| `labor/` | Backend und Oberfläche für den PC (eigener Ordner, eigene Tests) |
| `js/data/backup.js` | Sicherung als ZIP: packen, lesen, Zusammenfassung für die Rückfrage |
| `js/data/photoitem.js` | Bilder: Form im Speicher und für den Abgleich |
| `js/ui/tour.js` | Rundgang: Schritte, Markierung des Ziels, Start beim ersten Öffnen |
| `js/journal/sessions.js` | Trainings bearbeiten: Änderungen als Logbuch-Feld, eigene und gemessene Einheiten eines Tages, Zusammenlegen |
| `js/ui/journalView.js` | Logbuch-Ansicht, Rückblick und Karte auf „Heute“ |
| `js/ui/app.js`, `js/ui/state.js` | Reiter, Adressen wie `#profil/konto`, Weiterleitung alter Adressen |
| `js/ui/profileView.js`, `js/ui/dataView.js` | Reiter „Profil“: Übersicht und Unterseiten (Konto, Import, Körperdaten, Umwelt, Einstellungen, Backup) |
| `js/ui/checkin.js` | Check-in als Blatt, der schwebende Knopf und die Zählung offener Checks |
| `js/model/calendar.js`, `js/ui/calendarView.js` | Monatsraster, Farbstufen und der Kalender auf „Heute“ |
| `js/sync/` | Online-Konten: Firebase über REST, Verschlüsselung der Einträge, Abgleich und Zusammenführen |
| `js/model/periods.js` | Tagesform je Woche und Monat |
| `js/data/db.js`, `js/data/repo.js` | Datenbank mit ihren Bereichen, Formatnummer und Umwandlungen bei Updates |
| `js/auth/` | Konten, PIN, Wiederherstellung, Verschlüsselung |
| `js/survey/catalog.js` | Fragenkatalog mit Kern- und optionalen Fragen, Rangfolge, Folgefragen |
| `js/survey/supplements.js` | Supplement-Katalog, eigene Mittel, Zuordnung alter Antworten |
| `js/survey/engine.js` | welche Fragen wann erscheinen, Vorbelegung |
| `js/analysis/insights.js` | Einflussfaktoren (auch je Supplement), Permutationstest, Benjamini-Hochberg, Ridge |
| `js/model/hints.js` | Hinweise des Tages und die Begründung, wenn die Tagesform fehlt |
| `js/model/earlywarning.js` | Frühwarnungen: Auslöser, Störfaktoren, Pausen |
| `js/model/sports.js` | Katalog der Sportarten mit Startwerten für die Erkennung |
| `js/model/detect.js` | Abschnitte mit erhöhtem Puls finden, Art schätzen, aus Einträgen lernen |
| `js/ui/nightView.js` | Nacht im Detail: Schlafphasen, Verlauf je Messwert, Woche bis 6 Monate |
| `js/import/strava.js` | activities.csv aus dem Strava-Export lesen |
| `js/ui/workouts.js` | Karte „War das Sport?“, Sportauswahl, Trainings-Feed und die Zusammenfassung einer Einheit mit Pulszonen |
| `js/ui/sessionEdit.js` | Blatt zum Bearbeiten: Sportart, Zeit, Dauer, Strecke, Ort, Notiz, Bilder, Stress-Schalter |
| `js/model/lifestyle.js` | Logbuch-Zuschlag auf die Tagesform und die Erklärungen für auffällige Nachtwerte |
| `js/ui/cards.js` | Karten auf „Heute“: Katalog, Sichtbarkeit, Vorschlag zum Ausblenden |
| `js/model/coverage.js` | Datenprüfung: Zustand je Messwert, welche Berechnung woran hängt, Text der Meldung |
| `js/data/normalize.js` | Typnamen, Einheiten, Messbereiche; sagt auch, warum ein Wert verworfen wurde |
| `js/norms/references.js` | Normal- und Richtwerte mit Quellen für alle Infopunkte |
| `js/context/` | Standort, Wetter, Feinstaub und Pollen von Open-Meteo |
| `js/model/` | Formeln für Baseline, Recovery, Schlaf, Strain, Balance, Fitness, Tagesform |
| `css/app.css` | Farbtoken je Variante (`[data-palette="rot"]`), Hell und Dunkel |
| `design/` | zweite Design-Variante im Stil von Apple Health, eigene Zählung in `design/version.js` |
| `js/ui/` | Oberfläche (Preact mit htm, ohne Build-Schritt) |
| `sw.js` | Offline-Zwischenspeicher je Version |

## Entwickeln

```sh
npm install        # nur für Tests und Build-Werkzeuge
npm test           # Tests für Formeln, Importe, Einflussanalyse, Konten, Check-in, Logbuch, Updates und Abgleich
npm run serve      # lokaler Server auf http://localhost:8080
npm run build      # Vorschau-HTML, formkurve-<version>.zip (Quelltext) und formkurve-pages-<version>.zip (11 Dateien)
```

Für eine neue Version die Nummer in `js/version.js` und `sw.js` erhöhen. Neue Fragen bekommen eine neue Kennung; bestehende Kennungen und Antwortwerte nie umbenennen. Ändert sich das Datenformat, `DATA_FORMAT` in `js/data/repo.js` erhöhen und eine Umwandlung in `MIGRATIONS` ergänzen. Ein neuer Speicherbereich kommt in `STORES` in `js/data/db.js`, dazu `DB_VERSION` erhöhen; Bereiche werden nur ergänzt, nie gelöscht.

## Grenzen

- Die Scores sind eine eigene Heuristik, keine medizinische Bewertung. Bei Beschwerden zählt ärztlicher Rat.
- Welche Werte Zepp an Apple Health liefert, hängt von der Zepp-Version ab.
- Ohne Online-Konto gilt ein Konto nur auf dem Gerät, auf dem es angelegt wurde. Ohne PIN und ohne Wiederherstellungscode sind die Daten verloren; beim Online-Konto ist der Code zusätzlich der Schlüssel für jedes neue Gerät.
- Ein Konto, das schon auf einem Gerät liegt, lässt sich nicht nachträglich mit einem bestehenden Online-Konto zusammenlegen. Für das zweite Gerät deshalb immer „Mit Online-Konto anmelden“ wählen.
- Die verschlüsselten Daten liegen bei Google (Firebase); E-Mail-Adresse und Zeitpunkte des Abgleichs sind dort lesbar, der Inhalt nicht.
- Open-Meteo liefert Wetter nur 92 Tage rückwirkend.
- Schreibst du auf zwei Geräten gleichzeitig am Tagebuch desselben Tages, gilt der zuletzt gespeicherte Text.

Lizenzen: Preact und htm (MIT), fflate (MIT). Wetter: Open-Meteo.com (CC BY 4.0); Luftqualität und Pollen: Copernicus Atmosphere Monitoring Service über Open-Meteo.
