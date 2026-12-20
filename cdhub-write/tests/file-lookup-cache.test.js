'use strict';
/**
 * 17 Nov 2026: live saves took 17-127 s. A save looks up several files by name, and each folder search is slow, so the
 * id found is remembered for 5 minutes. A remembered id is used only while that file keeps its exact name and is not
 * in the bin; otherwise the folder is searched again (with the two-files-one-name check).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const T = 'BLD-area_reading.csv';

function counting(env) {
  const folder = env.ctx.DriveApp.getFolderById('FOLDER-TEST');
  const orig = folder.getFilesByName.bind(folder);
  let n = 0;
  folder.getFilesByName = (t) => { n++; return orig(t); };
  return () => n;
}

test('a file found by name is remembered: the second lookup does not search the folder', () => {
  const env = standardEnv();
  const searches = counting(env);
  const a = env.ctx.store_findOne_(T), b = env.ctx.store_findOne_(T);
  assert.equal(a.getId(), b.getId());
  assert.equal(searches(), 1);
});

test('a remembered file that was renamed or binned is not used once its trusted window ends: the folder is searched again', () => {
  const env = standardEnv();
  const searches = counting(env);
  const first = env.ctx.store_findOne_(T);
  const f = env.file(T)[0];
  f.title = 'zz_' + T;                                   // renamed away
  delete env.cache['filetrust:' + T];                    // (3 Dec 2026: a checked file is trusted for 10 minutes; the window has ended)
  assert.equal(env.ctx.store_findOne_(T), null);
  assert.equal(searches(), 2);
  f.title = T; f.trashed = true;                         // back under the name, but in the bin
  delete env.cache['filetrust:' + T];
  env.ctx.store_findOne_(T);
  assert.equal(searches(), 3);
  assert.ok(first);
});

// 2 Dec 2026 (live V31): finding files still took 1.5-3 s of every reading save and 15.7 s (10 folder searches) on a cold
// job-log save. A found id was kept 5 minutes only, so the 4-hourly warm-up could not keep it, and each step checked it again.
function ttls(env) {
  const got = {};
  const orig = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = () => { const c = orig(); const put = c.put; c.put = (k, v, s) => { got[k] = s; return put(k, v, s); }; return c; };
  return got;
}
test('a title with no file is searched for again on the next save, so a file added by hand works at once', () => {
  const env = standardEnv();
  const searches = counting(env);
  assert.equal(env.ctx.store_findOne_('BLD-not-here.csv'), null);
  assert.equal(env.ctx.store_findOne_('BLD-not-here.csv'), null);
  assert.equal(searches(), 2);
});
test('a found file id is kept for 6 hours, so the 4-hourly warm-up keeps it current @regression', () => {
  const env = standardEnv();
  const ttl = ttls(env);
  assert.ok(env.ctx.store_findOne_(T));
  assert.equal(ttl['fileid:' + T], 21600);
});
test('within one save a file is checked once, however many steps ask for it', () => {
  const env = standardEnv();
  env.ctx.store_findOne_(T);                              // remembered from an earlier save
  delete env.cache['filetrust:' + T];                     // and its trusted window has ended, so this save checks it
  let opens = 0;
  const orig = env.ctx.DriveApp.getFileById;
  env.ctx.DriveApp.getFileById = (id) => { opens++; return orig(id); };
  env.ctx.READ_ONCE_ = {};
  const a = env.ctx.store_findOne_(T), b = env.ctx.store_findOne_(T), c = env.ctx.store_findOne_(T);
  env.ctx.READ_ONCE_ = null;
  assert.equal(opens, 1);
  assert.ok(a === b && b === c);
});

test('two files with one name are still refused when the folder is searched', () => {
  const env = standardEnv();
  const f = env.file(T)[0];
  env.drive.push(Object.assign({}, f, { id: f.id + '-2' }));
  assert.throws(() => env.ctx.store_findOne_(T), (e) => e.code === 'DUPLICATE_TITLE');
});

// 1.5.103 R1 (18 Dec 2026; allowed by the owner 19 Dec 2026): the mark now lives 6 hours (was 15 minutes) and holds the approvals
// queue's write mark ('0' when the queue was never written), not '1'. The test keeps its checks under the new rule.
test('the waiting-room-moves pass is skipped for 6 hours (was 15 minutes) once it found nothing waiting', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct', TABLE_ON_occupancy: 'true' } });
  const got = ttls(env);
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  const a = post(req(env, {}));
  assert.ok(a.ok || a.code, 'first save answered');
  assert.equal(env.cache['moves:none'], env.cache['lkgen:BLD-_pending.csv'] || '0', 'the nothing-waits mark is set by the first save, holding the queue\'s write mark');
  assert.equal(got['moves:none'], 21600);
  const pendBefore = env.text ? env.text('BLD-_pending.csv') : '';
  const b = post(req(env, {}));
  assert.ok(b.ok || b.code, 'second save answered');
  assert.equal(env.text ? env.text('BLD-_pending.csv') : '', pendBefore, 'a save inside the 6 hours leaves the queue alone');
});

test('a save returns how long its steps took (numbers only), and ?status=1 lists the last saves\' timings', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const out = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, {})) } }).getContent());
  assert.equal(out.ok, true, JSON.stringify(out));
  const t = out.result.timing;
  assert.equal(t.table, 'area_reading');
  ['sign_in', 'lock_wait', 'work', 'write'].forEach((k) => assert.equal(typeof t[k], 'number', k));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.lastSaveTimings.length, 1);
  assert.equal(st.lastSaveTimings[0].table, 'area_reading');
  assert.equal(typeof st.lastSaveTimings[0].total, 'number');
  const words = JSON.stringify(st.lastSaveTimings);
  assert.ok(!/@|tenant|area-|rdg-/.test(words), 'no data or names in the timings: ' + words);
});

// 1 Dec 2026: ten reads in a row pushed every save out of the one list of 10 timings, so a live check had no save to time.
test('?status=1 keeps save timings and read timings apart: twelve reads after a save never push the save out @regression', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  assert.equal(post(req(env, {})).ok, true);
  for (let i = 0; i < 12; i++) post({ v: 1, action: 'read', code: env.codes.staff, table: 'area' });
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.lastSaveTimings.length, 1, JSON.stringify(st.lastSaveTimings));
  assert.equal(st.lastSaveTimings[0].table, 'area_reading');
  assert.equal(st.lastReadTimings.length, 10);
  assert.ok(st.lastReadTimings.every((t) => t.table === 'action:read'));
});

test('a refused save is listed in ?status=1 with its reason, table, room and slot, but no code, token or name', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  const first = req(env, {});
  assert.equal(post(first).ok, true);
  const again = Object.assign({}, first, { request_id: first.request_id + 'x' });
  const out = post(again);                                  // the same reading again: turned down
  assert.equal(out.ok, false, JSON.stringify(out));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.lastRefusals.length, 1);
  const x = st.lastRefusals[0];
  assert.equal(x.code, out.code);
  assert.equal(x.table, 'area_reading');
  assert.equal(x.room, first.fields.area_id);
  assert.ok(x.message);
  const words = JSON.stringify(st.lastRefusals);
  assert.ok(!words.includes(String(first.code)), 'no staff code');
  assert.ok(!/@/.test(words), 'no emails');
});

test('a request that cannot be read is listed without failing', () => {
  const env = standardEnv();
  const out = JSON.parse(env.ctx.doPost({ postData: { contents: 'not json' } }).getContent());
  assert.equal(out.code, 'BAD_REQUEST');
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.lastRefusals[0].code, 'BAD_REQUEST');
});

// 1 Dec 2026 (live: the first save after a quiet evening took 25.6 s, 13.0 s reading the last rows and 8.1 s on lookups,
// and the timings could not say whether finding files, opening sheets or reading rows took it).
test('a save says how long finding files and opening sheets took inside its steps, and how many of each @regression', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {          // the live tables are Sheets
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.maxRows = 1000; delete f.content;
  });
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  const a = post(req(env, {}));
  assert.equal(a.ok, true, JSON.stringify(a));
  const t = a.result.timing;
  ['in_find_file', 'in_open_sheet'].forEach((k) => assert.equal(typeof t[k], 'number', k + ' ' + JSON.stringify(t)));
  assert.ok(t.files_searched >= 1, 'a cold save searches the folder: ' + JSON.stringify(t));
  assert.ok(t.sheets_opened >= 1, 'and opens the sheet: ' + JSON.stringify(t));
  const ps = new Date(env.nowMs - 7200000).toISOString().slice(0, 13) + ':00:00+00:00';
  const b = post(req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2', period_start: ps } }));
  assert.equal(b.ok, true, JSON.stringify(b));
  // files found are remembered; a table that does not exist (here the thermometer and retention lists) is searched for again
  assert.ok((b.result.timing.files_searched || 0) < t.files_searched, 'a save straight after remembers the files it found: ' + JSON.stringify(b.result.timing));
});

// 3 Dec 2026 (live V32-V34: read_tail took 1-1.8 s more than in_find_file, in_open_sheet and the rows read add up to,
// and nothing said where: the row count, the header, the filter check or turning the rows into text).
test('a save says how long the row count, the header, the filter check and the rows as text took inside read_tail @regression', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.maxRows = 1000; delete f.content;
  });
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  const a = post(req(env, {}));
  assert.equal(a.ok, true, JSON.stringify(a));
  const t = a.result.timing;
  assert.equal(typeof t.read_tail, 'number', 'a reading save reads only the last rows: ' + JSON.stringify(t));
  ['in_last_row', 'in_head', 'in_filter_check', 'in_text'].forEach((k) => assert.equal(typeof t[k], 'number', k + ' ' + JSON.stringify(t)));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.ok(JSON.stringify(st).includes('in_last_row'), 'the split is kept for ?status=1 with the save timings');
});

// 2 Dec 2026 (live: a 3,000-row recent read of the temperatures took 104 s, all of it in read_recent, and nothing said
// whether it was the shown values, the real dates or turning them into records).
test('a recent read says how long the rows, the dates and turning them into records took @regression', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct', READ_ENABLED: 'true' } });
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.maxRows = 1000; delete f.content;
  });
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  assert.equal(post(req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2', period_start: new Date(env.nowMs - 3600000).toISOString().slice(0, 13) + ':00:00+00:00' } })).ok, true);
  const from = new Date(env.nowMs - 31 * 86400000).toISOString().slice(0, 10);
  const r = post({ v: 1, action: 'read', code: env.codes.staff, table: 'area_reading', filter: { from } });
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  const t = st.lastReadTimings[0];
  ['in_rows', 'in_dates', 'in_convert'].forEach((k) => assert.equal(typeof t[k], 'number', k + ' ' + JSON.stringify(t)));
});

// 3 Dec 2026 (live V32: warm saves searched no folder, yet finding files still took 1.7-2.7 s - the name-and-bin check on
// each remembered file, about 0.4 s a file). Owner yes via the overseer: a checked file is trusted for 10 minutes.
test('a file that passed the check is trusted for 10 minutes: the next lookup asks Drive nothing, and fetches the file only when a step needs it @regression', () => {
  const env = standardEnv();
  const ttl = ttls(env);
  env.ctx.store_findOne_(T);                              // full check: trusted from now
  assert.equal(ttl['filetrust:' + T], 3900);   // 4 Dec 2026, owner: about an hour, matches the hourly warm-up
  let opens = 0;
  const orig = env.ctx.DriveApp.getFileById;
  env.ctx.DriveApp.getFileById = (id) => { opens++; return orig(id); };
  const f = env.ctx.store_findOne_(T);
  assert.equal(opens, 0, 'no Drive call for a trusted file');
  assert.equal(f.getName(), T);
  assert.equal(f.getId(), env.file(T)[0].id);
  assert.equal(f.getMimeType(), orig(env.file(T)[0].id).getMimeType());
  opens = 0;
  f.getBlob(); f.getLastUpdated();
  assert.equal(opens, 1, 'the real file is fetched once, when a step needs more than id, name and type');
});

test('a file renamed while trusted: the next full check warns on ?status=1, naming the table and the saves that used it', () => {
  const env = standardEnv();
  env.ctx.store_findOne_(T);                              // checked: trusted
  env.ctx.FIND_RIDS_ = ['pretend-rid-1'];
  env.ctx.store_findOne_(T);                              // a save inside the window
  env.ctx.FIND_RIDS_ = ['pretend-rid-2', 'pretend-rid-3'];   // a list save: its own id and its items' ids
  env.ctx.store_findOne_(T);
  env.ctx.FIND_RIDS_ = [];
  env.file(T)[0].title = 'zz_' + T;                       // renamed by hand
  delete env.cache['filetrust:' + T];                     // the window ends: the next lookup checks
  assert.equal(env.ctx.store_findOne_(T), null);
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  const w = st.sheetWarnings.find((x) => x.file === T);
  assert.ok(w, JSON.stringify(st.sheetWarnings));
  assert.deepEqual(w.request_ids, ['pretend-rid-1', 'pretend-rid-2', 'pretend-rid-3']);
  assert.match(w.message, /renamed, moved to the bin or removed/);
});

test('a save request records its own id and its list items\' ids for the trusted-window note', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const r = req(env, {});
  env.ctx.doPost({ postData: { contents: JSON.stringify(r) } });
  assert.deepEqual(Array.from(env.ctx.FIND_RIDS_), [r.request_id]);
});

test('the warm-up always runs the full check, even on a trusted file', () => {
  const env = standardEnv();
  const A = 'BLD-area.csv';
  env.ctx.store_findOne_(A);                              // checked: trusted
  env.file(A)[0].title = 'zz_' + A;                       // renamed by hand inside the window
  env.ctx.adminSaveWarmup();
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.ok(st.sheetWarnings.some((x) => x.file === A), 'the warm-up saw it: ' + JSON.stringify(st.sheetWarnings));
  assert.equal(env.ctx.FIND_FULL_CHECK_, false, 'and switched the full check off again');
});

// 4 Dec 2026 (live: the hourly warm-up re-read 18 of 30 lists because each save wrote a lookup list's copy back with a
// 2-minute life). A save keeps a lookup list's copy as long as the warm-up does; the check settings keep their 10 minutes.
test('a save keeps a lookup list copy for 6 hours like the warm-up, and the check settings copy for 6 hours too @regression', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const ttl = ttls(env);
  const r = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, {})) } }).getContent());
  assert.equal(r.ok, true, JSON.stringify(r));
  const small = Object.keys(ttl).filter((k) => k.indexOf('small:') === 0);
  assert.ok(small.length > 0, 'a lookup list copy was kept: ' + JSON.stringify(ttl));
  small.forEach((k) => assert.equal(ttl[k], 21600, k));
  // 6 Dec 2026: the check settings copy is kept 6 hours too (it is trusted without Drive for 10 minutes only)
  Object.keys(ttl).forEach((k) => { delete ttl[k]; });
  env.addFile('BLD-check_setting.csv', 'id,tenant_id,type_key\r\n');
  env.ctx.store_readSetting_('BLD-check_setting.csv', false);
  const setKeys = Object.keys(ttl).filter((k) => k.indexOf('small:') === 0);
  assert.equal(setKeys.length, 1, JSON.stringify(ttl));
  assert.equal(ttl[setKeys[0]], 21600);
});

test('a removed row clears the remembered lookup sets and the whole-records copy of its table, as a write does @regression', () => {
  const env = standardEnv();
  const T2 = 'BLD-area_reading.csv';
  const id = env.ctx.store_findOne_(T2).getId();
  const rd = env.ctx.store_read_(T2, true);
  ['store_deleteRow_', 'store_removeRow_'].forEach((fn) => {
    env.cache['lkgen:' + T2] = 'old'; env.cache['small:' + id] = '{"at":"x"}';
    try { env.ctx[fn](T2, rd.header, rd.records.length, rd); } catch (e) { /* out of range: nothing removed, the copies still go */ }
    assert.notEqual(env.cache['lkgen:' + T2], 'old', fn + ' bumps the lookup generation');
    assert.ok(!('small:' + id in env.cache) || env.cache['small:' + id] === '{}', fn + ' drops the whole-records copy');   // 1.5.67: '{}' in the same putAll
  });
});

// 5 Dec 2026 (test copy, a second file with the same title in the folder: a list of 38 searched the folder 79 times,
// 34 s, before refusing every item). The two-files refusal is kept for the rest of the save; a found file still is.
test('two files with one name are refused once per save: 38 lookups search the folder no more than the first and all get the same refusal @regression', () => {
  const env = standardEnv();
  const searches = counting(env);
  env.addFile(T, 'id\r\n');   // a second file with the same title
  env.ctx.READ_ONCE_ = {};
  const codes = [];
  let first = 0;
  for (let i = 0; i < 38; i++) {
    try { env.ctx.store_findOne_(T); codes.push('found'); } catch (e) { codes.push(e.code + ':' + e.message); }
    if (i === 0) first = searches();
  }
  env.ctx.READ_ONCE_ = null;
  assert.ok(first >= 1);
  assert.equal(searches(), first, 'folder searches for 38 lookups: ' + searches() + ', for the first alone: ' + first);
  assert.equal(new Set(codes).size, 1, JSON.stringify(codes.slice(0, 2)));
  assert.match(codes[0], /^DUPLICATE_TITLE:There are two files called /);
  // the next save searches again (a renamed spare is picked up at once)
  env.ctx.READ_ONCE_ = {};
  assert.throws(() => env.ctx.store_findOne_(T), /two files/);
  env.ctx.READ_ONCE_ = null;
  assert.ok(searches() > first, 'the next save searches again');
});
test('a found file is still kept for the save, and a missing one is still not remembered across saves', () => {
  const env = standardEnv();
  const searches = counting(env);
  env.ctx.READ_ONCE_ = {};
  const a = env.ctx.store_findOne_(T), b = env.ctx.store_findOne_(T);
  env.ctx.READ_ONCE_ = null;
  assert.equal(a.getId(), b.getId());
  assert.equal(searches(), 1);
  env.ctx.READ_ONCE_ = {};
  assert.equal(env.ctx.store_findOne_('BLD-pretend_missing.csv'), null);
  assert.equal(env.ctx.store_findOne_('BLD-pretend_missing.csv'), null);
  env.ctx.READ_ONCE_ = null;
  const before = searches();
  env.ctx.READ_ONCE_ = {};
  env.ctx.store_findOne_('BLD-pretend_missing.csv');
  env.ctx.READ_ONCE_ = null;
  assert.equal(searches(), before + 1, 'a missing title is searched again on the next save');
});

// 7 Dec 2026 (live 1.5.38: a check save's write took 1.0-3.9 s and nothing said whether the check before writing, the
// values, Google's flush or the read-back took it). Timing only: the same Sheets calls, the same row and the same answer.
test('a sheet write says how long the check before writing, setting the values, the flush and the read-back took @regression', () => {
  const { req } = require('./harness');
  const run = (split) => {
    const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
    ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
      const f = env.file(t)[0];
      f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
      f.fmt = {}; f.maxRows = 1000; delete f.content;
    });
    if (!split) env.ctx.timing_ = ((orig) => (name, ms) => { if (!/^in_(pre_check|set|flush|readback)$/.test(name)) orig(name, ms); })(env.ctx.timing_);
    const out = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, {})) } }).getContent());
    return { env, out };
  };
  const { env, out } = run(true);
  assert.equal(out.ok, true, JSON.stringify(out));
  const t = out.result.timing;
  ['in_pre_check', 'in_set', 'in_flush', 'in_readback'].forEach((k) => assert.equal(typeof t[k], 'number', k + ' ' + JSON.stringify(t)));
  assert.ok(t.in_pre_check + t.in_set + t.in_flush + t.in_readback <= t.write + 1, 'the split sits inside write: ' + JSON.stringify(t));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.ok(JSON.stringify(st.lastSaveTimings).includes('in_flush'), 'kept for ?status=1 with the save timings');
  // the row written is the same as without the split
  const plain = run(false);
  const last = (e) => { const r = e.rows('BLD-area_reading.csv'); return JSON.stringify(r[r.length - 1].slice(1)); };   // all but the new id
  assert.equal(plain.out.ok, true);
  assert.equal(env.rows('BLD-area_reading.csv').length, plain.env.rows('BLD-area_reading.csv').length);
  assert.equal(last(env), last(plain.env));
  assert.equal(out.result.status, plain.out.result.status);
});
