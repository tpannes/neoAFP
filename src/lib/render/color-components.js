/**
 * Components of an extended color (PTOCA "Set Extended Text Color", GOCA GSPCOL, MO:DCA Color
 * Specification X'4E'): COLSIZE1–4 give the bits of each component; every component is a
 * right-aligned value padded to whole bytes, the components follow one another (T418).
 */

/**
 * Reads the components of an extended color.
 * @param {Uint8Array} d Data from the reserved byte before COLSPCE: reserved, COLSPCE, 4 reserved,
 *   COLSIZE1–4, then the color value.
 * @returns {{space: number, sizes: number[], values: number[], max: number[]}} Color space,
 *   bits per component (components with 0 bits are left out at the end), values and their maxima.
 */
export function colorComponents(d) {
  const space = d[1];
  const sizes = [d[6], d[7], d[8], d[9]].map((v) => v ?? 0);
  const values = [];
  const max = [];
  let at = 10;
  for (const bits of sizes) {
    const bytes = Math.ceil(bits / 8);
    let v = 0;
    for (let k = 0; k < bytes; k++) v = v * 256 + (d[at + k] ?? 0);
    at += bytes;
    const top = bits ? 2 ** bits - 1 : 0;
    values.push(bits ? v % (top + 1) : 0);
    max.push(top);
  }
  return { space, sizes, values, max };
}

/**
 * A signed component (CIELAB a* and b*) in the range −127 … +127: the value is a two's
 * complement number of its bit size, scaled from ±(2^(n−1) − 1) (8 bits: −128 … +127 as is).
 * @param {number} v Unsigned value.
 * @param {number} bits Bit size.
 * @returns {number} Signed value scaled to −127 … +127 (−128 kept for 8 bits).
 */
export function signedComponent(v, bits) {
  if (!bits) return 0;
  const half = 2 ** (bits - 1);
  const signed = v >= half ? v - 2 * half : v;
  return bits === 8 ? signed : (signed * 127) / (half - 1 || 1);
}
