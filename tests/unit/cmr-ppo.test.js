/**
 * CMR mappings by Preprocess Presentation Object (T426, external review P19): a PPO repeating
 * group names the preprocessed object and, with FQN X'DE' directly followed by a CMR Descriptor
 * X'91', the CMRs for it (ACMA "Color Management Resources"); they are listed like MDR mappings.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { buildBytes, CMR_VALUES } from '../fixtures/synthetic/us2-metadata.fixture.js';
import { bytes, field, uint, ebcdic, utf16be, triplet } from '../helpers/afp-builder.js';
import { ccsid, cmrName } from '../helpers/fixture-meta.js';

/**
 * The us2-metadata file with its Map Data Resource replaced by a field built from the CMR name.
 * @param {(name: Uint8Array) => Uint8Array} make Builds the replacing field.
 * @returns {Uint8Array} File.
 */
function withField(make) {
  const original = Buffer.from(buildBytes());
  const at = original.indexOf(Buffer.from([0xd3, 0xab, 0xc3])) - 3;
  const end = at + 1 + original.readUInt16BE(at + 1);
  return bytes(original.subarray(0, at), make(utf16be(cmrName(CMR_VALUES))), original.subarray(end));
}

/**
 * The CMR mappings of a file.
 * @param {Uint8Array} data File.
 * @returns {Promise<object[]>} Scopes of the first CMR.
 */
async function scopes(data) {
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(data, 'cm.afp')], 'file');
  const { cmrs } = await ws.getColorManagement(f.id);
  return cmrs.find((c) => c.name === cmrName(CMR_VALUES))?.scopes ?? [];
}

test('a CMR named in a PPO group (FQN X\'DE\' + X\'91\') is listed with its scope', async () => {
  const ppo = (name) => {
    const rg = bytes(0x92, 0, 0, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
      triplet(0x02, 0x84, 0x00, ebcdic('J1NEOICC')), ccsid(1200), triplet(0x02, 0xde, 0x00, name), triplet(0x91, 0x00, 0x01, 0x01));
    return field('D3ADC3', bytes(uint(rg.length + 2, 2), rg));
  };
  const [s] = await scopes(withField(ppo));
  assert.deepEqual([s.processingMode, s.level], ['audit', 'object']);
});

test('in a PPO an FQN X\'DE\' without a following X\'91\' names the object, not a CMR', async () => {
  const ppo = (name) => {
    const rg = bytes(0x92, 0, 0, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, ccsid(1200), triplet(0x02, 0xde, 0x00, name), triplet(0x65, 0x00));
    return field('D3ADC3', bytes(uint(rg.length + 2, 2), rg));
  };
  assert.deepEqual(await scopes(withField(ppo)), []);
});
