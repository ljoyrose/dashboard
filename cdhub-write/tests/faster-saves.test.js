'use strict';
/**
 * 20 Nov 2026: live reading saves took 49-98 s. Most of it was turning every old date in the reading table into
 * London text (about 62,000 times a save) and reading the rooms, thermometers and kept-years lists in full every save.
 * These tests prove the same saves and refusals happen with neither.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const T = 'BLD-area_reading.csv';
const H = fx.AREA_READING_HEADER;
const col = (name) => H.indexOf(name);

function bigEnv(n) {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  ['BLD-area_reading.csv', 'BLD-_pending.csv'].forEach((t) => {
    const f = env.file(t)[0];
    f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
    f.fmt = {}; f.cfmt = {}; f.maxRows = 1000; delete f.content;
  });
  const f = env.file(T)[0];
  for (let i = 0; i < n; i++) {
    const r = H.map(() => ''); r[col('id')] = 'rdg-old' + i; r[col('tenant_id')] = fx.TENANT; r[col('area_id')] = 'area-t2';
    r[col('reading_type')] = 'temperature'; r[col('min_c')] = 18; r[col('max_c')] = 21.5; r[6] = 3.5; r[col('precision_dp')] = 1;
    r[col('period_start')] = new Date(Date.UTC(2025, 0, 1, 8) + i * 3600000); r[col('taken_at')] = new Date(Date.UTC(2025, 0, 1, 8, 5) + i * 3600000);
    r[col('taken_by')] = 'Hand'; f.sheet.push(r);
  }
  return env;
}

function countFormats(env) {
  const c = { n: 0 }, of = env.ctx.Utilities.formatDate;
  env.ctx.Utilities.formatDate = (...a) => { c.n++; return of(...a); };
  return c;
}

function countReads(env) {
  const c = {}, orig = env.ctx.store_read_;
  env.ctx.store_read_ = (title, must) => { c[title] = (c[title] || 0) + 1; return orig(title, must); };
  return c;
}

test('faster saves: a reading on a big table does not turn every old date into London text', () => {
  const env = bigEnv(3000);
  const fmt = countFormats(env);
  const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.3', max_c: '14.2' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(fmt.n < 1000, 'date formats: ' + fmt.n);   // the last rows only (was over 6,000 for 3,000 rows)
});

test('faster saves: a repeat of an old reading sent with an offset is still caught as the same instant', () => {
  const env = bigEnv(500);
  // row 10's period_start is 2025-01-01T18:00Z; sent weeks later with an explicit offset, it is the same slot
  const ps = new Date(Date.UTC(2025, 0, 1, 8) + 10 * 3600000);
  env.nowMs = Date.UTC(2025, 1, 20, 12);   // weeks later: a late reading for a filled slot
  const iso = '2025-01-01T18:00:00+00:00';
  assert.equal(Date.parse(iso), ps.getTime());
  const r = save(env, req(env, { fields: { area_id: 'area-t2', min_c: '18.0', max_c: '21.5', period_start: iso } }));
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.equal(r.code || (r.error && r.error.code), 'DUPLICATE', JSON.stringify(r));
});

test('faster saves: the rooms and thermometers lists are read once, then remembered while unchanged', () => {
  const env = bigEnv(50);
  const reads = countReads(env);
  for (let k = 0; k < 3; k++) {
    env.nowMs += 3 * 3600000;
    const r = save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.' + k, max_c: '14.2' } }));
    assert.equal(r.ok, true, JSON.stringify(r));
  }
  assert.equal(reads['BLD-area.csv'], 1, JSON.stringify(reads));
  assert.ok((reads['BLD-thermometer.csv'] || 0) <= 1, JSON.stringify(reads));
});

test('faster saves: a room the owner adds is accepted on the very next save (the remembered list is dropped)', () => {
  const env = bigEnv(50);
  let r = save(env, req(env, { fields: { area_id: 'area-new', min_c: '11.0', max_c: '14.2' } }));
  assert.equal(r.ok, false);
  const a = env.file('BLD-area.csv')[0];
  a.content = a.content.replace(/\r\n$/, '') + `\r\narea-new,${fx.TENANT},N1,T - Test house,1,8,u-m2,yes,\r\n`;
  env.nowMs += 3 * 3600000;
  r = save(env, req(env, { fields: { area_id: 'area-new', min_c: '11.0', max_c: '14.2' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
});

// 4 Dec 2026 (overseer yes): kept 6 hours like the warm-up (was 2 minutes); a copy is still used only while the file's
// change time matches, and any write of the script clears it.
test('faster saves: a remembered list is kept 6 hours under its change time, and a big list is not remembered', () => {
  const env = standardEnv();
  const puts = [];
  const real = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return { get: c.get, put: (k, v, s) => { puts.push([k, s]); c.put(k, v, s); } }; };
  env.ctx.store_readSmall_('BLD-area.csv');
  const small = puts.filter((p) => p[0].indexOf('small:') === 0);
  assert.equal(small.length, 1);
  assert.equal(small[0][1], 21600);
  const a = env.file('BLD-area.csv')[0];
  for (let i = 0; i < 2000; i++) a.content += `area-x${i},${fx.TENANT},X${i},X - a long grouping name for size,1,8,u-m2,yes,a note to make the row longer\r\n`;
  puts.length = 0;
  env.ctx.store_readSmall_('BLD-area.csv');
  assert.equal(puts.filter((p) => p[0].indexOf('small:') === 0).length, 0);
});

/* ---- One request for a round (OV12 20 Nov 2026) ---- */
const many = (env, items, over = {}) => save(env, Object.assign({ v: 1, request_id: 'r-batch-' + Math.random().toString(36).slice(2, 10), code: env.codes.staff, action: 'add_many', items }, over));

test('list save: several readings in one request are each saved, in order, each with its own answer', () => {
  const env = bigEnv(50);
  const before = env.rows(T).length;
  const r = many(env, [
    { request_id: 'r-item-00001', table: 'area_reading', fields: { area_id: 'area-t1', min_c: '18.0', max_c: '21.0' } },
    { request_id: 'r-item-00002', table: 'area_reading', fields: { area_id: 'area-t2', min_c: '17.5', max_c: '20.5' } }
  ]);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(JSON.parse(JSON.stringify(r.result.items.map((x) => [x.request_id, x.ok, x.result && x.result.status]))), [['r-item-00001', true, 'saved'], ['r-item-00002', true, 'saved']]);
  assert.equal(env.rows(T).length, before + 2);
});

// 1 Dec 2026 (live: a 25.6 s list save showed table 'add_many', no table name and no write step).
test('list save timing names the tables its items went to and times the one append @regression', () => {
  const env = bigEnv(50);
  const body = { v: 1, request_id: 'r-batch-timing01', code: env.codes.staff, action: 'add_many', items: [
    { request_id: 'r-item-00031', table: 'area_reading', fields: { area_id: 'area-t1', min_c: '18.0', max_c: '21.0' } },
    { request_id: 'r-item-00032', table: 'area_reading', fields: { area_id: 'area-t2', min_c: '17.5', max_c: '20.5' } }
  ] };
  const out = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
  assert.equal(out.ok, true, JSON.stringify(out));
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  const t = st.lastSaveTimings[0];
  assert.equal(t.table, 'add_many');
  assert.equal(t.items, 2);
  assert.equal(t.item_tables, 'area_reading', JSON.stringify(t));
  assert.equal(typeof t.write, 'number', 'the one append is timed: ' + JSON.stringify(t));
});

test('list save: one refused entry does not stop the rest, and its reason comes back', () => {
  const env = bigEnv(50);
  const r = many(env, [
    { request_id: 'r-item-00011', table: 'area_reading', fields: { area_id: 'area-nope', min_c: '18.0', max_c: '21.0' } },
    { request_id: 'r-item-00012', table: 'area_reading', fields: { area_id: 'area-t1', min_c: '18.0', max_c: '21.0' } }
  ]);
  assert.equal(r.result.items[0].ok, false);
  assert.equal(r.result.items[0].code, 'INVALID');
  assert.equal(r.result.items[1].ok, true);
});

test('list save: sending the same list again saves nothing twice (each entry remembered by its own reference)', () => {
  const env = bigEnv(50);
  const items = [{ request_id: 'r-item-00021', table: 'area_reading', fields: { area_id: 'area-t1', min_c: '18.0', max_c: '21.0' } }];
  many(env, items);
  const n = env.rows(T).length;
  const again = many(env, items);
  assert.equal(again.result.items[0].ok, true);
  assert.equal(again.result.items[0].result.repeat, true);
  assert.equal(env.rows(T).length, n);
  // and one entry of the list resent on its own gets the same first answer
  const single = save(env, req(env, { request_id: 'r-item-00021', fields: items[0].fields }));
  assert.equal(single.result.repeat, true);
  assert.equal(env.rows(T).length, n);
});

test('list save: a wrong code, an empty list or more than 200 entries refuse the whole list and save nothing', () => {
  const env = bigEnv(10);
  const n = env.rows(T).length;
  const it = (k) => ({ request_id: 'r-item-1' + String(k).padStart(4, '0'), table: 'area_reading', fields: { area_id: 'area-t1', min_c: '18.0', max_c: '21.0' } });
  assert.equal(many(env, [it(1)], { code: 'not-a-code' }).ok, false);
  assert.equal(many(env, Array.from({ length: 201 }, (_, k) => it(k))).code, 'BAD_REQUEST');
  assert.equal(many(env, []).code, 'BAD_REQUEST');
  assert.equal(env.rows(T).length, n);
});

// 1 Dec 2026: a whole-site save spent 7.4 s on its lookups. The dog list is too big for the whole-records cache, so it
// was read in full on every save. Each lookup's small id set is now remembered until its file changes.
test('faster saves: a big list is read once for its lookups, then not again until it changes @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const a = env.file('BLD-area.csv')[0];
  for (let i = 0; i < 2000; i++) a.content += `area-x${i},${fx.TENANT},X${i},X - a long grouping name for size,1,8,u-m2,yes,a note to make the row longer\r\n`;
  const reads = [], real = env.ctx.store_read_;
  env.ctx.store_read_ = (t, m) => { reads.push(t); return real(t, m); };
  const areaReads = () => reads.filter((t) => t === 'BLD-area.csv').length;
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.0', max_c: '14.2' } })).ok, true);
  const first = areaReads();
  assert.ok(first >= 1, 'the first save reads the list');
  env.nowMs += 3600000;
  assert.equal(save(env, req(env, { fields: { area_id: 'area-x7', min_c: '11.0', max_c: '14.2' } })).ok, true);
  assert.equal(areaReads(), first, 'the second save, an hour later, used the remembered set');
  a.content += `area-new,${fx.TENANT},N1,T - Test house,1,8,u-m2,yes,\r\n`;   // the list changed: read again, the new room is known
  env.nowMs += 3600000;
  const r = save(env, req(env, { fields: { area_id: 'area-new', min_c: '11.0', max_c: '14.2' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(areaReads() > first);
});

// 1 Dec 2026: Drive can report a sheet's change up to half an hour late (#965). A remembered lookup set must never
// refuse an id it simply has not seen yet: a room added a moment ago is looked up in the file again before refusing.
test('faster saves: a room added while Drive still reports the old change time is found, not refused @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const realFind = env.ctx.store_findOne_;
  env.ctx.store_findOne_ = (title) => {   // Drive is late: the area list keeps reporting the same change time
    const f = realFind(title);
    if (!f || title !== 'BLD-area.csv') return f;
    return Object.assign(Object.create(Object.getPrototypeOf(f)), f, { getLastUpdated: () => new Date(1764000000000) });
  };
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.0', max_c: '14.2' } })).ok, true);   // remembers the room list
  const a = env.file('BLD-area.csv')[0];
  a.content = a.content.replace(/\r\n$/, '') + `\r\narea-late,${fx.TENANT},L1,T - Test house,1,8,u-m2,yes,\r\n`;
  env.nowMs += 600000;
  const r = save(env, req(env, { fields: { area_id: 'area-late', min_c: '11.0', max_c: '14.2' } }));
  assert.equal(r.ok, true, JSON.stringify(r));
  const bad = save(env, req(env, { fields: { area_id: 'area-nowhere', min_c: '11.0', max_c: '14.2' } }));
  assert.equal(bad.code, 'INVALID', 'a room that is nowhere is still refused');
});

// 2 Dec 2026 (live: the first save of the morning took 21.8 s, 6.9 s of it reading lookup lists, because the remembered
// sets last 6 hours and nobody had saved for 12). A warm-up every 4 hours keeps them: the next save reads no list.
test('save warm-up: lists are read and remembered ahead of the first save, kept on the next run, and shown on ?status=1 @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const reads = [], real = env.ctx.store_read_;
  env.ctx.store_read_ = (t, m) => { reads.push(t); return real(t, m); };
  const w1 = env.ctx.adminSaveWarmup();
  assert.ok(w1.read >= 1, JSON.stringify(w1));
  assert.equal(w1.failed, 0, JSON.stringify(w1));
  const before = reads.filter((t) => t === 'BLD-area.csv').length;
  assert.ok(before >= 1, 'the warm-up read the room list');
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.0', max_c: '14.2' } })).ok, true);
  assert.equal(reads.filter((t) => t === 'BLD-area.csv').length, before, 'the save read no room list: the warm-up had it');
  const w2 = env.ctx.adminSaveWarmup();
  assert.equal(w2.read, 0, 'nothing changed: every set is kept, none read again ' + JSON.stringify(w2));
  assert.ok(w2.kept >= 1);
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.equal(st.lastWarm.kept, w2.kept);
  assert.ok(!/@|tenant|area-/.test(JSON.stringify(st.lastWarm)), 'counts only');
  env.ctx.adminInstallSaveWarmup(); env.ctx.adminInstallSaveWarmup();
  assert.equal(env.triggers.filter((t) => t.getHandlerFunction() === 'adminSaveWarmup').length, 1, 'scheduled once');
  env.ctx.adminRemoveSaveWarmup();
  assert.equal(env.triggers.filter((t) => t.getHandlerFunction() === 'adminSaveWarmup').length, 0);
});

// 2 Dec 2026 (live: a cold whole-site save held the save lock 45 s, most of it reading settings and lookup lists, and two
// other staff saves were refused BUSY). The read-only lists are read before the lock; inside it the save reuses them.
test('lookup and settings lists are read before the save lock, not while holding it @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  let locked = false;
  const lockObj = { waitLock() { locked = true; }, releaseLock() { locked = false; }, tryLock() { locked = true; return true; } };
  env.ctx.LockService.getScriptLock = () => lockObj;
  const reads = [], real = env.ctx.store_read_;
  env.ctx.store_read_ = (t, m) => { reads.push({ t, locked }); return real(t, m); };
  const out = JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { fields: { area_id: 'area-t1', min_c: '11.0', max_c: '14.2' } })) } }).getContent());
  assert.equal(out.ok, true, JSON.stringify(out));
  const area = reads.filter((r) => r.t === 'BLD-area.csv');
  assert.ok(area.length >= 1, 'the room list was read');
  assert.deepEqual(area.filter((r) => r.locked), [], 'no room-list read while holding the lock: ' + JSON.stringify(reads));
  assert.equal(typeof out.result.timing.prefetch, 'number');
});

// 2 Dec 2026 (live: a cold whole-site save spent 6.7 s reading settings and 3.8 s on its form). The warm-up keeps the
// settings tables too, so the save's settings reads come from the remembered copy.
test('save warm-up also keeps the settings tables: a settings read after it reads no file @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const title = env.ctx.BLD.RETENTION_FILE;
  if (!env.file(title).length) env.addFile(title, 'id,tenant_id,section,keep_years,from_date,source,set_at,set_by\r\n');
  env.ctx.adminSaveWarmup();
  const reads = [], real = env.ctx.store_read_;
  env.ctx.store_read_ = (t, m) => { reads.push(t); return real(t, m); };
  env.ctx.READ_ONCE_ = {};
  const r = env.ctx.store_readSetting_(title, false);
  assert.ok(r, 'the table is there');
  assert.equal(reads.filter((t) => t === title).length, 0, 'read from the warm copy, not the file');
  const w = env.ctx.adminSaveWarmup();
  assert.ok(w.kept >= 1, JSON.stringify(w));
});

// 3 Dec 2026 (live 1.5.2: the first check_log save of the afternoon searched the folder for 6 files, 7.6 s, 2.7 h after a
// warm-up). The warm-up now also finds every table's own file and the approvals queue, so the first save searches none.
test('save warm-up also finds the files saves write to: the first save after it searches the folder for none of them @regression', () => {
  const env = standardEnv({ props: { MODE_area_reading: 'direct' } });
  const w = env.ctx.adminSaveWarmup();
  assert.ok(w.files >= 2, 'the table files and the approvals queue were found: ' + JSON.stringify(w));
  const folder = env.ctx.DriveApp.getFolderById('FOLDER-TEST');
  const orig = folder.getFilesByName.bind(folder), searched = [];
  folder.getFilesByName = (t) => { searched.push(t); return orig(t); };
  Object.keys(env.cache).filter((k) => k.indexOf('filetrust:') === 0).forEach((k) => delete env.cache[k]);   // hours later: trust ended, ids kept
  env.ctx.READ_ONCE_ = {};
  assert.equal(save(env, req(env, { fields: { area_id: 'area-t1', min_c: '11.0', max_c: '14.2' } })).ok, true);
  ['BLD-area_reading.csv', env.ctx.BLD.PENDING_FILE].forEach((t) => assert.ok(!searched.includes(t), t + ' was searched for: ' + JSON.stringify(searched)));
  assert.ok(!/@|tenant|BLD-/.test(JSON.stringify(JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent()).lastWarm)), 'counts only');
});

// SLOWEST SAVE IN 6 HOURS (1.5.74, overseer; 11 Dec: a round's cold first save dropped out of the last ten before it was
// read). ?status=1 keeps the slowest save of the last 6 hours beside the last ten: timing keys and numbers only.
test('?status=1 shows the slowest save of the last 6 hours, numbers only @regression', () => {
  const { standardEnv: se, req: rq } = require('./harness');
  const env = se({ props: { TABLE_ON_area: 'true' } });
  JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(rq(env, { fields: { area_id: 'area-t1', min_c: '11', max_c: '14' } })) } }).getContent());
  const st = JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
  assert.ok(st.slowestSave && typeof st.slowestSave.total === 'number', JSON.stringify(st.slowestSave));
  assert.equal(typeof st.slowestSave.age_min, 'number');
  assert.equal(st.slowestSave.ms_at, undefined, 'the stored clock stays inside');
  for (const [k, v] of Object.entries(st.slowestSave)) {
    assert.ok(typeof v === 'number' || k === 'table' || k === 'at' || k === 'action', k + ' must be a number');
  }
  assert.ok(!/area-t1|@/.test(JSON.stringify(st.slowestSave)), 'no ids or names');
});

const lockedSave = (env, ms) => { const t0 = env.ctx.Date.now() - ms; env.ctx.SAVE_TIMING_ = { table: 'check_log', work: 10 }; env.ctx.TIMING_T0_ = t0; env.ctx.TIMING_KEY_ = null; env.ctx.timingInLock_(); env.ctx.lastTiming_(t0); };   // 1.5.97: a save that held the lock
test('the slowest save is kept over quicker ones, replaced by a slower one, and dropped after 6 hours @regression', () => {
  const { standardEnv: se } = require('./harness');
  const env = se({});
  const now = () => env.ctx.Date.now();
  const c = env.ctx.CacheService.getScriptCache();
  const keep = (total, agoMs) => c.put('save:slowest', JSON.stringify({ table: 'area_reading', total, ms_at: now() - agoMs }), 21600);
  const save = (ms) => lockedSave(env, ms);
  const slowest = () => [].concat(JSON.parse(c.get('save:slowest')))[0];   // 1.5.76: a short list, slowest first
  keep(9000, 60000);
  save(2000);
  assert.equal(slowest().total, 9000, 'a quicker save leaves the slow one');
  save(12000);
  assert.equal(slowest().total, 12000, 'a slower save replaces it');
  keep(30000, 7 * 3600000);
  assert.equal(env.ctx.slowestSave_(), null, 'older than 6 hours is not shown');
  save(1000);
  assert.equal(slowest().total, 1000, 'and the next save takes its place');
  // the last ten are as before: newest first, at most ten, the same entries
  for (let i = 0; i < 12; i++) save(100 + i);
  const list = env.ctx.lastTimings_();
  assert.equal(list.length, 10);
  assert.equal(list[0].total, 111);
  assert.equal(list[0].ms_at, undefined);
});

// SLOWEST, THEN THE SLOWEST SINCE (1.5.76, overseer; LIVECHECK 14 Dec 00:10Z: the kept 9.3 s save passed 6 hours with no
// save since and ?status=1 showed no slowest save, although saves of 3.1 and 3.5 s were inside the 6 hours).
test('when the slowest save passes 6 hours, the slowest save since it is shown, not nothing @regression', () => {
  const { standardEnv: se } = require('./harness');
  const env = se({});
  const c = env.ctx.CacheService.getScriptCache();
  const save = (ms) => lockedSave(env, ms);
  save(9345);                                   // the slow one
  env.nowMs += 3.5 * 3600000;
  save(3087); save(3474); save(2000);           // quicker, later
  assert.equal(env.ctx.slowestSave_().total, 9345);
  env.nowMs += 3 * 3600000;                     // the slow one is now 6.5 h old, the others 3 h
  const s = env.ctx.slowestSave_();
  assert.ok(s, 'not null: saves inside the 6 hours exist');
  assert.equal(s.total, 3474, 'the slowest of the saves still inside the 6 hours');
  assert.equal(s.ms_at, undefined);
  assert.equal(typeof s.age_min, 'number');
  env.nowMs += 3.5 * 3600000;                   // all past 6 hours
  assert.equal(env.ctx.slowestSave_(), null);
  // the kept list stays short, slowest first, numbers and the table key only
  for (let i = 0; i < 12; i++) save(5000 - i * 100);
  const kept = JSON.parse(c.get('save:slowest'));
  assert.ok(Array.isArray(kept) && kept.length <= 4, JSON.stringify(kept));
  assert.equal(kept[0].total, 5000);
  for (let i = 1; i < kept.length; i++) assert.ok(kept[i - 1].total > kept[i].total);
  assert.ok(!/@|BLD-|area-/.test(JSON.stringify(kept)));
});

test('a slowest save kept by 1.5.74 (one entry) is still read after the update @regression', () => {
  const { standardEnv: se } = require('./harness');
  const env = se({});
  const c = env.ctx.CacheService.getScriptCache();
  c.put('save:slowest', JSON.stringify({ table: 'check_log', total: 9345, ms_at: env.ctx.Date.now() - 60000 }), 21600);
  assert.equal(env.ctx.slowestSave_().total, 9345);
  lockedSave(env, 3000);
  assert.deepEqual(JSON.parse(c.get('save:slowest')).map((x) => x.total), [9345, 3000]);
});
