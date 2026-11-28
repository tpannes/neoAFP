/**
 * Colored and indented XML text in the XMP view (FR-038): the parts joined give the input back,
 * also for broken or cut XML; tags, attributes, values, entities, comments and <?xpacket?> get
 * their own parts; indenting puts one element per line and drops the packet padding.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenizeXml, formatXml } from '../../src/viewer/xml-tokens.js';

const XMP = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><!-- note --><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/" dc:format='a&gt;b'><dc:title>R&amp;D &#x20AC;</dc:title><dc:empty/></rdf:Description></rdf:RDF></x:xmpmeta>${' '.repeat(200)}<?xpacket end="w"?>`;

const joined = (xml) => tokenizeXml(xml).map((p) => p.text).join('');
const of = (xml, type) => tokenizeXml(xml).filter((p) => p.type === type).map((p) => p.text);

test('the parts give the text back', () => {
  for (const xml of [XMP, '<a b="unterminated', '<dc:title>x</rdf:RDF>', '<!-- open', 'text & more <', '<a x=1 / y>', '']) {
    assert.equal(joined(xml), xml);
  }
});

test('tags, attributes, values, entities, comments and processing instructions are told apart', () => {
  assert.deepEqual(of(XMP, 'tag').slice(0, 4), ['x:xmpmeta', 'rdf:RDF', 'rdf:Description', 'dc:title']);
  assert.ok(of(XMP, 'attr').includes('rdf:about'));
  assert.ok(of(XMP, 'value').includes("'a&gt;b'"));
  assert.deepEqual(of(XMP, 'entity'), ['&amp;', '&#x20AC;']);
  assert.deepEqual(of(XMP, 'comment'), ['<!-- note -->']);
  assert.equal(of(XMP, 'pi').length, 2);
  assert.deepEqual(of('<a/>', 'punct'), ['<', '/>']);
});

test('indenting puts one element per line and drops the padding', () => {
  const lines = formatXml(XMP).split('\n');
  assert.equal(lines[0], '<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>');
  assert.equal(lines[1], '<x:xmpmeta xmlns:x="adobe:ns:meta/">');
  assert.ok(lines.includes('      <dc:title>R&amp;D &#x20AC;</dc:title>'));
  assert.ok(lines.includes('      <dc:empty/>'));
  assert.equal(lines.at(-2), '</x:xmpmeta>');
  assert.equal(lines.at(-1), '<?xpacket end="w"?>');
  assert.equal(formatXml('<a>\n  <b>x</b>\n</a>'), '<a>\n  <b>x</b>\n</a>');
});

test('broken XML is indented as far as its tags go', () => {
  assert.equal(formatXml('<a><b>x</c></a>'), '<a>\n  <b>x</c>\n</a>');
  assert.equal(formatXml('<a><b c="open'), '<a>\n  <b c="open');
});
