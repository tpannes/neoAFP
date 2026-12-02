/**
 * Theme preference (FR-095): "light" or "dark" chosen with the theme button is kept across
 * sessions; without a stored value (or with an invalid one) neoAFP follows the system setting.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};
const { loadPrefs, savePrefs } = await import('../../src/viewer/prefs.js');

test('theme: null by default, light or dark when stored, anything else ignored', () => {
  store.clear();
  assert.equal(loadPrefs().theme, null);
  savePrefs({ theme: 'dark' });
  assert.equal(loadPrefs().theme, 'dark');
  assert.equal(JSON.parse(store.get('neoafp.prefs')).theme, 'dark');
  savePrefs({ theme: 'light' });
  assert.equal(loadPrefs().theme, 'light');
  store.set('neoafp.prefs', JSON.stringify({ theme: 'blue' }));
  assert.equal(loadPrefs().theme, null);
  savePrefs({ theme: null });
  assert.equal(loadPrefs().theme, null);
});
