// The Round's temperature Amend after it is sent (on a folding device, after a saved amend the form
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
    msg: page.locator(`.tmsg[data-area="${area}"][data-slot="pm"]`),
    am: page.locator(`.tamend[data-area="${area}"][data-slot="pm"]`)
  };
  await r.mn.fill('15.9'); await r.mn.blur();
  await r.mx.fill('16.8'); await r.mx.blur();
  await expect(r.msg.locator('[data-saved="good"]')).toBeVisible();
  await page.evaluate(() => go('round', false));   // the Round drawn again, as when it is opened later: every saved line offers Amend
  await r.am.getByRole('button', { name: 'Amend' }).click();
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
    await expect(r.msg.locator('.tc-hist')).toHaveText(/^Amended: min 15\.9 \u2192 16\.8, max 16\.8 \u2192 19\.3 at \d{1,2}:\d\d [AP]M \u00b7 Misread the thermometer$/);
    await expect(r.msg.locator('[data-saved="good"]')).toHaveText('Saved');
    await expect(r.msg.locator('.tcorr-form, .tc-min, .tc-max, .tc-pick, .tc-why, .tc-send')).toHaveCount(0);
    await expect(r.mn).toHaveValue('16.8');
    await expect(r.mx).toHaveValue('19.3');
    const shown = await page.locator(`input:visible`).evaluateAll((els) => els.filter((e) => e.value === '19.3').length);
    expect(shown, '19.3 shows once, in the reading box').toBe(1);
    await expect(r.am.getByRole('button', { name: 'Amend' })).toBeVisible();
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
  await expect(r.msg.locator('.tc-ref'), 'only the reference line says Saved: min–max').toHaveText(/^Saved: /);
  await expect(r.msg.locator('.tc-hist')).toHaveCount(0);
  await expect(r.msg.locator('.tc-min')).toBeVisible();
});

test('Cancel closes the amend form, sends nothing, and puts the saved line and Amend back', async ({ page, guard }) => {
  const { sent, r } = await openRound(page, guard, 412, saved());
  const before = sent.length;
  await r.msg.getByRole('button', { name: 'Cancel' }).click();
  await expect(r.msg.locator('.tcorr-form')).toHaveCount(0);
  await expect(r.msg.locator('[data-saved="good"]')).toBeVisible();
  await expect(r.msg.locator('.sv-line')).toHaveText(/^\d{1,2}:\d\d [AP]M$/);
  await expect(r.am.getByRole('button', { name: 'Amend' })).toBeVisible();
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
  await a.r.am.getByRole('button', { name: 'Amend' }).click();
  await a.r.msg.locator('.tc-max').fill('19.4');
  await a.r.msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(a.r.msg.locator('.tc-hist')).toBeVisible();
  await expect(a.r.msg.locator('.tc-pnote')).toHaveCount(0);
});

for (const width of [780, 1000, 1440]) {
  test(`on a wide screen the photo button sits beside Amend, not at the far edge (${width}px)`, async ({ page, guard }) => {
    const { r } = await openRound(page, guard, width, saved());
    await r.msg.getByRole('button', { name: 'Cancel' }).click();
    await page.evaluate(() => { T['BLD-breeding_rule.csv'] = [{ id: 'r-1', rule_key: 'job.temps_keep_photo', value: 'yes', effective_from: '2026-01-01' }]; go('round', false); });
    const area = await r.mn.getAttribute('data-area');
    const amend = r.am.getByRole('button', { name: 'Amend' });
    const photo = page.locator(`.tphoto[data-area="${area}"][data-slot="pm"] .btn`);
    await expect(amend).toBeVisible(); await expect(photo).toBeVisible();
    const a = await amend.boundingBox(), p = await photo.boundingBox(), line = await r.am.evaluate((el) => el.parentNode.getBoundingClientRect().right);
    expect(p.x - (a.x + a.width), 'photo right after Amend').toBeLessThanOrEqual(24);
    expect(p.x, 'photo after Amend, not before it').toBeGreaterThanOrEqual(a.x + a.width);
    expect(line - (p.x + p.width), 'not at the far edge').toBeGreaterThan(8);
    expect(Math.abs(p.y - a.y), 'Amend and the photo button share one baseline').toBeLessThanOrEqual(2);
    // nothing in the row moves when a reading saves: the am slot of the same row, before and after its save
    const cells = ['.tmin', '.tmax', '.tamend', '.tphoto'].map((c) => page.locator(`${c}[data-area="${area}"][data-slot="am"]`));
    const boxes = async () => Promise.all(cells.map((c) => c.boundingBox()));
    const before = await boxes();
    await cells[0].fill('15.9'); await cells[0].blur();
    await cells[1].fill('16.8'); await cells[1].blur();
    await expect(page.locator(`.tmsg[data-area="${area}"][data-slot="am"] [data-saved="good"]`)).toBeVisible();
    await expect(page.locator(`.tamend[data-area="${area}"][data-slot="am"]`).getByRole('button', { name: 'Amend' })).toBeVisible();
    expect(await boxes(), 'min, max, Amend and photo stay put after the save').toEqual(before);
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
