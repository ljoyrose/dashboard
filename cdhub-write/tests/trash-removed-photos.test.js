'use strict';
// Which pictures are safe to bin after "Removed from gallery". Invented ids only; no Drive call is made.
const { test } = require('node:test');
const assert = require('node:assert');
const { standardEnv } = require('./harness');

const RM = 'Removed from gallery';
const L = (id, to, over) => Object.assign({ id: 'l-' + id, to_table: 'files', to_id: to, to_date: '2026-11-25', end_reason: RM }, over || {});
const F = (id, drive, over) => Object.assign({ id, drive_file_id: drive, kind: 'photo', source: 'Edited copy of orig' }, over || {});
const ORIG = { id: 'orig', drive_file_id: 'DORIG', kind: 'photo', source: 'drive' };

test('only pictures whose every link was removed, with no open link and no photo cell, are chosen', () => {
  const env = standardEnv({});
  const links = [
    L('1', 'f1'), L('2', 'f2'), L('2b', 'f2', { to_date: '', end_reason: '' }),   // f2 still has an open link
    L('3', 'f3'), L('3b', 'f3', { end_reason: 'Replaced by edited copy' }),       // f3 also ended for another reason
    L('4', 'f4'),                                                                  // f4 is in a dog's photo cell
    L('5', 'f5'), L('6', 'f6'), L('7', 'f7')
  ];
  const files = [ORIG, F('f1', 'D1'), F('f2', 'D2'), F('f3', 'D3'), F('f4', 'D4'), F('f5', 'D5'), F('f6', 'D5'), F('f7', 'D7', { kind: 'upload' })];
  const got = env.ctx.removedPhotoCandidates_(links, files, [{ id: 'sub-a', photo: 'D4' }]);
  assert.strictEqual(JSON.stringify(got.map((x) => x.id)), '["f1"]');   // f5/f6 share one Drive id; f7 is an upload, not a photo
});

test('a file with no links at all is never chosen', () => {
  const env = standardEnv({});
  assert.strictEqual(env.ctx.removedPhotoCandidates_([], [ORIG, F('f1', 'D1')], []).length, 0);
});

test('an imported original, or an edited copy whose original is missing, is never chosen', () => {
  const env = standardEnv({});
  const links = [L('a', 'imp'), L('b', 'lost')];
  const files = [ORIG, F('imp', 'DIMP', { source: 'drive' }), F('lost', 'DLOST', { source: 'Edited copy of gone' })];
  assert.strictEqual(env.ctx.removedPhotoCandidates_(links, files, []).length, 0);
});
