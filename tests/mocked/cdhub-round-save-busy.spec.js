// Save audit H2 + M11 (17 Dec 2026). The round's reading line must show what the save script holds:
// H2: a number changed while the first reading is still saving is never shown as saved; the saved state is what was sent.
// M11: a reading kept on this device and then refused frees its boxes and says "Not saved" on its line.
// Invented rooms and readings; the save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_only_busy/exec';
const DAY = '2026-11-11';   // a past day: am can be saved

async function openRound(page, guard, answer) {
  const sent = [];
  await page.addInitScript(([u, c]) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', c); } catch (e) {} }, [SCRIPT, 'test-code-1']);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, async (route) => {
    let b = {}; try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) { b = {}; }
    if (route.request().method() === 'POST') sent.push(b);
    if (answer) { const done = await answer(route, b, sent); if (done) return; }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rd-' + sent.length, at: '2026-11-11T09:00:00Z' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="round"]');
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  return { sent, area, mn: page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), mx: page.locator(`.tmax[data-area="${area}"][data-slot="am"]`), msg: page.locator(`.tmsg[data-area="${area}"][data-slot="am"]`) };
}

test('@regression a max changed while the reading is still saving is never shown as saved: the line keeps what was sent and says the change was not saved', async ({ page, guard }) => {
  let release;
  const held = new Promise((r) => { release = r; });
  const r = await openRound(page, guard, async (route, b) => { if (b.table === 'area_reading' && b.action === 'add') await held; return false; });
  await r.mn.fill('11.2'); await r.mn.blur();
  await r.mx.fill('19.0'); await r.mx.blur();
  await expect.poll(() => r.sent.filter((b) => b.table === 'area_reading').length).toBe(1);   // on its way
  await r.mx.fill('19.3'); await r.mx.blur();   // changed while it saves
  release();
  await expect(r.msg).toContainText('Saved');
  await expect(r.msg).toContainText('Not saved: 11.2–19.3');
  const kept = await page.evaluate(([a, d]) => { const s = (ROUND[roundKey(d, a)] || {}).t_am || {}; return [s.min, s.max]; }, [r.area, DAY]);
  expect(kept).toEqual(['11.2', '19.0']);   // the record, as sent
  expect(r.sent.filter((b) => b.table === 'area_reading').map((b) => b.fields.max_c)).toEqual(['19.0']);
});

test('@regression a reading kept on this device and then refused frees its boxes and says Not saved on its line', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|Failed to load resource/);
  let down = true;
  const r = await openRound(page, guard, async (route, b) => { if (down && b.table === 'area_reading') { await route.abort('internetdisconnected'); return true; } return false; });
  await r.mn.fill('11.2'); await r.mn.blur();
  await r.mx.fill('19.0'); await r.mx.blur();
  await expect(r.msg).not.toHaveText(/Saving/);
  const rid = await r.msg.getAttribute('data-rid');
  expect(rid).toBeTruthy();
  await page.evaluate((id) => hubRefuse(id, { ok: false, code: 'INVALID', message: 'Check the entry.' }), rid);   // the kept reading, refused when sent later
  await expect(r.msg).toContainText('Not saved');
  down = false;
  await r.mx.fill('19.1'); await r.mx.blur();   // typing again sends again: the slot is not stuck busy
  await expect.poll(() => r.sent.filter((b) => b.table === 'area_reading' && b.fields && b.fields.max_c === '19.1').length).toBe(1);
});

// OV13 17 Dec 2026: a room marked empty for a slot is not due, so it counts as covered in Today's "Temps t of N" (room_empty
// = yes on area_reading; no new "not needed" marker for temperatures). Guards index.html's "an empty mark with no reading
// counts as covered".
test('@regression a room marked empty with no reading counts as covered in the Today Temps count', async ({ page, guard }) => {
  await openRound(page, guard);
  const got = await page.evaluate(() => {
    const day = todayISO(), a = liveCabins(day)[0];
    CD._roundDate = day; foldAreaReadings([]); const before = mainNums(true)[0].value;
    foldAreaReadings([{ id: 'rd-empty', area_id: a.id, room_empty: 'yes', min_c: '', max_c: '', period_start: day + 'T00:00:00Z', taken_at: day + 'T08:00:00Z' }]);
    CD._roundDate = day;
    return { before, tile: mainNums(true)[0].value, n: liveCabins(day).length };
  });
  expect([got.before, got.tile]).toEqual(['0 of ' + got.n, '1 of ' + got.n]);   // the empty mark is what moves it
});

// Save audit M12 (17 Dec 2026): the save script answers an unusual reading (outside its limits) with "Save anyway?"
// (confirm_unusual). The round must offer Save anyway, which sends the same reading with confirm_unusual = yes.
test('@regression an unusual Round reading offers Save anyway, which sends it again with confirm_unusual = yes', async ({ page, guard }) => {
  const r = await openRound(page, guard, async (route, b) => {
    if (b.table === 'area_reading' && b.fields && b.fields.confirm_unusual !== 'yes') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'INVALID', message: 'Check the entry.', fields: { max_c: 'Unusual: outside -10 to 50 C. Check the number, or save anyway.', confirm_unusual: 'Save anyway?' } }) });
      return true;
    }
    return false;
  });
  await r.mn.fill('11.2'); await r.mn.blur();
  await r.mx.fill('55.0'); await r.mx.blur();
  await expect(r.msg).toContainText('Unusual');
  await r.msg.getByRole('button', { name: 'Save anyway' }).click();
  await expect(r.msg).toContainText('Saved');
  expect(r.sent.filter((b) => b.table === 'area_reading').map((b) => [b.fields.max_c, b.fields.confirm_unusual || ''])).toEqual([['55.0', ''], ['55.0', 'yes']]);
});
