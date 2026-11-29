/**
 * Vertical writing with TrueType/OpenType fonts (T403): at character rotation 90° and 270° the
 * character increment is the vmtx advance height, else one em; the horizontal escapement goes
 * with the run so the viewer can center the character on the baseline. Uses a tiny synthetic font
 * (glyph 1 = "A", advance width 600, advance height 800, 1000 units per em).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FontManager } from '../../src/lib/render/fonts.js';
import { readFontMetrics } from '../../src/lib/foca/opentype.js';
import { fontLinks } from '../../src/lib/modca/structures.js';

/**
 * Builds a minimal sfnt with head, hhea, hmtx, cmap (format 4) and, optionally, vhea and vmtx.
 * @param {boolean} vertical Whether to include vertical metrics.
 * @param {number} [ch] The one character the font has (glyph 1).
 * @param {number} [width] Its advance width.
 * @returns {Uint8Array} Font bytes.
 */
function font(vertical, ch = 65, width = 600) {
  const be = (n, v) => Array.from({ length: n }, (_, i) => (v >>> (8 * (n - 1 - i))) & 0xff);
  const head = [...Array(18).fill(0), ...be(2, 1000), ...Array(34).fill(0)];
  const hhea = (count) => [...be(4, 0x10000), ...be(2, 800), ...be(2, 0x10000 - 200), ...Array(26).fill(0), ...be(2, count)];
  const hmtx = [...be(2, 500), ...be(2, 0), ...be(2, width), ...be(2, 0)];
  // cmap format 4: one segment 'A'–'A' (delta 1 − 65), then the end segment.
  const sub = [...be(2, 4), ...be(2, 32), ...be(2, 0), ...be(2, 4), ...be(2, 4), ...be(2, 1), ...be(2, 0),
    ...be(2, ch), ...be(2, 0xffff), ...be(2, 0), ...be(2, ch), ...be(2, 0xffff), ...be(2, (1 - ch) & 0xffff), ...be(2, 1), ...be(2, 0), ...be(2, 0)];
  const cmap = [...be(2, 0), ...be(2, 1), ...be(2, 3), ...be(2, 1), ...be(4, 12), ...sub];
  // Two empty TrueType glyphs (glyf, loca, maxp), enough for the outline reader of glyph runs.
  const tables = [['cmap', cmap], ['glyf', [0, 0]], ['head', head], ['hhea', hhea(2)], ['hmtx', hmtx], ['loca', [0, 0, 0, 0, 0, 0]], ['maxp', [...be(4, 0x5000), ...be(2, 2)]]];
  if (vertical) tables.push(['vhea', hhea(2)], ['vmtx', [...be(2, 1000), ...be(2, 0), ...be(2, 800), ...be(2, 0)]]);
  const out = [...be(4, 0x10000), ...be(2, tables.length), ...Array(6).fill(0)];
  let at = 12 + 16 * tables.length;
  const data = [];
  for (const [tag, body] of tables) {
    out.push(...[...tag].map((c) => c.charCodeAt(0)), ...be(4, 0), ...be(4, at), ...be(4, body.length));
    data.push(...body);
    at += body.length;
  }
  return Uint8Array.from([...out, ...data]);
}

/**
 * Resolves the font with a character rotation and returns the glyph for "A" (UTF-16BE code 0x41).
 * @param {Uint8Array} bytes Font bytes.
 * @param {number} rotation Character rotation.
 * @returns {Promise<{handle: object, glyph: object}>} Handle and glyph.
 */
async function glyphA(bytes, rotation) {
  const entry = { id: 'f:-1', fileId: 'f', beginRow: -1, fontIndex: 0 };
  const fm = new FontManager({
    catalog: { lookup: async () => entry }, getFile: () => ({ byteSource: { read: async () => bytes }, size: bytes.length }),
    resourceCache: new Map(), handles: new Map(), documentFileId: 'doc', resolution: null, report: () => {},
  });
  const handle = await fm.resolve({ dataObject: { name: 'TEST', height: 1000 }, rotation });
  return { handle, glyph: handle.glyph(0x41) };
}

test('vmtx gives the vertical advance; the horizontal one stays for upright text', async () => {
  assert.equal(readFontMetrics(font(true)).verticalAdvance(1), 800);
  assert.equal(readFontMetrics(font(false)).verticalAdvance, null);
  const upright = await glyphA(font(true), 0);
  assert.deepEqual([upright.glyph.advance, upright.glyph.width], [600, undefined]);
  const down = await glyphA(font(true), 270);
  assert.deepEqual([down.glyph.advance, down.glyph.width], [800, 600]);
  assert.deepEqual([down.handle.descriptor.ascender, down.handle.descriptor.descender], [800, -200]);
});

test('without vmtx the vertical advance is one em', async () => {
  const { glyph } = await glyphA(font(false), 90);
  assert.deepEqual([glyph.advance, glyph.width], [1000, 600]);
});

test('font linking: the BRS links fonts to their base; missing characters come from them', async () => {
  // BRS: name, reserved, CGCSGID UTF-16BE, FQN X'01' base "B", FQN X'7E' linked "L".
  const fqn = (type, name) => [4 + 2 * name.length, 0x02, type, 0x00, ...[...name].flatMap((c) => [0, c.charCodeAt(0)])];
  const brs = Uint8Array.from([...Array(10).fill(0x40), 0x06, 0x01, 0x00, 0x00, 0x04, 0xb0, ...fqn(0x01, 'B'), ...fqn(0x7e, 'L')]);
  assert.deepEqual([...fontLinks(brs)], [['B', ['L']]]);
  const fonts = { B: { id: 'b:1', fileId: 'b', beginRow: -1, bytes: font(false, 65, 600), links: new Map([['B', ['L', 'GONE']]]) },
    L: { id: 'l:1', fileId: 'l', beginRow: -1, bytes: font(false, 66, 900) } };
  const missing = [];
  const fm = new FontManager({
    catalog: { lookup: async (type, name) => fonts[name] ?? null }, getFile: (id) => {
      const f = Object.values(fonts).find((x) => x.fileId === id);
      return { byteSource: { read: async () => f.bytes }, size: f.bytes.length };
    },
    resourceCache: new Map(), handles: new Map(), documentFileId: 'doc', resolution: null, report: (d) => missing.push(d.params?.name),
  });
  const handle = await fm.resolve({ dataObject: { name: 'B', height: 1000 } });
  assert.deepEqual([handle.glyph(0x41).advance, handle.glyph(0x42).advance], [600, 900]);
  assert.deepEqual(handle.descriptor.linked, ['l:1']);
  assert.ok(missing.includes('GONE'));
});

test('glyph runs with a character rotation get the escapements and the font metrics (T395)', async () => {
  const manager = new FontManager({
    catalog: { lookup: async () => ({ id: 'f:-1', fileId: 'f', beginRow: -1, fontIndex: 0 }) }, getFile: () => ({ byteSource: { read: async () => font(false) }, size: 1 }),
    resourceCache: new Map(), handles: new Map(), documentFileId: 'doc', resolution: null, report: () => {},
  });
  const tt = await manager.resolve({ dataObject: { name: 'TEST', height: 1000 }, rotation: 270 });
  const gf = await manager.glyphFont(tt, null);
  assert.deepEqual([gf.descriptor.charRotation, gf.descriptor.ascender, gf.descriptor.descender, gf.widthOf(1), gf.charOf(1)], [270, 800, -200, 600, 'A']);
});
