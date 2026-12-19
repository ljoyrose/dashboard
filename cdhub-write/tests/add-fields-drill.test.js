'use strict';
// ADD NEW FIELDS DRILL (1.5.57, 9 Dec 2026, overseer): a TEST-copy-only web route so the drill can prove Add new fields
// (tableSetup_ -> setupHeader_) before the owner uses it on live. On live (no DRILL_PROPS_) it is refused and touches
// nothing; on the test copy it runs the same set-up path for the two lists with new fields only. Invented rows only.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { standardEnv } = require('./harness');

const AUDIT_H = ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'];
const COURSE = 'BLD-med_course.csv', DOSE = 'BLD-dispense.csv';
const sums = (env) => env.drive.map((f) => f.title + ':' + crypto.createHash('sha256').update(f.sheet ? JSON.stringify(f.sheet) : String(f.content)).digest('hex')).sort().join('|');
const get = (env, p) => JSON.parse(env.ctx.doGet({ parameter: p }).getContent());

function world(drill) {
  const env = standardEnv({ props: { TABLE_ON_med_course: 'true', TABLE_ON_dispense: 'true' } });
  const mc = env.ctx.TABLES.med_course, ds = env.ctx.TABLES.dispense;
  // as live: a 17-column course list (no new fields yet) and a 31-column dose list (one new field missing)
  const dose31 = ds.columns.concat(['request_id'], ds.moreColumns.slice(0, ds.moreColumns.indexOf('saved_by') + 1));
  env.addSheet(COURSE, [mc.columns.slice()]);
  env.addSheet(DOSE, [dose31]);
  env.addFile('BLD-audit_log.csv', AUDIT_H.join(',') + '\r\n');
  if (drill) env.ctx.DRILL_PROPS_ = { BLD_FOLDER_ID: env.props.BLD_FOLDER_ID || 'FOLDER-TEST' };
  return { env, mc, ds, dose31 };
}

test('live, with no DRILL_PROPS_: the add-fields drill is refused and touches nothing @regression', () => {
  const { env } = world(false);
  assert.equal(typeof env.ctx.DRILL_PROPS_, 'undefined');
  const touched = [];
  const spy = (obj, name) => { Object.keys(obj).forEach((k) => { if (typeof obj[k] === 'function') { const f = obj[k]; obj[k] = function () { touched.push(name + '.' + k); return f.apply(this, arguments); }; } }); };
  ['DriveApp', 'SpreadsheetApp', 'CacheService', 'PropertiesService', 'LockService', 'Session', 'ScriptApp', 'UrlFetchApp'].forEach((n) => { if (env.ctx[n]) spy(env.ctx[n], n); });
  const s0 = sums(env), w0 = env.writes.length;
  ['TABLE_ON_med_course', 'TABLE_ON_dispense', ''].forEach((key) => {
    const r = get(env, { probe: 'add_fields', key });
    assert.equal(r.ok, false, key);
    assert.equal(r.code, 'NOT_ALLOWED', key);
  });
  assert.deepEqual(touched, [], 'no service called on live: ' + touched.join(', '));
  assert.equal(sums(env), s0); assert.equal(env.writes.length, w0);
});

test('test copy: only the two lists with new fields can be tried; any other key is refused and nothing changes', () => {
  const { env } = world(true);
  const s0 = sums(env);
  ['TABLE_ON_area_reading', 'TABLE_ON_feeding_plan_lines', 'TABLE_ON_med_course ', 'med_course', 'BLD-dispense.csv', 'SAVE_ENABLED', ''].forEach((key) => {
    const r = get(env, { probe: 'add_fields', key });
    assert.equal(r.code, 'NOT_ALLOWED', key);
  });
  assert.equal(get(env, { probe: 'add_fields' }).code, 'NOT_ALLOWED', 'no key');
  assert.equal(sums(env), s0);
  assert.equal(env.created.length, 0);
});

test('test copy: the drill adds the new fields to a 17-column course list and a 31-column dose list, through Set up, words and column names only', () => {
  const { env, mc, dose31 } = world(true);
  const seen = [];
  const realSetup = env.ctx.tableSetup_;
  env.ctx.tableSetup_ = (k, now) => { seen.push(k); return realSetup(k, now); };   // the same path the owner's Set up runs
  const c = get(env, { probe: 'add_fields', key: 'TABLE_ON_med_course' });
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.message, 'New fields added to Courses: how it repeats, every how many days or which week, day of the week, number of doses, how it was recorded.');
  assert.equal(c.header, 'added: repeat repeat_n repeat_weekday doses how_recorded');
  assert.deepEqual(c.columns, Array.from(mc.columns).concat(['repeat', 'repeat_n', 'repeat_weekday', 'doses', 'how_recorded']));
  assert.equal(c.columns.length, 22);
  const d = get(env, { probe: 'add_fields', key: 'TABLE_ON_dispense' });
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.equal(d.message, 'New fields added to Doses given: how it was recorded.');
  assert.deepEqual(d.columns, Array.from(dose31).concat(['how_recorded']));
  assert.equal(d.columns.length, 32);
  assert.deepEqual(seen, ['TABLE_ON_med_course', 'TABLE_ON_dispense']);
  assert.deepEqual(Object.keys(c).sort(), ['columns', 'header', 'key', 'message', 'ok', 'v']);   // v (19 Dec 2026, S): every answer says its script version
  assert.ok(!/BLD-|\.csv|@|FOLDER/.test(JSON.stringify([c, d])), 'no file names, addresses or ids: ' + JSON.stringify([c, d]));
  // run again: nothing more to add
  const again = get(env, { probe: 'add_fields', key: 'TABLE_ON_med_course' });
  assert.equal(again.message, 'Already set up.');
  assert.equal(again.header, 'unchanged');
});
