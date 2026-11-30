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
  return decodeSvgBytes(data);
}

/**
 * Decodes SVG bytes as XML does (XML 1.0 section 4.3.3 and appendix F): a byte order mark
 * (UTF-8, UTF-16 in either byte order), UTF-16 without one ("<?" as 00 3C 00 3F or 3C 00 3F 00),
 * or the encoding of the XML declaration; UTF-8 otherwise (re-review W2). The text is passed on
 * as UTF-8, so the declaration then names UTF-8.
 * @param {Uint8Array} d Bytes.
 * @returns {string} Text.
 */
export function decodeSvgBytes(d) {
  const decode = (label, from = 0) => {
    try {
      return new TextDecoder(label).decode(d.subarray(from));
    } catch {
      return new TextDecoder('utf-8').decode(d.subarray(from));
    }
  };
  let text;
  if (d[0] === 0xfe && d[1] === 0xff) text = decode('utf-16be', 2);
  else if (d[0] === 0xff && d[1] === 0xfe) text = decode('utf-16le', 2);
  else if (d[0] === 0xef && d[1] === 0xbb && d[2] === 0xbf) text = decode('utf-8', 3);
  else if (d[0] === 0x00 && d[1] === 0x3c && d[2] === 0x00 && d[3] === 0x3f) text = decode('utf-16be');
  else if (d[0] === 0x3c && d[1] === 0x00 && d[2] === 0x3f && d[3] === 0x00) text = decode('utf-16le');
  else {
    // The whole XML declaration, however much white space it holds (M2): up to its "?>".
    const head = new TextDecoder('latin1').decode(d.subarray(0, xmlDeclarationEnd(d)));
    const label = /^\s*<\?xml\b[^>]*?\sencoding\s*=\s*["']([A-Za-z0-9._:-]+)["']/.exec(head)?.[1] ?? 'utf-8';
    text = decode(/^utf-?16/i.test(label) ? 'utf-8' : label);
  }
  return text.replace(/^(\s*<\?xml\b[^>]*?\sencoding\s*=\s*)(["'])[^"']*\2/, '$1"UTF-8"');
}

/**
 * End of the XML declaration at the start of single-byte or UTF-8 data.
 * @param {Uint8Array} d Bytes.
 * @returns {number} Offset after its "?>", or 0 without a declaration.
 */
function xmlDeclarationEnd(d) {
  let i = 0;
  while (i < d.length && (d[i] === 0x20 || d[i] === 0x09 || d[i] === 0x0a || d[i] === 0x0d)) i++;
  if (!(d[i] === 0x3c && d[i + 1] === 0x3f && d[i + 2] === 0x78 && d[i + 3] === 0x6d && d[i + 4] === 0x6c)) return 0;
  for (let j = i + 5; j + 1 < d.length; j++) if (d[j] === 0x3f && d[j + 1] === 0x3e) return j + 2;
  return 0;
}

/**
 * The attributes of a start tag, one after the other, so that a value is never read as an
 * attribute (M1: class="legend width='12'" holds no width).
 * @param {string} tag Start tag.
 * @returns {{name: string, value: string, start: number, end: number}[]} Attributes with the
 *   position of each (from its leading white space to its closing quote) in the tag.
 */
function attributes(tag) {
  const out = [];
  const re = /(\s+)([^\s=/>]+)\s*=\s*("[^"]*"|'[^']*')/y;
  re.lastIndex = /^<[^\s/>]+/.exec(tag)?.[0].length ?? 0;
  for (let m; (m = re.exec(tag));) out.push({ name: m[2], value: m[3].slice(1, -1), start: m.index, end: re.lastIndex });
  return out;
}

/**
 * The start tag of the root svg element: the first <svg …> outside comments, processing
 * instructions, the DOCTYPE and CDATA sections (re-review R4: a comment such as `<!-- <svg> -->`
 * before the root must not receive the size or the fonts). Attribute values may hold ">". The
 * root may carry a namespace prefix (`<s:svg xmlns:s="http://www.w3.org/2000/svg">`, V2).
 * @param {string} text SVG text.
 * @returns {{tag: string, prefix: string, start: number, end: number}|null} The tag, its
 *   namespace prefix ('' without one) and its position, or null.
 */
function rootTag(text) {
  const re = /<!--[\s\S]*?(?:-->|$)|<\?[\s\S]*?(?:\?>|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|(<(?:([A-Za-z_][\w.-]*):)?svg\b(?:[^>"']|"[^"]*"|'[^']*')*>)/gi;
  for (let m; (m = re.exec(text));) {
    if (m[1]) return { tag: m[1], prefix: m[2] ?? '', start: m.index, end: m.index + m[1].length };
    if (m[0] === '') re.lastIndex++;
  }
  return null;
}

/**
 * Replaces the start tag of the root svg element.
 * @param {string} text SVG text.
 * @param {(tag: string, prefix: string) => string} change New tag from the old one and its
 *   namespace prefix.
 * @returns {string} Changed text (unchanged without a root svg element).
 */
function replaceRootTag(text, change) {
  const root = rootTag(text);
  return root ? text.slice(0, root.start) + change(root.tag, root.prefix) + text.slice(root.end) : text;
}

/**
 * Reads the absolute width and height of the outermost svg element.
 * @param {string} text SVG text.
 * @returns {{width: number, height: number}|null} Size in page units (1/1440 inch), or null if
 *   width or height is missing, relative (%, em, ex) or not positive.
 */
export function svgSize(text) {
  const tag = rootTag(text)?.tag;
  if (!tag) return null;
  const attrs = attributes(tag);
  const length = (name) => {
    const value = attrs.find((a) => a.name === name)?.value;
    const m = value === undefined ? null : /^\s*([0-9.]+(?:e[-+]?\d+)?)\s*(px|in|cm|mm|pt|pc)?\s*$/i.exec(value);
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
  return replaceRootTag(text, (tag) => {
    // Only the width and height attributes go, not text inside other values (M1).
    let bare = tag;
    for (const a of attributes(tag).reverse()) if (a.name === 'width' || a.name === 'height') bare = bare.slice(0, a.start) + bare.slice(a.end);
    return bare.replace(/^<([\w.-]+:)?svg/i, (start) => `${start} width="${width}" height="${height}"`);
  });
}

/** Generic CSS font families: the browser has these itself. */
const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'inherit', 'initial']);

/**
 * The font families an SVG asks for (font-family attributes and style properties).
 * @param {string} text SVG text.
 * @returns {string[]} Family names, without generic families.
 */
export function svgFontFamilies(text) {
  const out = new Set();
  // As an attribute (font-family="…") or a CSS property (font-family: …, in style attributes and
  // style elements; names may be quoted).
  // Attribute values may hold names in the other kind of quotes (font-family="'A B',serif",
  // font-family='"A B",serif'); CSS values stop at ; } or the end of a style attribute (T435).
  const unq = (v) => v.replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  for (const m of text.matchAll(/font-family\s*(?:=\s*(?:"([^"]*)"|'([^']*)')|:\s*((?:"[^"]*"|'[^']*'|[^;>}"'])+))/gi)) {
    for (const name of unq(m[1] ?? m[2] ?? m[3]).split(',')) {
      const n = name.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
      if (n && !GENERIC.has(n.toLowerCase())) out.add(n);
    }
  }
  return [...out];
}

/**
 * Base64 of bytes (works in browsers and Node.js).
 * @param {Uint8Array} bytes Bytes.
 * @returns {string} Base64 text.
 */
function base64(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * Puts fonts into an SVG as @font-face rules with data URIs, so that an SVG drawn as an image
 * (which cannot load anything) uses the TrueType/OpenType fonts of the AFP resources (AFPC SVG
 * Subset: "The SVG renderer will have access to all OTF/TTF fonts referenced as secondary
 * resources", T425).
 * @param {string} text SVG text.
 * @param {{family: string, bytes: Uint8Array, weight?: string, style?: string}[]} fonts Fonts with
 *   the family name the SVG uses.
 * @returns {string} SVG text with a style element after the root's start tag.
 */
export function withSvgFonts(text, fonts) {
  if (!fonts.length) return text;
  const rules = fonts.map((f) => `@font-face{font-family:"${f.family.replace(/"/g, '')}";src:url(data:font/ttf;base64,${base64(f.bytes)});font-weight:${f.weight ?? 'normal'};font-style:${f.style ?? 'normal'}}`);
  // A style element in the namespace of the root: with a prefixed root, an unprefixed <style>
  // would not be an SVG element (re-review V2).
  return replaceRootTag(text, (tag, prefix) => {
    const style = prefix ? `${prefix}:style` : 'style';
    return `${tag}<${style}>${rules.join('')}</${style}>`;
  });
}

/**
 * Makes every systemLanguage test fail, as if no system language were known: the AFPC SVG
 * Subset ("Conditional Processing") asks the renderer to report no system language, so that a
 * <switch> shows the same branch everywhere, whatever language the browser has (re-review V3).
 * The language of the neoAFP interface plays no part in drawing a document. Only systemLanguage
 * attributes of elements change: text, comments, CDATA and other attribute values stay as they
 * are, even when they hold the same characters (re-review W1).
 * @param {string} text SVG text.
 * @returns {string} Text whose systemLanguage attributes name no language ("zxx": no linguistic
 *   content, which no browser reports as its language).
 */
export function withoutSystemLanguage(text) {
  const markup = /<!--[\s\S]*?(?:-->|$)|<\?[\s\S]*?(?:\?>|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<!DOCTYPE(?:[^[>]|\[[\s\S]*?\])*>|<[A-Za-z_][\w.:-]*(?:\s+[\w.:-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?>/g;
  return text.replace(markup, (m) => {
    if (!/^<[A-Za-z_]/.test(m)) return m;
    // Attribute by attribute, so that a value is never read as an attribute name.
    return m.replace(/(\s+)([\w.:-]+)(\s*=\s*)("[^"]*"|'[^']*')/g, (a, space, name, eq) => (name === 'systemLanguage' ? `${space}${name}${eq}"zxx"` : a));
  });
}
