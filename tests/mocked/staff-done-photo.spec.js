// After a Done the record is saved first; then a photo is offered (Take, Choose, Skip). Pretend rooms, dogs and jobs; fake code, fake save address.
const { test, expect } = require('../support/test');

test.use({ allowedConsole: [/404|ERR_INTERNET_DISCONNECTED/] });   // one pattern: a two-item list reads as [value, options]; the no-signal test cuts one send off

const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
const CORS = { 'access-control-allow-origin': '*' };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const J = (key, label, target, extra) => Object.assign({ id: 'cty-' + key, type_key: key, label, target, active: 'true', effective_from: '2026-01-01', asks_outcome: 'true', every_days: '' }, extra || {});
const TYPES = [
  J('groom', 'Groom', 'dog', { every_days: '7' }),
  J('ears', 'Ears', 'dog', { every_days: '28' }),
  J('health', 'Health check', 'none', { every_days: '1', site_scope: 'per_dog', not_in_areas: 'none' })
];
const TABLES = {
  area: [{ id: 'area-1', code: 'R1' }], subject: [{ id: 'dog-1', name: 'Pretend A' }, { id: 'dog-2', name: 'Pretend B' }],
  occupancy: [{ subject_id: 'dog-1', area_id: 'area-1', moved_in: '2026-10-01' }, { subject_id: 'dog-2', area_id: 'area-1', moved_in: '2026-10-01' }],
  subject_status: [], check_type: TYPES, check_log: [], area_capacity: [], area_access: [], litter: [], capacity_setting: [], breeding_rule: [],
  qr_tag: [{ tag: 'DOG2TAG2', kind: 'subject', ref_id: 'dog-1', active: 'true' }, { tag: 'SITETAG2', kind: 'site', ref_id: 'site', active: 'true' }]
};

async function setup(page, opts) {
  const o = opts || {}, data = Object.assign({}, TABLES, o.tables || {}), sent = [];
  await page.route(SCRIPT, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'check_log', on: true, mode: 'direct' }] } });
    const b = JSON.parse(route.request().postData());
    if (String(b.action).indexOf('read') === 0) {
      if (b.table && !data[b.table]) return route.fulfill({ headers: CORS, json: { ok: false, code: 'NOT_ALLOWED', message: 'off' } });
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: data[b.table] || [], tables: data } } });
    }
    sent.push(b);
    if (b.action === 'file_add') return route.fulfill({ headers: CORS, json: o.fileFails ? { ok: false, code: 'INVALID', message: 'That file type is not allowed.' } : { ok: true, result: { status: 'saved', id: 'fil-1' } } });
    if (b.action === 'link_add') return route.fulfill({ headers: CORS, json: { ok: true, result: { status: 'saved', id: 'lnk-' + sent.length } } });
    const site = b.action === 'add_site' && b.fields.dog_ids;
    return route.fulfill({ headers: CORS, json: { ok: true, result: Object.assign({ status: 'saved', id: 'clg-1', at: new Date().toISOString() }, site ? { ids: b.fields.dog_ids.split('|').map((x, i) => 'clg-' + (i + 1)), saved: 2 } : {}) } });
  });
  await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
  return sent;
}
const choose = (card) => card.locator('[data-ev-photo] input[type=file]').setInputFiles({ name: 'groomed.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });

test('a Done saves the record first, then a chosen photo is kept and linked to it as evidence @regression', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  const card = page.locator('[data-job="groom"]');
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await expect(card.locator('[data-ev-photo]')).toContainText('Add photo');
  await expect(card.getByRole('button', { name: 'Take photo' })).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add']);   // the record is saved before any photo
  await choose(card);
  await expect(card.getByText('✓ Photo kept with the record.')).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[1].fields).toMatchObject({ kind: 'photo', mime: 'image/jpeg' });
  expect(sent[2].fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-1', role: 'evidence', to_table: 'files', to_id: 'fil-1' });
});

test('Skip keeps the record and sends nothing more', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  const card = page.locator('[data-job="groom"]');
  await card.getByRole('button', { name: 'Skip' }).click();
  await expect(card.locator('[data-ev-photo]')).toHaveCount(0);
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await page.waitForTimeout(200);
  expect(sent.map((b) => b.action)).toEqual(['add']);
});

test('a photo the save script refuses says Photo not kept with the reason; the record stays done', async ({ page }) => {
  const sent = await setup(page, { fileFails: true });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  const card = page.locator('[data-job="groom"]');
  await choose(card);
  await expect(card.locator('[data-ev-photo] .msg.bad')).toHaveText('Photo not kept: That file type is not allowed. The record is saved. Try again or skip.');
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add']);
});

test('the switch per job (job.done_photo.<job> = no) hides the offer for that job only', async ({ page }) => {
  await setup(page, { tables: { breeding_rule: [{ rule_key: 'job.done_photo.groom', value: 'no', effective_from: '2026-01-01', to_date: '' }] } });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(page.locator('[data-job="groom"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await expect(page.locator('[data-job="groom"] [data-ev-photo]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Done: Ears' }).click();
  await expect(page.locator('[data-job="ears"] [data-ev-photo]')).toBeVisible();
});

test('the switch for every job (job.done_photo = no) hides the offer', async ({ page }) => {
  await setup(page, { tables: { breeding_rule: [{ rule_key: 'job.done_photo', value: 'no', effective_from: '2026-01-01', to_date: '' }] } });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect(page.locator('[data-job="groom"] .done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  await page.waitForTimeout(200);
  await expect(page.locator('[data-ev-photo]')).toHaveCount(0);
});

test('a whole-site dog job: one photo is linked to every dog saved', async ({ page }) => {
  const sent = await setup(page);
  await page.goto('cdhub/staff/#s/SITETAG2');
  const card = page.locator('[data-job="health"]');
  await card.getByRole('button', { name: 'Yes, done: Health check' }).click();
  await card.getByRole('button', { name: 'Select all' }).click();
  await card.getByRole('button', { name: 'Yes, done: Health check' }).click();
  await expect.poll(() => sent.length).toBe(1);
  const fresh = page.locator('[data-job="health"]');
  await choose(fresh);
  await expect(fresh.getByText('✓ Photo kept with the record.')).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add_site', 'file_add', 'link_add', 'link_add']);
  expect(sent.slice(2).map((b) => b.fields.from_id)).toEqual(['clg-1', 'clg-2']);
});

// 29 Nov 2026: a photo with no answer was kept whole in the phone's storage (no size limit), so a few could fill it
// and stop anything new being kept. Now a photo too big to keep says so, and only the small record waits in the box.
test('a photo too big to keep on the phone, with no answer, says it was not saved and is not put in the outbox; the record stays done @regression @live', async ({ page }) => {
  const sent = await setup(page);
  await page.route(SCRIPT, async (route, req) => {
    const b = req.method() === 'POST' ? JSON.parse(req.postData() || '{}') : {};
    if (b.action === 'file_add') return route.abort('internetdisconnected');
    return route.fallback();
  });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  const card = page.locator('[data-job="groom"]');
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  // a busy, full-size picture: shrunk to 1600 px it is still far over the 60,000-character limit
  const big = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d'), d = x.createImageData(1600, 1200);
    for (let i = 0; i < d.data.length; i++) d.data[i] = (i % 4 === 3) ? 255 : Math.floor(Math.random() * 256);
    x.putImageData(d, 0, 0); return c.toDataURL('image/png').split(',')[1];
  });
  await card.locator('[data-ev-photo] input[type=file]').setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.from(big, 'base64') });
  await expect(card.locator('[data-ev-photo]')).toContainText('too big to keep on this device, so it was not saved');
  const box = await page.evaluate(() => JSON.parse(localStorage.getItem('bld.outbox') || '[]').map((x) => x.body.action));
  expect(box).not.toContain('file_add');
  await expect(card.locator('.done-line')).toContainText(/Done \d{1,2}:\d\d [AP]M/);
  expect(sent.map((b) => b.action)).toEqual(['add']);
});

// the owner 29 Nov 2026: "take image as well as upload ... for all items needing verification; currently I can't do
// this in many places". Every staff proof spot offers Take photo (camera) and Choose photo or PDF (gallery and files).
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const offersBoth = async (box) => {
  await expect(box.getByRole('button', { name: 'Take photo' })).toBeVisible();
  await expect(box.getByRole('button', { name: 'Choose photo or PDF' })).toBeVisible();
  const input = box.locator('input[type=file]');
  expect(await input.getAttribute('capture')).toBeNull();
  expect(await input.getAttribute('accept')).toContain('application/pdf');
};

test('every staff proof spot offers Take photo and Choose photo or PDF: a Done, a problem found, a Report and an Earlier diary page; a chosen PDF is kept as an upload @regression @live', async ({ page }) => {
  const types = TYPES.concat([J('report', 'Report', 'optional', { note_label: 'What happened?' })]);
  const sent = await setup(page, { tables: { check_type: types } });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  // a Done: a PDF (e.g. a certificate) is kept as it is
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  const groom = page.locator('[data-job="groom"]');
  await offersBoth(groom.locator('[data-ev-photo]'));
  await groom.locator('[data-ev-photo] input[type=file]').setInputFiles({ name: 'certificate.pdf', mimeType: 'application/pdf', buffer: PDF });
  await expect(groom.getByText('✓ File kept with the record.')).toBeVisible();
  const fa = sent.find((b) => b.action === 'file_add');
  expect(fa.fields).toMatchObject({ kind: 'upload', mime: 'application/pdf', name: 'groom.pdf' });
  expect(fa.fields.data_base64).toBe(PDF.toString('base64'));
  // a problem found (Concern) is offered a photo too
  sent.length = 0;
  await page.getByRole('button', { name: 'Problem: Ears' }).click();
  const ears = page.locator('[data-job="ears"]');
  await ears.getByLabel('Note').fill('Pretend redness');
  await ears.getByRole('button', { name: 'Concern' }).click();
  await expect.poll(() => sent.length).toBe(1);
  await expect(ears.locator('[data-ev-photo]')).toContainText('A photo of the problem, or skip.');
  await offersBoth(ears.locator('[data-ev-photo]'));
  // an Earlier entry: the diary page can be photographed now
  sent.length = 0;
  const yesterday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date(Date.now() - 86400000));
  await page.getByRole('button', { name: 'Earlier: Groom' }).click();
  await groom.getByLabel('Day done').fill(yesterday);
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  await expect.poll(() => sent.length).toBe(1);
  const diary = page.locator('[data-diary-photo] [data-evidence="check_log"]');
  await expect(diary).toContainText('Diary page: Groom');
  await offersBoth(diary);
  // a Report: offered once it is sent
  sent.length = 0;
  await page.locator('#tabs').getByRole('button', { name: 'Problem' }).click();
  await page.getByLabel('What happened?').fill('Pretend incident note');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('✓ Sent')).toBeVisible();
  const rep = page.locator('[data-report-photo] [data-ev-photo]');
  await expect(rep).toContainText('A photo of what happened, or skip.');
  await offersBoth(rep);
  await rep.locator('input[type=file]').setInputFiles({ name: 'scene.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(rep.getByText('✓ Photo kept with the record.')).toBeVisible();
  expect(sent.map((b) => b.action)).toEqual(['add', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-1', role: 'evidence', to_table: 'files' });
});

// the owner 29 Nov 2026: what may be chosen and how big comes from Settings rows (file.types, file.max_bytes), never
// from code. Before this, every staff proof spot offered only photos and PDFs up to a fixed size.
test('a staff proof spot follows the Settings file rows: a Word file is offered and kept, a file over file.max_bytes is refused @regression @live', async ({ page }) => {
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const rules = [
    { rule_key: 'file.types', value: 'image/jpeg|application/pdf|' + DOCX, effective_from: '2026-01-01' },
    { rule_key: 'file.max_bytes', value: '60', effective_from: '2026-01-01' }];
  const sent = await setup(page, { tables: { breeding_rule: rules } });
  await page.goto('cdhub/staff/#s/DOG2TAG2');
  await page.getByRole('button', { name: 'Done: Groom' }).click();
  const box = page.locator('[data-job="groom"] [data-ev-photo]');
  await expect(box.getByRole('button', { name: 'Choose photo or file' })).toBeVisible();
  const accept = await box.locator('input[type=file]').getAttribute('accept');
  expect(accept).toContain(DOCX);
  expect(accept).toContain('.docx');
  // over the owner's limit: refused on the phone, nothing sent
  await box.locator('input[type=file]').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n' + 'x'.repeat(200) + '\n%%EOF\n') });
  await expect(box).toContainText('too large');
  expect(sent.map((b) => b.action)).toEqual(['add']);
  // a small Word file: kept as it is
  await box.locator('input[type=file]').setInputFiles({ name: 'note.docx', mimeType: DOCX, buffer: Buffer.from('PK pretend word file') });
  await expect(box.getByText('✓ File kept with the record.')).toBeVisible();
  expect(sent.find((b) => b.action === 'file_add').fields).toMatchObject({ kind: 'upload', mime: DOCX });
});
