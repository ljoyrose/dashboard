// Dead ends (owner 4 Dec 2026: "it says missing but can't click through"; "1 due" and "7 late" on an SOP card opened
// nothing). Every status chip with a count or a flag opens the place to fix it; the usability guard's "dead" rule finds
// one that does not. Invented rows only.
const { tabClick } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { usabilityInPage } = require('../support/usability-guard');
const U = usabilityInPage.toString();

const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop';
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-dead-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

test.use({ hasTouch: true, isMobile: true, viewport: { width: 412, height: 860 } });

test('status chips with a count open the place to fix it: SOP late/due jump to the list, and the guard finds no dead chip @regression @live', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-chip,t,microchip_check,Microchip checked,dog,true,2020-01-01,,365,,,Microchip Audit']));
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="sops"]');
  await page.locator('[data-sop-open="Microchip Audit"]').click();
  const late = page.locator('[data-sop-body="Microchip Audit"] button[data-goto]', { hasText: 'late' });
  await expect(late).toHaveText(/^\d+ late$/);
  await late.click();
  await expect.poll(() => page.evaluate(() => !!document.activeElement && document.activeElement.closest('[data-sop-record="microchip_check"]') !== null)).toBe(true);
  const dead = async () => (await page.evaluate(`(${U})('#main', {dead: true})`)).filter((o) => o.rule === 'dead').map((o) => o.el + ' "' + o.text + '"');
  expect(await dead()).toEqual([]);
  for (const v of ['compliance', 'map', 'today', 'litters']) {
    await page.evaluate((i) => { history.replaceState(null, '', '#/' + i); go(i, false); }, v);
    await page.waitForTimeout(200);
    await page.evaluate(() => { document.querySelectorAll('#main details').forEach((d) => { d.open = true; }); document.querySelectorAll('#main [data-ctab-panel]').forEach((p) => { p.hidden = false; }); });   // every fold and every Compliance tab shown
    expect(await dead(), v).toEqual([]);
    // every jump lands on something that is there
    const lost = await page.evaluate(() => Array.from(document.querySelectorAll('#main [data-goto]')).map((b) => b.getAttribute('data-goto')).filter((s) => !document.querySelector(s)));
    expect(lost, v).toEqual([]);
    // and a tap on each moves to it: the focus leaves the chip (the click crawl calls a tap that changes nothing DEAD)
    const n = await page.locator('#main [data-goto]').count();
    for (let i = 0; i < n; i++) {
      await page.locator('#main [data-goto]').nth(i).click();
      expect(await page.evaluate(() => !!document.activeElement && !document.activeElement.hasAttribute('data-goto') && document.activeElement !== document.body), v + ' goto ' + i).toBe(true);
    }
  }
});
