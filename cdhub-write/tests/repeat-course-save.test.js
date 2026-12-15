'use strict';
/**
 * Repeating courses (1.5.54, 9 Dec 2026): a course may repeat every N days or monthly on the Nth weekday, and may end
 * after a number of doses. The new fields are optional columns after set_at; an older list keeps saving daily courses
 * unchanged and refuses only a repeat, naming the column. "Add new fields" on the owner page adds the missing columns to
 * the end of the header row, logged. how_recorded 'import' is owner only. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const NOW = Date.UTC(2026, 11, 9, 10, 0, 0);
const AUDIT_H = ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'];
const COURSE = 'BLD-med_course.csv', DOSE = 'BLD-dispense.csv';
const NEW_COURSE = ['repeat', 'repeat_n', 'repeat_weekday', 'doses', 'how_recorded'];

function world(o = {}) {
  const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_med_course: 'true', TABLE_ON_dispense: 'true' } });
  const mc = env.ctx.TABLES.med_course, ds = env.ctx.TABLES.dispense;
  env.addSheet(COURSE, [o.courseHeader || mc.columns.concat(mc.moreColumns)].concat(o.courseRows || []));
  env.addSheet(DOSE, [o.doseHeader || ds.columns.concat(['request_id'], ds.moreColumns)].concat(o.doseRows || []));
  if (o.audit !== false) env.addFile('BLD-audit_log.csv', AUDIT_H.join(',') + '\r\n');
  env.email = 'owner@example.test';
  return env;
}
const plan = (over) => Object.assign({ subject_id: 'sub-test-e', product: 'Pretend chew', dose_volume: '1 chew', times: '09:00', start_on: '2026-12-05' }, over);
const dose = (over) => Object.assign({ subject_id: 'sub-test-e', given_on: '2026-12-05', product: 'Pretend chew', dose_volume: '1 chew' }, over);
const rows = (env, f) => { const r = env.rows(f); return r.slice(1).map((x) => Object.fromEntries(r[0].map((h, i) => [h, x[i]]))); };
const add = (env, table, fields, code) => save(env, req(env, code ? { table, fields, code } : { table, fields }));
const audit = (env) => {
  const [h, ...rs] = env.ctx.csvParse_(env.file('BLD-audit_log.csv')[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rs.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
};

test('an older course list (17 columns) still saves a daily course exactly as before, and refuses only a repeat, naming the column @regression', () => {
  const mc = standardEnv({ nowMs: NOW }).ctx.TABLES.med_course;
  const env = world({ courseHeader: mc.columns.slice() });
  const a = add(env, 'med_course', plan({ days: '7' }));
  assert.equal(a.ok, true, JSON.stringify(a));
  const raw = env.rows(COURSE);
  assert.equal(raw[0].length, 17);
  assert.equal(raw[1].length, 17, 'no extra cells written');
  const r = add(env, 'med_course', plan({ repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'sat', doses: '4' }));
  assert.equal(r.ok, false);
  assert.match(r.fields.repeat, /^This list has no place for how it repeats yet, so this cannot be saved\. .* Add new fields\.$/);
  assert.equal(env.rows(COURSE).length, 2, 'nothing written');
});

test('a monthly course on the 1st Saturday that ends after 4 doses saves with its repeat fields @regression', () => {
  const env = world();
  const a = add(env, 'med_course', plan({ repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'sat', doses: '4' }));
  assert.equal(a.ok, true, JSON.stringify(a));
  const r = rows(env, COURSE)[0];
  assert.deepEqual([r.repeat, r.repeat_n, r.repeat_weekday, r.doses, r.days, r.end_on, r.how_recorded], ['monthly_nth_weekday', '1', 'sat', '4', '', '', '']);
  const b = add(env, 'med_course', plan({ repeat: 'every_n_days', repeat_n: '28', end_on: '2027-06-01' }));
  assert.equal(b.ok, true, JSON.stringify(b));
  const last = add(env, 'med_course', plan({ repeat: 'monthly_nth_weekday', repeat_n: '5', repeat_weekday: 'fri', days: '365' }));
  assert.equal(last.ok, true, '5 = the last Friday: ' + JSON.stringify(last));
});

test('repeat rules: each repeat needs its own numbers, daily takes none, and a course needs a length @regression', () => {
  const env = world();
  const bad = (f, field, why) => { const r = add(env, 'med_course', plan(f)); assert.ok(r.fields && r.fields[field], why + ': ' + JSON.stringify(r)); };
  bad({ repeat: 'every_n_days', days: '30' }, 'repeat_n', 'every N days without N');
  bad({ repeat: 'every_n_days', repeat_n: '1', days: '30' }, 'repeat_n', 'every 1 day is daily');
  bad({ repeat: 'every_n_days', repeat_n: '91', days: '300' }, 'repeat_n', 'over 90');
  bad({ repeat: 'monthly_nth_weekday', repeat_n: '6', repeat_weekday: 'sat', doses: '4' }, 'repeat_n', 'week 6');
  bad({ repeat: 'monthly_nth_weekday', repeat_n: '1', doses: '4' }, 'repeat_weekday', 'no weekday');
  bad({ repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'saturday', doses: '4' }, 'repeat_weekday', 'not a weekday code');
  bad({ repeat_n: '3', days: '7' }, 'repeat_n', 'daily with a number');
  bad({ repeat: 'every_n_days', repeat_n: '3', repeat_weekday: 'mon', days: '30' }, 'repeat_weekday', 'weekday on every N days');
  bad({ repeat: 'weekly', days: '7' }, 'repeat', 'unknown repeat');
  bad({ doses: '0' }, 'doses', 'no doses');
  bad({ doses: '401' }, 'doses', 'over 400');
  bad({}, 'days', 'no days, end date or doses');
  assert.equal(rows(env, COURSE).length, 0);
  const ok = add(env, 'med_course', plan({ doses: '10' }));
  assert.equal(ok.ok, true, 'a number of doses alone gives the length: ' + JSON.stringify(ok));
});

test('how_recorded import is owner only on courses and doses; staff may send the other values', () => {
  const env = world();
  const sc = add(env, 'med_course', plan({ days: '3', how_recorded: 'import' }));
  assert.equal(sc.code, 'OWNER_ONLY_FIELD', JSON.stringify(sc));
  const sd = add(env, 'dispense', dose({ how_recorded: 'import' }));
  assert.equal(sd.code, 'OWNER_ONLY_FIELD', JSON.stringify(sd));
  assert.equal(rows(env, COURSE).length + rows(env, DOSE).length, 0);
  assert.equal(add(env, 'med_course', plan({ days: '3', how_recorded: 'app' })).ok, true);
  const rep = add(env, 'dispense', dose({ how_recorded: 'reported' }));
  assert.equal(rep.ok, true, JSON.stringify(rep));
  assert.equal(rows(env, DOSE)[0].how_recorded, 'reported');
  assert.equal(add(env, 'med_course', plan({ days: '3', how_recorded: 'import' }), env.codes.owner).ok, true);
  assert.equal(add(env, 'dispense', dose({ given_on: '2026-12-06', how_recorded: 'import', source: 'import: paper' }), env.codes.owner).ok, true);
  assert.equal(add(env, 'dispense', dose({ how_recorded: 'seen' })).fields.how_recorded.length > 0, true);
});

test('a dose list whose header ends in saved_by still saves; how_recorded is refused until the column is added @regression', () => {
  const ds = standardEnv({ nowMs: NOW }).ctx.TABLES.dispense;
  const h = ds.columns.concat(['request_id'], ds.moreColumns.slice(0, ds.moreColumns.indexOf('saved_by') + 1));
  const env = world({ doseHeader: h });
  const a = add(env, 'dispense', dose());
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(env.rows(DOSE)[1].length, h.length);
  const r = add(env, 'dispense', dose({ given_on: '2026-12-06', how_recorded: 'reported' }));
  assert.match(r.fields.how_recorded, /^This list has no place for how it was recorded yet/);
});

test('Add new fields: the owner page lists the lists that lack them; Set up adds them to the end of the header, logged, rows untouched @regression', () => {
  const env0 = standardEnv({ nowMs: NOW }), mc = env0.ctx.TABLES.med_course, ds = env0.ctx.TABLES.dispense;
  const oldDose = ds.columns.concat(['request_id'], ds.moreColumns.slice(0, ds.moreColumns.indexOf('saved_by') + 1));
  const courseRow = mc.columns.map((c) => (c === 'id' ? 'mcr-old1' : c === 'subject_id' ? 'sub-test-e' : c === 'times' ? '08:00' : ''));
  const doseRow = oldDose.map((c) => (c === 'id' ? 'dsp-old1' : c === 'product' ? 'Pretend chew' : ''));
  const env = world({ courseHeader: mc.columns.slice(), courseRows: [courseRow], doseHeader: oldDose, doseRows: [doseRow] });
  const f = env.ctx.ui_tableFields();
  assert.equal(f.ok, true, JSON.stringify(f));
  const byKey = Object.fromEntries(f.result.tables.map((t) => [t.key, t]));
  assert.deepEqual(Array.from(byKey.TABLE_ON_med_course.add), NEW_COURSE);
  assert.deepEqual(Array.from(byKey.TABLE_ON_dispense.add), ['how_recorded']);
  const s = env.ctx.ui_tableSetup('TABLE_ON_med_course');
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.equal(s.result.message, 'New fields added to Courses: how it repeats, every how many days or which week, day of the week, number of doses, how it was recorded.');
  assert.deepEqual(env.rows(COURSE)[0].slice(0, 22), mc.columns.concat(NEW_COURSE));
  assert.deepEqual(env.rows(COURSE)[1].slice(0, 17), courseRow, 'the row already there is unchanged');
  assert.doesNotMatch(s.result.message, /BLD-|_|\.csv/, 'plain words only');
  const log = audit(env).filter((x) => x.action === 'table_columns');
  assert.equal(log.length, 1);
  assert.equal(log[0].table_name, 'TABLE_ON_med_course');
  assert.equal(log[0].before, COURSE);
  assert.equal(log[0].after, 'added: ' + NEW_COURSE.join(' '));
  assert.equal(log[0].person_id, 'owner');
  // a repeat course now saves, and the old row reads its new fields as blank
  assert.equal(add(env, 'med_course', plan({ repeat: 'monthly_nth_weekday', repeat_n: '1', repeat_weekday: 'sat', doses: '4' })).ok, true);
  assert.equal(rows(env, COURSE)[0].repeat || '', '');
  const again = env.ctx.ui_tableSetup('TABLE_ON_med_course');
  assert.equal(again.result.message, 'Already set up.');
  assert.equal(audit(env).filter((x) => x.action === 'table_columns').length, 1, 'nothing more logged');
  assert.equal(env.ctx.ui_tableSetup('TABLE_ON_dispense').result.message, 'New fields added to Doses given: how it was recorded.');
  assert.deepEqual(env.rows(DOSE)[1].slice(0, oldDose.length), doseRow);
  assert.deepEqual(Array.from(env.ctx.ui_tableFields().result.tables), [], 'both up to date');
});

test('Add new fields leaves an unexpected header alone and says so; only the owner; a change log with other columns, nothing added', () => {
  const mc = standardEnv({ nowMs: NOW }).ctx.TABLES.med_course;
  const odd = mc.columns.slice(0, 16).concat(['extra_col', 'set_at']);
  const env = world({ courseHeader: odd });
  assert.deepEqual(Array.from(env.ctx.ui_tableFields().result.tables.filter((t) => t.key === 'TABLE_ON_med_course').map((t) => t.state)), ['odd']);
  const s = env.ctx.ui_tableSetup('TABLE_ON_med_course');
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.equal(s.result.message, 'Courses has columns this page does not expect, so no fields were added. Nothing in it was changed.');
  assert.deepEqual(env.rows(COURSE)[0], odd);
  assert.equal(audit(env).filter((x) => x.action === 'table_columns').length, 0);
  const staff = world({ courseHeader: mc.columns.slice() }); staff.email = 'staff@example.test';
  assert.equal(staff.ctx.ui_tableFields().code, 'NOT_OWNER');
  assert.equal(staff.ctx.ui_tableSetup('TABLE_ON_med_course').code, 'NOT_OWNER');
  assert.equal(staff.rows(COURSE)[0].length, 17);
  const noLog = world({ courseHeader: mc.columns.slice(), audit: false });
  noLog.addFile('BLD-audit_log.csv', 'id,when,what\r\n');   // 1.5.58: a missing log is made; one with other columns refuses
  assert.equal(noLog.ctx.ui_tableSetup('TABLE_ON_med_course').ok, false);
  assert.equal(noLog.rows(COURSE)[0].length, 17, 'odd change log, nothing added');
});

test('a CSV course list gets its new fields only while it has no rows', () => {
  const env0 = standardEnv({ nowMs: NOW }), mc = env0.ctx.TABLES.med_course;
  const mk = (rowsText) => {
    const env = standardEnv({ nowMs: NOW, props: { TABLE_ON_med_course: 'true' } });
    env.addFile(COURSE, mc.columns.join(',') + '\r\n' + rowsText);
    env.addFile('BLD-audit_log.csv', AUDIT_H.join(',') + '\r\n');
    env.email = 'owner@example.test';
    return env;
  };
  const empty = mk('');
  assert.equal(empty.ctx.ui_tableSetup('TABLE_ON_med_course').ok, true);
  assert.equal(empty.file(COURSE)[0].content, mc.columns.concat(NEW_COURSE).join(',') + '\r\n');
  const full = mk('mcr-old1,' + ','.repeat(mc.columns.length - 2) + '\r\n');
  const before = full.file(COURSE)[0].content;
  const r = full.ctx.ui_tableSetup('TABLE_ON_med_course');
  assert.equal(r.ok, false);
  assert.match(r.message, /already has rows, so fields cannot be added here\. Nothing was changed\./);
  assert.equal(full.file(COURSE)[0].content, before);
});

test('Add new fields on a full-width sheet widens it first, and writes only to the first tab, never a second one @regression', () => {
  const env0 = standardEnv({ nowMs: NOW }), mc = env0.ctx.TABLES.med_course, ds = env0.ctx.TABLES.dispense;
  const live = ds.columns.concat(['request_id'], ds.moreColumns.slice(0, ds.moreColumns.indexOf('saved_by') + 1));
  assert.equal(live.length, 31, 'the live dose list is 31 columns wide');
  const doseRow = live.map((c) => (c === 'id' ? 'dsp-old1' : c === 'product' ? 'Pretend chew' : ''));
  const env = world({ courseHeader: mc.columns.slice(), doseHeader: live, doseRows: [doseRow] });
  const doseFile = env.file(DOSE)[0], courseFile = env.file(COURSE)[0];
  doseFile.maxCols = 31; courseFile.maxCols = 17;   // no spare columns, as live
  const removed = [['id', 'removed_on'], ['dsp-gone', '2026-12-01']];
  doseFile.extraTabs = [{ id: doseFile.id + '-2', title: 'removed rows', sheet: removed.map((r) => r.slice()), fmt: {}, maxRows: 2 }];
  assert.throws(() => env.tabOf(doseFile).getRange(1, 32, 1, 1), /outside the dimensions/, 'the pretend sheet refuses a cell past its width');
  const d = env.ctx.ui_tableSetup('TABLE_ON_dispense');
  assert.equal(d.ok, true, JSON.stringify(d));
  assert.equal(d.result.message, 'New fields added to Doses given: how it was recorded.');
  assert.equal(doseFile.maxCols, 32, 'widened by one column before writing');
  assert.deepEqual(env.rows(DOSE)[0], live.concat(['how_recorded']));
  assert.deepEqual(env.rows(DOSE)[1].slice(0, 31), doseRow);
  assert.deepEqual(doseFile.extraTabs[0].sheet, removed, 'the second tab is untouched');
  const c = env.ctx.ui_tableSetup('TABLE_ON_med_course');
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(courseFile.maxCols, 22);
  assert.deepEqual(env.rows(COURSE)[0], mc.columns.concat(NEW_COURSE));
  // saves now land on the first tab with the new field
  assert.equal(add(env, 'dispense', dose({ how_recorded: 'reported' })).ok, true);
  assert.equal(rows(env, DOSE)[1].how_recorded, 'reported');
  assert.deepEqual(doseFile.extraTabs[0].sheet, removed);
});
