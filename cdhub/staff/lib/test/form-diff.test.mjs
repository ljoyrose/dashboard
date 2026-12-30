import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../form-diff.js');

test('a box is judged against what the form showed when it opened', () => {
  assert.equal(D.judge('A', 'A', 'A'), 'nothing');
  assert.equal(D.judge('A', 'A', 'B'), 'nothing');
  assert.equal(D.judge('A', 'B', 'A'), 'send');
  assert.equal(D.judge('A', 'B', 'B'), 'nothing');
  assert.equal(D.judge('A', 'C', 'B'), 'clash');
  assert.equal(D.judge('A', ' A ', 'B'), 'nothing');
  assert.equal(D.judge('', '', null), 'nothing');
  assert.equal(D.judge(undefined, 'x', ''), 'send');
  assert.equal(D.judge('A', '', 'A'), 'send');
});

test('only changed boxes are sent; a clash carries both values', () => {
  const r = D.boxes({ name: 'A', dob: '1', sex: 'F' }, { name: 'C', dob: '2', sex: 'F' }, { name: 'B', dob: '1', sex: 'M' });
  assert.deepEqual(r, { send: { dob: '2' }, clash: [{ key: 'name', theirs: 'B', mine: 'C' }], any: true });
  assert.deepEqual(D.boxes({ a: '1' }, { a: '1' }, { a: '9' }), { send: {}, clash: [], any: false });
});

test('ticks: what someone else added or ended meanwhile is left alone', () => {
  assert.deepEqual(D.ticks(['a'], ['a', 'c'], ['a', 'b']), { add: ['c'], end: [] });
  assert.deepEqual(D.ticks(['a', 'b'], ['b'], ['a', 'b', 'd']), { add: [], end: ['a'] });
  assert.deepEqual(D.ticks(['a', 'b'], ['b'], ['b']), { add: [], end: [] });
  assert.deepEqual(D.ticks(['a'], ['a', 'c'], ['a', 'c']), { add: [], end: [] });
  assert.deepEqual(D.ticks(['a'], ['a'], []), { add: [], end: [] });
});
