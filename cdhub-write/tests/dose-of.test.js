'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../../cdhub/meds-rows.js');

test('one answer for a medicine row: given, part or not, with the word to show', () => {
  const say = (outcome) => [M.doseOf({ outcome }), M.doseWord({ outcome })];
  for (const o of ['', undefined, 'ok', 'done', 'recorded', 'late']) assert.deepEqual(say(o), ['given', '']);
  assert.deepEqual(say('part_done'), ['part', 'part done']);
  assert.deepEqual(say('concern'), ['given', 'concern']);
  for (const o of ['not_done', 'not_given', 'void', 'note', 'not_needed', 'needed']) assert.equal(say(o)[0], 'not');
});

test('a corrected row is carried by its correction only when that one is shown or was not a dose', () => {
  const rows = [{ id: 'a' }, { id: 'b', corrects_id: 'a' }, { id: 'c', corrects_id: 'b', outcome: 'not_done' }, { id: 'x' }, { id: 'y', corrects_id: 'x' }, { id: 'l1', corrects_id: 'l2' }, { id: 'l2', corrects_id: 'l1' }];
  for (const list of [rows, rows.slice().reverse()]) {
    const by = M.carriedBy(list, (r) => r.id !== 'y');
    assert.deepEqual(['a', 'b', 'c', 'x', 'y', 'l1', 'l2'].map(by), ['c', 'c', '', '', '', '', '']);
  }
});
