// No-move: an add form on Compliance leaves its Save button and everything above or beside it in place, while saving,
// once saved and once refused. Invented rows; pretend save script.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { markAbove, movedSince } = require('../support/no-move');

const csv = (h) => h + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const SINK = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
const CASES = [
  { k: 'inspection', fold: 'compInspections', fill: async (box) => { await box.locator('input[name="inspection_date"]').fill('2026-11-20'); await box.locator('input[name="authority"]').fill('Pretend council'); } },
  { k: 'credential', fold: 'compState', fill: async (box) => { await box.locator('input[name="label"]').fill('Pretend requirement'); } },
  { k: 'rule', fold: 'compAdd', save: '#brSave', msg: '#brMsg', fill: async (box, page) => {
    const v = await page.locator('#brKey option').nth(1).getAttribute('value');
    await page.locator('#brKey').selectOption(v); await page.locator('#brVal').fill('7'); } },
];
for (const c of CASES) for (const outcome of ['saved', 'refused']) {
  test('Compliance add ' + c.k + ': Save and everything above it stay put once ' + outcome + ' @regression', async ({ page, guard }) => {
    let release; const gate = new Promise((r) => { release = r; });
    await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
      await gate;
      const j = outcome === 'saved' ? { ok: true, result: { status: 'saved', id: 'new-1' } } : { ok: false, error: 'pretend refusal' };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) });
    });
    await page.addInitScript((u) => { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); }, SINK);
    put(guard.world, 'BLD-inspection.csv', csv('id,tenant_id,kind,authority,inspection_date,outcome_summary,visibility,source'));
    put(guard.world, 'BLD-credential.csv', csv('id,tenant_id,label,area_id,sop,crucial,issuer,source'));
    await HUBS.cdhub.open(page, guard);
    await tabClick(page, '#nav button[data-go="compliance"]');
    await compOpen(page, c.fold);
    const box = page.locator('details[data-add="' + c.k + '"]');
    if (!c.save) await box.locator('summary').click();
    await c.fill(box, page);
    const save = c.save ? page.locator(c.save) : box.locator('[data-comp-save]');
    expect(await markAbove(page, save, '#' + c.fold)).toBeGreaterThan(3);
    await save.click();
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // while saving
    release();
    await expect(page.locator(c.msg || 'details[data-add="' + c.k + '"] [data-comp-msg]')).not.toHaveText(/^(\s*|Saving.*)$/);
    await page.waitForTimeout(300);
    expect(await movedSince(page)).toEqual([]);   // once answered
  });
}
