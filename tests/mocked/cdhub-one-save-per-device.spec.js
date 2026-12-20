// ONE SAVE AT A TIME PER DEVICE (20 Dec 2026, overseer; live 03:01-03:11Z: 20 BUSY on one device while it back-filled
// empty-room readings). Two open copies of the hub, or the hub and the staff page, each sent on their own, so each met the
// other's save as someone else's, knocked again every few seconds and then stopped after 3 busy. Each save now holds the
// device-wide lock 'cdhub-save' while it is sent. Pretend script that lets one save write at a time (as the real one does)
// and answers BUSY to any save that arrives while another is writing. Invented ids, codes and rooms only.
// The stuck-lock and no-lock tests guard the fallback (they pass before the fix too), so they are not @regression.
const { test, expect } = require('../support/test');

const SINK = 'https://script.google.com/macros/s/PRETENDSCRIPT/exec';
const CORS = { 'access-control-allow-origin': '*' };
const KEPT_MSG = 'Not sent yet. Kept on this device. Don\u2019t retype.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The pretend script: one write at a time; ms(id) is how long a save takes; busyFirst(id) answers BUSY that many times first.
async function fakeScript(context, o = {}) {
  const log = { now: 0, max: 0, busy: 0, saved: [], tries: {} };
  await context.route(SINK, async (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = JSON.parse(route.request().postData() || '{}');
    const ids = b.action === 'add_many' ? b.items.map((x) => x.request_id) : [b.request_id];
    const busy = () => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'BUSY', message: 'Someone else is saving right now.' }) });
    ids.forEach((id) => { log.tries[id] = (log.tries[id] || 0) + 1; });
    if (log.now > 0) { log.busy++; return busy(); }
    if (o.busyFirst && log.tries[ids[0]] <= o.busyFirst(ids[0])) return busy();
    log.now++; log.max = Math.max(log.max, log.now);
    await sleep(o.ms ? o.ms(ids[0]) : 1500);
    log.now--; log.saved.push(...ids);
    const one = (id) => ({ status: 'saved', id: 'rec-' + id.slice(-4), who: 'River', at: '2026-12-20T03:00:00+00:00' });
    const result = b.action === 'add_many' ? { items: ids.map((id) => ({ request_id: id, ok: true, result: one(id) })) } : one(ids[0]);
    return route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ ok: true, result }) });
  });
  return log;
}

async function hubPage(page) {
  await page.goto('cdhub/');
  const btn = page.locator('#signinbtn'), signedIn = () => page.evaluate(() => hubCanSend());
  await expect.poll(async () => (await signedIn()) || (await btn.isVisible())).toBe(true);   // a second tab is signed in already
  if (!(await signedIn())) await btn.click();
  await page.evaluate((url) => { window.sinkGate = async () => ({ ok: true, url, code: 'river-staff-441' }); }, SINK);
  await expect.poll(() => page.evaluate(() => hubCanSend())).toBe(true);
}
const check = (rid) => ({ request_id: rid, table: 'check_log', action: 'add', fields: { check_type_id: 'cty-pretend', outcome: 'ok' } });
const hubSave = (page, rid) => page.evaluate((b) => sinkSend(b).then((r) => ({ r, msg: sinkMsg(r) })), check(rid));
const noLocks = () => { try { delete Navigator.prototype.locks; } catch (e) { /* none here */ } };

test('two hub tabs saving at once send one save at a time and both land, with no busy answer @regression', async ({ page, context }) => {
  const log = await fakeScript(context);
  const two = await context.newPage();
  await hubPage(page); await hubPage(two);
  const [a, b] = await Promise.all([hubSave(page, 'cd-tab-a-000001'), hubSave(two, 'cd-tab-b-000001')]);
  expect(log.max).toBe(1);
  expect(log.busy).toBe(0);
  expect(a.msg).toMatch(/^Saved /);
  expect(b.msg).toMatch(/^Saved /);
  expect(log.saved.sort()).toEqual(['cd-tab-a-000001', 'cd-tab-b-000001']);
});

test('a real busy answer is kept with the short device words and goes again by itself later @regression', async ({ page, context }) => {
  const log = await fakeScript(context, { ms: () => 200, busyFirst: () => 4 });   // another device holds the script: the first try and 3 retries are busy
  await page.clock.install();
  await hubPage(page);
  let done = false;
  const p = hubSave(page, 'cd-real-busy-01').then((x) => { done = true; return x; });
  for (let i = 0; i < 20 && !done; i++) { await page.clock.fastForward(3000); await sleep(150); }
  const { r, msg } = await p;
  expect(r.ok).toBe(false);
  expect(r.kept).toBe(true);
  expect(r.message).toBe(KEPT_MSG);
  expect(msg).not.toMatch(/^Saved/);   // statuses stay honest: kept, never Saved
  expect(log.tries['cd-real-busy-01']).toBe(4);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox')))).toHaveLength(1);
  for (let i = 0; i < 20 && !log.saved.length; i++) { await page.clock.fastForward(10000); await sleep(200); }   // the outbox timer, no tap
  expect(log.saved).toEqual(['cd-real-busy-01']);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.stopped'))).toBeNull();
});

test('a save from a second tab while the first tab has a long save on its way waits its turn and never stops the outbox @regression', async ({ page, context }) => {
  const log = await fakeScript(context, { ms: (id) => (id === 'cd-long-tab-a01' ? 7000 : 500) });
  const two = await context.newPage();
  await hubPage(page); await hubPage(two);
  const a = hubSave(page, 'cd-long-tab-a01');
  await sleep(300);
  const b = await hubSave(two, 'cd-after-tab-b1');
  expect((await a).msg).toMatch(/^Saved /);
  expect(b.msg).toMatch(/^Saved /);
  expect(log.saved).toEqual(['cd-long-tab-a01', 'cd-after-tab-b1']);   // B lands after A
  expect(log.busy).toBe(0);
  for (const p of [page, two]) {
    expect(await p.evaluate(() => localStorage.getItem('cdhub.outbox.stopped'))).toBeNull();
    await expect(p.locator('#hub-outbox')).not.toContainText('Busy 3 times');
  }
});

test('the hub and the staff page saving at once send one save at a time and both land @regression', async ({ page, context }) => {
  const log = await fakeScript(context);
  const staff = await context.newPage();
  await hubPage(page);
  await staff.goto('cdhub/staff/');
  const s = staff.evaluate((url) => {
    const s = BLDSave.create({ autoFlush: false });
    s.setScriptUrl(url); s.setCode('FAKE-CODE-1');
    return s.act('link_add', { subject_id: 'dog-pretend-1', target_id: 'area-1' }, 'st-link-0000001');
  }, SINK);
  const h = hubSave(page, 'cd-hub-staff-01');
  const [sr, hr] = await Promise.all([s, h]);
  expect(sr.ok).toBe(true);
  expect(hr.msg).toMatch(/^Saved /);
  expect(log.max).toBe(1);
  expect(log.busy).toBe(0);
  expect(log.saved.sort()).toEqual(['cd-hub-staff-01', 'st-link-0000001']);
});

test('a lock another tab never lets go does not stop a save: it goes after the wait', async ({ page, context }) => {
  const log = await fakeScript(context, { ms: () => 200 });
  const other = await context.newPage();
  await other.goto('cdhub/staff/');
  await other.evaluate(() => { navigator.locks.request('cdhub-save', () => new Promise(() => {})); });   // held for ever
  await expect.poll(() => other.evaluate(async () => (await navigator.locks.query()).held.length)).toBe(1);
  await page.clock.install();
  await hubPage(page);
  let done = false;
  const p = hubSave(page, 'cd-stuck-lock-1').then((x) => { done = true; return x; });
  for (let i = 0; i < 12 && !done; i++) { await page.clock.fastForward(5000); await sleep(150); }
  expect((await p).msg).toMatch(/^Saved /);
  expect(log.saved).toEqual(['cd-stuck-lock-1']);
});

test('without the lock in the browser, two tabs saving at once still both land, as before', async ({ page, context }) => {
  await context.addInitScript(noLocks);
  const log = await fakeScript(context);
  const two = await context.newPage();
  await hubPage(page); await hubPage(two);
  expect(await page.evaluate(() => !!navigator.locks)).toBe(false);
  const [a, b] = await Promise.all([hubSave(page, 'cd-nolock-a0001'), hubSave(two, 'cd-nolock-b0001')]);
  expect(a.msg).toMatch(/^Saved /);
  expect(b.msg).toMatch(/^Saved /);
  expect(log.saved.sort()).toEqual(['cd-nolock-a0001', 'cd-nolock-b0001']);
});

test('as the page hides, one kept entry is handed to the browser, not every one at once @regression', async ({ page }) => {
  await page.goto('cdhub/');
  await page.evaluate((url) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'test-code-1');
    window.__hidden = [];
    window.hubCanSend = () => true;
    window.fetch = (u, o) => { if (o && o.keepalive) window.__hidden.push(String(o.body || '')); return new Promise(() => {}); };
    const at = new Date(Date.now() - 60000).toISOString();
    localStorage.setItem('cdhub.outbox', JSON.stringify(['cd-hide-000001', 'cd-hide-000002', 'cd-hide-000003'].map((id) => ({ id, at, body: { v: 1, request_id: id, table: 'area_reading', action: 'add', fields: { area_id: 'area-1', room_empty: 'yes' } } }))));
  }, SINK.replace('PRETENDSCRIPT', 'AKfyTEST_only_123'));
  expect(await page.evaluate(() => hubSendOnHide())).toBe(1);
  expect(await page.evaluate(() => window.__hidden.length)).toBe(1);
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox')))).toHaveLength(3);   // nothing leaves the box
});
