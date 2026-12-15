// The owner, 14 Dec 2026 (a Present save refused "more than 7 days ago ... save anyway?" with no way to answer): every
// Not saved entry says which day it was for and what it was ("Present · 2 dogs"); a refused Present for a past round day
// has Send again, which sends it as meant with the same request id, so it saves once. It still works after OK and Undo.
// Invented dogs; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const PAST = day(-9);
const REFUSED = [{ id: 'rid-present-past-1', at: new Date().toISOString(), table: 'check_log', action: 'add_session',
  fields: { check_type_id: 'cty-round_presence-1', dog_ids: 'sub-test-dog-1|sub-test-dog-2', exceptions: '', outcome: 'recorded', happened_at: PAST + 'T12:00:00Z' },
  errors: { happened_at: 'That is more than 7 days ago. Check the date, or save anyway.', confirm_unusual: 'Save anyway?' }, code: 'INVALID', message: 'Some fields need fixing.' }];

async function open(page, guard) {
  await HUBS.cdhub.open(page, guard);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.table === 'check_log') sent.push(b);
    const ok = b.fields && b.fields.confirm_unusual === 'yes';
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ok ? { ok: true, result: { status: 'saved', id: 'clg-1' } }
      : { ok: false, code: 'INVALID', message: 'Some fields need fixing.', fields: { happened_at: 'That is more than 7 days ago. Check the date, or save anyway.' } }) });
  });
  await page.evaluate(([url, rf]) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.setItem('cdhub.outbox.refused', JSON.stringify(rf)); hubBoxDraw(); }, [SINK, REFUSED]);
  return sent;
}
const dayWords = (iso) => { const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return (+iso.slice(8)) + ' ' + m[+iso.slice(5, 7) - 1]; };

test('Not saved names the entry and its day; a refused past-day Present saves once on Send again @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const bar = page.locator('#hub-outbox');
  const row = bar.locator('[data-outbox-refused]');
  await expect(row).toContainText('Present · 2');
  await expect(row).toContainText(dayWords(PAST));
  await expect(row).not.toContainText('?');   // never a question the screen cannot answer
  await bar.locator('[data-outbox-again]').click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].request_id).toBe('rid-present-past-1');
  expect(sent[0].fields.confirm_unusual).toBe('yes');
  expect(sent[0].fields.happened_at.slice(0, 10)).toBe(PAST);
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
});

test('a refused past-day Present set aside with OK and brought back with Undo can still be sent again @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-ok]').click();
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(0);
  await bar.locator('[data-outbox-undo]').click();
  await expect(bar.locator('[data-outbox-refused]')).toContainText('Present · 2');
  await bar.locator('[data-outbox-again]').click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].request_id).toBe('rid-present-past-1');
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(0);
});

test('Not saved: a Present refused for something other than its date has no Send again, only what needs fixing @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const other = [Object.assign({}, REFUSED[0], { id: 'rid-present-bad-1', errors: { dog_ids: 'Not a dog on this site.' } })];
  await page.evaluate((rf) => { localStorage.setItem('cdhub.outbox.refused', JSON.stringify(rf)); hubBoxDraw(); }, other);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-refused]')).toContainText('dog ids needs fixing');
  await expect(bar.locator('[data-outbox-again]')).toHaveCount(0);
});

// OV13 trace, 14 Dec 2026: the owner pressed Present four times for one past day; each was refused with its own id.
test('Send again on four refused Presents for one past day saves one row: every dog, the newest mark wins @regression @live', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (b.table === 'check_log') sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-' + sent.length } }) });
  });
  const at = (m) => new Date(Date.now() - (10 - m) * 60000).toISOString();
  const one = (n, dogs, ex) => Object.assign({}, REFUSED[0], { id: 'rid-press-' + n, at: at(n), fields: Object.assign({}, REFUSED[0].fields, { dog_ids: dogs, exceptions: ex }) });
  const four = [one(1, 'sub-test-dog-1|sub-test-dog-3', 'sub-test-dog-1:not_here|sub-test-dog-3:not_here:away'), one(2, 'sub-test-dog-1|sub-test-dog-2', ''), one(3, 'sub-test-dog-2', 'sub-test-dog-2:not_here:vet'), one(4, 'sub-test-dog-1', '')];
  await page.evaluate(([url, rf]) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.setItem('cdhub.outbox.refused', JSON.stringify(rf)); hubBoxDraw(); }, [SINK, four]);
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-again]').first()).toBeVisible();   // one row per wording (1 dog, 2 dogs): any of them sends the whole day
  await bar.locator('[data-outbox-again]').first().click();
  await expect.poll(() => sent.length).toBe(1);
  await page.waitForTimeout(1500);
  expect(sent).toHaveLength(1);
  expect(sent[0].request_id).toBe('rid-press-4');
  expect(sent[0].fields.confirm_unusual).toBe('yes');
  expect(sent[0].fields.dog_ids).toBe('sub-test-dog-1|sub-test-dog-3|sub-test-dog-2');   // dog 3 only in the oldest press: kept
  expect(sent[0].fields.exceptions).toBe('sub-test-dog-3:not_here:away|sub-test-dog-2:not_here:vet');   // dog 1: not here, then here (newest); dog 2: here, then not here
  await expect(bar.locator('[data-outbox-refused]')).toHaveCount(0);
});

// OV13, 14 Dec 2026 (speed): the Send again code is not in the page's first load; it is fetched once, the first time
// Send again is selected, and a failed load says so on the button and works when selected again.
test('Send again code is fetched only when first selected; a failed load says so and selecting again sends it @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/Failed to load resource: the server responded with a status of 500/);
  const got = [];
  page.on('requestfinished', (r) => { if (/\/cdhub\/outbox-again\.js$/.test(new URL(r.url()).pathname)) got.push(r.url()); });
  let fail = true;
  await page.route(/\/cdhub\/outbox-again\.js(\?|$)/, (route) => (fail ? route.fulfill({ status: 500, body: '' }) : route.fallback()));
  const sent = await open(page, guard);
  expect(got).toHaveLength(0);
  expect(await page.evaluate(() => typeof window.BLDOutboxAgain)).toBe('undefined');
  const again = page.locator('#hub-outbox [data-outbox-again]');
  await again.click();
  await expect(again).toHaveText('Could not load: select again');
  expect(sent).toHaveLength(0);
  fail = false;
  await again.click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].request_id).toBe('rid-present-past-1');
  expect(got).toHaveLength(1);
});
