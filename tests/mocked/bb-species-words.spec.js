// The species words in the app (the owner, 4 Dec 2026: all set-up in-app). My system shows a Words card for the species the
// scheme uses; Amend fixes a word in place through the save script's record_edit, with why. A refusal keeps what she typed.
// Phone width 390. Invented rows only; pretend save script.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const test = base.extend({ world: async ({}, use) => {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' }));
  d.file('bb-species', 'BLD-species.csv', 'id,code,common_name,young_word,group_of_young_word,adult_female_word,adult_male_word,birth_event_word,active\r\nsp-dog,dog,Dog,puppy,litter,female,male,birth,yes\r\nsp-cat,cat,Cat,kitten,litter,queen,tom,birth,yes\r\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return use(d);
} });
test.use({ viewport: { width: 390, height: 844 } });

test('My system Words: Amend fixes a species word in place through record_edit, with why; a refusal keeps what she typed @regression @live', async ({ page }) => {
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, saveEnabled: true, tables: [], switches: [] }) });
    sent.push(JSON.parse(route.request().postData() || '{}'));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'edited', id: 'sp-dog' } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/#/breed/system');
  await page.locator('#signinbtn').click();
  const root = page.locator('#bbRoot');
  const card = root.locator('[data-bb-words="sp-dog"]');
  await expect(card).toContainText('Words: Dog');
  await expect(card).toContainText('Dog · puppy · litter · female · male · birth');
  await expect(root.locator('[data-bb-words="sp-cat"]')).toHaveCount(0);   // only the species the scheme uses
  await card.getByRole('button', { name: 'Amend' }).click();
  await card.getByLabel('Young', { exact: true }).fill('pup');
  await card.getByLabel('Plural', { exact: true }).fill('Dogs');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect(card).toContainText('Say why.');
  await expect(card.getByLabel('Young', { exact: true })).toHaveValue('pup');   // kept
  expect(sent).toHaveLength(0);
  await card.getByLabel('Why', { exact: true }).fill('her own words');
  await card.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'record_edit', table: 'species', record_id: 'sp-dog', reason: 'her own words', fields: { young_word: 'pup', plural_word: 'Dogs' } });
  expect(Object.keys(sent[0].fields).sort()).toEqual(['plural_word', 'young_word']);   // only what changed
  await expect(card).toContainText('Dog · Dogs · pup · litter');
});
