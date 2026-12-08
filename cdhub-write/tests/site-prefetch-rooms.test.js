'use strict';
// 6 Dec 2026 (live 1.5.35: 4 of 5 whole-site ticks read the whole room list before the lock, 0.9-2.4 s, then saved as an
// ordinary add that never used it). The read ahead of the lock now asks siteMode_, the same rule the save uses; it is only
// a speed-up, so a wrong guess still saves the same rows. Invented records only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];
const OCC = 'BLD-occupancy.csv';

function env0() {
  const env = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true' } });
  env.addFile('BLD-check_type.csv', fx.headerOnly(TYPE_H));
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  env.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  const add = (key, extra) => {
    const r = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: Object.assign({ type_key: key, label: key, target: 'none', effective_from: '2026-01-01' }, extra) }));
    assert.equal(r.ok, true, JSON.stringify(r));
    return r.result.id;
  };
  env.types = {
    plain: add('bins', { label: 'Bins out' }),
    perDog: add('walk', { label: 'Walk', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' }),
    session: add('health_check_all', { label: 'Health check: all dogs', site_scope: 'per_dog', not_in_areas: 'none', every_days: '1' })
  };
  return env;
}
// through doPost, as a phone sends it: the read ahead and the save share one request's reads (READ_ONCE_)
const tap = (env, id, dogs) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { code: env.codes.staff, table: 'check_log', action: 'add_site', fields: Object.assign({ check_type_id: id, outcome: 'ok' }, dogs ? { dog_ids: dogs } : {}) })) } }).getContent());
/** Room-list reads, split into before the lock (the read ahead) and the save itself. */
function roomReads(env) {
  const c = { ahead: 0, save: 0 }, read = env.ctx.store_read_, pre = env.ctx.sinkPrefetch_;
  let inPre = false;
  env.ctx.sinkPrefetch_ = function () { inPre = true; try { return pre.apply(this, arguments); } finally { inPre = false; } };
  env.ctx.store_read_ = (t, m) => { if (t === OCC) c[inPre ? 'ahead' : 'save']++; return read(t, m); };
  return c;
}
/** What a tap saved, without ids and times. */
const saved = (env) => {
  const [h, ...rows] = env.ctx.csvParse_(env.file('BLD-check_log.csv')[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  return rows.map((r) => ['area_id', 'subject_id', 'outcome', 'how_recorded', 'covered_ids', 'exceptions'].map((k) => r[h.indexOf(k)]).join('|')).sort();
};

test('a plain whole-site tick reads no room list before the lock, and the save reads none either @regression', () => {
  const env = env0();
  const c = roomReads(env);
  const r = tap(env, env.types.plain);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(c, { ahead: 0, save: 0 });
});

test('a per-dog tick and a session tick still read the room list before the lock, and the save uses that read', () => {
  ['perDog', 'session'].forEach((k) => {
    const env = env0();
    const c = roomReads(env);
    const r = tap(env, env.types[k], 'sub-test-a|sub-test-b');
    assert.equal(r.ok, true, k + ' ' + JSON.stringify(r));
    assert.equal(c.ahead, 1, k + ' ' + JSON.stringify(c));
    assert.equal(c.save, 0, k + ': read once per save ' + JSON.stringify(c));
  });
});

test('the read ahead is only a speed-up: with none at all every tick saves the same rows, and the save reads the rooms itself', () => {
  ['plain', 'perDog', 'session'].forEach((k) => {
    const a = env0(), b = env0();
    b.ctx.sinkPrefetch_ = () => {};                       // the read ahead guessed "no rooms" (or did nothing)
    const cb = roomReads(b);
    const dogs = k === 'plain' ? '' : 'sub-test-a|sub-test-b';
    const ra = tap(a, a.types[k], dogs), rb = tap(b, b.types[k], dogs);
    assert.equal(ra.ok, rb.ok, k);
    ['saved', 'covered', 'session'].forEach((f) => assert.deepEqual(rb.result[f], ra.result[f], k + ' ' + f));
    assert.deepEqual(JSON.parse(JSON.stringify(rb.result.left_out || null)), JSON.parse(JSON.stringify(ra.result.left_out || null)), k + ' left_out');
    assert.deepEqual(saved(b), saved(a), k + ' rows');
    assert.equal(cb.save, k === 'plain' ? 0 : 1, k + ': the save read the rooms itself ' + JSON.stringify(cb));
  });
});

test('siteMode_ is the one rule: plain is an ordinary add, per_dog and session rows need the rooms', () => {
  const env = env0();
  const types = env.ctx.store_read_('BLD-check_type.csv', true).records;
  const ty = (id) => types.find((x) => x.id === id);
  const day = '2026-11-14';
  assert.equal(env.ctx.siteMode_(ty(env.types.plain), day, 'add_site').rooms, false);
  assert.equal(env.ctx.siteMode_(ty(env.types.perDog), day, 'add_site').rooms, true);
  assert.equal(env.ctx.siteMode_(ty(env.types.session), day, 'add_site').session, true);
  assert.equal(env.ctx.siteMode_(ty(env.types.session), day, 'add_site').rooms, true);
});
