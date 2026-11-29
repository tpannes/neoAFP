/**
 * Object colors (T372, T358): the IDD's Set Bilevel Image Color gives a bilevel IOCA image its
 * color; a Color Specification X'4E' on the Include Object overrides it, and gives the text,
 * graphics and bar codes of an included page segment their initial color; Tile Set Color X'B7'
 * colors a tile and Solid Fill Rectangle tiles are accepted.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { parseIoca, decodePart, iddBilevelColor, tileSetColor } from '../../src/lib/ioca/ioca.js';
import { bytes, field, uint, ebcdic, triplet, group, resource, resourceGroup, documentOf, environmentGroup, ID } from '../helpers/afp-builder.js';

const UNITS = triplet(0x4b, 0x00, 0x00, uint(14400, 2), uint(14400, 2));
const rgb = (r, g, b) => triplet(0x4e, 0x00, 0x01, 0, 0, 0, 0, 8, 8, 8, 0, r, g, b);

/**
 * A bilevel 8 × 1 IOCA image object whose IDD sets blue (Set Bilevel Image Color X'0001').
 * @param {string} name Object name.
 * @returns {Uint8Array} Begin Image … End Image.
 */
function blueImage(name) {
  const seg = bytes(0x70, 0x00, 0x91, 0x01, 0xff, 0x94, 0x09, 0x00, uint(2400, 2), uint(2400, 2), uint(8, 2), uint(1, 2),
    0xfe, 0x92, uint(1, 2), 0xff, 0x93, 0x00, 0x71, 0x00);
  const idd = field('D3A6FB', bytes(0x00, uint(2400, 2), uint(2400, 2), uint(8, 2), uint(1, 2), 0xf6, 0x04, 0x00, 0x00, uint(0x0001, 2)));
  const oeg = group('D3A8C7', 'OEG00001', field('D3A66B', bytes(triplet(0x43, 0x01), UNITS, triplet(0x4c, 0x02, uint(48, 3), uint(6, 3)))),
    field('D3AC6B', bytes(0x01, 23, uint(0, 3), uint(0, 3), uint(0, 2), uint(0x2d00, 2), 0x00, uint(0, 3), uint(0, 3), uint(0, 2), uint(0x2d00, 2), 0x00)), idd);
  return group('D3A8FB', name, oeg, field('D3EEFB', seg));
}

/**
 * Include Object with an optional Color Specification.
 * @param {string} name Resource name.
 * @param {number} type Object type (X'FB' image, X'5F' page segment).
 * @param {Uint8Array} [color] X'4E' triplet.
 * @returns {Uint8Array} IOB field.
 */
const iob = (name, type, color = bytes()) => field('D3AFC3', bytes(ebcdic(name, 8), 0x00, type, uint(1440, 3), uint(1440, 3),
  uint(0, 2), uint(0x2d00, 2), uint(0, 3), uint(0, 3), 0x01, color));

test('bilevel image color from the IDD, overridden by the Include Object', async () => {
  const ptx = field(ID.PTX, bytes(0x2b, 0xd3, 0x04, 0xd3, uint(500, 2), 0x04, 0xc6, uint(100, 2), 0xc1));
  const segment = group('D3A85F', 'S1GREEN', group(ID.BPT, 'TXT1', ptx));
  const doc = bytes(
    resourceGroup(resource('I1BLUE', 0xfb, blueImage('I1BLUE')), resource('S1GREEN', 0x5f, segment)),
    documentOf('COLORDOC', group(ID.BPG, 'PAGE0001', environmentGroup(),
      blueImage('I2DIRECT'), iob('I1BLUE', 0xfb, rgb(255, 0, 0)), iob('S1GREEN', 0x5f, rgb(0, 128, 0)))));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(doc, 'colors.afp')], 'file');
  const items = (await ws.getRenderModel(ws.listDocuments()[0]?.id ?? f.id, 1)).items;
  const images = items.filter((i) => i.type === 'image');
  assert.deepEqual(images.map((i) => i.imageColor), ['#0000ff', '#ff0000']);
  assert.deepEqual(images[0].colorSpec, { space: 'OCA', value: 'Blue' });
  const text = items.find((i) => i.type === 'glyphRun');
  assert.equal(text.color, '#008000');
});

test('IDD color fields, Tile Set Color and Solid Fill Rectangle', () => {
  const idd = (...sdf) => Uint8Array.of(0, 0, 0, 0, 0, 0, 0, 0, 0, ...sdf);
  assert.equal(iddBilevelColor(idd(0xf6, 0x04, 0x00, 0x00, 0x00, 0x02)).color, '#ff0000');
  assert.equal(iddBilevelColor(idd(0xf6, 0x04, 0x00, 0x00, 0x00, 0x02, 0xf4, 0x0d, 0x00, 0x01, 0, 0, 0, 0, 8, 8, 8, 0, 0, 0, 255)).color, '#0000ff');
  assert.equal(iddBilevelColor(idd()), null);
  assert.equal(tileSetColor(Uint8Array.of(0x40, 0, 0, 0, 0x10, 0, 0, 0, 0x00, 0x04)).color, '#00ff00');
  // A tiled image with one Solid Fill Rectangle tile in green.
  const tile = [0x8c, 0x00, 0xb5, 0x08, 0, 0, 0, 0, 0, 0, 0, 0, 0xb6, 0x08, 0, 0, 0, 4, 0, 0, 0, 2,
    0x95, 0x02, 0x20, 0x01, 0xb7, 0x0a, 0x40, 0, 0, 0, 0x10, 0, 0, 0, 0x00, 0x04, 0x8d, 0x00];
  const seg = [0x70, 0x00, 0x91, 0x01, 0xff, 0x94, 0x09, 0x00, 0x09, 0x60, 0x09, 0x60, 0, 4, 0, 2, 0xfe, 0xbb, 0x00, 0x02, 0x00, 0x00, ...tile, 0x93, 0x00, 0x71, 0x00];
  const part = decodePart(parseIoca(Uint8Array.from(seg)).parts[0]);
  assert.deepEqual([part.solid, part.color, part.error], [true, '#00ff00', null]);
});

test('CMYK with one bit per component in four bands (T370)', () => {
  // 8 × 1 image, IDESZ 4, Band Image (4 bands of 1 bit), IDE Structure CMYK 1/1/1/1, no compression.
  const band = (n, byte) => [0xfe, 0x9c, 0x00, 0x04, n, 0x00, 0x00, byte];
  const seg = [0x70, 0x00, 0x91, 0x01, 0xff, 0x94, 0x09, 0x00, 0x09, 0x60, 0x09, 0x60, 0, 8, 0, 1,
    0x95, 0x02, 0x03, 0x01, 0x96, 0x01, 0x04, 0x98, 0x05, 0x04, 1, 1, 1, 1, 0x9b, 0x09, 0x00, 0x04, 0, 0, 0, 1, 1, 1, 1,
    ...band(1, 0x80), ...band(2, 0x40), ...band(3, 0x20), ...band(4, 0x10), 0x93, 0x00, 0x71, 0x00];
  const part = decodePart(parseIoca(Uint8Array.from(seg)).parts[0]);
  const px = (i) => [...part.rgba.subarray(i * 4, i * 4 + 3)];
  assert.equal(part.error, null);
  assert.deepEqual([px(0), px(1), px(2), px(3), px(4)], [[0, 255, 255], [255, 0, 255], [255, 255, 0], [0, 0, 0], [255, 255, 255]]);
});
