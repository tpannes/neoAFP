/**
 * AFPC TIFF Subset gaps (T361): planar data, Orientation, JPEG strips with JPEGTables, YCbCr
 * with subsampling, CIELab, and alpha as transparency only where asked for.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTiff } from '../../src/lib/objcontainer/tiff.js';

/**
 * Builds a little-endian TIFF; values longer than four bytes go after the IFD, the image data
 * last (StripOffsets point into it by `data` index).
 * @param {[number, number, number[]][]} entries Tag, type (3 short, 4 long, 7 undefined), values;
 *   StripOffsets and TileOffsets values are offsets into `data`.
 * @param {number[]} data Image data.
 * @returns {Uint8Array} TIFF bytes.
 */
function tiff(entries, data) {
  const size = { 3: 2, 4: 4, 7: 1 };
  const sorted = [...entries].sort((a, b) => a[0] - b[0]);
  const ifdSize = 2 + sorted.length * 12 + 4;
  let extraAt = 8 + ifdSize;
  const extras = [];
  for (const [, type, values] of sorted) {
    const n = values.length * size[type];
    if (n > 4) { extras.push(extraAt); extraAt += n + (n & 1); } else extras.push(null);
  }
  const dataAt = extraAt;
  const d = new Uint8Array(dataAt + data.length);
  const v = new DataView(d.buffer);
  d.set([0x49, 0x49, 42, 0]);
  v.setUint32(4, 8, true);
  v.setUint16(8, sorted.length, true);
  sorted.forEach(([tag, type, values], i) => {
    const e = 10 + i * 12;
    const vals = tag === 273 || tag === 324 ? values.map((x) => x + dataAt) : values;
    v.setUint16(e, tag, true);
    v.setUint16(e + 2, type, true);
    v.setUint32(e + 4, vals.length, true);
    const at = extras[i] ?? e + 8;
    if (extras[i] !== null) v.setUint32(e + 8, at, true);
    vals.forEach((x, k) => (type === 3 ? v.setUint16(at + 2 * k, x, true) : type === 4 ? v.setUint32(at + 4 * k, x, true) : (d[at + k] = x)));
  });
  d.set(data, dataAt);
  return d;
}
const base = (w, h, photometric, spp) => [[256, 3, [w]], [257, 3, [h]], [258, 3, Array(spp).fill(8)], [259, 3, [1]], [262, 3, [photometric]], [277, 3, [spp]], [278, 3, [h]]];
const pels = (rgba) => [...rgba].reduce((out, v, i) => (i % 4 === 0 ? [...out, [v]] : (out.at(-1).push(v), out)), []);

test('planar RGB: one strip per component', () => {
  const r = readTiff(tiff([...base(2, 1, 2, 3), [284, 3, [2]], [273, 4, [0, 2, 4]], [279, 4, [2, 2, 2]]], [255, 0, 0, 255, 9, 9]));
  assert.equal(r.error, null);
  assert.deepEqual(pels(r.rgba), [[255, 0, 9, 255], [0, 255, 9, 255]]);
});

test('Orientation turns the pels (6: 0th row is the right side)', () => {
  // 2 × 1 gray [10, 20], Orientation 6 → 1 × 2 [10, 20] top to bottom.
  const r = readTiff(tiff([...base(2, 1, 1, 1), [274, 3, [6]], [273, 4, [0]], [279, 4, [2]]], [10, 20]));
  assert.deepEqual([r.width, r.height, pels(r.rgba).map((p) => p[0])], [1, 2, [10, 20]]);
  const m = readTiff(tiff([...base(2, 1, 1, 1), [274, 3, [2]], [273, 4, [0]], [279, 4, [2]]], [10, 20]));
  assert.deepEqual(pels(m.rgba).map((p) => p[0]), [20, 10]);
});

test('JPEG strips become JPEG tiles with the shared tables in front', () => {
  const tables = [0xff, 0xd8, 0xff, 0xdb, 0, 3, 7, 0xff, 0xd9];
  const strip = [0xff, 0xd8, 0xff, 0xda, 1, 2, 0xff, 0xd9];
  const r = readTiff(tiff([...base(16, 16, 6, 3), [259, 3, [7]], [347, 7, tables], [273, 4, [0]], [279, 4, [strip.length]]], strip));
  assert.equal(r.tiles.length, 1);
  assert.deepEqual([...r.tiles[0].encodedBytes], [0xff, 0xd8, 0xff, 0xdb, 0, 3, 7, 0xff, 0xda, 1, 2, 0xff, 0xd9]);
  assert.deepEqual([r.tiles[0].width, r.tiles[0].height, r.tiles[0].mimeType], [16, 16, 'image/jpeg']);
});

test('YCbCr 2 × 1 subsampling and CIELab', () => {
  // One data unit: Y 100, Y 200, Cb 128, Cr 128 → grays.
  const y = readTiff(tiff([...base(2, 1, 6, 3), [530, 3, [2, 1]], [273, 4, [0]], [279, 4, [4]]], [100, 200, 128, 128]));
  assert.deepEqual(pels(y.rgba).map((p) => p.slice(0, 3)), [[100, 100, 100], [200, 200, 200]]);
  // CIELab: L 255 (100), a = b = 0 → white.
  const lab = readTiff(tiff([...base(1, 1, 8, 3), [273, 4, [0]], [279, 4, [3]]], [255, 0, 0]));
  assert.ok(pels(lab.rgba)[0].slice(0, 3).every((c) => c >= 250));
});

test('alpha is transparency only when asked for (AFPC TIFF Subset)', () => {
  const t = tiff([...base(2, 1, 2, 4), [338, 3, [2]], [273, 4, [0]], [279, 4, [8]]], [10, 20, 30, 0, 40, 50, 60, 77]);
  assert.deepEqual(pels(readTiff(t).rgba).map((p) => p[3]), [255, 255]);
  assert.deepEqual(pels(readTiff(t, 1, { alpha: true }).rgba).map((p) => p[3]), [0, 255]);
});

test('Deflate strips (Adobe Deflate 8, also 32946, with predictor)', async () => {
  const { deflateSync, deflateRawSync } = await import('node:zlib');
  const pix = [10, 20, 30, 40];
  for (const code of [8, 32946]) {
    const z = [...deflateSync(Uint8Array.from(pix))];
    const r = readTiff(tiff([...base(4, 1, 1, 1), [259, 3, [code]], [273, 4, [0]], [279, 4, [z.length]]], z));
    assert.deepEqual(pels(r.rgba).map((p) => p[0]), pix);
  }
  // Horizontal predictor: stored differences 10, 10, 10, 10.
  const diff = [...deflateSync(Uint8Array.of(10, 10, 10, 10))];
  const p = readTiff(tiff([...base(4, 1, 1, 1), [259, 3, [8]], [317, 3, [2]], [273, 4, [0]], [279, 4, [diff.length]]], diff));
  assert.deepEqual(pels(p.rgba).map((q) => q[0]), [10, 20, 30, 40]);
  const { inflate } = await import('../../src/lib/ioca/decoders/inflate.js');
  const text = new TextEncoder().encode('neoAFP '.repeat(300));
  assert.deepEqual(inflate(new Uint8Array(deflateRawSync(text))), text);
});

test('tiles: placed by position, edge tiles cut; bilevel tiles too', () => {
  // 20 × 1 gray image in two 16 × 16 tiles (second one padded): values 0–19.
  const tile = (from) => Array.from({ length: 256 }, (_, i) => (i < 16 ? from + i : 99));
  const t = tiff([...base(20, 1, 1, 1).filter(([tag]) => tag !== 278), [322, 3, [16]], [323, 3, [16]], [324, 4, [0, 256]], [325, 4, [256, 256]]],
    [...tile(0), ...tile(16)]);
  const r = readTiff(t);
  assert.deepEqual(pels(r.rgba).map((p) => p[0]), Array.from({ length: 20 }, (_, i) => i));
  // Bilevel 20 × 1, two 16 × 16 tiles, BlackIsZero: second tile's first pel set.
  const bTile = (b0, b1) => [b0, b1, ...Array(30).fill(0)];
  const bl = tiff([[256, 3, [20]], [257, 3, [1]], [258, 3, [1]], [259, 3, [1]], [262, 3, [0]], [277, 3, [1]],
    [322, 3, [16]], [323, 3, [16]], [324, 4, [0, 32]], [325, 4, [32, 32]]], [...bTile(0x80, 0x01), ...bTile(0x80, 0x00)]);
  assert.deepEqual([...readTiff(bl).bilevel.bits], [0x80, 0x01, 0x80]);
});

test('JPEG tiles keep their pels; the result names the orientation and the turned size', () => {
  const strip = [0xff, 0xd8, 0xff, 0xd9];
  const r = readTiff(tiff([...base(32, 16, 6, 3), [259, 3, [7]], [274, 3, [6]], [273, 4, [0]], [279, 4, [4]]], strip));
  assert.deepEqual([r.width, r.height, r.orientation, r.tiles[0].width, r.tiles[0].height], [16, 32, 6, 32, 16]);
});
