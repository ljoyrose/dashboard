// BLDFeedSheet: rooms in round order with grams a day, foods with grams a day and kg a week. Invented rows only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const S = createRequire(import.meta.url)('../feed-sheet.js');

const ROOMS = [{ id: 'a2', code: 'Room 2' }, { id: 'a1', code: 'Room 1' }, { id: 'a3', code: 'Room 3' }];
const DIET = { d1: { food: 'Food One', grams: '120', meals: '2' }, d2: { food: 'food one', grams: '100', meals: '3' },
  d3: { food: 'Food Two', grams: '50.5', meals: '' }, d5: { food: 'Food Two', grams: '200', meals: '2' } };
const DOGS = [{ id: 'd1', name: 'Dog B', room: 'a1' }, { id: 'd2', name: 'Dog A', room: 'a1' }, { id: 'd3', name: 'Dog C', room: 'a2' },
  { id: 'd4', name: 'Dog D', room: 'a2' }, { id: 'd5', name: 'Dog E', room: '' }];
const run = () => S.build({ rooms: ROOMS, dogs: DOGS, dietOf: (id) => DIET[id] || null });

test('by room: round order, empty rooms left out, dogs A to Z, grams a day per dog and per room', () => {
  const r = run();
  assert.deepEqual(r.rooms.map((x) => x.code), ['Room 2', 'Room 1']);
  assert.deepEqual(r.rooms[1].dogs.map((d) => [d.name, d.day]), [['Dog A', 300], ['Dog B', 240]]);
  assert.equal(r.rooms[1].day, 540);
  assert.deepEqual(r.rooms[0].dogs.map((d) => [d.name, d.food, d.day]), [['Dog C', 'Food Two', 50.5], ['Dog D', '', 0]]);
  assert.equal(r.rooms[0].day, 50.5);
  assert.deepEqual(r.unplaced.map((d) => d.name), ['Dog E']);
  assert.equal(r.noDiet, 1);
});

test('by food: one spelling each, its dogs and rooms, grams a day and kg a week; no diet is not a food', () => {
  const r = run();
  assert.deepEqual(r.foods.map((f) => f.food), ['Food One', 'Food Two']);
  assert.deepEqual(r.foods[0].dogs.map((d) => [d.name, d.roomCode]), [['Dog A', 'Room 1'], ['Dog B', 'Room 1']]);
  assert.equal(r.foods[0].day, 540);
  assert.equal(r.foods[0].weekKg, 3.8);
  assert.deepEqual(r.foods[1].dogs.map((d) => [d.name, d.roomCode]), [['Dog C', 'Room 2'], ['Dog E', '']]);
  assert.equal(r.foods[1].day, 450.5);
  assert.equal(r.foods[1].weekKg, 3.2);
});

test('a dog in a room that is not on the round counts as no room', () => {
  const r = S.build({ rooms: ROOMS, dogs: [{ id: 'd1', name: 'Dog B', room: 'zz' }], dietOf: (id) => DIET[id] });
  assert.equal(r.rooms.length, 0);
  assert.equal(r.unplaced[0].roomCode, '');
});
