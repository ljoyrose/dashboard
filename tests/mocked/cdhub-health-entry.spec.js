// Per-dog health check entry points (3 Dec 2026; per-dog health check PR 3): "Check this dog" under the dog card's Health
// check line (the BLDDogJobsExtra hook), opening the panel for that dog; a photo kept with a check that waited for signal
// joins the saved row once the hub's outbox delivers it. Invented dogs and rows only (Dog A); pretend save script and Drive.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { openCard, SINK } = require('../support/dog-jobs-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

async function sink(page, state) {
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); state.sent.push(b);
    if (state.offline) { await route.abort('internetdisconnected'); return; }
    const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-1' : 'clg-1';
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, session: b.table === 'check_log' } }) });
  });
}

test('the dog card shows Check this dog under the Health check line; it opens the health check for that dog and saves for it @regression @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = { sent: [] };
  await sink(page, state);
  const c = await openCard(page, HUBS, guard);
  const line = c.locator('[data-dj-daily="healthcheckall"]');
  const btn = line.getByRole('button', { name: 'Check this dog' });
  await expect(btn).toHaveAttribute('data-hc-open', 'sub-g1');
  await expect(c.locator('[data-dj-extra]')).toHaveCount(1);   // only under the health check line
  expect((await btn.boundingBox()).height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  expect(await page.evaluate(() => !!window.BLDHealthCheckUI)).toBe(false);   // the panel loads on the first tap only
  await btn.click();
  const p = page.locator('.hck[data-k="health-check"]');
  await expect(p.getByRole('heading', { name: 'Dog A: health check' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await p.locator('[data-hck-fine]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText(/^Saved \d{1,2}:\d\d [AP]M · all fine\.$/);
  expect(state.sent.filter((b) => b.table === 'check_log').map((b) => [b.action, b.fields])).toEqual([['add_site', { check_type_id: 'ct-h', outcome: 'ok', how_recorded: 'tapped', dog_ids: 'sub-g1' }]]);
});

test('a check that waited for signal: once the hub outbox delivers it, the photo kept with it is linked to the saved row @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource/);
  const state = { sent: [], offline: true };
  await sink(page, state);
  const c = await openCard(page, HUBS, guard);
  await c.locator('[data-dj-daily="healthcheckall"]').getByRole('button', { name: 'Check this dog' }).click();
  const p = page.locator('.hck[data-k="health-check"]');
  await p.locator('[data-hck-flag]').click();
  await p.locator('[data-hck-pt="mobility"]').uncheck();
  await p.locator('[data-hck-note]').fill('Stiff when getting up.');
  await p.locator('[data-k="hck-photo"] input[data-hck-file]').first().setInputFiles({ name: 'leg.png', mimeType: 'image/png', buffer: PNG });
  await expect(p.locator('[data-k="hck-files"]')).toContainText('leg.jpg');
  await p.locator('[data-hck-save]').click();
  await expect(p.locator('[data-hck-msg]')).toHaveText('Waiting on this device. Sends when there\u2019s signal. The photo goes with it.');
  expect(state.sent.filter((b) => b.action === 'file_add')).toEqual([]);
  // signal back: the hub's outbox sends the kept check, and the photo follows it
  state.offline = false; state.sent.length = 0;
  await page.evaluate(() => hubFlush({ ask: true }));
  await expect.poll(() => state.sent.filter((b) => b.action === 'link_add').length).toBe(1);
  const check = state.sent.find((b) => b.table === 'check_log');
  expect(check.fields.exceptions).toBe('sub-g1:concern:Not normal: Mobility. Stiff when getting up.');
  expect(state.sent.find((b) => b.action === 'file_add').fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg', name: 'leg.jpg', source: 'Health check' });
  expect(state.sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-1', role: 'evidence', to_table: 'files', to_id: 'fil-1' });
  expect(await page.evaluate(() => localStorage.getItem('cdhub.health.proof'))).toBe('{}');
});
