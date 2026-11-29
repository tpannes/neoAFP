/**
 * PTOCA glyph runs (T395): a GLC chain becomes a glyph run segment (glyph IDs, advances from the
 * chain's start, baseline offsets, the UCT's text) and moves the inline position by IADVNCE when it
 * ends; the code points of a UCT that ends the chain are not drawn as text; a stand-alone UCT is
 * drawn like TRN, prefix bytes included.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPtoca } from '../../src/lib/ptoca/ptoca.js';
import { bytes, uint } from '../helpers/afp-builder.js';
import { AMB, AMI } from '../helpers/fixture-text.js';

const FONT = {
  split: (b) => [...b].map((code) => ({ code })),
  glyph: (code) => ({ id: `g${code}`, unicode: String.fromCharCode(code), advance: 10, variableSpace: false }),
  baselineIncrement: 240,
};
const run = (...data) => runPtoca([bytes(AMB(500), AMI(100), ...data)], { k: 1, font: () => FONT, report: () => {} })
  .segments.filter((s) => s.type === 'text' && s.glyphs?.length).map((s) => ({ i: s.i, text: s.glyphs.map((g) => g.unicode).join('') }));

// Chained control sequences: length, type, data (no prefix).
const chained = (type, ...p) => { const d = bytes(...p); return bytes(d.length + 2, type, d); };
const glc = (advance) => bytes(0x2b, 0xd3, 10, 0x6d, uint(advance, 2), 0, 0, 0, 0, 0, 0);
const gir = chained(0x8b, uint(0, 2), uint(5, 2), uint(6, 2)); // reserved, then glyph IDs
const gar = (last) => chained(last ? 0x8c : 0x8d, uint(0, 2), uint(30, 2), uint(40, 2));
const uct = (n) => chained(0x6a, 0x01, 0x00, uint(n, 2), 0x00, 0x00, 0x20, 0x20, 0, 0, 0, 0, uint(0, 2));

test('the GLC chain advances by IADVNCE and its UCT is not drawn', () => {
  assert.deepEqual(run(glc(70), gir, gar(false), uct(2), 0x78, 0x79, 0x41), [{ i: 170, text: 'A' }]);
  assert.deepEqual(run(glc(70), gir, gar(true), 0x41), [{ i: 170, text: 'A' }]);
});

test('the chain becomes a glyph run: IDs, advances, offsets towards the i-axis, UCT text', () => {
  const gor = chained(0x8f, uint(0, 2), uint(0x10000 - 12, 2), uint(25, 2)); // reserved, then offsets
  const [seg] = runPtoca([bytes(AMB(500), AMI(100), glc(70), gir, gar(false), gor, uct(2), 0x78, 0x79)], { k: 1, font: () => FONT, report: () => {} })
    .segments.filter((s) => s.type === 'glyphRun');
  assert.deepEqual([seg.i, seg.b, seg.text], [100, 500, 'xy']);
  assert.deepEqual(seg.glyphs.map((g) => [g.id, g.di, g.db]), [[5, 30, 12], [6, 40, -25]]);
});

test('a stand-alone UCT is drawn like TRN, prefix bytes included', () => {
  const standalone = bytes(0x2b, 0xd3, 16, 0x6a, 0x01, 0x00, uint(3, 2), 0x00, 0x00, 0x20, 0x20, 0, 0, 0, 0, uint(0, 2));
  assert.deepEqual(run(standalone, 0x2b, 0xd3, 0x41), [{ i: 100, text: '+ÓA' }]);
});

test('encrypted text (ENC) shows the alternate text of SEA once per run of ENCs (T396)', () => {
  const sea = (...t) => bytes(0x2b, 0xd3, 6 + t.length, 0x9c, 0, 0, 0, 0, ...t);
  const enc = bytes(0x2b, 0xd3, 9, 0x98, 0, 0, 0, 0, 0xaa, 0xbb, 0xcc);
  const encEnc = bytes(0x2b, 0xd3, 9, 0x99, 0, 0, 0, 0, 0xaa, 0xbb, 0xcc, 9, 0x98, 0, 0, 0, 0, 0xdd, 0xee, 0xff);
  const reasons = [];
  const segs = (...data) => runPtoca([bytes(AMB(500), AMI(100), ...data)], { k: 1, font: () => FONT, report: (c, p) => reasons.push(p.reason) })
    .segments.filter((s) => s.glyphs?.length).map((s) => s.glyphs.map((g) => g.unicode).join(''));
  assert.deepEqual(segs(sea(0x58, 0x58), enc), ['XX']);
  assert.deepEqual(segs(sea(0x58), encEnc), ['X']);
  assert.deepEqual(segs(sea(0x58), sea(), enc), []);
  assert.ok(reasons.some((r) => /ENC/.test(r)));
});
