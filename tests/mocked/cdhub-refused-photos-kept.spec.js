// A REFUSED SAVE'S PHOTOS ARE KEPT ASIDE, NEVER DELETED (17 Dec 2026, overseer save audit H9; the owner: nothing lost
// silently). A job photo waiting for a kept save whose save was then refused used to be deleted from the photo outbox.
// Now it is kept on this device, named on the Not saved line, and Send again takes it with the save. Invented rows;
// pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const PAST = day(-9);
const RID = 'rid-present-past-1';
const REFUSED = [{ id: RID, at: new Date().toISOString(), table: 'check_log', action: 'add_session',
  fields: { check_type_id: 'cty-round_presence-1', dog_ids: 'sub-test-dog-1', exceptions: '', outcome: 'recorded', happened_at: PAST + 'T12:00:00Z' },
  errors: { happened_at: 'That is more than 7 days ago. Check the date, or save anyway.', confirm_unusual: 'Save anyway?' }, code: 'INVALID', message: 'Some fields need fixing.' }];

async function open(page, guard, run = true) {
  await HUBS.cdhub.open(page, guard);
  const sent = [];
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const res = b.action === 'file_add' ? { status: 'saved', id: 'fil-1' } : b.action === 'link_add' ? { status: 'saved', id: 'lnk-1' }
      : b.fields && b.fields.confirm_unusual === 'yes' ? { status: 'saved', id: 'clg-9', ids: ['clg-9'] } : null;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res ? { ok: true, result: res } : { ok: false, code: 'INVALID', message: 'Some fields need fixing.' }) });
  });
  await page.evaluate(([url, rf, rid, d]) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.setItem('cdhub.outbox.refused', JSON.stringify(rf));
    PQ.push({ id: 'pqtestjob1', at: new Date().toISOString(), fromTable: 'check_log', area: '', slot: '', th: '', date: d, fromId: '', fileId: '', err: '', ids: [], rids: [rid], awaits: null, linked: [],
      file: { kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'job.jpg', taken_on: d, source: 'Job' } });
    hubBoxDraw();
  }, [SINK, REFUSED, RID, PAST]);
  if (run) await page.evaluate(() => pqRun());
  return sent;
}

test('a photo whose save was refused is kept aside on this device and named on the Not saved line @regression', async ({ page, guard }) => {
  const sent = await open(page, guard);
  expect(await page.evaluate(() => PQ.length)).toBe(1);   // never deleted
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toContainText('1 photo(s) kept aside on this device.');
  expect(sent.filter((b) => b.action === 'file_add')).toHaveLength(0);
  await page.locator('#hub-outbox [data-outbox-ok]').click();   // the refusal dismissed: the photo is still said
  await expect(page.locator('#hub-outbox [data-outbox-photos-aside]')).toContainText('1 photo(s) not sent: the record was not saved');
});

test('Send again on a refused save takes its kept-aside photo with it and joins the saved row @regression', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['check_log', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-9', role: 'evidence', to_id: 'fil-1' });
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
});

test('Send again pressed before the photo was marked aside still takes the photo with the save @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, false);   // the refusal is drawn; the photo outbox has not run since
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toContainText('1 photo(s) kept aside on this device.');
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['check_log', 'file_add', 'link_add']);
});

test('a photo kept aside is still named while another photo waits to send @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.locator('#hub-outbox [data-outbox-ok]').click();
  await page.evaluate(() => { PQ.push({ id: 'pqtestjob2', at: new Date().toISOString(), fromTable: 'check_log', date: '2026-12-01', fromId: '', fileId: '', err: '', ids: [], rids: ['rid-still-kept'], linked: [], file: {} }); hubBoxDraw(); });
  await expect(page.locator('#hub-outbox [data-outbox-photos-aside]')).toContainText('1 photo(s) not sent');
  await expect(page.locator('#hub-outbox [data-outbox-photos]')).toContainText('1 photo waiting');
});

test('a photo that already has a saved row is not named as kept aside, even if one of its saves was refused @regression', async ({ page, guard }) => {
  await open(page, guard, false);
  await page.evaluate(() => { PQ[0].ids = ['clg-1']; hubBoxDraw(); });
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toBeVisible();
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).not.toContainText('kept aside');
});

test('Send again for one of two refused saves still lets the photo go with that save @regression', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => { PQ[0].lost.push('rid-other-refused'); pqPut(PQ[0]); });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['check_log', 'file_add', 'link_add']);
});

test('a photo already joined to another row stays kept aside for its refused save and joins it on Send again @regression', async ({ page, guard }) => {
  const sent = await open(page, guard, false);
  await page.evaluate(() => { Object.assign(PQ[0], { ids: ['clg-1'], linked: ['clg-1'], fileId: 'fil-0' }); });
  await page.evaluate(() => pqRun());
  expect(await page.evaluate(() => PQ.length)).toBe(1);   // not finished while one save is refused
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => sent.map((b) => b.table || b.action)).toEqual(['check_log', 'link_add']);
  expect(sent[1].fields).toMatchObject({ from_id: 'clg-9', to_id: 'fil-0' });
});

test('a refusal that arrives while Send again stores its photos is kept on the Not saved list @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => { const put = pqPut; window.pqPut = (j) => { const rf = JSON.parse(localStorage.getItem('cdhub.outbox.refused') || '[]');
    rf.push({ id: 'rid-arrived-meanwhile', at: new Date().toISOString(), table: 'check_log', action: 'add', fields: { check_type_id: 'cty-other-1' }, errors: {}, code: 'INVALID', message: 'Some fields need fixing.' });
    localStorage.setItem('cdhub.outbox.refused', JSON.stringify(rf)); window.pqPut = put; return put(j); }; });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.refused') || '[]').map((x) => x.id))).toEqual(['rid-arrived-meanwhile']);
});

test('a photo that cannot be stored on Send again leaves the refusal and the photo as they were, and says so @regression', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await page.evaluate(() => { window.pqPut = (j) => { j.mem = true; return Promise.resolve(); }; });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect(page.locator('#hub-outbox [data-outbox-again]')).toHaveText('Photo not stored: try again');
  expect(sent.filter((b) => b.table === 'check_log')).toHaveLength(0);
  expect(await page.evaluate(() => PQ[0].refused)).toBeTruthy();
});

test('a save that cannot be stored on this device on Send again keeps its Not saved entry and its photo as they were @regression', async ({ page, guard }) => {
  const sent = await open(page, guard);
  await expect.poll(() => page.evaluate(() => !!PQ[0].refused)).toBe(true);
  const before = await page.evaluate(() => JSON.stringify({ rids: PQ[0].rids, lost: PQ[0].lost, refused: PQ[0].refused }));
  await page.evaluate(() => { window.hubKeep = () => false; });   // the device store is full
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect(page.locator('#hub-outbox [data-outbox-again]')).toHaveText('Not stored on this device: try again');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.refused') || '[]').map((x) => x.id))).toEqual(['rid-present-past-1']);
  expect(await page.evaluate(() => JSON.stringify({ rids: PQ[0].rids, lost: PQ[0].lost, refused: PQ[0].refused }))).toBe(before);
  expect(sent.filter((b) => b.table === 'check_log')).toHaveLength(0);
});

test('Not stored on this device is shown on the redrawn button, after a first save was kept and a second was not @regression', async ({ page, guard }) => {
  await open(page, guard);
  await expect.poll(() => page.evaluate(() => !!PQ[0].refused)).toBe(true);
  await page.evaluate(() => { const real = hubKeep; let n = 0; window.hubKeep = (b) => (n++ === 0 ? real(b) : false); });   // full after one
  await page.evaluate(() => { const rf = JSON.parse(localStorage.getItem('cdhub.outbox.refused')); const x = JSON.parse(JSON.stringify(rf[0]));
    x.id = 'rid-present-past-2'; x.fields.happened_at = x.fields.happened_at.replace(/^(\d{4}-\d{2}-)(\d{2})/, (m, a, d) => a + String(+d - 1).padStart(2, '0'));
    rf.push(x); localStorage.setItem('cdhub.outbox.refused', JSON.stringify(rf)); hubBoxDraw(); });
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect(page.locator('#hub-outbox')).toContainText('Not stored on this device: try again');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(0);
});

test('a second press of Send again while the first is still storing does nothing @regression', async ({ page, guard }) => {
  await open(page, guard);
  await expect.poll(() => page.evaluate(() => !!PQ[0].refused)).toBe(true);
  await page.evaluate(() => { window.__keeps = 0; const real = hubKeep; window.hubKeep = (b) => { window.__keeps++; return real(b); };
    const put = pqPut; window.pqPut = (j) => new Promise((r) => setTimeout(r, 300)).then(() => put(j)); });
  await page.evaluate(() => BLDLazy.load(['outbox-again.js']));
  await page.evaluate(() => { const b = document.querySelector('#hub-outbox [data-outbox-again]'); b.click(); b.click(); });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.refused') || '[]').length)).toBe(0);
  expect(await page.evaluate(() => window.__keeps)).toBe(1);
});

test('a photo added while Send again stores its photos is kept when a photo cannot be stored @regression', async ({ page, guard }) => {
  await open(page, guard);
  await expect.poll(() => page.evaluate(() => !!PQ[0].refused)).toBe(true);
  await page.evaluate(() => { window.pqPut = (j) => new Promise((r) => setTimeout(r, 200)).then(() => { if (j.id === 'pqtestjob1' && j.rids && j.rids.length) j.mem = true; });
    setTimeout(() => PQ.push({ id: 'pqnewjob2', at: new Date().toISOString(), fromTable: 'check_log', rids: ['rid-other'], ids: [], linked: [], file: { kind: 'photo', data_base64: 'AAAA' } }), 50); });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect(page.locator('#hub-outbox')).toContainText('Photo not stored: try again');
  expect(await page.evaluate(() => PQ.map((j) => j.id).sort())).toEqual(['pqnewjob2', 'pqtestjob1']);
});

test('a kept-aside photo named on the Not saved line is not named again on its own line @regression', async ({ page, guard }) => {
  await open(page, guard);
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toContainText('1 photo(s) kept aside');
  await expect(page.locator('#hub-outbox [data-outbox-photos-aside]')).toHaveCount(0);
});
