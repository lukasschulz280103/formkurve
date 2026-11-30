import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHANGELOG } from '../js/ui/changelog.js';
import { APP_VERSION } from '../js/version.js';

test('Versionshistorie: neuester Eintrag passt zur Version, alle haben Inhalt', () => {
  assert.equal(CHANGELOG[0].v, APP_VERSION);
  for (const e of CHANGELOG) {
    assert.ok(e.v && e.items.length > 0 && e.items.every((t) => typeof t === 'string' && t.length > 5), e.v);
  }
  assert.equal(new Set(CHANGELOG.map((e) => e.v)).size, CHANGELOG.length, 'keine doppelten Versionen');
});
