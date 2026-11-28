/**
 * XMP of a structured field (FR-038, getFieldXmp): the Metadata Object's Begin Object Container
 * and the fields inside it give its packet; the Begin field of the object a Metadata Object
 * belongs to (document, page …) gives it too; other fields, and containers without XMP, give
 * none. Metadata Objects are not drawn. Checked on the synthetic fixture us2-metadata.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { buildBytes } from '../fixtures/synthetic/us2-metadata.fixture.js';

/**
 * Loads the fixture.
 * @returns {Promise<{ws: object, id: string, rows: {index: number, shortName: string|null}[]}>}
 *   Workspace, file id and the field summaries.
 */
async function load() {
  const ws = createWorkspace();
  const [file] = await ws.addFiles([createBufferSource(buildBytes(), 'us2-metadata.afp')], 'file');
  return { ws, id: file.id, rows: ws.getFields(file.id) };
}

/**
 * Names the packets of a field.
 * @param {object} ws Workspace.
 * @param {string} id File id.
 * @param {number} row Field index.
 * @returns {Promise<string[]>} Packet names.
 */
const names = async (ws, id, row) => (await ws.getFieldXmp(id, row)).map((p) => p.name);

test('a Metadata Object gives its packet from its Begin field and the fields inside it', async () => {
  const { ws, id, rows } = await load();
  const packets = await ws.getXmp(id);
  const [docBoc, pageBoc] = packets.map((p) => p.index);
  const [doc] = await ws.getFieldXmp(id, docBoc);
  assert.equal(doc.name, 'Document info');
  assert.equal(doc.ownerType, 'document');
  assert.equal(doc.ownerName, 'METADOC1');
  assert.deepEqual(doc.properties.map((p) => p.name), ['CreatorTool', 'title', 'subject']);
  const inside = rows.filter((r) => r.index > pageBoc && r.shortName === 'OCD');
  const [page] = await ws.getFieldXmp(id, inside[0].index);
  assert.equal(page.name, 'Page info');
  assert.equal(page.compression, 'GZIP');
  assert.equal(page.ownerType, 'page');
  assert.equal(page.pageNumber, 1);
});

test('the object a Metadata Object belongs to gives its packet', async () => {
  const { ws, id, rows } = await load();
  assert.deepEqual(await names(ws, id, rows.find((r) => r.shortName === 'BDT').index), ['Document info']);
  assert.deepEqual(await names(ws, id, rows.find((r) => r.shortName === 'BPG').index), ['Page info']);
});

test('fields without XMP give none', async () => {
  const { ws, id, rows } = await load();
  assert.deepEqual(await names(ws, id, rows.find((r) => r.shortName === 'BAG').index), []);
  // The JPEG resource carries an ICC profile but no XMP; its Begin Resource gives none either.
  for (const r of rows.filter((x) => x.shortName === 'BRS')) assert.deepEqual(await names(ws, id, r.index), []);
  assert.deepEqual(await names(ws, id, -1), []);
});

test('Metadata Objects are not drawn', async () => {
  const { ws, id } = await load();
  const model = await ws.getRenderModel(id, 1);
  assert.deepEqual(model.items.filter((i) => i.type === 'placeholder'), []);
});
