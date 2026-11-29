/**
 * Area coloring (T357, T380): X'4E' colors an object area, page or overlay before its content;
 * X'70' with BgMxFlag B'1' resets it to color of medium; the last triplet counts.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaFill } from '../../src/lib/render/page-renderer.js';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { bytes, field, uint, ebcdic, triplet, group, ID } from '../helpers/afp-builder.js';

const red = triplet(0x4e, 0x00, 0x01, 0, 0, 0, 0, 8, 8, 8, 0, 0xff, 0x00, 0x00);
const reset = triplet(0x70, 0x80);
const keep = triplet(0x70, 0x00);

test('the last X\'4E\' or resetting X\'70\' counts', () => {
  assert.equal(areaFill(bytes(red)).color, '#ff0000');
  assert.equal(areaFill(bytes(red, reset)).color, '#ffffff');
  assert.equal(areaFill(bytes(reset, red)).color, '#ff0000');
  assert.equal(areaFill(bytes(red, keep)).color, '#ff0000');
  assert.equal(areaFill(bytes(keep)), null);
  assert.deepEqual(areaFill(bytes(reset)).spec, { space: 'OCA', value: 'Color of medium' });
});

test('a Page Descriptor color fills the page before its content', async () => {
  const pgd = field(ID.PGD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(1440, 3), uint(720, 3), uint(0, 3), red));
  const doc = bytes(field(ID.BDT, ebcdic('FILLDOC', 8)), group(ID.BPG, 'PAGE0001', group(ID.BAG, 'AEG1', pgd)), field(ID.EDT, ebcdic('FILLDOC', 8)));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(doc, 'fill.afp')], 'file');
  const [first] = (await ws.getRenderModel(f.id, 1)).items;
  assert.equal(first.type, 'path');
  assert.equal(first.fill, '#ff0000');
  assert.deepEqual(first.commands[2], ['L', 1440, 720]);
});
