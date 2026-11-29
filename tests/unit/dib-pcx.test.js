/**
 * DIB and PCX images in object containers (T383): Windows and OS/2 headers, palettes, bottom-up
 * rows, RLE8/RLE4, bilevel images with only their significant (darker) points drawn, PCX run
 * lengths and palettes; recognized by OID (and "BM" or the PCX header without it).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDib, readPcx, isDib } from '../../src/lib/objcontainer/raster-formats.js';
import { containerFormat } from '../../src/lib/objcontainer/object-container.js';

const le16 = (v) => [v & 0xff, (v >> 8) & 0xff];
const le32 = (v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff];
/**
 * Windows DIB: BITMAPINFOHEADER, palette (RGBQUAD, blue first) and pixel data.
 * @param {number} w Width.
 * @param {number} h Height (negative: top to bottom).
 * @param {number} bits Bits per pel.
 * @param {number} compression 0, 1 (RLE8) or 2 (RLE4).
 * @param {number[][]} palette RGB colors.
 * @param {number[]} data Pixel data.
 * @returns {Uint8Array} DIB.
 */
const dib = (w, h, bits, compression, palette, data) => Uint8Array.from([...le32(40), ...le32(w), ...le32(h), ...le16(1), ...le16(bits), ...le32(compression),
  ...le32(data.length), ...le32(11811), ...le32(11811), ...le32(palette.length), ...le32(0), ...palette.flatMap(([r, g, b]) => [b, g, r, 0]), ...data]);
const rgb = (r) => Array.from({ length: r.width * r.height }, (_, i) => [...r.rgba.subarray(i * 4, i * 4 + 3)]);
const bitsOf = (r) => Array.from({ length: r.width * r.height }, (_, i) => (r.bilevel.bits[Math.floor(i / r.width) * r.bilevel.rowBytes + ((i % r.width) >> 3)] >> (7 - ((i % r.width) & 7))) & 1);

test('Windows DIB: 8-bit palette, rows bottom to top, resolution from pels per meter', () => {
  // 2 × 2: bottom row stored first (red, green), then the top row (blue, white); rows padded to 4.
  const r = readDib(dib(2, 2, 8, 0, [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255]], [0, 1, 0, 0, 2, 3, 0, 0]));
  assert.deepEqual(rgb(r), [[0, 0, 255], [255, 255, 255], [255, 0, 0], [0, 255, 0]]);
  assert.equal(Math.round(r.xRes), 300);
});

test('RLE8 and RLE4 DIBs; 24-bit top-down', () => {
  // RLE8 4 × 1: run of 1 × index 1, absolute mode with 3 pels (0, 1, 1) padded to 16 bits, end of bitmap.
  const r8 = readDib(dib(4, 1, 8, 1, [[0, 0, 0], [255, 255, 255]], [1, 1, 0, 3, 0, 1, 1, 0, 0, 1]));
  assert.deepEqual(rgb(r8).map((c) => c[0]), [255, 0, 255, 255]);
  // RLE4 4 × 1: run of 4 pels alternating 1 and 0 (byte X'10').
  const r4 = readDib(dib(4, 1, 4, 2, [[0, 0, 0], [255, 255, 255]], [4, 0x10, 0, 1]));
  assert.deepEqual(rgb(r4).map((c) => c[0]), [255, 0, 255, 0]);
  const t = readDib(dib(1, -2, 24, 0, [], [0, 0, 255, 0, 255, 0, 0, 0]));
  assert.deepEqual(rgb(t), [[255, 0, 0], [0, 0, 255]]);
});

test('bilevel DIB (also OS/2 core header): only the darker color is significant', () => {
  // Palette white (0), black (1): 1 bits are the black pels.
  const r = readDib(dib(3, 1, 1, 0, [[255, 255, 255], [0, 0, 0]], [0b10100000, 0, 0, 0]));
  assert.deepEqual(bitsOf(r), [1, 0, 1]);
  const core = Uint8Array.from([...le32(12), ...le16(3), ...le16(1), ...le16(1), ...le16(1), 0, 0, 0, 255, 255, 255, 0b01000000, 0, 0, 0]);
  assert.ok(isDib(core));
  assert.deepEqual(bitsOf(readDib(core)), [1, 0, 1]);
});

test('PCX: run lengths, bilevel, 256-color palette, 24-bit planes', () => {
  const header = (bits, planes, w, h, lineBytes, pal16 = []) => {
    const d = new Uint8Array(128);
    d.set([0x0a, 5, 1, bits, ...le16(0), ...le16(0), ...le16(w - 1), ...le16(h - 1), ...le16(300), ...le16(300)]);
    d.set(pal16.flat(), 16);
    d[65] = planes;
    d.set(le16(lineBytes), 66);
    return [...d];
  };
  // Bilevel 8 × 1, empty header palette: 0 = black (significant); run X'C2' of two bytes is cut to one line.
  const mono = readPcx(Uint8Array.from([...header(1, 1, 8, 1, 1), 0b00001111]));
  assert.deepEqual(bitsOf(mono), [1, 1, 1, 1, 0, 0, 0, 0]);
  // 8 bits, 3 × 1, run of three index 2 (X'C3' 2), palette at the end.
  const pal = [0x0c, ...Array.from({ length: 256 }, (_, i) => (i === 2 ? [10, 20, 30] : [0, 0, 0])).flat()];
  const p8 = readPcx(Uint8Array.from([...header(8, 1, 3, 1, 4), 0xc3, 2, 0, ...pal]));
  assert.deepEqual(rgb(p8), [[10, 20, 30], [10, 20, 30], [10, 20, 30]]);
  // 24 bits: red, green and blue planes of one line of 2 pels (bytes per line 2); 255 is written as a run.
  const p24 = readPcx(Uint8Array.from([...header(8, 3, 2, 1, 2), 0xc1, 255, 0, 0, 0xc1, 255, 0xc2, 7]));
  assert.deepEqual(rgb(p24), [[255, 0, 7], [0, 255, 7]]);
  assert.equal(p24.xRes, 300);
});

test('formats are recognized by OID, or by an unmistakable start', () => {
  const d = dib(1, 1, 24, 0, [], [1, 2, 3, 0]);
  assert.equal(containerFormat(d, '1.3.18.0.4.1.1.17'), 'dib');
  assert.equal(containerFormat(d), 'other');
  assert.equal(containerFormat(Uint8Array.from([0x42, 0x4d, ...Array(12).fill(0), ...d])), 'dib');
  assert.equal(containerFormat(Uint8Array.from([0x42, 0x4d, ...Array(60).fill(0)])), 'other');
});
