/**
 * Long resource names (T385): Fully Qualified Name type X'01' on a resource's Begin field and on
 * an Include Page Overlay / Include Object picks the right one of resources that share their
 * 8-character name; without it the 8-character name is used as before.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { bytes, field, uint, ebcdic, triplet, group, resource, resourceGroup, documentOf, environmentGroup, ID } from '../helpers/afp-builder.js';

const fqn01 = (name) => triplet(0x02, 0x01, 0x00, ebcdic(name));
const fill = (r, g, b) => triplet(0x4e, 0x00, 0x01, 0, 0, 0, 0, 8, 8, 8, 0, r, g, b);

/**
 * An overlay whose Page Descriptor fills it with a color (so the test can tell them apart).
 * @param {string} full Full name on Begin Overlay.
 * @param {Uint8Array} color X'4E' triplet.
 * @returns {Uint8Array} Overlay resource.
 */
function overlay(full, color) {
  const pgd = field(ID.PGD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(1440, 3), uint(720, 3), uint(0, 3), color));
  return resource('O1LONG', 0xdf, bytes(field('D3A8DF', bytes(ebcdic('O1LONG', 8), fqn01(full))), group(ID.BAG, 'AEG1', pgd), field('D3A9DF', ebcdic('O1LONG', 8))));
}

/**
 * Include Page Overlay of O1LONG with an optional full name.
 * @param {string|null} full Full name, or null.
 * @returns {Uint8Array} IPO field.
 */
const ipo = (full) => field('D3AFD8', bytes(ebcdic('O1LONG', 8), uint(0, 3), uint(0, 3), uint(0, 2), full ? fqn01(full) : bytes()));

/**
 * Renders a page including O1LONG and returns the fill color of the overlay.
 * @param {string|null} full Full name on the IPO.
 * @returns {Promise<string>} Fill color.
 */
async function overlayColor(full) {
  const doc = bytes(resourceGroup(overlay('LONG.OVERLAY.RED', fill(255, 0, 0)), overlay('LONG.OVERLAY.BLUE', fill(0, 0, 255))),
    documentOf('LONGDOC', group(ID.BPG, 'PAGE0001', environmentGroup(), ipo(full))));
  const ws = createWorkspace();
  await ws.addFiles([createBufferSource(doc, 'long.afp')], 'file');
  const items = (await ws.getRenderModel(ws.listDocuments()[0].id, 1)).items;
  return items.find((i) => i.type === 'path').fill;
}

test('the full name on the IPO selects the matching overlay', async () => {
  assert.equal(await overlayColor('LONG.OVERLAY.BLUE'), '#0000ff');
  assert.equal(await overlayColor('LONG.OVERLAY.RED'), '#ff0000');
});

test('without a full name, or with an unknown one, the 8-character name decides', async () => {
  assert.equal(await overlayColor(null), '#ff0000');
  assert.equal(await overlayColor('NOT.THERE'), '#ff0000');
});
