// The owner, 14 Dec 2026 (a Present save refused "more than 7 days ago ... save anyway?" with no way to answer): a round
// day picked on purpose is sent as meant (confirm_unusual yes), so it is saved; today's round sends no such flag.
// Invented dogs and rooms only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };

async function round(page, guard, date) {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.table === 'check_log') sent.push(b);
    const old = b.fields && b.fields.happened_at && b.fields.happened_at.slice(0, 10) < day(-7) && b.fields.confirm_unusual !== 'yes';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(old
      ? { ok: false, code: 'INVALID', message: 'Some fields need fixing.', fields: { happened_at: 'That is more than 7 days ago. Check the date, or save anyway.', confirm_unusual: 'Save anyway?' } }
      : { ok: true, result: { status: 'saved', id: 'clg-day' } }) });
  });
  await page.waitForFunction(() => LOAD.later === 'ok');
  await page.evaluate((d) => { T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]); CD._roundDate = d; go('round'); }, date);
  return sent;
}

test('The round: Present for a day picked 9 days ago is saved (sent as meant), today sends no flag @regression @live', async ({ page, guard }) => {
  const past = day(-9);
  const sent = await round(page, guard, past);
  await unfold(page.locator('button[data-here="sub-test-dog-1"][data-area="area-1"]'));
  await page.locator('button[data-here="sub-test-dog-1"][data-area="area-1"]').click();
  const r = await page.evaluate(() => presentAllSite());
  const b = sent.filter((x) => x.action === 'add_session')[0];
  expect(b, 'a presence row was sent').toBeTruthy();
  expect(b.fields.happened_at.slice(0, 10)).toBe(past);
  expect(b.fields.confirm_unusual).toBe('yes');
  expect(r.ok, JSON.stringify(r)).toBe(true);
  // today's round: no flag
  sent.length = 0;
  await page.evaluate(() => { CD._roundDate = todayISO(); go('round'); });
  await unfold(page.locator('button[data-here="sub-test-dog-2"][data-area="area-2"]'));
  await page.locator('button[data-here="sub-test-dog-2"][data-area="area-2"]').click();
  await page.evaluate(() => presentAllSite());
  const t = sent.filter((x) => x.action === 'add_session')[0];
  expect(t, 'a presence row was sent for today').toBeTruthy();
  expect(t.fields.confirm_unusual).toBeUndefined();
});
