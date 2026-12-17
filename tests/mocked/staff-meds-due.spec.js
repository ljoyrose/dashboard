// Course doses on The Board (staff phones), owner 1 Dec 2026 / OVERSEER 13: a dose planned today for a dog here shows on
// its jobs with Given and Not given (a reason). Given saves one dispense row with the course and the slot; a dose given
// after the owner's missed time saves as late. Pretend rooms, dogs and courses; fake code and fake save address only.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404|ERR_INTERNET_DISCONNECTED/] });   // the no-signal test cuts sends off on purpose

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }, { id: 'dog-2', name: 'Pretend B' }],
  occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }, { subject_id: 'dog-2', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_type: [{ id: 'cty-toys', type_key: 'toys', label: 'Toys', target: 'none', active: 'true', effective_from: '2026-01-01' }],
  check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [],
  qr_tag: [{ tag: 'DOG2TAG2', kind: 'subject', ref_id: 'dog-1', active: 'true' }],
  med_course: [
    { id: 'mcr-1', subject_id: 'dog-1', product: 'Pretend tablet', dose_volume: '1 tablet', route: 'Oral', times: '06:00|18:00', start_on: '2026-12-01', days: '3' },
    { id: 'mcr-2', subject_id: 'dog-2', product: 'Pretend drops', dose_volume: '1 drop', route: 'Topical', times: '08:00', start_on: '2026-12-01', days: '3' }
  ],
  dispense: []
};

async function setup(page, net, words, refuse, on) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  const sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }, { key: 'dispense', on: true, mode: 'direct' }, { key: 'occupancy', on: true, mode: 'direct' }].concat((on || []).map((key) => ({ key, on: true, mode: 'direct' }))), version: 'test' } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && (!TABLES[b.table] || (refuse || []).includes(b.table))) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: TABLES[b.table] || [], tables: TABLES } } });
    }
    sent.push(b);
    if (net && net.down) { b.noSignal = true; return route.abort('internetdisconnected'); }   // no signal: the save never reaches the script
    if (net && net.queued) return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'queued', id: 'dsp-q' + sent.length, pending_id: 'pnd-' + sent.length } } });   // the approvals queue
    return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'dsp-' + sent.length } } });
  });
  await page.addInitScript(([c, u, w]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); if (w) localStorage.setItem('bld.words', w); }, ['FAKE-CODE-1', SCRIPT, words ? JSON.stringify(words) : '']);
  return sent;
}

test('a dog scan shows its course doses due today; Given after the missed time saves as late, on its slot @regression @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByRole('heading', { name: 'Medicines due' })).toBeVisible();
  const cards = page.locator('[data-med-slot]');
  await expect(cards).toHaveCount(2);                               // only this dog's course; 06:00 and 18:00
  await expect(cards.nth(0)).toContainText('Missed 06:00 · Pretend tablet');   // 3 h 30 past, more than 2 h
  await expect(cards.nth(1)).toContainText('Due 18:00 · Pretend tablet');
  await cards.nth(0).getByRole('button', { name: /^Given:/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]).toMatchObject({ table: 'dispense', action: 'add', fields: { subject_id: 'dog-1', given_on: '2026-12-01', product: 'Pretend tablet', course_id: 'mcr-1', planned_at: '2026-12-01T06:00', outcome: 'late' } });
  await expect(page.locator('[data-med-slot]')).toHaveCount(1);
});

test('Not given saves its reason on the slot @regression @live', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-med-slot="mcr-1|2026-12-01T18:00"]');
  await card.getByRole('button', { name: 'Not given' }).click();
  await card.getByLabel('Why not given').selectOption('Dog refused');
  await card.getByRole('button', { name: 'Save not given' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ planned_at: '2026-12-01T18:00', outcome: 'not_given', outcome_reason: 'Dog refused' });
});

test('Not given with no reason picked saves in the staff app, with no reason sent @regression', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-med-slot="mcr-1|2026-12-01T18:00"]');
  await card.getByRole('button', { name: 'Not given' }).click();
  await card.getByRole('button', { name: 'Save not given' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ planned_at: '2026-12-01T18:00', outcome: 'not_given' });
  expect(sent[0].fields.outcome_reason || '').toBe('');
});

test('Not given with species words stored: the reason shows in the words but saves the same value as before @regression', async ({ page }) => {
  const sent = await setup(page, null, { n: 'Wordx', p: 'wordys' });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-med-slot="mcr-1|2026-12-01T18:00"]');
  await card.getByRole('button', { name: 'Not given' }).click();
  const why = card.getByLabel('Why not given');
  await expect(why.locator('option[value="Dog refused"]')).toHaveText('Wordx refused');
  await expect(why.locator('option[value="Vet said skip"]')).toHaveText('Vet said skip');
  await why.selectOption({ label: 'Wordx refused' });
  await card.getByRole('button', { name: 'Save not given' }).click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0].fields).toMatchObject({ outcome: 'not_given', outcome_reason: 'Dog refused' });   // the saved value matches the hub's list
});

test('no signal at Given: the dose is kept on the phone and sent by itself once the signal is back, with the same request id and no second row @regression @live', async ({ page }) => {
  test.setTimeout(120000);   // allows the once-a-minute retry (see the poll below)
  const net = { down: true };
  const sent = await setup(page, net);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const cards = page.locator('[data-med-slot]');
  await expect(cards).toHaveCount(2);
  await cards.nth(0).getByRole('button', { name: /^Given:/ }).click();
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox') || '[]').length)).toBe(1);   // kept on the phone
  const tries = sent.length, rid = sent[0].request_id || sent[0].requestId;
  expect(rid, 'the save carries a request id').toBeTruthy();
  net.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox') || '[]').length), { timeout: 75000 }).toBe(0);   // a send already under way when the signal returns is tried again within the minute
  const all = sent.slice(tries);
  all.forEach((b) => expect(b.request_id || b.requestId).toBe(rid));                          // every try carries the same id
  const after = all.filter((b) => !b.noSignal);                                               // the tries that reached the script
  expect(after).toHaveLength(1);
  expect(after[0]).toMatchObject({ table: 'dispense', action: 'add', fields: { subject_id: 'dog-1', course_id: 'mcr-1', planned_at: '2026-12-01T06:00' } });
  expect(after[0].request_id || after[0].requestId).toBe(rid);
  await page.waitForTimeout(500);
  expect(sent.slice(tries).filter((b) => !b.noSignal)).toHaveLength(1);
});

test('a list switched on that this code may not read is said in plain words, not shown as nothing due @regression', async ({ page }) => {
  await setup(page, null, null, ['med_course', 'dispense'], ['med_course', 'check_setting']);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByText('Not shown here: medicine doses due, doses given, job settings. This code may not see them; ask the owner.')).toBeVisible();
  await expect(page.locator('[data-med-slot]')).toHaveCount(0);   // a dog scan stays on its jobs, not passed to the move screen as if nothing were due
});

test('a list not switched on is not mentioned: a dog scan with nothing due goes on to Move dogs', async ({ page }) => {
  await setup(page, null, null, ['med_course', 'dispense']);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await expect(page.getByText('Take this dog out of its room')).toBeVisible();
  await expect(page.getByText(/Not shown here/)).toHaveCount(0);
});

test('a dose waiting for approval is worded as waiting for approval, never as waiting for signal @regression', async ({ page }) => {
  const sent = await setup(page, { queued: true });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  const card = page.locator('[data-med-slot="mcr-1|2026-12-01T18:00"]');
  await card.getByRole('button', { name: /^Given:/ }).click();
  await expect.poll(() => sent.length).toBe(1);
  const said = page.locator('.msg').filter({ hasText: 'Pretend tablet for' });
  await expect(said).toContainText('Sent, waiting for approval: Given: Pretend tablet for');
  await expect(said).not.toContainText('signal');
});
