/**
 * Glyph outlines by glyph ID (T395): TrueType simple glyphs (on- and off-curve points, quadratic
 * curves as cubic ones) and composite glyphs with an offset. CFF outlines were checked against
 * the browser's own rendering of system fonts (not shipped with the tests).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sfntOutlineReader } from '../../src/lib/foca/sfnt-outlines.js';

/**
 * Builds an sfnt with head, maxp, loca (short) and glyf: glyph 0 empty, glyph 1 a square with one
 * off-curve point, glyph 2 a composite of glyph 1 moved by (100, 50).
 * @returns {Uint8Array} Font bytes.
 */
function font() {
  const be = (n, v) => Array.from({ length: n }, (_, i) => (v >>> (8 * (n - 1 - i))) & 0xff);
  // Square (0,0) (100,0) [off (100,100)] (0,100): flags 1 = on-curve; x and y as 16-bit values.
  const simple = [...be(2, 1), ...be(2, 0), ...be(2, 0), ...be(2, 100), ...be(2, 100), ...be(2, 3), ...be(2, 0),
    1, 1, 0, 1, ...be(2, 0), ...be(2, 100), ...be(2, 0), ...be(2, 0x10000 - 100), ...be(2, 0), ...be(2, 0), ...be(2, 100), ...be(2, 0)];
  const composite = [...be(2, 0xffff), ...Array(8).fill(0), ...be(2, 0x0003), ...be(2, 1), ...be(2, 100), ...be(2, 50)];
  const glyf = [...simple, ...(simple.length % 2 ? [0] : []), ...composite];
  const off1 = simple.length + (simple.length % 2);
  const loca = [0, 0, off1, off1 + composite.length].flatMap((o) => be(2, o / 2));
  const head = [...Array(18).fill(0), ...be(2, 1000), ...Array(30).fill(0), ...be(2, 0), ...be(2, 0)];
  const maxp = [...be(4, 0x5000), ...be(2, 3)];
  const tables = [['glyf', glyf], ['head', head], ['loca', loca], ['maxp', maxp]];
  const out = [...be(4, 0x10000), ...be(2, tables.length), ...Array(6).fill(0)];
  let at = 12 + 16 * tables.length;
  const data = [];
  for (const [tag, body] of tables) {
    out.push(...[...tag].map((c) => c.charCodeAt(0)), ...be(4, 0), ...be(4, at), ...be(4, body.length));
    const padded = [...body, ...Array((4 - (body.length % 4)) % 4).fill(0)];
    data.push(...padded);
    at += padded.length;
  }
  return Uint8Array.from([...out, ...data]);
}

test('simple glyph: lines and a quadratic curve as a cubic one', () => {
  const r = sfntOutlineReader(font());
  assert.equal(r.unitsPerEm, 1000);
  assert.deepEqual(r.outline(0).path, []);
  const path = r.outline(1).path;
  assert.deepEqual(path[0], ['M', 0, 0]);
  assert.deepEqual(path[1], ['L', 100, 0]);
  // Quadratic (100,0) → off (100,100) → (0,100): control points at 2/3 towards the off point.
  assert.deepEqual(path[2].map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)), ['C', 100, 66.67, 66.67, 100, 0, 100]);
  assert.deepEqual(path.at(-1), ['Z']);
});

test('composite glyph: the component moved by its offset; unknown glyphs give an empty path', () => {
  const r = sfntOutlineReader(font());
  assert.deepEqual(r.outline(2).path.slice(0, 2), [['M', 100, 50], ['L', 200, 50]]);
  assert.deepEqual(r.outline(99).path, []);
});
