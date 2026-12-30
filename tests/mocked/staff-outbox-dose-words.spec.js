const { test, expect } = require('../support/test');

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date('2026-12-01T12:00:00Z'));

test('on the staff page a dose or a job held back as already on file names the animal, what it was and the day, until OK @regression', async ({ page }) => {
  const at = '2026-12-01T04:10:00.000Z';
  await page.addInitScript((r) => { if (!sessionStorage.getItem('s')) { localStorage.setItem('bld.outbox.refused', JSON.stringify(r)); sessionStorage.setItem('s', '1'); } }, [
    { id: 'r1', at, table: 'dispense', action: 'add', fields: { subject_id: 'sub-dog-a', given_on: '2026-12-01', product: 'Pretend tablet', dose_volume: '1 tablet' }, code: 'DUPLICATE', message: 'Pretend words.' },
    { id: 'r2', at, table: 'check_log', action: 'add', fields: { check_type_id: 'cty-feed', subject_id: 'sub-dog-a', outcome: 'ok', happened_at: '2026-12-01T07:00:00Z' }, code: 'DUPLICATE', message: 'Pretend words.' }]);
  await page.goto('cdhub/staff/');
  await expect(page.locator('[data-outbox-refused="r1"]')).toContainText('Not saved: dog-a, Pretend tablet, 1 tablet, ' + DAY);
  await expect(page.locator('[data-outbox-refused="r2"]')).toContainText('Not saved: feed, dog-a, ' + DAY + ' 07:00');
  await page.reload();
  await expect(page.locator('[data-outbox-refused]')).toHaveCount(2);
});
