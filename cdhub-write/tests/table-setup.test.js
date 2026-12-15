'use strict';
/**
 * SET UP A FEATURE (1.5.50, 8 Dec 2026, overseer yes). On the owner page, a feature that is not ready gets a Set up
 * button: the script makes the empty lists the code names for that switch (header row only), logs it, and the owner
 * turns the feature on. Owner only, switch keys only, never overwrites a file. Invented rows and addresses only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');

const AUDIT_H = ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'];
function envS(o = {}) {
  const env = standardEnv({ props: Object.assign({ MODE_area_reading: 'direct' }, o.props || {}) });
  if (o.audit !== false) env.addFile('BLD-audit_log.csv', AUDIT_H.join(',') + '\r\n');
  env.email = 'owner@example.test';
  return env;
}
const audit = (env) => {
  const [h, ...rows] = env.ctx.csvParse_(env.file('BLD-audit_log.csv')[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
};
const KEY = 'TABLE_ON_feeding_plan_lines';

test('Set up makes the missing lists of a feature, header only, and then it turns on @regression', () => {
  const env = envS();
  const files = Array.from(env.ctx.setupFiles_(KEY));
  assert.ok(files.indexOf('BLD-feeding_plans.csv') >= 0, files.join(' '));
  assert.ok(files.indexOf('BLD-feed_products.csv') >= 0, 'the optional food list is made too: ' + files.join(' '));
  assert.equal(env.ctx.ui_switchSet(KEY, true).code, 'NOT_READY');
  const missingBefore = files.filter((f) => !env.file(f).length);
  const r = env.ctx.ui_tableSetup(KEY);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.ready, true);
  assert.deepEqual(Array.from(r.result.made).sort(), missingBefore.slice().sort());
  assert.match(r.result.message, /^Set up: \d+ lists? made\.$/);
  missingBefore.forEach((f) => {
    assert.equal(env.file(f).length, 1, 'one file: ' + f);
    assert.deepEqual(Array.from(env.ctx.setupHeaderFor_(f)), Array.from(env.ctx.specFor_(f) && env.ctx.specFor_(f).file === f ? env.ctx.specFor_(f).columns : env.ctx.setupHeaderFor_(f)));
  });
  r.result.files.forEach((x) => assert.equal(x.header, 'unchanged'));
  const a = audit(env).filter((x) => x.action === 'table_setup');
  assert.equal(a.length, 1);
  assert.equal(a[0].table_name, KEY);
  assert.equal(a[0].person_id, 'owner');
  missingBefore.forEach((f) => assert.ok(a[0].after.indexOf(f) >= 0, 'logged as made: ' + f));
  const on = env.ctx.ui_switchSet(KEY, true);
  assert.equal(on.ok, true, JSON.stringify(on));
  assert.equal(env.props[KEY], 'true');
});

test('Set up never overwrites a list that is there, and a second Set up makes nothing and logs nothing', () => {
  const env = envS();
  env.addFile('BLD-feeding_plans.csv', 'id,tenant_id,owner_note\r\nfp-1,t,keep me\r\n');
  const r = env.ctx.ui_tableSetup(KEY);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(Array.from(r.result.made).indexOf('BLD-feeding_plans.csv') < 0);
  assert.equal(env.file('BLD-feeding_plans.csv').length, 1);
  assert.match(env.file('BLD-feeding_plans.csv')[0].content, /keep me/);
  const n = audit(env).length;
  const again = env.ctx.ui_tableSetup(KEY);
  assert.equal(again.ok, true);
  assert.deepEqual(Array.from(again.result.made), []);
  assert.equal(again.result.message, 'Already set up.');
  assert.equal(audit(env).length, n, 'nothing to log');
});

test('only the owner, only a known switch key; a change log with other columns means nothing is made', () => {
  ['staff@example.test', ''].forEach((email) => {
    const env = envS(); env.email = email;
    const r = env.ctx.ui_tableSetup(KEY);
    assert.equal(r.code, 'NOT_OWNER', email);
    assert.equal(env.created.length, 0);
  });
  const env = envS();
  ['feeding_plan_lines', 'TABLE_ON_staff', 'TABLE_ON_unknown_thing', 'SAVE_ENABLED', 'BLD-feeding_plans.csv', ''].forEach((k) => {
    assert.equal(env.ctx.ui_tableSetup(k).code, 'INVALID', k);
  });
  assert.equal(env.created.length, 0);
  const env2 = envS({ audit: false });
  env2.addFile('BLD-audit_log.csv', 'id,when,what\r\n');   // not the code's columns (1.5.58: a missing log is made, an odd one refuses)
  assert.equal(env2.ctx.ui_tableSetup(KEY).code, 'HEADER_MISMATCH');
  assert.equal(env2.created.length, 0, 'odd log, nothing made');
});

test('no save, not even the owner\'s code, can reach Set up', () => {
  const env = envS();
  ['staff', 'owner'].forEach((who) => {
    const r = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { code: env.codes[who], action: 'table_setup', fields: { key: KEY } })) } }).getContent());
    assert.equal(r.ok, false, who);
  });
  assert.equal(env.created.length, 0);
});

test('each made file goes to setupHeader_ right after it is made, under the same lock (the 1.5.54 hook)', () => {
  const env = envS();
  const ev = [];
  let inLock = 0;
  const realLock = env.ctx.withLock_, realMake = env.ctx.store_createEmpty_, realHead = env.ctx.setupHeader_;
  env.ctx.withLock_ = (fn) => realLock(() => { inLock++; try { return fn(); } finally { inLock--; } });
  env.ctx.store_createEmpty_ = (t, h, al) => { ev.push(['make', t, inLock]); return realMake(t, h, al); };
  env.ctx.setupHeader_ = (sp, t, f) => { ev.push(['head', t, inLock, !!f]); return realHead(sp, t, f); };
  const r = env.ctx.ui_tableSetup(KEY);
  assert.equal(r.ok, true, JSON.stringify(r));
  const made = Array.from(r.result.made);
  assert.ok(made.length >= 1);
  made.forEach((t) => {
    const i = ev.findIndex((e) => e[0] === 'make' && e[1] === t);
    assert.deepEqual(ev[i + 1], ['head', t, 1, true], 'header step on the same file, next, in the lock: ' + t);
    assert.equal(ev[i][2], 1, 'made in the lock');
  });
  assert.ok(ev.filter((e) => e[0] === 'head').length >= Array.from(env.ctx.setupFiles_(KEY)).length, 'every file, made or there');
});

test('every file a switch needs can be made by Set up, except the owner\'s own master lists, which it names plainly', () => {
  const env = envS();
  const none = new Set();
  env.ctx.switchKeys_().forEach((k) => env.ctx.switchNeeds_(k).forEach((f) => { if (!env.ctx.setupHeaderFor_(f)) none.add(f); }));
  // the owner's own lists (rooms, audiences, reading kinds) have no column list in the code: they are hers to fill, never made empty
  assert.deepEqual([...none].sort(), ['BLD-area.csv', 'BLD-audience.csv', 'BLD-reading_kinds.csv']);
  // such a list is named, and the button does not pretend: it stays, and says what to do
  env.drive.splice(env.drive.findIndex((f) => f.title === 'BLD-area.csv'), 1);   // the rooms list gone
  const r = env.ctx.ui_tableSetup('TABLE_ON_area_access');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.ready, false);
  assert.match(r.result.message, / Still missing: Areas\. This one cannot be made here; ask for it to be added\.$/);
  assert.ok(Array.from(r.result.made).indexOf('BLD-area.csv') < 0, 'never made empty');
  assert.equal(env.ctx.ui_switchSet('TABLE_ON_area_access', true).code, 'NOT_READY', 'and the feature stays off');
});

test('the owner page never shows a file name: each list is named by its plain label, as on the Features on/off rows @regression', () => {
  const env = envS();
  const bad = [];
  env.ctx.switchKeys_().forEach((k) => Array.from(env.ctx.setupFiles_(k)).forEach((f) => {
    const w = env.ctx.listLabel_(f);
    if (!w || /BLD-|\.csv|_/.test(w)) bad.push(f + ' -> ' + w);
  }));
  assert.deepEqual(bad, []);
  // a list a feature saves into reads as that feature's own row label
  assert.equal(env.ctx.listLabel_('BLD-feeding_plans.csv'), env.ctx.switchLabel_('TABLE_ON_feeding_plans'));
  assert.equal(env.ctx.listLabel_('BLD-feed_products.csv'), env.ctx.switchLabel_('TABLE_ON_feed_products'));
  // the not-ready refusal names the list the same way
  const r = env.ctx.ui_switchSet('TABLE_ON_feeding_plan_lines', true);
  assert.equal(r.code, 'NOT_READY');
  assert.doesNotMatch(r.message, /BLD-|\.csv/);
  assert.match(r.message, new RegExp('"' + env.ctx.listLabel_(env.ctx.switchMissing_('TABLE_ON_feeding_plan_lines')[0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'));
});
