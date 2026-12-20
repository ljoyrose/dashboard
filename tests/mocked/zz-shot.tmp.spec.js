// temp: Areas screenshots + measurements (not committed)
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { IDS } = require('../support/world');
const OUT = process.env.SHOT_OUT, TAG = process.env.SHOT_TAG;
const setFile = (world, name, content) => {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-extra-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
for (const w of [390, 780]) test('shot ' + w, async ({ page, guard }) => {
  setFile(guard.world, 'BLD-microchip.csv', 'subject_id,chip_number\nsub-test-dog-1,900000000000107\n');
  setFile(guard.world, 'BLD-area_access.csv', 'id,area_id,access_type\nax-1,area-1,free\n');
  setFile(guard.world, 'BLD-area_capacity.csv', 'id,area_id,access_type,size_band,max_dogs,from_date,to_date,basis\ncap-1,area-1,free,small,4,2026-01-01,,invented\ncap-2,area-1,free,medium,3,2026-01-01,,invented\n');
  setFile(guard.world, 'BLD-breeding_rule.csv', 'id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by\nr3,t,size_from_kg.medium,10,2026-01-01,Pretend vet,,,\nr4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,\n');
  await page.setViewportSize({ width: w, height: 900 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => go('areas'));
  const card = page.locator('#main [data-room="area-1"]');
  await expect(card).toBeVisible();
  await page.waitForTimeout(400);
  const m = await card.evaluate((c) => {
    const r = (e) => { const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
    const rows = [...c.querySelectorAll('.adog')].map((e) => r(e));
    return { card: r(c), rows, page: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth } };
  });
  console.log('MEAS ' + TAG + ' ' + w + ' ' + JSON.stringify(m));
  await card.screenshot({ path: `${OUT}/AA_area-${TAG}-${w}.png` });
});
