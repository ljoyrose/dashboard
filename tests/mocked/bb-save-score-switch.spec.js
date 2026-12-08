// Breed Better "Save score" (4 Dec 2026): the save script keeps scores only once TABLE_ON_score_assessment is on.
// The hub asks the script's side-effect-free status (?status=1) and keeps the button greyed out, with a plain reason,
// until that switch is on, so it is never pressed only to be turned down. Invented animals and rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });

async function openDog(page, on, sent) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, saveEnabled: true, readEnabled: true, tables: [],
        switches: [{ name: 'TABLE_ON_score_assessment', action: 'score_save', file: 'BLD-score_assessment.csv + BLD-score_line.csv', on }] }) });
    }
    sent.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'sca-new', at: '2026-12-04T10:00:00Z' } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  await page.locator('article.dc[data-dog="sub-test-dog-2"]').locator('section.bb-sec .bb-sechd').click();
  await expect(page.locator('#bbRoot h3')).toContainText('Test Dog Two');
  return page.locator('#bbRoot .bb-saved');
}

test.describe('Breed Better: Save score and the save script switch', () => {
  test('Save score is greyed out with a plain reason while saving scores is switched off @regression @live', async ({ page }) => {
    const sent = [];
    const row = await openDog(page, false, sent);
    await expect(row.locator('[data-bb-score-why]')).toHaveText('Saving scores is not switched on yet.');
    await expect(row.getByRole('button', { name: 'Save score' })).toBeDisabled();
    expect(sent).toHaveLength(0);
  });

  test('Save score can be pressed once saving scores is switched on @regression @live', async ({ page }) => {
    const sent = [];
    const row = await openDog(page, true, sent);
    const btn = row.getByRole('button', { name: 'Save score' });
    await expect(btn).toBeEnabled();
    await expect(row.locator('[data-bb-score-why]')).toHaveCount(0);
    await btn.click();
    await expect.poll(() => sent.filter((b) => b.action === 'score_save').length).toBe(1);
  });
});
