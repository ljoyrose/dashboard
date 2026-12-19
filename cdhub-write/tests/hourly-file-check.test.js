'use strict';
/**
 * HOURLY FILE CHECK (1.5.59, 9 Dec 2026, overseer yes; live: the first save after 65+ quiet minutes spent 2.8 s finding
 * files, because a checked file is trusted 65 min but the warm-up runs every 4 hours). An hourly job asks Drive once per
 * file and renews only that trust; the owner turns it on or off on the owner page, each change logged.
 * Invented rows and addresses only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const AUDIT_H = ['id', 'tenant_id', 'at', 'person_id', 'sign_in_id', 'device_id', 'action', 'table_name', 'record_id', 'before', 'after', 'reason'];
function envH(o = {}) {
  const env = standardEnv({ props: Object.assign({ MODE_area_reading: 'direct' }, o.props || {}) });
  if (o.audit !== false) env.addFile('BLD-audit_log.csv', AUDIT_H.join(',') + '\r\n');
  env.email = 'owner@example.test';
  return env;
}
const ago = (env, min) => new env.ctx.Date(env.ctx.Date.now() - min * 60000).toISOString();   // the harness clock
const handlers = (env) => env.triggers.map((t) => t.getHandlerFunction()).sort();
const audit = (env) => {
  const [h, ...rows] = env.ctx.csvParse_(env.file('BLD-audit_log.csv')[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || ''])));
};

test('a checked file is still trusted 65 minutes (the hourly check renews it, it does not lengthen it)', () => {
  assert.equal(envH().ctx.FIND_TRUST_S_, 3900);
});

test('one run renews every file a save finds, and renews only the file trust @regression', () => {
  const env = envH();
  env.ctx.adminSaveWarmup();                       // every file found and trusted once
  env.cache['save:warm'] = JSON.stringify({ at: ago(env, 66) });   // the warm-up ran over an hour ago
  Object.keys(env.cache).filter((k) => k.indexOf('filetrust:') === 0).forEach((k) => delete env.cache[k]);   // every trust has lapsed
  const before = Object.assign({}, env.cache), drive0 = JSON.stringify(env.drive), titles = env.ctx.trustTitles_();
  env.driveSearches = [];
  let asks = 0; const g = env.ctx.DriveApp.getFileById; env.ctx.DriveApp.getFileById = (id) => { asks++; return g(id); };
  const calls = [];
  ['store_lookups_', 'store_lookupCached_', 'store_warmSmall_', 'wordsRefresh_', 'tempYoungest_', 'store_append_', 'store_readAll_'].forEach((fn) => {
    if (typeof env.ctx[fn] === 'function') env.ctx[fn] = () => { calls.push(fn); throw new Error('not here'); };
  });
  const out = env.ctx.adminTrustRenew();
  const present = titles.filter((t) => env.file(t).length).length;
  assert.equal(out.skipped, '');
  assert.equal(out.renewed, present, JSON.stringify(out));
  assert.equal(out.renewed + out.missing, titles.length, 'each file once');
  assert.equal(out.failed, 0);
  assert.equal(asks, 0, '1.5.60: no Drive check per file when each is where it was');
  assert.equal(out.listed, present, 'one listing gave every file');
  assert.equal(out.fallback, 0, '1.5.99: a file the listing found absent takes no single-file search (was: fallback = missing)');
  assert.deepEqual(calls, [], 'no list, settings, words or rooms read; nothing written');
  assert.equal(JSON.stringify(env.drive), drive0, 'no record or file touched');
  titles.filter((t) => env.file(t).length).forEach((t) => assert.ok(env.cache['filetrust:' + t], 'trust renewed: ' + t));
  // nothing else written: no kept list set, no settings copy, no words, no rooms count
  Object.keys(env.cache).forEach((k) => {
    if (before[k] === env.cache[k]) return;
    assert.match(k, /^(filetrust:|fileid:|filetrustlog:|save:trustrenew$)/, 'only the trust changed: ' + k);
  });
  assert.equal(env.ctx.FIND_FULL_CHECK_, false, 'the full check ends with the run');
  assert.equal(env.cache['trustrenew:run'], undefined, 'the run flag is cleared');
});

test('it skips only when the warm-up ran under 5 minutes ago, and when another run is going', () => {
  const env = envH();
  env.cache['save:warm'] = JSON.stringify({ at: ago(env, 3) });
  let asks = 0; const g = env.ctx.DriveApp.getFileById; env.ctx.DriveApp.getFileById = (id) => { asks++; return g(id); };
  let out = env.ctx.adminTrustRenew();
  assert.equal(out.skipped, 'warm'); assert.equal(out.renewed, 0); assert.equal(asks, 0);
  env.cache['save:warm'] = JSON.stringify({ at: ago(env, 56) });
  env.cache['trustrenew:run'] = '1';
  out = env.ctx.adminTrustRenew();
  assert.equal(out.skipped, 'busy'); assert.equal(asks, 0);
  delete env.cache['trustrenew:run'];
  assert.equal(env.ctx.adminTrustRenew().skipped, '', 'no warm-up record and no other run: it checks');
});

test('it takes no script lock', () => {
  const env = envH();
  env.lockBusy = true;   // a save holding the lock does not stop or wait the check
  const out = env.ctx.adminTrustRenew();
  assert.equal(out.skipped, ''); assert.ok(out.renewed > 0);
});

test('?status=1 shows the last run as numbers and a skip code only', () => {
  const env = envH();
  env.ctx.adminTrustRenew();
  const body = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  // 1.5.102 R2 (allowed by the owner 19 Dec 2026): the run's queue look adds moves_waiting, moves_read and moves_ms (numbers only)
  assert.deepEqual(Object.keys(body.lastTrustRenew).sort(), ['at', 'failed', 'fallback', 'fallback_ms', 'listed', 'missing', 'moves_ms', 'moves_read', 'moves_waiting', 'ms', 'renewed', 'search_ms', 'skipped']);
  ['failed', 'fallback', 'fallback_ms', 'listed', 'missing', 'moves_ms', 'moves_read', 'moves_waiting', 'ms', 'renewed', 'search_ms'].forEach((k) => assert.equal(typeof body.lastTrustRenew[k], 'number'));
  assert.ok(['', 'warm', 'busy'].includes(body.lastTrustRenew.skipped));
});

test('install twice makes one schedule; remove takes only this one, never the warm-up or backup @regression', () => {
  const env = envH();
  env.ctx.adminInstallSaveWarmup(); env.ctx.adminInstallDailyBackup();
  assert.equal(env.ctx.adminInstallTrustRenew(), true);
  assert.equal(env.ctx.adminInstallTrustRenew(), false, 'a second On adds nothing');
  assert.deepEqual(handlers(env), ['adminDailyBackup', 'adminSaveWarmup', 'adminTrustRenew']);
  assert.equal(env.ctx.adminRemoveTrustRenew(), 1);
  assert.deepEqual(handlers(env), ['adminDailyBackup', 'adminSaveWarmup']);
  assert.equal(env.ctx.adminRemoveTrustRenew(), 0);
  assert.deepEqual(handlers(env), ['adminDailyBackup', 'adminSaveWarmup']);
});

test('the owner page row: state from the real schedule, On and Off logged, owner only @regression', () => {
  const env = envH();
  let r = env.ctx.ui_switchList();
  assert.equal(r.ok, true, JSON.stringify(r));
  const row = r.result.jobs[0];
  assert.deepEqual(Object.keys(row).sort(), ['hint', 'key', 'label', 'on']);
  assert.equal(row.on, false);
  assert.ok(!r.result.switches.some((s) => s.key === row.key), 'not counted among the features');
  env.ctx.adminInstallTrustRenew();                       // turned on from the editor: the page shows it on
  assert.equal(env.ctx.ui_switchList().result.jobs[0].on, true);
  env.ctx.adminRemoveTrustRenew();
  r = env.ctx.ui_trustRenewSet(true);
  assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.result.on, true); assert.equal(r.result.changed, true);
  r = env.ctx.ui_trustRenewSet(true);
  assert.equal(r.result.changed, false, 'already on'); assert.equal(env.triggers.length, 1, 'still one schedule');
  r = env.ctx.ui_trustRenewSet(false);
  assert.equal(r.result.on, false); assert.equal(env.triggers.length, 0);
  const log = audit(env);
  assert.deepEqual(log.map((x) => [x.action, x.table_name, x.before, x.after]), [['switch', row.key, 'false', 'true'], ['switch', row.key, 'true', 'false']]);
  assert.equal(env.ctx.ui_trustRenewSet('maybe').ok, false);
  env.email = 'someone@example.test';
  assert.equal(env.ctx.ui_trustRenewSet(true).ok, false, 'not the owner: refused');
  assert.equal(env.triggers.length, 0);
});

test('a change log that cannot be written leaves the schedule as it was', () => {
  const env = envH();
  env.ctx.editAuditEnsure_();
  const real = env.ctx.switchAudit_;
  env.ctx.switchAudit_ = () => { throw new Error('log full'); };
  const r = env.ctx.ui_trustRenewSet(true);
  assert.equal(r.ok, false); assert.equal(env.triggers.length, 0);
  env.ctx.switchAudit_ = real;
});

test('the row words follow the house rules: no device words, no in-house names', () => {
  const env = envH();
  const row = env.ctx.trustRenewRow_();
  const text = row.label + ' ' + row.hint;
  assert.doesNotMatch(text, /\b(tap|phone|mobile|tablet|laptop|trigger|adminInstall|adminRemove|BLD|hub)\b/i);
});

// NO GAP AFTER A WARM-UP (1.5.97, 17 Dec 2026, overseer yes; live: the 16:03 warm-up's trust ran to about 17:08, the
// (shipped as 1.5.99)
// 16:28 hourly run skipped as "warm" and the next was about 17:28, so a first save in that gap found its files again).
test('a run 25 minutes after the warm-up still renews every file, so no gap opens before the next run @regression', () => {
  const env = envH();
  env.cache['save:warm'] = JSON.stringify({ at: ago(env, 25) });
  const out = env.ctx.adminTrustRenew();
  assert.equal(out.skipped, '');
  assert.ok(out.renewed > 0, 'it renewed the files');
});

// 18 Dec 2026 (overseer; live 1.5.88 03:28Z: the hourly check took 20.8 s, fallback 4, missing 4): the warm-up keeps a
// list of the titles its one listing found absent (1.5.66), the hourly check did not, so every never-made table took a
// full single-file Drive search each hour. The hourly check now keeps that list for its run too, and puts it back after.
const slowDrive = (env, ms) => {   // a slow Drive night: every search moves the clock on
  const s = env.ctx.DriveApp.searchFiles, n = { c: 0 };
  env.ctx.DriveApp.searchFiles = (q) => { n.c++; env.nowMs += ms; return s(q); };
  return n;
};
test('a file the hourly listing finds absent takes no single-file search; it is still counted missing @regression', () => {
  const env = envH();
  env.ctx.adminSaveWarmup();
  env.cache['save:warm'] = JSON.stringify({ at: ago(env, 66) });
  const titles = env.ctx.trustTitles_(), absent = titles.filter((t) => !env.file(t).length).length;
  assert.ok(absent >= 1, 'the pretend folder lacks some tables, as live does');
  const n = slowDrive(env, 3500);
  const out = env.ctx.adminTrustRenew();
  assert.equal(out.missing, absent, JSON.stringify(out));
  assert.equal(out.fallback, 0, 'no single-file search for a title the listing found absent: ' + JSON.stringify(out));
  assert.ok(n.c <= 3, 'only the listing searches: ' + n.c);
  assert.equal(env.ctx.FIND_ABSENT_, null, 'the absent list ends with the run');
  assert.ok(out.search_ms >= 3500 && out.fallback_ms === 0, 'the run says where its time went: ' + JSON.stringify(out));
});
test('the absent list is put back even when the listing throws', () => {
  const env = envH();
  env.ctx.store_trustRenewAll_ = () => { throw new Error('pretend Drive failure'); };
  try { env.ctx.adminTrustRenew(); } catch (e) { /* the run may fail */ }
  assert.equal(env.ctx.FIND_ABSENT_, null);
});
