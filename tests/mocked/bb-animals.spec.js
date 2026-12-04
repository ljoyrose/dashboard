// Animals inside Breed Better (the owner, 4 Dec 2026): Add a new animal and enrol it from a date; Edit its name, sex and date
// of birth; Archive (end the enrolment from a date, with a reason) and make it Active again; the Current status result form
// offers her own status words, never a text box. Phone width 390. Invented rows only; pretend save script.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const test = base.extend({ world: async ({}, use) => {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => d.file('bb-' + i, f, fs.readFileSync(path.join(BB, f), 'utf8'), { parents: [IDS.bld], driveId: 'drv-alpha1' }));
  d.file('bb-species', 'BLD-species.csv', 'id,code,common_name,young_word,group_of_young_word,active\r\nsp-dog,dog,Dog,puppy,litter,yes\r\n', { parents: [IDS.bld], driveId: 'drv-alpha1' });
  return use(d);
} });
test.use({ viewport: { width: 390, height: 844 } });

async function open(page, sent, hash, switches) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, saveEnabled: true, tables: [], switches: switches || [] }) });
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: (b.action === 'subject_create' ? 'sub-new-' : 'lnk-') + sent.length, at: '2026-12-04T10:00:00Z' } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/#/breed/' + (hash || 'dogs'));
  await page.locator('#signinbtn').click();
  const root = page.locator('#bbRoot');
  await expect(root.locator('.bb-tabs')).toBeVisible();
  return root;
}
const act = (sent, a) => sent.filter((b) => b.action === a);

test('Add in Breed Better: a new animal is created and enrolled from the date she picks @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, sent);
  await root.getByRole('button', { name: 'Add', exact: true }).click();
  const box = root.locator('[data-bb-addbox]');
  await expect(box).toContainText('Add a dog');
  await box.locator('#adName').fill('Invented New');
  await box.locator('#adSex').selectOption('F');
  await box.locator('#adDob').fill('2026-10-01');
  await box.locator('#adFrom').fill('2026-12-01');
  await expect(box.locator('#adColour')).toHaveCount(0);   // no typed colour: the save keeps colours by their row only
  await box.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(act(sent, 'subject_create')[0].fields).toMatchObject({ name: 'Invented New', sex: 'F', dob: '2026-10-01', species: 'sp-dog' });
  expect(act(sent, 'link_add')[0].fields).toMatchObject({ from_table: 'subject', from_id: 'sub-new-1', role: 'enrolled_in', to_table: 'score_scheme', to_id: 's-test', from_date: '2026-12-01' });
  await expect(root.locator('[data-bb-addbox]')).toHaveCount(0);
  const box44 = await root.getByRole('button', { name: 'Add', exact: true }).boundingBox();
  expect(box44.height).toBeGreaterThanOrEqual(44);
});

test('Edit an enrolled animal: name, sex and date of birth go through dog_details @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, sent, 'score.sub-test-dog-1');
  await root.locator('[data-bb-ed="sub-test-dog-1"]').click();
  const form = root.locator('[data-bb-ed-form="sub-test-dog-1"]');
  await expect(form.locator('[data-bb-ed-f="name"]')).toHaveValue('Test Dog One');
  await form.locator('[data-bb-ed-f="name"]').fill('Test Dog Renamed');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ action: 'dog_details', fields: { subject_id: 'sub-test-dog-1', name: 'Test Dog Renamed', sex: 'F', dob: '2022-03-01' } });
});

test('Archive ends the enrolment from her date with a reason; in the Archive, Active enrols it again and Edit is there @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, sent, 'score.sub-test-dog-2');
  const sw = root.locator('[data-bb-animal="sub-test-dog-2"]');
  await expect(sw.getByRole('button', { name: 'Active' })).toHaveAttribute('aria-pressed', 'true');
  await sw.getByRole('button', { name: 'Archived' }).click();
  const form = root.locator('[data-bb-arch-form="sub-test-dog-2"]');
  await form.locator('[data-bb-arch-to]').fill('2026-11-30');
  await form.getByRole('button', { name: 'Archive' }).click();
  await expect(root).toContainText('Say why.');
  expect(sent).toHaveLength(0);
  await form.locator('[data-bb-arch-why]').fill('retired');
  await form.getByRole('button', { name: 'Archive' }).click();
  await expect.poll(() => act(sent, 'link_end').length).toBe(1);
  expect(act(sent, 'link_end')[0].fields).toMatchObject({ to_date: '2026-11-30', reason: 'retired' });
  await page.goto('cdhub/#/breed/archive');
  const row = root.locator('.bb-arch', { hasText: 'Test Dog Two' });
  await expect(row.getByRole('button', { name: 'Archived' })).toHaveAttribute('aria-pressed', 'true');
  await expect(row.getByRole('button', { name: 'Edit' })).toBeVisible();
  const before = act(sent, 'link_add').length;
  await row.getByRole('button', { name: 'Active' }).click();
  await expect.poll(() => act(sent, 'link_add').length).toBe(before + 1);
  expect(act(sent, 'link_add').pop().fields).toMatchObject({ from_id: 'sub-test-dog-2', role: 'enrolled_in', to_id: 's-test' });
});

test('the Current status result form offers her status words, not a text box, with plain labels; Save stays off while the switch is off @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, sent, 'score.sub-test-dog-1');
  await root.locator('details.bb-band', { hasText: 'Status' }).locator('summary').click();
  await root.locator('[data-bb-edit="c-status"]').click();
  const screen = root.locator('[data-bb-edit-screen="c-status"]');
  await expect(screen.locator('input[type="text"][name="answer"]')).toHaveCount(0);
  await expect(screen.getByRole('radio', { name: 'active' })).toBeChecked();
  await expect(screen.locator('legend')).toHaveText('Status');
  await expect(screen.locator('input[type="date"][name="on"]')).toHaveCount(0);   // this check has no date field
  await expect(screen).toContainText('own status: it changes everywhere, not only in Breed Better.');
  await expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await expect(screen).toContainText('Changing the status is not switched on yet.');
  await expect(screen).not.toContainText(/\bstate\b|from date/);
});

// The owner, 4 Dec 2026: with the save script's TABLE_ON_subject_status on, Save works. The animal's own status is one new
// subject_status row from the date she picks (owner only, append only); the screen closes and the new status shows.
test('with the status switch on, Save keeps her pick as a new status row from the date she picks @regression @live', async ({ page, world }) => {
  const st = world.files.find((x) => x.name === 'BLD-subject_status.csv' && !x.trashed);
  st.content = 'subject_id,state,from_date\r\nsub-test-dog-1,active,2026-01-01\r\nsub-test-dog-2,active,2026-01-01\r\nsub-test-pup-1,retired,2026-01-01\r\n';
  st.size = String(st.content.length);
  const sent = [];
  const root = await open(page, sent, 'score.sub-test-dog-1', [{ name: 'TABLE_ON_subject_status', on: true }]);
  await root.locator('details.bb-band', { hasText: 'Status' }).locator('summary').click();
  await root.locator('[data-bb-edit="c-status"]').click();
  const screen = root.locator('[data-bb-edit-screen="c-status"]');
  await screen.getByRole('radio', { name: 'retired' }).check();
  await screen.locator('input[type="date"][name="from"]').fill('2026-12-01');
  const save = screen.getByRole('button', { name: 'Save' });
  await expect(save).toBeEnabled();
  expect((await save.boundingBox()).height).toBeGreaterThanOrEqual(44);
  await save.click();
  await expect.poll(() => sent.filter((b) => b.table === 'subject_status').length).toBe(1);
  expect(sent.filter((b) => b.table === 'subject_status')[0].fields).toEqual({ subject_id: 'sub-test-dog-1', state: 'retired', from_date: '2026-12-01' });
  await expect(root.locator('[data-bb-edit-screen="c-status"]')).toHaveCount(0);
});
