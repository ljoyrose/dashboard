// DUPLICATE IS THE RECORD'S, NOT THIS DEVICE'S (17 Dec 2026, overseer save audit H8; the owner: never show Saved unless
// the records hold it). A Round reading answered "already saved" for its slot was shown as saved with this device's
// numbers, even when another device's reading, with other numbers, was the one in the records. Now it is compared with
// the record: same numbers = saved; other numbers = Not saved, already recorded as x–y. Invented rooms; pretend script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');

async function open(page, guard, rec, firstNone) {
  await HUBS.cdhub.open(page, guard);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (firstNone && sent.length === 1) return route.abort('failed');
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved (ar-other).', duplicate_of: 'ar-other' }) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await page.evaluate(([a, r]) => { (T['BLD-area_reading.csv'] = T['BLD-area_reading.csv'] || []).push(Object.assign({ id: 'ar-other', area_id: a, period_start: '2026-11-11T00:00:00Z', taken_at: '2026-11-11T08:00:00Z' }, r)); }, [area, rec]);
  await unfold(page.locator('.tmin[data-slot="am"]').first());
  await expect(page.locator('.tmin[data-slot="am"]').first()).toBeVisible();
  return { sent, area };
}
async function typeReading(page, area) {
  const mn = page.locator(`.tmin[data-area="${area}"][data-slot="am"]`).first(), mx = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`).first();
  await mn.fill('11.2'); await mn.blur(); await mx.fill('21.5'); await mx.blur();
}
const msg = (page, area) => page.locator(`.tmsg[data-area="${area}"][data-slot="am"]`).first();
const toast = (page) => page.locator('#house-toast .ht-t');
async function refused(page, area, text) {
  await expect(toast(page)).toContainText(text);
  await expect(page.locator('#house-toast')).toHaveClass(/\bbad\b/);
  await expect(msg(page, area).locator('[data-saved="good"]')).toHaveCount(0);
}

test('a reading answered already saved, where the record holds other numbers, says Not saved: already recorded as x–y @regression', async ({ page, guard }) => {
  const { sent, area } = await open(page, guard, { min_c: '9.0', max_c: '19.5' });
  await typeReading(page, area);
  await expect.poll(() => sent.length).toBe(1);
  await refused(page, area, 'Not saved: already recorded as 9.0\u201319.5');
  await expect(toast(page)).not.toContainText('Saved (already');
  await expect(msg(page, area)).not.toContainText('Saved (already');
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.refused') || '[]').length)).toBe(1);   // listed as Not saved
});

test('a reading answered already saved, where the record holds the same numbers, is saved @live', async ({ page, guard }) => {
  const { area } = await open(page, guard, { min_c: '11.2', max_c: '21.5' });
  await typeReading(page, area);
  await expect(msg(page, area).locator('[data-saved="good"]')).toBeVisible();
  await expect(toast(page)).not.toContainText('Not saved');
  await expect(msg(page, area)).not.toContainText('Not saved');
});

test('a kept reading answered later with other recorded numbers says Not saved on its line, not will retry @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/);   // the first try has no answer, on purpose
  const { sent, area } = await open(page, guard, { min_c: '9.0', max_c: '19.5' }, true);
  await typeReading(page, area);
  await expect(msg(page, area).locator('[data-saved="wait"]')).toHaveText('Kept');
  await expect(toast(page)).toContainText('Not sent yet');
  await page.evaluate(() => hubFlush());
  await expect.poll(() => sent.length).toBe(2);
  await expect(toast(page)).toContainText('Not saved: already recorded as 9.0\u201319.5');
  await expect(page.locator('#house-toast')).toHaveClass(/bad/);
  await expect(msg(page, area).locator('[data-saved]')).toHaveCount(0);
});

test('a reading shown as Room empty by a rule is never taken as the same numbers or other numbers @regression', async ({ page, guard }) => {
  const { area } = await open(page, guard, { min_c: '', max_c: '', room_empty: 'yes', empty_by_rule: 'yes' });
  await typeReading(page, area);
  await refused(page, area, 'Not saved: this slot already has a reading in the records. Refresh to see it.');
});

test('a reading that could not be kept on this device and is answered already saved with other numbers still says Not saved @regression', async ({ page, guard }) => {
  const { area } = await open(page, guard, { min_c: '9.0', max_c: '19.5' });
  await page.evaluate(() => { window.hubKeep = function () { return false; }; });   // the device store refuses it (full)
  await typeReading(page, area);
  await refused(page, area, 'Not saved: already recorded as 9.0\u201319.5');
  await expect(toast(page)).not.toContainText('Saved (already');
  await expect(msg(page, area)).not.toContainText('Saved (already');
});

test('a room empty mark written in other letters or with spaces counts as the same room empty mark @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const r = await page.evaluate(() => {
    (T['BLD-area_reading.csv'] = T['BLD-area_reading.csv'] || []).push({ id: 'ar-e', area_id: 'area-test-1', period_start: '2026-11-11T00:00:00Z', min_c: '', max_c: '', room_empty: ' Yes' });
    return tempDupAnswer({ area_id: 'area-test-1', period_start: '2026-11-11T00:00:00Z', min_c: '', max_c: '', room_empty: 'yes' }, { duplicate_of: 'ar-e' });
  });
  expect(r.ok).toBe(true);
});

test('a slot written in London time and in UTC for the same moment finds the one record @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const r = await page.evaluate(() => {
    (T['BLD-area_reading.csv'] = T['BLD-area_reading.csv'] || []).push({ id: 'ar-s', area_id: 'area-test-2', period_start: '2026-07-01T09:00:00+01:00', min_c: '12.0', max_c: '22.0' });
    return tempDupAnswer({ area_id: 'area-test-2', period_start: '2026-07-01T08:00:00Z', min_c: '9.0', max_c: '19.0' }, {});
  });
  expect(r.code).toBe('DUPLICATE_DIFF');
  expect(r.message).toContain('already recorded as 12.0\u201322.0');
});

test('with no record id, an earlier reading in the same hour is never taken for the slot record @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const r = await page.evaluate(() => {
    const t = (T['BLD-area_reading.csv'] = T['BLD-area_reading.csv'] || []);
    t.push({ id: 'ar-early', area_id: 'area-test-3', period_start: '2026-11-11T08:00:00Z', min_c: '11.2', max_c: '21.5' });
    t.push({ id: 'ar-slot', area_id: 'area-test-3', period_start: '2026-11-11T08:30:00Z', min_c: '9.0', max_c: '19.5' });
    return tempDupAnswer({ area_id: 'area-test-3', period_start: '2026-11-11T08:30:00Z', min_c: '11.2', max_c: '21.5' }, {});
  });
  expect(r.ok).toBe(false);
  expect(r.message).toContain('already recorded as 9.0\u201319.5');
});
