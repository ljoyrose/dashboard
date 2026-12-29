// Per-dog health check, two more ways in. The round: a
// "Health check" button in each dog line's right-hand group, next to present / not here. Compliance › Daily records: "Check
// one dog…" on the Health check card, then a dog from the round's list and Open. Both open the same panel through the one
// [data-hc-open] listener. Neither is printed. Invented rooms, dogs and rows; pretend save script and Drive.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { usabilityInPage } = require('../support/usability-guard');
const { unfold } = require('../support/fold-open');

const U = usabilityInPage.toString();
const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_health_more/exec';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,not_in_areas';
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const RUNS = [{ width: 412, touch: true }, { width: 600, touch: true }, { width: 860, touch: true }, { width: 1440, touch: false }];

async function open(page, guard, width) {
  const f = guard.world.files.find((x) => x.name === 'BLD-check_type.csv');
  const content = csv(TYPE_H, ['cty-hc,t,health_check_all,Health check: all dogs,none,true,2020-01-01,,1,,,Health,per_dog,none']);
  if (f) { f.content = content; f.size = String(content.length); } else guard.world.file('bld-hc-type', 'BLD-check_type.csv', content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  await page.setViewportSize({ width: width || 412, height: 900 });
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, SCRIPT);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-1', session: true, at: '2026-12-03T09:00:00Z' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later !== 'wait');
  return sent;
}
const logs = (sent) => sent.filter((b) => b.table === 'check_log');

test('The round: each dog line has Health check beside present / not here; it opens the health check for that dog @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await tabClick(page, '#nav button[data-go="round"]');
  const line = page.locator('.drow').first();
  await unfold(line);
  const btn = line.locator('.herebtns [data-hc-open]');
  await expect(btn).toHaveAttribute('title', 'Health check');   // a stethoscope icon, so present / not here and it share one line on a phone
  await expect(btn.locator('use')).toHaveAttribute('href', '#i-stethoscope');
  const dog = await btn.getAttribute('data-hc-open');
  const name = await page.evaluate((id) => shownDogName(CD._byId[id]) || id, dog);
  await expect(btn).toHaveAttribute('aria-label', 'Health check: ' + name);
  expect(await page.locator('.drow .herebtns [data-hc-open]').count()).toBe(await page.locator('.drow:has(.herebtns)').count());   // one per dog line
  await btn.click();
  const p = page.locator('.hck[data-k="health-check"]');
  await expect(p.getByRole('heading', { name: name + ': health check' })).toBeVisible();
  await p.locator('[data-hck-fine]').click();
  await expect(p.locator('[data-hck-msg]')).toContainText('all fine');
  expect(logs(sent).map((b) => [b.action, b.fields])).toEqual([['add_site', { check_type_id: 'cty-hc', outcome: 'ok', how_recorded: 'tapped', dog_ids: dog }]]);
});

test('Compliance › Daily records: Check one dog… picks a dog from the round’s list, opens its health check, and saves for that dog only @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await tabClick(page, '#nav button[data-go="round"]');
  const ids = await page.locator('.drow .herebtns [data-hc-open]').evaluateAll((b) => b.map((x) => x.getAttribute('data-hc-open')));   // the round's dog lines
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'jobCals');   // its sections sit on Compliance tabs
  const card = page.locator('#jobCals [data-jcal="health_check_all"]');
  await expect(card.locator('[data-jcal-done="health_check_all"]')).toBeVisible();   // the one-tap all-dogs Done stays
  const pick = card.getByRole('button', { name: 'Check one dog…' });
  await expect(pick).toHaveAttribute('aria-expanded', 'false');
  await pick.click();
  await expect(pick).toHaveAttribute('aria-expanded', 'true');
  const sel = card.getByRole('combobox', { name: 'Dog to check' });
  expect(ids.length).toBeGreaterThan(1);
  expect(await sel.locator('option').evaluateAll((o) => o.map((x) => x.value).filter(Boolean))).toEqual(ids);   // the round's dogs, in its order
  const go = card.getByRole('button', { name: 'Open the check' });
  await expect(go).toBeDisabled();
  const dog = ids[ids.length - 1], name = await page.evaluate((id) => shownDogName(CD._byId[id]) || id, dog);
  await sel.selectOption(dog);
  await expect(go).toBeEnabled();
  await go.click();
  const p = page.locator('.hck[data-k="health-check"]');
  await expect(p.getByRole('heading', { name: name + ': health check' })).toBeVisible();
  await p.locator('[data-hck-fine]').click();
  await expect(p.locator('[data-hck-msg]')).toContainText('all fine');
  const s = logs(sent);
  expect(s).toHaveLength(1);
  expect(s[0]).toEqual({ v: 1, code: 'test-code-1', google_token: 'FAKE-TEST-TOKEN', table: 'check_log', action: 'add_site', request_id: s[0].request_id, fields: { check_type_id: 'cty-hc', outcome: 'ok', how_recorded: 'tapped', dog_ids: dog } });
});

test('neither new control is printed: the round’s Health check and Compliance’s Check one dog are hidden in print @live', async ({ page, guard }) => {
  await open(page, guard);
  await tabClick(page, '#nav button[data-go="round"]');
  await unfold(page.locator('.drow .herebtns [data-hc-open]'));
  await expect(page.locator('.drow .herebtns [data-hc-open]').first()).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.drow [data-hc-open]').first()).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'jobCals');   // its sections sit on Compliance tabs
  await expect(page.locator('[data-hc-pickbox]')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-hc-pickbox]')).toBeHidden();
});

for (const run of RUNS) {
  test.describe(`${run.touch ? 'a touch screen' : 'a mouse'} at ${run.width}px`, () => {
    if (run.touch) test.use({ hasTouch: true, isMobile: true });
    test(`usability guard at ${run.width}px: the round's Health check lines up at each line's end; the open picker on Compliance; house taps, nothing on top, no sideways scroll`, async ({ page, guard }) => {
      await open(page, guard, run.width);
      await tabClick(page, '#nav button[data-go="round"]');
      const H = run.touch ? 44 : 36;
      const hcs = page.locator('.drow .herebtns [data-hc-open]'), boxes = [];
      for (let i = 0; i < await hcs.count(); i++) { await unfold(hcs.nth(i)); await expect(hcs.nth(i)).toBeVisible(); boxes.push(await hcs.nth(i).evaluate((x) => { const r = x.getBoundingClientRect(); return { right: Math.round(r.right), h: r.height, w: r.width }; })); }
      expect(boxes.length).toBeGreaterThan(1);
      expect(new Set(boxes.map((b) => b.right)).size, 'every Health check ends at the same place').toBe(1);
      boxes.forEach((b) => { expect(b.h).toBeGreaterThanOrEqual(H); expect(b.w).toBeGreaterThanOrEqual(H); });
      let bad = (await page.evaluate(`(${U})('#main')`)).map((o) => `round: ${o.rule}: ${o.el} "${o.text}": ${o.got}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
      await tabClick(page, '#nav button[data-go="compliance"]');
      await compOpen(page, 'jobCals');   // its sections sit on Compliance tabs
      await page.locator('[data-hc-pick]').click();
      await expect(page.locator('[data-hc-who]')).toBeVisible();
      bad = bad.concat((await page.evaluate(`(${U})('#jobCals')`)).map((o) => `compliance: ${o.rule}: ${o.el} "${o.text}": ${o.got}`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
      expect(bad).toEqual([]);
    });
  });
}
