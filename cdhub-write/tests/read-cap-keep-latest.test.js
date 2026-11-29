'use strict';
/**
 * 29 Nov 2026: the staff Jobs page showed a daily whole-site job ("all dogs") as 28 days late although it was done
 * three days before. The job log read kept its last 3,000 rows by SHEET POSITION; back-filled rows (old dates, no
 * taken_at, added late) filled that tail and pushed the real per-dog rows out. A read over the cap now keeps the newest
 * row of each job target and then the newest rows by date. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');
const fx = require('./fixtures');

const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const LOG = 'BLD-check_log.csv';
const NOW = Date.UTC(2026, 10, 29, 2, 0, 0);
const DAY = 86400000;
const iso = (ms) => new Date(ms).toISOString();
const DOGS = Array.from({ length: 10 }, (_, i) => 'sub-test-d' + i);

/** The owner may read every column and every row of the job log (the live rows give the owner the same). */
function ownerReads(env) {
  const lines = ['*'].concat(LOG_H.filter((c) => c !== 'tenant_id')).map((c, i) => `fv-k${i},${fx.TENANT},check_log,${c},aud-admin,yes,,,t,2026-10-16,t`);
  env.file('BLD-field_visibility.csv')[0].content = [fx.VIS_HEADER].concat(lines).join('\r\n') + '\r\n';
}

function row(o) {
  const v = Object.assign({ tenant_id: fx.TENANT, check_type_id: 'cty-ex-all', outcome: 'ok', taken_by: 'Staff' }, o);
  return LOG_H.map((c) => (v[c] == null ? '' : String(v[c])));
}

function liveShapedLog() {
  const env = standardEnv({ nowMs: NOW, props: { READ_ENABLED: 'true' } });
  const sheet = [LOG_H.slice()];
  // 1) the real taps: one row per dog, 4 days ago (early in the sheet)
  DOGS.forEach((d, i) => { const at = iso(NOW - 4 * DAY + i * 1000); sheet.push(row({ id: 'clg-real' + i, subject_id: d, happened_at: at, taken_at: at, how_recorded: 'site_tap' })); });
  // 2) a back-fill added later: 3,200 rows with old dates and no taken_at
  for (let i = 0; i < 3200; i++) {
    sheet.push(row({ id: 'clg-back' + i, subject_id: DOGS[i % DOGS.length], happened_at: iso(NOW - 60 * DAY + Math.floor(i / DOGS.length) * 3600000), how_recorded: 'site_tap' }));
  }
  // 3) a newer whole-site session row that covers only half the dogs
  const s = iso(NOW - 3 * DAY);
  sheet.push(row({ id: 'clg-session', subject_id: '', covered_ids: DOGS.slice(0, 5).join('|'), happened_at: s, taken_at: s, how_recorded: 'site_tap' }));
  env.addFile(LOG, fx.headerOnly(LOG_H));
  ownerReads(env);
  const f = env.file(LOG)[0];
  f.sheet = sheet; f.fmt = {}; f.cfmt = {}; f.maxRows = sheet.length + 10; delete f.content;
  return env;
}

function read(env) {
  try { return { ok: true, result: env.ctx.sinkRead_({ v: 1, action: 'read', code: env.codes.owner, table: 'check_log' }) }; }
  catch (e) { return env.ctx.errorBody_(e); }
}

/** Each dog's newest done date in what the read returned (per-dog rows and session rows alike). */
function lastDone(rows) {
  const last = {};
  rows.forEach((r) => {
    const d = String(r.happened_at || r.taken_at || '').slice(0, 10);
    const ids = r.subject_id ? [r.subject_id] : String(r.covered_ids || '').split('|').filter(Boolean);
    ids.forEach((id) => { if (!last[id] || d > last[id]) last[id] = d; });
  });
  return last;
}

test('a job log read over the cap keeps every dog\'s newest row, not the last rows by sheet position @regression', () => {
  const env = liveShapedLog();
  const r = read(env);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const rows = r.result.rows;
  assert.equal(r.result.truncated, true);
  assert.ok(rows.length <= 3000 + DOGS.length * 2, 'stays near the cap');
  const last = lastDone(rows), real = iso(NOW - 4 * DAY).slice(0, 10), session = iso(NOW - 3 * DAY).slice(0, 10);
  DOGS.slice(0, 5).forEach((d) => assert.equal(last[d], session, d + ' (in the session)'));
  DOGS.slice(5).forEach((d) => assert.equal(last[d], real, d + ' (its own tap, before the back-fill)'));
  // the rows come back in sheet order, and the newest rows by date are in
  const ids = rows.map((x) => x.id);
  assert.ok(ids.indexOf('clg-real0') < ids.indexOf('clg-session'));
  assert.ok(ids.includes('clg-session'));
});

test('a job log read under the cap returns every row as before', () => {
  const env = standardEnv({ nowMs: NOW, props: { READ_ENABLED: 'true' } });
  env.addFile(LOG, fx.headerOnly(LOG_H));
  ownerReads(env);
  const f = env.file(LOG)[0];
  f.sheet = [LOG_H.slice(), row({ id: 'clg-a', subject_id: 'sub-test-a', happened_at: iso(NOW - DAY), taken_at: iso(NOW - DAY) }), row({ id: 'clg-b', subject_id: 'sub-test-b', happened_at: iso(NOW - 2 * DAY) })];
  f.fmt = {}; f.cfmt = {}; f.maxRows = 10; delete f.content;
  const r = read(env);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  assert.deepEqual(Array.from(r.result.rows, (x) => x.id), ['clg-a', 'clg-b']);
  assert.equal(r.result.truncated, false);
});

test('the newest-per-target rows never pass the cap: on a very big site the most recently done targets are kept @regression', () => {
  const env = standardEnv({ nowMs: NOW, props: { READ_ENABLED: 'true' } });
  env.addFile(LOG, fx.headerOnly(LOG_H));
  ownerReads(env);
  const sheet = [LOG_H.slice()];
  // 3,500 different targets (dog x job), each done once; the newest are the last 3,000 by date but not by position
  for (let i = 0; i < 3500; i++) {
    const at = iso(NOW - (i % 2 ? i : 3500 + i) * 60000);   // odd ones recent, even ones older, mixed in the sheet
    sheet.push(row({ id: 'clg-t' + i, check_type_id: 'cty-job' + (i % 35), subject_id: 'sub-big' + Math.floor(i / 35), happened_at: at, taken_at: at }));
  }
  const f = env.file(LOG)[0];
  f.sheet = sheet; f.fmt = {}; f.cfmt = {}; f.maxRows = sheet.length + 10; delete f.content;
  const r = read(env);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const ids = Array.from(r.result.rows, (x) => x.id);
  assert.equal(ids.length, 3000, 'the payload stays at the cap');
  assert.equal(r.result.truncated, true);
  // every one of the 1,750 recent (odd) targets is in, so only older targets were dropped
  for (let i = 1; i < 3500; i += 2) assert.ok(ids.includes('clg-t' + i), 'recent target ' + i);
});

test('health check: all dogs (a second whole-site job) keeps its real taps past a back-fill too @regression', () => {
  const env = standardEnv({ nowMs: NOW, props: { READ_ENABLED: 'true' } });
  env.addFile(LOG, fx.headerOnly(LOG_H));
  ownerReads(env);
  const sheet = [LOG_H.slice()];
  const real = iso(NOW - 2 * DAY);
  DOGS.forEach((d, i) => sheet.push(row({ id: 'clg-hc' + i, check_type_id: 'cty-hc-all', subject_id: d, happened_at: real, taken_at: real })));
  for (let i = 0; i < 3100; i++) sheet.push(row({ id: 'clg-hcb' + i, check_type_id: 'cty-hc-all', subject_id: DOGS[i % DOGS.length], happened_at: iso(NOW - 50 * DAY + i * 60000) }));
  const f = env.file(LOG)[0];
  f.sheet = sheet; f.fmt = {}; f.cfmt = {}; f.maxRows = sheet.length + 10; delete f.content;
  const r = read(env);
  assert.equal(r.ok, true, JSON.stringify(r).slice(0, 300));
  const last = lastDone(Array.from(r.result.rows));
  DOGS.forEach((d) => assert.equal(last[d], real.slice(0, 10), d));
});
