// SOP card dog list (owner 4 Dec 2026: a long list of per-dog tick boxes with no controls). Select all and Clear, a count,
// Find on a long list, dogs already done shown as done, and the save status beside the button. Invented rows only.
const { tabClick } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop';
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-sop-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
// n more invented dogs on site: copies of the first sample dog's subject and room rows with new ids and names
function moreDogs(world, n) {
  ['BLD-subject.csv', 'BLD-occupancy.csv', 'BLD-subject_status.csv'].forEach((name) => {
    const f = world.files.find((x) => x.name === name); if (!f) return;
    const lines = f.content.split(/\r?\n/).filter(Boolean), src = lines.filter((l) => l.includes('sub-test-dog-1'));
    for (let i = 1; i <= n; i++) src.forEach((l) => lines.push(l.replace(/sub-test-dog-1/g, 'sub-extra-' + i).replace(/^([^,]+)/, '$1-x' + i).replace(/Test Dog One/g, 'Extra Dog ' + i)));
    f.content = lines.join('\r\n') + '\r\n'; f.size = String(f.content.length);
  });
}

test('SOP dog list: Select all and Clear, a count, Find on a long list, done dogs stay shown as done, ✓ Saved beside the button @regression @live', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-chip,t,microchip_check,Microchip checked,dog,true,2020-01-01,,365,,,Microchip Audit']));
  moreDogs(guard.world, 9);
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-' + sent.length, at: new Date().toISOString(), who: 'Test Owner' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="sops"]');
  await page.locator('[data-sop-open="Microchip Audit"]').click();
  const box = page.locator('[data-sop-record="microchip_check"]');
  const ticks = box.locator('[data-sop-tick="microchip_check"]');
  const n = await ticks.count();
  expect(n).toBeGreaterThanOrEqual(10);
  const count = box.locator('[data-sop-count="microchip_check"]');
  await expect(count).toHaveText(n + ' ticked · 0 of ' + n + ' done');
  await box.getByRole('button', { name: 'Clear' }).click();
  await expect(count).toHaveText('0 ticked · 0 of ' + n + ' done');
  await expect(box.locator('[data-sop-tick]:checked')).toHaveCount(0);
  const find = box.locator('[data-sop-find="microchip_check"]');
  await find.fill('Extra Dog 1');   // Extra Dog 1 (and none of the others but a 1x name)
  const shown = box.locator('[data-sop-row]:visible');
  const m = await shown.count();
  expect(m).toBeGreaterThan(0); expect(m).toBeLessThan(n);
  await box.getByRole('button', { name: 'Select all' }).click();   // only the rows shown
  await expect(count).toHaveText(m + ' ticked · 0 of ' + n + ' done');
  await find.fill('');
  await expect(box.locator('[data-sop-row]:visible')).toHaveCount(n);
  // 44 px rows, 8 px apart
  const a = await box.locator('[data-sop-row]').nth(0).boundingBox(), b = await box.locator('[data-sop-row]').nth(1).boundingBox();
  expect(a.height).toBeGreaterThanOrEqual(44);
  expect(b.y - (a.y + a.height)).toBeGreaterThanOrEqual(8);
  // save the ticked ones: they stay in the list, shown done, and the status sits beside the button
  await box.locator('[data-sop-save="microchip_check"]').click();
  await expect.poll(() => sent.length).toBe(m);
  const again = page.locator('[data-sop-record="microchip_check"]');
  await expect(again.locator('[data-sop-was]')).toHaveCount(m);
  await expect(again.locator('.sop-done [data-sop-how]').first()).toHaveText('\u2713 done');   // its own record, not via all dogs
  await expect(again.locator('[data-sop-count]')).toHaveText((n - m) + ' ticked · ' + m + ' of ' + n + ' done');
  const row = again.locator('[data-sop-save="microchip_check"]').locator('xpath=..');
  await expect(row.locator('[data-sop-msg] [data-saved="good"]')).toBeVisible();   // ✓ Saved beside the button after the card is drawn again
});

// Crawl 14 Dec 2026: on a record where every dog is already ticked, Select all changed nothing and said nothing.
test('SOP dog list: Select all when every dog is already ticked says so, and Clear twice says none is selected @regression', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-chip,t,microchip_check,Microchip checked,dog,true,2020-01-01,,365,,,Microchip Audit']));
  moreDogs(guard.world, 2);
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="sops"]');
  await page.locator('[data-sop-open="Microchip Audit"]').click();
  const box = page.locator('[data-sop-record="microchip_check"]');
  const count = box.locator('[data-sop-count="microchip_check"]');
  const n = await box.locator('[data-sop-tick="microchip_check"]').count();
  await expect(count).toHaveText(n + ' ticked · 0 of ' + n + ' done');
  await box.getByRole('button', { name: 'Select all' }).click();
  await expect(count).toHaveText('All are already selected.');
  await box.getByRole('button', { name: 'Clear' }).click();
  await expect(count).toHaveText('0 ticked · 0 of ' + n + ' done');
  await box.getByRole('button', { name: 'Clear' }).click();
  await expect(count).toHaveText('None is selected.');
});
