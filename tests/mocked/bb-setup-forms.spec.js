// Breed Better > More > My system set-up forms, part 1 (4 Dec 2026): with the save script's switches on, Add section opens
// empty boxes and saves one score_band row; Amend on the scheme shows her own values and saves a fix of that row with a
// reason. With the switches off nothing can be pressed. Invented rows only; pretend save script.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });
const KEYS = ['score_scheme', 'score_band', 'score_criterion', 'score_point'];

async function open(page, on, sent) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, saveEnabled: true, tables: [],
        switches: KEYS.map((k) => ({ name: 'TABLE_ON_' + k, on })) }) });
    }
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'scx-' + sent.length, at: '2026-12-04T10:00:00Z' } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/#/breed/system');
  await page.locator('#signinbtn').click();
  const root = page.locator('#bbRoot');
  await expect(root.locator('h3')).toHaveText('My system');
  return root;
}

test('Add section saves one row from empty boxes once the switch is on @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('[data-bb-sys-add="section:s-test"]').click();
  const form = root.locator('form[data-bb-sys-form="section"]');
  await expect(form.locator('input[name="label"]')).toHaveValue('');
  await expect(form.locator('select[name="kind"]')).toHaveValue('');
  await form.locator('input[name="label"]').fill('Pretend section');
  await form.locator('select[name="kind"]').selectOption('points');
  await form.locator('input[name="effective_from"]').fill('2026-12-04');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].table).toBe('score_band');
  expect(sent[0].fields).toEqual({ label: 'Pretend section', kind: 'points', effective_from: '2026-12-04', scheme_id: 's-test', key: 'pretend_section' });
  await expect(root.locator('details.bb-band', { hasText: 'Pretend section' })).toHaveCount(1);
  await expect(root.locator('[data-bb-sys-add="section:s-test"]').locator('xpath=..')).toContainText(/Saved \d\d:\d\d/);
});

test('Amend on the scheme shows her own values and saves a fix of that row with a reason', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('[data-bb-sys-amend="scheme:s-test"]').click();
  const form = root.locator('form[data-bb-sys-form="scheme"]');
  await expect(form.locator('input[name="name"]')).toHaveValue('Invented test scheme');
  await form.locator('input[name="name"]').fill('Invented test scheme, renamed');
  await form.locator('input[name="change_reason"]').fill('clearer name');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].table).toBe('score_scheme');
  expect(sent[0].fields).toMatchObject({ name: 'Invented test scheme, renamed', corrects_id: 's-test', change_reason: 'clearer name', effective_from: '2026-01-01', status: 'active' });
  await expect(root.locator('[data-bb-sys="scheme"] .bb-strong').first()).toContainText('Invented test scheme, renamed');
});

test('with the switches off, Add and Amend cannot be pressed and say why', async ({ page }) => {
  const sent = [];
  const root = await open(page, false, sent);
  await expect(root.locator('[data-bb-sys-add="section:s-test"]')).toBeDisabled();
  await expect(root.locator('[data-bb-sys-add="section:s-test"]').locator('xpath=..')).toContainText('Saving set-up is not switched on yet.');
  await expect(root.locator('[data-bb-sys-amend="scheme:s-test"]')).toBeDisabled();
  expect(sent).toHaveLength(0);
});
