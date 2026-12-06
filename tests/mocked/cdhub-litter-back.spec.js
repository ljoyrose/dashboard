// Litters: back to the same place (30 Nov 2026, no dead ends). Scrolled down the litter list, open a litter, then the
// phone's Back or the card's "All litters" link: the list is where it was. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
  'sub-b1,t,Dog A,Female,2020-01-01,Adult,entire', 'sub-b2,t,Dog B,Male,2020-01-01,Adult,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-b1,Active', 's2,t,sub-b2,Active']);
const LITTER = csv('id,tenant_id,dam_subject_id,sire_subject_id,born_on,notes',
  Array.from({ length: 60 }, (_, i) => 'lit-b' + i + ',t,sub-b1,sub-b2,20' + String(10 + Math.floor(i / 12)) + '-' + String(1 + (i % 12)).padStart(2, '0') + '-01,'));

for (const how of ['browser Back', 'All litters link']) {
  test('Litters list: ' + how + ' from a litter card returns to the same place in the list @live', async ({ page, guard }) => {
    put(guard.world, 'BLD-subject.csv', SUBJECT);
    put(guard.world, 'BLD-subject_status.csv', STATUS);
    put(guard.world, 'BLD-litter.csv', LITTER);
    await page.setViewportSize({ width: 390, height: 700 });
    await HUBS.cdhub.open(page, guard);
    await page.waitForFunction(() => LOAD.later === 'ok');   // the later reads redraw the list: measure after them
    await page.evaluate(() => { location.hash = '#/litters'; });
    const link = page.locator('#lrows a[data-lit-open]').nth(40);
    await link.scrollIntoViewIfNeeded();
    const id = await link.getAttribute('data-lit-open');
    const y = await page.evaluate(() => window.scrollY);
    expect(y).toBeGreaterThan(300);
    await link.click();
    await expect(page.locator('section.litcard[data-litter="' + id + '"]')).toBeVisible();
    if (how === 'browser Back') await page.goBack();
    else await page.locator('section.litcard a[data-lit-back]').click();
    await expect(page).toHaveURL(/#\/litters$/);
    await expect(page.locator('section.litcard')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y - 40);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(y + 40);
  });
}
