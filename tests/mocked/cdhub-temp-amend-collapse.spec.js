// The Round's temperature Amend after it is sent (the owner 19 Dec 2026, a folding device open: after a saved amend the form
// stayed open, so min and max showed twice with the reason, Why and a grey Send still there). Only the save script's "saved"
// closes it to Saved, what changed and the reason, then Amend again; kept on the device never says Saved; Cancel sends nothing;
// the script's photo_note shows when it is there. Invented rooms and readings; the save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_only_collapse/exec';
const DAY = '2026-11-11';   // a past day: am and pm can both be saved

// answer(body, n) decides the reply to a correction; every add is saved.
async function openRound(page, guard, width, answer) {
  await page.setViewportSize({ width, height: 900 });
  const sent = [];
  await page.addInitScript(([u, c]) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', c); } catch (e) {} }, [SCRIPT, 'test-code-1']);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    let b = {};
    try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) { b = {}; }
    if (route.request().method() === 'POST') sent.push(b);
    if (b.action === 'correct' && answer) return answer(route, b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rd-' + sent.length, at: '2026-11-11T13:00:00Z' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="round"]');
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="pm"]').first().getAttribute('data-area');
  const r = {
    mn: page.locator(`.tmin[data-area="${area}"][data-slot="pm"]`),
    mx: page.locator(`.tmax[data-area="${area}"][data-slot="pm"]`),
    msg: page.locator(`.tmsg[data-area="${area}"][data-slot="pm"]`)
  };
  await r.mn.fill('15.9'); await r.mn.blur();
  await r.mx.fill('16.8'); await r.mx.blur();
  await expect(r.msg).toContainText('Saved');
  await page.evaluate(() => go('round', false));   // the Round drawn again, as when it is opened later: every saved line offers Amend
  await r.msg.locator('xpath=..').getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min')).toBeVisible();
  return { sent, r };
}
const amend = async (r) => {
  await r.msg.locator('.tc-min').fill('16.8');
  await r.msg.locator('.tc-max').fill('19.3');
  await r.msg.locator('.tc-pick').selectOption('Misread the thermometer');
  await r.msg.getByRole('button', { name: 'Send amendment' }).click();
};
const saved = (extra) => (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: Object.assign({ status: 'saved', id: 'rd-fix', at: '2026-11-11T13:05:00Z' }, extra || {}) }) });

for (const width of [412, 780]) {
  test(`a saved amend closes the form: the numbers show once, then Saved, what changed and the reason, then Amend (${width}px) @regression`, async ({ page, guard }) => {
    const { sent, r } = await openRound(page, guard, width, saved());
    await amend(r);
    await expect(r.msg.locator('.tc-hist')).toHaveText(/^Amended: min 15\.9 \u2192 16\.8, max 16\.8 \u2192 19\.3 at \d\d:\d\d \u00b7 Misread the thermometer$/);
    await expect(r.msg.locator('[data-saved="good"]')).toHaveText('Saved');
    await expect(r.msg.locator('.tcorr-form, .tc-min, .tc-max, .tc-pick, .tc-why, .tc-send')).toHaveCount(0);
    await expect(r.mn).toHaveValue('16.8');
    await expect(r.mx).toHaveValue('19.3');
    const shown = await page.locator(`input:visible`).evaluateAll((els) => els.filter((e) => e.value === '19.3').length);
    expect(shown, '19.3 shows once, in the reading box').toBe(1);
    await expect(r.msg.locator('xpath=..').getByRole('button', { name: 'Amend', exact: true })).toBeVisible();
    expect(sent.filter((b) => b.action === 'correct')).toHaveLength(1);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, 'no sideways scroll').toBeLessThanOrEqual(0);
  });
}

test('an amend kept on the device never says Saved and the form stays open', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_INTERNET_DISCONNECTED|ERR_FAILED|Failed to fetch/);   // the pretend outage
  const { r } = await openRound(page, guard, 412, (route) => route.abort('internetdisconnected'));
  await amend(r);
  await expect(r.msg.locator('.tc-msg')).not.toHaveText('');
  await expect(r.msg.locator('.tc-msg')).not.toHaveText(/sending/);
  await expect(r.msg.locator('[data-saved="good"]')).toHaveCount(0);
  await expect(r.msg.locator('.tc-msg'), 'the status never says Saved').not.toContainText(/\bSaved\b/);
  await expect(r.msg.locator('.tc-ref'), 'only the reference line says Saved: min–max (owner 20 Dec 2026)').toHaveText(/^Saved: /);
  await expect(r.msg.locator('.tc-hist')).toHaveCount(0);
  await expect(r.msg.locator('.tc-min')).toBeVisible();
});

test('Cancel closes the amend form, sends nothing, and puts the saved line and Amend back', async ({ page, guard }) => {
  const { sent, r } = await openRound(page, guard, 412, saved());
  const before = sent.length;
  await r.msg.getByRole('button', { name: 'Cancel' }).click();
  await expect(r.msg.locator('.tcorr-form')).toHaveCount(0);
  await expect(r.msg).toContainText(/saved/i);
  await expect(r.msg.locator('xpath=..').getByRole('button', { name: 'Amend', exact: true })).toBeVisible();
  expect(sent.length, 'nothing sent').toBe(before);
  await expect(r.mn).toHaveValue('15.9');
  await expect(r.mx).toHaveValue('16.8');
});

test('the save script\'s photo_note shows under what changed; with none, no line', async ({ page, guard }) => {
  const note = 'Photo not carried over to the correction; the original keeps it.';
  let n = 0;   // the first correction carries the note, the second does not
  const a = await openRound(page, guard, 412, (route, b) => (n++ ? saved() : saved({ photo_note: note }))(route, b));
  await amend(a.r);
  await expect(a.r.msg.locator('.tc-pnote')).toHaveText(note);
  await a.r.msg.locator('xpath=..').getByRole('button', { name: 'Amend', exact: true }).click();
  await a.r.msg.locator('.tc-max').fill('19.4');
  await a.r.msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(a.r.msg.locator('.tc-hist')).toBeVisible();
  await expect(a.r.msg.locator('.tc-pnote')).toHaveCount(0);
});

// The owner 19 Dec 2026: the thermometer photo sits in its own right-hand column on every slot row, the same size, as tall as
// the reading boxes and never tight to the numbers; a row without a photo keeps the column, so nothing jumps.
// Later the same day (owner, "the image is tiny"; rule 9): one fixed square tile, bigger than the boxes, level with their top,
// the same size with or without a picture.
const THUMB = 'iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAIAAABt+uBvAAACrUlEQVR4nO3bXUhTYRzH8f9xGr1oLGFsiUGvIhFEwSpFA6GiiMAu6qYuKmjFHIOtVdpCjZCMswpNmwkT04souoroIroIjJUygmylvZAVJl1viYsc60I4SKC/wTlnBv0+d8/hgf/hy3MO7MCU8j21QnPLW+gb+NcxEMBAAAMBDAQwEMBAAAMBDAQwEMBAAAMBDAQwEMBAAAMBDAQwEMBAAAMBDAQwEMBAAAMBDAQwEMBAAAMBDATkZ7PpVqje7PtYKO5A6/wbeIIABgIYCGAggIEABgIYCGAggIEABgIYCMjqt9g8Jn9O9nZ2Dw28uPPovohkMpneju5P7z/mWyzuep99pWNm25tXr+/19BcsKkin00dPnSjbWK73xnNF7wm6Gry0tmy9oigzyycPHy9euqSlI7T/UG1/OKJt61LbvMGzTdev1J33hdU2nUNzSW8gf1PDvoMHtOXzp89q9u4Wka07nBtmHZPC5UXJREJEkonkr6mUzqG5pPcRsxavmL2cGP8eiw7Goi+XFRUec5/Urrv8nkbvOUdpyY/xCX9zg86huWTwS3r697TNbmu+0bpzV01Ybdeu94Uj3mDgWqTTc+HM0EDU2KGmMjiQtdjqrKoQEWdVxdfPY9r1b2NftlVXisj26spYdNDYoaYyONCmLZtHhuMiMjIcX71ujYikplIiUrKqdDT+TkQ+vB21OezGDjWV3nfQXw4fP9Kltj/ou5tnsbj8HhEJNbZcVC+7fHU9N2+LiKLI6YDX2KGmUrL5xyG/SdOcGAhgIICBAAYCGAhgIICBAAYCGAhgIICBAAYCGAhgIICBgKw+mP3PeIIABgIYCGAggIEABgIYCGAggIEABgIYCGAggIEABgIYCGAggIEABgIYCGAggIEABgIYCGAggIEABgIYCGAg4A+oqYm8EvFOMQAAAABJRU5ErkJggg==';
for (const width of [390, 600, 780, 840]) {
  test(`the photo column: every slot's photo tile ends at the same right edge, level with its reading's boxes, one square size bigger than the boxes (${width}px) @regression`, async ({ page, guard }) => {
    const { r } = await openRound(page, guard, width, saved());
    await r.msg.getByRole('button', { name: 'Cancel' }).click();
    const area = await r.mn.getAttribute('data-area');
    await page.evaluate(([a, png]) => {
      const id = (ROUND[roundKey(CD._roundDate || todayISO(), a)] || {}).t_pm.id;
      T['BLD-breeding_rule.csv'] = [{ id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' }];
      T['BLD-links.csv'] = [{ id: 'lk-1', from_table: 'area_reading', from_id: id, role: 'evidence', to_table: 'files', to_id: 'fil-1', to_date: '' }];
      PQ_PIC[id] = 'data:image/png;base64,' + png;
      go('round', false);
    }, [area, THUMB]);
    await expect(page.locator(`.tphoto[data-area="${area}"][data-slot="pm"] img`)).toBeVisible();
    const m = await page.evaluate(() => [...document.querySelectorAll('#main .tphoto')].map((p) => {
      const b = p.querySelector(':scope>:not(.tpw)'), im = b && b.querySelector('img'), x = b.getBoundingClientRect();
      const inp = document.querySelector(`.tmin[data-area="${p.dataset.area}"][data-slot="${p.dataset.slot}"]`).getBoundingClientRect();
      return { right: Math.round(p.closest('.card').getBoundingClientRect().right - x.right), top: Math.abs(x.top - inp.top), img: !!im, w: Math.round(x.width), h: Math.round(x.height), boxH: Math.round(inp.height) };
    }));
    expect(m.length).toBeGreaterThanOrEqual(2);
    expect(new Set(m.map((x) => x.right)).size, 'one right edge for every photo control').toBe(1);
    expect(m.some((y) => y.img), 'one slot has its picture').toBe(true);
    for (const x of m) expect(x.top, 'level with its reading boxes').toBeLessThanOrEqual(1);
    expect(new Set(m.map((x) => x.w + 'x' + x.h)).size, 'one size, with or without a picture').toBe(1);
    for (const x of m) { expect(x.w, 'square').toBe(x.h); expect(x.h, 'bigger than the boxes').toBeGreaterThan(x.boxH); }
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, 'no sideways scroll').toBeLessThanOrEqual(0);
  });
}

test('on another device a kept photo with no local picture still shows as a button with the camera icon', async ({ page, guard }) => {
  const { r } = await openRound(page, guard, 412, saved());
  await r.msg.getByRole('button', { name: 'Cancel' }).click();
  const area = await r.mn.getAttribute('data-area');
  await page.evaluate((a) => {
    const id = (ROUND[roundKey(CD._roundDate || todayISO(), a)] || {}).t_pm.id;
    T['BLD-breeding_rule.csv'] = [{ id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' }];
    T['BLD-links.csv'] = [{ id: 'lk-1', from_table: 'area_reading', from_id: id, role: 'evidence', to_table: 'files', to_id: 'fil-1', to_date: '' }];
    Object.keys(PQ_PIC).forEach((k) => { delete PQ_PIC[k]; });   // nothing taken on this device
    go('round', false);
  }, area);
  const btn = page.locator(`.tphoto[data-area="${area}"][data-slot="pm"] .rpview`);
  await expect(btn).toContainText('\u2713 Photo saved');
  await expect(btn).toContainText('\ud83d\udcf7');
  await expect(btn.locator('img')).toHaveCount(0);
});
