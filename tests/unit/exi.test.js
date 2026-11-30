/**
 * EXI decoder (T399, EXI Format 1.0) and Metadata Objects with MOCompression EXI (MOCA
 * AFPC-0013-02). Streams come from hand-made bits (section 5, 6, 7 and 8.4 of the EXI
 * specification) and from the test encoder in tests/helpers/exi-encoder.js. The W3C
 * interoperability data is checked by exi-interop.test.js when it is available locally.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeExi } from '../../src/lib/meta/exi.js';
import { parseXmp, readMetadataObject } from '../../src/lib/meta/xmp.js';
import { encodeExi } from '../helpers/exi-encoder.js';
import { metadataObject } from '../helpers/fixture-meta.js';

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const DC = 'http://purl.org/dc/elements/1.1/';
const XMP = 'http://ns.adobe.com/xap/1.0/';
const XML = 'http://www.w3.org/XML/1998/namespace';

/** An XMP packet as an element tree for the encoder. */
const XMP_TREE = {
  uri: 'adobe:ns:meta/', local: 'xmpmeta', children: [{
    uri: RDF, local: 'RDF', children: [{
      uri: RDF, local: 'Description', attrs: [[RDF, 'about', ''], [XMP, 'CreatorTool', 'neoAFP EXI test']], children: [
        '\n  ',
        { uri: DC, local: 'title', children: [{ uri: RDF, local: 'Alt', children: [{ uri: RDF, local: 'li', attrs: [[XML, 'lang', 'x-default']], children: ['Rechnung 4711 & Co'] }] }] },
        '\n  ',
        { uri: DC, local: 'subject', children: [{ uri: RDF, local: 'Bag', children: ['afp', 'exi', 'afp'].map((t) => ({ uri: RDF, local: 'li', children: [t] })) }] },
        '\n',
      ],
    }],
  }],
};

test('header and built-in grammars: <a/> bit-packed and byte-aligned (EXI 5, 6.2, 8.4)', () => {
  // 10 0 0 0000 | SE (*): uri 01 (""), local-name length 2 ("a" + 1), 'a' | EE 0.0 | ED
  assert.equal(decodeExi(new Uint8Array([0x80, 0x40, 0x98, 0x40])).xml, '<a/>');
  assert.equal(decodeExi(new Uint8Array([0x80, 0x01, 0x02, 0x61, 0x00]), { alignment: 'byte' }).xml, '<a/>');
  // With the cookie "$EXI".
  assert.equal(decodeExi(new Uint8Array([0x24, 0x45, 0x58, 0x49, 0x80, 0x40, 0x98, 0x40])).xml, '<a/>');
});

test('an XMP packet survives encoding in every alignment, with and without options in the header', () => {
  const variants = [{}, { aligned: true }, { options: true }, { options: true, aligned: true, cookie: true }];
  for (const v of variants) {
    const bytes = encodeExi(XMP_TREE, v);
    const { xml, options } = decodeExi(bytes, v.aligned && !v.options ? { alignment: 'byte' } : {});
    assert.equal(options.alignment, v.aligned ? 'byte' : 'bit-packed', JSON.stringify(v));
    const { properties } = parseXmp(xml);
    const byName = Object.fromEntries(properties.map((p) => [`${p.prefix}:${p.name}`, p]));
    assert.equal(byName['xmp:CreatorTool'].value, 'neoAFP EXI test');
    assert.deepEqual(byName['dc:title'].values, ['Rechnung 4711 & Co']);
    assert.deepEqual(byName['dc:title'].languages, ['x-default']);
    assert.deepEqual(byName['dc:subject'].values, ['afp', 'exi', 'afp']);
  }
});

test('without preserved prefixes the usual XMP prefixes are used and declared on the root', () => {
  const { xml } = decodeExi(encodeExi(XMP_TREE));
  assert.match(xml, /^<x:xmpmeta xmlns:x="adobe:ns:meta\/" xmlns:rdf="http:\/\/www\.w3\.org\/1999\/02\/22-rdf-syntax-ns#" xmlns:xmp="http:\/\/ns\.adobe\.com\/xap\/1\.0\/" xmlns:dc="http:\/\/purl\.org\/dc\/elements\/1\.1\/">/);
  assert.match(xml, /<rdf:li xml:lang="x-default">Rechnung 4711 &amp; Co<\/rdf:li>/);
  // Unknown namespaces are numbered.
  const other = decodeExi(encodeExi({ uri: 'urn:a', local: 'r', attrs: [['urn:b', 'k', 'v']], children: [] })).xml;
  assert.equal(other, '<ns1:r xmlns:ns1="urn:a" xmlns:ns2="urn:b" ns2:k="v"/>');
});

test('string table hits: repeated values and names come from the tables (7.3)', () => {
  const tree = { uri: '', local: 'r', children: ['x', 'y', 'x', 'y'].map((t) => ({ uri: '', local: t === 'x' ? 'a' : 'b', children: [t] })) };
  assert.equal(decodeExi(encodeExi(tree)).xml, '<r><a>x</a><b>y</b><a>x</a><b>y</b></r>');
});

test('damaged or unsupported streams are refused with a message', () => {
  assert.throws(() => decodeExi(new TextEncoder().encode('<x/>')), /not an EXI stream/);
  assert.throws(() => decodeExi(encodeExi(XMP_TREE).subarray(0, 20)), /EXI data ends early/);
  // Final version 2 (0 0001).
  assert.throws(() => decodeExi(new Uint8Array([0x81, 0x40, 0x98, 0x40])), /EXI format version 2 not supported/);
  // Options: common/schemaId "s" (a schema-informed stream).
  // header: 01 (common) | common: 10 (schemaId) | schemaId: 0 (CH), value: literal length 3 ("s" + 2), 's'
  const bits = '10' + '1' + '0' + '0000' + '0' + '01' + '10' + '0' + '00000011' + '01110011';
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  [...bits].forEach((b, i) => { if (b === '1') bytes[i >> 3] |= 0x80 >> (i & 7); });
  assert.throws(() => decodeExi(bytes), /EXI schema "s" not supported/);
});

test('a Metadata Object with MOCompression EXI gives its XMP properties', async () => {
  const mo = await readMetadataObject(metadataObject(null, { name: 'Invoice info', compression: 'EXI', data: encodeExi(XMP_TREE, { options: true }) }));
  assert.deepEqual([mo.name, mo.format, mo.compression], ['Invoice info', 'XMP', 'EXI']);
  const { properties } = parseXmp(mo.rawText);
  assert.ok(properties.some((p) => p.name === 'CreatorTool' && p.value === 'neoAFP EXI test'));
  // Damaged EXI data keeps the header with the message.
  await assert.rejects(readMetadataObject(metadataObject('<x/>', { compression: 'EXI' })), (e) => e.header?.compression === 'EXI' && /not an EXI stream/.test(e.message));
});

test('valueMaxLength counts characters, not UTF-16 units: U+20000 is one (review EXI-01)', async () => {
  // dc:subject with U+20000 twice, valueMaxLength 1: a literal, then a local value hit.
  const data = Buffer.from('oAIBqCtodHRwOi8vd3d3LnczLm9yZy8xOTk5LzAyLzIyLXJkZi1zeW50YXgtbnMjBFJERqBiIyubG5NLg6NLe3QIGh0dHA6Ly9wdXJsLm9yZy9kYy9lbGVtZW50cy8xLjEvCHN1YmplY3SgIhMLPQDbGnA4CACFADABA', 'base64');
  const { xml, options } = decodeExi(new Uint8Array(data));
  assert.equal(options.valueMaxLength, 1);
  assert.equal([...xml.matchAll(/<rdf:li>\u{20000}<\/rdf:li>/gu)].length, 2);
  const mo = await readMetadataObject(metadataObject(null, { name: 'Probe', compression: 'EXI', data: new Uint8Array(data) }));
  assert.deepEqual(parseXmp(mo.rawText).properties.find((p) => p.name === 'subject').values, ['\u{20000}', '\u{20000}']);
});
