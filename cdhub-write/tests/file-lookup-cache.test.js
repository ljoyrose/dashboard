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

test('a remembered file that was renamed or binned is not used: the folder is searched again', () => {
  const env = standardEnv();
  const searches = counting(env);
  const first = env.ctx.store_findOne_(T);
  const f = env.file(T)[0];
  f.title = 'zz_' + T;                                   // renamed away
  assert.equal(env.ctx.store_findOne_(T), null);
  assert.equal(searches(), 2);
  f.title = T; f.trashed = true;                         // back under the name, but in the bin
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

test('the waiting-room-moves pass runs at most once a minute from saves', () => {
  const { req } = require('./harness');
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const post = (r) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(r) } }).getContent());
  const a = post(req(env, {}));
  assert.ok(a.ok || a.code, 'first save answered');
  assert.equal(env.cache['moves:ran'], '1', 'the once-a-minute mark is set by the first save');
  const pendBefore = env.text ? env.text('BLD-_pending.csv') : '';
  const b = post(req(env, {}));
  assert.ok(b.ok || b.code, 'second save answered');
  assert.equal(env.text ? env.text('BLD-_pending.csv') : '', pendBefore, 'a save inside the minute leaves the queue alone');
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
