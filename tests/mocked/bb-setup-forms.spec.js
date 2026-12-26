// Breed Better > More > My system set-up forms, part 1 (4 Dec 2026): with the save script's switches on, Add group opens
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

async function open(page, on, sent, asTables) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') {
      // the live script lists a plain table's switch under "tables" (key, on), not under "switches" (20 Dec 2026)
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(asTables
        ? { ok: true, saveEnabled: true, tables: KEYS.map((k) => ({ key: k, file: 'BLD-' + k + '.csv', on, mode: 'direct' })), switches: [] }
        : { ok: true, saveEnabled: true, tables: [], switches: KEYS.map((k) => ({ name: 'TABLE_ON_' + k, on })) }) });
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

test('Add group saves one row from empty boxes once the switch is on @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('[data-bb-sys-add="section:s-test"]').click();
  const form = root.locator('form[data-bb-sys-form="section"]');
  await expect(form.locator('input[name="label"]')).toHaveValue('');
  await expect(form.locator('select[name="kind"]')).toHaveValue('');
  await form.locator('input[name="label"]').fill('Pretend section');
  await form.locator('select[name="kind"]').selectOption('points');
  await form.locator('input[name="from_date"]').fill('2026-12-04');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].table).toBe('score_band');
  expect(sent[0].fields).toEqual({ label: 'Pretend section', kind: 'points', from_date: '2026-12-04', scheme_id: 's-test', key: 'pretend_section' });
  await expect(root.locator('details.bb-band', { hasText: 'Pretend section' })).toHaveCount(1);
  await expect(root.locator('[data-bb-sys-add="section:s-test"]').locator('xpath=..')).toContainText(/Saved \d{1,2}:\d\d [AP]M/);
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
  // the invented scheme does not add up to 100, so "in use" is refused, with the totals, and nothing is sent
  await expect(form.locator('[data-bb-sys-msg]')).toHaveText('Groups make 0 of 100. In use: Yes needs exactly 100.');
  expect(sent).toHaveLength(0);
  await form.locator('select[name="status"]').selectOption('draft');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].table).toBe('score_scheme');
  expect(sent[0].fields).toMatchObject({ name: 'Invented test scheme, renamed', corrects_id: 's-test', change_reason: 'clearer name', effective_from: '2026-01-01' });
  expect(sent[0].fields.status).toBeUndefined();   // "Not yet": still building, so never scored
  await expect(root.locator('[data-bb-sys="scheme"]')).toContainText('Not in use yet.');   // a part-built scheme stays in My system to keep building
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

test('Add check picks the record and its fields from lists, and saves one row with the match as field is value @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('details[data-bb-band="sys-b-health"] summary').click();
  await root.locator('[data-bb-sys-add="check:b-health"]').click();
  const form = root.locator('form[data-bb-sys-form="check"]');
  await expect(form.locator('input[name="label"]')).toHaveValue('');
  await expect(form.locator('select[name="reads"]')).toHaveValue('');
  await expect(form.locator('select[name="when_missing"]')).toHaveValue('');
  await form.locator('input[name="label"]').fill('Pretend eyes');
  await form.locator('select[name="evidence_source"]').selectOption('BLD-health_screen');
  await expect(form.locator('select[name="answer_field"] option')).toContainText(['Choose', 'test', 'grade', 'tested on']);
  await form.locator('select[name="answer_field"]').selectOption('grade');
  await form.locator('select[name="date_field"]').selectOption('tested_on');
  await form.locator('select[name="m0f"]').selectOption('test');
  await form.locator('input[name="m0v"]').fill('eyes');
  await form.locator('select[name="reads"]').selectOption('latest');
  await form.locator('select[name="when_missing"]').selectOption('unknown');
  await form.locator('input[name="from_date"]').fill('2026-12-04');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].table).toBe('score_criterion');
  expect(sent[0].fields).toEqual({ label: 'Pretend eyes', band_id: 'b-health', evidence_source: 'BLD-health_screen', answer_field: 'grade', date_field: 'tested_on',
    reads: 'latest', when_missing: 'unknown', scheme_id: 's-test', evidence_match: 'test=eyes', subject_field: 'subject_id', key: 'pretend_eyes', from_date: '2026-12-04' });
});

test('Add answer saves a list of words as one rule, and the list reads in plain words', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('details[data-bb-band="sys-b-health"] summary').click();
  await root.locator('[data-bb-sys-add="answer:c-hips-pts"]').click();
  const form = root.locator('form[data-bb-sys-form="answer"]');
  await form.locator('select[name="kind"]').selectOption('list');
  await form.locator('input[name="words"]').fill('Fair, Borderline');
  await form.locator('input[name="points"]').fill('5');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'score_point', fields: { criterion_id: 'c-hips-pts', answer_match: 'in:Fair|Borderline', points: '5', from_date: '2026-01-01' } });
  await expect(root.locator('[data-bb-sys-check="c-hips-pts"]')).toContainText('Fair or Borderline: 5 points');
});

test('Amend a check, change from a date: a new version is saved, then each of its answers again under it', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('details[data-bb-band="sys-b-health"] summary').click();
  await root.locator('[data-bb-sys-amend="check:c-hips-pts"]').click();
  const form = root.locator('form[data-bb-sys-form="check"]');
  await expect(form.locator('input[name="label"]')).toHaveValue('Hips grade');
  await form.locator('input[name="label"]').fill('Hips grade, new wording');
  await form.locator('select[name="how"]').selectOption('date');
  await form.locator('input[name="version_from"]').fill('2026-12-10');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.length).toBeGreaterThan(1);
  expect(sent[0].table).toBe('score_criterion');
  expect(sent[0].fields).toMatchObject({ key: 'hips_pts', label: 'Hips grade, new wording', from_date: '2026-12-10', evidence_match: 'test=hips' });
  expect(sent[0].fields.corrects_id).toBeUndefined();
  const answers = sent.slice(1);
  expect(answers.every((b) => b.table === 'score_point' && b.fields.criterion_id === 'scx-1' && b.fields.from_date === '2026-12-10')).toBe(true);
});

test('End a section asks for its last day and why, and saves an end row naming it', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('details[data-bb-band="sys-b-health"] summary').click();
  await root.locator('[data-bb-sys-end="section:b-health"]').click();
  const form = root.locator('form[data-bb-sys-ending]');
  await form.locator('input[name="to_date"]').fill('2026-12-31');
  await form.locator('input[name="end_reason"]').fill('no longer scored');
  await form.getByRole('button', { name: 'End' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'score_band', fields: { corrects_id: 'b-health', to_date: '2026-12-31', end_reason: 'no longer scored', change_reason: 'no longer scored', scheme_id: 's-test', key: 'health', label: 'Health' } });
});

test('My system shows the running totals, and they update as she types a group\'s value @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await expect(root.locator('[data-bb-sys-total="s-test"]')).toHaveText('Groups: 0 of 100. Not finished.');
  await expect(root.locator('[data-bb-sys-band-total="b-health"]')).toHaveText('15 of 0');
  await root.locator('details[data-bb-band="sys-b-health"] summary').click();
  await root.locator('[data-bb-sys-amend="section:b-health"]').click();
  const form = root.locator('form[data-bb-sys-form="section"]');
  await expect(form.locator('[data-bb-sys-live="points_in_band"]')).toHaveText('Groups: 0 of 100');
  await form.locator('input[name="points_in_band"]').fill('70');
  await expect(form.locator('[data-bb-sys-live="points_in_band"]')).toHaveText('Groups: 70 of 100');
});

test('Move a check from a points group to a must-pass group: it keeps its key and settings, its answers travel and give pass or fail @regression @live', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('details[data-bb-band="sys-b-health"] summary').click();
  await root.locator('[data-bb-sys-move="check:c-hips-pts"]').click();
  const form = root.locator('form[data-bb-sys-moving]');
  await form.locator('select[name="band_id"]').selectOption('b-gate');
  // the top-points answer starts as pass and "anything else" as fail; the others wait for her
  await expect(form.locator('select[name="ans0_gate"]')).toHaveValue('pass');
  await expect(form.locator('select[name="ans1_gate"]')).toHaveValue('');
  await expect(form.locator('select[name="ans2_gate"]')).toHaveValue('fail');
  await expect(form.locator('input[name="ans0_pts"]')).toBeHidden();
  await form.locator('input[name="version_from"]').fill('2026-12-10');
  await form.locator('input[name="change_reason"]').fill('hips now must pass');
  await form.getByRole('button', { name: 'Move' }).click();
  await expect(form.locator('[data-bb-sys-msg]')).toContainText('pass, fail or not decided');
  expect(sent).toHaveLength(0);
  await form.locator('select[name="ans1_gate"]').selectOption('pass');
  await form.getByRole('button', { name: 'Move' }).click();
  await expect.poll(() => sent.length).toBe(4);
  expect(sent[0]).toMatchObject({ table: 'score_criterion', fields: { key: 'hips_pts', label: 'Hips grade', band_id: 'b-gate', from_date: '2026-12-10', evidence_match: 'test=hips' } });
  expect(sent[0].fields.corrects_id).toBeUndefined();
  expect(sent.slice(1).map((b) => [b.fields.criterion_id, b.fields.answer_match, b.fields.gate_outcome, b.fields.points])).toEqual([
    ['scx-1', 'is:Excellent', 'pass', undefined], ['scx-1', 'is:Good', 'pass', undefined], ['scx-1', 'any', 'fail', undefined]]);
});

test('Move a check from a must-pass group to a points group: the answers keep their words and she fills the points', async ({ page }) => {
  const sent = [];
  const root = await open(page, true, sent);
  await root.locator('details[data-bb-band="sys-b-gate"] summary').click();
  await root.locator('[data-bb-sys-move="check:c-hips-gate"]').click();
  const form = root.locator('form[data-bb-sys-moving]');
  await form.locator('select[name="band_id"]').selectOption('b-health');
  await expect(form.locator('input[name="ans0_pts"]')).toHaveValue('');
  await form.locator('input[name="version_from"]').fill('2026-12-10');
  await form.locator('input[name="change_reason"]').fill('scored instead');
  await form.getByRole('button', { name: 'Move' }).click();
  await expect(form.locator('[data-bb-sys-msg]')).toContainText('Give the points for each answer');
  await form.locator('input[name="ans0_pts"]').fill('15');
  await form.locator('input[name="ans1_pts"]').fill('0');
  await form.getByRole('button', { name: 'Move' }).click();
  await expect.poll(() => sent.length).toBe(3);
  expect(sent.slice(1).map((b) => [b.fields.answer_match, b.fields.points, b.fields.gate_outcome])).toEqual([['in:Excellent|Good', '15', undefined], ['any', '0', undefined]]);
});

test('the switch is read from the tables list of the script too, as the live script sends it @regression', async ({ page }) => {
  const sent = [];
  const on = await open(page, true, sent, true);
  await expect(on.locator('[data-bb-sys-add="section:s-test"]')).toBeEnabled();
  await expect(on.locator('[data-bb-sys-amend="scheme:s-test"]')).toBeEnabled();
});
test('a table switched off in the tables list still says set-up saving is not on @regression', async ({ page }) => {
  const sent = [];
  const off = await open(page, false, sent, true);
  await expect(off.locator('[data-bb-sys-add="section:s-test"]')).toBeDisabled();
  await expect(off.locator('[data-bb-sys-add="section:s-test"]').locator('xpath=..')).toContainText('Saving set-up is not switched on yet.');
});
