// The round with both the per-dog Health check and the temperature gap. The two came in apart and met in one
// block of hub CSS; this checks both stay: each dog line keeps its Health check, a due slot keeps "No reading yet", Compliance
// keeps Check one dog…, Today keeps its open breaches line, and none of the new controls prints. Invented rows; pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { unfold } = require('../support/fold-open');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_round_both/exec';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,not_in_areas';
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';

async function open(page, guard) {
  const f = guard.world.files.find((x) => x.name === 'BLD-check_type.csv');
  const content = csv(TYPE_H, ['cty-hc,t,health_check_all,Health check: all dogs,none,true,2020-01-01,,1,,,Health,per_dog,none']);
  if (f) { f.content = content; f.size = String(content.length); } else guard.world.file('bld-hc-type', 'BLD-check_type.csv', content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  await page.setViewportSize({ width: 412, height: 900 });
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, SCRIPT);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => route.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-1', at: new Date().toISOString() } }) }));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later !== 'wait');
}

test('the round keeps Health check on each dog line and No reading yet on a due slot, Compliance keeps Check one dog, Today keeps the breaches line; none prints @regression', async ({ page, guard }) => {
  await open(page, guard);
  // Today: the open breaches line sits with the two temperature lines
  await tabClick(page, '#nav button[data-go="today"]');
  await expect(page.locator('#todayChecklist .mrow', { hasText: 'No temperature out of band' })).toHaveCount(1);
  await expect(page.locator('#todayChecklist .mrow', { hasText: 'AM temperature in every cabin' }).locator('small')).toContainText('missing ');

  // The round: both controls on screen at once (morning is due all day)
  await tabClick(page, '#nav button[data-go="round"]');
  const hc = page.locator('.drow .herebtns [data-hc-open]').first();
  const none = page.locator('.tnote[data-slot="am"] [data-tnone]').first();
  await unfold(hc);
  await expect(hc).toBeVisible();
  await expect(none).toHaveText('No reading yet');
  await expect(none).toBeVisible();
  const hcSize = await hc.evaluate((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
  expect(hcSize[1]).toBeGreaterThanOrEqual(36);   // the house button height, not squeezed by the temperature CSS
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.drow [data-hc-open]').first()).toBeHidden();
  await expect(page.locator('[data-tnone]').first()).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  // Compliance: the per-dog picker opens and hides in print
  await tabClick(page, '#nav button[data-go="compliance"]');
  await compOpen(page, 'jobCals');   // its sections sit on Compliance tabs
  const card = page.locator('#jobCals [data-jcal="health_check_all"]');
  await card.getByRole('button', { name: 'Check one dog…' }).click();
  await expect(card.getByRole('combobox', { name: 'Dog to check' })).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-hc-pickbox]')).toBeHidden();
});
