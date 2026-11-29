/**
 * Anamorphic scaling of outline fonts (T386): the Font Horizontal Scale Factor X'5D' on MCF-2
 * (else FtWidth of X'1F') stretches the characters by horizontal / vertical size; equal sizes keep
 * the font uniform. Uses the public outline sample, whose MCF-2 groups carry X'5D' equal to the
 * height, and doubles the scale factor in place.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { decodeMCF2 } from '../../src/lib/modca/structures.js';

const SAMPLE = new URL('../../samples/neoAFP-Energy-Outline-Duplex-2026.afp', import.meta.url);

/**
 * Doubles every X'5D' value in the MCF-2 fields of an AFP file.
 * @param {Uint8Array} b File bytes.
 * @returns {Uint8Array} Changed copy.
 */
function stretched(b) {
  const out = Uint8Array.from(b);
  for (let p = 0; p + 9 <= out.length && out[p] === 0x5a;) {
    const len = (out[p + 1] << 8) | out[p + 2];
    if (out[p + 3] === 0xd3 && out[p + 4] === 0xab && out[p + 5] === 0x8a) {
      for (let q = p + 9; q + 4 <= p + 1 + len; q++) {
        if (out[q] === 0x04 && out[q + 1] === 0x5d) {
          const v = ((out[q + 2] << 8) | out[q + 3]) * 2;
          out[q + 2] = v >> 8;
          out[q + 3] = v & 0xff;
          q += 3;
        }
      }
    }
    p += 1 + len;
  }
  return out;
}

/**
 * First glyph run of page 1.
 * @param {Uint8Array} bytes File bytes.
 * @returns {Promise<object>} Glyph run.
 */
async function firstRun(bytes) {
  const ws = createWorkspace();
  await ws.addFiles([createBufferSource(bytes, 'o.afp')], 'file');
  const m = await ws.getRenderModel(ws.listDocuments()[0].id, 1);
  return m.items.find((i) => i.type === 'glyphRun' && i.dx.length > 3);
}

test('MCF-2 reads the horizontal scale factor, else FtWidth', () => {
  const group = (...t) => Uint8Array.of(0, 2 + t.length, ...t);
  const x1f = [0x14, 0x1f, 0, 0, 0, 200, 0, 100, ...Array(12).fill(0)];
  assert.equal(decodeMCF2(group(...x1f, 0x04, 0x5d, 0x01, 0x2c))[0].width, 300);
  assert.equal(decodeMCF2(group(...x1f))[0].width, 100);
});

test('a doubled scale factor doubles the advances and stretches the characters', async () => {
  const bytes = new Uint8Array(await readFile(SAMPLE));
  const plain = await firstRun(bytes);
  const wide = await firstRun(stretched(bytes));
  assert.equal(plain.font.stretch, undefined);
  assert.equal(wide.font.stretch, 2);
  const span = (r) => r.dx[r.dx.length - 1] - r.dx[0];
  assert.ok(Math.abs(span(wide) - 2 * span(plain)) < 1);
});
