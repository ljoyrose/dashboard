'use strict';
/**
 * FEATURES ON/OFF (8 Dec 2026, owner request: "yes build the switch page"). The owner turns parts of the save system on
 * and off on her owner page. Owner only (her Google account), only the switches the code knows, each change logged, and
 * nothing else ever sent. Invented rows, codes and addresses only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');

const AUDIT_H = ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'];
const SECRET = 'pretend-secret-0123456789';

function envS(o = {}) {
  const env = standardEnv({ props: Object.assign({ PEPPER_TEST: SECRET, MODE_area_reading: 'direct', DOG_PHOTOS_FOLDER_ID: 'FOLDER-PHOTOS-TEST', TABLE_ON_staff: 'true', TABLE_ON_unknown_thing: 'true' }, o.props || {}) });
  if (o.audit !== false) env.addFile('BLD-audit_log.csv', AUDIT_H.join(',') + '\r\n');
  env.email = 'owner@example.test';
  return env;
}
const audit = (env) => {
  const [h, ...rows] = env.ctx.csvParse_(env.file('BLD-audit_log.csv')[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
};

test('the owner sees only the feature switches, each on or off, and no other setting @regression', () => {
  const env = envS();
  const r = env.ctx.ui_switchList();
  assert.equal(r.ok, true, JSON.stringify(r));
  const list = r.result.switches;
  assert.ok(list.length >= 40, 'every known switch: ' + list.length);
  list.forEach((s) => {
    assert.deepEqual(Object.keys(s).sort(), ['key', 'label', 'on']);
    assert.match(s.key, /^TABLE_ON_[a-z_]+$/);
    assert.equal(typeof s.on, 'boolean');
  });
  assert.equal(list.find((s) => s.key === 'TABLE_ON_area_reading').on, true);
  const text = JSON.stringify(r);
  Object.keys(env.props).filter((k) => k.indexOf('TABLE_ON_') !== 0).forEach((k) => {
    assert.ok(text.indexOf(k) < 0, 'no other key: ' + k);
    const v = String(env.props[k]);
    if (v.length > 5 && v !== 'true' && v !== 'false') assert.ok(text.indexOf(v) < 0, 'no other value (' + k + ')');
  });
  assert.ok(text.indexOf(SECRET) < 0);
  assert.ok(text.indexOf('TABLE_ON_staff') < 0, 'a proposed table is not listed');
  assert.ok(text.indexOf('TABLE_ON_unknown_thing') < 0, 'a switch the code does not read is not listed');
});

test('every switch has a plain label, and the scoring scheme reads as the owner asked (Breed 7)', () => {
  const env = envS();
  const keys = env.ctx.switchKeys_().map((k) => k.slice('TABLE_ON_'.length));
  keys.forEach((k) => assert.ok(Object.prototype.hasOwnProperty.call(env.ctx.SWITCH_LABELS_, k), 'label for ' + k));
  assert.equal(env.ctx.switchLabel_('TABLE_ON_score_scheme'), 'Breed 7: scoring scheme');
  assert.ok(!/Breed Better/.test(JSON.stringify(env.ctx.switchList_())), 'the old name is gone');
});

test('anyone but the owner\'s Google account is refused, to list or to change', () => {
  ['staff@example.test', '', 'platform@example.test'].forEach((email) => {
    const env = envS();
    env.email = email;
    const l = env.ctx.ui_switchList();
    assert.equal(l.ok, false, email);
    assert.equal(l.code, 'NOT_OWNER');
    const s = env.ctx.ui_switchSet('TABLE_ON_area_reading', false);
    assert.equal(s.code, 'NOT_OWNER');
    assert.equal(env.props.TABLE_ON_area_reading, 'true', 'unchanged');
  });
});

test('no code can reach the switches through a save, not even the owner\'s', () => {
  const env = envS();
  ['staff', 'owner'].forEach((who) => {
    const r = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { code: env.codes[who], action: 'switch_set', fields: { key: 'TABLE_ON_area_reading', value: 'false' } })) } }).getContent());
    assert.equal(r.ok, false, who + ' ' + JSON.stringify(r));
  });
  assert.equal(env.props.TABLE_ON_area_reading, 'true');
});

test('only a known feature switch, set to on or off, can be changed', () => {
  const env = envS();
  [['PEPPER_TEST', false], ['MODE_area_reading', false], ['SAVE_ENABLED', false], ['TABLE_ON_staff', true], ['TABLE_ON_unknown_thing', false],
    ['TABLE_ON_AREA_READING', true], ['TABLE_ON_area_reading ', false], ['', true]].forEach(([k, v]) => {
    const r = env.ctx.ui_switchSet(k, v);
    assert.equal(r.ok, false, k);
    assert.equal(r.code, 'INVALID', k);
  });
  ['yes', '1', '', 'TRUE'].forEach((v) => assert.equal(env.ctx.ui_switchSet('TABLE_ON_area_reading', v).code, 'INVALID', v));
  assert.equal(env.props.PEPPER_TEST, SECRET);
  assert.equal(env.props.MODE_area_reading, 'direct');
  assert.equal(env.props.SAVE_ENABLED, 'true');
  assert.equal(env.props.TABLE_ON_staff, 'true');
  assert.equal(audit(env).length, 0, 'nothing logged');
});

test('a change writes one change-log line and applies to the next save', () => {
  const env = envS();
  assert.equal(save(env, req(env, {})).ok, true, 'on: a reading saves');
  const r = env.ctx.ui_switchSet('TABLE_ON_area_reading', false);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(JSON.parse(JSON.stringify(r.result)), { key: 'TABLE_ON_area_reading', label: 'Areas: temperatures', on: false, changed: true });
  assert.equal(env.props.TABLE_ON_area_reading, 'false');
  const a = audit(env);
  assert.equal(a.length, 1);
  assert.deepEqual({ action: a[0].action, table_name: a[0].table_name, record_id: a[0].record_id, before: a[0].before, after: a[0].after, person_id: a[0].person_id, reason: a[0].reason, sign_in_id: a[0].sign_in_id, device_id: a[0].device_id },
    { action: 'switch', table_name: 'TABLE_ON_area_reading', record_id: 'TABLE_ON_area_reading', before: 'true', after: 'false', person_id: 'owner', reason: '', sign_in_id: '', device_id: '' });
  assert.equal(save(env, req(env, {})).ok, false, 'off: the next reading is refused');
  assert.equal(env.ctx.ui_switchSet('TABLE_ON_area_reading', true).ok, true);
  const again = save(env, req(env, { fields: { area_id: 'area-t2', min_c: '21.4', max_c: '24.1' } }));
  assert.equal(again.ok, true, 'on again: ' + JSON.stringify(again));
  assert.equal(audit(env).length, 2);
  const same = env.ctx.ui_switchSet('TABLE_ON_area_reading', true);
  assert.equal(same.result.changed, false, 'already on: nothing to log');
  assert.equal(audit(env).length, 2);
});

test('a change log with other columns, no change; and a log line that cannot be written puts the switch back', () => {
  const env = envS({ audit: false });
  env.addFile('BLD-audit_log.csv', 'id,when,what\r\n');   // a log the code did not make: never fixed, never used (1.5.58)
  const r = env.ctx.ui_switchSet('TABLE_ON_area_reading', false);
  assert.equal(r.ok, false);
  assert.equal(env.props.TABLE_ON_area_reading, 'true');
  const env2 = envS();
  const real = env2.ctx.store_append_;
  env2.ctx.store_append_ = () => { throw new Error('pretend Drive write failure'); };
  const r2 = env2.ctx.ui_switchSet('TABLE_ON_area_reading', false);
  env2.ctx.store_append_ = real;
  assert.equal(r2.ok, false);
  assert.equal(r2.code, 'NOT_SAVED');
  assert.equal(env2.props.TABLE_ON_area_reading, 'true', 'put back');
});

test('a feature whose lists are not set up is not turned on: it says which list, and the try is logged', () => {
  const env = envS();
  const needs = env.ctx.switchNeeds_('TABLE_ON_feeding_plan_lines');
  assert.ok(needs.indexOf('BLD-feeding_plans.csv') >= 0, 'a plan line must name its plan: ' + needs.join(' '));
  assert.ok(needs.indexOf('BLD-feed_products.csv') < 0, 'the food is optional on a line: its list is checked only when one is named');
  assert.deepEqual(Array.from(env.ctx.switchNeeds_('TABLE_ON_area_reading')), ['BLD-area_reading.csv', 'BLD-area.csv'], 'a thermometer is optional');
  assert.ok(Array.from(env.ctx.switchMissing_('TABLE_ON_feeding_plan_lines')).indexOf('BLD-feeding_plans.csv') >= 0);
  assert.deepEqual(Array.from(env.ctx.switchMissing_('TABLE_ON_area_reading')), [], 'ready');
  const r = env.ctx.ui_switchSet('TABLE_ON_feeding_plan_lines', true);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'NOT_READY');
  assert.match(r.message, /isn't ready: the list "[A-Z][^"]+"/);
  assert.doesNotMatch(r.message, /BLD-|\.csv/, 'no file names on the owner page');
  assert.match(r.message, /Select Set up first\./);
  assert.notEqual(env.props.TABLE_ON_feeding_plan_lines, 'true', 'left off');
  const a = audit(env);
  assert.equal(a.length, 1);
  assert.equal(a[0].action, 'switch_refused');
  assert.equal(a[0].after, a[0].before, 'nothing changed');
  // the lists set up: it turns on
  needs.forEach((f) => { if (!env.file(f).length) env.addFile(f, 'id,tenant_id\r\n'); });
  const ok = env.ctx.ui_switchSet('TABLE_ON_feeding_plan_lines', true);
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.equal(env.props.TABLE_ON_feeding_plan_lines, 'true');
});

test('turning a feature off never asks for its lists', () => {
  const env = envS({ props: { TABLE_ON_feeding_plan_lines: 'true' } });
  const r = env.ctx.ui_switchSet('TABLE_ON_feeding_plan_lines', false);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.props.TABLE_ON_feeding_plan_lines, 'false');
});

test('a switch never set reads as off, and turning it on creates it; the list asks for all settings once', () => {
  const env = envS();
  delete env.props.TABLE_ON_score_scheme;
  for (let i = 0; i < 60; i++) env.props['PRETEND_SETTING_' + i] = 'x' + i;   // past the 50 the script's own settings screen can change
  const calls = { one: 0, all: 0 }, real = env.ctx.PropertiesService;
  env.ctx.PropertiesService = { getScriptProperties: () => { const p = real.getScriptProperties(); return Object.assign({}, p, {
    getProperty: (k) => { calls.one++; return p.getProperty(k); }, getProperties: () => { calls.all++; return p.getProperties(); } }); } };
  const l = env.ctx.ui_switchList();
  assert.equal(l.ok, true, JSON.stringify(l));
  assert.equal(calls.all, 1, 'one call for all settings');
  assert.ok(calls.one <= 2, 'not one call per switch: ' + calls.one);
  assert.equal(l.result.switches.find((s) => s.key === 'TABLE_ON_score_scheme').on, false, 'never set: off');
  assert.ok(JSON.stringify(l).indexOf('PRETEND_SETTING_') < 0);
  env.ctx.PropertiesService = real;
  ['BLD-score_scheme.csv'].concat(Array.from(env.ctx.switchMissing_('TABLE_ON_score_scheme'))).forEach((f) => { if (!env.file(f).length) env.addFile(f, 'id,tenant_id\r\n'); });
  const r = env.ctx.ui_switchSet('TABLE_ON_score_scheme', true);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.props.TABLE_ON_score_scheme, 'true', 'created');
  assert.equal(audit(env).pop().before, 'false', 'logged as off before');
});

test('switch names use the business\'s own words, never an industry or device word', () => {
  const env = envS();
  const bad = /\b(dogs?|puppy|puppies|kennel|litters?|animals?|phones?|mobile|tablet|laptop|hub)\b/i;
  Object.keys(env.ctx.SWITCH_LABELS_).forEach((k) => assert.ok(!bad.test(env.ctx.SWITCH_LABELS_[k]), k + ': ' + env.ctx.SWITCH_LABELS_[k]));
  const label = (key) => env.ctx.ui_switchList().result.switches.find((s) => s.key === key).label;
  assert.equal(label('TABLE_ON_weighing'), 'Record card: weights', 'no word set yet: the neutral fallback');
  assert.equal(label('TABLE_ON_subject_status'), 'Records: status');
  env.cache['words:' + env.props.TENANT_ID] = JSON.stringify({ n: 'cat' });
  assert.equal(label('TABLE_ON_weighing'), 'Cat card: weights');
  assert.equal(label('TABLE_ON_subject_status'), 'Cats: status');
  env.cache['words:' + env.props.TENANT_ID] = JSON.stringify({ n: 'horse', p: 'horses' });
  assert.equal(label('TABLE_ON_subject_owner'), 'Horses: owners');
  assert.equal(label('TABLE_ON_occupancy'), 'Areas: moving in');
});
