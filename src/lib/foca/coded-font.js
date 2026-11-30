/**
 * AFP coded fonts: a coded font names the pair (font character set, code page) that together
 * turn text bytes into glyphs. Documents usually refer to coded fonts (names starting "X0",
 * "X1" …), which point to a character set ("C0…") and a code page ("T1…").
 *
 * Fields (FOCA Reference, "Begin Coded Font", "Coded Font Control", "Coded Font Index"):
 * - CFC: repeating group length (1, normally X'19' = 25), retired byte, optional Metric
 *   Adjustment triplet X'79'.
 * - CFI: repeating groups of font character set name (8), code page name (8), specified
 *   vertical size (2), specified horizontal scale (2), reserved (4), section number (1).
 */

import { collectFields, fieldData } from '../modca/access.js';
import { u, s, ebcdicName } from '../modca/bytes.js';

const CFC = 0xd3a78a;
const CFI = 0xd38c8a;

/**
 * @typedef {object} CodedFont
 * @property {string} name Coded font name.
 * @property {{fcsName: string, cpName: string, verticalSize: number, horizontalScale: number,
 *   section: number}[]} parts Character set and code page per section (one for single-byte fonts).
 * @property {{hInc: number, vInc: number, hBase: number, vBase: number}|null} metricAdjustment
 *   Metric Adjustment triplet X'79' in 1/1440 inch: uniform character increment and baseline
 *   offset adjustment for horizontal and vertical writing (0 = not adjusted).
 */

/**
 * Specified Vertical Font Size of the Coded Font Index (FOCA, CFI bytes 16–17): 1/20 point
 * (1/1440 inch), 0 = none. FOCA allows 1–65,535 and recommends at most 32,767; some generators
 * write X'FFF0' (or X'FFFF') in outline coded fonts to say "no size", so only these two values
 * besides 0 give no size (T423, maintainer decision 2026-11-30).
 * @param {number} value CFI value.
 * @returns {number|null} Size in 1/1440 inch, or null.
 */
export function specifiedSize(value) {
  return value > 0 && value !== 0xfff0 && value !== 0xffff ? value : null;
}

/**
 * Reads a coded font resource.
 * @param {import('../modca/access.js').FileRecord} file File containing the coded font.
 * @param {number} beginRow Row of its Begin Coded Font field.
 * @returns {Promise<CodedFont>} The coded font.
 */
export async function readCodedFont(file, beginRow) {
  const name = ebcdicName(await fieldData(file, beginRow));
  let rgLen = 25;
  const parts = [];
  let metricAdjustment = null;
  for (const { id, data } of await collectFields(file, beginRow, new Set([CFC, CFI]))) {
    if (id === CFC) {
      rgLen = data[0] || 25;
      // Metric Adjustment triplet X'79' (FOCA): unit base X'00' (10 inches), X/Y units per
      // unit base, then four signed values.
      for (let p = 2; p + 2 <= data.length;) {
        const len = data[p];
        if (len < 2 || p + len > data.length) break;
        if (data[p + 1] === 0x79 && len >= 15 && u(data, p + 3, 2) && u(data, p + 5, 2)) {
          const kx = 14400 / u(data, p + 3, 2);
          const ky = 14400 / u(data, p + 5, 2);
          metricAdjustment = { hInc: s(data, p + 7, 2) * kx, vInc: s(data, p + 9, 2) * ky, hBase: s(data, p + 11, 2) * ky, vBase: s(data, p + 13, 2) * kx };
        }
        p += len;
      }
    }
    else {
      for (let pos = 0; pos + 17 <= data.length; pos += rgLen) {
        parts.push({
          fcsName: ebcdicName(data, pos, 8),
          cpName: ebcdicName(data, pos + 8, 8),
          verticalSize: u(data, pos + 16, 2),
          horizontalScale: u(data, pos + 18, 2),
          section: data[pos + 24] ?? 0,
        });
      }
    }
  }
  return { name, parts, metricAdjustment };
}
