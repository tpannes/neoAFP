/**
 * What's New: only a new major version shows its notes (from 2.0.0 on; version 1 has none);
 * minor and bug-fix releases of a seen major version show nothing.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { majorOf, pendingNotes, RELEASE_NOTES } from '../../src/viewer/whats-new.js';
import { VERSION } from '../../src/version.js';

const NOTES = { 2: ['a', 'b'], 3: ['c'] };

test('only a new major version shows its notes', () => {
  assert.equal(majorOf('2.1.3'), '2');
  assert.deepEqual(pendingNotes('2.0.0', null, NOTES), { version: '2.0', major: '2', items: ['a', 'b'] });
  assert.deepEqual(pendingNotes('2.0.0', '1', NOTES), { version: '2.0', major: '2', items: ['a', 'b'] });
  assert.equal(pendingNotes('2.0.0', '2', NOTES), null, 'closed');
  assert.equal(pendingNotes('2.3.1', '2', NOTES), null, 'minor and bug-fix releases');
  assert.equal(pendingNotes('2.4.0', '2.0', NOTES), null, 'a stored "2.0" counts as major 2');
  assert.deepEqual(pendingNotes('3.0.0', '2', NOTES).items, ['c'], 'next major version');
});

test('version 1 shows nothing; every major version from 2 on has notes', () => {
  assert.equal(pendingNotes('1.0.0', null), null);
  assert.equal(pendingNotes('1.4.2', null), null);
  const major = Number(majorOf(VERSION));
  if (major >= 2) assert.ok(RELEASE_NOTES[major]?.length, `notes for version ${major}`);
});
