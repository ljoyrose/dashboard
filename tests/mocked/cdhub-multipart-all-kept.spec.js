// THE REST KEPT TOO (17 Dec 2026, overseer save audit H6; the owner: nothing lost silently). A save of several parts (a
// job for several dogs, a SOP Checked) stopped at the first part kept for no signal: the other parts never
// reached the outbox and were gone after a reload. Now the parts after it are kept as well, and the line says how many.
// A refused part still stops the rest; a demo save keeps nothing; switched-off parts are held and the line says so. A litter move is never queued. Invented rows; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

async function open(page, guard, answer) {
  await HUBS.cdhub.open(page, guard);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (answer === 'none') return route.abort('failed');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'INVALID', message: 'Some fields need fixing.', fields: { outcome: 'Choose one.' } }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.removeItem('cdhub.outbox'); }, SINK);
  return sent;
}
const PLANS = [1, 2, 3].map((n) => ({ action: 'add', fields: { check_type_id: 'cty-test-1', subject_id: 'sub-test-' + n, outcome: 'ok', happened_at: '2026-12-17T09:00:00Z' } }));
const box = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.body.fields.subject_id));

test('a job for three dogs with no signal keeps all three parts on this device, not just the first @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/);   // no signal, on purpose
  await open(page, guard, 'none');
  const r = await page.evaluate((p) => sendPlans('test:h6', p, null), PLANS);
  expect(r.ok).toBe(false);
  expect(r.kept).toHaveLength(3);
  expect((await box(page)).sort()).toEqual(['sub-test-1', 'sub-test-2', 'sub-test-3']);
  expect(r.message).toContain('3 of 3 parts kept here');
});

test('a refused first part still stops the rest: nothing else is kept or sent @live', async ({ page, guard }) => {
  const sent = await open(page, guard, 'refuse');
  const r = await page.evaluate((p) => sendPlans('test:h6r', p, null), PLANS);
  expect(r.ok).toBe(false);
  expect(sent.filter((b) => b.table === 'check_log')).toHaveLength(1);
  expect(await box(page)).toEqual([]);
});

test('the parts kept after one is kept each have their own request id, the same ones the save remembers @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/);
  await open(page, guard, 'none');
  const r = await page.evaluate((p) => sendPlans('test:h6b', p, null), PLANS);
  const ids = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.id));
  expect(new Set(ids).size).toBe(3);
  expect(ids.sort()).toEqual(r.kept.slice().sort());
});

test('moving a litter again after a kept move goes past the dogs already moved, not stopping at the first @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => LOAD.later === 'ok');
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const dup = b.fields && b.fields.subject_id === 'sub-lit-a';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dup ? { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.' } : { ok: true, result: { status: 'saved', id: 'occ-' + sent.length } }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const area = await page.evaluate(() => (CD.areas || [])[0] && CD.areas[0].id);
  await page.evaluate(([a]) => {
    const born = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    CD.litters = (CD.litters || []).concat([{ id: 'lit-test-1', dam_subject_id: '' }]);
    ['sub-lit-a', 'sub-lit-b'].forEach((id) => { const d = { id, birthLitter: 'lit-test-1', dob: born, off: false, area_id: '' }; CD.dogs.push(d); CD._byId[id] = d; });
  }, [area]);
  await page.evaluate(async ([a]) => { await roundAddLitter(a, 'lit-test-1', document.createElement('span')); }, [area]);
  expect(sent.filter((b) => b.table === 'occupancy').map((b) => b.fields.subject_id)).toEqual(['sub-lit-a', 'sub-lit-b']);
});

test('a whole litter move is sent for the dam and every pup when the second batch of records lands between two saves @regression', async ({ page, guard }) => {
  const w = guard.world, born = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,birth_litter_id', ['sub-dam,t,Pretend Dam,Female,2021-01-01,Breeding Female,', `sub-pa,t,Pretend Pup A,Male,${born},Puppy,lit-1`, `sub-pb,t,Pretend Pup B,Male,${born},Puppy,lit-1`]));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-dam,Active', 's2,t,sub-pa,Active', 's3,t,sub-pb,Active']));
  put(w, 'BLD-litter.csv', csv('id,tenant_id,dam_subject_id,whelped_on', [`lit-1,t,sub-dam,${born}`]));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,moved_in,moved_out', []));
  put(w, 'BLD-clinical_note.csv', csv('id,subject_id', []));
  const slow = w.files.find((f) => f.name === 'BLD-clinical_note.csv' && !f.trashed);
  let land; const held = new Promise((r) => { land = r; });
  await page.route((u) => u.href.includes(slow.id), async (route) => { await held; await route.fallback(); });
  await HUBS.cdhub.open(page, guard);
  const sent = [], states = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.table === 'occupancy') {
      sent.push(b.fields.subject_id);
      if (sent.length === 1) {
        states.push(await page.evaluate(() => LOAD.later));
        land();
        await page.waitForFunction(() => LOAD.later === 'ok');
        states.push('landed');
      }
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'occ-' + sent.length } }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => roundAddLitter(CD.areas[0].id, 'lit-1', document.createElement('span')));
  expect(states).toEqual(['wait', 'landed']);
  expect(sent).toEqual(['sub-dam', 'sub-pa', 'sub-pb']);
});

test('a save of several parts with its table switched off says the parts are held until switched on, not sent when they can @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, 'none');
  await page.evaluate(() => { SINK_TABLES.learned.check_log = Date.now(); });
  const r = await page.evaluate((p) => sendPlans('test:h6off', p, null), PLANS);
  expect(sent.filter((b) => b.table === 'check_log')).toHaveLength(0);
  const held = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').filter((x) => x.held === 'off').length);
  expect(held).toBe(3);
  expect(r.message).toContain('3 held until switched on');
  expect(r.message).not.toContain('each sent when it can');
});

test('the code that keeps the rest loads on first use and is kept at install, so it works with no signal @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);   // read from the site the page came from, so on the live run it checks the live files
  const [sw, hub] = await page.evaluate(() => Promise.all(['../sw.js', 'index.html'].map((u) => fetch(u, { cache: 'no-store' }).then((r) => r.text()))));
  expect(sw).toContain("'cdhub/keep-rest.js'");
  expect(hub).not.toContain('function sinkKeepRest');
});
