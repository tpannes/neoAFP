/**
 * Specified Vertical Font Size in the Coded Font Index (FOCA Reference, CFI bytes 16–17): 20ths of
 * a point (1440ths of an inch), 0 = none; FOCA allows up to 65,535 (T423, external review S1), only
 * X'FFF0' (written by some generators in outline coded fonts) and X'FFFF' are no size either.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { specifiedSize } from '../../src/lib/foca/coded-font.js';

test('CFI vertical size is taken as 1/1440 inch (10.8 pt = 216)', () => {
  assert.equal(specifiedSize(216), 216);
  assert.equal(specifiedSize(200), 200);
});

test('zero, X\'FFF0\' and X\'FFFF\' give no size; large FOCA sizes are kept', () => {
  assert.equal(specifiedSize(0), null);
  assert.equal(specifiedSize(0xfff0), null);
  assert.equal(specifiedSize(0xffff), null);
  assert.equal(specifiedSize(32767), 32767);
  assert.equal(specifiedSize(32768), 32768);
  assert.equal(specifiedSize(65520 - 1), 65519);
});
