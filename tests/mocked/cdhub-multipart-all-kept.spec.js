// THE REST KEPT TOO (17 Dec 2026, overseer save audit H6; the owner: nothing lost silently). A save of several parts (a
// job for several dogs, a SOP Checked) stopped at the first part kept for no signal: the other parts never
// reached the outbox and were gone after a reload. Now the parts after it are kept as well, and the line says how many.
// A refused part still stops the rest; a demo or switched-off save keeps nothing. A litter move is never queued. Invented rows; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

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
