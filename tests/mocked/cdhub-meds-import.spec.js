// Medicines import panel (2 Dec 2026; the owner's approved mockup, board 3). Owner only, from Compliance > Medicines register.
// A CSV is previewed on this device; ticked rows are sent as NEW dispense rows through the outbox, the file is kept once as
// proof and linked to each dose through the photo outbox. Invented dogs and rows only (Dog A, Dog B, Staff 1); pretend save
// script and Drive.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
const { tabClick, compOpen } = require('../support/tabs');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const FILE = [
  'Date,Microchip,Dog,Medicine,Dose,Route,Given by,Colour',
  '01/11/2026,900000000000001,,Pretend tab,1,oral,Staff 1,red',      // row 2: already on file (dsp-1)
  '02/11/2026,900000000000001,,Pretend tab,1,oral,Staff 1,red',      // row 3: new
  '02/11/2026,,Dog B,Pretend drops,2 ml,ear,Staff 1,blue',            // row 4: new
  '03/11/2026,,Dog B,Pretend drops,,ear,Staff 1,',                    // row 5: no dose
  '03/11/2026,900000000000999,,Pretend tab,1,oral,Staff 1,'].join('\r\n') + '\r\n';   // row 6: unknown microchip

async function open(page, guard, { owner = true, queued = false, net = {} } = {}) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire', 'sub-b,t,Dog B,Male,2021-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active', 's2,t,sub-b,Active']));
  put(w, 'BLD-microchip.csv', csv('id,subject_id,chip_number', ['mc-1,sub-a,900000000000001']));
  put(w, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,route,given_by,source,note', ['dsp-1,t,sub-a,2026-11-01,Pretend tab,1,oral,Staff 1,dashboard,']));
  await page.addInitScript(([url, own]) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code');
    if (own) localStorage.setItem('cdhub.google.saves', '1');
  }, [SINK, owner]);
  const sent = [];
  await page.route(SINK, async (route) => {
    if (net.down) return route.abort('internetdisconnected');   // no signal: nothing reaches the save script
    const b = JSON.parse(route.request().postData() || '{}');
    if (net.lose && (b.items || [b]).some((x) => x.table === 'dispense')) {   // the doses save, but the answer never arrives
      (b.items || [b]).filter((x) => x.table === 'dispense').forEach((x) => { net.saved = net.saved || []; if (!net.saved.includes(x.request_id)) net.saved.push(x.request_id); });
      return route.abort('failed');
    }
    if (net.saved && (b.items || [b]).some((x) => net.saved.includes(x.request_id))) {   // the resend: already saved, no row id given
      const dup = (x) => { sent.push(x); return Object.assign({ request_id: x.request_id, ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.' }, net.known ? { duplicate_of: 'dsp-was-' + net.saved.indexOf(x.request_id) } : {}); };
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b.action === 'add_many' ? { ok: true, result: { items: b.items.map(dup) } } : dup(b)) });
    }
    const one = (x) => {   // a list save (add_many, from the outbox) answers each item; each item counts as one save here
      sent.push(x);
      const id = x.action === 'file_add' ? 'fil-src' + (sent.filter((y) => y.action === 'file_add').length > 1 ? '-' + sent.length : '') : x.table === 'dispense' ? 'dsp-new-' + sent.length : 'lnk-' + sent.length;
      return { request_id: x.request_id, ok: true, result: { status: queued && x.table === 'dispense' ? 'queued' : 'saved', id } };
    };
    const body = b.action === 'add_many' ? { ok: true, result: { items: b.items.map(one) } } : one(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compMeds']) await compOpen(page, id);   // its sections sit on Compliance tabs
  return sent;
}
async function choose(page, name, text, mime) {
  await page.locator('#compMeds [data-med-import]').click();
  const p = page.locator('.mip[data-k="meds-import"]');
  await expect(p.getByRole('heading', { name: 'Import medicines' })).toBeVisible();
  await p.locator('input[data-mip-file]').setInputFiles({ name, mimeType: mime || 'text/csv', buffer: Buffer.from(text) });
  return p;
}
const doses = (sent) => sent.filter((b) => b.table === 'dispense');

test("choose a CSV, see the counts, untick one, Import: new dispense rows with the file's given_by, a request id each, the file kept as proof on each dose @live", async ({ page, guard }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sent = await open(page, guard);
  const p = await choose(page, 'meds.csv', FILE);
  await expect(p.locator('[data-k="mip-name"]')).toHaveText('meds.csv');
  await expect(p.locator('[data-k="mip-cols"]')).toContainText('5 rows read');
  await expect(p.locator('[data-k="mip-cols"]')).toContainText('date, microchip, name, medicine, dose, route, given by');
  await expect(p.locator('[data-k="mip-unmapped"]')).toContainText('Colour');
  await expect(p.locator('[data-mip-from]')).toHaveValue('2026-11-01');   // the file's own span
  await expect(p.locator('[data-mip-to]')).toHaveValue('2026-11-03');
  await expect(p.locator('[data-k="mip-new"]')).toHaveText('2');
  await expect(p.locator('[data-k="mip-onfile"]')).toHaveText('1');
  await expect(p.locator('[data-k="mip-look"]')).toHaveText('2');
  await expect(p.locator('.mip-row[data-n="2"]')).toContainText('Already on file');
  await expect(p.locator('.mip-row[data-n="2"] input[type=checkbox]')).not.toBeChecked();
  await expect(p.locator('.mip-row[data-n="6"] [data-k="mip-why"]')).toContainText('No match for microchip ending 0999');
  await p.locator('.mip-row[data-n="4"] input[type=checkbox]').uncheck();
  await expect(p.locator('[data-mip-go]')).toHaveText('Import 1 dose');
  const small = await p.evaluate((el) => [...el.querySelectorAll('button, label.btn, .mip-row, input[type=date], select')].filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.textContent.trim().slice(0, 30)));
  expect(small).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('1 saved, 0 waiting.');
  const src = sent.find((b) => b.action === 'file_add');
  expect(src.fields).toMatchObject({ kind: 'upload', name: 'meds.csv', source: 'import: meds.csv' });
  const d = doses(sent);
  expect(d).toHaveLength(1);
  expect(d[0]).toMatchObject({ table: 'dispense', action: 'add', fields: { subject_id: 'sub-a', given_on: '2026-11-02', product: 'Pretend tab', dose_volume: '1', route: 'oral',
    given_by: 'Staff 1', source: 'import: meds.csv', note: 'Imported from meds.csv, row 3.' } });
  expect(d[0].request_id).toBeTruthy();
  // the kept file is linked to the dose through the photo outbox
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').length).toBe(1);
  expect(sent.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'dispense', from_id: d[0].request_id ? 'dsp-new-' + (sent.indexOf(d[0]) + 1) : '', role: 'evidence', to_table: 'files', to_id: 'fil-src' });
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(1);   // the file is kept once
  // a broken PDF: a plain message, nothing read (PDFs that can be read: cdhub-meds-import-pdf.spec.js)
  await p.locator('input[data-mip-file]').setInputFiles({ name: 'vet.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
  await expect(p.locator('[data-mip-msg]')).toHaveText("This PDF couldn't be read; attach it as proof or use a CSV.");
});

test('a problem row is fixed in place: type the dose, pick the dog for an unknown microchip; both then import @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const p = await choose(page, 'meds.csv', FILE);
  const r5 = p.locator('.mip-row[data-n="5"]'), r6 = p.locator('.mip-row[data-n="6"]');
  await expect(r5.locator('[data-k="mip-why"]')).toContainText('No dose');
  await r5.locator('input[data-mip-fix="dose"]').fill('2 ml');
  await r5.locator('input[data-mip-fix="dose"]').dispatchEvent('change');
  await expect(p.locator('.mip-row[data-n="5"]')).toHaveAttribute('data-status', 'new');
  await expect(p.locator('.mip-row[data-n="5"] input[type=checkbox]')).toBeChecked();
  await r6.locator('select[data-mip-fix="dog"]').selectOption('sub-b');
  await expect(p.locator('.mip-row[data-n="6"]')).toHaveAttribute('data-status', 'new');
  await expect(p.locator('[data-k="mip-look"]')).toHaveText('0');
  await expect(p.locator('[data-mip-go]')).toHaveText('Import 4 doses');
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('4 saved, 0 waiting.');
  const d = doses(sent);
  expect(d.map((x) => [x.fields.subject_id, x.fields.given_on, x.fields.product, x.fields.dose_volume])).toEqual([
    ['sub-a', '2026-11-02', 'Pretend tab', '1'], ['sub-b', '2026-11-02', 'Pretend drops', '2 ml'], ['sub-b', '2026-11-03', 'Pretend drops', '2 ml'], ['sub-b', '2026-11-03', 'Pretend tab', '1']]);
  expect(new Set(d.map((x) => x.request_id)).size).toBe(4);
});

test("an import never sends corrects_id or end_reason, so it can't change an existing dose @regression", async ({ page, guard }) => {
  const sent = await open(page, guard);
  const p = await choose(page, 'meds.csv', FILE);
  // the row already on file stays unticked until the owner ticks it; then it goes as a NEW row
  await expect(p.locator('.mip-row[data-n="2"] input[type=checkbox]')).not.toBeChecked();
  await p.locator('.mip-row[data-n="2"] input[type=checkbox]').check();
  await expect(p.locator('[data-mip-go]')).toHaveText('Import 3 doses');
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('3 saved, 0 waiting.');
  const d = doses(sent);
  expect(d).toHaveLength(3);
  d.forEach((x) => {
    expect(x.action).toBe('add');
    ['corrects_id', 'end_reason', 'change_reason', 'id'].forEach((k) => expect(k in x.fields).toBe(false));
  });
  expect(d[0].fields).toMatchObject({ subject_id: 'sub-a', given_on: '2026-11-01', note: 'Imported from meds.csv, row 2.' });   // the on-file row, added as a new row
});

test('the Import button is not shown on a staff device; it is for the owner @live', async ({ page, guard }) => {
  await open(page, guard, { owner: false });
  await expect(page.locator('#compMeds #medsCsv')).toBeVisible();
  await expect(page.locator('#compMeds [data-med-import]')).toHaveCount(0);
});

test('an imported dose waiting for approval is counted as waiting for approval, not as saved @regression', async ({ page, guard }) => {
  await open(page, guard, { queued: true });
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toHaveText('0 saved, 0 waiting, 2 sent, waiting for approval. The proof joins doses waiting for approval once approved.');
});

test('proof for imported doses waiting for approval is linked only once their rows are on file, never to a row not yet written @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, { queued: true });
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toContainText('2 sent, waiting for approval');
  const ids = doses(sent).map((b) => 'dsp-new-' + (sent.indexOf(b) + 1));
  await page.evaluate(() => pqRun());
  expect(sent.filter((b) => b.action === 'link_add')).toHaveLength(0);   // no link to a row that is not written yet
  // approved: the rows are on file at the next read
  await page.evaluate((x) => { x.forEach((id) => T['BLD-dispense.csv'].push({ id, subject_id: 'sub-a', given_on: '2026-11-02', product: 'Pretend tab' })); return pqRun(); }, ids);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id).sort()).toEqual(ids.slice().sort());
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(1);   // the file is kept once
});

test('with no signal, the proof file waits on this device and joins the imported doses once they send @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // the no-signal part cuts the sends off on purpose
  const net = { down: true };
  const sent = await open(page, guard, { net });
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toContainText('0 saved, 2 waiting on this device (they send when the signal is back)');
  await expect(p.locator('[data-mip-msg]')).not.toContainText('phone');
  await expect(p.locator('.mip-sub').last()).toContainText('the rest wait on this device and send');
  await expect(p.locator('[data-mip-msg]')).toContainText('Proof not kept yet: meds.csv; it waits on this device and sends with the doses.');
  net.down = false;   // the signal is back: the doses send, then the proof is kept once and joins each of them
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => doses(sent).length, { timeout: 15000 }).toBe(2);
  await page.evaluate(() => pqRun());
  const ids = doses(sent).map((b) => 'dsp-new-' + (sent.indexOf(b) + 1));
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id).sort()).toEqual(ids.slice().sort());
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(1);
});

test('with no signal and a device that cannot store the proof, the import says keep this page open, never waits on this device @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // no signal on purpose
  const net = { down: true };
  await open(page, guard, { net });
  await page.evaluate(() => { window.pqPut = (j) => { j.mem = true; return Promise.resolve(); }; });   // the device's storage refused the write
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('[data-mip-go]').click();
  const msg = p.locator('[data-mip-msg]');
  await expect(msg).toContainText('0 saved, 2 waiting');
  await expect(msg).toContainText('Keep this page open: this device could not store the proof.');
  await expect(msg).not.toContainText('waits on this device');
});

const lostThenBack = async (page, guard, net) => {
  const sent = await open(page, guard, { net });
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('[data-mip-go]').click();
  await expect.poll(() => page.evaluate(() => hubList(HUB_BOX).length)).toBe(2);
  await page.evaluate(() => hubFlushing);
  net.lose = false;
  return sent;
};
const linked = (sent) => sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id).sort();

test('an import whose answer was lost, then answered already saved with the row id: the proof joins that row by itself @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED|net::/);
  const sent = await lostThenBack(page, guard, { lose: true, known: true });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => linked(sent), { timeout: 15000 }).toEqual(['dsp-was-0', 'dsp-was-1']);
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(1);
});

test('Undo pressed while the photo queue is still writing sends the proof on at once, not a minute later @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED|net::/);
  const net = { lose: true };
  const sent = await lostThenBack(page, guard, net);
  await page.evaluate(() => {
    const put = pqPut;
    window.pqPut = (j) => put(j).then(() => (j.why === 'no row' && !window.slowOnce ? (window.slowOnce = 1, new Promise((r) => setTimeout(r, 1500))) : 0));
    window.dispatchEvent(new Event('online'));
  });
  await expect.poll(() => page.evaluate(() => PQ.filter((j) => j.why === 'no row').length), { timeout: 15000 }).toBe(1);
  const busy = await page.evaluate((rids) => {
    rids.forEach((rid, i) => T['BLD-dispense.csv'].push({ id: 'dsp-r' + i, request_id: rid, subject_id: 'sub-a', given_on: '2026-11-02', product: 'Pretend tab' }));
    const was = !!PQ_BUSY;
    hubUndoAside();
    return was;
  }, net.saved);
  expect(busy).toBe(true);
  await expect.poll(() => linked(sent), { timeout: 15000 }).toEqual(['dsp-r0', 'dsp-r1']);
});

test('a dose saved on a try whose answer was lost, then answered already saved with no row id: the proof is kept aside, then after Undo joins the row found by its request id, never dropped @regression', async ({ page, guard, allowedConsole }) => {
  test.setTimeout(90000);
  allowedConsole.push(/ERR_FAILED|net::/);   // the lost answer is cut off on purpose
  const net = { lose: true };
  const sent = await open(page, guard, { net });
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('[data-mip-go]').click();
  await expect.poll(() => (net.saved || []).length).toBe(2);
  net.lose = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));   // the outbox sends again: answered already saved
  await expect.poll(() => sent.filter((b) => b.table === 'dispense').length, { timeout: 45000 }).toBe(2);
  await page.evaluate(() => pqRun());
  expect(sent.filter((b) => b.action === 'link_add')).toHaveLength(0);                       // no row id yet: nothing to link
  await expect.poll(() => page.evaluate(() => PQ.filter((j) => j.fromTable === 'dispense').map((j) => j.why))).toEqual(['no row']);   // kept aside, not deleted
  // the next read brings the saved rows, each with the request id it was sent under; Undo sends the proof on
  await page.evaluate((rids) => { rids.forEach((rid, i) => T['BLD-dispense.csv'].push({ id: 'dsp-r' + i, request_id: rid, subject_id: 'sub-a', given_on: '2026-11-02', product: 'Pretend tab' })); return hubUndoAside(); }, net.saved);
  await expect.poll(() => sent.filter((b) => b.action === 'link_add').map((b) => b.fields.from_id).sort()).toEqual(['dsp-r0', 'dsp-r1']);
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(1);
});

test('after Import the button keeps its Import label, never Imported; the counts are in the message line', async ({ page, guard }) => {
  const sent = await open(page, guard, { queued: true });
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('[data-mip-go]').click();
  await expect(p.locator('[data-mip-msg]')).toContainText('0 saved, 0 waiting, 2 sent, waiting for approval');
  await expect(p.locator('[data-mip-go]')).toHaveText('Import 2 doses');
  await expect(p.locator('[data-mip-go]')).toBeDisabled();
  expect(doses(sent)).toHaveLength(2);
});

test('a dose typed into a problem row and Import pressed straight away: the press is not lost and the fixed row imports too', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const p = await choose(page, 'meds.csv', FILE);
  await p.locator('.mip-row[data-n="5"] input[data-mip-fix="dose"]').fill('2 ml');
  await p.locator('[data-mip-go]').click({ delay: 120 });
  await expect(p.locator('[data-mip-msg]')).toHaveText('3 saved, 0 waiting.');
  expect(doses(sent).map((x) => x.fields.dose_volume)).toEqual(['1', '2 ml', '2 ml']);
});
