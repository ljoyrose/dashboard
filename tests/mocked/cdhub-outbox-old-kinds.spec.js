// 1 Dec 2026: 338 entries waited "not confirmed (over 5 hours)" on a phone and nobody could see what they were. The bar now
// says what kinds they are, and which kinds are looked up in the records before a resend. Invented entries only.
const { test, expect } = require('../support/test');

test('entries not confirmed say what kinds they are, and which are not looked up before Send @regression @live', async ({ page }) => {
  const old = new Date(Date.now() - 30 * 3600000).toISOString(), older = new Date(Date.now() - 54 * 3600000).toISOString();
  const box = [
    { id: 'rid-old-0001', at: older, body: { table: 'area_reading', action: 'add', fields: { area_id: 'area-1', min_c: '18.0', max_c: '21.0', period_start: older } } },
    { id: 'rid-old-0002', at: old, body: { table: 'area_reading', action: 'add', fields: { area_id: 'area-2', min_c: '18.0', max_c: '21.0', period_start: old } } },
    { id: 'rid-old-0003', at: old, body: { table: 'check_log', action: 'add_session', fields: { check_type_id: 'ct-1' } } },
    { id: 'rid-old-0004', at: old, body: { table: 'occupancy', action: 'add', fields: { subject_id: 'sub-1', area_id: 'area-1' } } }
  ];
  await page.addInitScript((b) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('cdhub.outbox', JSON.stringify(b)); sessionStorage.setItem('seeded', '1'); } }, box);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-old="4"]')).toContainText('not confirmed');
  const kinds = bar.locator('[data-outbox-kinds]');
  await kinds.locator('summary').click();
  await expect(kinds.locator('[data-outbox-kind="temperatures"]')).toContainText('2 temperatures');
  await expect(kinds.locator('[data-outbox-kind="temperatures"]')).toContainText('looked up in the records before any resend');
  await expect(kinds.locator('[data-outbox-kind="daily checks"]')).toContainText('1 daily checks');
  await expect(kinds.locator('[data-outbox-kind="room moves"]')).toContainText('not looked up: check these in the records before Send');
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).length).toBe(4);   // looking changes nothing
});
