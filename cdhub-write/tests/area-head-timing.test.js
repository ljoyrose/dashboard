'use strict';
/**
 * 19 Dec 2026 (overseer). Three server-only parts, each pinned here:
 *  1. The temperature log (area_reading) keeps its header row and filter mark like the job log (Store.gs HEADER KEPT
 *     6 HOURS): same guards, and the warm-up keeps both warm.
 *  2. Sign-in timing keys (auth_tokeninfo, auth_about, auth_cache, auth_props): numbers only.
 *  3. Correction timing keys (cor_ keys) and in_last_row_r / in_last_row_c: numbers only.
 * Node harness only: invented rows, codes and tokens, a fake Drive and Sheets, a fake clock, and a cache that forgets a
 * key when its life has passed (the harness cache never does).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const AR = 'BLD-area_reading.csv';
const MIN = 60000;
const DAY0 = Date.UTC(2026, 11, 17, 23, 38, 0);
const HUB = 'hub-client.apps.googleusercontent.test';
const OWNER_TOKEN = 'fake-token-owner-token-000000000001';
const google = { tokens: { [OWNER_TOKEN]: { aud: HUB, email: 'owner@example.test', name: 'Olive Owner' } } };

function build(opts = {}) {
  const env = standardEnv({ nowMs: opts.nowMs || DAY0, google, props: Object.assign({ MODE_area_reading: 'direct', HUB_CLIENT_ID: HUB }, opts.props || {}) });
  const f = env.file(AR)[0];
  f.sheet = env.ctx.csvParse_(f.content).filter((r) => !(r.length === 1 && r[0] === ''));
  f.fmt = {}; delete f.content;
  const head = f.sheet[0];
  for (let i = 0; i < 300; i++) {
    const at = new Date(DAY0 - (300 - i) * 60 * MIN).toISOString();
    f.sheet.push(head.map((c) => ({ id: 'rdg-x' + String(i).padStart(4, '0'), tenant_id: fx.TENANT, area_id: 'area-t2', reading_type: 'temperature',
      min_c: '12.0', max_c: '14.0', precision_dp: '1', period_start: at.slice(0, 16).replace('T', ' '), taken_at: at.slice(0, 16).replace('T', ' ') }[c] || '')));
  }
  f.maxRows = f.sheet.length + 50;
  // the real cache forgets a key when its life has passed
  const born = {}, life = {}, real = env.ctx.CacheService.getScriptCache;
  const alive = (k) => !(k in life) || env.nowMs - born[k] < life[k] * 1000;
  env.ttl = life;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, {
    get: (k) => (alive(k) ? c.get(k) : null),
    getAll: (ks) => { const o = c.getAll(ks); Object.keys(o).forEach((k) => { if (!alive(k)) delete o[k]; }); return o; },
    put: (k, v, s) => { born[k] = env.nowMs; life[k] = s || 600; return c.put(k, v, s); },
    putAll: (o, s) => { Object.keys(o).forEach((k) => { born[k] = env.nowMs; life[k] = s || 600; }); return c.putAll(o, s); }
  }); };
  env.alive = alive;
  return env;
}
let n = 0;
function post(env, over) {
  n += 1;
  const body = Object.assign({ v: 1, request_id: 'req-aht-' + String(n).padStart(6, '0'), code: env.codes.staff, table: 'area_reading', action: 'add',
    fields: { area_id: 'area-t1', min_c: '21.4', max_c: '24.1' } }, over || {});
  return JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
}
/** A reading for a room; the clock moves past the repeat window first, so each is a new reading. */
function save(env, area, extra) {
  env.nowMs += 31 * MIN;
  return post(env, { fields: Object.assign({ area_id: area || 'area-t1', min_c: '21.4', max_c: '24.1' }, extra || {}) });
}
const status = (env) => JSON.parse(env.ctx.doGet({ parameter: { status: '1' } }).getContent());
/** Sheets calls on the temperature log made inside the tail read (appendRead_) of the next save. */
function tailCalls(env) {
  const c = { lastCol: 0, head: 0, on: false }, f = env.file(AR)[0];
  const realRead = env.ctx.appendRead_;
  env.ctx.appendRead_ = function () { c.on = true; const r0 = env.ranges.length; try { return realRead.apply(this, arguments); } finally { c.on = false; c.head += env.ranges.slice(r0).filter((x) => x[0] === AR && x[1] === 1 && x[3] === 1).length; } };
  const open = env.ctx.SpreadsheetApp.openById;
  env.ctx.SpreadsheetApp.openById = function (id) {
    const ss = open.apply(this, arguments), tabs = ss.getSheets();
    tabs.forEach((t) => { const g = t.getLastColumn; t.getLastColumn = function () { if (id === f.id && c.on) c.lastCol++; return g.apply(this, arguments); }; });
    return Object.assign({}, ss, { getSheets: () => tabs });
  };
  return c;
}
const kept = (env) => (env.alive('sheethead:' + AR) ? env.cache['sheethead:' + AR] : undefined);

// 1. THE TEMPERATURE LOG'S HEADER KEPT 6 HOURS (19 Dec 2026, overseer). The same guards as the job log (first-save-fast).
test('a second temperature reading save makes no header read, one column count, header kept 6 hours @regression', () => {
  const env = build();
  assert.equal(save(env, 'area-t1').ok, true);
  const c = tailCalls(env);
  const before = env.rows(AR).length;
  const out = save(env, 'area-t2');
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.equal(env.rows(AR).length, before + 1, 'the row was written');
  assert.deepEqual([c.head, c.lastCol], [0, 1], 'header reads and column counts in the tail read');
  assert.equal(env.ttl['sheethead:' + AR], 21600, 'kept 6 hours');
  assert.equal(out.result.timing.head_kept, 1);
});

test('a temperature log header renamed by hand is refused with nothing written and the kept header dropped @regression', () => {
  const env = build();
  assert.equal(save(env, 'area-t1').ok, true);
  assert.ok(kept(env), 'the header is kept after a save');
  const head = env.rows(AR)[0];
  head[head.indexOf('mitigation_note')] = 'mitigation_notes';   // renamed by hand in the sheet
  const before = env.rows(AR).length;
  const r2 = save(env, 'area-t2');
  assert.equal(r2.ok, false, JSON.stringify(r2));
  assert.equal(env.rows(AR).length, before, 'nothing written');
  assert.equal(kept(env), undefined, 'the kept header was dropped');
  const r3 = save(env, 'area-t3-1');
  assert.equal(r3.code, 'HEADER_MISMATCH', JSON.stringify(r3));
  assert.equal(env.rows(AR).length, before, 'still nothing written');
});

test('a column added by hand at the end of the temperature log gets its cell written on the next save @regression', () => {
  const env = build();
  const spec = env.ctx.TABLES.area_reading;   // pretend this list has one optional column the owner may add by hand
  spec.moreColumns = ['pretend_extra'];
  spec.input.pretend_extra = { type: 'text' };
  assert.equal(save(env, 'area-t1').ok, true);
  assert.ok(kept(env), 'the header is kept after a save');
  const width = env.rows(AR)[0].length;
  env.rows(AR)[0].push('pretend_extra');   // added by hand at the end of row 1
  const out = save(env, 'area-t2', { pretend_extra: 'pretend value' });
  assert.equal(out.ok, true, JSON.stringify(out));
  const rows = env.rows(AR), last = rows[rows.length - 1];
  assert.equal(last[width], 'pretend value', 'the new cell is written, never left blank');
  assert.equal(JSON.parse(kept(env)).h[width], 'pretend_extra', 'the kept header now has the new column');
});

test('content to the right of the temperature log header means no kept header, and row 1 is read each save @regression', () => {
  const env = build();
  const rows = env.rows(AR);
  rows[5] = rows[5].concat(['', 'pretend note by hand']);   // the used width is wider than the header
  assert.equal(save(env, 'area-t1').ok, true);
  assert.equal(kept(env), undefined, 'no header kept');
  const c = tailCalls(env);
  assert.equal(save(env, 'area-t2').ok, true);
  assert.ok(c.head >= 1, 'row 1 read again');
});

test('save 23:38, warm-ups 00:03, 04:03 and 08:03: the temperature save at 11:20 makes no header read and no filter call @regression', () => {
  const env = build();
  let asked = 0; const f = env.file(AR)[0];
  Object.defineProperty(f, 'filter', { get() { asked++; return false; }, configurable: true });
  assert.equal(post(env).ok, true);
  [0, 4, 8].forEach((h) => { env.nowMs = Date.UTC(2026, 11, 18, h, 3); env.ctx.adminSaveWarmup(); });
  const c = tailCalls(env), askedBefore = asked;
  env.nowMs = Date.UTC(2026, 11, 18, 11, 20);
  const out = post(env, { fields: { area_id: 'area-t2', min_c: '21.4', max_c: '24.1' } });
  assert.equal(out.ok, true, JSON.stringify(out));
  assert.deepEqual([c.head, c.lastCol], [0, 1], 'header reads and column counts');
  assert.equal(asked, askedBefore, 'no filter call in the save');
});

// 2. SIGN-IN TIMING KEYS (19 Dec 2026, overseer): where sign_in goes, numbers only (never an email, token or code).
const STRING_KEYS = ['table', 'at'];
function numbersOnly(t) {
  Object.keys(t).forEach((k) => { if (STRING_KEYS.indexOf(k) < 0) assert.equal(typeof t[k], 'number', k + ' is a number: ' + JSON.stringify(t)); });
  const s = JSON.stringify(t);
  ['owner@example.test', OWNER_TOKEN].forEach((x) => assert.ok(!s.includes(x), 'no email or token in the timings'));
}

test('an owner save on a cold cache reports auth_tokeninfo, auth_about and auth_cache as numbers; a staff save reports auth_props @regression', () => {
  const env = build();
  const o = post(env, { code: undefined, google_token: OWNER_TOKEN });
  assert.equal(o.ok, true, JSON.stringify(o));
  ['auth_tokeninfo', 'auth_about', 'auth_cache'].forEach((k) => assert.equal(typeof o.result.timing[k], 'number', k + ' ' + JSON.stringify(o.result.timing)));
  const st1 = status(env).lastSaveTimings[0];
  ['auth_tokeninfo', 'auth_about'].forEach((k) => assert.equal(typeof st1[k], 'number', 'on ?status=1: ' + k));
  numbersOnly(st1);
  const s = save(env, 'area-t2');
  assert.equal(s.ok, true, JSON.stringify(s));
  assert.equal(typeof s.result.timing.auth_props, 'number', JSON.stringify(s.result.timing));
  const st2 = status(env).lastSaveTimings[0];
  assert.equal(typeof st2.auth_props, 'number');
  numbersOnly(st2);
  assert.ok(!JSON.stringify(st2).includes(env.codes.staff), 'no code in the timings');
});

// 3. CORRECTION TIMING KEYS (19 Dec 2026, overseer; live: a correction's work was 5.9 s and its keys added to 3.1 s).
test('an owner correction of a temperature reading reports the cor_ keys and both size calls as numbers @regression', () => {
  const env = build();
  env.nowMs += 31 * MIN;
  const c = post(env, { code: env.codes.owner, action: 'correct', corrects_id: 'rdg-x0299', reason: 'typed the wrong digit',
    fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } });
  assert.equal(c.ok, true, JSON.stringify(c));
  const t = status(env).lastSaveTimings[0];
  ['cor_rid', 'cor_mark', 'cor_rows', 'cor_find', 'cor_already', 'cor_links', 'cor_marks', 'in_last_row', 'in_last_row_r', 'in_last_row_c']
    .forEach((k) => assert.equal(typeof t[k], 'number', k + ' ' + JSON.stringify(t)));
  numbersOnly(t);
});

test('a queued correction reports cor_queue; a plain add reports no cor_ key @regression', () => {
  const env = build({ props: { OWNER_CORRECT_DIRECT: 'false' } });
  env.nowMs += 31 * MIN;
  const c = post(env, { code: env.codes.owner, action: 'correct', corrects_id: 'rdg-x0299', reason: 'typed the wrong digit',
    fields: { area_id: 'area-t2', min_c: '11.0', max_c: '14.0' } });
  assert.equal(c.ok, true, JSON.stringify(c));
  assert.equal(c.result.status, 'queued');
  assert.equal(typeof c.result.timing.cor_queue, 'number', JSON.stringify(c.result.timing));
  const a = save(env, 'area-t1');
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.deepEqual(Object.keys(a.result.timing).filter((k) => k.indexOf('cor_') === 0), [], 'no cor_ key on an add');
});

test('a whole-column read names each column read and its time as in_fc_ keys inside in_full_cols @regression', () => {
  const env = build();
  env.ctx.SAVE_TIMING_ = {};
  env.ctx.store_readTail_(AR, 50, ['id', 'period_start']);
  const t = env.ctx.SAVE_TIMING_, head = env.file(AR)[0].sheet[0];
  const keys = Object.keys(t).filter((k) => /^in_fc_/.test(k)).sort();
  assert.deepEqual(keys, ['in_fc_' + (head.indexOf('id') + 1), 'in_fc_' + (head.indexOf('period_start') + 1)].sort());
  keys.forEach((k) => assert.equal(typeof t[k], 'number'));
  assert.equal(typeof t.in_full_cols, 'number');
});
