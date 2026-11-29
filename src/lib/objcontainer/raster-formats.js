/**
 * DIB and PCX images in object containers (T383; MO:DCA registry "Device Independent Bit Map (DIB),
 * Windows Version", "… OS/2 PM Version", "Paintbrush Picture File Format (PCX)").
 *
 * DIB: a BITMAPINFOHEADER (Windows, 40 bytes or longer) or BITMAPCOREHEADER (OS/2 PM, 12 bytes),
 * then the color table and the pixels; a BITMAPFILEHEADER ("BM") in front is skipped. Rows are
 * padded to 4 bytes and run bottom to top (top to bottom with a negative height). 1, 4, 8, 16, 24
 * and 32 bits per pel, uncompressed, RLE8, RLE4 and BITFIELDS.
 *
 * PCX: 128-byte header, run-length encoded scan lines of one or more planes; 1 bit (one plane:
 * bilevel, four planes: 16 colors), 2, 4 or 8 bits with the header or the 256-color palette at
 * the end of the file, and 8 bits in three planes (RGB).
 *
 * Bilevel images give their significant points as 1 bits (the darker of the two colors): the
 * others are background and stay transparent; all other images are opaque.
 */

/**
 * Reads a little-endian unsigned 16-bit number.
 * @param {Uint8Array} d Bytes.
 * @param {number} at Offset.
 * @returns {number} Value.
 */
function u16(d, at) { return d[at] | (d[at + 1] << 8); }

/**
 * Reads a little-endian signed 32-bit number.
 * @param {Uint8Array} d Bytes.
 * @param {number} at Offset.
 * @returns {number} Value.
 */
function s32(d, at) { return d[at] | (d[at + 1] << 8) | (d[at + 2] << 16) | (d[at + 3] << 24); }

/**
 * Brightness of an RGB color (for choosing the significant color of a bilevel image).
 * @param {number[]} c RGB.
 * @returns {number} Luma.
 */
const luma = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

/**
 * Tells whether data starts like a DIB: "BM", or a core or info header of a known size with one
 * plane and a valid bit count.
 * @param {Uint8Array} d Bytes.
 * @returns {boolean} True for a DIB.
 */
export function isDib(d) {
  const at = d[0] === 0x42 && d[1] === 0x4d ? 14 : 0; // the file header "BM" is followed by the DIB header
  if (d.length < at + 16) return false;
  const size = s32(d, at);
  if (size === 12) return u16(d, at + 8) === 1 && [1, 4, 8, 24].includes(u16(d, at + 10));
  return [40, 52, 56, 64, 108, 124].includes(size) && u16(d, at + 12) === 1 && [1, 4, 8, 16, 24, 32].includes(u16(d, at + 14));
}

/**
 * Tells whether data starts like a PCX file (manufacturer X'0A', RLE encoding, valid depth).
 * @param {Uint8Array} d Bytes.
 * @returns {boolean} True for a PCX file.
 */
export function isPcx(d) {
  return d.length > 128 && d[0] === 0x0a && [0, 2, 3, 4, 5].includes(d[1]) && d[2] === 1 && [1, 2, 4, 8].includes(d[3])
    && u16(d, 8) >= u16(d, 4) && u16(d, 10) >= u16(d, 6);
}

/**
 * Reads the size and depth of a DIB or PCX image from its header.
 * @param {Uint8Array} d Bytes.
 * @param {'dib'|'pcx'} format Format.
 * @returns {{width: number, height: number, xRes: number|null, yRes: number|null, bilevel: boolean}|null}
 *   Size in pels, resolution in dpi (null if not given) and whether it has one bit per pel.
 */
export function rasterHeader(d, format) {
  if (format === 'pcx') {
    if (!isPcx(d)) return null;
    const dpi = (v) => (v > 0 ? v : null);
    return { width: u16(d, 8) - u16(d, 4) + 1, height: u16(d, 10) - u16(d, 6) + 1, xRes: dpi(u16(d, 12)), yRes: dpi(u16(d, 14)), bilevel: d[3] === 1 && d[65] === 1 };
  }
  if (!isDib(d)) return null;
  const at = d[0] === 0x42 && d[1] === 0x4d ? 14 : 0;
  if (s32(d, at) === 12) return { width: u16(d, at + 4), height: u16(d, at + 6), xRes: null, yRes: null, bilevel: u16(d, at + 10) === 1 };
  const ppm = (v) => (v > 0 ? v * 0.0254 : null);
  return { width: s32(d, at + 4), height: Math.abs(s32(d, at + 8)), xRes: ppm(s32(d, at + 24)), yRes: ppm(s32(d, at + 28)), bilevel: u16(d, at + 14) === 1 };
}

/**
 * Builds the result for an image of palette indexes: bilevel for two-color images, else RGBA.
 * @param {number} width Width.
 * @param {number} height Height.
 * @param {(x: number, y: number) => number} index Palette index of a pel.
 * @param {number[][]} palette RGB colors.
 * @param {boolean} oneBit Whether the image has one bit per pel.
 * @returns {{bilevel?: object, rgba?: Uint8ClampedArray}} Pixels.
 */
function fromIndexes(width, height, index, palette, oneBit) {
  if (oneBit) {
    // The darker color is the significant one (drawn); the other one is background.
    const ink = luma(palette[0] ?? [0, 0, 0]) <= luma(palette[1] ?? [255, 255, 255]) ? 0 : 1;
    const rowBytes = Math.ceil(width / 8);
    const bits = new Uint8Array(rowBytes * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) if (index(x, y) === ink) bits[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
    }
    return { bilevel: { rowBytes, bits } };
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = palette[index(x, y)] ?? [0, 0, 0];
      const p = (y * width + x) * 4;
      rgba[p] = c[0]; rgba[p + 1] = c[1]; rgba[p + 2] = c[2]; rgba[p + 3] = 255;
    }
  }
  return { rgba };
}

/**
 * Decodes RLE8 or RLE4 DIB data into one byte per pel, rows bottom to top (as stored).
 * @param {Uint8Array} d Compressed data.
 * @param {number} width Width.
 * @param {number} height Height.
 * @param {4|8} bits Bits per pel.
 * @returns {Uint8Array} Palette indexes, row by row as stored.
 */
function decodeRle(d, width, height, bits) {
  const out = new Uint8Array(width * height);
  let x = 0;
  let y = 0;
  const put = (v) => { if (x < width && y < height) out[y * width + x] = v; x++; };
  for (let i = 0; i + 1 < d.length && y < height;) {
    const n = d[i];
    const v = d[i + 1];
    i += 2;
    if (n > 0) {
      for (let k = 0; k < n; k++) put(bits === 8 ? v : (k & 1 ? v & 15 : v >> 4));
    } else if (v === 0) { x = 0; y++; }
    else if (v === 1) break;
    else if (v === 2) { x += d[i]; y += d[i + 1]; i += 2; }
    else {
      // Absolute mode: v pels follow, padded to a 16-bit boundary.
      const bytes = bits === 8 ? v : Math.ceil(v / 2);
      for (let k = 0; k < v; k++) put(bits === 8 ? d[i + k] : (k & 1 ? d[i + (k >> 1)] & 15 : d[i + (k >> 1)] >> 4));
      i += bytes + (bytes & 1);
    }
  }
  return out;
}

/**
 * Reads a DIB image.
 * @param {Uint8Array} d Bytes.
 * @returns {{width: number, height: number, xRes: number|null, yRes: number|null,
 *   bilevel?: object, rgba?: Uint8ClampedArray, error: string|null}} Pixels.
 */
export function readDib(d) {
  const fail = (error) => ({ width: 0, height: 0, xRes: null, yRes: null, error });
  if (!isDib(d)) return fail('not a DIB image');
  const file = d[0] === 0x42 && d[1] === 0x4d;
  const at = file ? 14 : 0;
  const hs = s32(d, at);
  const core = hs === 12;
  const width = core ? u16(d, at + 4) : s32(d, at + 4);
  const rawHeight = core ? u16(d, at + 6) : s32(d, at + 8);
  const height = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  const bits = core ? u16(d, at + 10) : u16(d, at + 14);
  const compression = core ? 0 : s32(d, at + 16) >>> 0;
  const head = rasterHeader(d, 'dib');
  if (!width || !height) return fail('DIB without image size');
  // Color table: RGBTRIPLE (core) or RGBQUAD entries, blue first.
  let tableAt = at + hs;
  let masks = null;
  if (compression === 3) {
    masks = [s32(d, at + 40) >>> 0, s32(d, at + 44) >>> 0, s32(d, at + 48) >>> 0];
    if (hs === 40) tableAt += 12;
  }
  const entry = core ? 3 : 4;
  const used = core ? 0 : s32(d, at + 32) >>> 0;
  const count = bits <= 8 ? (used || 1 << bits) : 0;
  const palette = [];
  for (let i = 0; i < count; i++) palette.push([d[tableAt + i * entry + 2], d[tableAt + i * entry + 1], d[tableAt + i * entry]]);
  const dataAt = file ? s32(d, 10) : tableAt + count * entry;
  const stored = (y) => (topDown ? y : height - 1 - y);
  const result = { width, height, xRes: head.xRes, yRes: head.yRes, error: null };
  if (compression === 1 || compression === 2) {
    const idx = decodeRle(d.subarray(dataAt), width, height, compression === 1 ? 8 : 4);
    return { ...result, ...fromIndexes(width, height, (x, y) => idx[(height - 1 - y) * width + x], palette, false) };
  }
  if (compression !== 0 && compression !== 3) return fail(`DIB compression ${compression} not supported`);
  const stride = Math.ceil((width * bits) / 32) * 4;
  const row = (y) => dataAt + stored(y) * stride;
  if (bits <= 8) {
    const index = (x, y) => {
      const bit = x * bits;
      return (d[row(y) + (bit >> 3)] >> (8 - bits - (bit & 7))) & ((1 << bits) - 1);
    };
    return { ...result, ...fromIndexes(width, height, index, palette, bits === 1) };
  }
  const rgba = new Uint8ClampedArray(width * height * 4);
  // 16 and 32 bits: color masks (BITFIELDS), else 5-5-5 or blue, green, red and an unused byte.
  const field = (v, mask) => {
    if (!mask) return 0;
    let shift = 0;
    while (!((mask >>> shift) & 1)) shift++;
    const max = mask >>> shift;
    return Math.round((((v & mask) >>> shift) * 255) / max);
  };
  const m = masks ?? (bits === 16 ? [0x7c00, 0x03e0, 0x001f] : [0xff0000, 0x00ff00, 0x0000ff]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const at2 = row(y) + x * (bits >> 3);
      if (bits === 24) { rgba[p] = d[at2 + 2]; rgba[p + 1] = d[at2 + 1]; rgba[p + 2] = d[at2]; }
      else {
        const v = bits === 16 ? u16(d, at2) : (s32(d, at2) >>> 0);
        rgba[p] = field(v, m[0]); rgba[p + 1] = field(v, m[1]); rgba[p + 2] = field(v, m[2]);
      }
      rgba[p + 3] = 255;
    }
  }
  return { ...result, rgba };
}

/**
 * Reads a PCX image.
 * @param {Uint8Array} d Bytes.
 * @returns {{width: number, height: number, xRes: number|null, yRes: number|null,
 *   bilevel?: object, rgba?: Uint8ClampedArray, error: string|null}} Pixels.
 */
export function readPcx(d) {
  const head = rasterHeader(d, 'pcx');
  if (!head) return { width: 0, height: 0, xRes: null, yRes: null, error: 'not a PCX image' };
  const { width, height } = head;
  const bits = d[3];
  const planes = d[65];
  const lineBytes = u16(d, 66);
  // Run-length decoding: a byte with the two high bits set repeats the next byte (count in the low 6 bits).
  const total = lineBytes * planes * height;
  const data = new Uint8Array(total);
  let n = 0;
  let i = 128;
  while (n < total && i < d.length) {
    const b = d[i++];
    if ((b & 0xc0) === 0xc0) { const v = d[i++]; for (let k = b & 0x3f; k > 0 && n < total; k--) data[n++] = v; }
    else data[n++] = b;
  }
  const result = { width, height, xRes: head.xRes, yRes: head.yRes, error: null };
  const line = (y, plane) => (y * planes + plane) * lineBytes;
  if (bits === 8 && planes >= 3) {
    const rgba = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 4;
        rgba[p] = data[line(y, 0) + x]; rgba[p + 1] = data[line(y, 1) + x]; rgba[p + 2] = data[line(y, 2) + x]; rgba[p + 3] = 255;
      }
    }
    return { ...result, rgba };
  }
  // Palette: 256 colors after a X'0C' byte at the end (8 bits), else the 16-color header palette.
  let palette = [];
  if (bits === 8 && d.length >= 769 && d[d.length - 769] === 0x0c) {
    for (let k = 0; k < 256; k++) palette.push([...d.subarray(d.length - 768 + 3 * k, d.length - 765 + 3 * k)]);
  } else {
    for (let k = 0; k < 16; k++) palette.push([d[16 + 3 * k], d[17 + 3 * k], d[18 + 3 * k]]);
  }
  const oneBit = bits === 1 && planes === 1;
  // Black and white files often leave the header palette empty: 0 is black, 1 white.
  if (oneBit && palette[0].concat(palette[1]).every((v) => v === 0)) palette = [[0, 0, 0], [255, 255, 255]];
  if (bits === 8 && palette.length < 256) return { ...result, error: 'PCX 256-color palette missing' };
  const index = (x, y) => {
    let v = 0;
    for (let pl = 0; pl < planes; pl++) {
      const bit = x * bits;
      const s = (data[line(y, pl) + (bit >> 3)] >> (8 - bits - (bit & 7))) & ((1 << bits) - 1);
      v |= s << (pl * bits);
    }
    return v;
  };
  return { ...result, ...fromIndexes(width, height, index, palette, oneBit) };
}
