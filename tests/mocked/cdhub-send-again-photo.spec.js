// SEND AGAIN TAKES ITS PHOTO ALONG (18 Dec 2026; the owner 17 Dec: nothing lost silently). A job evidence photo whose
// save was refused is kept aside as not sent (main, #1505). Send again re-sends that save, and now takes the photo with
// it: once the save is saved, file_add then link_add to the new row, and the photo leaves the outbox. A re-sent save
// refused again puts the photo back aside, never deleted. The Not saved entry names its kept-aside photos, and the
// aside line does not name them again. Ported from the closed #1434 spec, on main's aside model. Invented rows;
// pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const PAST = day(-9);
const RID = 'rid-present-past-1';
const ERRS = { happened_at: 'That is more than 7 days ago. Check the date, or save anyway.', confirm_unusual: 'Save anyway?' };
const refused = (id, on, dogs, at) => ({ id, at: at || new Date().toISOString(), table: 'check_log', action: 'add_session',
  fields: { check_type_id: 'cty-round_presence-1', dog_ids: dogs, exceptions: '', outcome: 'recorded', happened_at: on + 'T12:00:00Z' },
  errors: ERRS, code: 'INVALID', message: 'Some fields need fixing.' });
const REFUSED = [refused(RID, PAST, 'sub-test-dog-1')];

const ids = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox.refused') || '[]').map((x) => x.id));
const job = (page) => page.evaluate(() => PQ[0] && { aside: !!PQ[0].aside, why: PQ[0].why || '', lost: PQ[0].lost || [], n: PQ.length });
const stored = (page, id) => page.evaluate((x) => new Promise((ok) => { const r = indexedDB.open('cdhub-photo-outbox');
  r.onsuccess = () => { const db = r.result; const s = db.transaction(db.objectStoreNames[0]).objectStore(db.objectStoreNames[0]).get(x); s.onsuccess = () => ok(s.result || null); s.onerror = () => ok(null); }; r.onerror = () => ok(null); }), id);

async function open(page, guard, { rf = REFUSED, rids = [RID], again = 'saved' } = {}) {
  await HUBS.cdhub.open(page, guard);
  const sent = [], mode = { again };
  await page.route(SINK, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    if (mode.again === 'offline') return route.abort('internetdisconnected');
    const res = b.action === 'file_add' ? { status: 'saved', id: 'fil-1' } : b.action === 'link_add' ? { status: 'saved', id: 'lnk-1' }
      : mode.again === 'saved' && b.fields && b.fields.confirm_unusual === 'yes' ? { status: 'saved', id: 'clg-9', ids: ['clg-9'] } : null;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res ? { ok: true, result: res }
      : { ok: false, code: 'INVALID', message: 'Some fields need fixing.', fields: { happened_at: ERRS.happened_at } }) });
  });
  await page.evaluate(([url, r, ri]) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.setItem('cdhub.outbox.refused', JSON.stringify(r));
    return pqAdd({ id: 'pqtestjob1', fromTable: 'check_log', ids: [], rids: ri, date: '2026-12-18', file: { kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'job.jpg', source: 'Job' } });
  }, [SINK, rf, rids]);
  await expect.poll(() => job(page)).toMatchObject({ aside: true, why: 'not sent' });   // main: kept aside, never deleted
  await page.evaluate(() => hubBoxDraw());
  return { sent, mode };
}
const order = (sent) => sent.map((b) => b.table || b.action);

test('Send again takes the photo kept aside as not sent with the save, under the same request id, and joins it to the saved row @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => order(sent)).toEqual(['check_log', 'file_add', 'link_add']);
  expect(sent[0].request_id).toBe(RID);   // the same request id: the photo's rid matches the delivery
  expect(sent[2].fields).toMatchObject({ from_table: 'check_log', from_id: 'clg-9', role: 'evidence', to_id: 'fil-1' });
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);
});

test('a photo kept aside as not sent is named on its Not saved entry and not again on the aside line @regression', async ({ page, guard }) => {
  await open(page, guard);
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toContainText('1 photo(s) kept aside on this device.');
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toHaveCount(0);
  await page.evaluate(() => { localStorage.setItem('cdhub.outbox.aside.closed', new Date().toISOString()); hubBoxDraw(); });   // closed after the photo was set aside
  await page.waitForTimeout(20);
  await page.locator('#hub-outbox [data-outbox-ok]').click();   // the refusal dismissed: the photo is now said on the aside line, once
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toHaveCount(0);
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toContainText('1 waiting for a record that was not saved: kept aside on this device.');
  await expect(page.locator('#hub-outbox [data-outbox-aside]')).toContainText('1 removed');
});

test('Undo after OK brings back the refusal with its photo named on it, and Send again still takes the photo @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  await page.locator('#hub-outbox [data-outbox-ok]').click();
  await page.locator('#hub-outbox [data-outbox-undo]').click();
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toContainText('1 photo(s) kept aside on this device.');
  await expect.poll(() => job(page)).toMatchObject({ aside: true, why: 'not sent' });   // never relabelled as not joined
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => order(sent)).toEqual(['check_log', 'file_add', 'link_add']);
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
});

test('Send again never takes a photo the person removed or one replaced by a newer photo @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  await page.evaluate((rid) => Promise.all(['removed', 'replaced', ''].map((w, i) => {
    const j = { id: 'pqother' + i, at: new Date().toISOString(), fromTable: 'check_log', date: '2026-12-18', fromId: '', fileId: '', err: '', ids: [], rids: [], lost: [rid], awaits: null, linked: [],
      aside: new Date().toISOString(), file: { kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'o.jpg' } };
    if (w) j.why = w; PQ.push(j); return pqPut(j);
  })), RID);
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => page.evaluate(() => PQ.map((j) => j.id))).toEqual(['pqother0', 'pqother1', 'pqother2']);   // the not-sent one joined and left
  expect(order(sent)).toEqual(['check_log', 'file_add', 'link_add']);
  expect(await page.evaluate(() => PQ.map((j) => [!!j.aside, j.why || '']))).toEqual([[true, 'removed'], [true, 'replaced'], [true, '']]);
});

test('a re-sent save that is refused again puts its photo back aside as not sent, never deleted @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, { again: 'refused' });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => order(sent)).toEqual(['check_log']);
  await expect.poll(() => ids(page)).toEqual([RID]);
  await page.evaluate(() => pqRun());
  await expect.poll(() => job(page)).toMatchObject({ aside: true, why: 'not sent', lost: [RID], n: 1 });
  expect(await stored(page, 'pqtestjob1')).toMatchObject({ why: 'not sent' });
  await expect(page.locator('#hub-outbox [data-outbox-refused]')).toContainText('1 photo(s) kept aside on this device.');
  expect(sent.filter((b) => b.action === 'file_add' || b.action === 'link_add')).toHaveLength(0);
});

test('a refusal that arrives while Send again stores its photo stays on the Not saved list @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => { const put = pqPut; window.pqPut = (j) => { const rf = JSON.parse(localStorage.getItem('cdhub.outbox.refused') || '[]');
    rf.push({ id: 'rid-arrived-meanwhile', at: new Date().toISOString(), table: 'check_log', action: 'add', fields: { check_type_id: 'cty-other-1' }, errors: {}, code: 'INVALID', message: 'Some fields need fixing.' });
    localStorage.setItem('cdhub.outbox.refused', JSON.stringify(rf)); window.pqPut = put; return put(j); }; });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect.poll(() => ids(page)).toEqual(['rid-arrived-meanwhile']);
});

test('a photo that cannot be stored on Send again leaves the refusal and the photo as they were, and says so @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  await page.evaluate(() => { const put = pqPut; window.pqPut = (j) => (j.aside ? put(j) : (j.mem = true, Promise.resolve())); });   // only the un-asided copy fails to store
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect(page.locator('#hub-outbox [data-outbox-again]')).toHaveText('Photo not stored: try again');
  expect(order(sent)).toEqual([]);
  expect(await ids(page)).toEqual([RID]);
  expect(await job(page)).toMatchObject({ aside: true, why: 'not sent', lost: [RID] });
  expect(await stored(page, 'pqtestjob1')).toMatchObject({ why: 'not sent', lost: [RID] });
});

test('a save that cannot be stored on this device on Send again keeps its Not saved entry and its photo as they were, and says so @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  await page.evaluate(() => { window.hubKeep = () => false; });   // the device store is full
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect(page.locator('#hub-outbox [data-outbox-again]')).toHaveText('Not stored on this device: try again');
  expect(await ids(page)).toEqual([RID]);
  expect(await job(page)).toMatchObject({ aside: true, why: 'not sent', lost: [RID] });
  await expect.poll(async () => ((await stored(page, 'pqtestjob1')) || {}).aside).toBeTruthy();   // the device copy is put back too
  expect(order(sent)).toEqual([]);
});

test('Send again for one of two refused saves lets the photo go with that save, and it stays aside for the other @regression', async ({ page, guard }) => {
  const RID2 = 'rid-present-past-2', D2 = day(-10);
  const { sent } = await open(page, guard, { rf: [REFUSED[0], refused(RID2, D2, 'sub-test-dog-1|sub-test-dog-2')], rids: [RID, RID2] });
  expect(await job(page)).toMatchObject({ lost: [RID, RID2] });
  await page.locator(`#hub-outbox [data-outbox-again="${RID}"]`).click();
  await expect.poll(() => order(sent)).toEqual(['check_log', 'file_add', 'link_add']);
  expect(sent[2].fields).toMatchObject({ from_id: 'clg-9' });
  await expect.poll(() => job(page)).toMatchObject({ aside: true, why: 'not sent', lost: [RID2], n: 1 });   // joined; kept aside for the save still refused
  expect(await ids(page)).toEqual([RID2]);
  await expect(page.locator(`#hub-outbox [data-outbox-refused="${RID2}"]`)).toContainText('1 photo(s) kept aside on this device.');
});

test('a photo whose refused save is sent again inside a newer same-day send joins under that send request id @regression', async ({ page, guard }) => {
  const OLD = 'rid-present-old', NEW = 'rid-present-new', t = Date.now();
  const rf = [refused(OLD, PAST, 'sub-test-dog-1', new Date(t - 60000).toISOString()), refused(NEW, PAST, 'sub-test-dog-1|sub-test-dog-2', new Date(t).toISOString())];
  const { sent } = await open(page, guard, { rf, rids: [OLD] });
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect.poll(() => order(sent)).toEqual(['check_log', 'file_add', 'link_add']);
  expect(sent[0].request_id).toBe(NEW);   // one round day is one send, under the newest request id
  expect(sent[2].fields).toMatchObject({ from_id: 'clg-9', to_id: 'fil-1' });
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);   // carried over: never set aside as not joined
});

// BUGBOT, PR 1507 (18 Dec 2026): four Send again faults, each with the test that stops it.
const sameDay = () => { const t = Date.now(); return [refused('rid-present-old', PAST, 'sub-test-dog-1', new Date(t - 60000).toISOString()),
  refused('rid-present-new', PAST, 'sub-test-dog-1|sub-test-dog-2', new Date(t).toISOString())]; };

test('Send again under a newer same-day id keeps a photo the person removed aside as removed, and only moves its ids @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, { rf: sameDay(), rids: ['rid-present-old'] });
  await page.evaluate(() => { const j = { id: 'pqgone1', at: new Date().toISOString(), fromTable: 'check_log', date: '2026-12-18', fromId: '', fileId: '', err: '', ids: [], rids: [], lost: ['rid-present-old'], awaits: null, linked: [],
    aside: new Date().toISOString(), why: 'removed', file: { kind: 'photo', mime: 'image/jpeg', data_base64: 'AAAA', name: 'o.jpg' } }; PQ.push(j); return pqPut(j); });
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect.poll(() => page.evaluate(() => PQ.map((j) => j.id))).toEqual(['pqgone1']);   // the not-sent one joined and left
  await page.waitForTimeout(300);
  expect(order(sent)).toEqual(['check_log', 'file_add', 'link_add']);   // never a file_add or link_add for the removed one
  expect(await page.evaluate(() => [!!PQ[0].aside, PQ[0].why, PQ[0].lost])).toEqual([true, 'removed', ['rid-present-new']]);
  expect(await stored(page, 'pqgone1')).toMatchObject({ why: 'removed', lost: ['rid-present-new'] });
});

test('Send again waits for the photos still loading from this device, so one not yet in memory still joins under the send id @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, { rf: sameDay(), rids: ['rid-present-old'] });
  await expect.poll(async () => ((await stored(page, 'pqtestjob1')) || {}).why).toBe('not sent');
  await page.evaluate(() => { PQ.splice(0, PQ.length); hubBoxDraw(); });   // on the device, not yet loaded into the page
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect.poll(() => order(sent)).toEqual(['check_log', 'file_add', 'link_add']);
  expect(sent[0].request_id).toBe('rid-present-new');
  expect(sent[2].fields).toMatchObject({ from_id: 'clg-9', to_id: 'fil-1' });
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
});

test('a save that cannot be stored on this device says Not stored on this device: try again on the button still shown @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  await page.evaluate(() => { const set = Storage.prototype.setItem;   // the device store is full for the save outbox
    Storage.prototype.setItem = function (k, v) { if (k === 'cdhub.outbox') throw new Error('QuotaExceededError'); return set.call(this, k, v); }; });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect(page.locator('#hub-outbox [data-outbox-again]')).toHaveText('Not stored on this device: try again');
  expect(await ids(page)).toEqual([RID]);
  expect(order(sent)).toEqual([]);
});

test('a second press on Send again while the first is storing does nothing, and never writes a sent photo back to this device @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard);
  await page.evaluate(() => { const put = pqPut; let n = 0;   // a slow device store: the second copy lands late
    window.pqPut = (j) => (j.aside || PQ.indexOf(j) >= 0 ? put(j) : new Promise((ok) => setTimeout(ok, ++n === 1 ? 400 : 1500)).then(() => put(j))); });
  const b = page.locator('#hub-outbox [data-outbox-again]');
  await b.click();
  await b.click();
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
  await page.waitForTimeout(1800);
  expect(sent.filter((x) => x.action === 'file_add')).toHaveLength(1);
  expect(sent.filter((x) => x.action === 'link_add')).toHaveLength(1);
  expect(await stored(page, 'pqtestjob1')).toBeNull();
});

// BUGBOT, PR 1507, second pass (18 Dec 2026): reading the photos from this device before Send again.
const onDeviceOnly = (page) => page.evaluate(() => { const j = PQ[0]; PQ.splice(0, PQ.length);   // on this device, never yet run in the page
  j.rids = (j.rids || []).concat(j.lost || []); j.lost = []; delete j.aside; delete j.why; j.notSent = 0; hubBoxDraw(); return pqPut(j); });

test('Send again waits for the photo run that loading starts, so a photo just loaded is not set aside and joins under the send id @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, { rf: sameDay(), rids: ['rid-present-old'] });
  await onDeviceOnly(page);
  await page.evaluate(() => { const put = pqPut;   // the run started by loading is slow to store
    window.pqPut = (j) => (j.id === 'pqtestjob1' && j.notSent && !j.aside ? new Promise((ok) => setTimeout(ok, 300)).then(() => put(j)) : put(j)); });
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect.poll(() => order(sent)).toEqual(['check_log', 'file_add', 'link_add']);
  expect(sent[0].request_id).toBe('rid-present-new');
  expect(sent[2].fields).toMatchObject({ from_id: 'clg-9', to_id: 'fil-1' });
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
});

test('Send again that cannot read the photos on this device changes nothing and says Photos not read: try again @regression', async ({ page, guard }) => {
  const { sent } = await open(page, guard, { rf: sameDay(), rids: ['rid-present-old'] });
  await onDeviceOnly(page);
  await page.evaluate(() => { const tx = pqTx; window.pqTx = (m, fn) => (m === 'readonly' ? Promise.reject(new Error('read failed')) : tx(m, fn)); });
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect(page.locator('#hub-outbox [data-outbox-again]').first()).toHaveText('Photos not read: try again');
  await page.waitForTimeout(300);
  expect(order(sent)).toEqual([]);
  expect(await ids(page)).toEqual(['rid-present-old', 'rid-present-new']);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').length)).toBe(0);
  expect(await stored(page, 'pqtestjob1')).toMatchObject({ rids: ['rid-present-old'] });
});

test('the Send again storage message stays on its button when the outbox is drawn again later @regression', async ({ page, guard }) => {
  await open(page, guard);
  await page.evaluate(() => { const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'cdhub.outbox') throw new Error('QuotaExceededError'); return set.call(this, k, v); }; });
  await page.locator('#hub-outbox [data-outbox-again]').click();
  await expect(page.locator('#hub-outbox [data-outbox-again]')).toHaveText('Not stored on this device: try again');
  await page.evaluate(() => { hubBoxDraw(); pqRedraw(PQ[0]); });   // a later redraw of the outbox
  await expect(page.locator('#hub-outbox [data-outbox-again]')).toHaveText('Not stored on this device: try again');
});

test('a photo read only from this device by Send again goes back on its held job, as when the page opens @regression', async ({ page, guard }) => {
  await open(page, guard, { rf: sameDay(), rids: ['rid-present-old'] });
  await onDeviceOnly(page);
  await page.evaluate(() => { window.__ev = 0; const ev = evBack; window.evBack = function () { window.__ev++; return ev.apply(this, arguments); }; });
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect.poll(() => page.evaluate(() => window.__ev)).toBeGreaterThan(0);
});

test('a Send again that ends with try again still sends the photos it read from this device @regression', async ({ page, guard }) => {
  await open(page, guard, { rf: sameDay(), rids: ['rid-present-old'] });
  await onDeviceOnly(page);
  await page.evaluate(() => { const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k === 'cdhub.outbox') throw new Error('QuotaExceededError'); return set.call(this, k, v); };
    window.__runs = 0; const run = pqRun; window.pqRun = function () { window.__runs++; return run.apply(this, arguments); }; });
  await page.locator('#hub-outbox [data-outbox-again]').first().click();
  await expect(page.locator('#hub-outbox [data-outbox-again]').first()).toHaveText('Not stored on this device: try again');
  await expect.poll(() => page.evaluate(() => window.__runs)).toBeGreaterThan(0);
});

test.describe('with the service worker running', () => {
  test.use({ serviceWorkers: 'allow' });
  test('once the page files are kept, Send again works offline: its code comes from the kept copy and the save waits with its photo @regression', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/net::ERR_INTERNET_DISCONNECTED|Failed to load resource/);
    await page.goto('cdhub/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(async () => !!(await caches.match(new URL('outbox-again.js', location.href).pathname)))).toBe(true);
    const { sent, mode } = await open(page, guard, { again: 'offline' });
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const fromSw = [];
    page.on('response', (r) => { if (/\/cdhub\/outbox-again\.js/.test(r.url())) fromSw.push(r.fromServiceWorker()); });
    await page.context().route(/\/cdhub\/outbox-again\.js/, (route) => route.abort('internetdisconnected'));   // no network for it
    await page.context().setOffline(true);
    await page.locator('#hub-outbox [data-outbox-again]').click();
    await expect.poll(() => page.evaluate(() => typeof window.BLDOutboxAgain)).toBe('object');
    expect(fromSw).toEqual([true]);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => x.id))).toEqual([RID]);   // queued on this device
    expect(await ids(page)).toEqual([]);
    await expect.poll(() => job(page)).toMatchObject({ aside: false, n: 1 });   // waits with the save, never lost
    expect(await stored(page, 'pqtestjob1')).toBeTruthy();
    await page.context().setOffline(false);
    mode.again = 'saved';
    await page.evaluate(() => hubFlush());
    await expect.poll(() => order(sent).slice(-3)).toEqual(['check_log', 'file_add', 'link_add']);
    await expect.poll(() => page.evaluate(() => PQ.length)).toBe(0);
  });
});
