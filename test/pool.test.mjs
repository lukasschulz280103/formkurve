// Gemeinsames Lernen: was abgegeben wird, was zurückkommt, und dass nichts verrät, wer es war.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contribution, contributionSummary, poolModel, poolPrior, poolUsable, MIN_N, MIN_SOURCES, POOL_VERSION } from '../js/model/pool.js';
import { emptyModel, learn, learnNegative, predict, notSportScore } from '../js/model/detect.js';
import { SPORT } from '../js/model/sports.js';

/** Einen Lernstand bauen: n-mal dieselbe Art mit leicht schwankenden Werten. */
function gelernt(id, n, f) {
  let m = emptyModel();
  for (let i = 0; i < n; i++) m = learn(m, id, { hr: f.hr + (i % 3), dur: f.dur + (i % 5), spm: f.spm, hour: f.hour });
  return { sport: m };
}

test('Abgegeben wird nur, was genug Einträge hinter sich hat', () => {
  const knapp = gelernt('laufen', MIN_N - 1, { hr: 152, dur: 42, spm: 164, hour: 18.5 });
  assert.equal(contribution(knapp), null, 'zu wenige Einträge, kein Beitrag');
  const reicht = gelernt('laufen', MIN_N, { hr: 152, dur: 42, spm: 164, hour: 18.5 });
  const c = contribution(reicht);
  assert.ok(c);
  assert.equal(c.sports.length, 1);
  assert.equal(c.sports[0].id, 'laufen');
});

test('Im Beitrag stehen nur gerundete Zahlen – kein Datum, kein Gerät, kein Name', () => {
  let m = gelernt('kraft', 8, { hr: 127, dur: 63, spm: 22, hour: 18.7 });
  m.sport = learnNegative(m.sport, { hr: 113, dur: 24, spm: 97, hour: 8.3 });
  const c = contribution(m, { now: Date.UTC(2026, 10, 10, 16, 54) });
  const text = JSON.stringify(c);
  assert.equal(c.monat, '2026-11', 'nur der Monat, nicht der Tag');
  assert.ok(!/\d{4}-\d{2}-\d{2}/.test(text), 'kein volles Datum');
  for (const k of ['uid', 'device', 'deviceId', 'email', 'account']) assert.ok(!text.includes(k), `${k} darf nicht vorkommen`);
  // Stufen: Puls auf 5, Dauer auf 5, Tageszeit auf halbe Stunden
  const s = c.sports[0];
  assert.equal(s.hr % 5, 0, `hr ${s.hr}`);
  assert.equal(s.dur % 5, 0, `dur ${s.dur}`);
  assert.equal((s.hour * 2) % 1, 0, `hour ${s.hour}`);
  assert.equal(c.nicht[0].hr % 5, 0);
  const info = contributionSummary(c);
  assert.ok(info.zahlen > 0 && info.sports === 1 && info.nicht === 1);
});

test('Private Arten bleiben auf dem Gerät', () => {
  const privat = Object.values(SPORT).find((s) => s.private);
  assert.ok(privat, 'es gibt eine private Art');
  const m = gelernt(privat.id, 10, { hr: 110, dur: 25, spm: 10, hour: 23 });
  assert.equal(contribution(m), null, 'nichts abzugeben');
});

test('Eine Sportart kommt erst zurück, wenn genug Leute beigetragen haben', () => {
  const einer = [contribution(gelernt('laufen', 5, { hr: 150, dur: 40, spm: 160, hour: 18 }))];
  const wenig = poolModel(einer);
  assert.equal(Object.keys(wenig.byId).length, 0, 'ein Beitrag genügt nicht');
  assert.equal(wenig.verworfen, 1);

  const viele = [];
  for (let i = 0; i < MIN_SOURCES; i++) {
    viele.push(contribution(gelernt('laufen', 5, { hr: 148 + i, dur: 38 + i, spm: 158 + i, hour: 18 })));
  }
  const pool = poolModel(viele);
  assert.equal(pool.beitraege, MIN_SOURCES);
  assert.ok(poolUsable(pool));
  assert.equal(pool.byId.laufen.sources, MIN_SOURCES);
  assert.ok(pool.byId.laufen.hr > 140 && pool.byId.laufen.hr < 160);
});

test('Ein Ausreißer verschiebt den Durchschnitt nicht', () => {
  const list = [];
  for (let i = 0; i < 6; i++) list.push(contribution(gelernt('radfahren', 4, { hr: 130, dur: 60, spm: 5, hour: 17 })));
  list.push(contribution(gelernt('radfahren', 4, { hr: 195, dur: 400, spm: 5, hour: 3 })));
  const pool = poolModel(list);
  assert.ok(Math.abs(pool.byId.radfahren.hr - 130) <= 5, `Median bleibt bei 130, ist ${pool.byId.radfahren.hr}`);
  assert.ok(pool.byId.radfahren.dur <= 65);
});

test('Das Durchschnittsmodell verbessert die Schätzung, eigene Einträge bleiben stärker', () => {
  // Jemand fährt Rad mit ungewöhnlich niedrigem Puls – die Allgemeinheit weiß das
  const list = [];
  for (let i = 0; i < 8; i++) list.push(contribution(gelernt('radfahren', 6, { hr: 108, dur: 95, spm: 4, hour: 17 })));
  const pool = poolModel(list);
  const f = { hr: 108, dur: 95, spm: 4, hour: 17 };
  const ohne = predict(emptyModel(), f).findIndex((x) => x.id === 'radfahren');
  const mit = predict(emptyModel(), f, { pool }).findIndex((x) => x.id === 'radfahren');
  assert.ok(mit <= ohne, `mit Pool auf Platz ${mit + 1}, ohne auf ${ohne + 1}`);

  // Eigene Einträge schlagen den Durchschnitt
  let eigen = emptyModel();
  for (let i = 0; i < 10; i++) eigen = learn(eigen, 'kraft', f);
  assert.equal(predict(eigen, f, { pool })[0].id, 'kraft');
});

test('Fremde Gegenbeispiele wiegen weniger als eigene', () => {
  const list = [];
  for (let i = 0; i < 6; i++) {
    let m = emptyModel();
    // Ein Beitrag mit nur einer Ablehnung wird nicht abgegeben – also drei Muster
    for (const h of [8, 12.5, 17.5]) m = learnNegative(m, { hr: 110, dur: 20, spm: 95, hour: h });
    list.push(contribution({ sport: m }));
  }
  const pool = poolModel(list.filter(Boolean));
  const f = { hr: 110, dur: 20, spm: 95, hour: 8 };
  const nurFremd = notSportScore(emptyModel(), f, pool);
  let eigenM = emptyModel();
  for (let i = 0; i < 4; i++) eigenM = learnNegative(eigenM, f);
  const eigen = notSportScore(eigenM, f, pool);
  assert.ok(nurFremd > 0, 'fremde Muster helfen etwas');
  assert.ok(nurFremd <= 0.5, `aber nur zur Hälfte, ist ${nurFremd.toFixed(2)}`);
  assert.ok(eigen > nurFremd, 'eigene zählen mehr');
});

test('Beiträge einer falschen Version werden übergangen', () => {
  const gut = contribution(gelernt('laufen', 5, { hr: 150, dur: 40, spm: 160, hour: 18 }));
  const pool = poolModel([gut, { ...gut, v: POOL_VERSION + 1 }, null, {}]);
  assert.equal(pool.beitraege, 1);
});

// ---------- Abgeben und holen über Firebase ----------

test('Abgeben, holen, zurückziehen – und nichts Persönliches auf dem Server', async () => {
  const { createFakeFirebase } = await import('./fake-firebase.mjs');
  const { pushContribution, fetchPool, runPool, withdrawContribution } = await import('../js/sync/poolsync.js');
  const { createClient } = await import('../js/sync/firebase.js');
  const fb = createFakeFirebase();
  const client = createClient(fb.cfg, { fetchImpl: fb.fetch });
  const sess = await client.signUp('pool@example.org', 'gutes-passwort-1');
  const token = sess.idToken;

  // Fünf verschiedene Leute geben ab
  const ids = [];
  for (let i = 0; i < MIN_SOURCES; i++) {
    const c = contribution(gelernt('laufen', 5, { hr: 148 + i, dur: 40, spm: 160, hour: 18 }));
    ids.push(await pushContribution({ cfg: fb.cfg, token, client, c }));
  }
  assert.equal(new Set(ids).size, MIN_SOURCES, 'jede Abgabe bekommt eine eigene Zufallsnummer');
  const pool = await fetchPool({ cfg: fb.cfg, token, client });
  assert.equal(pool.beitraege, MIN_SOURCES);
  assert.ok(pool.byId.laufen, 'Laufen ist im Durchschnittsmodell');

  // Auf dem Server steht nichts Persönliches
  const zeilen = fb.dump().split('\n').filter((z) => z.includes('/pool/beitraege/'));
  assert.equal(zeilen.length, MIN_SOURCES);
  for (const z of zeilen) {
    assert.ok(!z.includes('users/'), 'Beiträge liegen außerhalb der Nutzerbereiche');
    for (const k of ['pool@example.org', 'deviceId', 'account', '2026-11-']) assert.ok(!z.includes(k), `${k} darf nicht im Beitrag stehen`);
  }

  // Eine zweite Abgabe derselben Person ersetzt die erste
  const c2 = contribution(gelernt('laufen', 6, { hr: 150, dur: 45, spm: 162, hour: 18.5 }));
  const neu = await pushContribution({ cfg: fb.cfg, token, client, c: c2, vorher: ids[0] });
  const nach = await fetchPool({ cfg: fb.cfg, token, client });
  assert.equal(nach.beitraege, MIN_SOURCES, 'nicht doppelt gezählt');
  assert.notEqual(neu, ids[0]);

  // runPool mit einem kleinen Scheinspeicher
  const kv = new Map();
  const repo = {
    settings: { pool: { share: true, use: true }, learned: gelernt('kraft', 4, { hr: 125, dur: 60, spm: 20, hour: 19 }) },
    getKv: async (k) => kv.get(k),
    putKv: async (k, v) => void kv.set(k, v),
  };
  const out = await runPool({ repo, cfg: fb.cfg, token, client });
  assert.equal(out.geteilt, true);
  assert.equal(out.geholt, true);
  assert.ok(kv.get('pool:model').beitraege >= MIN_SOURCES);
  // Nicht zweimal am Tag
  const nochmal = await runPool({ repo, cfg: fb.cfg, token, client });
  assert.equal(nochmal.zuFrueh, true);

  // Zurückziehen löscht den eigenen Beitrag
  assert.equal(await withdrawContribution({ repo, cfg: fb.cfg, token, client }), true);
  const danach = await fetchPool({ cfg: fb.cfg, token, client });
  assert.equal(danach.beitraege, MIN_SOURCES, 'der eigene ist weg');
  assert.equal(await withdrawContribution({ repo, cfg: fb.cfg, token, client }), false);
});

test('Ohne Zustimmung geht nichts ab', async () => {
  const { createFakeFirebase } = await import('./fake-firebase.mjs');
  const { runPool } = await import('../js/sync/poolsync.js');
  const { createClient } = await import('../js/sync/firebase.js');
  const fb = createFakeFirebase();
  const client = createClient(fb.cfg, { fetchImpl: fb.fetch });
  const token = (await client.signUp('still@example.org', 'gutes-passwort-1')).idToken;
  const kv = new Map();
  const repo = {
    settings: { pool: { share: false, use: true }, learned: gelernt('laufen', 9, { hr: 150, dur: 40, spm: 160, hour: 18 }) },
    getKv: async (k) => kv.get(k),
    putKv: async (k, v) => void kv.set(k, v),
  };
  const out = await runPool({ repo, cfg: fb.cfg, token, client });
  assert.equal(out.geteilt, false, 'nichts abgegeben');
  assert.equal(out.geholt, true, 'aber geholt');
  assert.ok(!fb.dump().includes('/pool/beitraege/'), 'kein Beitrag auf dem Server');
});
