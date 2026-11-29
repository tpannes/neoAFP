/**
 * Sheet model (T053, data-model "Sheet"): default medium map without form definition (simplex,
 * 1-up), duplex with an odd page count (back side without placements), tumble orientation of the
 * back side, N-up placements with partitions, page ↔ sheet mapping, and a new sheet at every
 * Invoke Medium Map.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSheets, printInfoOf } from '../../src/lib/formdef/sheets.js';

/**
 * Builds a medium map.
 * @param {object} o Settings.
 * @returns {object} Medium map.
 */
const map = (o) => ({
  name: 'M1', duplex: 'simplex', inputBin: null, outputBin: null, mediaType: null, nUp: 1,
  pagePositions: [{ x: 0, y: 0, rotation: 0, side: 'front' }], mediumOverlays: [], mediumSize: null, copies: 1, ...o,
});
const formdef = (...maps) => ({ mediumMaps: new Map(maps.map((m) => [m.name, m])), first: maps[0] });
const pagesOf = (side) => side?.placements.map((p) => p.pageNumber) ?? null;

test('without a form definition: simplex, one page per sheet, print information not specified', () => {
  const { sheets, sheetOfPage } = buildSheets(3, [null, null, null], new Set(), null);
  assert.equal(sheets.length, 3);
  assert.deepEqual(sheets.map((s) => [pagesOf(s.front), s.back]), [[[1], null], [[2], null], [[3], null]]);
  assert.deepEqual(sheetOfPage.slice(1), [1, 2, 3]);
  assert.deepEqual(printInfoOf(sheets[0]), { duplex: 'simplex', inputBin: null, outputBin: null, mediaType: null, mediumMap: null });
});

test('duplex with an odd page count leaves the last back side empty', () => {
  const { sheets, sheetOfPage } = buildSheets(3, [null, null, null], new Set(), formdef(map({ duplex: 'normal' })));
  assert.deepEqual(sheets.map((s) => [pagesOf(s.front), pagesOf(s.back)]), [[[1], [2]], [[3], []]]);
  assert.deepEqual(sheetOfPage.slice(1), [1, 1, 2]);
});

test('tumble duplex turns the back side upside down, normal duplex does not', () => {
  const [tumble] = buildSheets(2, [null, null], new Set(), formdef(map({ duplex: 'tumble' }))).sheets;
  assert.deepEqual([tumble.front.orientation, tumble.back.orientation], [0, 180]);
  const [normal] = buildSheets(2, [null, null], new Set(), formdef(map({ duplex: 'normal' }))).sheets;
  assert.deepEqual([normal.front.orientation, normal.back.orientation], [0, 0]);
});

test('2-up duplex places pages at the positions with their partition numbers', () => {
  // Explicit placement (SHside X'10', X'20', X'11', X'21') on A4 landscape: offsets are measured
  // from the partition origin in the medium space turned clockwise (MO:DCA Figure 62).
  const positions = [
    { x: 0, y: 0, rotation: 0, side: 'front', partition: 1 }, { x: 100, y: 0, rotation: 0, side: 'front', partition: 2 },
    { x: 0, y: 0, rotation: 0, side: 'back', partition: 1 }, { x: 0, y: 0, rotation: 0, side: 'back', partition: 2 },
  ];
  const m = map({ duplex: 'normal', nUp: 2, pagePositions: positions, mediumSize: { width: 16838, height: 11906 }, mediumOrientation: 0x01 });
  const { sheets } = buildSheets(5, Array(5).fill(null), new Set(), formdef(m));
  assert.equal(sheets.length, 2);
  assert.deepEqual(sheets[0].front.placements.map((p) => [p.pageNumber, p.x, p.y, p.rotation, p.partition]), [
    [1, 16838, 0, 90, 1], [2, 8419, 100, 90, 2],
  ]);
  assert.deepEqual(pagesOf(sheets[0].back), [3, 4]);
  assert.deepEqual([pagesOf(sheets[1].front), pagesOf(sheets[1].back)], [[5], []]);
});

test('N-up partitions: 4-up two by two, 3-up thirds of the longer axis, portrait turned counterclockwise', async () => {
  const { partitionPlacement } = await import('../../src/lib/formdef/sheets.js');
  const portrait = { mediumSize: { width: 12000, height: 18000 }, mediumOrientation: 0 };
  const at = (n, k) => { const p = partitionPlacement(portrait, n, k, { x: 0, y: 0, rotation: 0 }); return [p.x, p.y, p.rotation]; };
  assert.deepEqual([1, 2, 3, 4].map((k) => at(4, k)), [[0, 0, 0], [6000, 0, 0], [0, 9000, 0], [6000, 9000, 0]]);
  // 3-up: the turned space is 18000 × 12000; its Xm axis (upwards on the sheet) is divided.
  assert.deepEqual([1, 2, 3].map((k) => at(3, k)), [[0, 18000, 270], [0, 12000, 270], [0, 6000, 270]]);
});

test('an Invoke Medium Map starts a new sheet with the new settings', () => {
  const fd = formdef(map({ name: 'M1', duplex: 'normal', inputBin: 2 }), map({ name: 'M2', inputBin: 1 }));
  // IMM M2 before page 2: page 1 keeps its sheet alone (its back stays empty).
  const { sheets, sheetOfPage } = buildSheets(3, [null, 'M2', 'M2'], new Set([2]), fd);
  assert.deepEqual(sheets.map((s) => [s.mediumMap, s.duplex, s.inputBin, pagesOf(s.front), pagesOf(s.back)]), [
    ['M1', 'normal', 2, [1], []], ['M2', 'simplex', 1, [2], null], ['M2', 'simplex', 1, [3], null],
  ]);
  assert.deepEqual(sheetOfPage.slice(1), [1, 2, 3]);
});

test('forced duplex pairs the pages of simplex maps in order, also across Invoke Medium Map', () => {
  const fd = formdef(map({ name: 'M1', inputBin: 1, mediumOverlays: ['O1'] }), map({ name: 'M2', inputBin: 2, mediumOverlays: ['O2'] }));
  // IMM M2 before page 2 and before page 3: the real model has one sheet per page.
  const real = buildSheets(3, ['M1', 'M2', 'M2'], new Set([2, 3]), fd);
  assert.deepEqual(real.sheets.map((s) => [pagesOf(s.front), s.back]), [[[1], null], [[2], null], [[3], null]]);
  const { sheets, sheetOfPage } = buildSheets(3, ['M1', 'M2', 'M2'], new Set([2, 3]), fd, { forceDuplex: true });
  assert.deepEqual(sheets.map((s) => [pagesOf(s.front), pagesOf(s.back), s.duplex, s.forced]), [
    [[1], [2], 'simplex', true],
    [[3], [], 'simplex', true],
  ]);
  assert.deepEqual(sheetOfPage.slice(1), [1, 1, 2]);
  // The back side shows the overlays of its own page's map.
  assert.deepEqual([sheets[0].mediumOverlays, sheets[0].back.mediumOverlays, sheets[0].back.orientation], [['O1'], ['O2'], 0]);
});

test('forced duplex leaves sheets of duplex maps as the form definition defines them', () => {
  const fd = formdef(map({ name: 'D', duplex: 'tumble' }), map({ name: 'S' }));
  const pages = ['D', 'D', 'S', 'S', 'D'];
  const { sheets } = buildSheets(5, pages, new Set([1, 3, 5]), fd, { forceDuplex: true });
  assert.deepEqual(sheets.map((s) => [pagesOf(s.front), pagesOf(s.back), s.duplex, s.forced, s.back.orientation]), [
    [[1], [2], 'tumble', false, 180],
    [[3], [4], 'simplex', true, 0],
    [[5], [], 'tumble', false, 180],
  ]);
});
