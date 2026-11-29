/**
 * Font review fixes: code pages with Unicode scalar values (CPC X'FE'/X'FF', T389), MCF format 1
 * character rotation from the font name (T387).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rotationFromName, decodeMCF1 } from '../../src/lib/modca/structures.js';
import { readCodePage } from '../../src/lib/foca/code-page.js';
import { createWorkspace, createBufferSource } from '../../src/lib/index.js';
import { bytes, field, uint, ebcdic } from '../helpers/afp-builder.js';

test('MCF-1 without CharRot takes the rotation from the name', () => {
  assert.equal(rotationFromName('X0H20000'), 0);
  assert.equal(rotationFromName('X5H20000'), 90);
  assert.equal(rotationFromName('XBH20000'), 180);
  assert.equal(rotationFromName('C0H20000'), 0);
  assert.equal(rotationFromName('CDH20000'), 270);
  assert.equal(rotationFromName('NEOFONT1'), null);
  const group = (cf, cs) => bytes(0x01, 0x00, 0x00, 0x00, ebcdic(cf, 8), ebcdic('T1V10500', 8), ebcdic(cs, 8));
  const [a] = decodeMCF1(bytes(28, 0, 0, 0, group('X9H20000', 'C0H20000')));
  assert.equal(a.rotation, 180);
});

test('a code page with Unicode scalar values (X\'FE\') is read group by group', async () => {
  const cpc = field('D3A787', bytes(ebcdic('SP010000', 8), 0x00, 0xfe, 0x40, 0x40, 0x08, uint(0x20, 4)));
  // Variable groups: GCGID, flags, code point, count, values.
  const cpi = field('D38C87', bytes(
    ebcdic('LA020000', 8), 0x00, 0xc1, 1, uint(0x41, 4),
    ebcdic('XX000001', 8), 0x00, 0xc2, 2, uint(0x65, 4), uint(0x301, 4),
    ebcdic('SP010000', 8), 0x00, 0x40, 0));
  const data = bytes(field('D3A887', ebcdic('T1UNI001', 8)), cpc, cpi, field('D3A987', ebcdic('T1UNI001', 8)));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(data, 'cp.afp')], 'file');
  const cp = await readCodePage(ws.getFileRecord(f.id), 0);
  assert.equal(cp.doubleByte, false);
  assert.equal(cp.defaultUnicode, ' ');
  assert.deepEqual(cp.map.get(0xc1), { gcgid: 'LA020000', flags: 0, unicode: 'A' });
  assert.equal(cp.map.get(0xc2).unicode, 'é');
  assert.equal(cp.map.get(0x40).gcgid, 'SP010000');
  assert.equal(cp.map.size, 3);
});

test('TrueType text encodings: MDR triplets, UTF-8, UTF-16 surrogates, code page names', async () => {
  const { splitUtf8, splitUtf16, cpgidFromName } = await import('../../src/lib/render/fonts.js');
  const { decodeMDR } = await import('../../src/lib/modca/structures.js');
  const { triplet } = await import('../helpers/afp-builder.js');
  assert.deepEqual(splitUtf8(Uint8Array.of(0x41, 0xc3, 0xa4, 0xe2, 0x82, 0xac, 0xf0, 0x9f, 0x98, 0x80)).map((c) => c.code), [0x41, 0xe4, 0x20ac, 0x1f600]);
  assert.deepEqual(splitUtf16(Uint8Array.of(0x00, 0x41, 0xd8, 0x3d, 0xde, 0x00)).map((c) => c.code), [0x41, 0x1f600]);
  assert.equal(cpgidFromName('T1V10273'), 273);
  assert.equal(cpgidFromName('T1001141'), 1141);
  assert.equal(cpgidFromName('T1NEOAF1'), null);
  const fqn = (type, name) => triplet(0x02, type, 0x00, ebcdic(name, 8));
  const rg = (...parts) => { const b = bytes(...parts); return bytes(uint(b.length + 2, 2), b); };
  const dofd = triplet(0x8b, 0x00, 0x20, uint(240, 2), uint(0, 2), uint(0, 2), uint(3, 2), uint(1, 2), uint(0, 2));
  const [utf8] = decodeMDR(rg(fqn(0xde, 'FONT1'), dofd, triplet(0x50, uint(0, 2), uint(0x7807, 2))));
  assert.deepEqual(utf8.encoding, { cpgid: null, codePageName: null, utf8: true });
  const [legacy] = decodeMDR(rg(fqn(0xde, 'FONT1'), dofd, fqn(0x85, 'T1V10273'), triplet(0x20, uint(697, 2), uint(273, 2))));
  assert.deepEqual(legacy.encoding, { cpgid: 273, codePageName: 'T1V10273', utf8: false });
});

test('code page flags: no presentation, no increment, variable space enable (T390)', async () => {
  const { codePageFlags } = await import('../../src/lib/render/fonts.js');
  const { runPtoca } = await import('../../src/lib/ptoca/ptoca.js');
  const cp = { variableSpace: 0x40, useFlags: 0x08, defaultFlags: 0x20 };
  assert.deepEqual(codePageFlags(cp, { flags: 0x40 }, 0xc1), { variableSpace: false, noPresentation: true });
  assert.deepEqual(codePageFlags(cp, undefined, 0xff), { variableSpace: false, noIncrement: true });
  assert.deepEqual(codePageFlags(cp, { flags: 0xff }, 0xc1), { variableSpace: false });
  assert.equal(codePageFlags({ ...cp, useFlags: 0 }, { flags: 0 }, 0x40).variableSpace, false);
  assert.equal(codePageFlags(cp, { flags: 0 }, 0x40).variableSpace, true);
  const font = {
    split: (b) => [...b].map((code) => ({ code })),
    glyph: (code) => ({ id: code, unicode: String.fromCharCode(code), advance: 10, variableSpace: false,
      ...(code === 0x42 ? { noPresentation: true } : {}), ...(code === 0x43 ? { noIncrement: true } : {}) }),
    baselineIncrement: 240,
  };
  const [seg] = runPtoca([Uint8Array.of(0x41, 0x42, 0x43, 0x44)], { k: 1, font: () => font, report: () => {} }).segments;
  assert.deepEqual(seg.glyphs.map((g) => [g.unicode, g.di]), [['A', 0], ['C', 20], ['D', 20]]);
});

test('Metric Adjustment triplet X\'79\' on the CFC is read in 1/1440 inch (T391)', async () => {
  const { readCodedFont } = await import('../../src/lib/foca/coded-font.js');
  // Unit base 10 inches, 2400 units (240 dpi): uniform increment 60 → 360, baseline 12 → 72.
  const x79 = bytes(0x0f, 0x79, 0x00, uint(2400, 2), uint(2400, 2), uint(60, 2), uint(0, 2), uint(12, 2), uint(0, 2));
  const cfi = bytes(ebcdic('CZH20000', 8), ebcdic('T1V10500', 8), uint(240, 2), uint(240, 2), uint(0, 4), 0x00);
  const data = bytes(field('D3A88A', ebcdic('XZH20000', 8)), field('D3A78A', bytes(0x19, 0x01, x79)), field('D38C8A', cfi), field('D3A98A', ebcdic('XZH20000', 8)));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(data, 'cf.afp')], 'file');
  const cf = await readCodedFont(ws.getFileRecord(f.id), 0);
  assert.deepEqual(cf.metricAdjustment, { hInc: 360, vInc: 0, hBase: 72, vBase: 0 });
});

test('a missing code page is decoded by the CPGID in its name (T406)', async () => {
  const { group, ID } = await import('../helpers/afp-builder.js');
  const mcf1 = field('D3B18A', bytes(0x1e, 0, 0, 0, 0x01, 0x00, 0x00, 0x00, ebcdic('X0MISSIN', 8), ebcdic('T1V10273', 8), ebcdic('C0MISSIN', 8), uint(0, 2)));
  const aeg = group(ID.BAG, 'AEG1', mcf1, field(ID.PGD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(12240, 3), uint(15840, 3), uint(0, 3))),
    field(ID.PTD, bytes(0x00, 0x00, uint(14400, 2), uint(14400, 2), uint(12240, 3), uint(15840, 3), uint(0, 2))));
  // SCFL 1, AMB, AMI, then X'C0' (273: ä; 500: {).
  const ptx = field(ID.PTX, bytes(0x2b, 0xd3, 0x03, 0xf1, 0x01, 0x04, 0xd3, uint(500, 2), 0x04, 0xc6, uint(100, 2), 0xc0));
  const doc = bytes(field(ID.BDT, ebcdic('CPDOC', 8)), group(ID.BPG, 'PAGE0001', aeg, group(ID.BPT, 'TXT1', ptx)), field(ID.EDT, ebcdic('CPDOC', 8)));
  const ws = createWorkspace();
  const [f] = await ws.addFiles([createBufferSource(doc, 'cp.afp')], 'file');
  const run = (await ws.getRenderModel(f.id, 1)).items.find((i) => i.type === 'glyphRun');
  assert.equal(run.text, 'ä');
});
