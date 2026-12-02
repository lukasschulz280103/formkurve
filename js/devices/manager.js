// Mehrere Geräte gleichzeitig: eine Liste gekoppelter Geräte (im Gerätespeicher, kein Abgleich)
// und je Gerät eine eigene Verbindung. Ein Pulsgurt, eine Uhr und der Helio Strap können
// so zugleich verbunden sein; jedes schreibt unter seinem eigenen Namen als Quelle.
//
// Gerätearten:
//   helio   Amazfit Helio Strap/Ring über das Zepp-OS-Protokoll (Schlüssel nötig)
//   puls    alles mit dem Standard-Pulsdienst: Pulsgurte, Garmin mit „Herzfrequenz übertragen“,
//           Apple Watch über eine Übertragungs-App, Polar, Wahoo, Whoop, Coros
//   health  Apple Watch (oder eine andere Quelle) aus Apple Health – nur in der App
//   fit     Garmin, Coros, Wahoo, Suunto: Dateien im FIT-Format, keine Verbindung
import { Recording, sdnn } from './ble.js';
import { parseAuthKey } from './zepp/protocol.js';
import { syncHelio } from './zepp/sync.js';

export const KV_GERAETE = 'geraete';
const KV_ALT_HELIO = 'zepp-helio';

export const ARTEN = {
  helio: { label: 'Amazfit Helio', kurz: 'Zepp-Protokoll', verbindung: true, verlauf: true, live: true },
  puls: { label: 'Pulssensor oder Uhr', kurz: 'Puls live', verbindung: true, verlauf: false, live: true },
  health: { label: 'Über Apple Health', kurz: 'HealthKit', verbindung: false, verlauf: true, live: false },
  fit: { label: 'FIT-Dateien', kurz: 'Dateien', verbindung: false, verlauf: false, live: false },
};

const neueId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * Die Geräteverwaltung. `repo` braucht getKv/putKv/delKv/addSamples, `plattform` ist
 * platform() aus js/platform/index.js. `onChange` meldet jede Änderung an die Oberfläche.
 */
export class GeraeteManager {
  constructor({ repo, plattform, onChange = () => {}, onDaten = () => {} }) {
    this.repo = repo;
    this.p = plattform;
    this.onChange = onChange;
    this.onDaten = onDaten;
    this.liste = [];
    this.live = new Map(); // id → { status, bpm, akku, kontakt, hrv, fehler, fort, aufnahme }
    this.verb = new Map(); // id → { trennen(), session? }
    this.aufnahmen = new Map(); // id → Recording
  }

  async laden() {
    let liste = (await this.repo.getKv(KV_GERAETE).catch(() => null)) || null;
    if (!liste) {
      liste = [];
      // Übernahme aus 0.26: ein einzelner Helio Strap unter eigenem Schlüssel
      const alt = await this.repo.getKv(KV_ALT_HELIO).catch(() => null);
      if (alt?.key) {
        liste.push({ id: neueId(), art: 'helio', name: alt.name || 'Amazfit Helio Strap', key: alt.key, deviceId: alt.deviceId || null, cursor: alt.cursor || {}, zuletzt: alt.zuletzt || null, loeschen: Boolean(alt.loeschen), seit: Date.now() });
        await this.repo.delKv(KV_ALT_HELIO).catch(() => {});
      }
      await this.repo.putKv(KV_GERAETE, liste);
    }
    this.liste = liste;
    this.#melden();
    return liste;
  }

  async #speichern() {
    await this.repo.putKv(KV_GERAETE, this.liste);
    this.#melden();
  }

  #melden() {
    this.onChange(this.zustand());
  }

  zustand() {
    return this.liste.map((g) => ({ ...g, key: g.key ? '•' : null, ...(this.live.get(g.id) || { status: 'getrennt' }) }));
  }

  #setLive(id, patch) {
    this.live.set(id, { ...(this.live.get(id) || { status: 'getrennt' }), ...patch });
    this.#melden();
  }

  geraet(id) {
    return this.liste.find((g) => g.id === id) || null;
  }

  async aendern(id, patch) {
    const g = this.geraet(id);
    if (!g) return;
    Object.assign(g, patch);
    await this.#speichern();
  }

  /** Neues Gerät in die Liste; bei Verbindungsgeräten wird gleich verbunden (Auswahldialog). */
  async hinzufuegen(art, daten = {}) {
    if (!ARTEN[art]) throw new Error('Unbekannte Geräteart');
    if (art === 'helio' && !parseAuthKey(daten.key)) throw new Error('Der Schlüssel hat 32 Hex-Zeichen (0–9, a–f), optional mit 0x davor');
    const g = {
      id: neueId(),
      art,
      name: daten.name || ARTEN[art].label,
      key: art === 'helio' ? String(daten.key).trim().replace(/^0x/i, '').toLowerCase() : undefined,
      quelle: daten.quelle || null,
      deviceId: null,
      cursor: {},
      zuletzt: null,
      loeschen: false,
      seit: Date.now(),
    };
    this.liste.push(g);
    await this.#speichern();
    if (ARTEN[art].verbindung) {
      try {
        await this.verbinden(g.id);
      } catch (e) {
        // Auswahl abgebrochen: das Gerät wieder entfernen, sonst bleibt eine leere Zeile
        if (e?.name === 'NotFoundError') {
          await this.entfernen(g.id);
          return null;
        }
        throw e;
      }
    }
    return g.id;
  }

  async entfernen(id) {
    await this.trennen(id).catch(() => {});
    this.liste = this.liste.filter((g) => g.id !== id);
    this.live.delete(id);
    await this.#speichern();
  }

  // --- Verbindung --------------------------------------------------------------------

  async verbinden(id) {
    const g = this.geraet(id);
    if (!g) return;
    if (this.verb.has(id)) return;
    this.#setLive(id, { status: 'verbinde', fehler: null });
    const weg = () => {
      this.verb.delete(id);
      const lauf = this.aufnahmen.get(id);
      this.#setLive(id, { status: 'getrennt', bpm: null, fehler: lauf ? 'Verbindung verloren – die Aufnahme bis hier bleibt' : null });
      if (lauf) this.aufnahmeStopp(id).catch(() => {});
    };
    try {
      if (g.art === 'helio') {
        const r = await this.p.zepp.verbinden({ authKey: parseAuthKey(g.key), deviceId: g.deviceId, onDisconnect: weg });
        this.verb.set(id, { session: r.session, trennen: () => r.session.trennen() });
        g.deviceId = r.deviceId || g.deviceId;
        if (r.name) g.name = r.name;
        await this.#speichern();
        this.#setLive(id, { status: 'verbunden', akku: r.akku?.prozent ?? null });
      } else if (g.art === 'puls') {
        const c = await this.p.bluetooth.connect({
          deviceId: g.deviceId,
          onHeartRate: (m) => this.#puls(id, m),
          onBattery: (v) => this.#setLive(id, { akku: v }),
          onDisconnect: weg,
        });
        this.verb.set(id, { trennen: () => c.trennen() });
        g.deviceId = c.id || g.deviceId;
        if (c.name && (!g.name || g.name === ARTEN.puls.label)) g.name = c.name;
        await this.#speichern();
        this.#setLive(id, { status: 'verbunden' });
      } else {
        throw new Error('Diese Geräteart verbindet sich nicht');
      }
    } catch (e) {
      this.verb.delete(id);
      this.#setLive(id, { status: 'getrennt', fehler: e?.name === 'NotFoundError' ? null : e.message });
      throw e;
    }
  }

  #puls(id, m) {
    const rec = this.aufnahmen.get(id);
    const patch = { bpm: m.bpm };
    if (m.kontakt != null) patch.kontakt = m.kontakt;
    if (rec) {
      rec.addHeartRate(m);
      const s = rec.summary();
      patch.aufnahme = s;
      if (s.sdnn) patch.hrv = s.sdnn;
    } else if (m.rr?.length) {
      const v = sdnn(m.rr);
      if (v.sdnn) patch.hrv = v.sdnn;
    }
    this.#setLive(id, patch);
  }

  async trennen(id) {
    if (this.aufnahmen.has(id)) await this.aufnahmeStopp(id).catch(() => {});
    const v = this.verb.get(id);
    this.verb.delete(id);
    await v?.trennen?.();
    this.#setLive(id, { status: 'getrennt', bpm: null });
  }

  async alleTrennen() {
    for (const id of [...this.verb.keys()]) await this.trennen(id).catch(() => {});
  }

  verbundene() {
    return [...this.verb.keys()];
  }

  // --- Puls live beim Helio (Standardgeräte senden von selbst) ------------------------

  async liveUmschalten(id) {
    const v = this.verb.get(id);
    if (!v?.session) return;
    const l = this.live.get(id) || {};
    if (l.liveAn) {
      await v.session.pulsStopp();
      this.#setLive(id, { liveAn: false, bpm: null });
    } else {
      await v.session.pulsStart((m) => this.#puls(id, m));
      this.#setLive(id, { liveAn: true });
    }
  }

  // --- Aufnahme (Puls → Messwerte, auf Wunsch als Training) --------------------------

  aufnahmeStart(id) {
    const g = this.geraet(id);
    this.aufnahmen.set(id, new Recording({ quelle: g?.name || 'Bluetooth' }));
    this.#setLive(id, { aufnahme: { n: 0, dauerMin: 0 } });
  }

  async aufnahmeStopp(id, { alsTraining = false, sport = 'andere' } = {}) {
    const rec = this.aufnahmen.get(id);
    this.aufnahmen.delete(id);
    this.#setLive(id, { aufnahme: null });
    if (!rec) return null;
    const { samples, workouts, summary } = rec.toSamples({ alsTraining, sport });
    if (samples.length) {
      await this.repo.addSamples(samples, workouts);
      this.onDaten();
    }
    return summary;
  }

  // --- Verlauf holen -------------------------------------------------------------------

  async holen(id) {
    const g = this.geraet(id);
    if (!g) return null;
    this.#setLive(id, { holt: true, fort: {}, fehler: null });
    try {
      if (g.art === 'helio') {
        const v = this.verb.get(id);
        if (!v?.session) throw new Error('Erst verbinden');
        let gesamt = 0;
        const { zustand, ergebnis } = await syncHelio(v.session, {
          zustand: { cursor: g.cursor || {} },
          loeschen: Boolean(g.loeschen),
          speichern: async (samples) => {
            gesamt += samples.length;
            await this.repo.addSamples(samples, []);
          },
          onFortschritt: (x) => this.#setLive(id, { fort: { ...(this.live.get(id)?.fort || {}), [x.typ]: x } }),
        });
        g.cursor = zustand.cursor;
        g.zuletzt = zustand.zuletzt;
        await this.#speichern();
        this.onDaten();
        return { werte: gesamt, fehler: ergebnis.filter((e) => !e.ok).length };
      }
      if (g.art === 'health') {
        const von = new Date(g.zuletzt ? g.zuletzt - 2 * 86400000 : Date.now() - 30 * 86400000).toISOString();
        const r = await this.p.health.read({ von });
        const passt = (src) => !g.quelle || String(src || '').toLowerCase().includes(String(g.quelle).toLowerCase());
        const samples = r.samples.filter((s) => passt(s.src));
        const workouts = r.workouts.filter((w) => passt(w.src));
        if (samples.length || workouts.length) await this.repo.addSamples(samples, workouts);
        g.zuletzt = Date.now();
        await this.#speichern();
        this.onDaten();
        return { werte: samples.length, trainings: workouts.length };
      }
      throw new Error('Für diese Geräteart gibt es keinen Verlauf zum Holen');
    } catch (e) {
      this.#setLive(id, { fehler: e.message });
      throw e;
    } finally {
      this.#setLive(id, { holt: false });
    }
  }

  /** Alle verbundenen Geräte mit Verlauf nacheinander abholen (Bluetooth verträgt Gleichzeitiges schlecht). */
  async alleHolen() {
    const out = [];
    for (const g of this.liste) {
      if (!ARTEN[g.art].verlauf) continue;
      if (ARTEN[g.art].verbindung && !this.verb.has(g.id)) continue;
      try {
        out.push({ id: g.id, ...(await this.holen(g.id)) });
      } catch (e) {
        out.push({ id: g.id, fehler: e.message });
      }
    }
    return out;
  }
}
