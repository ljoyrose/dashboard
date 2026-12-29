// TAP TO ANSWER, MEASURED ON THE DEVICE (19 Dec 2026, overseer): how long a save took from the tap going out to the
// save script's answer coming back, as this device saw it. The last 10, numbers only (whole ms), kept on this device and
// shown on the save card. No names, no codes, nothing sent anywhere. Invented rows; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { openDevice } = require('../support/fold-open');

async function open(page, guard, answer) {
  await HUBS.cdhub.open(page, guard);
  await page.route(SINK, (route) => {
    if (answer === 'none') return route.abort('failed');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'cl-test-1', at: '2026-12-19T09:00:00Z' } }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.removeItem('cdhub.tapms'); }, SINK);
}
const body = { table: 'check_log', action: 'add', fields: { check_type_id: 'cty-test-1', subject_id: 'sub-test-1', outcome: 'ok', happened_at: '2026-12-19T09:00:00Z' } };
const kept = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.tapms') || '[]'));

test('an answered save keeps how long the tap took to be answered, as a whole number of ms only @live', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate((b) => sinkSend(b), body);
  await expect.poll(() => kept(page)).toHaveLength(1);
  const a = await kept(page);
  expect(Number.isInteger(a[0]) && a[0] >= 0).toBe(true);
});

test('only the last 10 are kept on this device', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => localStorage.setItem('cdhub.tapms', JSON.stringify([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])));
  await page.evaluate((b) => sinkSend(b), body);
  await expect.poll(async () => (await kept(page))[0]).toBe(2);
  expect(await kept(page)).toHaveLength(10);
});

test('a save with no answer is not counted', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/);   // no signal, on purpose
  await open(page, guard, 'none');
  await page.evaluate((b) => sinkSend(b), body);
  expect(await kept(page)).toEqual([]);
});

test('the save card shows the last answers in seconds, and nothing when there are none', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('round'));
  await openDevice(page);
  const line = page.locator('#sinkcard [data-tap-ms]');
  await expect(line).toHaveText('');
  await expect(line).toBeVisible();
  await page.evaluate(() => { localStorage.setItem('cdhub.tapms', JSON.stringify([2140, 3410])); go('dogs'); go('round'); });
  await page.keyboard.press('Escape');
  await openDevice(page);
  await expect(line).toHaveText('Last saves, sent to answered: 3.4 s \u00b7 2.1 s');
  await expect(line).toBeVisible();
});

test('a save the script accepted is still saved when keeping its time fails @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => { const real = window.BLDLazy; window.BLDLazy = Object.assign({}, real, { load: function (src) { if ([].concat(src).indexOf('tap-ms.js') >= 0) throw new Error('no loader'); return real.load.apply(real, arguments); } }); });
  const r = await page.evaluate((b) => sinkSend(b), body);
  expect(r.ok).toBe(true);
  expect(r.code).toBeUndefined();
});

test('the first save of a visit shows its time on the save card straight away, above the device line', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => go('round'));
  await openDevice(page);
  const line = page.locator('#sinkcard [data-tap-ms]');
  await expect(line).toHaveText('');
  await page.evaluate((b) => sinkSend(b), body);
  await expect(line).toHaveText(/^Last saves, sent to answered: \d+\.\d s$/);
  expect(await page.evaluate(() => { const c = document.getElementById('sinkcard'), d = c.querySelector('[data-device-line]'); return !d || c.lastElementChild === d; })).toBe(true);
});

for (const width of [360, 768]) {
  test(`${width}px: the save card line stays one line from the first save to the tenth, so the page under it never moves @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, guard);
    await page.evaluate(() => go('round'));
    await openDevice(page);
    const line = page.locator('#sinkcard [data-tap-ms]');
    await expect(line).toBeVisible();
    const h0 = await line.evaluate((e) => e.getBoundingClientRect().height);
    const under = page.locator('#devicePanel [data-device-sink] + *').first();
    const y0 = await under.evaluate((e) => e.getBoundingClientRect().top);
    for (let n = 1; n <= 10; n++) {
      await page.evaluate((b) => sinkSend(b), body);
      await expect.poll(async () => (await kept(page)).length).toBe(n);
      await expect(line).toHaveText(/^Last saves, sent to answered: /);
      expect(await line.evaluate((e) => e.getBoundingClientRect().height)).toBe(h0);
      expect(await under.evaluate((e) => e.getBoundingClientRect().top)).toBe(y0);
    }
    await expect(line).toHaveAttribute('title', /^Last saves, sent to answered: (\d+\.\d s \u00b7 ){9}\d+\.\d s$/);
  });
}
