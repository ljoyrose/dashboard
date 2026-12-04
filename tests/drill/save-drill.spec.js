// @drill: the paths that failed live on 3-4 Dec 2026, run against the throwaway TEST copy of the save script with
// made-up data, recording real timings and refusals. Never in the normal run (own Playwright project, DRILL=1 only).
// Results: test-results/drill.json and the console table, sent to OVERSEER and SPEED by hand.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const D = require('./drill-script');

test.describe.configure({ mode: 'serial', timeout: 600_000 });
test.skip(!D.ready(), 'DRILL_URL and DRILL_CODE are not set: nothing to drill');

const london = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const at = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
let T = {};

test.beforeAll(async () => {
  const s = await D.status();
  expect(s.sideEffectFree, 'the test copy answers ?status=1').toBe(true);
  for (const t of ['check_type', 'subject', 'area']) T[t] = await D.read(t);
  // The test copy may refuse reads (its read-permission tables are placeholders): fall back to the fake ids in DRILL_SEED
  // (a JSON file outside the repo: { check_type: [{id, site_scope}], subject: [{id}] }).
  if (process.env.DRILL_SEED) {
    const seed = JSON.parse(fs.readFileSync(process.env.DRILL_SEED, 'utf8'));
    Object.keys(seed).forEach((k) => { if (!(T[k] || []).length) T[k] = seed[k]; });
  }
});

test.afterAll(async () => {
  const s = await D.status().catch(() => ({}));
  const out = { at: new Date().toISOString(), version: s.version, calls: D.results, timings: (s.lastSaveTimings || []).slice(0, 40), refusals: (s.lastRefusals || []).slice(0, 40) };
  fs.mkdirSync(path.join(__dirname, '..', '..', 'test-results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '..', '..', 'test-results', 'drill.json'), JSON.stringify(out, null, 2));
  console.table(D.results.map((r) => ({ what: r.what, ms: r.ms, ok: r.ok, code: r.code, items: r.items, itemsOk: r.itemsOk, itemCodes: (r.itemCodes || []).join(' '), error: r.error })));
});

const perDog = () => (T.check_type || []).find((t) => /per_dog/.test(t.site_scope || '') && String(t.active) !== 'false') || (T.check_type || [])[0];
const dogs = (n) => (T.subject || []).filter((s) => !s.kind || /dog|female|male|puppy|stud/i.test(s.kind + ' ' + (s.species || ''))).slice(0, n);

test('(b) All done today as ONE add_many: 2, 6, 17, 25 and 38 items; every item saved or refused by name @drill', async () => {
  const t = perDog();
  expect(t, 'the test sheets have a check type').toBeTruthy();
  // Fresh dogs for each list while they last (2+6+17 = 25 of 39), so those three time real writes; 25 and 38 then
  // overlap earlier lists and time the duplicate answer. Dog 40 is kept for the correction test.
  let from = 0;
  for (const n of [2, 6, 17, 25, 38]) {
    const day = london();
    const pool = dogs(39), pick = pool.slice(from, from + n).concat(pool.slice(0, Math.max(0, from + n - pool.length)));
    from = (from + n) % pool.length;
    const items = pick.map((d) => ({ request_id: D.rid(), table: 'check_log', fields: { check_type_id: t.id, subject_id: d.id, outcome: 'ok', happened_at: at(), how_recorded: 'tapped' } }));
    const { j, row } = await D.post({ action: 'add_many', request_id: D.rid(), items }, 'all-done add_many ' + items.length + ' (' + day + ')');
    expect(row.error, 'answered as JSON').toBe('');
    expect(j.ok).toBe(true);
    expect(j.result.items.length).toBe(items.length);
  }
});

test('(b2) All done today with a PLAIN DATE happened_at: what the answer says when every item is refused @drill', async () => {
  const t = perDog();
  const items = dogs(6).map((d) => ({ request_id: D.rid(), table: 'check_log', fields: { check_type_id: t.id, subject_id: d.id, outcome: 'ok', happened_at: london(), how_recorded: 'tapped' } }));
  const { j } = await D.post({ action: 'add_many', request_id: D.rid(), items }, 'all-done add_many 6, plain-date happened_at');
  const s = await D.status();
  const logged = (s.lastRefusals || []).filter((r) => items.some((it) => it.request_id === r.request_id)).length;
  // Recorded, not asserted: today the list answers ok:true with every item refused and no refusal logged (live 4 Dec 05:22).
  D.results.push({ what: 'plain-date list: list ok=' + j.ok + ', items refused=' + j.result.items.filter((x) => !x.ok).length + '/6, refusals logged=' + logged, ms: 0 });
});

test('(a) a single add with a plain-date happened_at vs a full timestamp @drill', async () => {
  const t = perDog(), d = dogs(1)[0];
  const plain = await D.post({ action: 'add', request_id: D.rid(), table: 'check_log', fields: { check_type_id: t.id, subject_id: d.id, outcome: 'ok', happened_at: london() } }, 'single add, plain date');
  const full = await D.post({ action: 'add', request_id: D.rid(), table: 'check_log', fields: { check_type_id: t.id, subject_id: d.id, outcome: 'ok', happened_at: at() } }, 'single add, full timestamp');
  expect(plain.row.error + full.row.error).toBe('');
});

test('(d) two corrections of one row at once: one waits or is BUSY, neither loops @drill', async () => {
  const t = perDog(), d = dogs(40)[39];
  const first = await D.post({ action: 'add', request_id: D.rid(), table: 'check_log', fields: { check_type_id: t.id, subject_id: d.id, outcome: 'ok', happened_at: at() } }, 'add before correction');
  const id = first.j && first.j.result && first.j.result.id;
  test.skip(!id, 'the add was refused, so there is nothing to correct');
  const corr = (note) => D.post({ action: 'add', request_id: D.rid(), table: 'check_log', fields: { corrects_id: id, check_type_id: t.id, subject_id: d.id, outcome: 'ok', happened_at: at(), note } }, 'correction ' + note);
  await Promise.all([corr('drill one'), corr('drill two')]);
});
