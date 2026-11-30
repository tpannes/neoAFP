/**
 * SVG objects (T360, AFPC SVG Subset): recognized by OID or content (also gzip-compressed),
 * presentation space from X'9C' on the Include Object, else the SVG's absolute size (1 px = 1/96
 * inch), else the including page; the viewer gets the SVG text.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { containerFormat } from '../../src/lib/objcontainer/object-container.js';
import { svgSize, svgText, withSvgSize, withSvgFonts, withoutSystemLanguage } from '../../src/lib/objcontainer/svg.js';
import { bytes, field, uint, ebcdic, triplet, group, resource, resourceGroup, documentOf, environmentGroup, ID } from '../helpers/afp-builder.js';

const enc = (s) => new TextEncoder().encode(s);
const SVG_OID = triplet(0x10, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06, 0x07, 0x2b, 0x12, 0x00, 0x04, 0x01, 0x01, 68, ...Array(7).fill(0));

/**
 * Compresses with gzip.
 * @param {Uint8Array} data Data.
 * @returns {Promise<Uint8Array>} gzip bytes.
 */
async function gzip(data) {
  return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}

test('sizes, format detection and SVGZ', async () => {
  assert.deepEqual(svgSize('<?xml version="1.0"?><!-- <svg width="1px"> --><svg xmlns="x" width="2in" height="96px">'), { width: 2880, height: 1440 });
  assert.deepEqual(svgSize('<svg width="25.4mm" height="72pt"/>'), { width: 1440, height: 1440 });
  assert.equal(svgSize('<svg width="100%" height="50%"/>'), null);
  assert.equal(svgSize('<svg viewBox="0 0 10 10"/>'), null);
  assert.equal(withSvgSize('<svg width="1" viewBox="0 0 1 1"><svg width="9"/></svg>', 20, 10), '<svg width="20" height="10" viewBox="0 0 1 1"><svg width="9"/></svg>');
  assert.equal(containerFormat(enc('﻿<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>')), 'svg');
  assert.equal(containerFormat(enc('<html/>')), 'other');
  const z = await gzip(enc('<svg/>'));
  assert.equal(containerFormat(z, '1.3.18.0.4.1.1.68'), 'svg');
  assert.equal(await svgText(z), '<svg/>');
});

/**
 * Renders a page that includes an SVG container resource.
 * @param {string|Uint8Array} svg SVG text, or its bytes in another encoding.
 * @param {Uint8Array} [ps] X'9C' triplet on the IOB.
 * @returns {Promise<object>} The image item.
 */
async function svgItem(svg, ps = bytes()) {
  const name = ebcdic('SVG00001', 8);
  const container = bytes(field(ID.BOC, bytes(name, SVG_OID)), field(ID.OCD, await gzip(typeof svg === 'string' ? enc(svg) : svg)), field(ID.EOC, name));
  // IOB at (0, 0), area 2 × 1 inch, mapping "position" (X'00') so the presentation space keeps its size.
  const iob = field('D3AFC3', bytes(ebcdic('SVG00001', 8), 0x00, 0x92, uint(0, 3), uint(0, 3), uint(0, 2), uint(0x2d00, 2), uint(0, 3), uint(0, 3), 0x01,
    triplet(0x4b, 0x00, 0x00, uint(14400, 2), uint(14400, 2)), triplet(0x4c, 0x02, uint(2880, 3), uint(1440, 3)), triplet(0x04, 0x00), ps));
  const doc = bytes(resourceGroup(resource('SVG00001', 0x92, container)), documentOf('SVGDOC', group(ID.BPG, 'PAGE0001', environmentGroup(), iob)));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(doc, 'svg.afp')], 'file');
  const item = (await ws.getRenderModel(ws.listDocuments()[0]?.id ?? f.id, 1)).items.find((i) => i.type === 'image');
  const px = await ws.getImagePixels(item.imageRef);
  return { item, text: new TextDecoder().decode(px.encodedBytes), mime: px.mimeType };
}

test('presentation space: X\'9C\', else the SVG size, else the page', async () => {
  const own = await svgItem('<svg xmlns="http://www.w3.org/2000/svg" width="1in" height="0.5in"/>');
  assert.deepEqual([own.item.rect.width, own.item.rect.height, own.item.svgSize.width, own.item.svgSize.height], [1440, 720, 96, 48]);
  assert.equal(own.mime, 'image/svg+xml');
  assert.match(own.text, /width="1in"/);
  // X'9C': 1440 units per 10 inches, 288 × 144 units = 2 × 1 inch, overrides the SVG's size.
  const ps = triplet(0x9c, 0, 0, 0x01, 0x00, 0x00, uint(1440, 2), uint(1440, 2), uint(288, 3), uint(144, 3));
  const given = await svgItem('<svg xmlns="http://www.w3.org/2000/svg" width="1in" height="0.5in"/>', ps);
  assert.deepEqual([given.item.rect.width, given.item.rect.height], [2880, 1440]);
  const page = await svgItem('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>');
  assert.deepEqual([page.item.rect.width, page.item.rect.height], [11906, 16838]);
});

test('SVG fonts: families are found and AFP font resources are embedded (T425, external review P02)', async () => {
  const { svgFontFamilies, withSvgFonts } = await import('../../src/lib/objcontainer/svg.js');
  const { containerPixels } = await import('../../src/lib/objcontainer/object-container.js');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text font-family="Corporate Sans, sans-serif">A</text><text style="font-family: \'Head Line\'; fill: red">B</text></svg>';
  assert.deepEqual(svgFontFamilies(svg), ['Corporate Sans', 'Head Line']);
  const out = withSvgFonts(svg, [{ family: 'Corporate Sans', bytes: Uint8Array.of(1, 2, 3) }]);
  assert.match(out, /^<svg[^>]*><style>@font-face\{font-family:"Corporate Sans";src:url\(data:font\/ttf;base64,AQID\)/);
  // A container whose OEG maps a font by full name (MDR, FQN X'DE'), and an SVG naming another.
  const fqn = triplet(0x02, 0xde, 0x00, ...ebcdic('MAPPED FONT'));
  const mdr = field('D3ABC3', bytes(uint(2 + fqn.length, 2), fqn));
  const name = ebcdic('SVG00002', 8);
  const container = bytes(field(ID.BOC, bytes(name, SVG_OID)), group('D3A8C7', 'OEG00001', mdr), field(ID.OCD, enc(svg)), field(ID.EOC, name));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(documentOf('SVGDOC', group(ID.BPG, 'PAGE0001', environmentGroup(), container)), 'svg.afp')], 'file');
  const file = ws.getFileRecord(f.id);
  const row = [...Array(file.index.count).keys()].find((r) => file.index.id[r] === 0xd3a892);
  const asked = [];
  const px = await containerPixels(file, row, 1, async (n) => { asked.push(n); return n === 'MAPPED FONT' || n === 'Corporate Sans' ? Uint8Array.of(9) : null; });
  const text = new TextDecoder().decode(px.encodedBytes);
  assert.deepEqual(asked, ['MAPPED FONT', 'Corporate Sans', 'Head Line']);
  assert.match(text, /font-family:"MAPPED FONT"/);
  assert.match(text, /font-family:"Corporate Sans"/);
});

test('font-family values with names in quotes find the same font (T435, re-review N4)', async () => {
  const { svgFontFamilies } = await import('../../src/lib/objcontainer/svg.js');
  for (const tag of ['<text font-family="Liberation Sans,serif">', '<text font-family="\'Liberation Sans\',serif">',
    '<text font-family=\'"Liberation Sans", serif\'>', '<text font-family="&quot;Liberation Sans&quot;">']) {
    assert.deepEqual(svgFontFamilies(tag), ['Liberation Sans'], tag);
  }
  assert.deepEqual(svgFontFamilies('<style>text{font-family:"Corp Sans",sans-serif}</style>'), ['Corp Sans']);
});

test('comments, processing instructions and the DOCTYPE before the root are skipped (re-review R4)', () => {
  const root = '<svg xmlns="http://www.w3.org/2000/svg" data-note="a>b" width="360" height="60"><text>x</text></svg>';
  const font = [{ family: 'Liberation Sans', bytes: Uint8Array.of(1, 2, 3) }];
  for (const pre of ['<!-- <svg> -->', '<?xml version="1.0"?><?pi <svg width="1"> ?>', '<!DOCTYPE svg [<!ENTITY e "<svg>">]>', '']) {
    const text = pre + root;
    assert.deepEqual(svgSize(text), { width: 5400, height: 900 }, pre);
    const sized = withSvgSize(text, 10, 20);
    assert.ok(sized.startsWith(pre), `prefix unchanged: ${pre}`);
    assert.match(sized.slice(pre.length), /^<svg width="10" height="20" xmlns="[^"]+" data-note="a>b">/);
    const withFont = withSvgFonts(text, font);
    assert.ok(withFont.startsWith(pre), `prefix unchanged: ${pre}`);
    assert.ok(withFont.includes('data-note="a>b" width="360" height="60"><style>@font-face{font-family:"Liberation Sans"'), pre);
  }
});

test('a root with a namespace prefix gets the size and the fonts, in its namespace (re-review V2)', () => {
  const text = '<s:svg xmlns:s="http://www.w3.org/2000/svg" width="360" height="60"><s:text font-family="Liberation Sans">AFP</s:text></s:svg>';
  assert.deepEqual(svgSize(text), { width: 5400, height: 900 });
  assert.match(withSvgSize(text, 10, 20), /^<s:svg width="10" height="20" xmlns:s="[^"]+">/);
  const withFont = withSvgFonts(text, [{ family: 'Liberation Sans', bytes: Uint8Array.of(1) }]);
  assert.match(withFont, /^<s:svg [^>]+><s:style>@font-face\{font-family:"Liberation Sans";[^<]+<\/s:style><s:text/);
});

test('systemLanguage conditions match no language, whatever the browser reports (re-review V3)', () => {
  const text = `<svg xmlns="http://www.w3.org/2000/svg"><switch><rect systemLanguage="en, de, fr" fill="red"/><rect systemLanguage='ja' fill="blue"/><rect fill="lime"/></switch></svg>`;
  const out = withoutSystemLanguage(text);
  assert.equal(out.match(/systemLanguage="zxx"/g).length, 2);
  assert.ok(!/en, de|'ja'/.test(out));
  assert.equal(withoutSystemLanguage('<svg><text>systemLanguage="en"</text></svg>'), '<svg><text>systemLanguage="en"</text></svg>', 'text content stays');
});

test('only systemLanguage attributes change, never text or other attribute values (re-review W1)', () => {
  const keep = [
    '<svg xmlns="http://www.w3.org/2000/svg"><text>Anzeige: systemLanguage="de"</text></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><rect class="legend systemLanguage=\'de\'" fill="blue"/></svg>',
    '<svg xmlns="http://www.w3.org/2000/svg"><!-- <rect systemLanguage="de"/> --><![CDATA[ <a systemLanguage="de"/> ]]><?pi systemLanguage="de"?></svg>',
  ];
  for (const text of keep) assert.equal(withoutSystemLanguage(text), text);
  assert.equal(withoutSystemLanguage('<s:svg xmlns:s="http://www.w3.org/2000/svg"><s:rect data-x="systemLanguage=\'en\'" systemLanguage = \'de\' /></s:svg>'),
    '<s:svg xmlns:s="http://www.w3.org/2000/svg"><s:rect data-x="systemLanguage=\'en\'" systemLanguage = "zxx" /></s:svg>');
});

test('UTF-16 with either byte order mark, and the encoding of the XML declaration (re-review W2)', async () => {
  const { decodeSvgBytes } = await import('../../src/lib/objcontainer/svg.js');
  const svg = '<?xml version="1.0" encoding="UTF-16"?><svg xmlns="http://www.w3.org/2000/svg" width="360" height="60"><rect width="360" height="60" fill="blue"/></svg>';
  const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(svg, 'utf16le')]);
  const be = Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(svg, 'utf16le').swap16()]);
  const utf8 = svg.replace('UTF-16', 'UTF-8');
  for (const [name, data] of [['FF FE', le], ['FE FF', be], ['LE without BOM', le.subarray(2)], ['BE without BOM', be.subarray(2)]]) {
    assert.equal(decodeSvgBytes(data), utf8, name);
  }
  assert.equal(decodeSvgBytes(Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><svg><text>\xe4</text></svg>', 'latin1')),
    '<?xml version="1.0" encoding="UTF-8"?><svg><text>ä</text></svg>');
  for (const data of [le, be]) {
    const { item, text } = await svgItem(new Uint8Array(data));
    assert.deepEqual(item.svgSize, { width: 360, height: 60 });
    assert.ok(text.startsWith('<?xml version="1.0" encoding="UTF-8"?><svg'));
  }
});

test('text inside other attribute values is no width or height (M1)', async () => {
  const text = `<svg class="legend width='12'" xmlns="http://www.w3.org/2000/svg" width="360" height="60"/>`;
  assert.deepEqual(svgSize(text), svgSize('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="60"/>'));
  assert.deepEqual(svgSize(text), { width: 5400, height: 900 });
  assert.equal(withSvgSize(text, 10, 20), `<svg width="10" height="20" class="legend width='12'" xmlns="http://www.w3.org/2000/svg"/>`);
  // Without an absolute size, a class value does not give one either.
  assert.equal(svgSize(`<svg class="a width='12' height='5'"/>`), null);
});

test('the encoding of an XML declaration with much white space (M2)', async () => {
  const { decodeSvgBytes } = await import('../../src/lib/objcontainer/svg.js');
  for (const n of [1, 190, 220, 5000]) {
    const data = Buffer.from(`<?xml version="1.0"${' '.repeat(n)}encoding="ISO-8859-1"?><svg><text>Prüfung für Köln</text></svg>`, 'latin1');
    assert.match(decodeSvgBytes(data), /<text>Prüfung für Köln<\/text>/, `${n} spaces`);
    assert.equal((await svgText(await gzip(data))).match(/<text>(.*)<\/text>/)[1], 'Prüfung für Köln', `${n} spaces, gzip`);
  }
});
