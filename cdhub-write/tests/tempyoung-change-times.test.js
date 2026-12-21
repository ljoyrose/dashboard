'use strict';
/**
 * TEMP YOUNG BY CHANGE TIME (8 Dec 2026, overseer; live 1.5.43: the first room reading of the morning took 11.3 s, 5.2 s
 * of it counting the rooms' dogs again from three whole files, because the count was kept only 5 minutes). The count is
 * kept under the change times of occupancy, subject and subject_status: used only when all three match, counted again on
 * any change or when a change time cannot be had. The warm-up counts today ahead of the first save.
 * Invented rows only; a fake Drive whose change time follows each file's content, and a cache that forgets on time.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req } = require('./harness');
const fx = require('./fixtures');

const BAND_H = 'id,tenant_id,band,age_from_days,age_to_days,min_temp,max_temp,area_id,from_date,to_date';
const MIN = 60000;
const NOW = Date.UTC(2026, 9, 15, 6, 0, 0);   // 07:00 in London: every reading below is on the same London day
const DOGS = ['BLD-occupancy.csv', 'BLD-subject.csv', 'BLD-subject_status.csv'];
const JUDGE = ['BLD-temperature_band.csv'].concat(DOGS);

function envT(o = {}) {
  const env = standardEnv({ nowMs: NOW, props: Object.assign({ MODE_area_reading: 'direct', RECORD_EDIT_ON: 'true' }, o.props || {}) });
  env.addFile('BLD-temperature_band.csv', [BAND_H,
    `tb-adult,${fx.TENANT},Four weeks and over,29,,10,26,,2026-01-01,`,
    `tb-pup,${fx.TENANT},Under 4 weeks,0,28,26,28,,2026-01-01,`].join('\r\n') + '\r\n');
  // a puppy born 1 Oct 2026 in T3.1 since that day
  const s = env.file('BLD-subject.csv')[0];
  s.content = s.content.replace(/\r\n$/, '') + `\r\nsub-test-p,${fx.TENANT},Test P,2026-10-01,Female,900000000000989\r\n`;
  const occ = env.file('BLD-occupancy.csv')[0];
  occ.content = occ.content.replace(/\r\n$/, '') + `\r\nocc-p1,${fx.TENANT},sub-test-p,area-t3-1,,2026-10-01,,,\r\n`;
  // the real cache forgets a key when its life has passed; the harness cache never does
  const born = {}, life = {}, real = env.ctx.CacheService.getScriptCache;
  const alive = (k) => !(k in life) || env.nowMs - born[k] < life[k] * 1000;
  env.ctx.CacheService.getScriptCache = () => { const c = real(); return Object.assign({}, c, {
    get: (k) => (alive(k) ? c.get(k) : null),
    getAll: (ks) => { const r = c.getAll(ks); Object.keys(r).forEach((k) => { if (!alive(k)) delete r[k]; }); return r; },
    put: (k, v, t) => { born[k] = env.nowMs; life[k] = t || 600; return c.put(k, v, t); },
    putAll: (m, t) => { Object.keys(m).forEach((k) => { born[k] = env.nowMs; life[k] = t || 600; }); return c.putAll(m, t); }
  }); };
  return env;
}
/** Whole-file reads of the three files the rooms' dogs are counted from. */
function dogReads(env) {
  const c = { n: 0 }, read = env.ctx.store_read_;
  env.ctx.store_read_ = (t, m) => { if (DOGS.indexOf(t) >= 0) c.n++; return read(t, m); };
  return c;
}
let slot = 0;
const post = (env, body) => JSON.parse(env.ctx.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());
function reading(env, area, f) {
  slot++;   // one reading per room per slot: each in its own period, all on the London day of NOW
  const start = '2026-10-15T0' + (slot % 6) + ':00:00Z';
  // through doPost, as a phone sends it: the read ahead and the save share one request's change times (LKAT_)
  const r = post(env, req(env, { fields: Object.assign({ area_id: area, min_c: '11', max_c: '14', spot_c: '27', period_start: start }, f || {}) }));
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}
const judged = (env, id) => {
  const [h, ...rs] = env.ctx.csvParse_(env.file('BLD-area_reading.csv')[0].content).filter((r) => !(r.length === 1 && r[0] === ''));
  const row = rs.map((r) => Object.fromEntries(h.map((c, i) => [c, r[i] || '']))).filter((x) => x.id === id)[0];
  return row.applied_limit_id;
};

test('a room reading 6 minutes after the last does not read the dogs again when nothing changed @regression', () => {
  const env = envT();
  reading(env, 'area-t2');
  const c = dogReads(env);
  env.nowMs += 6 * MIN;
  reading(env, 'area-t3-1');
  assert.equal(c.n, 0, 'the kept count is still good: the three files are unchanged');
});

// 1.5.100 (17 Dec 2026, the owner said yes): change times are shared 10 minutes, so a hand edit in the sheet may take up
// to 10 minutes to be seen; app saves at once (change-times-10min.test.js).
const SHARE = 10 * MIN;
test('a dog\'s date of birth changed by hand is used on a reading within 10 minutes', () => {
  const env = envT();
  const a = reading(env, 'area-t3-1');
  assert.equal(judged(env, a.result.id), 'tb-pup');
  const s = env.file('BLD-subject.csv')[0];
  s.content = s.content.replace('sub-test-p,' + fx.TENANT + ',Test P,2026-10-01', 'sub-test-p,' + fx.TENANT + ',Test P,2026-01-01');
  env.nowMs += SHARE;
  const b = reading(env, 'area-t3-1');
  assert.equal(judged(env, b.result.id), 'tb-adult', 'the puppy is now an adult: the adult row applies');
});

test('a status or a room changed by hand is seen on a reading within 10 minutes', () => {
  ['BLD-subject_status.csv', 'BLD-occupancy.csv'].forEach((title) => {
    const env = envT();
    const a = reading(env, 'area-t3-1');
    assert.equal(judged(env, a.result.id), 'tb-pup');
    if (title === 'BLD-subject_status.csv') {
      const st = env.file(title)[0];
      st.content = st.content.replace(/\r\n$/, '') + `\r\nsst-test-p,${fx.TENANT},sub-test-p,Sold,2026-10-02,,,,,\r\n`;
    } else {
      const occ = env.file(title)[0];
      occ.content = occ.content.replace(`occ-p1,${fx.TENANT},sub-test-p,area-t3-1,`, `occ-p1,${fx.TENANT},sub-test-p,area-t1,`);
    }
    env.nowMs += SHARE;
    const b = reading(env, 'area-t3-1');
    assert.equal(judged(env, b.result.id), 'tb-adult', title + ': no puppy in the room any more');
  });
});

test('when a change time cannot be had the dogs are counted again, never the kept count', () => {
  const env = envT();
  reading(env, 'area-t2');
  const c = dogReads(env);
  const find = env.ctx.store_findOne_;
  env.ctx.DriveApp.searchFiles = () => { throw new Error('pretend Drive search failure'); };
  env.ctx.store_findOne_ = (t) => {
    const f = find(t);
    if (!f || t !== 'BLD-subject.csv') return f;
    const g = Object.create(f); g.getLastUpdated = () => { throw new Error('pretend Drive failure'); };
    g.getId = () => f.getId(); g.getName = () => f.getName();
    return g;
  };
  env.nowMs += SHARE;
  reading(env, 'area-t3-1');
  assert.ok(c.n >= 1, 'counted again: ' + c.n);
});

test('the warm-up counts today ahead of the first reading, which then reads no dogs', () => {
  const env = envT();
  const w = env.ctx.adminSaveWarmup();
  assert.equal(w.young, 1, JSON.stringify(w));
  assert.equal(typeof w.young_ms, 'number');
  const c = dogReads(env);
  env.nowMs += 3 * 60 * MIN;
  reading(env, 'area-t3-1');
  assert.equal(c.n, 0);
});

test('a room move in or out, or a dog\'s status, clears today\'s count; other tables leave it', () => {
  const env = envT();
  ['occupancy', 'occupancy_out', 'subject_status'].forEach((t) => assert.equal(env.ctx.tempYoungTouched_(t), true, t));
  ['area_reading', 'check_log', 'nonexistent'].forEach((t) => assert.equal(env.ctx.tempYoungTouched_(t), false, t));
});

test('a room reading asks Drive for change times in one search, and no file on its own', () => {
  const env = envT();
  reading(env, 'area-t2');
  const c = { searches: 0, one: {} }, search = env.ctx.DriveApp.searchFiles, find = env.ctx.store_findOne_;
  env.ctx.DriveApp.searchFiles = (q) => { c.searches++; return search(q); };
  env.ctx.store_findOne_ = (t) => {
    const f = find(t); if (!f) return f;
    const g = Object.create(f); g.getLastUpdated = () => { if (JUDGE.indexOf(t) >= 0) c.one[t] = (c.one[t] || 0) + 1; return f.getLastUpdated(); };
    g.getId = () => f.getId(); g.getName = () => f.getName();
    return g;
  };
  env.nowMs += 11 * MIN;
  reading(env, 'area-t3-1');
  assert.ok(c.searches <= 1, 'one search: ' + c.searches);
  assert.deepEqual(c.one, {}, 'no band or dog file asked on its own');
});

// MOVED WHILE WAITING (1.5.68, overseer; live 1.5.66 09:41:28: a room reading came 2 s after a room move and waited
// 1.4 s for the lock). A room move saved after a reading's read-ahead and before its lock must be seen by that reading.
/** The next save's lock opens only after a row is added to a file by this script's way of writing (its write mark set). */
function saveDuringWait(env, title, row) {
  const wl = env.ctx.withLock_; let done = false;
  env.ctx.withLock_ = (fn) => {
    if (!done) {
      done = true;
      const save = env.ctx.READ_ONCE_, memo = env.ctx.CMEMO_, at = env.ctx.LKAT_;
      env.ctx.READ_ONCE_ = null; env.ctx.CMEMO_ = null; env.ctx.LKAT_ = null;   // the other save is another request
      env.ctx.store_lookupForget_(title);
      const f = env.file(title)[0]; f.content = f.content.replace(/\r\n$/, '') + '\r\n' + row + '\r\n';
      env.ctx.READ_ONCE_ = save; env.ctx.CMEMO_ = memo; env.ctx.LKAT_ = at;
    }
    return wl(fn);
  };
}
test('a room move saved while a reading waits for the lock is used for that reading @regression', () => {
  const env = envT();
  const a = reading(env, 'area-t2');
  assert.equal(judged(env, a.result.id), 'tb-adult', 'no puppy in area-t2 yet');
  env.nowMs += 1 * MIN;
  saveDuringWait(env, 'BLD-occupancy.csv', `occ-p2,${fx.TENANT},sub-test-p,area-t2,,2026-10-15,,,`);
  const c = dogReads(env);
  const b = reading(env, 'area-t2');
  assert.equal(judged(env, b.result.id), 'tb-pup', 'the puppy moved in before this reading took the lock');
  assert.ok(c.n >= 1, 'the dogs were counted again inside the lock');
  env.nowMs += 1 * MIN;
  const d = reading(env, 'area-t2');
  assert.equal(judged(env, d.result.id), 'tb-pup', 'and on the next reading');
});
test('no move while waiting: the marks ride the lock\'s resend check (no extra cache trip) and nothing is counted again', () => {
  const env = envT();
  reading(env, 'area-t2');
  env.nowMs += 6 * MIN;
  const c = dogReads(env), trips = { get: 0, getAll: 0, carried: 0 }, real = env.ctx.CacheService.getScriptCache;
  env.ctx.CacheService.getScriptCache = () => { const k = real(); return Object.assign({}, k, {
    get: (x) => { trips.get++; return k.get(x); },
    getAll: (xs) => { trips.getAll++; if (xs.some((x) => /^rid:/.test(x)) && xs.indexOf('lkgen:BLD-occupancy.csv') >= 0) trips.carried++; return k.getAll(xs); }
  }); };
  const b = reading(env, 'area-t3-1');
  assert.equal(c.n, 0);
  assert.equal(b.result.timing.young_recount, undefined);
  assert.equal(b.result.timing.in_young_marks, undefined, 'no trip of its own');
  assert.equal(trips.carried, 1, 'the resend check inside the lock carries the three marks');
});
test('one list that moves a dog and then records a reading judges the reading on the room after the move', () => {
  const env = envT({ props: { TABLE_ON_occupancy: 'true' } });
  reading(env, 'area-t2');   // the count is kept: no puppy in area-t2
  env.nowMs += 1 * MIN;
  const r = post(env, { v: 1, request_id: 'many-move-0001', code: env.codes.owner, action: 'add_many', items: [
    { request_id: 'many-move-0001-a', table: 'occupancy', fields: { subject_id: 'sub-test-p', area_id: 'area-t2' } },
    { request_id: 'many-move-0001-b', table: 'area_reading', fields: { area_id: 'area-t2', min_c: '11', max_c: '14', spot_c: '27', period_start: '2026-10-15T05:30:00Z' } }] });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(r.result.items.every((x) => x.ok), JSON.stringify(r.result.items));
  assert.equal(judged(env, r.result.items[1].result.id), 'tb-pup', 'the move is above the reading in the records');
});

// WRITE MARKS ON KEPT COPIES (1.5.69, overseer; TEST 10 Dec 2026: Drive kept the first room move's change time for 32 s
// after a second move's row was in the sheet). A reading that read the rooms just before a move, and put its count back
// after the move cleared it, must not leave that count for the next reading when Drive's change time has not moved.
const SAVE_GLOBALS = ['READ_ONCE_', 'PROP_MEMO_', 'CMEMO_', 'CMEMO_LATER_', 'LKAT_', 'PARSED_', 'TEMP_YOUNG_GEN_',
  'TEMP_YOUNG_FRESH_', 'TEMP_YOUNG_SEEN_', 'WROTE_', 'LOCK_PUTS_', 'SAVE_TIMING_'];
/** Another phone's save, run while this one is part-way: its own request state, then this one's back. */
function asOtherRequest(env, fn) {
  const kept = {}; SAVE_GLOBALS.forEach((k) => { if (k in env.ctx) { kept[k] = env.ctx[k]; env.ctx[k] = null; } });
  try { return fn(); } finally { Object.keys(kept).forEach((k) => { env.ctx[k] = kept[k]; }); }
}
test('a count read before a room move and kept after it is not used by the next reading when Drive\'s change time did not move @regression', () => {
  const env = envT({ props: { TABLE_ON_occupancy: 'true' } });
  reading(env, 'area-t2');   // no puppy in area-t2: adult
  const occ = env.file('BLD-occupancy.csv')[0];
  occ.frozenAt = env.ctx.DriveApp.getFileById(occ.id).getLastUpdated().getTime();   // Drive's change time stays put
  env.cache['tempyoung:2026-10-15'] && delete env.cache['tempyoung:2026-10-15'];   // the reading below counts afresh
  env.nowMs += 1 * MIN;
  // the reading reads the rooms; straight after, another phone's room move is saved (puppy into area-t2 today)
  const read = env.ctx.store_read_; let moved = false;
  env.ctx.store_read_ = (t, m) => {
    const r = read(t, m);
    if (t === 'BLD-occupancy.csv' && !moved) {
      moved = true;
      asOtherRequest(env, () => {
        const mv = post(env, req(env, { code: env.codes.owner, table: 'occupancy', fields: { subject_id: 'sub-test-p', area_id: 'area-t2' } }));
        assert.equal(mv.ok, true, JSON.stringify(mv));
      });
    }
    return r;
  };
  const b = reading(env, 'area-t2');
  env.ctx.store_read_ = read;
  assert.equal(judged(env, b.result.id), 'tb-pup', 'this reading saw the move inside the lock (1.5.68)');
  env.nowMs += 1 * MIN;
  const c = reading(env, 'area-t2');
  assert.equal(judged(env, c.result.id), 'tb-pup', 'the next reading does not use the count made before the move');
});
