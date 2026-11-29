/**
 * Synthetic fixture (field coverage rule, T020; review findings T376, T377): the structured
 * fields and triplets added from the MO:DCA Reference AFPC-0004-11 review, each built from its
 * syntax table; the expected values repeat the values written here.
 *
 * Document REGDOC holds a resource environment group REG00001 (BSG/ESG) with:
 * - Map Page (MPG, X'D3ABAF'): one repeating group with FQN X'83' document DOC00001, FQN X'87'
 *   page PAGE0001 and a Keep Group Together triplet X'9D' (GrpFnct X'01');
 * - Preprocess Presentation Object (PPO, X'D3ADC3'): object type X'FB' (IOCA), flags X'00',
 *   content offsets not specified (X'FFFFFF'), FQN X'84' IMG00001, an Encrypted Object triplet
 *   X'E0' (method X'01', information X'0102') continued by a Triplet Extender X'FF' (X'0304'),
 *   an Encrypted Alternate X'EA' (flags X'80', text "Alt" in UTF-16BE), a Setup Name X'9E'
 *   ("S1"), a MO:DCA Function Set X'8F' (X'0001') and the retired Line Data Object Position
 *   Migration X'27' (X'00'), Text Orientation X'1D' (0°, 90°) and IMM Insertion X'73'.
 * Page PAGE0001 holds a text object with an object environment group whose Map Presentation Text
 * (MPT, X'D3AB9B') has a Mapping Option X'04' (X'00' position).
 *
 * Running this module directly writes us2-reg-decoders.afp next to it.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { bytes, field, uint, ebcdic, triplet, group, ID } from '../../helpers/afp-builder.js';

const fqn = (type, name) => triplet(0x02, type, 0x00, ebcdic(name, 8));
const rg2 = (...parts) => {
  const body = bytes(...parts);
  return bytes(uint(body.length + 2, 2), body);
};

/**
 * Builds the file.
 * @returns {Uint8Array} AFP bytes.
 */
export function buildBytes() {
  const mpg = field('D3ABAF', rg2(fqn(0x83, 'DOC00001'), fqn(0x87, 'PAGE0001'), triplet(0x9d, 0x00, 0x00, 0x01)));
  const ppo = field('D3ADC3', rg2(0xfb, 0x00, 0x00, 0x00, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    fqn(0x84, 'IMG00001'),
    triplet(0xe0, 0x00, 0x00, 0x00, 0x00, 0x01, 0x01, 0x02),
    triplet(0xff, 0x00, 0x00, 0x03, 0x04),
    triplet(0xea, 0x00, 0x00, 0x80, 6, 0x00, 0x41, 0x00, 0x6c, 0x00, 0x74),
    triplet(0x9e, 0x00, 0x00, 0x00, 0x53, 0x00, 0x31),
    triplet(0x8f, 0x00, 0x00, uint(0x0001, 2)),
    triplet(0x27, 0x00),
    triplet(0x1d, uint(0x0000, 2), uint(0x2d00, 2)),
    triplet(0x73, 0x00, 0x00)));
  const reg = group('D3A8D9', 'REG00001', mpg, ppo);
  const mpt = field('D3AB9B', rg2(triplet(0x04, 0x00)));
  const obd = field('D3A66B', bytes(triplet(0x43, 0x01), triplet(0x4b, 0x00, 0x00, uint(14400, 2), uint(14400, 2)),
    triplet(0x4c, 0x02, uint(1440, 3), uint(720, 3))));
  const obp = field('D3AC6B', bytes(0x01, 23, uint(0, 3), uint(0, 3), uint(0, 2), uint(0x2d00, 2), 0x00,
    uint(0, 3), uint(0, 3), uint(0, 2), uint(0x2d00, 2), 0x00));
  const ptd = field(ID.PTD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(1440, 3), uint(720, 3), uint(0, 2)));
  const text = group(ID.BPT, 'TXT00001', group('D3A8C7', 'OEG00001', obd, obp, mpt, ptd), field(ID.PTX, bytes(0x2b, 0xd3, 0x02, 0xf8)));
  const aeg = group(ID.BAG, 'AEG1',
    field(ID.PGD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(11906, 3), uint(16838, 3), uint(0, 3))));
  return bytes(field(ID.BDT, ebcdic('REGDOC', 8)), reg,
    group(ID.BPG, 'PAGE0001', aeg, text),
    field(ID.EDT, ebcdic('REGDOC', 8)));
}

/**
 * Builds the fixture.
 * @returns {Promise<{bytes: Uint8Array, expected: object}>} Bytes and expectations.
 */
export async function build() {
  const expected = JSON.parse(await readFile(new URL('./us2-reg-decoders.expected.json', import.meta.url), 'utf8'));
  return { bytes: buildBytes(), expected };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFile(new URL('./us2-reg-decoders.afp', import.meta.url), buildBytes());
}
