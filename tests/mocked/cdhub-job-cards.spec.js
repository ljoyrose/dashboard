// Compliance jobs as cards. One card per job at a phone width
// (390px) and at an unfolded phone (860px): heading, one facts line, the day + Done + "+ Photo" on one row, no sideways
// scroll. Invented jobs and rows only.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-cards-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,evidence';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

for (const width of [390, 860]) {
  test(`job cards at ${width}px: no sideways scroll, Done and + Photo on one row, one facts line, no Photo optional words @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height: 900 });
    addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
      'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,Condition X,1,,,Cleaning,one_line,optional',
      'j2,t,toys,Pretend toys washed and rotated,none,true,2020-01-01,,7,,,Deep Clean,one_line,',
      'j3,t,bedding,Pretend bedding,none,true,2020-01-01,,,,,Cleaning,one_line,'
    ]));
    addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
    await HUBS.cdhub.open(page, guard);
    await tabClick(page, '#nav button[data-go="compliance"]');
    await compOpen(page, 'compJobs');   // its sections sit on Compliance tabs
    const cards = page.locator('#compJobs .jcard');
    await expect(cards).toHaveCount(3);
    await expect(page.locator('#compJobs table:has(.jcard), #compJobs tr[data-job]')).toHaveCount(0);   // no table for jobs

    // nothing wider than the screen
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over).toBeLessThanOrEqual(0);
    const cut = await cards.evaluateAll((cs) => cs.filter((c) => c.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).length);
    expect(cut).toBe(0);

    const bowls = page.locator('#compJobs .jcard[data-job="food_bowls"]');
    // heading: name and how often, status on the same row; no lone dash line
    await expect(bowls.locator('.jc-head')).toContainText('Pretend bowls washed');
    await expect(bowls.locator('.jc-head [data-every]')).toBeVisible();
    const chip = bowls.locator('.jc-head .jc-st button.pill');
    await expect(chip).toHaveText(/^\d+ due$/);
    await chip.click();   // the count goes to this job's Done
    await expect(bowls.locator('[data-job-done]')).toBeFocused();
    // one facts line
    const facts = bowls.locator('[data-facts]');
    await expect(facts).toHaveText(/^Done 0 · Due \d+ · Late \d+ · Last —$/);
    const lines = await facts.evaluate((p) => { const lh = parseFloat(getComputedStyle(p).lineHeight) || 20; return Math.round(p.getBoundingClientRect().height / lh); });
    expect(lines).toBe(1);
    // day, Done and + Photo on one row
    const tops = await bowls.evaluate((c) => ['input[type=date]', '[data-job-done]', '.ev-add'].map((s) => { const r = c.querySelector(s).getBoundingClientRect(); return r.top + r.height / 2; }));
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(6);
    await expect(bowls.getByText('Photo optional')).toBeHidden();
    // a wide screen shows two cards side by side
    const lefts = await cards.evaluateAll((cs) => cs.map((c) => Math.round(c.getBoundingClientRect().left)));
    expect(new Set(lefts).size).toBe(width >= 720 ? 2 : 1);
    await page.locator('#compJobs').screenshot({ path: `test-results/job-cards-${width}.png` });
  });
}
