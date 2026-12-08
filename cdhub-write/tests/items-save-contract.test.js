'use strict';
/**
 * Items (More -> Items): a test entered for an earlier day goes through the save script's own date rules (4 Dec 2026).
 * Before, an earlier day was noon UTC and only marked confirm_unusual when over 7 days by the calendar, so a day exactly
 * 7 days back could be stopped with "more than 7 days ago". Now any earlier day is 12:00 London with confirm_unusual, on the
 * test row and on its readings. Invented ids only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, DEFAULT_NOW } = require('./harness');
const Items = require('../../cdhub/items-view.js');

const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(DEFAULT_NOW));
function addDays(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function check(env, spec, fields) {
  // the same field rules a save runs, with no lookups needed for these fields
  return env.ctx.validateInput_({ input: { happened_at: spec.input.happened_at || spec.input.taken_at } }, { happened_at: fields.at, confirm_unusual: fields.confirm_unusual || '' }, {}, DEFAULT_NOW);
}

test('a test 7 days back (late in the day) and one months back pass the date rules on the test row and its readings @regression', () => {
  const env = standardEnv();
  const T = env.ctx.TABLES;
  [addDays(TODAY, -7), addDays(TODAY, -8), '2026-03-01'].forEach((day) => {
    const w = Items.testAt(day, TODAY);
    assert.equal(w.earlier, true);
    [T.check_log, T.readings].forEach((spec) => {
      const r = check(env, spec, { at: w.at, confirm_unusual: 'yes' });
      assert.equal(Object.keys(r.errors).length, 0, day + ' ' + spec.key + ' ' + JSON.stringify(r.errors));
    });
  });
});

test('the old shape (noon UTC, not marked) is what the save script stopped for a day more than 7 days back', () => {
  const env = standardEnv();
  const r = check(env, env.ctx.TABLES.check_log, { at: addDays(TODAY, -8) + 'T12:00:00Z' });
  assert.match(JSON.stringify(r.errors), /more than 7 days ago/);
});

test('today keeps the time now; an earlier day is 12:00 London', () => {
  assert.deepEqual(Items.testAt(TODAY, TODAY, '2026-10-15T21:00:00.000Z'), { at: '2026-10-15T21:00:00.000Z', earlier: false });
  assert.equal(Items.londonNoon('2026-07-01'), '2026-07-01T11:00:00.000Z');
  assert.equal(Items.londonNoon('2026-12-01'), '2026-12-01T12:00:00.000Z');
});
