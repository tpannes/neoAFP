/**
 * Standard OCA colors (IPDS Table 41, PTOCA, GOCA, BCOCA, MO:DCA "Color Resources"): table RGB
 * values, X'FF01'–X'FF06' as X'0001'–X'0006', defaults black, X'FF08' color of medium; GOCA Set
 * Color prefixes X'FF'; highlight colors are black at their coverage.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NAMED_COLORS, COLOR_OF_MEDIUM, extendedColor } from '../../src/lib/ptoca/ptoca.js';
import { ocaColorSpec } from '../../src/lib/render/color-spec.js';

test('table values and aliases', () => {
  assert.equal(NAMED_COLORS[0x0009], '#0000aa');
  assert.equal(NAMED_COLORS[0x000b], '#aa00aa');
  assert.equal(NAMED_COLORS[0x000c], '#009200');
  assert.equal(NAMED_COLORS[0x000d], '#0092aa');
  assert.equal(NAMED_COLORS[0x000e], '#c4a020');
  assert.equal(NAMED_COLORS[0x000f], '#838383');
  assert.equal(NAMED_COLORS[0x0010], '#903000');
  for (let v = 1; v <= 6; v++) assert.equal(NAMED_COLORS[0xff00 | v], NAMED_COLORS[v]);
  for (const v of [0x0000, 0xff00, 0xff07, 0xffff]) assert.equal(NAMED_COLORS[v], '#000000');
  assert.equal(NAMED_COLORS[0xff08], COLOR_OF_MEDIUM);
  assert.equal(ocaColorSpec(0xff08).value, 'Color of medium');
});

test('highlight colors are black at their coverage and shading', () => {
  const hl = (size2, size3, ...value) => Uint8Array.of(0, 0x06, 0, 0, 0, 0, 0x10, size2, size3, 0, ...value);
  assert.equal(extendedColor(hl(0, 0, 0x00, 0x02)), '#000000');
  assert.equal(extendedColor(hl(8, 0, 0x00, 0x02, 50)), '#808080');
  assert.equal(extendedColor(hl(8, 8, 0x00, 0x00, 20, 30)), '#808080');
});
