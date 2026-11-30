/**
 * XMP reader (T100, FR-038, research R13): properties from rdf:Description attributes and child
 * elements, rdf:Bag/Seq/Alt arrays, namespaces resolved from xmlns declarations, entities and
 * CDATA, nested structures; invalid XML keeps the raw text and reports a diagnostic. Also the
 * Metadata Object header (MOCA Reference AFPC-0013-02, Table 4 "MO Syntax").
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { parseXmp, readMetadataObject } from '../../src/lib/meta/xmp.js';
import { metadataObject } from '../helpers/fixture-meta.js';

const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const DC = 'http://purl.org/dc/elements/1.1/';
const XMP = 'http://ns.adobe.com/xap/1.0/';

const PACKET = `<?xpacket begin="\u{feff}" id="W5M0MpCehiHzreSzNTczkc9d"?>
<!-- a comment -->
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="${RDF}">
  <rdf:Description rdf:about="" xmlns:dc="${DC}" xmlns:xmp="${XMP}" xmp:CreatorTool="neoAFP &amp; friends">
   <dc:creator><rdf:Seq><rdf:li>Alice</rdf:li><rdf:li>Bob</rdf:li></rdf:Seq></dc:creator>
   <dc:subject><rdf:Bag><rdf:li>afp</rdf:li><rdf:li>test</rdf:li></rdf:Bag></dc:subject>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">Title &lt;one&gt;</rdf:li><rdf:li xml:lang="de">Titel</rdf:li></rdf:Alt></dc:title>
   <xmp:CreateDate>2026-11-07T10:00:00Z</xmp:CreateDate>
   <dc:source><![CDATA[a <raw> value]]></dc:source>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <pdf:Producer>neoAFP &#x263A;</pdf:Producer>
   <pdf:Info rdf:parseType="Resource"><pdf:Version>1.7</pdf:Version></pdf:Info>
   <xmp:Rating xmlns:xmp="${XMP}" rdf:resource="urn:five"/>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

test('attributes, simple values, arrays, CDATA, entities, nested structures and resources', () => {
  const report = [];
  const xmp = parseXmp(PACKET, (d) => report.push(d));
  assert.equal(xmp.rawText, PACKET);
  assert.deepEqual(report, []);
  assert.deepEqual(xmp.properties, [
    { namespace: XMP, prefix: 'xmp', name: 'CreatorTool', value: 'neoAFP & friends' },
    { namespace: DC, prefix: 'dc', name: 'creator', arrayType: 'Seq', values: ['Alice', 'Bob'] },
    { namespace: DC, prefix: 'dc', name: 'subject', arrayType: 'Bag', values: ['afp', 'test'] },
    { namespace: DC, prefix: 'dc', name: 'title', arrayType: 'Alt', values: ['Title <one>', 'Titel'], languages: ['x-default', 'de'] },
    { namespace: XMP, prefix: 'xmp', name: 'CreateDate', value: '2026-11-07T10:00:00Z' },
    { namespace: DC, prefix: 'dc', name: 'source', value: 'a <raw> value' },
    { namespace: 'http://ns.adobe.com/pdf/1.3/', prefix: 'pdf', name: 'Producer', value: 'neoAFP ☺' },
    { namespace: 'http://ns.adobe.com/pdf/1.3/', prefix: 'pdf', name: 'Info/pdf:Version', value: '1.7' },
    { namespace: XMP, prefix: 'xmp', name: 'Rating', value: 'urn:five' },
  ]);
});

test('invalid XML keeps the raw text and reports decodeFailed', () => {
  const report = [];
  const broken = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF><rdf:Description></x:xmpmeta>';
  const xmp = parseXmp(broken, (d) => report.push(d));
  assert.equal(xmp.rawText, broken);
  assert.deepEqual(xmp.properties, []);
  assert.equal(report.length, 1);
  assert.equal(report[0].code, 'decodeFailed');
});

test('Metadata Object header: name, type, format, compression and data (also GZIP)', async () => {
  const xml = '<x:xmpmeta xmlns:x="adobe:ns:meta/"/>';
  const plain = await readMetadataObject(metadataObject(xml, { name: 'Info' }));
  assert.deepEqual(plain, { name: 'Info', type: 'DES', format: 'XMP', compression: 'NONE', rawText: xml });
  const zipped = await readMetadataObject(metadataObject(null, { compression: 'GZIP', data: new Uint8Array(gzipSync(Buffer.from(xml))) }));
  assert.deepEqual(zipped, { name: '', type: 'DES', format: 'XMP', compression: 'GZIP', rawText: xml });
});

test('structures in arrays give their fields as "name[n]/field"', () => {
  const xml = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description xmlns:xmpMM="http://ns.adobe.com/xap/1.0/mm/" xmlns:stEvt="http://ns.adobe.com/xap/1.0/sType/ResourceEvent#">
 <xmpMM:History><rdf:Seq>
  <rdf:li rdf:parseType="Resource"><stEvt:action>created</stEvt:action><stEvt:when>2026-11-01</stEvt:when></rdf:li>
  <rdf:li><rdf:Description stEvt:action="saved" stEvt:when="2026-11-02"/></rdf:li>
 </rdf:Seq></xmpMM:History>
</rdf:Description></rdf:RDF></x:xmpmeta>`;
  const names = parseXmp(xml).properties.map((p) => `${p.prefix}:${p.name}=${p.value}`);
  assert.deepEqual(names, [
    'xmpMM:History[1]/stEvt:action=created', 'xmpMM:History[1]/stEvt:when=2026-11-01',
    'xmpMM:History[2]/stEvt:action=saved', 'xmpMM:History[2]/stEvt:when=2026-11-02',
  ]);
});

test('the length-coded MO name keeps a trailing "@" (T422, external review B6)', async () => {
  assert.equal((await readMetadataObject(metadataObject('<x/>', { name: 'Kontakt@' }))).name, 'Kontakt@');
  assert.equal((await readMetadataObject(metadataObject('<x/>', { name: 'Info' }))).format, 'XMP');
});

test('a Metadata Object with damaged EXI data keeps its header in the details, with the message (re-review W3, T454)', async () => {
  const { buildBytes } = await import('../fixtures/synthetic/us2-metadata.fixture.js');
  const { createWorkspace: ws, createBufferSource: source } = await import('../../src/lib/index.js');
  const field = (s) => Buffer.from([...s.padEnd(10, '@')].flatMap((c) => [0, c.charCodeAt(0)]));
  const load = async (data) => {
    const w = ws();
    const [f] = await w.addFiles([source(data, 'meta.afp')], 'file');
    return { first: (await w.getXmp(f.id))[0], diagnostics: w.getDiagnostics() };
  };
  const original = Buffer.from(buildBytes());
  const at = original.indexOf(field('NONE'));
  assert.ok(at > 0);
  const exi = Buffer.from(original);
  field('EXI').copy(exi, at);
  const none = await load(original);
  const { first, diagnostics } = await load(exi);
  assert.deepEqual([first.name, first.format, first.compression], [none.first.name, 'XMP', 'EXI']);
  // The data is plain XML, not an EXI stream.
  assert.ok(diagnostics.some((d) => /not an EXI stream/.test(d.params?.reason ?? '')));
});

test('an empty MO name stays empty when the data cannot be read (M3)', async () => {
  const { buildBytes } = await import('../fixtures/synthetic/us2-metadata.fixture.js');
  const { createWorkspace: ws, createBufferSource: source } = await import('../../src/lib/index.js');
  const utf16 = (s) => Buffer.from([...s].flatMap((c) => [0, c.charCodeAt(0)]));
  const field = (s) => utf16(s.padEnd(10, '@'));
  const load = async (data) => {
    const w = ws();
    const [f] = await w.addFiles([source(data, 'meta.afp')], 'file');
    return { xmp: await w.getXmp(f.id), diagnostics: w.getDiagnostics() };
  };
  const original = Buffer.from(buildBytes());
  // MONameLength 0 for both Metadata Objects (the name bytes stay inside the header).
  const unnamed = Buffer.from(original);
  for (const name of ['Document info', 'Page info']) {
    const at = unnamed.indexOf(utf16(name));
    assert.ok(at > 0);
    unnamed.writeUInt16BE(0, at - 2);
  }
  const none = await load(unnamed);
  assert.deepEqual(none.xmp.filter((x) => x.source === 'metadataObject').map((x) => x.name), ['', '']);
  // Document MO labelled EXI, page MO with damaged GZIP data (no gzip magic).
  const broken = Buffer.from(unnamed);
  field('EXI').copy(broken, broken.indexOf(field('NONE')));
  const gz = broken.indexOf(Buffer.from([0x1f, 0x8b]), broken.indexOf(utf16('Page info')));
  broken.write('bad', gz, 'latin1');
  const { xmp, diagnostics } = await load(broken);
  const mos = xmp.filter((x) => x.source === 'metadataObject');
  assert.deepEqual(mos.map((x) => [x.name, x.compression]), [['', 'EXI'], ['', 'GZIP']]);
  assert.ok(diagnostics.some((d) => /GZIP decompression failed/.test(d.params?.reason ?? '')));
  // A name that is set stays.
  const named = await load(original);
  assert.deepEqual(named.xmp.filter((x) => x.source === 'metadataObject').map((x) => x.name), ['Document info', 'Page info']);
});

test('damaged GZIP data gives a message that names the decompression (M4)', async () => {
  const full = new Uint8Array(gzipSync(Buffer.from('<x/>')));
  assert.equal((await readMetadataObject(metadataObject(null, { compression: 'GZIP', data: full }))).rawText, '<x/>');
  for (const data of [full.subarray(0, 8), new Uint8Array(Buffer.from('bad', 'latin1'))]) {
    await assert.rejects(readMetadataObject(metadataObject(null, { name: 'Info', compression: 'GZIP', data })), (e) => {
      assert.match(e.message, /^GZIP decompression failed/);
      assert.deepEqual([e.header.name, e.header.format, e.header.compression], ['Info', 'XMP', 'GZIP']);
      return true;
    });
  }
});
