// Baut drei Dinge (die App selbst braucht keinen Build-Schritt):
// 1) dist/formkurve-vorschau.html: eine einzelne Datei mit Beispieldaten (z. B. als Vorschau-Seite)
// 2) dist/formkurve-<version>.zip: alle Dateien mit Quelltext (Sicherung, Weiterarbeiten)
// 3) dist/formkurve-pages-<version>.zip: dieselbe App gebündelt in elf Dateien zum Hochladen
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, rmSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { zipSync } from 'fflate';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
mkdirSync(dist, { recursive: true });

const result = await build({
  entryPoints: [join(root, 'js/main.js')],
  bundle: true,
  format: 'esm',
  minify: true,
  write: false,
  target: ['safari15', 'chrome100'],
  legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(join(root, 'css/app.css'), 'utf8');

const preview = `<title>Formkurve</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="description" content="Persönliche Tagesform, Recovery und Einflussanalyse aus Apple-Health-Daten. Vorschau mit Beispieldaten.">
<style>
${css}
</style>
<div id="app"><div class="loading">Formkurve lädt …</div></div>
<script>window.FORMKURVE_PREVIEW = true;</script>
<script type="module">
${js}
</script>
`;
writeFileSync(join(dist, 'formkurve-vorschau.html'), preview);

// Die Dateien liegen direkt in der obersten Ebene des ZIP, ohne zusätzlichen Ordner.
// GitHub Pages braucht index.html ganz oben im Repository, sonst kommt „404 File not found“.
const { APP_VERSION } = await import(new URL('../js/version.js', import.meta.url));
const include = ['index.html', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'README.md', 'KURZBEFEHL.md', 'package.json', 'css', 'js', 'icons', 'karte', 'test', 'tools', 'design', 'labor', 'native', 'docs'];
const files = {};
function add(p) {
  const abs = join(root, p);
  let st;
  try {
    st = statSync(abs);
  } catch {
    return;
  }
  if (st.isDirectory()) {
    for (const f of readdirSync(abs)) add(join(p, f));
  } else {
    files[relative(root, abs)] = [readFileSync(abs), { level: 9 }];
  }
}
for (const p of include) add(p);
// Die eigene Firebase-Datei gehört nie ins Update-ZIP, sonst würde ein Update sie überschreiben
for (const f of Object.keys(files)) if (/^sync-config\.js$/.test(f)) delete files[f];
for (const must of ['index.html', 'sw.js', 'manifest.webmanifest', 'js/main.js', 'css/app.css']) {
  if (!files[must]) throw new Error(`${must} fehlt in der obersten Ebene des ZIP`);
}
const swText = readFileSync(join(root, 'sw.js'), 'utf8');
// sw.js trägt bewusst keine App-Version mehr (siehe Kommentar dort), aber einen Namen für den Zwischenspeicher
if (!/const CACHE = 'formkurve-app-\d+';/.test(swText)) throw new Error('sw.js: Name des Zwischenspeichers fehlt');
for (const f of readdirSync(dist)) if (/^formkurve.*\.zip$/.test(f)) rmSync(join(dist, f));
const zipName = `formkurve-${APP_VERSION}.zip`;
writeFileSync(join(dist, zipName), zipSync(files));


// 3) dist/formkurve-pages-<version>.zip: dieselbe App, aber als Bündel.
// GitHub lässt im Browser nur 100 Dateien auf einmal hochladen; gebündelt sind es elf.
const pagesFiles = {};
const htmlQuelle = readFileSync(join(root, 'index.html'), 'utf8');
const html = htmlQuelle.replace('<script type="module" src="js/main.js"></script>', '<script type="module" src="app.js"></script>');
if (html === htmlQuelle) throw new Error('index.html: Einstiegspunkt js/main.js nicht gefunden');
const swPages = swText.replace("'./js/main.js'", "'./app.js'");
if (swPages === swText) throw new Error('sw.js: Einstiegspunkt js/main.js nicht in der Liste CORE gefunden');
pagesFiles['index.html'] = [Buffer.from(html), { level: 9 }];
pagesFiles['app.js'] = [Buffer.from(`${result.outputFiles[0].text}`), { level: 9 }];
pagesFiles['sw.js'] = [Buffer.from(swPages), { level: 9 }];
pagesFiles['css/app.css'] = [Buffer.from(css), { level: 9 }];
// karte/: MapLibre GL JS, wird erst geladen, wenn eine Karte erscheint
for (const p of ['manifest.webmanifest', '.nojekyll', 'icons', 'karte']) {
  const abs = join(root, p);
  const st = statSync(abs);
  if (st.isDirectory()) for (const f of readdirSync(abs)) pagesFiles[`${p}/${f}`] = [readFileSync(join(abs, f)), { level: 9 }];
  else pagesFiles[p] = [readFileSync(abs), { level: 9 }];
}
const pagesName = `formkurve-pages-${APP_VERSION}.zip`;
writeFileSync(join(dist, pagesName), zipSync(pagesFiles));

// Was sich gegenüber dem letzten Build geändert hat. Meist ist das nur app.js –
// dann reicht es, diese eine Datei auf GitHub zu ersetzen.
const pagesDir = join(dist, 'pages');
const hash = (buf) => createHash('sha256').update(buf).digest('hex');
const vorher = {};
if (existsSync(pagesDir)) {
  const sammle = (rel) => {
    const abs = join(pagesDir, rel);
    if (statSync(abs).isDirectory()) for (const f of readdirSync(abs)) sammle(join(rel, f));
    else vorher[rel] = hash(readFileSync(abs));
  };
  for (const f of readdirSync(pagesDir)) sammle(f);
}
const geaendert = Object.keys(pagesFiles).filter((n) => vorher[n] !== hash(pagesFiles[n][0]));
const entfallen = Object.keys(vorher).filter((n) => !pagesFiles[n]);

rmSync(pagesDir, { recursive: true, force: true });
for (const [name, [buf]] of Object.entries(pagesFiles)) {
  const ziel = join(pagesDir, name);
  mkdirSync(join(ziel, '..'), { recursive: true });
  writeFileSync(ziel, buf);
}

// 3b) Liegt das Projekt in einem Git-Repo, wandert dieselbe gebündelte App zusätzlich
// nach docs/. GitHub Pages liefert von dort aus; damit genügt ein Commit, und niemand
// muss Dateien von Hand hochladen. Vorhandene Dokumentation in docs/ (etwa
// standards.md) bleibt unangetastet – entfernt wird nur, was ein früherer Build selbst
// dort abgelegt hat.
const istRepo = existsSync(join(root, '.git'));
if (istRepo) {
  const docsDir = join(root, 'docs');
  for (const name of Object.keys(pagesFiles)) {
    const alt = join(docsDir, name);
    if (existsSync(alt)) rmSync(alt, { recursive: true, force: true });
  }
  for (const [name, [buf]] of Object.entries(pagesFiles)) {
    const ziel = join(docsDir, name);
    mkdirSync(join(ziel, '..'), { recursive: true });
    writeFileSync(ziel, buf);
  }
  console.log(`docs/: ${Object.keys(pagesFiles).length} Dateien für GitHub Pages geschrieben`);
}

// Kleines Update: nur die geänderten Dateien, damit auf GitHub ein Upload genügt
let updateName = null;
if (Object.keys(vorher).length && geaendert.length && geaendert.length < Object.keys(pagesFiles).length) {
  updateName = `formkurve-update-${APP_VERSION}.zip`;
  const nur = {};
  for (const n of geaendert) nur[n] = pagesFiles[n];
  writeFileSync(join(dist, updateName), zipSync(nur));
}

console.log(`Vorschau: ${(preview.length / 1024).toFixed(0)} KB`);
console.log(`${zipName}: ${Object.keys(files).length} Dateien (vollständig, mit Quelltext)`);
console.log(`${pagesName}: ${Object.keys(pagesFiles).length} Dateien (gebündelt, zum Hochladen)`);
if (!Object.keys(vorher).length) console.log('kein Vergleich möglich (erster Build in diesem dist-Ordner)');
else {
  console.log(`geändert gegenüber dem letzten Build: ${geaendert.length ? geaendert.join(', ') : 'nichts'}`);
  if (entfallen.length) console.log(`entfallen: ${entfallen.join(', ')}`);
  if (updateName) console.log(`${updateName}: nur die geänderten Dateien`);
}
