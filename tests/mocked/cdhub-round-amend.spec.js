// Amend a saved room reading on The round (the owner 2 Dec 2026, a folding phone: after Amend the max box was a sliver at the
// card edge, so the max could not be typed; and the owner was told to "Tell" the owner). The form takes the whole row:
// min and max full width and editable, the reading's own boxes do not move, a correction row carries corrects_id = the
// original, max under min is refused in plain words. Invented rooms and readings; the save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');
const { unfold } = require('../support/fold-open');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_only_amend/exec';
const DAY = '2026-11-11';   // a past day: am and pm can both be saved

async function openRound(page, guard, width, signedIn = true) {
  await page.setViewportSize({ width, height: 900 });
  const sent = [];
  await page.addInitScript(([u, c]) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', c); } catch (e) {} }, [SCRIPT, 'test-code-1']);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    let b = {};
    try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) { b = {}; }
    if (route.request().method() === 'POST') sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rd-' + sent.length, at: '2026-11-11T13:00:00Z' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  if (!signedIn) await page.evaluate(() => { window.TOKEN = ''; });
  await tabClick(page, '#nav button[data-go="round"]');
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  await unfold(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`));
  await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toBeVisible();
  const row = (slot) => ({
    mn: page.locator(`.tmin[data-area="${area}"][data-slot="${slot}"]`),
    mx: page.locator(`.tmax[data-area="${area}"][data-slot="${slot}"]`),
    msg: page.locator(`.tmsg[data-area="${area}"][data-slot="${slot}"]`),
    am: page.locator(`.tamend[data-area="${area}"][data-slot="${slot}"]`)
  });
  return { sent, area, row };
}
async function saveAndOpenAmend(r, min, max) {
  await r.mn.fill(min); await r.mn.blur();
  await r.mx.fill(max); await r.mx.blur();
  await expect(r.msg.locator('[data-saved="good"]')).toBeVisible();
  await r.mx.fill('19.0'); await r.mx.blur();   // typing over a saved box: the owner is offered Amend
  await r.am.getByRole('button', { name: 'Amend' }).click();
}

for (const width of [360, 412, 600, 768, 860, 1440]) {
  for (const slot of ['am', 'pm']) {
    test(`${width}px ${slot}: after Amend, min and max are full width and editable, the reading boxes stay put, and the correction carries corrects_id @regression`, async ({ page, guard }) => {
      const { sent, row } = await openRound(page, guard, width);
      const r = row(slot);
      await r.mn.fill('11.2'); await r.mn.blur();
      await r.mx.fill('12.5'); await r.mx.blur();
      await expect(r.msg.locator('[data-saved="good"]')).toBeVisible();
      const saved = sent.find((b) => b.table === 'area_reading' && b.action === 'add');
      const before = { mn: await r.mn.boundingBox(), mx: await r.mx.boundingBox() };
      await r.mx.fill('13.0'); await r.mx.blur();
      await r.am.getByRole('button', { name: 'Amend' }).click();
      const fmn = r.msg.locator('.tc-min'), fmx = r.msg.locator('.tc-max');
      await expect(fmn).toBeEditable(); await expect(fmx).toBeEditable();
      const card = await r.msg.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," tmp ")][1]').boundingBox();
      const a = await fmn.boundingBox(), z = await fmx.boundingBox();
      for (const b of [a, z]) {
        expect(b.width, 'a box wide enough to type in').toBeGreaterThanOrEqual(Math.min(120, card.width * 0.4));
        expect(b.x).toBeGreaterThanOrEqual(card.x - 1);
        expect(b.x + b.width, 'inside the card').toBeLessThanOrEqual(card.x + card.width + 1);
      }
      expect(z.x, 'max sits beside min, not on top of it').toBeGreaterThanOrEqual(a.x + a.width);
      const after = { mn: await r.mn.boundingBox(), mx: await r.mx.boundingBox() };
      expect([after.mn.x, after.mn.width, after.mx.x, after.mx.width]).toEqual([before.mn.x, before.mn.width, before.mx.x, before.mx.width]);
      await fmx.fill('14.5');
      await r.msg.locator('.tc-why').fill('misread the dial');
      await r.msg.getByRole('button', { name: 'Send amendment' }).click();
      await expect(r.msg.locator('.tc-hist')).toContainText('Amended');
      const c = sent.find((b) => b.action === 'correct');
      expect(c.corrects_id).toBe('rd-' + (sent.indexOf(saved) + 1));
      expect(c.fields).toMatchObject({ min_c: '11.2', max_c: '14.5' });
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(over, 'no sideways scroll').toBeLessThanOrEqual(0);
    });
  }
}

test('the owner case, a folding phone open (600px): pm saved, then Amend, then only max changed; one correction row, min kept @regression @live', async ({ page, guard }) => {
  const { sent, row, area } = await openRound(page, guard, 600);
  const r = row('pm');
  await saveAndOpenAmend(r, '12.1', '12.5');
  const saved = sent.find((b) => b.table === 'area_reading' && b.action === 'add');
  await expect(r.msg.locator('.tc-min')).toHaveValue('12.1');
  expect((await r.msg.locator('.tc-max').boundingBox()).width, 'the max box is a box, not a sliver').toBeGreaterThanOrEqual(120);
  await r.msg.locator('.tc-max').fill('15.0');
  await r.msg.locator('.tc-why').fill('max typed wrong');
  await r.msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(r.msg.locator('.tc-hist')).toContainText('Amended');
  const fixes = sent.filter((b) => b.action === 'correct');
  expect(fixes).toHaveLength(1);
  expect(fixes[0].corrects_id).toBe('rd-' + (sent.indexOf(saved) + 1));
  expect(fixes[0].fields).toMatchObject({ area_id: area, min_c: '12.1', max_c: '15.0' });
  expect(fixes[0].fields.period_start).toBe(saved.fields.period_start);
  await expect(r.mn).toHaveValue('12.1');
  await expect(r.mx).toHaveValue('15.0');
});

test('Amend with max under min is refused in plain words and sends nothing', async ({ page, guard }) => {
  const { sent, row } = await openRound(page, guard, 360);
  const r = row('am');
  await saveAndOpenAmend(r, '11.2', '12.5');
  await r.msg.locator('.tc-max').fill('9.0');
  await r.msg.locator('.tc-why').fill('misread');
  await r.msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(r.msg.locator('.tc-note')).toHaveText(await page.evaluate(() => window.BLDTempPair.message));   // in the line kept under Min and Max
  expect(sent.filter((b) => b.action === 'correct')).toHaveLength(0);
});

test('signed in as the owner, a saved line says Amend, never Tell; staff keep their wording @regression', async ({ page, guard }) => {
  const { row } = await openRound(page, guard, 412);
  const r = row('am');
  await r.mn.fill('11.2'); await r.mn.blur();
  await r.mx.fill('12.5'); await r.mx.blur();
  await expect(r.msg.locator('[data-saved="good"]')).toBeVisible();
  await r.mn.fill('11.9'); await r.mn.blur();
  const toast = page.locator('#house-toast .ht-t');
  await expect(toast).toContainText(/^(\S+ not used\. )?Saved: [^ ]+\./);
  await expect(toast).not.toContainText('Tell');
  await page.evaluate(() => { window.TOKEN = ''; });
  await r.mn.fill('11.8'); await r.mn.blur();
  await expect(toast).toContainText('Already saved. Wrong? Tell');
});

test('signed in as the owner, every saved reading line shows Amend without typing over it; staff lines do not @regression', async ({ page, guard }) => {
  const { sent, row } = await openRound(page, guard, 412);
  for (const slot of ['am', 'pm']) {
    const r = row(slot);
    await r.mn.fill('11.2'); await r.mn.blur();
    await r.mx.fill('12.5'); await r.mx.blur();
    await expect(r.msg.locator('[data-saved="good"]')).toBeVisible();
  }
  await page.evaluate(() => go('round', false));   // the Round drawn again, as when it is opened later
  for (const slot of ['am', 'pm']) {
    const amend = row(slot).am.getByRole('button', { name: 'Amend' });
    await expect(amend).toBeVisible();
    const b = await amend.boundingBox();
    expect(b.height).toBeGreaterThanOrEqual(36);
  }
  await row('pm').am.getByRole('button', { name: 'Amend' }).click();
  await expect(row('pm').msg.locator('.tc-max')).toHaveValue('12.5');
  await row('pm').msg.locator('.tc-max').fill('14.0');
  await row('pm').msg.locator('.tc-why').fill('max typed wrong');
  await row('pm').msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(row('pm').msg.locator('.tc-hist')).toContainText('Amended');
  const pmSaved = sent.filter((b) => b.table === 'area_reading' && b.action === 'add')[1];
  expect(sent.find((b) => b.action === 'correct').corrects_id).toBe('rd-' + (sent.indexOf(pmSaved) + 1));
  await page.evaluate(() => { window.TOKEN = ''; go('round', false); });   // staff on the same phone
  await expect(row('am').msg.locator('[data-saved="good"]')).toBeVisible();
  await expect(row('am').msg.locator('.sv-line')).toHaveText(/^\d{1,2}:\d\d [AP]M$/);
  await expect(row('am').am.getByRole('button', { name: 'Amend' })).toHaveCount(0);
});
