/**
 * SVG objects (AFPC SVG Subset, T360): the text of an SVG or gzip-compressed SVGZ object and the
 * absolute size of its viewport (MO:DCA registry "AFPC SVG Subset": 1 px = 1/96 inch).
 */

/** Inches per unit of the absolute SVG length units. */
const INCHES = { px: 1 / 96, in: 1, cm: 1 / 2.54, mm: 1 / 25.4, pt: 1 / 72, pc: 1 / 6, '': 1 / 96 };

/**
 * Returns the SVG text, decompressing SVGZ (gzip) data.
 * @param {Uint8Array} bytes Container data.
 * @returns {Promise<string|null>} SVG text, or null if the data cannot be decompressed.
 */
export async function svgText(bytes) {
  let data = bytes;
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      return null;
    }
  }
  return new TextDecoder('utf-8').decode(data);
}

/**
 * Reads the absolute width and height of the outermost svg element.
 * @param {string} text SVG text.
 * @returns {{width: number, height: number}|null} Size in page units (1/1440 inch), or null if
 *   width or height is missing, relative (%, em, ex) or not positive.
 */
export function svgSize(text) {
  const tag = /<svg\b[^>]*>/i.exec(text.replace(/<!--[\s\S]*?-->/g, ''))?.[0];
  if (!tag) return null;
  const length = (name) => {
    const m = new RegExp(`\\s${name}\\s*=\\s*["']\\s*([0-9.]+(?:e[-+]?\\d+)?)\\s*(px|in|cm|mm|pt|pc)?\\s*["']`, 'i').exec(tag);
    return m ? Math.round(Number(m[1]) * INCHES[(m[2] ?? '').toLowerCase()] * 1440 * 1000) / 1000 : null;
  };
  const width = length('width');
  const height = length('height');
  return width > 0 && height > 0 ? { width, height } : null;
}

/**
 * Sets the width and height of the outermost svg element (the presentation space; the viewBox
 * scales the drawing into it).
 * @param {string} text SVG text.
 * @param {number} width Width in CSS pixels.
 * @param {number} height Height in CSS pixels.
 * @returns {string} Changed text.
 */
export function withSvgSize(text, width, height) {
  return text.replace(/<svg\b[^>]*>/i, (tag) => {
    const bare = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '');
    return bare.replace(/^<svg/i, `<svg width="${width}" height="${height}"`);
  });
}
