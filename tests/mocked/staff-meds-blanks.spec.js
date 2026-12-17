// "No reason given (N)" on a dog scan in the staff app (the owner, 17 Dec 2026: every reason is optional, so the ones left
// blank are listed to fill in later). The count uses the rows already read; blanks.js loads on the first tap; Fill, Remove
// and Undo are NEW rows (corrects_id) through the staff save line. Pretend rooms, dogs, courses; fake code and save address.
const { test, expect } = require('../support/test');

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
function tables() {
  return {
    area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }, { id: 'dog-2', name: 'Pretend B' }],
    occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }, { subject_id: 'dog-2', area_id: 'area-1', moved_in: '2026-10-01' }],
    subject_status: [], check_type: [{ id: 'cty-toys', type_key: 'toys', label: 'Toys', target: 'none', active: 'true', effective_from: '2026-01-01' }],
    check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [],
    qr_tag: [{ tag: 'DOG2TAG2', kind: 'subject', ref_id: 'dog-1', active: 'true' }, { tag: 'RM22TAG2', kind: 'area', ref_id: 'area-1', active: 'true' }],
    med_course: [
      { id: 'mcr-1', subject_id: 'dog-1', product: 'Pretend tablet', dose_volume: '1 tablet', route: 'Oral', times: '06:00', start_on: '2026-11-20', days: '3' },
      { id: 'mcr-2', subject_id: 'dog-1', product: 'Pretend tablet', dose_volume: '1 tablet', route: 'Oral', times: '06:00', start_on: '2026-11-20', days: '3', end_on: '2026-11-21', corrects_id: 'mcr-1', end_reason: 'No reason given' },
      { id: 'mcr-3', subject_id: 'dog-1', product: 'Pretend paste', dose_volume: '1 pea', route: 'Oral', times: '18:00', start_on: '2026-12-01', days: '1' }   // due today: keeps the dog scan on its jobs
    ],
    dispense: [
      { id: 'dsp-1', subject_id: 'dog-1', given_on: '2026-11-25', product: 'Pretend drops', dose_volume: '1 drop', outcome: 'not_given', planned_at: '2026-11-25T08:00' },
      { id: 'dsp-2', subject_id: 'dog-1', given_on: '2026-11-26', product: 'Pretend drops', dose_volume: '1 drop', outcome: 'not_given', outcome_reason: 'Dog refused' },
      { id: 'dsp-3', subject_id: 'dog-2', given_on: '2026-11-26', product: 'Pretend drops', dose_volume: '1 drop', outcome: 'not_given' }
    ]
  };
}

async function setup(page, answer) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  const sent = [], got = [], T = tables();
  page.on('request', (r) => got.push(r.url()));
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: ['check_log', 'dispense', 'med_course', 'occupancy'].map((key) => ({ key, on: true, mode: 'direct' })), version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: T[b.table] || [], tables: T } } });
    sent.push(b);
    return route.fulfill({ headers: CORS, json: (answer && answer(b, sent.length)) || { ok: true, result: { status: 'saved', id: 'new-' + sent.length } } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  return { sent, got };
}

test('staff dog scan: No reason given (2) with no fetch on open; Fill sends a correction with the reason and the count drops @regression @live', async ({ page }) => {
  const { sent, got } = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const btn = page.locator('[data-k="med-blanks"]');
  await expect(btn).toHaveText('No reason given (2)');          // dsp-1 not given, blank; mcr-2 stopped with no reason; dsp-2 has one; dsp-3 is another dog
  expect(got.filter((u) => /blanks\.js/.test(u))).toHaveLength(0);
  await btn.click();
  const rows = page.locator('[data-k="blk-row"]');
  await expect(rows).toHaveCount(2);
  const dose = page.locator('[data-k="blk-row"][data-id="dsp-1"]');
  await dose.getByLabel('Reason', { exact: true }).fill('Vet said skip');
  await dose.getByRole('button', { name: 'Fill' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'dispense', action: 'add', fields: { corrects_id: 'dsp-1', subject_id: 'dog-1', outcome: 'not_given', outcome_reason: 'Vet said skip', planned_at: '2026-11-25T08:00' } });
  await expect(page.locator('[data-k="blk-done"][data-id="dsp-1"]')).toContainText('Reason saved');
  await expect(btn).toHaveText('No reason given (1)');
});

test('staff: Fill on a stopped course saves the reason as end_reason on the course list @regression', async ({ page }) => {
  const { sent } = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-k="med-blanks"]').click();
  const course = page.locator('[data-k="blk-row"][data-id="mcr-2"]');
  await expect(course).toContainText('Course stopped');
  await expect(course.locator('[data-blk="remove"]')).toHaveCount(0);   // already ended: Fill only
  await course.getByLabel('Reason', { exact: true }).fill('Course finished early');
  await course.getByRole('button', { name: 'Fill' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'med_course', action: 'add', fields: { corrects_id: 'mcr-2', subject_id: 'dog-1', end_reason: 'Course finished early' } });
});

test('staff: Remove ends the dose with the quick reason, and Undo sends a new row restoring it @regression', async ({ page }) => {
  const { sent } = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-k="med-blanks"]').click();
  const dose = page.locator('[data-k="blk-row"][data-id="dsp-1"]');
  await dose.getByLabel('Remove: why (optional)').selectOption('Entered by mistake');
  await dose.getByRole('button', { name: 'Remove' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ corrects_id: 'dsp-1', end_reason: 'Entered by mistake', source: 'App, no reason list' });
  const done = page.locator('[data-k="blk-done"][data-id="dsp-1"]');
  await expect(done).toContainText('Removed');
  await done.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1].fields).toMatchObject({ corrects_id: 'new-1', outcome: 'not_given', product: 'Pretend drops' });
  expect(sent[1].fields.end_reason).toBeUndefined();
  await expect(page.locator('[data-k="blk-row"][data-id="new-2"]')).toHaveCount(1);   // the restored dose is a new row, a blank again, so listed again
});

test('staff: a refused Fill says why, loudly, and the same press can be sent again @regression', async ({ page }) => {
  const { sent } = await setup(page, (b, n) => n === 1 ? { ok: false, code: 'INVALID', message: 'Some details need fixing.', fields: { corrects_id: 'That dose has already been amended or removed. Change the newer one.' } } : null);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.locator('[data-k="med-blanks"]').click();
  const dose = page.locator('[data-k="blk-row"][data-id="dsp-1"]');
  await dose.getByLabel('Reason', { exact: true }).fill('Vet said skip');
  await dose.getByRole('button', { name: 'Fill' }).click();
  await expect(dose.locator('[data-k="blk-msg"]')).toHaveText('Not saved: That dose has already been amended or removed. Change the newer one.');
  await expect(dose.getByRole('button', { name: 'Fill' })).toBeEnabled();
  await dose.getByRole('button', { name: 'Fill' }).click();
  await expect.poll(() => sent.length).toBe(2);
  await expect(page.locator('[data-k="blk-done"][data-id="dsp-1"]')).toContainText('Reason saved');
});

test('staff: a room scan shows no blanks button (it is per dog)', async ({ page }) => {
  await setup(page);
  await page.goto('cdhub/staff/#s/RM22TAG2');
  await expect(page.getByRole('heading', { name: 'Medicines due' })).toBeVisible();
  await expect(page.locator('[data-k="med-blanks"]')).toHaveCount(0);
});
