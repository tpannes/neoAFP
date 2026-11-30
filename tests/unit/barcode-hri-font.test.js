/**
 * Bar code HRI font (T420, external review B4): BSD byte 14 names the local font of the
 * human-readable interpretation (X'FF' = device font); with a mapped font the HRI uses its
 * glyphs, advances and size, otherwise the monospaced substitute stays.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBsd, hriRun } from '../../src/lib/bcoca/bcoca.js';

const BSD = '0000384038400100010000000100010008ffffffffffff';

test('BSD byte 14 is the HRI font; X\'FF\' is the device font', () => {
  const d = Buffer.from(BSD, 'hex');
  assert.equal(readBsd(d).hriFont, 1);
  d[14] = 0xff;
  assert.equal(readBsd(d).hriFont, null);
});

test('the HRI is set in the mapped font, else in the substitute', () => {
  // A font whose code for each digit is its EBCDIC code (X'F0' + digit), 100 units wide each.
  const handle = {
    descriptor: { kind: 'outline', size: 200, name: 'FONT1', ref: 'font1' },
    encode: (ch) => (/\d/.test(ch) ? 0xf0 + Number(ch) : null),
    glyph: (code) => ({ id: `G${code.toString(16)}`, advance: 100 }),
  };
  const run = hriRun('123', 120, { hriHandle: handle });
  assert.deepEqual([run.font.name, run.ids, run.dx, run.width, run.size], ['FONT1', ['Gf1', 'Gf2', 'Gf3'], [0, 100, 200], 300, 200]);
  // A character the font cannot encode: the substitute for the whole text.
  const fallback = hriRun('12A', 120, { hriHandle: handle });
  assert.deepEqual([fallback.font.family, fallback.width], ['monospace', 3 * 0.6 * 120]);
  assert.equal(hriRun('12', 120, {}).font.family, 'monospace');
});
