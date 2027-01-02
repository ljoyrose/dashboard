// The owner 17 Dec 2026: "do not delete anything unless I specify". A corrected room reading will stay in the sheet
// (the correction points at it with corrects_id) instead of being deleted. Every screen must then show the correction
// only: the Round card shows the corrected numbers once, and the original never comes back. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('a corrected reading kept in the sheet: the Round shows the correction, once, never the original', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await page.evaluate((a) => {
    T['BLD-area_reading.csv'] = [
      { id: 'ar-orig', area_id: a, period_start: '2026-11-11T00:00:00Z', taken_at: '2026-11-11T08:00:00Z', min_c: '11.0', max_c: '19.0' },
      { id: 'ar-fix', area_id: a, period_start: '2026-11-11T00:00:00Z', taken_at: '2026-11-11T08:30:00Z', min_c: '11.0', max_c: '19.3', corrects_id: 'ar-orig' }];
    showTables(); go('round', false);
  }, area);
  await expect(page.locator(`.tmax[data-area="${area}"][data-slot="am"]`)).toHaveValue('19.3');
  const saved = await page.evaluate((a) => { const v = roundSlotSaved(a, 'am', '', '2026-11-11'); return v && [v.id, v.max]; }, area);
  expect(saved).toEqual(['ar-fix', '19.3']);
  // the correction is the one reading for that half day
  const n = await page.evaluate((a) => Object.keys(ROUND[roundKey('2026-11-11', a)] || {}).filter((k) => /^t_am/.test(k)).length, area);
  expect(n).toBe(1);
});
