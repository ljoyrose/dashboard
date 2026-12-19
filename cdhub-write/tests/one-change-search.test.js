'use strict';
// ONE CHANGE-TIME SEARCH (7 Dec 2026, overseer; live 1.5.37: in_updated 0.9-1.8 s on every check save, about 0.4 s the one
// search for the lookup lists and the rest asking each settings sheet on its own once its 10-minute trust had run out).
// The settings sheets and the save's lookup lists are asked in one Drive search. Same freshness: a sheet or list edited by
// hand is still read again on the next save once its trust has run out. Invented records only.
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');
const fx = require('./fixtures');

const TYPE_H = ['id', 'tenant_id', 'type_key', 'label', 'target', 'asks_item', 'item_label', 'asks_amount', 'amount_unit', 'note_label', 'note_required', 'asks_outcome', 'frequency', 'active', 'effective_from', 'source', 'note', 'set_at', 'set_by', 'every_days', 'group', 'includes', 'sop', 'evidence', 'site_scope', 'not_in_areas', 'only_in_areas', 'item_kind', 'only_groups', 'adults_only', 'due_soon_days'];
const LOG_H = ['id', 'tenant_id', 'check_type_id', 'area_id', 'subject_id', 'item', 'amount', 'outcome', 'happened_at', 'note', 'taken_at', 'taken_by', 'corrects_id', 'photo', 'how_recorded', 'litter_id', 'note_for_id', 'item_id', 'time_given', 'grant_id', 'counts_due', 'covered_ids', 'exceptions'];
const SET_H = ['id', 'tenant_id', 'type_key', 'record_as', 'every_days', 'frequency', 'site_scope', 'session_row', 'from_date', 'to_date', 'source', 'set_by', 'set_at'];
const MIN = 60000;
// 1.5.100 (17 Dec 2026, the owner said yes): change times are shared 10 minutes, so a hand edit in the sheet may take up
// to 10 minutes to be seen; app saves at once (change-times-10min.test.js).
const SHARE = 10 * MIN;

function env0() {
  const env = standardEnv({ props: { TABLE_ON_check_type: 'true', TABLE_ON_check_log: 'true', TABLE_ON_check_setting: 'true' } });
  const t = env.props.TENANT_ID;
  const row = (o) => TYPE_H.map((h) => o[h] || '').join(',');
  env.addFile('BLD-check_type.csv', [TYPE_H.join(','),
    row({ id: 'cty-bins-1', tenant_id: t, type_key: 'bins', label: 'Bins', target: 'none', active: 'true', effective_from: '2026-01-01', source: 'test' }),
    row({ id: 'cty-room-1', tenant_id: t, type_key: 'room_wipe', label: 'Room wipe', target: 'area', active: 'true', effective_from: '2026-01-01', source: 'test' })].join('\r\n') + '\r\n');
  env.addFile('BLD-check_log.csv', fx.headerOnly(LOG_H));
  env.addFile('BLD-check_setting.csv', fx.headerOnly(SET_H));
  // the real cache forgets a key when its life has passed; the harness cache never does
  const born = {}, life = {}, real = env.ctx.CacheService.getScriptCache;
  const alive = (k) => !(k in life) || env.nowMs - born[k] < life[k] * 1000;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, {
    get: (k) => (alive(k) ? c.get(k) : null),
    getAll: (ks) => { const o = c.getAll(ks); Object.keys(o).forEach((k) => { if (!alive(k)) delete o[k]; }); return o; },
    put: (k, v, s) => { born[k] = env.nowMs; life[k] = s || 600; return c.put(k, v, s); },
    putAll: (o, s) => { Object.keys(o).forEach((k) => { born[k] = env.nowMs; life[k] = s || 600; }); return c.putAll(o, s); }
  }); };
  return env;
}
/** Drive calls for change times: searches, and files asked one by one (by title). */
function driveProbe(env) {
  const c = { searches: 0, one: {} };
  const find = env.ctx.store_findOne_, search = env.ctx.DriveApp.searchFiles;
  env.ctx.DriveApp.searchFiles = (q) => { c.searches++; return search(q); };
  env.ctx.store_findOne_ = (title) => {
    const f = find(title); if (!f) return f;
    const g = Object.create(f);
    g.getLastUpdated = () => { c.one[title] = (c.one[title] || 0) + 1; return f.getLastUpdated(); };
    g.getId = () => f.getId(); g.getName = () => f.getName();
    return g;
  };
  c.reset = () => { c.searches = 0; c.one = {}; };
  return c;
}
let n = 0;
const tick = (env, fields) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(req(env, { table: 'check_log', action: 'add', fields: Object.assign({ check_type_id: 'cty-bins-1', outcome: 'ok', item: 'i' + (n++) }, fields || {}) })) } }).getContent());

test('after the 10-minute trust a check save asks Drive for every change time in one search, not sheet by sheet @regression', () => {
  const env = env0();
  const d = driveProbe(env);
  assert.equal(tick(env).ok, true);
  [11, 1, 1].forEach((m) => {
    env.nowMs += m * MIN; d.reset();
    const r = tick(env);
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.deepEqual(d.one, {}, 'no sheet asked on its own: ' + JSON.stringify(d.one));
    assert.ok(d.searches <= 1, 'one search: ' + d.searches);
  });
});

test('a check setting edited by hand is used on the next save once the trust has run out', () => {
  const env = env0();
  assert.equal(tick(env).ok, true);
  const s = env.file('BLD-check_setting.csv')[0];
  s.content += ['set-test-1', env.props.TENANT_ID, 'bins', 'print', '', '', '', '', '2026-01-01', '', 'test', 'owner', '2026-01-01'].join(',') + '\r\n';
  env.nowMs += 11 * MIN;
  const r = tick(env);
  assert.equal(r.ok, false, 'print sheet only is now refused');
  assert.match(JSON.stringify(r), /Print sheet only/);
});

test('a lookup list edited by hand is read again: a removed room is refused within 10 minutes', () => {
  const env = env0();
  assert.equal(tick(env, { check_type_id: 'cty-room-1', area_id: 'area-t1' }).ok, true);
  const a = env.file('BLD-area.csv')[0];
  a.content = a.content.split('\r\n').filter((l) => l.indexOf('area-t1,') !== 0).join('\r\n');
  env.nowMs += SHARE;   // inside the settings trust: the room list is asked again once the shared change time runs out
  const r = tick(env, { check_type_id: 'cty-room-1', area_id: 'area-t1' });
  assert.equal(r.ok, false, JSON.stringify(r));
  assert.match(JSON.stringify(r.fields || r), /area/);
});

test('if the one search fails each file is asked on its own and the save still sees an edit', () => {
  const env = env0();
  assert.equal(tick(env).ok, true);
  env.ctx.DriveApp.searchFiles = () => { throw new Error('pretend Drive search failure'); };
  const s = env.file('BLD-check_setting.csv')[0];
  s.content += ['set-test-2', env.props.TENANT_ID, 'bins', 'print', '', '', '', '', '2026-01-01', '', 'test', 'owner', '2026-01-01'].join(',') + '\r\n';
  env.nowMs += 11 * MIN;
  const r = tick(env);
  assert.equal(r.ok, false);
  assert.match(JSON.stringify(r), /Print sheet only/);
});

// TRUST RENEWED ON A CHECK (settings only): a check that finds a settings sheet unchanged trusts it 10 more minutes.
const printRow = (env, id) => ['set-' + id, env.props.TENANT_ID, 'bins', 'print', '', '', '', '', '2026-01-01', '', 'test', 'owner', '2026-01-01'].join(',') + '\r\n';
test('a check setting edited by hand is always used within 10 minutes of the edit, whatever the save pattern', () => {
  [3, 10, 11, 12, 17, 23, 31].forEach((editAt) => {
    const env = env0();
    let first = null;
    for (let m = 0; m <= 45; m++) {
      if (m === editAt) env.file('BLD-check_setting.csv')[0].content += printRow(env, 'e' + editAt);
      const r = tick(env);
      if (m >= editAt && r.ok === false && /Print sheet only/.test(JSON.stringify(r))) { first = m; break; }
      if (m < editAt) assert.equal(r.ok, true, 'minute ' + m);
      env.nowMs += MIN;
    }
    assert.ok(first !== null && first - editAt <= 10, 'edit at ' + editAt + ' first used at ' + first);
  });
});
test('a lookup list is never trusted: a room removed by hand is refused within 10 minutes, even right after a settings check', () => {
  const env = env0();
  assert.equal(tick(env, { check_type_id: 'cty-room-1', area_id: 'area-t1' }).ok, true);
  env.nowMs += 11 * MIN;
  assert.equal(tick(env, { check_type_id: 'cty-room-1', area_id: 'area-t2' }).ok, true);   // the settings check renews their trust
  const a = env.file('BLD-area.csv')[0];
  a.content = a.content.split('\r\n').filter((l) => l.indexOf('area-t1,') !== 0).join('\r\n');
  env.nowMs += SHARE;
  assert.equal(tick(env, { check_type_id: 'cty-room-1', area_id: 'area-t1' }).ok, false);
});
test('a stale unchanged answer never extends the trust: Drive late to report an edit, the edit is used within 10 minutes of its report', () => {
  const env = env0();
  assert.equal(tick(env).ok, true);
  const f = env.file('BLD-check_setting.csv')[0];
  const frozen = new Date(Date.now());                       // Drive keeps reporting the old change time (late)
  const real = env.ctx.DriveApp.searchFiles;
  let late = false;
  env.ctx.DriveApp.searchFiles = (q) => { const it = real(q); if (!late) return it; return { hasNext: () => it.hasNext(), next: () => { const x = it.next(); if (x.getName() !== f.title) return x; const g = Object.create(x); g.getLastUpdated = () => frozen; g.getId = () => x.getId(); g.getName = () => x.getName(); return g; } }; };
  env.nowMs += 9 * MIN; assert.equal(tick(env).ok, true);    // the kept copy's change time is now known to the probe
  const id = f.id, t0 = JSON.parse(env.cache['small:' + id]).t;
  f.content += printRow(env, 'late'); late = true;
  frozen.setTime(Number(JSON.parse(env.cache['small:' + id]).at));
  [2, 1, 1, 5].forEach((m) => { env.nowMs += m * MIN; tick(env); assert.equal(JSON.parse(env.cache['small:' + id] || '{}').t || t0, t0, 'no renewal while Drive is late'); });
  late = false;                                              // Drive reports the edit
  env.nowMs += SHARE;
  const r = tick(env);
  assert.equal(r.ok, false, 'used once the shared change time has run out');
});

test('a settings check that finds a sheet unchanged does not renew its trust, nor does the warm-up', () => {
  const env = env0();
  assert.equal(tick(env).ok, true);
  const id = env.file('BLD-check_setting.csv')[0].id;
  const t0 = JSON.parse(env.cache['small:' + id]).t;
  env.nowMs += 11 * MIN;
  assert.equal(tick(env).ok, true);                                   // checked: unchanged
  assert.equal(JSON.parse(env.cache['small:' + id]).t, t0, 'a save check does not renew');
  env.nowMs += 30 * MIN;
  const w = env.ctx.adminSaveWarmup();
  assert.ok(w.kept >= 1, JSON.stringify(w));
  assert.equal(JSON.parse(env.cache['small:' + id]).t, t0, 'the warm-up does not renew');
});

test('a check setting edited by hand is used within 10 minutes, inside the trust window @regression', () => {
  const env = env0();
  assert.equal(tick(env).ok, true);
  env.nowMs += 1 * MIN;
  env.file('BLD-check_setting.csv')[0].content += printRow(env, 'next');
  env.nowMs += SHARE;
  const r = tick(env);
  assert.equal(r.ok, false, 'refused once the shared time has run out: ' + JSON.stringify(r));
  assert.match(JSON.stringify(r), /Print sheet only/);
});

test('Drive calls per check save stay pinned: no sheet asked on its own, and one search only once the 10-minute share has run out (saves at 1, 2, 11, 12, 17 and 31 minutes)', () => {
  const env = env0();
  const d = driveProbe(env);
  assert.equal(tick(env).ok, true);
  [[1, 0], [1, 0], [9, 1], [1, 0], [5, 0], [14, 1]].forEach(([m, want]) => {   // saves at minutes 1, 2, 11, 12, 17 and 31
    env.nowMs += m * MIN; d.reset();
    assert.equal(tick(env).ok, true);
    assert.deepEqual(d.one, {}, JSON.stringify(d.one));
    assert.equal(d.searches, want, 'searches at +' + m + ' min');
  });
});
