/**
 * Segmented presentation text (T417, external review B1): a PTX split over several fields
 * (segmentation flag X'20', split at any byte) gives the same page as the unsplit field; the
 * runs still know their physical fields, and AFP Tagging byte ranges in a later segment mark the
 * right characters.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildBytes } from '../fixtures/synthetic/us1-text.fixture.js';
import { bytes, field, ID } from '../helpers/afp-builder.js';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';

/**
 * Splits the first PTX of us1-text at a byte of its data.
 * @param {number} at Split position in the field's data.
 * @returns {Uint8Array} The changed document.
 */
function split(at) {
  const original = Buffer.from(buildBytes());
  const start = original.indexOf(Buffer.from([0xd3, 0xee, 0x9b])) - 3;
  const end = start + 1 + original.readUInt16BE(start + 1);
  const ptx = original.subarray(start + 9, end);
  return bytes(original.subarray(0, start), field(ID.PTX, ptx.subarray(0, at), { segmented: true }), field(ID.PTX, ptx.subarray(at)), original.subarray(end));
}

/**
 * Renders page 1.
 * @param {Uint8Array} data Document.
 * @returns {Promise<{ws: object, id: string, items: object[]}>} Workspace, file id and items.
 */
async function page(data) {
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(data, 'probe.afp')], 'file');
  return { ws, id: f.id, items: (await ws.getRenderModel(f.id, 1)).items };
}

const drawn = (items) => items.map(({ textField, textSegments, sourceField, ...rest }) => rest);

test('a PTX split after the prefix byte or inside a control draws the same page', async () => {
  const { items: plain } = await page(Buffer.from(buildBytes()));
  for (const at of [1, 3, 9]) {
    const { items } = await page(split(at));
    assert.deepEqual(drawn(items), drawn(plain), `split at ${at}`);
    assert.equal(items[0].textSegments.length, 2);
  }
});

test('marking a later segment finds its characters', async () => {
  const { ws, id, items } = await page(split(1));
  const [[row2, start2]] = items[0].textSegments.slice(1);
  const run = items.findIndex((i) => i.type === 'glyphRun');
  const first = items[run].at[0];
  const mark = await ws.getTaggingHighlight(id, [{ pageNumber: 1, row: row2, start: first - start2, end: first - start2 + 3 }]);
  assert.deepEqual(mark.runs, [[run, 0, 3]]);
  assert.ok(ws.getFileRecord(id).index.flags[items[0].textSegments[0][0]] & 0x20);
});
