// SAVE SWITCHES (4 Dec 2026: 30 Fit to Breed records were made while fit_to_breed was switched off on the save script; each
// was refused TABLE_OFF and kept on the phone for ever). The first "switched off" answer is not kept and says so; then saves
// to that table are not sent, kept or offered. A kept entry refused later names its table and says why. Invented rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const CRIT = ['c-prog,s-test,b-health,prog,Fits the plan,BLD-check_log,subject_id,check_type_id=cty-plan-test,outcome,happened_at,latest,,,unknown,,invented',
  'c-handle,s-test,b-health,handle,Handling,BLD-fit_to_breed,subject_id,,handling_finding,assessed_on,latest,,,unknown,,invented'].join('\n');
const POINTS = ['pp1,c-prog,in:yes|ok,5,,', 'pp2,c-prog,any,0,,', 'ph1,c-handle,is:tolerant,15,,', 'ph2,c-handle,is:some_concern,5,,', 'ph3,c-handle,any,0,,'];
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    let text = fs.readFileSync(path.join(BB, f), 'utf8');
    if (f === 'BLD-score_criterion.csv') text = text.trimEnd() + '\n' + CRIT + '\n';
    if (f === 'BLD-score_point.csv') text = text.trimEnd() + '\n' + POINTS.join('\n') + '\n';
    d.file('bb-' + i, f, text, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });

async function openCheck(page, sent, label) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    if (b.table === 'fit_to_breed') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'TABLE_OFF', message: 'That table is switched off.' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new' } }) });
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
  const band = page.locator('details.bb-band', { hasText: label });
  await band.locator('summary').first().click();
  const line = band.locator('.bb-line', { hasText: label });
  if (!(await line.first().isVisible())) await band.locator('details summary', { hasText: 'Show done' }).first().click();
  await line.getByRole('button', { name: 'Open' }).click();
  return page.locator('[data-bb-edit-screen]');
}
const box = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.body && x.body.table));
const OFF = 'Can’t save yet: Fit to Breed is switched off on the save script';

test('a save to a table switched off on the save script makes one try, keeps nothing, and is then not offered: many dogs and one @regression', async ({ page }) => {
  const sent = [];
  const screen = await openCheck(page, sent, 'Handling');
  await screen.getByRole('button', { name: 'Same result for many dogs' }).click();
  const many = page.locator('[data-bb-many-screen]');
  expect(await many.locator('input[name="dog"]').count()).toBeGreaterThan(1);
  await many.locator('input[name="on"]').fill('2026-08-13');
  await many.locator('select[name="answer"]').selectOption('tolerant');
  await many.getByRole('button', { name: 'Save for the ticked dogs' }).click();
  await expect(page.locator('[data-bb-many-msg]')).toHaveText(OFF);
  expect(sent.filter((b) => b.table === 'fit_to_breed')).toHaveLength(1);   // one try, not one per dog
  expect(await box(page)).not.toContain('fit_to_breed');                    // nothing kept on the phone
  const manyBtn = page.locator('[data-bb-many-screen] button[type="submit"]');
  await expect(manyBtn).toBeDisabled();
  await expect(manyBtn).toHaveText(OFF);
  await page.locator('[data-bb-many-screen]').getByRole('button', { name: 'Back' }).click();
  const one = page.locator('[data-bb-edit-screen] button[type="submit"]');
  await expect(one).toBeDisabled();
  await expect(one).toHaveText(OFF);
  // any caller of the shared save: not sent and not kept while it is off
  const r = await page.evaluate(() => sinkPost('fit_to_breed', { subject_id: 'sub-test-dog-1', assessed_on: '2026-08-13', handling_finding: 'tolerant' }));
  expect(r).toMatchObject({ ok: false, code: 'TABLE_OFF', kept: false });
  expect(await page.evaluate((x) => sinkMsg(x), r)).toBe(OFF);
  expect(sent.filter((b) => b.table === 'fit_to_breed')).toHaveLength(1);
  // a table that is on still saves
  const ok = await page.evaluate(() => sinkPost('check_log', { check_type_id: 'cty-plan-test', subject_id: 'sub-test-dog-2', happened_at: '2026-08-13', outcome: 'ok' }));
  expect(ok.ok).toBe(true);
});

test('a kept save answered switched off names its table in the outbox and says switched off, not Other or waiting for update @regression', async ({ page }) => {
  const sent = [];
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.outbox', JSON.stringify([{ id: 'rid-kept-ftb-1', at: new Date().toISOString(), body: { v: 1, request_id: 'rid-kept-ftb-1', table: 'fit_to_breed', action: 'add', fields: { subject_id: 'sub-test-dog-2', assessed_on: '2026-08-13', handling_finding: 'tolerant' } } }]));
  });
  await openCheck(page, sent, 'Handling');
  await page.evaluate(() => hubFlush());
  await expect.poll(() => sent.filter((b) => b.request_id === 'rid-kept-ftb-1').length).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => { const a = JSON.parse(localStorage.getItem('cdhub.outbox') || '[]'); return a[0] && HUB_WHY_WORDS[a[0].why]; })).toBe('Switched off on the save script');
  expect(await page.evaluate(() => hubWhatOf(JSON.parse(localStorage.getItem('cdhub.outbox'))[0].body))).toBe('Fit to Breed');
  const bar = page.locator('#hub-outbox');
  await expect(bar).toContainText('Fit to Breed');
  await expect(bar).not.toContainText('Other');
  await expect(bar).not.toContainText('Waiting for update');
});
