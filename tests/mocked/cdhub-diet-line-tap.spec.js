const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const DIET_HEAD = 'id,tenant_id,subject_id,food,grams,meals,note,effective_from,corrects_id,change_reason,end_reason,set_by,set_at';
const LONG = ['d1,t,sub-x1,Pretend grain free salmon and sweet potato kibble for adults,120,2,,2026-11-01,,,,Staff A,2026-11-01T08:00:00Z'];

for (const width of [412, 1280]) {
  test(`${width}px: a long Food line on the dog card stays one line and a tap shows all of it @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date('2026-12-03T09:30:00Z'));
    put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
    put(guard.world, 'BLD-diet.csv', csv(DIET_HEAD, LONG));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const line = page.locator('#rows article.dc [data-k="diet"] > span');
    await expect(line).toHaveText('Food: Pretend grain free salmon and sweet potato kibble for adults · 120g × 2');
    const shut = await line.evaluate((e) => ({ h: e.getBoundingClientRect().height, cut: e.scrollWidth > e.clientWidth + 1 }));
    expect(shut.cut).toBe(true);
    await line.tap().catch(() => line.click());
    await expect(line).toBeFocused();
    const open = await line.evaluate((e) => ({ h: e.getBoundingClientRect().height, cut: e.scrollWidth > e.clientWidth + 1, r: e.getBoundingClientRect().right, W: document.documentElement.clientWidth }));
    expect(open.cut).toBe(false);
    expect(open.h).toBeGreaterThan(shut.h);
    expect(open.r).toBeLessThanOrEqual(open.W);
  });
}
