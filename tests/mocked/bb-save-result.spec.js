// Breed Better "Save result" (29 Nov 2026): a check whose evidence is the job log (evidence_source BLD-check_log,
// evidence_match check_type_id=...) is saved from its Add result screen as one check_log row: that check type, the dog,
// the day and an outcome the save script accepts. The matcher text is never shown. Invented animals and rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const CRIT = 'c-prog,s-test,b-health,prog,Fits the plan,BLD-check_log,subject_id,check_type_id=cty-plan-test,outcome,happened_at,latest,,,unknown,,invented';
const POINTS = ['pp1,c-prog,in:yes|ok,5,,', 'pp2,c-prog,any,0,,'];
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

async function openCheck(page, sent) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    sent.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new' } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  await page.locator('article.dc', { hasText: 'Test Dog Two' }).locator('section.bb-sec .bb-sechd').click();
  await expect(page.locator('#bbRoot h3')).toContainText('Test Dog Two');
  const band = page.locator('details.bb-band', { hasText: 'Fits the plan' });
  await band.locator('summary').first().click();
  await band.locator('.bb-line', { hasText: 'Fits the plan' }).getByRole('button', { name: 'Open' }).click();
  const screen = page.locator('[data-bb-edit-screen]');
  await expect(screen.locator('h3')).toHaveText('Fits the plan');
  return screen;
}

test.describe('Breed Better: Save result for a job-log check', () => {
  test('Breed Better Save result: a job-log check saves one check_log row and shows no internal code @regression @live', async ({ page }) => {
    const sent = [];
    const screen = await openCheck(page, sent);
    await expect(screen).toContainText('Add result for Test Dog Two');
    await expect(screen).not.toContainText('check_type_id');
    await expect(screen).not.toContainText('cty-plan-test');
    await expect(screen.locator('select[name="outcome"] option')).toHaveText(['Yes / OK', 'Concern', 'Not done']);
    await screen.locator('select[name="outcome"]').selectOption('ok');
    await screen.getByRole('button', { name: 'Save result' }).click();
    await expect(page.locator('[data-bb-edit-screen]')).toHaveCount(0);
    const saves = sent.filter((b) => b.table === 'check_log');
    expect(saves).toHaveLength(1);
    expect(saves[0].action).toBe('add');
    expect(saves[0].fields).toMatchObject({ check_type_id: 'cty-plan-test', outcome: 'ok', how_recorded: 'typed' });
    expect(saves[0].fields.subject_id).toBeTruthy();
    expect(saves[0].fields.happened_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // the new row counts at once: the line now has its result
    await expect(page.locator('.bb-line', { hasText: 'Fits the plan' })).not.toContainText('Missing');
  });

  test('Breed Better Save result: Concern needs a note before anything is sent', async ({ page }) => {
    const sent = [];
    const screen = await openCheck(page, sent);
    await screen.locator('select[name="outcome"]').selectOption('concern');
    await screen.getByRole('button', { name: 'Save result' }).click();
    await expect(screen.locator('[data-bb-edit-msg]')).toContainText('Add a note');
    expect(sent.filter((b) => b.table === 'check_log')).toHaveLength(0);
  });
});
