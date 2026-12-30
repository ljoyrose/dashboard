'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const say = (r) => (r.ok ? r.result.status : r.code);
function world(type) {
  const env = standardEnv({ nowMs: Date.UTC(2026, 10, 25, 12), props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true' } });
  ['check_type', 'check_log'].forEach((k) => env.addFile(env.ctx.TABLES[k].file, fx.headerOnly(Array.from(env.ctx.TABLES[k].columns))));
  const t = save(env, req(env, { code: env.codes.owner, table: 'check_type', fields: Object.assign({ label: 'Pretend', effective_from: '2026-01-01' }, type) }));
  assert.equal(t.ok, true, JSON.stringify(t));
  const log = ({ by, action = 'add', ...o }, min = 1) => { env.nowMs += min * 60000; return save(env, req(env, { code: env.codes[by || 'staff'], table: 'check_log', action, fields: Object.assign({ check_type_id: t.result.id, outcome: 'recorded', happened_at: new Date(env.nowMs).toISOString(), how_recorded: 'typed' }, o) })); };
  return { env, log, notes: () => Array.from(env.ctx.csvRecords_(env.text(env.ctx.TABLES.check_log.file)).records).map((r) => r.note) };
}
function crowd(env, busy) {
  const spec = env.ctx.TABLES.check_log, H = Array.from(spec.columns), f = env.file(spec.file)[0];
  const row = (i, at) => H.map((h) => ({ id: 'clg-old' + i, tenant_id: fx.TENANT, check_type_id: 'cty-old', outcome: 'ok', happened_at: at, taken_at: at, taken_by: 'Hand' })[h] || '');
  f.sheet = [H].concat(Array.from({ length: 6000 }, (_, i) => row(i, new Date(env.nowMs - (busy && i > 1000 ? 60000 : 86400000)).toISOString()))); f.fmt = {}; f.cfmt = {}; f.maxRows = 7000; delete f.content;
}
test('a second note with other words, on the same animal or a second problem, minutes after the first is written; the same words again are a repeat @regression', () => {
  [[{ type_key: 'dog_note', target: 'dog' }, { subject_id: 'sub-test-a' }], [{ type_key: 'report', target: 'optional' }, {}]].forEach(([type, on]) => {
    const w = world(type), go = (note) => say(w.log(Object.assign({ note }, on)));
    assert.deepEqual([go('Pretend one'), go('Pretend one'), go(' pretend  ONE '), go('Pretend two'), go('Pretend two'), go('Pretend three')], ['saved', 'DUPLICATE', 'DUPLICATE', 'saved', 'DUPLICATE', 'saved'], type.type_key);
    assert.deepEqual(w.notes(), ['Pretend one', 'Pretend two', 'Pretend three'], type.type_key);
  });
});
test('a done job, an amount or a concern typed again with other words stays one record, as before @regression', () => {
  const w = world({ type_key: 'job_x', target: 'dog', asks_amount: 'yes', amount_unit: 'kg' }), go = (o) => say(w.log(Object.assign({ subject_id: 'sub-test-a' }, o)));
  assert.deepEqual([go({ outcome: 'ok', amount: '5' }), go({ outcome: 'ok', amount: '6', note: 'Pretend' }), go({ outcome: 'concern', note: 'Pretend one' }), go({ outcome: 'concern', note: 'Pretend two' }), go({ amount: '5', note: 'Pretend one' }), go({ amount: '5', note: 'Pretend two' })], ['saved', 'DUPLICATE', 'saved', 'DUPLICATE', 'saved', 'DUPLICATE']);
});
test('other words from another person are a second record, and the same words from another person are a repeat @regression', () => {
  const w = world({ type_key: 'dog_note', target: 'dog' }), go = (note, by) => say(w.log({ note, by, subject_id: 'sub-test-a' }));
  assert.deepEqual([go('Pretend one', 'staff'), go('Pretend two', 'owner'), go('Pretend two', 'staff')], ['saved', 'saved', 'DUPLICATE']);
});
test('the words are found on a sheet with hundreds of rows inside the window, and no cell more is read for them @regression', () => {
  const run = (busy, off) => {
    const w = world({ type_key: 'dog_note', target: 'dog' }), { env } = w, spec = env.ctx.TABLES.check_log;
    crowd(env, busy);
    if (off) delete spec.dupOther;
    let cells = 0; const tab = env.ctx.store_tab_;
    env.ctx.store_tab_ = (file) => { const sh = tab(file); if (file.getName() !== spec.file) return sh; const get = sh.getRange; sh.getRange = (r, c, nr, nc) => { const g = get(r, c, nr, nc); ['getDisplayValues', 'getValues'].forEach((m) => { const was = g[m]; g[m] = () => { cells += (nr || 1) * (nc || 1); return was(); }; }); return g; }; return sh; };
    const go = (note) => { const r = say(w.log({ note, subject_id: 'sub-test-a' })), n = cells; cells = 0; return [r, n]; };
    return [go('Pretend one'), go('Pretend one'), go('Pretend two')];
  };
  [false, true].forEach((busy) => {
    const now = run(busy), was = run(busy, true);
    assert.deepEqual(now.map((x) => x[0]), ['saved', 'DUPLICATE', 'saved'], 'busy ' + busy);
    assert.deepEqual(was.map((x) => x[0]), ['saved', 'DUPLICATE', 'DUPLICATE'], 'busy ' + busy);
    assert.deepEqual(now.slice(0, 2).map((x) => x[1]), was.slice(0, 2).map((x) => x[1]), 'busy ' + busy);
    assert.ok(now[0][1] > 0);
  });
});
test('one tap that writes a row for each animal: the same words again are a repeat and other words are written, on a quiet and a busy sheet @regression', () => {
  [false, true].forEach((busy) => {
    const w = world({ type_key: 'job_x', target: 'none', site_scope: 'per_dog', not_in_areas: 'none' });
    crowd(w.env, busy);
    const go = (note) => say(w.log({ action: 'add_site', dog_ids: 'sub-test-a', note }));
    assert.deepEqual([go('Pretend one'), go('Pretend one'), go('Pretend two'), go('Pretend two')], ['saved', 'DUPLICATE', 'saved', 'DUPLICATE'], 'busy ' + busy);
  });
});
