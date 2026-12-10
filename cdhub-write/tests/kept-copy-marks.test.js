'use strict';
/**
 * WRITE MARKS ON KEPT COPIES (1.5.69, overseer; TEST 10 Dec 2026: two room moves 19 s apart, the second row in the sheet,
 * and Drive's change time still showed the first move 32 s later). A whole-records copy ('small:') read before a write
 * and put back after it must not be used while Drive's change time has not moved. Invented rows only.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv } = require('./harness');

const TITLE = 'BLD-check_setting.csv';   // a settings file whose mark is in the opening trip (SMALL_MARK_TITLES_)
const H = 'id,tenant_id,value\r\n';
const SAVE_GLOBALS = ['READ_ONCE_', 'CMEMO_', 'CMEMO_LATER_', 'LKAT_', 'PARSED_', 'WROTE_', 'LOCK_PUTS_'];

function envS() {
  const env = standardEnv({});
  if (!env.file(TITLE).length) env.addFile(TITLE, H);
  const f = env.file(TITLE)[0];
  f.content = H + 'set-1,t,old\r\n';
  f.frozenAt = Date.UTC(2026, 11, 10, 11, 0, 46);   // Drive's change time does not move for the writes below
  return { env, f };
}
/** One request: opening cache trip, the work, closing trip (as doPost does). */
function asRequest(env, fn) {
  const kept = {}; SAVE_GLOBALS.forEach((k) => { kept[k] = env.ctx[k]; env.ctx[k] = null; });
  env.ctx.READ_ONCE_ = {};
  env.ctx.store_cacheStart_();
  try { return fn(); } finally { env.ctx.store_cacheEnd_(); Object.keys(kept).forEach((k) => { env.ctx[k] = kept[k]; }); }
}
/** A write by this script to the file, the way every save writes: inside the lock, mark before and after. */
function write(env, f, value, between) {
  return asRequest(env, () => env.ctx.withLock_(() => {
    env.ctx.store_lookupForget_(TITLE);
    if (between) between();
    f.content = H + 'set-1,t,' + value + '\r\n';
  }));
}
const readValue = (env) => asRequest(env, () => env.ctx.store_readSmall_(TITLE, 21600).records[0].value);

test('a copy read before a write and put back after it is not used when Drive\'s change time did not move @regression', () => {
  const { env, f } = envS();
  assert.equal(readValue(env), 'old');
  // a save reads the rows, another save writes 'new' (clearing the copy), then the first save puts its copy back
  const read = env.ctx.store_read_; let once = false;
  env.ctx.store_read_ = (t, m) => { const r = read(t, m); if (t === TITLE && !once) { once = true; write(env, f, 'new'); } return r; };
  delete env.cache['small:' + f.id];
  assert.equal(readValue(env), 'old', 'that save read before the write');
  env.ctx.store_read_ = read;
  assert.equal(readValue(env), 'new', 'the next save reads the file again');
});

test('a save whose opening trip lands between the before-write mark and the row landing does not leave its copy for the next save @regression', () => {
  const { env, f } = envS();
  assert.equal(readValue(env), 'old');
  // the writer has set its before-write mark; a whole other save runs now and keeps a copy of the rows as they still are
  write(env, f, 'new', () => { delete env.cache['small:' + f.id]; assert.equal(readValue(env), 'old'); });
  assert.equal(readValue(env), 'new', 'the after-write mark makes that copy stale');
});

test('no write: the copy is used, and its mark costs no cache trip of its own in a save', () => {
  const { env } = envS();
  assert.equal(readValue(env), 'old');
  const before = env.cacheCalls ? Object.assign({}, env.cacheCalls) : null;
  const seen = asRequest(env, () => { const r = env.ctx.store_readSmall_(TITLE, 21600); return r; });
  assert.equal(seen.cached, true);
  if (before) assert.ok(env.cacheCalls.get - before.get <= 1, 'the copy itself, nothing for the mark beyond the opening trip');
});
