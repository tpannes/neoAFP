/**
 * FGID typefaces (T428, external review P14): the Font Descriptor's FGID gets the family and style
 * of the AFPC Font Typeface Registry as a note; the value stays the number.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../../src/lib/modca/registry/modca-fields.js';
import '../../src/lib/modca/registry/field-decoders.js';
import { fieldRegistry } from '../../src/lib/modca/registry/index.js';
import { FGID_TYPEFACES } from '../../src/lib/foca/fgid-table.js';

/**
 * Decodes a Font Descriptor with an FGID.
 * @param {number} fgid FGID.
 * @returns {object} The FGID parameter.
 */
function fgid(fgid) {
  const d = new Uint8Array(80).fill(0x40);
  d[78] = fgid >> 8;
  d[79] = fgid & 0xff;
  return fieldRegistry.lookup(0xd3a689).decode(d).parameters.find((p) => p.name === 'FGID');
}

test('registered FGIDs are named, others stay a number', () => {
  assert.deepEqual(fgid(3), { name: 'FGID', value: 3, note: 'OCR-B (Upright, Medium, Normal)' });
  assert.equal(fgid(0x12).note, 'Courier (Inclined, Medium, Normal)');
  assert.deepEqual(fgid(0xfff0), { name: 'FGID', value: 0xfff0 });
  assert.ok(FGID_TYPEFACES.size > 700);
});

test('two-column registry lines, entries without decimal numbers and long names are read (T436, re-review N5)', () => {
  assert.equal(fgid(30).note, 'Symbol (Format, Math Symbol Set, Symbol Set, Symbol Set OS/6) (Upright, Medium, Normal)');
  assert.equal(fgid(222).note, 'Gothic Text (Upright, Medium, Normal)');
  assert.equal(fgid(230).note, 'Gothic Text (Upright, Medium, Normal)');
  assert.equal(fgid(233).note, 'Matrix Courier (Upright, Medium, Expanded)');
  assert.equal(fgid(218).note, undefined, 'reserved');
  assert.equal(FGID_TYPEFACES.size, 784);
});

test('registry entries whose hex value lacks the closing quote are read (re-review R5)', () => {
  assert.equal(fgid(216).note, 'Courier (Inclined, Bold, Normal)');
  assert.equal(fgid(217).note, 'Gothic Text (Inclined, Medium, Normal)');
});
