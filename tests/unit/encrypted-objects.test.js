/**
 * Encrypted data objects (T378): an object whose Begin field carries an Encrypted Object triplet
 * X'E0' is not decoded; the failure indications of its Encrypted Alternate triplet X'EA' are shown
 * in the object area, nothing without X'EA', and a diagnostic says why.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { encryptionOf } from '../../src/lib/render/page-renderer.js';
import { bytes, field, uint, ebcdic, triplet, group, documentOf, environmentGroup, ID } from '../helpers/afp-builder.js';

const E0 = triplet(0xe0, 0, 0, 0, 0, 0x01, ...Array(18).fill(0));
const utf16 = (s) => [...s].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xff]);
const EA = (flags, text) => triplet(0xea, 0, 0, flags, utf16(text).length, ...utf16(text));

/**
 * A page with one graphics object whose Begin field carries the given triplets.
 * @param {...Uint8Array} t Triplets.
 * @returns {Promise<{items: object[], diagnostics: object[]}>} Render items and diagnostics.
 */
async function render(...t) {
  const obd = field('D3A66B', bytes(triplet(0x43, 0x01), triplet(0x4b, 0x00, 0x00, uint(14400, 2), uint(14400, 2)), triplet(0x4c, 0x02, uint(2880, 3), uint(1440, 3))));
  const obp = field('D3AC6B', bytes(0x01, 23, uint(720, 3), uint(720, 3), uint(0, 2), uint(0x2d00, 2), 0x00, uint(0, 3), uint(0, 3), uint(0, 2), uint(0x2d00, 2), 0x00));
  const gocaData = field('D3EEBB', Uint8Array.of(0xc1, 0x08, 0, 0, 0, 0, 0, 100, 0, 100));
  const obj = bytes(field('D3A8BB', bytes(ebcdic('G1', 8), ...t)), group('D3A8C7', 'OEG00001', obd, obp), gocaData, field('D3A9BB', ebcdic('G1', 8)));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(documentOf('ENCDOC', group(ID.BPG, 'PAGE0001', environmentGroup(), obj)), 'enc.afp')], 'file');
  const { items } = await ws.getRenderModel(f.id, 1);
  return { items, diagnostics: ws.getDiagnostics({ fileId: f.id }) };
}

test('the Encrypted Alternate triplet gives the failure indications and alternate text', async () => {
  const { items, diagnostics } = await render(E0, EA(0xa0, 'Geheim'));
  assert.equal(items.filter((i) => i.type === 'path').length, 0);
  const [e] = items.filter((i) => i.type === 'encrypted');
  assert.deepEqual([e.rect, e.outline, e.shade, e.icon, e.text], [{ x: 720, y: 720, width: 2880, height: 1440 }, true, false, true, 'Geheim']);
  assert.ok(diagnostics.some((d) => d.code === 'unsupportedObject' && /encrypted/.test(d.params.reason)));
});

test('without X\'EA\' nothing is shown; a plain object is drawn', async () => {
  const enc = await render(E0);
  assert.equal(enc.items.filter((i) => i.type === 'encrypted' || i.type === 'path').length, 0);
  const plain = await render();
  assert.ok(plain.items.some((i) => i.type === 'path'));
  assert.equal(encryptionOf(bytes(ebcdic('G1', 8))), null);
  assert.deepEqual(encryptionOf(bytes(ebcdic('G1', 8), E0, EA(0, ''))), { method: 1, alternate: { outline: false, shade: false, icon: false, text: '' } });
});

test('an encrypted Metadata Object is listed as encrypted with its alternate text, never drawn', async () => {
  const oid = triplet(0x10, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06, 0x07, 0x2b, 0x12, 0x00, 0x04, 0x01, 0x01, 67, ...Array(7).fill(0));
  const name = ebcdic('MO000001', 8);
  const mo = bytes(field(ID.BOC, bytes(name, oid, E0, EA(0x80, 'Kundendaten'))), field(ID.OCD, Uint8Array.of(1, 2, 3, 4)), field(ID.EOC, name));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(documentOf('ENCDOC', group(ID.BPG, 'PAGE0001', environmentGroup(), mo)), 'enc.afp')], 'file');
  assert.equal((await ws.getRenderModel(f.id, 1)).items.filter((i) => i.type === 'encrypted').length, 0);
  const [packet] = await ws.getXmp(f.id);
  assert.deepEqual([packet.encrypted, packet.alternateText, packet.properties.length], [true, 'Kundendaten', 0]);
});
