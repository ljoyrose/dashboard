// Medicines import: reading a vet PDF (2 Dec 2026; medicines PR C). The vendored pdf.js is fetched only once a PDF is chosen;
// lines with a date and a medicine or dose become rows in the same preview as a CSV, each unticked with its raw line shown.
// A scan (no text layer) can only be kept as proof on a dose. The PDFs are made in the test (tests/support/tiny-pdf.js):
// invented dogs and lines only (Dog A, Dog B, Staff 1), pretend save script and Drive.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { tabClick, compOpen } = require('../support/tabs');
const { textPdf, imagePdf } = require('../support/tiny-pdf');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const VENDOR = /\/cdhub\/vendor\/pdfjs\//;
const VET = (dogLine) => textPdf([[
  'Pretend Vets - treatment record',
  dogLine,
  'Vet: Staff 1',
  [[50, '02/11/2026'], [140, 'Pretend tab'], [280, '1 tablet'], [380, 'oral']],
  'Consultation 03/11/2026 45.00',
  '5 Nov 2026 Calming spot-on 0.5 ml Batch AB123',
  'Total due 60.00']]);

async function open(page, guard) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire', 'sub-b,t,Dog B,Male,2021-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active', 's2,t,sub-b,Active']));
  put(w, 'BLD-microchip.csv', csv('id,subject_id,chip_number', ['mc-1,sub-a,900000000000001']));
  put(w, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,source,note', ['dsp-1,t,sub-a,2026-11-01,Pretend tab,1,oral,Staff 1,dashboard,']));
  await page.addInitScript((url) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code');
    localStorage.setItem('cdhub.google.saves', '1');
  }, SINK);
  const sent = [], vendor = [];
  page.on('request', (r) => { if (VENDOR.test(r.url()) || /\/meds-pdf\.js/.test(r.url())) vendor.push(r.url()); });
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const id = b.action === 'file_add' ? 'fil-src' : b.table === 'dispense' ? 'dsp-new-' + sent.length : 'lnk-' + sent.length;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compMeds']) await compOpen(page, id);   // its sections sit on Compliance tabs
  return { sent, vendor };
}
async function panel(page) {
  await page.locator('#compMeds [data-med-import]').click();
  const p = page.locator('.mip[data-k="meds-import"]');
  await expect(p.getByRole('heading', { name: 'Import medicines' })).toBeVisible();
  return p;
}
const pick = (p, name, buffer) => p.locator('input[data-mip-file]').setInputFiles({ name, mimeType: 'application/pdf', buffer });

test('a vet PDF with two dose lines gives 2 unticked rows with their raw lines; tick one and Import: one new dose, the PDF kept once as proof (application/pdf) and linked @live', async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { sent, vendor } = await open(page, guard);
  const p = await panel(page);
  await pick(p, 'vet.pdf', VET('Patient: Dog A   Microchip 900000000000001'));
  await expect(p.locator('[data-k="mip-cols"]')).toHaveText('PDF · 7 lines read · 2 possible doses found · animal: Dog A');
  expect(vendor.some((u) => /pdf\.min\.mjs$/.test(u))).toBe(true);
  expect(vendor.some((u) => /pdf\.worker\.min\.mjs$/.test(u))).toBe(true);
  const rows = p.locator('.mip-row');
  await expect(rows).toHaveCount(2);
  await expect(p.locator('.mip-row input[type=checkbox]:checked')).toHaveCount(0);
  await expect(p.locator('.mip-row[data-n="1"] [data-k="mip-raw"]')).toHaveText('Page 1: 02/11/2026 Pretend tab 1 tablet oral');
  await expect(p.locator('.mip-row[data-n="2"] [data-k="mip-raw"]')).toHaveText('Page 1: 5 Nov 2026 Calming spot-on 0.5 ml Batch AB123');
  await expect(p.locator('.mip-row[data-n="1"] [data-k="mip-warn"]')).toContainText('Read from a PDF: check it before importing.');
  await expect(p.locator('[data-mip-go]')).toBeDisabled();
  await expect(p.locator('[data-k="mip-proof"]')).toContainText('vet.pdf will be kept as proof on each imported dose');
  const small = await p.evaluate((el) => [...el.querySelectorAll('button, label.btn, .mip-row, input[type=date], select')].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim().slice(0, 30)));
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await p.locator('.mip-row[data-n="2"] input[type=checkbox]').check();
  await expect(p.locator('[data-mip-go]')).toHaveText('Import 1 dose');
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('1 saved, 0 waiting.');
  const files = sent.filter((b) => b.action === 'file_add');
  expect(files).toHaveLength(1);
  expect(files[0].fields).toMatchObject({ kind: 'upload', mime: 'application/pdf', name: 'vet.pdf', source: 'import: vet.pdf' });
  const d = sent.filter((b) => b.table === 'dispense');
  expect(d).toHaveLength(1);
  expect(d[0]).toEqual({ v: 1, code: 'pretend-code', google_token: 'FAKE-TEST-TOKEN', table: 'dispense', action: 'add', request_id: d[0].request_id, fields: {
    subject_id: 'sub-a', given_on: '2026-11-05', product: 'Calming spot-on', dose_volume: '0.5 ml', route: 'spot-on', batch: 'AB123', prescriber: 'Staff 1',
    source: 'import: vet.pdf', note: 'Imported from vet.pdf, row 2. PDF page 1: 5 Nov 2026 Calming spot-on 0.5 ml Batch AB123' } });
  expect(d[0].request_id).toBeTruthy();
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'dispense', from_id: 'dsp-new-' + (sent.indexOf(d[0]) + 1), role: 'evidence', to_table: 'files', to_id: 'fil-src' });
});

test('a scan PDF says it is a scan and sends nothing; it can then be kept as proof on a chosen dose @live', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  const p = await panel(page);
  await pick(p, 'scan.pdf', imagePdf());
  await expect(p.locator('[data-mip-msg]')).toHaveText("This PDF is a scan, so it can't be read. It can still be kept as proof on a dose; add the doses by hand or from a CSV.");
  await expect(p.locator('.mip-row')).toHaveCount(0);
  await expect(p.locator('[data-mip-go]')).toHaveCount(0);
  expect(sent).toEqual([]);
  const small = await p.evaluate((el) => [...el.querySelectorAll('button, label.btn, select')].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim().slice(0, 30)));
  expect(small).toEqual([]);
  await p.locator('[data-mip-scan-keep]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('Choose the dose first.');
  expect(sent).toEqual([]);
  await p.locator('[data-mip-scan-dose]').selectOption('dsp-1');
  await p.locator('[data-mip-scan-keep]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('Kept as proof on that dose.');
  expect(sent.filter((b) => b.action === 'file_add').map((b) => b.fields)).toEqual([expect.objectContaining({ kind: 'upload', mime: 'application/pdf', name: 'scan.pdf', source: 'import: scan.pdf' })]);
  expect(sent.filter((b) => b.table === 'dispense')).toEqual([]);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'dispense', from_id: 'dsp-1', role: 'evidence', to_table: 'files', to_id: 'fil-src' });
  await p.locator('[data-mip-close]').last().click();
  await expect(p).toHaveCount(0);
});

test('first load is unchanged: pdf.js is not requested until a PDF is chosen @live', async ({ page, guard }) => {
  const { vendor } = await open(page, guard);
  await page.waitForLoadState('networkidle');
  expect(vendor).toEqual([]);
  const p = await panel(page);
  await p.locator('input[data-mip-file]').setInputFiles({ name: 'meds.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Dog,Medicine,Dose\r\n02/11/2026,Dog A,Pretend tab,1\r\n') });
  await expect(p.locator('[data-k="mip-cols"]')).toContainText('1 row read');
  expect(vendor).toEqual([]);   // a CSV never needs it either
  await pick(p, 'vet.pdf', VET('Patient: Dog A'));
  await expect(p.locator('[data-k="mip-cols"]')).toContainText('2 possible doses found');
  expect(vendor.map((u) => u.replace(/^.*\/cdhub\//, '').replace(/\?v=[0-9a-f]{12}$/, ''))).toEqual(expect.arrayContaining(['meds-pdf.js', 'vendor/pdfjs/6.5.438/pdf.min.mjs', 'vendor/pdfjs/6.5.438/pdf.worker.min.mjs']));
});

test('rows read from a PDF start unticked and never import without a tick @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  const p = await panel(page);
  // the PDF names no dog: each row needs a dog picked, and picking one does not tick it
  await pick(p, 'vet.pdf', VET('Patient: see attached'));
  await expect(p.locator('[data-k="mip-cols"]')).toContainText('pick the dog on each row');
  await expect(p.locator('.mip-row[data-status="problem"]')).toHaveCount(2);
  await p.locator('select[data-mip-fix="dog"][data-n="1"]').selectOption('sub-b');
  await expect(p.locator('.mip-row[data-n="1"]')).toHaveAttribute('data-status', 'new');
  await expect(p.locator('.mip-row[data-n="1"] input[type=checkbox]')).not.toBeChecked();
  await expect(p.locator('[data-mip-go]')).toBeDisabled();
  await expect(p.locator('[data-mip-go]')).toHaveText('Import 0 doses');
  await p.locator('[data-mip-go]').click({ force: true });
  expect(sent).toEqual([]);
  // ticked by the owner: only that row goes, for the dog picked
  await p.locator('.mip-row[data-n="1"] input[type=checkbox]').check();
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('1 saved, 0 waiting.');
  const d = sent.filter((b) => b.table === 'dispense');
  expect(d.map((b) => [b.fields.subject_id, b.fields.given_on, b.fields.product])).toEqual([['sub-b', '2026-11-02', 'Pretend tab']]);
});
