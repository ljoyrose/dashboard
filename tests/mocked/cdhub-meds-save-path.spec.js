// Medicines given (the owner 1 Dec 2026: "saving is more important"). A dose goes the same way as a temperature: through
// the hub outbox to the save script (one row appended under its lock), kept on the phone and sent again with the same
// request id until it is answered. While the script's medicines switch is off the old direct write is used.
// Invented dogs and rows only; pretend save script and Drive.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function open(page, guard, answer) {
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-dispense.csv', csv('id,subject_id,given_on,product,dose_volume,route,note', []));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [], reachable: true, uploads: 0 };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    if (!st.reachable) return route.abort('failed');
    st.bodies.push(b);
    const j = answer ? answer(b) : null;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j || { ok: true, result: { status: 'saved', id: b.table === 'dispense' ? 'dsp-new' : b.action === 'file_add' ? 'fil-1' : 'lnk-1' } }) });
  });
  await page.route('https://www.googleapis.com/upload/drive/v3/files/**', async (route) => { st.uploads += 1; await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"x"}' }); });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return { st, form: card.locator('details.meds form.dcs-form'), card };
}
async function give(form) {
  await form.locator('input[name=product]').fill('Pretend wormer');
  await form.locator('button[type=submit]').click();
}

test('a medicine dose is saved through the save script, not by rewriting the Drive file @regression @live', async ({ page, guard }) => {
  const { st, form } = await open(page, guard);
  await give(form);
  await expect(form.locator('[data-med-msg] [data-saved="good"]')).toContainText(/^Saved \d{1,2}:\d\d [AP]M$/);
  const sent = st.bodies.filter((b) => b.table === 'dispense');
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ action: 'add', fields: { product: 'Pretend wormer', subject_id: 'sub-x1', source: 'App, Medicines' } });
  expect(sent[0].request_id).toBeTruthy();
  expect(st.uploads).toBe(0);   // the whole file is no longer read and written back
});

test('no signal: the dose is kept on the phone, sent again with the same request id, and then says Saved with its proof offer @regression @live', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  const { st, form, card } = await open(page, guard);
  st.reachable = false;
  await give(form);
  await expect(page.locator('#hub-outbox [data-outbox-waiting="1"]')).toBeVisible();
  await expect(form.locator('[data-med-msg]')).not.toContainText('Saved');
  await expect(form.locator('button[type=submit]')).toBeDisabled();   // kept: typing it again would be a second dose
  const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]'));
  expect(kept[0].body).toMatchObject({ table: 'dispense', action: 'add' });
  st.reachable = true;
  await page.evaluate(() => hubFlush());
  await expect(form.locator('[data-med-msg] [data-saved="good"]')).toBeVisible();
  expect(st.bodies.filter((b) => b.table === 'dispense').map((b) => b.request_id)).toEqual([kept[0].id]);
  await expect(card.locator('[data-proof-for="dispense"]')).toContainText('label or the vet');
});

test('while the medicines switch is off the old direct write saves it, and nothing waits in the outbox', async ({ page, guard }) => {
  const { st, form } = await open(page, guard, (b) => (b.table === 'dispense' ? { ok: false, code: 'TABLE_OFF', message: 'Saving to BLD-dispense.csv is switched off.' } : null));
  await give(form);
  await expect(form.locator('[data-med-msg] [data-saved="good"]')).toContainText(/^Saved/);
  expect(st.uploads).toBe(1);
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused'))).toBeNull();
});

test('a dose kept with no signal that is answered switched off later is written the old way once, then leaves the outbox @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  const { st, form } = await open(page, guard, (b) => (b.table === 'dispense' ? { ok: false, code: 'TABLE_OFF', message: 'Saving to BLD-dispense.csv is switched off.' } : null));
  st.reachable = false;
  await give(form);
  await expect(page.locator('#hub-outbox [data-outbox-waiting="1"]')).toBeVisible();
  st.reachable = true;
  await page.evaluate(() => hubFlush());
  await expect(form.locator('[data-med-msg] [data-saved="good"]')).toContainText(/^Saved/);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  await page.evaluate(() => hubFlush());
  expect(st.uploads).toBe(1);   // written once, never again
});

test('a refused dose says Not saved with the reason, and can be fixed and saved again', async ({ page, guard }) => {
  const { form } = await open(page, guard, (b) => (b.table === 'dispense' ? { ok: false, code: 'INVALID', message: 'Check the form.', fields: { given_on: 'That date is in the future.' } } : null));
  await give(form);
  await expect(form.locator('[data-med-msg]')).toContainText('Not saved');
  await expect(form.locator('button[type=submit]')).toBeEnabled();
});

test('a proof photo for a dose with no signal waits on the phone and is linked to the dose later @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  const { st, form, card } = await open(page, guard);
  await give(form);
  const proof = card.locator('[data-proof-for="dispense"]');
  await expect(proof).toContainText('label or the vet');
  st.reachable = false;
  await proof.locator('input[type=file]').setInputFiles({ name: 'label.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(proof).toContainText('Photo waiting to send');
  expect(await page.evaluate(() => PQ.map((j) => [j.fromTable, j.fromId]))).toEqual([['dispense', 'dsp-new']]);
  st.reachable = true;
  await page.evaluate(() => pqRun());
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
  expect(st.bodies.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'dispense', from_id: 'dsp-new', role: 'evidence', to_id: 'fil-1' });
});
