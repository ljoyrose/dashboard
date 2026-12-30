// Diet per dog (feeding PR 1, 3 Dec 2026): the row in force, history kept, removal hides, foods remembered, and the
// grams hint from the owner's feed.g_per_kg.* rule rows. Invented rows only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const D = createRequire(import.meta.url)('../diet.js');

const R = (id, over) => Object.assign({ id, subject_id: 'dog-a', food: 'Food One', grams: '100', meals: '2', effective_from: '2026-12-01', set_at: '2026-12-01T09:00:00Z' }, over);

test('the diet in force is the newest row on or before the day; a later row waits; history keeps every row', () => {
  const rows = [R('d1'), R('d2', { grams: '120', effective_from: '2026-12-05' }), R('d3', { subject_id: 'dog-b' })];
  assert.equal(D.current(rows, 'dog-a', '2026-12-03').id, 'd1');
  assert.equal(D.upcoming(rows, 'dog-a', '2026-12-03').id, 'd2');
  assert.equal(D.current(rows, 'dog-a', '2026-12-05').id, 'd2');
  assert.equal(D.current(rows, 'dog-a', '2026-11-30'), null);
  assert.deepEqual(D.history(rows, 'dog-a').map((r) => r.id), ['d2', 'd1']);
});

test('Removed hides the diet but keeps the rows; a corrected row is hidden and its fix is used @regression', () => {
  const rows = [R('d1'), R('d2', { food: '', grams: '', meals: '', end_reason: 'Removed', effective_from: '2026-12-04' })];
  assert.equal(D.current(rows, 'dog-a', '2026-12-04'), null);
  assert.equal(D.current(rows, 'dog-a', '2026-12-03').id, 'd1');
  assert.equal(D.history(rows, 'dog-a').length, 2);
  const fixed = [R('d1', { grams: '1000' }), R('d9', { grams: '100', corrects_id: 'd1', change_reason: 'typo', set_at: '2026-12-01T10:00:00Z' })];
  assert.equal(D.current(fixed, 'dog-a', '2026-12-03').id, 'd9');
  assert.deepEqual(D.history(fixed, 'dog-a').map((r) => r.id), ['d9']);
});

test('the same day twice: the later save wins', () => {
  const rows = [R('d1', { set_at: '2026-12-01T10:00:00Z', grams: '90' }), R('d2', { set_at: '2026-12-01T08:00:00Z' })];
  assert.equal(D.current(rows, 'dog-a', '2026-12-01').grams, '90');
});

test('foods: one spelling each, A to Z; a hidden row\'s food is dropped', () => {
  const rows = [R('d1', { food: 'food one' }), R('d2', { food: 'Food One', set_at: '2026-12-02T00:00:00Z' }), R('d3', { food: 'Another' }), R('d4', { food: 'Typo food' }),
    R('d5', { food: 'Another', corrects_id: 'd4', change_reason: 'typo' })];
  assert.deepEqual(D.foods(rows), ['Another', 'Food One']);
});

test('the card line', () => {
  assert.equal(D.line(R('d1')), 'Food: Food One · 100g × 2');
  assert.equal(D.line(null), '');
});

const RULES = [
  { rule_key: 'feed.g_per_kg.1-5', value: '18-25', effective_from: '2026-01-01' },
  { rule_key: 'feed.g_per_kg.5-10', value: '15-18', effective_from: '2026-01-01' },
  { rule_key: 'feed.g_per_kg.10-25', value: '12-15', effective_from: '2026-01-01' },
  { rule_key: 'feed.g_per_kg.25-45', value: '10-12', effective_from: '2026-01-01' }
];

test('grams hint: the band for the weight, per day and per meal; edges go to the heavier band; the top band includes its end @regression', () => {
  const s = D.suggest(RULES, '2026-12-03', 10, 2);
  assert.deepEqual([s.band.from, s.dayLow, s.dayHigh, s.mealLow, s.mealHigh], [10, 120, 150, 60, 75]);
  assert.equal(D.suggest(RULES, '2026-12-03', 5, 1).band.from, 5);
  assert.equal(D.suggest(RULES, '2026-12-03', 45, 1).band.from, 25);
  assert.equal(D.suggest(RULES, '2026-12-03', 0.8, 1), null);
  assert.equal(D.suggest(RULES, '2026-12-03', 46, 1), null);
  assert.equal(D.suggest(RULES, '2026-12-03', '', 1), null);
});

test('grams hint: no rule rows, no hint; a later row replaces a band from its date; an ended row stops', () => {
  assert.equal(D.suggest([], '2026-12-03', 10, 2), null);
  const later = RULES.concat([{ rule_key: 'feed.g_per_kg.10-25', value: '11-14', effective_from: '2026-12-02' }]);
  assert.equal(D.suggest(later, '2026-12-01', 10, 1).dayLow, 120);
  assert.equal(D.suggest(later, '2026-12-02', 10, 1).dayLow, 110);
  const ended = [{ rule_key: 'feed.g_per_kg.10-25', value: '12-15', effective_from: '2026-01-01', to_date: '2026-11-30' }];
  assert.equal(D.suggest(ended, '2026-12-03', 10, 1), null);
});

test('line: a blank or unreadable amount or meals says not recorded, never 0g or × 1', () => {
  ['', 'abc', '0'].forEach((v) => assert.equal(D.line(R('d1', { grams: v })), 'Food: Food One · not recorded'));
  ['', 'abc', '0', '2.5'].forEach((v) => assert.equal(D.line(R('d1', { meals: v })), 'Food: Food One · not recorded'));
  assert.equal(D.line(R('d1', { grams: '50.5', meals: '1' })), 'Food: Food One · 50.5g × 1');
});
