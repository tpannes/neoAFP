/**
 * Text objects with an Object Environment Group (MO:DCA "Text Objects", T379): the OEG's PTD and
 * object area apply (the text presentation space starts at the object content origin and turns
 * with the object area); the AEG's PTD is ignored for them.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { bytes, field, uint, ebcdic, triplet, group, ID } from '../helpers/afp-builder.js';

/**
 * Builds a page with one text object.
 * @param {number} rotation Object area rotation (X'0000' or X'2D00').
 * @returns {Uint8Array} AFP bytes.
 */
function page(rotation) {
  const obd = field('D3A66B', bytes(triplet(0x43, 0x01), triplet(0x4b, 0x00, 0x00, uint(14400, 2), uint(14400, 2)),
    triplet(0x4c, 0x02, uint(2880, 3), uint(1440, 3))));
  // Object area at (1000, 2000), content origin at (100, 50) inside it.
  const yRot = (rotation + 0x2d00) % 0xb400;
  const obp = field('D3AC6B', bytes(0x01, 23, uint(1000, 3), uint(2000, 3), uint(rotation, 2), uint(yRot, 2), 0x00,
    uint(100, 3), uint(50, 3), uint(0, 2), uint(0x2d00, 2), 0x00));
  // OEG PTD in 1440 units; the AEG PTD below uses 240 units and must be ignored.
  const ptd = field(ID.PTD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(2880, 3), uint(1440, 3), uint(0, 2)));
  // AMB 200, AMI 300, then the text "A".
  const ptx = field(ID.PTX, bytes(0x2b, 0xd3, 0x04, 0xd3, uint(200, 2), 0x04, 0xc6, uint(300, 2), 0xc1));
  const text = group(ID.BPT, 'TXT00001', group('D3A8C7', 'OEG00001', obd, obp, ptd), ptx);
  const aeg = group(ID.BAG, 'AEG1',
    field(ID.PGD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(12240, 3), uint(15840, 3), uint(0, 3))),
    field(ID.PTD, bytes(0x00, 0x00, uint(2400, 2), uint(2400, 2), uint(2040, 3), uint(2640, 3), uint(0, 2))));
  return bytes(field(ID.BDT, ebcdic('TXTDOC', 8)), group(ID.BPG, 'PAGE0001', aeg, text), field(ID.EDT, ebcdic('TXTDOC', 8)));
}

/**
 * Renders the page and returns its first glyph run.
 * @param {number} rotation Object area rotation.
 * @returns {Promise<object>} Glyph run.
 */
async function run(rotation) {
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(page(rotation), 't.afp')], 'file');
  const model = await ws.getRenderModel(f.id, 1);
  return model.items.find((i) => i.type === 'glyphRun');
}

test('position from the object area origin plus the content origin, OEG units', async () => {
  const g = await run(0);
  assert.equal(Math.round(g.x), 1000 + 100 + 300);
  assert.equal(Math.round(g.y), 2000 + 50 + 200);
  assert.equal(g.rotation, 0);
});

test('the text turns with the object area', async () => {
  const g = await run(0x2d00);
  // Turned 90° clockwise about the area origin: local (400, 250) → (−250, 400).
  assert.equal(Math.round(g.x), 1000 - 250);
  assert.equal(Math.round(g.y), 2000 + 400);
  assert.equal(g.rotation, 90);
});
