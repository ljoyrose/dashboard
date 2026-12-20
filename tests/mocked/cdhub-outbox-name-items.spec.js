// The owner rule of 14 Dec 2026: any count names its items or opens to them in one select. On 17 Dec the outbox line said
// "2 removed: kept aside on this device, not sent." and "1 photo waiting", with no way to see which entries those were or
// what Undo would do. Each line now opens to its items. Placeholder rooms and thermometers only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

const SINK = 'https://script.google.com/macros/s/PRETENDSCRIPT/exec';

test('the removed count opens to each kept-aside entry by place and half day, and says what Undo does; after Undo, Send finds them already saved and sends nothing @regression @live', async ({ page, guard }) => {
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    // the records already hold both readings (they arrived later from another try)
    const rows = [
      { id: 'rdg-1', area_id: 'area-1', thermometer_id: 'th-p1', period_start: '2026-12-15 00:00', min_c: '12.0', max_c: '18.0' },
      { id: 'rdg-2', area_id: 'area-1', thermometer_id: 'th-p2', period_start: '2026-12-15 12:00', min_c: '12.0', max_c: '18.0' }
    ];
    const out = b.action === 'read' ? { ok: true, result: { rows: rows.filter((r) => !b.filter || !b.filter.area_id || r.area_id === b.filter.area_id), truncated: false } }
      : { ok: true, result: { status: 'saved', id: 'rdg-new', at: new Date().toISOString() } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
  });
  await HUBS.cdhub.open(page, guard);
  const words = await page.evaluate((url) => {
    window.sinkGate = async () => ({ ok: true, url, code: 'pretend-code' });
    T['BLD-thermometer.csv'] = [{ id: 'th-p1', name: 'Pretend 1', area_id: 'area-1' }, { id: 'th-p2', name: 'Pretend 2', area_id: 'area-1' }];
    const at = new Date(Date.now() - 30 * 3600000).toISOString(), now = new Date().toISOString();   // first pressed 30 hours ago
    const mk = (k, th, ps) => ({ id: 'cd-aside-' + k + '00001', at, asideAt: now, asideFrom: 'box',
      body: { v: 1, request_id: 'cd-aside-' + k + '00001', table: 'area_reading', action: 'add', fields: { area_id: 'area-1', thermometer_id: th, period_start: ps, min_c: '12.0', max_c: '18.0' } } });
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify([mk('a', 'th-p1', '2026-12-15T00:00:00+00:00'), mk('b', 'th-p2', '2026-12-15T12:00:00+00:00')]));
    hubStopSending(); hubChipOpen = true; hubBoxDraw();
    return { room: hubRoomCode('area-1'), day: dmyShort('2026-12-15') };
  }, SINK);
  const bar = page.locator('#hub-outbox');
  const head = bar.locator('[data-outbox-aside="2"]');
  await expect(head).toContainText('2 removed: kept aside on this device, not sent.');
  await head.click();   // the count opens to its items
  const items = bar.locator('details[data-ob-fold="aside"] [data-ob-list] li');
  await expect(items.nth(0)).toHaveText(`${words.room} · Pretend 1, morning, ${words.day}`);
  await expect(items.nth(1)).toHaveText(`${words.room} · Pretend 2, evening, ${words.day}`);
  await expect(bar.locator('[data-ob-undo-says]')).toContainText('New temperatures and daily checks are checked against the records first, so they are not saved twice.');
  await expect(bar.locator('[data-ob-undo-says]')).not.toContainText('correction');
  await page.evaluate(() => hubBoxDraw());   // the bar is drawn again: the open list stays open
  await expect(bar.locator('details[data-ob-fold="aside"]')).toHaveAttribute('open', '');
  await expect(items.nth(1)).toHaveText(`${words.room} · Pretend 2, evening, ${words.day}`);   // and still lists its items
  await bar.locator('[data-outbox-undo]').click();
  await expect(bar.locator('[data-outbox-old="2"]')).toContainText('not confirmed');   // back, waiting for Send: nothing went by itself
  expect(sent.filter((b) => b.action === 'add' || b.action === 'add_many')).toEqual([]);
  await bar.locator('[data-outbox-send-old]').click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();   // both found in the records: marked saved
  expect(sent.filter((b) => b.action === 'add' || b.action === 'add_many')).toEqual([]);   // and not sent again
});

// Bugbot on #1429: a correction read the same as the reading it corrects. (Waiting photos: their own rows, #1484.)
test('a kept-aside correction says Correction, never read as the reading it corrects @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const w = await page.evaluate(() => {
    const at = new Date().toISOString(), day = dayMinus(todayISO(), 1);
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify([{ id: 'rq-fix-1', at, asideAt: at, asideFrom: 'box',
      body: { table: 'area_reading', action: 'correct', corrects_id: 'ar-1', fields: { area_id: 'area-1', period_start: day + 'T00:00:00Z', min_c: '11.0', max_c: '13.0' } } }]));
    hubBoxDraw();
    return { room: hubRoomCode('area-1'), dmy: dmyShort(day) };
  });
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-aside]').click();
  await expect(bar.locator('[data-ob-fold="aside"] li').first()).toHaveText(new RegExp('^Correction: ' + w.room));
});

// Bugbot on #1429 (4 findings): the list names only what the count counts, photos included; an opened list stays open when
// the bar is drawn again before its toggle event; and a correction is never said to be checked against the records.
const aside = (k, extra, at) => Object.assign({ id: 'cd-aside-' + k, at, asideAt: at, asideFrom: 'box',
  body: { table: 'area_reading', action: 'add', fields: { area_id: 'area-1', period_start: '2026-12-15T00:00:00+00:00', min_c: '12.0', max_c: '18.0' } } }, extra || {});

test('the removed list leaves out entries Close hid, as the count and Undo do @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => {
    const old = new Date(Date.now() - 60000).toISOString(), now = new Date().toISOString();
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify([{ id: 'cd-aside-old', at: old, asideAt: old, asideFrom: 'box', body: { table: 'check_log', action: 'add', fields: { happened_at: '2026-12-14T09:00:00Z' } } }]));
    hubAsideClose();   // Close hides the older entry
    const l = JSON.parse(localStorage.getItem('cdhub.outbox.aside'));
    l.push({ id: 'cd-aside-new', at: now, asideAt: now, asideFrom: 'box', body: { table: 'area_reading', action: 'add', fields: { area_id: 'area-1', period_start: '2026-12-15T00:00:00+00:00', min_c: '12.0', max_c: '18.0' } } });
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify(l));
    hubBoxDraw();
  });
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-aside="1"]')).toBeVisible();
  await bar.locator('[data-outbox-aside]').click();
  await expect(bar.locator('[data-ob-fold="aside"] [data-ob-list] li:not([data-ob-undo-says])')).toHaveCount(1);
});

test('a kept-aside photo is named in the removed list, with why it was kept aside @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const w = await page.evaluate(() => {
    const now = new Date().toISOString();
    PQ.push({ id: 'pq-test-1', area: 'area-1', slot: 'pm', th: '', date: '2026-12-15', aside: now, why: 'replaced', file: { kind: 'photo' } });
    hubBoxDraw();
    return { room: hubRoomCode('area-1'), day: dmyShort('2026-12-15') };
  });
  const bar = page.locator('#hub-outbox');
  await expect(bar.locator('[data-outbox-aside="1"]')).toBeVisible();
  await bar.locator('[data-outbox-aside]').click();
  await expect(bar.locator('[data-ob-fold="aside"] [data-ob-list] li').first()).toHaveText(`Photo: ${w.room}, evening, ${w.day} (replaced by a newer photo)`);
});

test('an opened removed list stays open when the bar is drawn again before its toggle event runs @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const open = await page.evaluate(() => {
    const now = new Date().toISOString();
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify([{ id: 'cd-aside-x', at: now, asideAt: now, asideFrom: 'box', body: { table: 'check_log', action: 'add', fields: { happened_at: '2026-12-14T09:00:00Z' } } }]));
    hubBoxDraw();
    const d = document.querySelector('#hub-outbox details[data-ob-fold="aside"]');
    d.open = true; hubBoxDraw();   // drawn again in the same task: the toggle event has not run yet
    return !!document.querySelector('#hub-outbox details[data-ob-fold="aside"]').open;
  });
  expect(open).toBe(true);
});

test('a kept-aside correction is never said to be checked against the records; it is sent as it is @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => {
    const at = new Date().toISOString();
    localStorage.setItem('cdhub.outbox.aside', JSON.stringify([{ id: 'rq-fix-2', at, asideAt: at, asideFrom: 'box',
      body: { table: 'area_reading', action: 'correct', corrects_id: 'ar-1', fields: { area_id: 'area-1', period_start: '2026-12-15T00:00:00Z', min_c: '11.0', max_c: '13.0' } } }]));
    hubBoxDraw();
  });
  const bar = page.locator('#hub-outbox');
  await bar.locator('[data-outbox-aside]').click();
  const says = bar.locator('[data-ob-undo-says]');
  await expect(says).toContainText('A correction is sent as it is.');
  await expect(says).not.toContainText('checked against the records');
});
