// Globaler App-Zustand mit einfachem Abo-Mechanismus und allen Aktionen.
import { useState, useEffect } from '../vendor/preact-htm.js';
import { Repo, DB_DEMO } from '../data/repo.js';
import { allowMemoryFallback, StorageError } from '../data/db.js';
import { computeAll } from '../model/pipeline.js';
import { anonymeZeilen, kalibriere, wesentlichAnders, mitKalibrierung, testdatenPaket } from '../model/kalibrierung.js';
import { computeInsights } from '../analysis/insights.js';
import { generateDemo } from '../demo/generate.js';
import { todayKey, addDays, diffDays, dateKey } from '../core/time.js';
import { setPath } from '../core/config.js';
import { parseShortcutText } from '../import/shortcut.js';
import { parseStravaCsv, looksLikeStrava } from '../import/strava.js';
import { readFitFiles, istFit } from '../import/fit.js';
import { readTrack, istTrack } from '../import/track.js';
import { unzipSync, gunzipSync, strFromU8 } from '../vendor/fflate.js';
import { healthAbgleich, autoFaellig } from '../data/healthSync.js';
import { zeitzoneJetzt, zonenWechsel, ortsSprung, verschiebungsKlasse } from '../context/travel.js';
import { platform } from '../platform/index.js';
import { importHealthFile } from '../import/healthExport.js';
import { fetchContext } from '../context/weather.js';
import { currentPosition, permissionState, distanceKm } from '../context/location.js';
import * as accounts from '../auth/accounts.js';
import { syncConfig } from '../sync/config.js';
import { SyncEngine, linkNewOnlineAccount, signInOnline, unlockWithCode, storeLink, sendPasswordReset } from '../sync/engine.js';
import { emptyDay } from '../journal/journal.js';
import { monthOf, shiftMonth } from '../model/calendar.js';
import { pendingChecks } from '../survey/engine.js';

export const ROUTES = ['heute', 'logbuch', 'training', 'verlauf', 'profil'];
// Unterseiten im Reiter „Profil“
export const PROFILE_PAGES = ['einsichten', 'konto', 'daten', 'geraete', 'koerper', 'umwelt', 'einstellungen', 'backup', 'info'];
// Frühere Reiter (bis Version 0.5.0) und ihre neue Stelle, damit alte Links und Lesezeichen weiter passen
const LEGACY = { einsichten: ['profil', 'einsichten'], daten: ['profil', null], check: ['heute', null] };

export const state = {
  ready: false,
  auth: 'loading', // loading | out | in | demo
  account: null,
  accounts: [],
  authStep: 'welcome', // welcome | create | login | recover | online | online-code | online-pin
  authAccountId: null,
  onboarding: null, // null | code | online | location | profile
  tour: null, // { i } während des Rundgangs
  sync: null, // { linked, state, lastSync, error, email } des angemeldeten Kontos
  online: null, // Anzeige-Infos während der Anmeldung eines neuen Geräts (ohne Geheimnisse)
  recoveryCode: null,
  repo: null,
  demo: false,
  results: { dates: [], days: new Map() },
  version: 0,
  insights: null,
  insightsVersion: -1,
  insightsBusy: false,
  insightsProgress: 0,
  route: 'heute',
  sub: null, // Unterseite im Reiter „Profil“ oder null für die Übersicht
  checkOpen: false, // Check-in als Blatt über dem aktuellen Reiter
  kartenEdit: false, // Karten auf „Heute“ im Bearbeiten-Modus (langes Drücken)
  aufnahme: null, // laufende Trainingsaufnahme { status, sport, id } (ui/aufnahmeView.js)
  aufnahmeBlatt: null, // 'start' | 'voll' | 'speichern' | null
  date: todayKey(),
  today: todayKey(),
  homeView: 'day', // „Heute“ als Tagesansicht oder Monatskalender
  calMonth: null, // angezeigter Monat im Kalender, null = Monat des gewählten Tages
  toast: null,
  busy: null,
  progress: null,
  lastImport: null,
  contextStatus: null,
  info: null,
  showScoresAnyway: false,
  checkSlot: null,
  checkDate: null,
  journalDate: null, // null = laufender Logbuch-Tag
  journalTab: 'tag', // tag | rueckblick
  journalVersion: 0,
  hostTheme: null,
  preview: false,
};

const subs = new Set();

export function update(patch = {}) {
  Object.assign(state, patch);
  for (const fn of subs) fn();
}

export function useAppState() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((x) => x + 1);
    subs.add(fn);
    return () => subs.delete(fn);
  }, []);
  return state;
}

let toastTimer = null;
/** Kurze Meldung; action = { label, run } zeigt einen Knopf (zum Beispiel „Rückgängig“). */
export function toast(text, kind = 'ok', action = null) {
  clearTimeout(toastTimer);
  update({ toast: { text, kind, action } });
  toastTimer = setTimeout(() => update({ toast: null }), action ? 5500 : 3400);
}

function safe(fn, fallback = null) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

// ---------- Wo man war: Seite und Scrollhöhe ----------
//
// Je Ansicht (Reiter, Unterseite, Tag/Monat) merkt sich die App die Scrollhöhe und stellt
// sie beim Zurückkehren wieder her. Seite und Höhen liegen zusätzlich im Gerätespeicher,
// damit auch nach dem Schließen der App (iOS beendet Web-Apps im Hintergrund) dieselbe
// Seite an derselben Stelle aufgeht – statt wieder oben auf „Heute“.
const ANSICHT_KEY = 'formkurve.ansicht';
/** Bis zu diesem Alter wird beim Start auch die Scrollhöhe wiederhergestellt, sonst nur die Seite. */
const HOEHE_MAX_ALTER_MS = 12 * 3600 * 1000;
const gespeicherteAnsicht = safe(() => JSON.parse(localStorage.getItem(ANSICHT_KEY) || 'null'));
const hoehen = new Map(gespeicherteAnsicht && Date.now() - (gespeicherteAnsicht.at || 0) < HOEHE_MAX_ALTER_MS ? Object.entries(gespeicherteAnsicht.scroll || {}) : []);

export function ansichtKey(st = state) {
  if (st.route === 'heute' && !st.sub) return `heute/${st.homeView === 'month' ? 'monat' : 'tag'}`;
  return `${st.route}/${st.sub || ''}`;
}

function ansichtSpeichern() {
  safe(() => localStorage.setItem(ANSICHT_KEY, JSON.stringify({
    route: state.route, sub: state.sub, homeView: state.homeView,
    scroll: Object.fromEntries([...hoehen].slice(-40)), at: Date.now(),
  })));
}

/** Aktuelle Scrollhöhe der offenen Ansicht merken. */
export function merkeHoehe() {
  if (!state.repo || state.onboarding || state.auth === 'out') return;
  hoehen.set(ansichtKey(), Math.round(window.scrollY || 0));
  ansichtSpeichern();
}

let hoehenLauf = 0;
/**
 * Gemerkte Höhe wiederherstellen. Der Inhalt baut sich unter Umständen erst auf (Rechnung,
 * Karten), deshalb wird bis zu zwei Sekunden gewartet, bis die Seite hoch genug ist.
 */
export function stelleHoeheWieder(key = ansichtKey()) {
  if (typeof requestAnimationFrame === 'undefined' || typeof window === 'undefined') return;
  const y = hoehen.get(key) || 0;
  const lauf = ++hoehenLauf;
  const start = performance.now();
  const schritt = () => {
    if (lauf !== hoehenLauf) return;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max >= y - 2 || performance.now() - start > 2000) {
      window.scrollTo(0, Math.max(0, Math.min(y, max)));
      return;
    }
    requestAnimationFrame(schritt);
  };
  requestAnimationFrame(schritt);
}

let hoehenTimer = null;
safe(() => {
  window.addEventListener('scroll', () => {
    clearTimeout(hoehenTimer);
    hoehenTimer = setTimeout(merkeHoehe, 150);
  }, { passive: true });
  window.addEventListener('pagehide', merkeHoehe);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') merkeHoehe(); });
});

/** Zu einem Reiter wechseln; im Reiter „Profil“ optional direkt auf eine Unterseite. Schließt ein offenes Check-in-Blatt. */
export function navigate(route, sub = null) {
  if (LEGACY[route]) {
    sub = sub ?? LEGACY[route][1];
    route = LEGACY[route][0];
  }
  if (!ROUTES.includes(route)) route = 'heute';
  if (route === 'profil') sub = PROFILE_PAGES.includes(sub) ? sub : null;
  else if (route === 'heute') sub = HOME_PAGES.includes(sub) ? sub : null;
  else sub = null;
  const changed = state.route !== route || state.sub !== sub;
  // Eine Ebene tiefer (Karte als Seite, Unterseite im Profil) beginnt oben;
  // zurück oder in einen anderen Reiter geht es an die gemerkte Stelle.
  const tiefer = changed && sub && state.route === route && !state.sub;
  if (changed) merkeHoehe();
  if (changed || state.checkOpen) update({ route, sub, checkOpen: false });
  writeHash(true);
  if (changed) {
    if (tiefer) {
      hoehen.delete(ansichtKey());
      window.scrollTo?.(0, 0);
    } else stelleHoeheWieder();
    ansichtSpeichern();
  }
}

/** Schreibt die Adresse passend zur Ansicht („#profil/konto“); alte Formen wie „#daten“ werden ersetzt. */
function writeHash(always) {
  safe(() => {
    const hash = `#${state.sub ? `${state.route}/${state.sub}` : state.route}`;
    if (location.hash !== hash && (always || location.hash)) history.replaceState(null, '', hash);
  });
}

/** Liest „#profil/konto“ und ältere Formen wie „#daten“. */
/** Karten, die sich als eigene Seite öffnen lassen. Muss zu js/ui/cards.js passen. */
export const HOME_PAGES = ['contrib', 'hints', 'night', 'sleep', 'workouts', 'load', 'daily', 'environment', 'periods'];

export function parseRoute(hash) {
  const [r, s] = String(hash || '').replace(/^#/, '').split('/');
  if (LEGACY[r]) return { route: LEGACY[r][0], sub: LEGACY[r][1] };
  if (!ROUTES.includes(r)) return { route: 'heute', sub: null };
  if (r === 'profil') return { route: r, sub: PROFILE_PAGES.includes(s) ? s : null };
  // „#heute/schlaf“: eine Karte als ganze Seite
  if (r === 'heute') return { route: r, sub: HOME_PAGES.includes(s) ? s : null };
  return { route: r, sub: null };
}

export function openInfo(k, value = null, extra = {}) {
  update({ info: { k, value, extra } });
}

export function closeInfo() {
  update({ info: null });
}

export function applyTheme() {
  const root = document.documentElement;
  const t = state.repo?.settings?.display?.theme || 'auto';
  if (t === 'dark' || t === 'light') root.setAttribute('data-theme', t);
  else if (state.hostTheme) root.setAttribute('data-theme', state.hostTheme);
  else root.removeAttribute('data-theme');
  const p = state.repo?.settings?.display?.palette || 'rot';
  if (p === 'schiefer') root.removeAttribute('data-palette');
  else root.setAttribute('data-palette', p);
}

export function recompute() {
  const repo = state.repo;
  if (!repo) return;
  const today = todayKey();
  const results = computeAll({ index: repo.index, workouts: repo.workouts, survey: repo.survey, journal: repo.journal, context: repo.context, settings: repo.settings, today });
  update({ results, version: state.version + 1, today, date: state.date > today ? today : state.date });
  kalibrierungPruefen(results);
}

/**
 * Abgleich mit dem Gefühl: nach jeder Rechnung prüfen, ob die gelernten Werte sich
 * wesentlich verschoben haben. Nur dann speichern (und damit einmal neu rechnen).
 */
let kalibLaeuft = false;
export function kalibrierungPruefen(results = state.results) {
  const repo = state.repo;
  if (!repo || !results?.dates?.length || kalibLaeuft) return;
  try {
    const s = repo.settings;
    const rows = anonymeZeilen(results, mitKalibrierung(s));
    const neu = kalibriere(rows, { settings: s, pool: poolModelCache, heute: todayKey() });
    if (!wesentlichAnders(s.learned?.kalib, neu)) return;
    kalibLaeuft = true;
    saveSettings({ ...s, learned: { ...s.learned, kalib: neu } }).finally(() => { kalibLaeuft = false; });
  } catch (e) {
    console.warn('Abgleich mit dem Gefühl übersprungen:', e);
  }
}

async function seedDemo(repo) {
  const demo = generateDemo({ days: 90, endDate: todayKey() });
  await repo.addSamples(demo.samples, demo.workouts);
  for (const [d, rec] of demo.survey) await repo.saveSurvey(d, rec);
  for (const [d, rec] of demo.journal) await repo.saveJournal(d, rec);
  await repo.saveContext(demo.context);
  const profile = { ...repo.settings.profile, birthYear: new Date().getFullYear() - 30, sex: 'm', heightCm: 182, weightKg: 78 };
  await repo.saveSettings({ ...repo.settings, profile, context: { ...repo.settings.context, enabled: true, place: { name: 'Berlin', region: 'Beispielort', lat: 52.52, lon: 13.41 } } });
  await repo.finishImport({ kind: 'demo', parsed: demo.samples.length, added: demo.samples.length, at: Date.now(), workouts: demo.workouts.length });
}

/** Öffnet die Beispieldaten und erzeugt sie neu, wenn sie fehlen oder älter als ein Tag sind. */
async function openDemo() {
  const repo = await Repo.open(DB_DEMO);
  const last = repo.index?.lastSample || 0;
  if (!repo.buckets.size || Date.now() - last > 36 * 3600000) {
    if (repo.buckets.size) await repo.clearAll();
    await seedDemo(repo);
  }
  return repo;
}

async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // nicht kritisch
  }
}

/** Seite beim Start: aus der Adresse, sonst die zuletzt offene (iOS startet ohne Adresse neu). */
function routeFromHash() {
  const hash = safe(() => location.hash, '');
  if (hash && hash !== '#') return parseRoute(hash);
  const g = gespeicherteAnsicht;
  if (g?.route) {
    const r = parseRoute(`#${g.sub ? `${g.route}/${g.sub}` : g.route}`);
    return { ...r, homeViewStart: g.homeView === 'month' ? 'month' : 'day' };
  }
  return parseRoute('');
}

async function enterRepo(repo, patch, key = null, { run = true } = {}) {
  stopSync();
  state.repo?.close?.();
  sessionKey = key;
  const { homeViewStart = 'day', ...start } = routeFromHash();
  update({ repo, insights: null, insightsVersion: -1, date: todayKey(), showScoresAnyway: false, lastImport: repo.meta.lastSummary || null, ...start, checkOpen: false, journalDate: null, homeView: homeViewStart, calMonth: homeViewStart === 'month' ? monthOf(todayKey()) : null, sync: null, ...patch });
  writeHash(true);
  stelleHoeheWieder();
  writeHash(false);
  applyTheme();
  recompute();
  if (key) await startSync({ run }).catch((e) => console.warn('Sync-Start', e));
}

// ---------- Geräte-Synchronisation ----------

let sessionKey = null; // Datenschlüssel des angemeldeten Kontos (nicht exportierbar)
let engine = null;
let syncTimer = null;
let onlinePending = null; // Zwischenstand beim Anmelden eines neuen Geräts: { session, keys, unlocked }

function syncPatch(st = {}) {
  if (!engine) return update({ sync: null });
  update({ sync: { ...(state.sync || {}), ...st, linked: engine.linked, email: engine.auth?.email || null } });
}

function onVisible() {
  if (document.visibilityState === 'visible') runSync();
}

function stopSync() {
  clearInterval(syncTimer);
  syncTimer = null;
  document.removeEventListener('visibilitychange', onVisible);
  engine?.stop();
  engine = null;
}

/** Richtet die Synchronisation für das angemeldete Konto ein (wenn eine Firebase-Konfiguration vorliegt). */
async function startSync({ run = true } = {}) {
  stopSync();
  const cfg = syncConfig();
  if (!cfg || !state.repo || state.demo || !sessionKey) return update({ sync: null });
  const e = new SyncEngine({
    repo: state.repo,
    key: sessionKey,
    cfg,
    onStatus: (st) => engine === e && syncPatch(st),
    onApplied: () => engine === e && recompute(),
  });
  engine = e;
  await e.load();
  syncPatch(e.status);
  if (!e.linked) return;
  syncTimer = setInterval(() => document.visibilityState === 'visible' && runSync(), 60000);
  document.addEventListener('visibilitychange', onVisible);
  if (run) runSync();
}

/** Gleicht jetzt ab; Fehler landen im Status, nicht als Ausnahme. */
export function runSync(opts) {
  if (!engine?.linked) return Promise.resolve(null);
  return engine.sync(opts).then((r) => {
    sharePool().catch(() => {});
    return r;
  }).catch((err) => {
    console.warn('Abgleich', err);
    return null;
  });
}

/**
 * Gemeinsames Lernen: anonymen Beitrag abgeben und das Durchschnittsmodell holen.
 * Läuft im Hintergrund mit dem Abgleich mit, höchstens einmal am Tag, und scheitert leise.
 */
/** Zustimmung zu den anonymen Testdaten speichern; bei Ja gleich das erste Mal abgeben. */
export async function testdatenZustimmen(ja) {
  const s = state.repo.settings;
  await saveSettings({ ...s, pool: { ...s.pool, testdaten: Boolean(ja) } });
  if (ja) sharePool({ force: true }).catch((e) => console.warn('Testdaten', e));
  else if (engine?.linked) {
    const { withdrawTestdaten } = await import('../sync/poolsync.js');
    withdrawTestdaten({ repo: state.repo, cfg: syncConfig(), token: await engine.token(), client: engine.client }).catch(() => {});
  }
}

export async function sharePool({ force = false } = {}) {
  if (!engine?.linked || state.demo) return null;
  const p = state.repo.settings.pool || {};
  if (!p.share && !p.use && p.testdaten !== true) return null;
  const { runPool } = await import('../sync/poolsync.js');
  // Anonyme Testdaten nur nach Zustimmung – dann aber ohne weiteres Zutun, einmal am Tag
  const testdaten = p.testdaten === true && state.results
    ? testdatenPaket({ results: state.results, settings: state.repo.settings, quelle: state.repo.index.sourceOrder('hr')[0] || null })
    : null;
  const out = await runPool({ repo: state.repo, cfg: syncConfig(), token: await engine.token(), client: engine.client, force, testdaten });
  if (out.geholt) {
    poolModelCache = out.pool || null;
    recompute();
  }
  return out;
}

let poolModelCache = null;

/** Das zuletzt geholte Durchschnittsmodell (aus dem Gerätespeicher). */
export async function loadPoolModel() {
  if (poolModelCache) return poolModelCache;
  if (!state.repo) return null;
  poolModelCache = (await state.repo.getKv('pool:model')) || null;
  return poolModelCache;
}

export const poolModelNow = () => poolModelCache;

/** Den eigenen Beitrag zurückziehen. */
export async function withdrawPool() {
  if (!engine?.linked) throw new Error('Dafür braucht es ein verbundenes Online-Konto.');
  const { withdrawContribution } = await import('../sync/poolsync.js');
  return withdrawContribution({ repo: state.repo, cfg: syncConfig(), token: await engine.token(), client: engine.client });
}

const fmtCount = (n) => new Intl.NumberFormat('de-DE').format(n);

function progressText(p, what) {
  if (p.phase === 'pull') return `${what} … ${fmtCount(p.done)} Einträge geprüft`;
  return `Verschlüsselt hochladen … ${fmtCount(p.done)} von ${fmtCount(p.total)}`;
}

/** Erstes Gerät: angemeldetes Konto mit einem neuen Online-Konto verbinden und alles hochladen. */
export async function linkOnline(email, password) {
  const cfg = syncConfig();
  if (!cfg) throw new Error('Online-Konten sind auf dieser Seite noch nicht eingerichtet.');
  if (String(password).length < 8) throw new Error('Das Passwort braucht mindestens 8 Zeichen.');
  update({ busy: 'Online-Konto wird angelegt …' });
  try {
    const recovery = await accounts.recoveryOf(state.account.id);
    const res = await linkNewOnlineAccount({ repo: state.repo, key: sessionKey, cfg, email, password, name: state.account.name, recovery });
    const account = await accounts.setCloud(state.account.id, { uid: res.uid, email: res.email });
    update({ account, accounts: await accounts.listAccounts() });
    await startSync({ run: false });
    await engine.markAll();
    update({ busy: 'Verschlüsselt hochladen …' });
    await engine.sync({ progress: (p) => update({ busy: progressText(p, 'Abgleich') }) });
    toast('Online-Konto verbunden');
  } finally {
    update({ busy: null });
  }
}

/** Neues Gerät, Schritt 1: E-Mail und Passwort. */
export async function onlineSignIn(email, password) {
  const cfg = syncConfig();
  if (!cfg) throw new Error('Online-Konten sind auf dieser Seite noch nicht eingerichtet.');
  update({ busy: 'Anmelden …' });
  try {
    const { session, keys } = await signInOnline({ cfg, email, password });
    const existing = await accounts.findByCloudUid(session.uid);
    if (existing) {
      onlinePending = null;
      update({ authStep: 'login', authAccountId: existing.id, online: null });
      toast(`Dieses Online-Konto ist hier schon eingerichtet. Melde dich mit der PIN von „${existing.name}“ an.`);
      return;
    }
    onlinePending = { session, keys, unlocked: null };
    update({ authStep: 'online-code', online: { email: session.email || email.trim() } });
  } finally {
    update({ busy: null });
  }
}

/** Neues Gerät, Schritt 2: Wiederherstellungscode öffnet den Datenschlüssel. */
export async function onlineUnlock(code) {
  if (!onlinePending) throw new Error('Bitte zuerst mit E-Mail und Passwort anmelden.');
  update({ busy: 'Code wird geprüft …' });
  try {
    onlinePending.unlocked = await unlockWithCode(onlinePending.keys, code);
    update({ authStep: 'online-pin', online: { ...state.online, name: onlinePending.unlocked.name } });
  } finally {
    update({ busy: null });
  }
}

/** Neues Gerät, Schritt 3: PIN für dieses Gerät, dann alle Daten laden. */
export async function onlineFinish(pin, remember) {
  if (!onlinePending?.unlocked) throw new Error('Bitte zuerst den Wiederherstellungscode eingeben.');
  const { session, unlocked } = onlinePending;
  update({ busy: 'Konto wird eingerichtet …' });
  try {
    const { account, key } = await accounts.createAccountWithKey(unlocked.name, pin, unlocked.dataKey, unlocked.recovery, { uid: session.uid, email: session.email });
    if (remember) await accounts.saveSession(account.id, key);
    const repo = await Repo.open(accounts.accountDbName(account.id), { key });
    await storeLink(repo, { session, idk: unlocked.idk, epoch: unlocked.epoch });
    onlinePending = null;
    await enterRepo(repo, { auth: 'in', account, demo: false, accounts: await accounts.listAccounts(), onboarding: null, online: null }, key, { run: false });
    requestPersistence();
    update({ busy: 'Deine Daten werden geladen …' });
    await engine.sync({ progress: (p) => update({ busy: progressText(p, 'Deine Daten werden geladen') }) });
    recompute();
    // Standort gilt je Gerät; das Profil kommt schon aus der Cloud
    update({ onboarding: 'location' });
    toast('Alles da. Dieses Gerät gleicht ab jetzt automatisch ab.');
  } finally {
    update({ busy: null });
  }
}

export function onlineCancel() {
  onlinePending = null;
  update({ authStep: 'welcome', online: null });
}

/** Passwort vergessen: Firebase schickt eine E-Mail mit einem Link zum Zurücksetzen. */
export async function onlineResetPassword(email) {
  const cfg = syncConfig();
  if (!cfg) throw new Error('Online-Konten sind auf dieser Seite noch nicht eingerichtet.');
  try {
    await sendPasswordReset({ cfg, email });
  } catch (e) {
    // Ob es die Adresse gibt, verrät die Antwort bewusst nicht
    if (e.code !== 'EMAIL_NOT_FOUND') throw e;
  }
}

/** Nach Passwortwechsel oder abgelaufener Anmeldung auf diesem Gerät neu anmelden. */
export async function onlineReauth(password) {
  if (!engine) throw new Error('Kein Online-Konto verbunden.');
  await engine.reauth(password);
  await runSync();
}

/** Verbindung auf diesem Gerät lösen; Daten bleiben hier und in der Cloud. */
export async function onlineUnlink() {
  if (!engine) return;
  await engine.forget();
  const account = await accounts.setCloud(state.account.id, null);
  update({ account, accounts: await accounts.listAccounts() });
  await startSync();
  toast('Verbindung gelöst. Die Daten bleiben auf diesem Gerät.');
}

/** Online-Konto samt Cloud-Daten löschen (alle Geräte); dieses Gerät behält seine Daten. */
export async function onlineDelete(password) {
  if (!engine) return;
  update({ busy: 'Online-Konto wird gelöscht …' });
  try {
    await engine.deleteOnlineAccount(password);
    const account = await accounts.setCloud(state.account.id, null);
    update({ account, accounts: await accounts.listAccounts() });
    await startSync();
    toast('Online-Konto gelöscht. Die Daten auf diesem Gerät bleiben.');
  } finally {
    update({ busy: null });
  }
}

/** Neuer Wiederherstellungscode; bei verbundenem Konto zuerst in der Cloud, damit beide gleich bleiben. */
export async function renewRecovery(pin) {
  const id = state.account.id;
  const { code, recovery } = await accounts.prepareRecoveryCode(id, pin);
  if (engine?.linked) await engine.updateRecovery(recovery);
  await accounts.setRecovery(id, recovery);
  return code;
}

/** Alle Daten löschen: bei verbundenem Konto auf allen Geräten (Einstellungen bleiben), sonst nur hier. */
export async function wipeAllData() {
  if (engine?.linked) {
    update({ busy: 'Daten werden auf allen Geräten gelöscht …' });
    try {
      await engine.wipeEverywhere();
      for (const store of ['context']) await state.repo.db.clear(store);
      state.repo.context = new Map();
    } finally {
      update({ busy: null });
    }
  } else {
    await state.repo.clearAll();
  }
  recompute();
}

export async function boot({ preview = false } = {}) {
  state.hostTheme = document.documentElement.getAttribute('data-theme');
  update({ preview });
  if (preview) {
    allowMemoryFallback(true);
    const repo = await openDemo();
    await enterRepo(repo, { auth: 'demo', demo: true });
    update({ ready: true });
    return;
  }
  const list = await accounts.listAccounts();
  let session = null;
  try {
    session = await accounts.loadSession();
  } catch {
    session = null;
  }
  if (session) {
    try {
      const repo = await Repo.open(accounts.accountDbName(session.account.id), { key: session.key });
      await enterRepo(repo, { auth: 'in', account: session.account, accounts: list, demo: false }, session.key);
      update({ ready: true });
      requestPersistence();
      beimOeffnen();
      maybeStartTour();
      return;
    } catch (e) {
      // Speicher nicht erreichbar: nicht abmelden, sondern den Fehler zeigen (die Daten sind noch da)
      if (e instanceof StorageError) throw e;
      console.warn('Sitzung ungültig', e);
      await accounts.clearSession();
    }
  }
  update({ auth: 'out', accounts: list, authStep: list.length ? 'welcome' : 'welcome', ready: true });
}

// ---------- Konten ----------

export function authGo(step, accountId = state.authAccountId) {
  update({ authStep: step, authAccountId: accountId });
}

export async function createAccount(name, pin, remember) {
  update({ busy: 'Konto wird angelegt …' });
  try {
    const { account, key, recoveryCode } = await accounts.createAccount(name, pin);
    if (remember) await accounts.saveSession(account.id, key);
    const repo = await Repo.open(accounts.accountDbName(account.id), { key });
    const moved = await repo.importLegacy();
    await enterRepo(repo, { auth: 'in', account, demo: false, accounts: await accounts.listAccounts(), onboarding: 'code', recoveryCode }, key);
    requestPersistence();
    if (moved) toast('Deine bisherigen Daten sind jetzt in diesem Konto.');
  } finally {
    update({ busy: null });
  }
}

export async function signIn(id, pin, remember) {
  update({ busy: 'Anmelden …' });
  try {
    const { account, key } = await accounts.login(id, pin);
    if (remember) await accounts.saveSession(account.id, key);
    const repo = await Repo.open(accounts.accountDbName(account.id), { key });
    await enterRepo(repo, { auth: 'in', account, demo: false, accounts: await accounts.listAccounts(), onboarding: null }, key);
    requestPersistence();
    beimOeffnen();
  } finally {
    update({ busy: null });
  }
}

export async function recoverAccount(id, code, pin, remember) {
  update({ busy: 'PIN wird zurückgesetzt …' });
  try {
    const { account, key } = await accounts.recover(id, code, pin);
    if (remember) await accounts.saveSession(account.id, key);
    const repo = await Repo.open(accounts.accountDbName(account.id), { key });
    await enterRepo(repo, { auth: 'in', account, demo: false, accounts: await accounts.listAccounts(), onboarding: null }, key);
    toast('Neue PIN gespeichert');
    beimOeffnen();
  } finally {
    update({ busy: null });
  }
}

export async function signOut() {
  stopSync();
  sessionKey = null;
  await accounts.clearSession();
  state.repo?.close?.();
  update({ auth: 'out', account: null, repo: null, demo: false, results: { dates: [], days: new Map() }, insights: null, accounts: await accounts.listAccounts(), authStep: 'welcome', onboarding: null, route: 'heute', sub: null, checkOpen: false, homeView: 'day', sync: null });
}

export async function tryDemo() {
  update({ busy: 'Beispieldaten werden erzeugt …' });
  try {
    const repo = await openDemo();
    await enterRepo(repo, { auth: 'demo', demo: true, account: null });
    maybeStartTour();
  } finally {
    update({ busy: null });
  }
}

export async function leaveDemo() {
  state.repo?.close?.();
  update({ auth: 'out', repo: null, demo: false, results: { dates: [], days: new Map() }, accounts: await accounts.listAccounts(), authStep: 'welcome', route: 'heute', sub: null, checkOpen: false, homeView: 'day' });
}

export async function resetDemo() {
  update({ busy: 'Beispieldaten werden neu erzeugt …' });
  await state.repo.clearAll();
  await seedDemo(state.repo);
  update({ busy: null, insights: null, insightsVersion: -1 });
  recompute();
}

export async function deleteCurrentAccount() {
  const id = state.account?.id;
  if (!id) return;
  stopSync();
  sessionKey = null;
  state.repo?.close?.();
  await accounts.deleteAccount(id);
  update({ auth: 'out', account: null, repo: null, results: { dates: [], days: new Map() }, accounts: await accounts.listAccounts(), authStep: 'welcome', route: 'heute', sub: null, checkOpen: false, homeView: 'day', sync: null });
  toast('Konto auf diesem Gerät gelöscht');
}

export function finishOnboarding(step) {
  const order = ['code', 'online', 'location', 'profile'];
  const p = state.repo?.settings?.profile || {};
  const skip = {
    // Online-Konto nur anbieten, wenn eingerichtet und noch nicht verbunden
    online: !syncConfig() || Boolean(state.sync?.linked),
    // Profil schon vorhanden (zum Beispiel von einem anderen Gerät übernommen)
    profile: Boolean(p.birthYear && p.sex),
  };
  let i = order.indexOf(step) + 1;
  while (i < order.length && skip[order[i]]) i++;
  const next = order[i] || null;
  update({ onboarding: next, recoveryCode: step === 'code' ? null : state.recoveryCode });
  if (!next) {
    navigate('heute');
    // Nach dem Einrichten einmal durch die App führen
    maybeStartTour();
  }
}

/** Rundgang beim ersten Öffnen – aber nicht über einem offenen Check und nicht in der Vorschau. */
export async function maybeStartTour() {
  if (state.tour || state.checkOpen || !state.repo) return;
  const { tourDue, startTour } = await import('./tour.js');
  if (!tourDue(state.repo.settings)) return;
  setTimeout(() => {
    if (!state.tour && !state.checkOpen) startTour();
  }, 700);
}

// ---------- Daten ----------

/** Import aus Kurzbefehl-Text (Zwischenablage oder Datei). */
/** Trainings aus einem Strava-Export (activities.csv) übernehmen. */
export async function importStravaCsv(text) {
  const { workouts, stats } = parseStravaCsv(text);
  if (!workouts.length) {
    throw new Error(stats.rows ? 'Keine Trainings in der Datei gefunden. Nimm die activities.csv aus dem Strava-Export.' : 'Die Datei ist leer.');
  }
  update({ busy: 'Übernehme Strava-Trainings …' });
  try {
    const added = await state.repo.addSamples([], workouts);
    const summary = { kind: 'strava', ...stats, parsed: stats.used, added, at: Date.now() };
    await state.repo.finishImport(summary);
    update({ lastImport: summary });
    recompute();
    return summary;
  } finally {
    update({ busy: null });
  }
}

/**
 * FIT-Dateien (Garmin, Coros, Wahoo, Suunto, Polar) oder ein ZIP davon übernehmen:
 * Puls, Schritte, Schlafphasen, HRV, Atmung, Sauerstoff, Ruhepuls und Trainings.
 */
export async function importFitFiles(files) {
  update({ busy: 'Lese FIT-Dateien …' });
  try {
    const bytes = [];
    for (const f of files) bytes.push(new Uint8Array(await f.arrayBuffer()));
    const r = readFitFiles(bytes);
    if (!r.samples.length && !r.workouts.length) {
      throw new Error(r.dateien || r.fehler ? 'In den Dateien steht nichts, was Formkurve braucht.' : 'Keine FIT-Datei gefunden. Garmin legt sie unter GARMIN/Activity, GARMIN/Monitor und GARMIN/Sleep ab.');
    }
    const added = await state.repo.addSamples(r.samples, r.workouts);
    const summary = { kind: 'fit', files: r.dateien, fehler: r.fehler, quellen: r.quellen, parsed: r.samples.length, workouts: r.workouts.length, added, at: Date.now() };
    await state.repo.finishImport(summary);
    update({ lastImport: summary });
    recompute();
    return summary;
  } finally {
    update({ busy: null });
  }
}

export async function importShortcutText(text) {
  if (looksLikeStrava(text)) return importStravaCsv(text);
  const { samples, stats } = parseShortcutText(text);
  if (!samples.length) {
    update({ lastImport: { kind: 'shortcut', ...stats, at: Date.now(), added: 0 } });
    throw new Error(stats.lines ? 'Keine verwertbaren Zeilen gefunden. Prüfe das Format in der Anleitung.' : 'Der Text ist leer.');
  }
  update({ busy: 'Importiere …' });
  try {
    const added = await state.repo.addSamples(samples);
    const summary = { kind: 'shortcut', ...stats, added, at: Date.now() };
    await state.repo.finishImport(summary);
    update({ lastImport: summary });
    recompute();
    return summary;
  } finally {
    update({ busy: null });
  }
}

/**
 * Eine oder mehrere Dateien aus irgendeiner Sport-App: erkennt selbst, was es ist.
 *   .fit / .fit.gz            Garmin, Coros, Wahoo, Suunto, Zwift
 *   .gpx / .tcx (auch .gz)    Strava, Komoot, Polar Flow, Runtastic, Nike, Garmin Connect
 *   activities.csv            Strava-Export (Liste aller Trainings)
 *   .zip                      Strava-Gesamtexport, Garmin-Ordner, Apple-Health-Export
 * Liefert eine Zusammenfassung; der Apple-Health-Export geht an seinen eigenen Import.
 */
export async function importDateien(files) {
  const fit = [];
  const tracks = [];
  let csv = null;
  let health = null;
  const pruefe = (name, bytes) => {
    let b = bytes;
    let n = name.toLowerCase();
    if (n.endsWith('.gz')) {
      try { b = gunzipSync(b); } catch { return; }
      n = n.slice(0, -3);
    }
    if (n.endsWith('.fit') || istFit(b)) fit.push(b);
    else if (n.endsWith('.gpx') || n.endsWith('.tcx')) tracks.push({ name: n, text: strFromU8(b) });
    else if (n.endsWith('.csv')) {
      const text = strFromU8(b);
      if (looksLikeStrava(text)) csv = text;
    }
  };
  update({ busy: 'Lese Dateien …' });
  try {
    for (const f of files) {
      const name = f.name || '';
      if (/\.zip$/i.test(name)) {
        // Der Apple-Health-Export heißt export.zip und ist groß; er hat seinen eigenen, schonenden Leser
        if (/^export(\s*\(\d+\))?\.zip$/i.test(name) || f.size > 150 * 1024 * 1024) {
          health = f;
          continue;
        }
        const inhalt = unzipSync(new Uint8Array(await f.arrayBuffer()), { filter: (d) => /\.(fit|gpx|tcx|csv|xml)(\.gz)?$/i.test(d.name) });
        if (Object.keys(inhalt).some((x) => /export\.xml$/i.test(x))) { health = f; continue; }
        for (const [n, b] of Object.entries(inhalt)) pruefe(n.split('/').pop(), b);
      } else if (/\.xml$/i.test(name)) {
        health = f;
      } else {
        pruefe(name, new Uint8Array(await f.arrayBuffer()));
      }
    }
    const samples = [];
    const workouts = [];
    const quellen = new Set();
    let dateien = 0;
    if (fit.length) {
      const r = readFitFiles(fit);
      samples.push(...r.samples);
      workouts.push(...r.workouts);
      r.quellen.forEach((q) => quellen.add(q));
      dateien += r.dateien;
    }
    for (const t of tracks) {
      const r = readTrack(t.text, { dateiname: t.name });
      if (!r) continue;
      samples.push(...r.samples);
      workouts.push(...r.workouts);
      quellen.add(r.quelle);
      dateien++;
    }
    // Im Strava-Export stehen die Trainings in der CSV mit richtiger Sportart und Namen;
    // aus den einzelnen Dateien kommt dann nur noch der Pulsverlauf, sonst stünde jedes doppelt da
    if (csv) {
      const { workouts: sw } = parseStravaCsv(csv);
      workouts.length = 0;
      workouts.push(...sw);
      quellen.add('Strava');
      dateien++;
    }
    let added = 0;
    if (samples.length || workouts.length) added = await state.repo.addSamples(samples, workouts);
    const summary = { kind: 'dateien', files: dateien, quellen: [...quellen], parsed: samples.length, workouts: workouts.length, added, at: Date.now() };
    if (dateien) {
      await state.repo.finishImport(summary);
      update({ lastImport: summary });
      recompute();
    }
    update({ busy: null });
    if (health) {
      const h = await importHealthExport(health);
      return { ...summary, health: h };
    }
    if (!dateien) throw new Error('In den Dateien war nichts Lesbares. Erkannt werden FIT, GPX, TCX, die Strava-activities.csv, ZIPs davon und der Apple-Health-Export.');
    return summary;
  } finally {
    update({ busy: null });
  }
}

/** Import des Apple-Health-Gesamtexports. */
export async function importHealthExport(file) {
  const settings = state.repo.settings;
  const sinceMs = Date.now() - settings.import.windowDays * 86400000;
  let added = 0;
  update({ busy: 'Lese Apple-Health-Export …', progress: { ratio: 0, records: 0, total: file.size } });
  try {
    const stats = await importHealthFile(file, {
      sinceMs,
      onProgress: (ratio, s) => update({ progress: { ratio, records: s.records, used: s.used, total: file.size } }),
      onBatch: async (samples, workouts) => {
        added += await state.repo.addSamples(samples, workouts);
      },
    });
    const summary = { kind: 'export', ...stats, parsed: stats.used, added, at: Date.now(), file: file.name };
    await state.repo.finishImport(summary);
    update({ lastImport: summary });
    recompute();
    return summary;
  } finally {
    update({ busy: null, progress: null });
  }
}

export async function saveSurvey(date, slot, answers, backfilled) {
  const repo = state.repo;
  const prev = repo.survey.get(date) || { a: {}, ts: {}, backfilled: {} };
  const rec = { a: { ...prev.a, ...answers }, ts: { ...prev.ts, [slot]: Date.now() }, backfilled: { ...prev.backfilled, [slot]: Boolean(backfilled) } };
  for (const [k, v] of Object.entries(rec.a)) if (v === undefined) delete rec.a[k];
  await repo.saveSurvey(date, rec);
  recompute();
}

// ---------- Logbuch ----------

let recomputeTimer = null;
/** Neu rechnen, sobald eine Folge schneller Eingaben vorbei ist (die Logbuch-Ansicht liest direkt aus dem Speicher). */
function recomputeSoon() {
  clearTimeout(recomputeTimer);
  recomputeTimer = setTimeout(() => {
    if (state.repo) recompute();
  }, 700);
}

/** Ändert einen Logbuch-Tag: fn bekommt den bisherigen Stand und gibt den neuen zurück. */
export async function changeJournal(date, fn) {
  const repo = state.repo;
  const next = fn(repo.journal.get(date) || emptyDay());
  const saving = repo.saveJournal(date, next);
  update({ journalVersion: state.journalVersion + 1 });
  await saving;
  recomputeSoon();
  return next;
}

export function openJournal(date = null, tab = 'tag') {
  update({ journalDate: date, journalTab: tab });
  navigate('logbuch');
}

export async function saveSettings(settings) {
  await state.repo.saveSettings(settings);
  applyTheme();
  recompute();
}

export async function patchSettings(path, value) {
  await saveSettings(setPath(state.repo.settings, path, value));
}

// ---------- Umwelt ----------

/** Lädt Wetter, Luft und Pollen für den gespeicherten Ort. */
export async function refreshContext({ quiet = false, pastDays = null } = {}) {
  const settings = state.repo.settings;
  const place = settings.context.place;
  if (!place) throw new Error('Kein Ort gewählt.');
  const last = state.repo.meta.lastContext;
  const days = pastDays ?? (last ? Math.min(92, Math.max(2, diffDays(dateKey(last), todayKey()) + 2)) : 92);
  if (!quiet) update({ busy: 'Lade Wetter und Luftqualität …' });
  update({ contextStatus: 'lädt' });
  try {
    const map = await fetchContext(place, days);
    await state.repo.saveContext(map);
    recompute();
    update({ contextStatus: null });
    return map.size;
  } catch (e) {
    update({ contextStatus: state.preview ? 'In der Vorschau sind externe Abfragen gesperrt.' : 'Wetterdaten gerade nicht erreichbar.' });
    throw e;
  } finally {
    if (!quiet) update({ busy: null });
  }
}

/** Standort holen (fragt beim ersten Mal nach Erlaubnis) und Umweltdaten laden. */
export async function useCurrentLocation({ prompt = true, refresh = true } = {}) {
  const settings = state.repo.settings;
  const perm = await permissionState();
  if (!prompt && perm !== 'granted') return false;
  const pos = await currentPosition();
  const prev = settings.context.place;
  const moved = !prev || prev.source !== 'gps' || distanceKm(prev, pos) > 25;
  // Großer Sprung ohne Zeitzonenwechsel: trotzdem nach einer Reise fragen
  const sprung = prev?.source === 'gps' ? ortsSprung(prev, pos) : null;
  if (sprung && !state.repo.meta.reise && !state.demo) await state.repo.patchMeta({ reise: { grund: 'ort', km: sprung.km, diffMin: 0, date: todayKey(), at: Date.now() } });
  const place = moved ? { ...pos, source: 'gps', since: todayKey() } : { ...prev, ...pos };
  await saveSettings(setPath(setPath(setPath(settings, 'context.place', place), 'context.enabled', true), 'context.auto', true));
  if (!refresh) return true;
  const firstTime = !state.repo.meta.lastContext;
  await refreshContext({ quiet: true, pastDays: firstTime ? 92 : moved ? 2 : null }).catch(() => {});
  return true;
}

// ---------- Beim Öffnen und beim Zurückkehren in die App ----------

let resumeAn = false;
/**
 * Was bei jedem Öffnen passiert: Zeitzone prüfen (Reise?), Standort und Wetter, Apple Health.
 * Kehrt man in die App zurück, läuft dasselbe noch einmal – gedrosselt in den Funktionen selbst.
 */
export function beimOeffnen() {
  pruefeZeitzone().catch(() => {});
  autoContext();
  autoHealth();
  if (!resumeAn && typeof document !== 'undefined') {
    resumeAn = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.repo && !state.demo) {
        pruefeZeitzone().catch(() => {});
        autoContext();
        autoHealth();
      }
    });
  }
}

// ---------- Apple Health direkt (nur in der App) ----------

export const healthZustand = () => state.repo?.meta?.health || {};

/** Mit Health verbinden: Freigabe erbitten, dann gleich abgleichen. */
export async function connectHealth() {
  await platform().health.verbinden();
  await state.repo.patchMeta({ health: { ...healthZustand(), verbunden: true, auto: true, gefragt: true } });
  return syncHealth();
}

export async function syncHealth({ quiet = false } = {}) {
  if (state.healthBusy) return null;
  const p = platform();
  if (p.caps.health.weg !== 'healthkit') throw new Error('Apple Health direkt geht nur in der App.');
  update({ healthBusy: true, ...(quiet ? {} : { busy: 'Lese Apple Health …' }) });
  try {
    const adapter = await p.health.verbinden();
    const { zustand, zusammenfassung } = await healthAbgleich({
      adapter,
      zustand: healthZustand(),
      speichern: (samples, workouts) => state.repo.addSamples(samples, workouts),
      onFortschritt: quiet ? undefined : (ratio) => update({ progress: { ratio } }),
    });
    await state.repo.patchMeta({ health: { ...zustand, letzte: zusammenfassung } });
    const summary = { kind: 'health', parsed: zusammenfassung.gelesen, added: zusammenfassung.neu, workouts: zusammenfassung.trainings, byType: zusammenfassung.jeTyp, quellen: Object.keys(zusammenfassung.quellen), at: Date.now() };
    await state.repo.finishImport(summary);
    update({ lastImport: summary });
    recompute();
    return zusammenfassung;
  } finally {
    update({ healthBusy: false, ...(quiet ? {} : { busy: null, progress: null }) });
  }
}

export async function setHealth(patch) {
  await state.repo.patchMeta({ health: { ...healthZustand(), ...patch } });
  update({ version: state.version + 1 });
}

/** Still im Hintergrund, höchstens alle 15 Minuten. */
export function autoHealth() {
  try {
    if (!state.repo || state.demo || state.preview) return;
    if (platform().caps.health.weg !== 'healthkit') return;
    if (!autoFaellig(healthZustand())) return;
    syncHealth({ quiet: true }).catch(() => {});
  } catch {
    // Health ist ein Zusatz
  }
}

// ---------- Reise und Jetlag ----------

/** Zeitzone mit dem letzten Stand vergleichen; bei einem Wechsel eine Reisefrage vormerken. */
export async function pruefeZeitzone(jetzt = new Date()) {
  const repo = state.repo;
  if (!repo || state.demo) return null;
  const neu = { ...zeitzoneJetzt(jetzt), at: jetzt.getTime() };
  const alt = repo.meta.tz;
  const w = zonenWechsel(alt, neu);
  const patch = { tz: neu };
  if (w && !repo.meta.reise) patch.reise = { ...w, grund: 'zeitzone', date: todayKey(), at: jetzt.getTime() };
  if (!alt || alt.zone !== neu.zone || alt.offsetMin !== neu.offsetMin || patch.reise) {
    await repo.patchMeta(patch);
    if (patch.reise) update({ version: state.version + 1 });
  }
  return patch.reise || null;
}

/**
 * Antwort auf die Reisefrage. Bei „ja“ steht der Tag als Reisetag im Abendcheck (A12) und
 * zählt nicht zur Baseline; die Zeitverschiebung als S11, das Jetlag-Gefühl (0–2) als JL.
 * Der Abendcheck selbst bleibt offen – die Antworten werden nur ergänzt.
 */
export async function answerTravel(reise, jetlag = null) {
  const repo = state.repo;
  const r = repo.meta.reise;
  if (!r) return;
  if (reise) {
    const date = r.date || todayKey();
    const prev = repo.survey.get(date) || { a: {}, ts: {}, backfilled: {} };
    const a12 = Array.isArray(prev.a.A12) ? prev.a.A12.filter((x) => x !== 'keines') : [];
    if (!a12.includes('reise')) a12.push('reise');
    const a = { ...prev.a, A12: a12 };
    if (r.diffMin) a.S11 = verschiebungsKlasse(r.diffMin);
    if (jetlag != null) a.JL = jetlag;
    await repo.saveSurvey(date, { ...prev, a });
  }
  await repo.patchMeta({ reise: null, reiseLetzte: { ...r, antwort: reise, jetlag } });
  recompute();
}

/** Beim Start: Standort im Hintergrund prüfen und Umweltdaten aktualisieren. */
export async function autoContext() {
  try {
    const s = state.repo?.settings;
    if (!s?.context?.enabled) return;
    const last = state.repo.meta.lastContext || 0;
    if (s.context.auto) await useCurrentLocation({ prompt: false }).catch(() => {});
    if (Date.now() - (state.repo.meta.lastContext || last) > 3 * 3600000 && s.context.place) await refreshContext({ quiet: true }).catch(() => {});
  } catch {
    // still bleiben: Umweltdaten sind ein Zusatz
  }
}

// ---------- Analyse und Navigation ----------

export async function runInsights(force = false) {
  if (state.insightsBusy) return;
  if (!force && state.insights && state.insightsVersion === state.version) return;
  const version = state.version;
  update({ insightsBusy: true, insightsProgress: 0 });
  try {
    const res = state.results;
    const insights = await computeInsights({
      dates: res.dates,
      days: res.days,
      survey: state.repo.survey,
      journal: state.repo.journal,
      settings: state.repo.settings,
      onProgress: (p) => update({ insightsProgress: p }),
    });
    update({ insights, insightsVersion: version });
  } catch (e) {
    console.error(e);
    toast('Analyse fehlgeschlagen', 'error');
  } finally {
    update({ insightsBusy: false });
  }
}

export function shiftDate(n) {
  const next = addDays(state.date, n);
  const first = firstDataDay();
  if (next > state.today || (first && next < first)) return;
  update({ date: next });
}

let entryDay = { repo: null, n: -1, day: null };

function minKey(keys) {
  let min = null;
  for (const k of keys) if (min === null || k < min) min = k;
  return min;
}

/** Erster Tag mit eigenen Eingaben (Check-in oder Logbuch); davor gab es das Konto noch nicht. */
export function firstEntryDay() {
  const repo = state.repo;
  if (!repo) return null;
  // Der früheste Tag ändert sich nur, wenn ein Tag dazukommt oder wegfällt
  const n = repo.survey.size + repo.journal.size;
  if (entryDay.repo === repo && entryDay.n === n) return entryDay.day;
  const a = minKey(repo.survey.keys());
  const b = minKey(repo.journal.keys());
  const day = !a || (b && b < a) ? b || a : a;
  entryDay = { repo, n, day };
  return day;
}

/** Noch offene Checks im Nachtragefenster, der neueste zuerst. */
export function openChecks() {
  const repo = state.repo;
  if (!repo) return [];
  // Ohne jede Eingabe fängt das Konto heute an; sonst gäbe es sofort Nachträge aus der Zeit davor
  return pendingChecks(repo.survey, { settings: repo.settings, today: state.today, since: firstEntryDay() || state.today });
}

/** Frühester Tag, den die App zeigen kann: Messwerte oder eigene Eingaben. */
export function firstDataDay() {
  const d = state.results.dates[0] || null;
  const e = firstEntryDay();
  return !d || (e && e < d) ? e || d : d;
}

/** Zwischen Tagesansicht und Monatskalender auf „Heute“ umschalten. */
export function setHomeView(view) {
  const month = view === 'month';
  merkeHoehe();
  update({ homeView: month ? 'month' : 'day', calMonth: month ? monthOf(state.date) : state.calMonth });
  stelleHoeheWieder();
  ansichtSpeichern();
}

/** Im Kalender einen Monat vor oder zurück. */
export function shiftCalMonth(n) {
  update({ calMonth: shiftMonth(state.calMonth || monthOf(state.date), n) });
}

/** Einen Tag aus dem Kalender öffnen. */
export function openDay(date) {
  update({ date, homeView: 'day', calMonth: monthOf(date) });
  window.scrollTo?.(0, 0);
}

// Wohin der Fokus nach dem Schließen des Check-in-Blatts zurückkehrt (der Knopf, der es geöffnet hat)
let checkOpener = null;

/** Öffnet den Check-in als Blatt über dem aktuellen Reiter; ohne Angaben den Check, der gerade dran ist. */
export function openCheck(slot = null, date = null) {
  checkOpener = safe(() => document.activeElement);
  update({ checkSlot: slot, checkDate: date, checkOpen: true, info: null });
}

/** Der Knopf, der das Blatt geöffnet hat; nur einmal abrufbar. */
export function takeCheckOpener() {
  const el = checkOpener;
  checkOpener = null;
  return el;
}

export function closeCheck() {
  update({ checkOpen: false, checkSlot: null, checkDate: null });
}

export { accounts };
