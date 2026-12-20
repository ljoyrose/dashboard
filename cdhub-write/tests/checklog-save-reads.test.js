'use strict';
// 28 Nov 2026: live check_log saves took 17-37 s, 10-25 s of it untimed. A Present save opened the same small lists
// several times. Within one save, a list the save only reads is opened once; the steps are timed. Invented records only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];

function env0() {
  const env = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true' } });
  const t = env.props.TENANT_ID;
  env.addFile('BLD-check_type.csv', TYPE_H.join(',') + '\r\n' + TYPE_H.map((h) => ({ id: 'cty-round_presence-1', tenant_id: t, type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'test' }[h] || '')).join(',') + '\r\n');
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  env.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  return env;
}
function post(env, body) { return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent()); }
function countReads(env) {
  const c = {}, orig = env.ctx.store_read_;
  env.ctx.store_read_ = (title, must) => { c[title] = (c[title] || 0) + 1; return orig(title, must); };
  return c;
}

test('a Present one-row save opens the check settings and check types once each, and every step is timed @regression', () => {
  const env = env0();
  const reads = countReads(env);
  const r = post(env, req(env, { table: 'check_log', action: 'add_session', fields: { check_type_id: 'cty-round_presence-1', dog_ids: 'sub-test-a|sub-test-b', exceptions: 'sub-test-b:not_here', outcome: 'recorded', how_recorded: 'tapped' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.session, true);
  assert.ok((reads['BLD-check_setting.csv'] || 0) <= 1, JSON.stringify(reads));
  assert.ok((reads['BLD-check_type.csv'] || 0) <= 1, JSON.stringify(reads));
  const t = r.result.timing;
  ['site_type_settings', 'site_lookups', 'site_rooms', 'validate_settings', 'approvals_queue', 'form', 'dup_ids', 'write'].forEach((k) => assert.equal(typeof t[k], 'number', k));
});

// 1 Dec 2026 (saves spent 1.5-3 s reading the settings tables): the check settings are remembered across requests for
// up to 10 minutes under the file's change time (store_readSetting_), and a write by the script clears them at once.
// This test said "read twice" before; it now pins the new rule.
test('the check settings are remembered between reads, and a write by the script clears them @regression', () => {
  const env = env0();
  const reads = countReads(env);
  env.ctx.checkSettingFor_('round.presence', '2026-11-28');
  env.ctx.checkSettingFor_('round.presence', '2026-11-28');
  assert.equal(reads['BLD-check_setting.csv'], 1, 'the second read used the remembered copy');
  env.ctx.store_lookupForget_('BLD-check_setting.csv');   // what store_append_ / store_replaceRow_ do on a write
  env.ctx.checkSettingFor_('round.presence', '2026-11-28');
  assert.equal(reads['BLD-check_setting.csv'], 2, 'after a write it is read again');
});

test('a list the save writes is read fresh afterwards in the same save', () => {
  const env = env0();
  env.ctx.READ_ONCE_ = {};
  const a = env.ctx.store_readOnce_('BLD-check_setting.csv', false);
  env.ctx.store_forget_('BLD-check_setting.csv');
  const b = env.ctx.store_readOnce_('BLD-check_setting.csv', false);
  assert.notEqual(a, b);
  env.ctx.READ_ONCE_ = null;
});

// 3 Dec 2026 (live 15:28: a check save spent 13.4 s in prefetch, before the lock, and the named reads inside it added up to
// 3.9 s; nothing said whether the settings, the lookups, Drive's change times, the cache or a list's text took the rest).
test('a check save times each part of the read before the lock: settings, lookups, change times, cache and list text @regression', () => {
  const env = env0();
  const r = post(env, req(env, { table: 'check_log', action: 'add_session', fields: { check_type_id: 'cty-round_presence-1', dog_ids: 'sub-test-a|sub-test-b', exceptions: 'sub-test-b:not_here', outcome: 'recorded', how_recorded: 'tapped' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const t = r.result.timing;
  ['prefetch', 'pf_settings', 'pf_lookups', 'in_updated', 'in_cache_get', 'in_blob'].forEach((k) => assert.equal(typeof t[k], 'number', k + ' ' + JSON.stringify(t)));
  assert.ok(t.pf_settings + t.pf_lookups <= t.prefetch, 'the parts fit inside prefetch: ' + JSON.stringify(t));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.ok(JSON.stringify(st.lastSaveTimings).includes('pf_settings'), 'kept for ?status=1');
});

// 4 Dec 2026 (live 05:22: a list save of 2 check items wrote nothing, and ?status=1 could not say why: an item turned down
// inside a list was never listed with the refusals). Each refused item is listed; the list's timing counts the outcomes.
test('a list save lists each item it turns down with the refusals, and counts saved, repeated and refused items @regression', () => {
  const env = env0();
  const items = [
    { request_id: 'r-many-good-0001', table: 'check_log', fields: { check_type_id: 'cty-round_presence-1', subject_id: 'sub-test-a', outcome: 'recorded', how_recorded: 'tapped' } },
    { request_id: 'r-many-bad-00001', table: 'check_log', fields: { check_type_id: 'cty-no-such-type', subject_id: 'sub-test-b', outcome: 'recorded', how_recorded: 'tapped' } }
  ];
  const r = post(env, { v: 1, request_id: 'r-many-list-0001', code: env.codes.staff, action: 'add_many', items });
  assert.equal(r.ok, true, JSON.stringify(r));
  const [a, b] = r.result.items;
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(b.ok, false, JSON.stringify(b));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  const ref = st.lastRefusals.find((x) => x.request_id === 'r-many-bad-00001');
  assert.ok(ref, 'the refused item is listed: ' + JSON.stringify(st.lastRefusals));
  assert.equal(ref.action, 'add_many:add');
  assert.equal(ref.table, 'check_log');
  assert.equal(ref.code, b.code);
  const t = st.lastSaveTimings[0];
  assert.equal(t.table, 'add_many');
  assert.deepEqual([t.items_saved, t.items_repeat, t.items_refused], [1, 0, 1], JSON.stringify(t));
  // the same list again: the saved item is a repeat, never a second row
  const again = post(env, { v: 1, request_id: 'r-many-list-0002', code: env.codes.staff, action: 'add_many', items: items.slice(0, 1) });
  assert.equal(again.result.items[0].result.repeat, true);
  const st2 = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.deepEqual([st2.lastSaveTimings[0].items_saved, st2.lastSaveTimings[0].items_repeat], [0, 1]);
});

// 4 Dec 2026 (live: a check save spent 9.3 s in cache reads and much of 12.2 s finding files: a dozen or more separate
// cache round trips, 0.1-0.4 s each). The keys a save needs come in one getAll at the start and one per group after; the
// per-file use notes go in one putAll at the end. The answers are the same.
test('a warm check save makes a handful of cache trips, not dozens, and saves the same @regression', () => {
  const env = env0();
  const body = (d) => req(env, { table: 'check_log', action: 'add_session', fields: { check_type_id: 'cty-round_presence-1', dog_ids: d, outcome: 'recorded', how_recorded: 'tapped' } });
  const a = post(env, body('sub-test-a'));
  assert.equal(a.ok, true, JSON.stringify(a));
  Object.keys(env.cacheCalls).forEach((k) => { env.cacheCalls[k] = 0; });
  env.nowMs += 60 * 60000;   // an hour on: a new round, not a repeat
  const b = post(env, body('sub-test-b'));
  assert.equal(b.ok, true, JSON.stringify(b));
  const c = env.cacheCalls, trips = c.get + c.getAll;
  assert.ok(trips <= 8, 'cache reads in one warm save: ' + JSON.stringify(c));
  assert.ok(c.put + c.putAll <= 8, 'cache writes in one warm save: ' + JSON.stringify(c));
});

// 4 Dec 2026 (owner yes via the overseer; live: in_updated 1.0-2.7 s on every check save, one Drive change-time call per
// list). The check settings trust their copy for 10 minutes without asking Drive; a write by the script still clears it at
// once; after 10 minutes the change time is asked again. Lookup lists always ask.
test('the check settings trust their copy for 10 minutes without asking Drive for its change time; a script write still clears it @regression', () => {
  const env = env0();
  let asked = 0;
  const real = env.ctx.store_findOne_;
  env.ctx.store_findOne_ = (t) => { const f = real(t); if (!f || t !== 'BLD-check_setting.csv') return f; const g = Object.create(f); g.getLastUpdated = () => { asked++; return f.getLastUpdated(); }; g.getId = () => f.getId(); return g; };
  const reads = countReads(env);
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);   // first read: asks Drive and keeps the copy
  const a0 = asked;
  assert.ok(a0 >= 1);
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);   // inside 10 minutes: trusted, Drive not asked
  assert.equal(asked, a0, 'no change-time call inside 10 minutes');
  assert.equal(reads['BLD-check_setting.csv'], 1);
  env.ctx.store_lookupForget_('BLD-check_setting.csv');          // a script write clears it at once
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(reads['BLD-check_setting.csv'], 2, 'read again after a write');
  const a1 = asked;
  env.nowMs += 11 * 60000;                                       // 11 minutes on: Drive is asked again
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.ok(asked > a1, 'after 10 minutes the change time is asked again');
});

// 4 Dec 2026 (drill on 1.5.19: in_updated 1.3-2.1 s on every check save, one Drive fetch per lookup file to ask its change
// time). The lookup files' change times now come from ONE Drive search per save; the same times are compared as before.
function fetchesOn(env) {
  const byId = {}; env.drive.forEach((x) => { byId[x.id] = x.title; });
  const fetched = [], g = env.ctx.DriveApp.getFileById;
  env.ctx.DriveApp.getFileById = (id) => { fetched.push(byId[id]); return g(id); };
  env.driveSearches = [];
  return fetched;
}
function present(env, subject) {
  return req(env, { table: 'check_log', fields: { check_type_id: 'cty-round_presence-1', area_id: 'area-t1', subject_id: subject, item: 'present', outcome: 'recorded', happened_at: new Date(env.nowMs).toISOString(), how_recorded: 'tapped' } });
}
test('a warm check save asks Drive the lookup files change times in one search and fetches none of them @regression', () => {
  const env = env0();
  assert.equal(post(env, present(env, 'sub-test-a')).ok, true);
  env.nowMs += 601000;   // 1.5.100: past the 10 minutes the last save's change times are shared (change-times-10min.test.js)
  const fetched = fetchesOn(env);
  const r = post(env, present(env, 'sub-test-b'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(env.driveSearches.length, 1, JSON.stringify(env.driveSearches));
  ['BLD-check_type.csv', 'BLD-area.csv', 'BLD-subject.csv'].forEach((t) => {
    assert.match(env.driveSearches[0], new RegExp("title = '" + t.replace('.', '\\.') + "'"));
    assert.equal(fetched.includes(t), false, t + ' fetched: ' + JSON.stringify(fetched));
  });
  assert.ok('in_updated_search' in r.result.timing, JSON.stringify(r.result.timing));
});
test('a lookup file changed between saves is still read again, and a failed search falls back to asking each file', () => {
  const env = env0();
  assert.equal(post(env, present(env, 'sub-test-a')).ok, true);
  // a room added by hand: the remembered room set is replaced, not trusted
  const area = env.file('BLD-area.csv')[0];
  const reads = countReads(env);
  area.content = area.content.replace(/\r\n$/, '') + '\r\narea-pretend-9,' + env.props.TENANT_ID + ',Pretend room\r\n';
  env.nowMs += 601000;   // 1.5.100: a hand edit is seen once the 10-minute shared change times have run out
  const r = post(env, present(env, 'sub-test-b'));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(reads['BLD-area.csv'] >= 1, true, 'the changed room list was read again: ' + JSON.stringify(reads));
  // Drive search fails: the save still works, each lookup file is asked on its own
  env.breakSearch = true;
  env.nowMs += 601000;
  const fetched = fetchesOn(env);
  const r2 = post(env, present(env, 'sub-test-c'));
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.ok(fetched.includes('BLD-area.csv'), JSON.stringify(fetched));
});

// 4 Dec 2026 (drill on 1.5.21: lookups_rules grew 40-90 ms per list item): each kept lookup copy is parsed once per
// save, not once per item, so the work on them is the same for a list of 6 as for a list of 30.
function keptParses(env) {
  const real = env.ctx.JSON, n = { c: 0 };
  env.ctx.JSON = { stringify: real.stringify.bind(real), parse: (t, r) => { if (typeof t === 'string' && t.indexOf('{"at":') === 0) n.c++; return real.parse(t, r); } };
  return n;
}
function presentList(env, tag, count) {
  const items = [];
  for (let i = 0; i < count; i++) {
    items.push({ request_id: 'r-' + tag + '-' + String(i).padStart(4, '0'), table: 'check_log', fields: { check_type_id: 'cty-round_presence-1', area_id: 'area-t1', subject_id: 'sub-test-a', item: 'pretend-' + tag + '-' + i, outcome: 'recorded', happened_at: new Date(env.nowMs).toISOString(), how_recorded: 'tapped' } });
  }
  return { v: 1, request_id: 'r-list-' + tag + '-01', code: env.codes.staff, action: 'add_many', items };
}
test('a list save parses each kept lookup copy once, so a list of 30 does no more of it than a list of 6 @regression', () => {
  const env = env0();
  assert.equal(post(env, present(env, 'sub-test-b')).ok, true);   // the lookup copies are kept
  const n = keptParses(env);
  const six = post(env, presentList(env, 'six', 6));
  assert.equal(six.ok, true, JSON.stringify(six));
  six.result.items.forEach((x) => assert.equal(x.ok, true, JSON.stringify(x)));
  const for6 = n.c; n.c = 0;
  const thirty = post(env, presentList(env, 'thirty', 30));
  assert.equal(thirty.ok, true, JSON.stringify(thirty));
  thirty.result.items.forEach((x) => assert.equal(x.ok, true, JSON.stringify(x)));
  assert.ok(for6 > 0, 'kept copies were used');
  assert.equal(n.c, for6, 'parses for 30 items (' + n.c + ') equal those for 6 (' + for6 + ')');
  assert.equal(env.file('BLD-check_log.csv')[0].content.split('\r\n').filter(Boolean).length, 1 + 1 + 6 + 30);
});

// 4 Dec 2026 (harness on 1.5.26: a list save asked the script properties 4 times per item, 152 slow calls for 38 items).
// Each property is now asked once per save; the next save asks again, so a switch flip applies to the next save.
function propReads(env) {
  const n = {}, real = env.ctx.PropertiesService.getScriptProperties;
  env.ctx.PropertiesService.getScriptProperties = () => { const p = real(); return { getProperty: (k) => { n[k] = (n[k] || 0) + 1; return p.getProperty(k); }, setProperty: p.setProperty }; };
  return n;
}
function presentListAt(env, tag, count) {
  const items = [];
  for (let i = 0; i < count; i++) items.push({ request_id: 'r-' + tag + '-' + String(i).padStart(4, '0'), table: 'check_log', fields: { check_type_id: 'cty-round_presence-1', area_id: 'area-t1', subject_id: 'sub-test-a', item: 'pretend-' + tag + '-' + i, outcome: 'recorded', happened_at: new Date(env.nowMs).toISOString(), how_recorded: 'tapped' } });
  return { v: 1, request_id: 'r-plist-' + tag + '-01', code: env.codes.staff, action: 'add_many', items };
}
test('a list save asks each script property once, so a list of 38 asks no more than a list of 6 @regression', () => {
  const env = env0();
  assert.equal(post(env, present(env, 'sub-test-b')).ok, true);
  const counts = propReads(env);
  const a = post(env, presentListAt(env, 'psix', 6));
  const six = Object.assign({}, counts); Object.keys(counts).forEach((k) => { delete counts[k]; });
  assert.equal(a.ok, true, JSON.stringify(a));
  a.result.items.forEach((x) => assert.equal(x.ok, true, JSON.stringify(x)));
  const many = counts;
  const b = post(env, presentListAt(env, 'pmany', 38));
  assert.equal(b.ok, true, JSON.stringify(b));
  b.result.items.forEach((x) => assert.equal(x.ok, true, JSON.stringify(x)));
  ['TABLE_ON_check_log', 'TENANT_ID', 'MODE_check_log', 'TABLE_ON_check_value'].forEach((k) => {
    assert.equal(many[k] || 0, six[k] || 0, k + ': 38 items asked ' + (many[k] || 0) + ', 6 items asked ' + (six[k] || 0));
  });
});
test('a switch turned off between two saves applies to the second save, and a refused save leaves nothing kept', () => {
  const env = env0();
  assert.equal(post(env, present(env, 'sub-test-a')).ok, true);
  env.props.TABLE_ON_check_log = 'false';
  const off = post(env, present(env, 'sub-test-b'));
  assert.equal(off.ok, false, JSON.stringify(off));
  assert.equal(off.code, 'TABLE_OFF');
  assert.equal(env.ctx.PROP_MEMO_, null, 'nothing kept after a refused save');
  env.props.TABLE_ON_check_log = 'true';
  assert.equal(post(env, present(env, 'sub-test-b')).ok, true, 'switched back on: the next save sees it');
  assert.equal(env.ctx.PROP_MEMO_, null);
});
test('a switch this script writes during a save is seen at once by the rest of that save', () => {
  const env = env0();
  env.ctx.PROP_MEMO_ = {};
  assert.equal(env.ctx.prop_('TABLE_ON_pretend'), '');
  env.ctx.setProp_('TABLE_ON_pretend', 'true');
  assert.equal(env.ctx.prop_('TABLE_ON_pretend'), 'true');
  env.ctx.PROP_MEMO_ = null;
});
test('the code register changed by another run during a save is read fresh, never from a kept copy @regression', () => {
  const env = env0();
  env.ctx.PROP_MEMO_ = {};
  const first = env.ctx.prop_('STAFF_REGISTRY');
  env.props.STAFF_REGISTRY = first + ' ';   // another run revokes a code between two reads in this save
  assert.equal(env.ctx.prop_('STAFF_REGISTRY'), first + ' ', 'the second read sees the other run\'s change');
  ['CODE_SALT', 'MOVES_QUEUE_UNTIL', 'VIS_REPAIR_DONE', 'FILE_MOVED_WARNINGS'].forEach((k) => {
    env.props[k] = 'pretend-1'; assert.equal(env.ctx.prop_(k), 'pretend-1');
    env.props[k] = 'pretend-2'; assert.equal(env.ctx.prop_(k), 'pretend-2', k + ' is always read fresh');
  });
  env.ctx.PROP_MEMO_ = null;
});

// 5 Dec 2026 (test copy 1.5.28: a list of 38 refusals spent ~4.7 s after the lock, outside every timer: each refused item
// read and wrote the refusal list in the cache, and asked Google for the time). Now one read and one write per list.
function badList(tag, n) {
  return { v: 1, request_id: 'r-bad-' + tag + '-01', action: 'add_many', items: Array.from({ length: n }, (x, i) => ({ request_id: 'r-bad-' + tag + '-' + String(i).padStart(4, '0'), table: 'check_log', fields: { check_type_id: 'cty-no-such-type', subject_id: 'sub-test-a', outcome: 'recorded', how_recorded: 'tapped' } })) };
}
test('a list of 38 refusals is logged with one cache read and one write, the same newest 20 entries as one at a time @regression', () => {
  const env = env0();
  const keyCalls = { get: 0, put: 0 };
  const real = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, { get: (k) => { if (k === 'save:refusals') keyCalls.get++; return c.get(k); }, put: (k, v, t) => { if (k === 'save:refusals') keyCalls.put++; return c.put(k, v, t); } }); };
  const body = badList('many', 38); body.code = env.codes.staff;
  const r = post(env, body);
  assert.equal(r.ok, true, JSON.stringify(r));
  r.result.items.forEach((x) => assert.equal(x.ok, false, JSON.stringify(x)));
  assert.deepEqual(keyCalls, { get: 1, put: 1 });
  const listed = JSON.parse(env.cache['save:refusals']);
  // the same entries the old path makes: one lastRefusal_ per refused item, in item order
  delete env.cache['save:refusals'];
  env.ctx.CacheService.getScriptCache = real;
  r.result.items.forEach((o, i) => { const it = body.items[i]; env.ctx.lastRefusal_({ action: 'add_many:add', table: it.table, fields: it.fields, request_id: it.request_id }, o); });
  assert.deepEqual(listed, JSON.parse(env.cache['save:refusals']));
  assert.equal(listed.length, 20);
  assert.equal(listed[0].request_id, 'r-bad-many-0037', 'newest first');
  assert.ok('refusals_log' in JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent()).lastSaveTimings[0]);
});
test('a refusal list the cache cannot store never changes the answer of the save', () => {
  const env = env0();
  const real = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, { put: (k, v, t) => { if (k === 'save:refusals') throw new Error('cache full'); return c.put(k, v, t); } }); };
  const body = badList('cachefail', 3); body.code = env.codes.staff;
  const r = post(env, body);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.result.items.length, 3);
  r.result.items.forEach((x) => assert.equal(x.ok, false, JSON.stringify(x)));
});

// 6 Dec 2026 (TEST runs on 1.5.31: a save more than 10 minutes after the last re-opened every check-settings sheet, 4-6 s
// before the lock, because the copy expired with its trust). The harness cache keeps keys for ever, so these tests let
// a key expire when its life has passed, as the real cache does.
function expiringCache(env) {
  const born = {}, life = {}, real = env.ctx.CacheService.getScriptCache;
  const alive = (k) => !(k in life) || env.nowMs - born[k] < life[k] * 1000;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, {
    get: (k) => (alive(k) ? c.get(k) : null),
    getAll: (ks) => { const o = c.getAll(ks); Object.keys(o).forEach((k) => { if (!alive(k)) delete o[k]; }); return o; },
    put: (k, v, t) => { born[k] = env.nowMs; life[k] = t || 600; return c.put(k, v, t); },
    putAll: (o, t) => { Object.keys(o).forEach((k) => { born[k] = env.nowMs; life[k] = t || 600; }); return c.putAll(o, t); }
  }); };
}
function settingsProbe(env) {
  const n = { asked: 0 };
  const real = env.ctx.store_findOne_;
  env.ctx.store_findOne_ = (t) => { const f = real(t); if (!f || t !== 'BLD-check_setting.csv') return f; const g = Object.create(f); g.getLastUpdated = () => { n.asked++; return f.getLastUpdated(); }; g.getId = () => f.getId(); return g; };
  return n;
}
test('after 10 minutes an unchanged check settings sheet costs one change-time check and is not opened again @regression', () => {
  const env = env0();
  expiringCache(env);
  const n = settingsProbe(env);
  const reads = countReads(env);
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(reads['BLD-check_setting.csv'], 1);
  const a0 = n.asked;
  env.nowMs += 5 * 60000;                                        // (a) inside 10 minutes: no Drive call, no read
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(n.asked, a0);
  assert.equal(reads['BLD-check_setting.csv'], 1);
  env.nowMs += 7 * 60000;                                        // (b) 12 minutes on, sheet unchanged: one check, no open
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(n.asked, a0 + 1, 'one change-time check');
  assert.equal(reads['BLD-check_setting.csv'], 1, 'the sheet is not opened again');
});
test('after 10 minutes an edited check settings sheet is read again, and a script write clears the copy at once', () => {
  const env = env0();
  expiringCache(env);
  const reads = countReads(env);
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  const file = env.file('BLD-check_setting.csv')[0];
  file.content = file.content + 'pretend-row-edited-by-hand\r\n';   // (c) edited by hand
  env.nowMs += 11 * 60000;
  const got = env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(reads['BLD-check_setting.csv'], 2, 'read again after the edit');
  assert.ok(got.records.some((r) => JSON.stringify(r).indexOf('pretend-row-edited-by-hand') >= 0));
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);       // trusted copy again
  assert.equal(reads['BLD-check_setting.csv'], 2);
  env.ctx.store_lookupForget_('BLD-check_setting.csv');              // (d) a script write
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  assert.equal(reads['BLD-check_setting.csv'], 3, 'read again at once after a script write');
});
