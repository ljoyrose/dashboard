// The dog card on a 390px phone (2 Dec 2026): the weight and condition section kept the -4px side margins meant for the
// inline weight link, so it stood 4px past each edge and the whole card scrolled sideways. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

test.describe('Phone: dog card width', () => {
  test('the weight and condition section stays inside the dog card and the card does not scroll sideways at 390px @regression @live', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2020-01-01,Breeding Female,entire']));
    put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc[data-dog="sub-x1"]');
    await expect(card).toBeVisible();
    const m = await card.evaluate((el) => {
      const r = (x) => x.getBoundingClientRect(), w = el.querySelector('details.dcs.wtc'), c = r(el), b = r(w);
      return { sw: el.scrollWidth, cw: el.clientWidth, left: b.left, right: b.right, cl: c.left, cr: c.right };
    });
    expect(m.left, 'weight section starts inside the card').toBeGreaterThanOrEqual(m.cl - 0.5);
    expect(m.right, 'weight section ends inside the card').toBeLessThanOrEqual(m.cr + 0.5);
    expect(m.sw, 'the card does not scroll sideways').toBeLessThanOrEqual(m.cw);
  });
});
