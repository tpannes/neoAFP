/**
 * AFP Tagging (T400, AFPC-0018): the DocumentObjectModel of an AFPT Metadata Object is read as a
 * tree in reading order; its AFPTags are resolved after the MO in its page (IndexElement/Offset:
 * bytes from the field's introducer; BeginIndex/EndIndex: a range of fields), and the workspace
 * maps them to the characters and fields to mark on the page.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { parseTagging } from '../../src/lib/meta/afp-tagging.js';
import { metadataObject } from '../helpers/fixture-meta.js';
import { bytes, field, uint, ebcdic, triplet, group, documentOf, environmentGroup, ID } from '../helpers/afp-builder.js';

const NS = 'https://www.afpconsortium.org/schemas/metadata/metadata-2/1.0';
// Text: AMB 500, AMI 100, then "HELLO WORLD" from data byte 10 ("WORLD" from 16).
const PTX_DATA = bytes(0x2b, 0xd3, 0x04, 0xd3, uint(500, 2), 0x04, 0xc6, uint(100, 2), ebcdic('HELLO WORLD'));
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<DocumentObjectModel xmlns="${NS}" version="1.0" method="Index" XMLLang="en">
 <DOMNode did="1"><SemanticProperties><NodeType>Div</NodeType></SemanticProperties>
  <DOMNode did="2" AFPLang="en"><SemanticProperties><NodeType>H1</NodeType><ActualText XMLLang="en">World</ActualText></SemanticProperties>
   <AFPTag tid="1"><IndexElement AFPId="PTX" count="1"/><Offset bytes="${8 + 16}" length="5"/></AFPTag></DOMNode>
  <DOMNode did="3"><SemanticProperties><NodeType>Figure</NodeType><Alt>A line</Alt><Hyperlink>https://example.com/</Hyperlink></SemanticProperties>
   <Private><x:any xmlns:x="urn:x"/></Private>
   <AFPTag tid="2"><BeginIndex AFPId="BGR" count="1"/><EndIndex AFPId="EGR" count="1"/></AFPTag></DOMNode>
  <DOMNode did="4"><SemanticProperties><NodeType>P</NodeType></SemanticProperties>
   <AFPTag tid="3"><IndexElement AFPId="BIM" count="1"/><Offset bytes="0"/></AFPTag></DOMNode>
 </DOMNode>
</DocumentObjectModel>`;

test('the tree is read in reading order with its semantic properties', () => {
  const m = parseTagging(XML);
  assert.deepEqual([m.version, m.method, m.xmlLang, m.tagCount], ['1.0', 'Index', 'en', 3]);
  const [div] = m.nodes;
  assert.deepEqual([div.type, div.order, div.tags.length], ['Div', null, 0]);
  const [h1, fig, p] = div.children;
  assert.deepEqual([h1.type, h1.order, h1.actualText, h1.afpLang], ['H1', 1, [{ text: 'World', lang: 'en' }], 'en']);
  assert.deepEqual([fig.order, fig.alt[0].text, fig.hyperlink, fig.hasPrivate], [2, 'A line', 'https://example.com/', true]);
  assert.deepEqual(h1.tags[0], { tid: 1, page: null, begin: null, end: null, index: { id: 'PTX', count: 1 }, offset: { bytes: 24, length: 5 } });
  assert.equal(p.order, 3);
  assert.throws(() => parseTagging('<x/>'), /not DocumentObjectModel/);
});

test('tags are resolved after the MO in its page and marked on the page', async () => {
  const oid = triplet(0x10, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06, 0x07, 0x2b, 0x12, 0x00, 0x04, 0x01, 0x01, 67, ...Array(7).fill(0));
  const mo = bytes(field(ID.BOC, bytes(ebcdic('MO000001', 8), oid)), field(ID.OCD, metadataObject(XML, { format: 'AFPT' })), field(ID.EOC, ebcdic('MO000001', 8)));
  const gr = bytes(field('D3A8BB', ebcdic('G1', 8)), field('D3EEBB', Uint8Array.of(0xc1, 0x08, 0, 0, 0, 0, 0, 100, 0, 100)), field('D3A9BB', ebcdic('G1', 8)));
  const page = group(ID.BPG, 'PAGE0001', environmentGroup(), mo, group(ID.BPT, 'TXT1', field(ID.PTX, PTX_DATA)), gr);
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(documentOf('TAGDOC', page), 'tag.afp')], 'file');
  const [packet] = await ws.getXmp(f.id);
  assert.equal(packet.format, 'AFPT');
  const [h1, fig, p] = packet.tagging.nodes[0].children;
  const index = ws.getFileRecord(f.id).index;
  const rowOf = (id) => [...Array(index.count).keys()].find((r) => index.id[r] === id);
  assert.deepEqual(h1.tags[0].target, { pageNumber: 1, row: rowOf(0xd3ee9b), start: 16, end: 21 });
  assert.deepEqual(fig.tags[0].target, { pageNumber: 1, fromRow: rowOf(0xd3a8bb), toRow: rowOf(0xd3a9bb) });
  assert.match(p.tags[0].target.error, /BIM 1 not found/);
  const mark = await ws.getTaggingHighlight(f.id, [h1.tags[0].target]);
  const model = await ws.getRenderModel(f.id, 1);
  const [[itemIndex, from, to]] = mark.runs;
  assert.equal(model.items[itemIndex].text.slice(from, to), 'WORLD');
  const fields = await ws.getTaggingHighlight(f.id, [fig.tags[0].target]);
  assert.deepEqual(fields.rows, [rowOf(0xd3a8bb), rowOf(0xd3a8bb) + 1, rowOf(0xd3a9bb)]);
});

/**
 * A page with an AFPT object that tags `length` bytes from `offset` after AMB 1, and text data
 * given as one or two PTX fields (the first with the segmentation flag).
 * @param {number[]} data PTX data.
 * @param {number} offset Offset bytes.
 * @param {number|null} [split] Split position, or null for one field.
 * @returns {Promise<string>} The marked characters.
 */
async function markedAfterAmb(data, offset, split = null) {
  const xml = `<DocumentObjectModel xmlns="${NS}" version="1.0" method="Index"><DOMNode did="1"><SemanticProperties><NodeType>P</NodeType></SemanticProperties>
    <AFPTag tid="1"><IndexElement AFPId="AMB" count="1"/><Offset bytes="${offset}" length="1"/></AFPTag></DOMNode></DocumentObjectModel>`;
  const oid = triplet(0x10, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x06, 0x07, 0x2b, 0x12, 0x00, 0x04, 0x01, 0x01, 67, ...Array(7).fill(0));
  const mo = bytes(field(ID.BOC, bytes(ebcdic('MO000001', 8), oid)), field(ID.OCD, metadataObject(xml, { format: 'AFPT' })), field(ID.EOC, ebcdic('MO000001', 8)));
  const d = Uint8Array.from(data);
  const ptx = split === null ? field(ID.PTX, d) : bytes(field(ID.PTX, d.subarray(0, split), { segmented: true }), field(ID.PTX, d.subarray(split)));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(documentOf('TAGDOC', group(ID.BPG, 'PAGE0001', environmentGroup(), mo, group(ID.BPT, 'TXT1', ptx))), 'tag.afp')], 'file');
  const [packet] = await ws.getXmp(f.id);
  const target = packet.tagging.nodes[0].tags[0].target;
  assert.ok(!target.error, target.error);
  const mark = await ws.getTaggingHighlight(f.id, [target]);
  const { items } = await ws.getRenderModel(f.id, 1);
  return mark.runs.map(([i, a, b]) => items[i].text.slice(a, b)).join('');
}

test('offsets after a PTOCA control count from its prefix, also in a segmented PTX (T433, re-review N2)', async () => {
  // Unchained AMB: 2B D3 04 D2 00 32, then "ABC" (C1 C2 C3); byte 6 from the prefix is "A".
  const unchained = [0x2b, 0xd3, 0x04, 0xd2, 0x00, 0x32, 0xc1, 0xc2, 0xc3];
  assert.equal(await markedAfterAmb(unchained, 6), 'A');
  assert.equal(await markedAfterAmb(unchained, 6, 1), 'A');
  // Chained AMB after an AMI: it starts at its length byte, "A" is 4 bytes on.
  const chained = [0x2b, 0xd3, 0x04, 0xc7, 0x00, 0x64, 0x04, 0xd2, 0x00, 0x32, 0xc1, 0xc2, 0xc3];
  assert.equal(await markedAfterAmb(chained, 4), 'A');
});

test('the text after a UCT is skipped, even when it looks like a control sequence (re-review R2)', async () => {
  // UCT with CTLNGTH 6, whose six code point bytes read like an AMB; then the real AMB (at 24)
  // and "ABC": byte 30 is "A".
  const uct = [0x2b, 0xd3, 0x10, 0x6a, 0x01, 0x00, 0x00, 0x06, 0x00, 0x00, 0x20, 0x20, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
  const data = [...uct, 0x2b, 0xd3, 0x04, 0xd2, 0x00, 0x32, 0x2b, 0xd3, 0x04, 0xd2, 0x00, 0x32, 0xc1, 0xc2, 0xc3];
  assert.equal(await markedAfterAmb(data, 6), 'A');
  const plain = [...data];
  plain[18] = 0x2a;
  assert.equal(await markedAfterAmb(plain, 6), 'A');
  // Also with the PTX segmented at the boundaries of the three parts and inside the UCT.
  for (const split of [4, 18, 24]) assert.equal(await markedAfterAmb(data, 6, split), 'A', `split at ${split}`);
});
