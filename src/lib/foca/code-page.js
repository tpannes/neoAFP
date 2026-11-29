/**
 * AFP code page resources: tables that say which character each byte value (code point) of the
 * text stands for. Characters are named by an 8-character Graphic Character Global Identifier
 * (GCGID), e.g. "LA010000" for small a; fonts look up glyphs by these names.
 *
 * Fields (FOCA Reference, "Begin Code Page", "Code Page Descriptor", "Code Page Control",
 * "Code Page Index"):
 * - CPD: description (32 bytes EBCDIC), GCGID length (2), number of code points (4),
 *   GCSGID (2), CPGID (2) — CPGID 0 means "not specified" (common in practice).
 * - CPC: default character GCGID (8), flags (1), CPI repeating group length (1: X'0A'
 *   single-byte, X'0B' double-byte code points; X'FE' single-byte and X'FF' double-byte with
 *   Unicode scalar values), variable-space section (1) and code point (1), flags (1), and with
 *   X'FE'/X'FF' the 4-byte Unicode value of the default character.
 * - CPI: repeating groups of GCGID (8), flags (1), code point (1 or 2 bytes); with X'FE'/X'FF'
 *   followed by a count (1) and that many 4-byte Unicode scalar values (variable length).
 */

import { collectFields, fieldData } from '../modca/access.js';
import { u, ebcdicName } from '../modca/bytes.js';

const BCP = 0xd3a887;
const CPD = 0xd3a687;
const CPC = 0xd3a787;
const CPI = 0xd38c87;

/**
 * @typedef {object} CodePage
 * @property {string} name Resource name, e.g. "T1V10500".
 * @property {string} description Description from the descriptor.
 * @property {number} cpgid Code page global identifier (0 = not specified).
 * @property {number} gcsgid Graphic character set identifier.
 * @property {boolean} doubleByte True if code points are two bytes.
 * @property {string} defaultGcgid Character used for undefined code points.
 * @property {number|null} variableSpace Code point of the variable space character.
 * @property {string|null} defaultUnicode Unicode text of the default character, if the code page gives it.
 * @property {number} useFlags Code Page Use Flags (CPC byte 12; bit 4 X'08' = variable space enabled).
 * @property {number} defaultFlags Default Character Use Flags (CPC byte 8).
 * @property {Map<number, {gcgid: string, flags: number, unicode?: string}>} map Code point → character
 *   (with its Unicode text when the code page gives it).
 */

/**
 * Reads a code page resource.
 * @param {import('../modca/access.js').FileRecord} file File containing the code page.
 * @param {number} beginRow Row of its Begin Code Page field.
 * @returns {Promise<CodePage>} The code page.
 */
export async function readCodePage(file, beginRow) {
  const name = ebcdicName(await fieldData(file, beginRow));
  const fields = await collectFields(file, beginRow, new Set([CPD, CPC, CPI]));
  const cp = {
    name,
    description: '',
    cpgid: 0,
    gcsgid: 0,
    doubleByte: false,
    defaultGcgid: null,
    defaultUnicode: null,
    defaultFlags: 0,
    useFlags: 0x08,
    variableSpace: null,
    map: new Map(),
  };
  let withUnicode = false;
  let rgLen = 10;
  for (const { id, data } of fields) {
    if (id === CPD) {
      cp.description = ebcdicName(data, 0, 32);
      cp.gcsgid = u(data, 38, 2);
      cp.cpgid = u(data, 40, 2);
    } else if (id === CPC) {
      cp.defaultGcgid = ebcdicName(data, 0, 8) || null;
      cp.defaultFlags = data[8] ?? 0;
      rgLen = data[9] || 10;
      withUnicode = rgLen === 0xfe || rgLen === 0xff;
      cp.doubleByte = rgLen === 0x0b || rgLen === 0xff || rgLen === 0x0f;
      // Variable space character: section number (byte 10) and code point (byte 11).
      cp.variableSpace = data.length > 11 ? (cp.doubleByte ? u(data, 10, 2) : data[11]) : null;
      if (data.length > 12) cp.useFlags = data[12];
      if (withUnicode && data.length >= 17) cp.defaultUnicode = unicodeText([u(data, 13, 4)]);
    } else if (id === CPI) {
      const cpLen = cp.doubleByte ? 2 : 1;
      for (let pos = 0; pos + 9 + cpLen <= data.length;) {
        const gcgid = ebcdicName(data, pos, 8);
        const flags = data[pos + 8];
        const codePoint = cp.doubleByte ? u(data, pos + 9, 2) : data[pos + 9];
        const entry = { gcgid, flags };
        if (withUnicode) {
          // Variable length: count, then count 4-byte Unicode scalar values (FOCA "CPI").
          const at = pos + 9 + cpLen;
          const count = data[at] ?? 0;
          const values = [];
          for (let k = 0; k < count && at + 1 + 4 * k + 4 <= data.length; k++) values.push(u(data, at + 1 + 4 * k, 4));
          if (values.length) entry.unicode = unicodeText(values);
          pos = at + 1 + 4 * count;
        } else {
          pos += rgLen;
        }
        cp.map.set(codePoint, entry);
      }
    }
  }
  return cp;
}

/**
 * Turns Unicode scalar values into text (surrogates and values beyond U+10FFFF are left out).
 * @param {number[]} values Scalar values.
 * @returns {string|null} Text, or null if none is valid.
 */
function unicodeText(values) {
  const ok = values.filter((v) => v <= 0x10ffff && !(v >= 0xd800 && v <= 0xdfff));
  return ok.length ? String.fromCodePoint(...ok) : null;
}

/**
 * Tells whether a file starts with a code page (used when a resource is looked up by name).
 * @param {number} id Begin field identifier.
 * @returns {boolean} True for Begin Code Page.
 */
export function isCodePageBegin(id) {
  return id === BCP;
}
