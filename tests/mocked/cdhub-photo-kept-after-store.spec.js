// A ROUND PHOTO IS "KEPT" ONLY ONCE IT IS STORED (19 Dec 2026). The line said "Photo waiting to send (kept on this
// device)" while the photo was only in memory and its write to the device's storage had not finished; a reload in that
// gap lost the photo (seen as a test failing 1 in 3 under load). Now the line says "Photo saving…" until the write has
// finished. Invented room; pretend script; the write is held open by the test.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { unfold } = require('../support/fold-open');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const RULE = { id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' };

test('a round photo says kept on this device only once it is stored, and is there after a reload @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'x-1' } }) }));
  await page.evaluate(() => go('round'));
  await page.locator('#rdate').fill('2026-11-11');
  await page.locator('#rdate').dispatchEvent('change');
  await page.evaluate((r) => { T['BLD-breeding_rule.csv'] = r; go('round', false); }, [RULE]);
  // hold the device-storage write open, as a slow device would
  await page.evaluate(() => { const put = pqPut; window.__hold = new Promise((r) => { window.__release = r; }); window.pqPut = (j) => window.__hold.then(() => put(j)); });
  const btn = page.locator('.rphoto[data-slot="am"]').first();
  const area = await btn.getAttribute('data-area');
  await page.waitForFunction(() => LOAD.later === 'ok');
  await unfold(btn);
  await btn.click();
  await page.locator(`[data-round-read^="${area}|am"] input[data-rread="choose"]`).setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  const ctl = page.locator(`.tphoto[data-area="${area}"][data-slot="am"]`);
  await expect(ctl).toContainText('Photo saving');   // not yet stored: never "kept on this device"
  await expect(ctl).not.toContainText('kept on this device');
  expect(await page.evaluate(() => hubPhotoRow())).not.toContain('Kept on this device');   // the outbox row waits for the write too
  await page.evaluate(() => window.__release());
  await expect(ctl).toContainText('Photo waiting to send (kept on this device)');
  expect(await page.evaluate(() => hubPhotoRow())).toContain('Kept on this device');
  await page.reload();
  await page.waitForFunction(() => LOAD && LOAD.state === 'ok');
  await expect.poll(() => page.evaluate(() => PQ.length)).toBe(1);   // stored, so still there after the reload
});

// A proof photo (a prescription, a medicine given, a Done photo) said "kept on this phone" even when the device could not
// store it. It now says to keep the page open, as the Round line does.
test('a proof photo the device could not store never says kept on this phone @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NETWORK' }) }));
  await page.evaluate(() => {
    window.pqPut = (j) => { j.mem = true; return Promise.resolve(); };   // the device's storage refused the write
    const wrap = document.createElement('div'), a = document.createElement('div'); wrap.appendChild(a); document.body.appendChild(wrap);
    hubProofOffer(a, 'prescription', 'rx-test-1', 'prescription.jpg', 'Prescription: Pretend', medRxSender('rx-test-1', '2026-11-11'));
  });
  await page.locator('[data-proof-for="prescription"] input[type="file"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  const msg = page.locator('[data-proof-for="prescription"] [data-ev-photo] .msg');
  await expect(msg).toHaveText('Photo waiting to send (keep this page open: this device could not store it).');
});

// An earlier photo for the same record that was stored must not make a new one, whose own write failed, read as kept.
test('a second proof photo the device could not store says so even when an earlier one was stored @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NETWORK' }) }));
  await page.evaluate(() => {
    PQ.push({ id: 'pq-earlier', fromTable: 'prescription', fromId: 'rx-test-2', area: '', slot: '', th: '', date: '2026-11-11', mem: false, hold: true });   // stored earlier, still waiting
    window.pqPut = (j) => { j.mem = true; return Promise.resolve(); };   // the new photo's write fails
    const wrap = document.createElement('div'), a = document.createElement('div'); wrap.appendChild(a); document.body.appendChild(wrap);
    hubProofOffer(a, 'prescription', 'rx-test-2', 'prescription.jpg', 'Prescription: Pretend', medRxSender('rx-test-2', '2026-11-11'));
  });
  await page.locator('[data-proof-for="prescription"] input[type="file"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.locator('[data-proof-for="prescription"] [data-ev-photo] .msg')).toHaveText('Photo waiting to send (keep this page open: this device could not store it).');
});

// The photo just added may be set aside while it is being sent; its failed store still shows, never "kept with the record".
test('a proof photo set aside while sending, whose store failed, never says kept @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NETWORK' }) }));
  await page.evaluate(() => {
    window.pqPut = (j) => { j.mem = true; j.aside = true; return Promise.resolve(); };   // its write fails and it is set aside while sending
    const wrap = document.createElement('div'), a = document.createElement('div'); wrap.appendChild(a); document.body.appendChild(wrap);
    hubProofOffer(a, 'prescription', 'rx-test-3', 'prescription.jpg', 'Prescription: Pretend', medRxSender('rx-test-3', '2026-11-11'));
  });
  await page.locator('[data-proof-for="prescription"] input[type="file"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  const msg = page.locator('[data-proof-for="prescription"] [data-ev-photo] .msg');
  await expect(msg).toHaveText('Photo waiting to send (keep this page open: this device could not store it).');
});

// Every state of a waiting Round photo, drawn straight from the photo outbox: the words match what is stored.
test('the Round line and the outbox row name a failed store even with a send error or a second photo @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const out = await page.evaluate((rule) => {
    T['BLD-breeding_rule.csv'] = [rule];
    const at = { area: 'area-t', slot: 'am', th: '', date: '2026-11-11' }, line = () => roundPhotoCtl('area-t', 'am', '', '2026-11-11', { at: '' });
    const r = {};
    PQ.length = 0; PQ.push(Object.assign({ id: 'q1', mem: true, err: 'no signal' }, at)); r.errNotStored = line();
    PQ.length = 0; PQ.push(Object.assign({ id: 'q2', mem: false, err: 'no signal' }, at)); r.errStored = line();
    PQ.length = 0; PQ.push(Object.assign({ id: 'q3', mem: false }, at), Object.assign({ id: 'q4', mem: true }, at)); r.mixedRow = hubPhotoRow();
    PQ.length = 0; PQ.push(Object.assign({ id: 'q5', mem: false }, at)); r.storedRow = hubPhotoRow(); r.stored = line();
    PQ.length = 0;
    return r;
  }, RULE);
  expect(out.errNotStored).toContain('Photo waiting to send: no signal (keep this page open: this device could not store it)');
  expect(out.errStored).toContain('Photo waiting to send: no signal');
  expect(out.errStored).not.toContain('could not store');
  expect(out.mixedRow).not.toContain('Kept on this device');   // one of the two is not stored
  expect(out.storedRow).toContain('Kept on this device');
  expect(out.stored).toContain('Photo waiting to send (kept on this device)');
});

// An older removed photo for the same record whose store failed must not change what a new, stored photo says.
test('an older set-aside proof photo never changes what a new stored one says @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NETWORK' }) }));
  await page.evaluate(() => {
    PQ.push({ id: 'pq-old', fromTable: 'prescription', fromId: 'rx-test-4', area: '', slot: '', th: '', date: '2026-11-11', mem: true, aside: '2026-11-11T09:00:00Z' });   // removed earlier, never stored
    window.pqPut = (j) => { j.mem = false; return Promise.resolve(); };   // the new photo is stored
    const wrap = document.createElement('div'), a = document.createElement('div'); wrap.appendChild(a); document.body.appendChild(wrap);
    hubProofOffer(a, 'prescription', 'rx-test-4', 'prescription.jpg', 'Prescription: Pretend', medRxSender('rx-test-4', '2026-11-11'));
  });
  await page.locator('[data-proof-for="prescription"] input[type="file"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.locator('[data-proof-for="prescription"] [data-ev-photo] .msg')).toHaveText('Photo waiting to send (kept on this device). It is sent when there is signal.');
});

// The Round keep offer reads its own slot's current photo: an older removed one whose store failed changes nothing.
test('a Round keep offer photo that was stored says kept, whatever an older removed photo did @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NETWORK' }) }));
  await page.evaluate((rule) => {
    T['BLD-breeding_rule.csv'] = [rule];
    const at = { area: 'area-k', slot: 'am', th: '', date: todayISO() };
    PQ.push(Object.assign({ id: 'pq-gone', mem: true, aside: '2026-11-11T09:00:00Z', why: 'replaced' }, at));   // removed earlier, never stored
    window.pqPut = (j) => { j.mem = false; return Promise.resolve(); };   // the new photo is stored
    const wrap = document.createElement('div'), row = document.createElement('div'), msg = document.createElement('span');
    row.className = 'tmp'; row.appendChild(msg); wrap.appendChild(row); document.body.appendChild(wrap);
    roundPhoto('area-k', 'am', '', { ok: true, result: { status: 'saved', id: 'ar-k1' } }, todayISO(), msg);
  }, RULE);
  await page.locator('[data-round-photo="area-k|am"] input[type="file"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.locator('[data-round-photo="area-k|am"] [data-ev-photo] .msg')).toHaveText('Photo waiting to send (kept on this device). It is sent when there is signal.');
});

// Another photo queued (another record, a job photo) before this offer's message runs must not take its place.
test('a proof photo keeps its own status when another photo is queued before its message @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); }, SINK);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'NETWORK' }) }));
  await page.evaluate(() => {
    window.pqPut = (j) => {
      if (j.fromId === 'rx-test-5') { j.mem = true; pqAdd({ fromTable: 'check_log', fromId: 'job-other', hold: 1, area: '', slot: '', th: '', date: '2026-11-11', file: {} }); }   // its write fails; another photo is queued meanwhile
      else j.mem = false;
      return Promise.resolve();
    };
    const wrap = document.createElement('div'), a = document.createElement('div'); wrap.appendChild(a); document.body.appendChild(wrap);
    hubProofOffer(a, 'prescription', 'rx-test-5', 'prescription.jpg', 'Prescription: Pretend', medRxSender('rx-test-5', '2026-11-11'));
  });
  await page.locator('[data-proof-for="prescription"] input[type="file"]').setInputFiles({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
  await expect(page.locator('[data-proof-for="prescription"] [data-ev-photo] .msg')).toHaveText('Photo waiting to send (keep this page open: this device could not store it).');
});

// A Done photo chosen earlier whose store failed, or one still being stored, never reads "kept on this phone".
test('the Done line says kept on this phone only for photos that are stored @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const out = await page.evaluate(() => {
    const day = todayLondon(), r = {};
    window.pqPut = () => new Promise(() => {});   // the write after Done is still running
    EV_PICK['job-a'] = [{ fields: {}, poId: 'pq-a' }]; PQ.push({ id: 'pq-a', hold: 1, mem: true, key: 'job-a|' + day });   // chosen earlier, store failed
    r.failed = evAfter('job-a', day, [], ['rid-a']);
    EV_PICK['job-b'] = [{ fields: {}, poId: 'pq-b' }]; PQ.push({ id: 'pq-b', hold: 1, mem: false, key: 'job-b|' + day });   // chosen earlier, stored
    r.stored = evAfter('job-b', day, [], ['rid-b']);
    EV_PICK['job-c'] = [{ fields: {} }];   // chosen with no stored job yet: its store starts now
    r.pending = evAfter('job-c', day, [], ['rid-c']);
    return r;
  });
  expect(out.failed).toBe(' 1 photo waiting to send (keep this page open: this device could not store it).');
  expect(out.stored).toBe(' 1 photo kept on this device: it goes with the save.');
  expect(out.pending).toBe(' 1 photo on its way.');   // plain words: no hidden characters
});

// A store still running when Done is pressed says "on its way"; if it then fails, the line changes to keep this page open.
test('the Done line changes to keep this page open when a photo store fails after Done @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => {
    const day = todayLondon();
    window.pqPut = () => new Promise(() => {});   // the write after Done is still running
    EV_PICK['job-late'] = [{ fields: {} }];
    const p = document.createElement('p'); p.setAttribute('data-late-line', ''); p.textContent = 'Saved 10:00.' + evAfter('job-late', day, [], ['rid-late']);
    document.body.appendChild(p);
    PQ[PQ.length - 1].mem = true;   // the write then fails
  });
  await expect(page.locator('[data-late-line]')).toHaveText('Saved 10:00. 1 photo waiting to send (keep this page open: this device could not store it).');
});

// One recheck per Done line: a second Done for the same job replaces the first. It goes on while the line is off the page
// (a redraw brings the line back from its kept copy), and stops once the store settles.
test('a second Done does not start a second recheck, and the recheck stops once the store settles @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const ticks = await page.evaluate(async () => {
    const day = todayLondon(), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.pqPut = () => new Promise(() => {});   // every write still running
    let n = 0; const st = window.setTimeout; window.setTimeout = function (f, ms) { if (ms === 500) n++; return st.apply(this, arguments); };
    const p = document.createElement('p'); document.body.appendChild(p);
    EV_PICK['job-twice'] = [{ fields: {} }]; p.textContent = evAfter('job-twice', day, [], ['rid-1']);
    EV_PICK['job-twice'] = [{ fields: {} }]; p.textContent = evAfter('job-twice', day, [], ['rid-2']);   // Done again for the same job
    await wait(1300); const both = n;
    p.remove(); PQ[PQ.length - 1].mem = false; PQ[PQ.length - 2].mem = false; n = 0; await wait(1300); const after = n;   // stored
    window.setTimeout = st;
    return { both, after };
  });
  expect(ticks.both).toBeLessThanOrEqual(4);   // one loop: about 2 ticks a second, not 4
  expect(ticks.after).toBeLessThanOrEqual(1);   // the store settled: the loop stops at its next tick
});

// With two Done lines on screen saying the same words, a late store failure changed the first one it
// found, not its own; and a dog card redraw brought "on its way" back from its kept copy. Each line now carries its own
// mark: only its line changes, in its kept copy too, and it turns from good to warn.
test('a late store failure changes only its own Done line, its kept copy too, and turns it to a warning @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const r = await page.evaluate(async () => {
    const day = todayLondon(), wait = (ms) => new Promise((x) => setTimeout(x, ms));
    window.pqPut = () => new Promise(() => {});   // both writes still running
    const line = (k, rid) => { EV_PICK[k] = [{ fields: {} }]; const p = document.createElement('p'); p.className = 'msg good'; p.textContent = 'Saved.' + evAfter(k, day, [], [rid]); document.body.appendChild(p); return [p, PQ[PQ.length - 1]]; };
    const [pa] = line('job-a', 'rid-a'), [pb, jb] = line('job-b', 'rid-b');
    DDUE_MSG['dog-x'] = { key: 'job-b', label: '', text: pb.textContent };
    jb.mem = true;   // the second line's write fails
    await wait(1200);
    return { a: pa.textContent, b: pb.textContent, bWarn: pb.classList.contains('warn'), kept: DDUE_MSG['dog-x'].text };
  });
  expect(r.a).toContain('1 photo on its way.');
  expect(r.a).not.toContain('could not store');
  expect(r.b).toContain('1 photo waiting to send (keep this page open: this device could not store it).');
  expect(r.bWarn).toBe(true);
  expect(r.kept).toContain('could not store it');
});
