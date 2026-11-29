/** Manufacturer abbreviations of CMR names with their company (T398). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { manufacturerText } from '../../src/lib/meta/companies.js';

test('known abbreviations get the company, unknown ones stay as they are', () => {
  assert.equal(manufacturerText('IBM@@'), 'IBM (International Business Machines)');
  assert.equal(manufacturerText('XRX'), 'XRX (Xerox)');
  assert.equal(manufacturerText('ABC'), 'ABC');
  assert.equal(manufacturerText('@@@@@'), null);
});
