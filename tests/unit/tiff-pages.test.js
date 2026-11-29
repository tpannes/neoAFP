/**
 * Multi-page TIFF (T362): images ordered by PageNumber (images without it after them), thumbnails
 * and transparency masks skipped, one image selected by number (MO:DCA Object Offset X'5A').
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readTiff } from '../../src/lib/objcontainer/tiff.js';

/**
 * Builds a little-endian TIFF of 1 × 1 grayscale images.
 * @param {{gray: number, page?: number, subfile?: number}[]} images Gray value, PageNumber and
 *   NewSubfileType of each IFD, in file order.
 * @returns {Uint8Array} TIFF bytes.
 */
function tiff(images) {
  const out = [0x49, 0x49, 42, 0, 8, 0, 0, 0];
  const le16 = (v) => [v & 0xff, v >> 8];
  const le32 = (v) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, v >>> 24];
  images.forEach((img, i) => {
    const entries = [[256, 3, 1, 1], [257, 3, 1, 1], [258, 3, 1, 8], [259, 3, 1, 1], [262, 3, 1, 1], [273, 4, 1, 0], [277, 3, 1, 1], [279, 4, 1, 1]];
    if (img.subfile !== undefined) entries.unshift([254, 4, 1, img.subfile]);
    if (img.page !== undefined) entries.push([297, 3, 2, img.page]);
    entries.sort((a, b) => a[0] - b[0]);
    const ifdStart = out.length;
    const ifdSize = 2 + entries.length * 12 + 4;
    const dataAt = ifdStart + ifdSize;
    out.push(...le16(entries.length));
    for (const [tag, type, n, v] of entries) {
      const value = tag === 273 ? dataAt : v;
      out.push(...le16(tag), ...le16(type), ...le32(n), ...(type === 3 ? [...le16(value), 0, 0] : le32(value)));
    }
    const next = i + 1 < images.length ? dataAt + 2 : 0; // one data byte plus one pad byte
    out.push(...le32(next), img.gray, 0);
  });
  return Uint8Array.from(out);
}

const grayOf = (t) => t.rgba?.[0];

test('pages are ordered by PageNumber; thumbnails and masks are skipped', () => {
  const d = tiff([{ gray: 30, page: 1 }, { gray: 99, subfile: 1 }, { gray: 10, page: 0 }, { gray: 77, subfile: 4 }, { gray: 50 }]);
  assert.deepEqual([1, 2, 3].map((p) => grayOf(readTiff(d, p))), [10, 30, 50]);
  assert.equal(readTiff(d).pages, 3);
  assert.match(readTiff(d, 4).error, /page 4/);
});

test('a single-page TIFF reads as before', () => {
  const t = readTiff(tiff([{ gray: 128 }]));
  assert.deepEqual([t.width, t.height, grayOf(t), t.pages, t.error], [1, 1, 128, undefined, null]);
});
