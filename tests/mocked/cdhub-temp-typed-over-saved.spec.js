// A number typed over a SAVED Round reading (AM saved 0.1 / 0.2, then 12.6 typed straight into
// the min box): the box went blank and red, hiding the saved reading, and the line said "Not saved: 12.6. Saved. Amend to
// correct it" (Not saved and Saved at once). Now the box shows the saved number again, the line says plainly that the typed
// number was not used because the reading is already saved, and Amend opens with the typed number ready, the saved
// reading beside it. Invented rooms and readings; the save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');
const { unfold } = require('../support/fold-open');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_only_typed/exec';
const DAY = '2026-11-11';

// An unusual reading asks Check this reading first: Keep saves it as typed (outside the room's band it then offers an
// optional note: Save reading saves without one).
async function keepIfChecked(msg) {
  for (let i = 0; i < 2 && await msg.locator('[data-tcheck="keep"]').count(); i++) await msg.locator('[data-tcheck="keep"]').click();
  if (await msg.locator('[data-tnote-save]').count()) await msg.locator('[data-tnote-save]').click();
}
async function savedRound(page, guard, width) {
  await page.setViewportSize({ width, height: 900 });
  const sent = [];
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) {} }, SCRIPT);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    let b = {}; try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) { b = {}; }
    if (route.request().method() === 'POST') sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'rd-' + sent.length, at: '2026-11-11T13:00:00Z' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="round"]');
  await page.locator('#rdate').fill(DAY);
  await page.locator('#rdate').dispatchEvent('change');
  const area = await page.locator('.tmin[data-slot="am"]').first().getAttribute('data-area');
  const r = { mn: page.locator(`.tmin[data-area="${area}"][data-slot="am"]`), mx: page.locator(`.tmax[data-area="${area}"][data-slot="am"]`), msg: page.locator(`.tmsg[data-area="${area}"][data-slot="am"]`), am: page.locator(`.tamend[data-area="${area}"][data-slot="am"]`) };
  await unfold(r.mn);
  await r.mn.fill('0.1'); await r.mn.blur();
  await r.mx.fill('0.2'); await r.mx.blur();
  await keepIfChecked(r.msg);
  await expect(r.msg.locator('[data-saved="good"]')).toBeVisible();
  return { sent, r };
}

for (const width of [390, 780]) {
  test(`a number typed over a saved reading: the box shows the saved number again, and the line never says Not saved and Saved at once (${width}px) @regression`, async ({ page, guard }) => {
    const { sent, r } = await savedRound(page, guard, width);
    const n = sent.length;
    await r.mn.fill('12.6'); await r.mn.blur();
    await expect(r.mn, 'the saved min is shown again').toHaveValue('0.1');
    await expect(r.mx).toHaveValue('0.2');
    await expect(r.mn).not.toHaveClass(/\bbad\b/);
    await expect(r.msg.locator('[data-saved="good"]'), 'the line keeps its tick and time').toBeVisible();
    await expect(r.msg.locator('.sv-line')).toHaveText(/^\d{1,2}:\d\d [AP]M$/);
    const toast = page.locator('#house-toast .ht-t');
    await expect(toast, 'says the typed number was not used and why').toHaveText(/^12\.6 not used\. Saved: 0\.1–0\.2\.$/);
    const text = (await r.msg.innerText()) + ' | ' + (await toast.innerText());
    expect(/Not saved/.test(text), `one meaning, not both: "${text}"`).toBe(false);
    expect(sent.length, 'nothing sent').toBe(n);
  });
}

test('Amend after a number typed over a saved reading opens with that number, the saved reading beside it; max under min is refused at the Max box and nothing is sent @regression', async ({ page, guard }) => {
  const { sent, r } = await savedRound(page, guard, 780);
  await r.mn.fill('12.6'); await r.mn.blur();
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  const fmn = r.msg.locator('.tc-min'), fmx = r.msg.locator('.tc-max');
  await expect(fmn, 'the typed number is ready to send').toHaveValue('12.6');
  await expect(fmx).toHaveValue('0.2');
  await expect(r.msg.locator('.tc-ref')).toHaveText('Saved: 0.1–0.2');
  const n = sent.length;
  await r.msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(r.msg.locator('.tc-note'), 'in the line kept under Min and Max').toContainText('cannot be higher than the highest');
  await expect(fmx, 'the Max box is marked').toHaveClass(/\bbad\b/);
  await expect(fmx, 'and has the cursor').toBeFocused();
  expect(sent.length, 'nothing sent while max is under min').toBe(n);
  await fmx.fill('13.0');
  await r.msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(r.msg.locator('.tc-hist')).toContainText('min 0.1 → 12.6');
  const c = sent.find((b) => b.action === 'correct');
  expect(c.fields).toMatchObject({ min_c: '12.6', max_c: '13.0' });
  await expect(r.mn).toHaveValue('12.6');
});

test("Amend shows on every saved slot: one saved just now on this page, and while another slot's Amend form is open @regression", async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);   // am saved on this page, no redraw since
  await expect(r.am.getByRole('button', { name: 'Amend', exact: true }), 'a reading just saved offers Amend at once').toBeVisible();
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min')).toBeVisible();
  const area = await r.mn.getAttribute('data-area');
  const pm = { mn: page.locator(`.tmin[data-area="${area}"][data-slot="pm"]`), mx: page.locator(`.tmax[data-area="${area}"][data-slot="pm"]`), msg: page.locator(`.tmsg[data-area="${area}"][data-slot="pm"]`), am: page.locator(`.tamend[data-area="${area}"][data-slot="pm"]`) };
  await pm.mn.fill('12.3'); await pm.mn.blur();
  await pm.mx.fill('13.6'); await pm.mx.blur();
  await keepIfChecked(pm.msg);
  await expect(pm.msg.locator('[data-saved="good"]')).toBeVisible();
  await expect(pm.am.getByRole('button', { name: 'Amend', exact: true }), "pm offers Amend while am's form is open").toBeVisible();
  await expect(r.msg.locator('.tc-min'), "am's form is still open").toBeVisible();
});

// Edge cases: typed-over numbers and Amend.
test('Amend tapped straight after typing over a saved box (no leaving the box first) opens the form @regression', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);
  await r.mn.fill('12.6');   // still in the box
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min'), 'the form opened on the first tap').toBeVisible();
  await expect(r.msg.locator('.tc-min')).toHaveValue('12.6');
});

test('a typed-over number put back to the saved one is withdrawn: Amend opens with the saved reading @regression', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);
  await r.mn.fill('12.6'); await r.mn.blur();
  await expect(page.locator('#house-toast .ht-t')).toContainText('12.6 not used');
  await r.mn.fill('0.1'); await r.mn.blur();
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min'), 'never the withdrawn 12.6').toHaveValue('0.1');
});

test('an amendment kept on the device can still be closed, and the line keeps saying it is not sent yet @regression', async ({ page, guard, allowedConsole }) => {
  allowedConsole.push(/ERR_FAILED/, /Failed to load resource/);
  const { r } = await savedRound(page, guard, 780);
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await r.msg.locator('.tc-max').fill('0.3');
  await page.unroute(/^https:\/\/script\.google\.com\/macros\//);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => route.abort());
  await r.msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(r.msg).toContainText('Not sent yet');
  await expect(r.msg.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  await r.msg.getByRole('button', { name: 'Cancel' }).click();
  await expect(r.msg.locator('.tcorr-form')).toHaveCount(0);
  await expect(r.msg, 'the kept amendment is still said').toContainText('Not sent yet');
  await expect(r.msg).not.toContainText('Amended');
});

test('Amend after the Round moves to another day pre-fills that day\'s own saved reading', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);   // day A: am 0.1 / 0.2
  const area = await r.mn.getAttribute('data-area');
  await page.evaluate((a) => {   // as the outbox "Open" does: another day, drawn again
    const B = '2026-11-12'; ROUND[roundKey(B, a)] = { areaId: a, date: B, access: '', t_pm: { min: '21.4', max: '23.9', at: '2026-11-12T13:00:00Z', id: 'rd-b' } };
    CD._roundDate = B; go('round', false);
  }, area);
  const pm = page.locator(`.tmsg[data-area="${area}"][data-slot="pm"]`);
  await page.locator(`.tamend[data-area="${area}"][data-slot="pm"]`).getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(pm.locator('.tc-min'), "day B's own pm reading").toHaveValue('21.4');
  await expect(pm.locator('.tc-max')).toHaveValue('23.9');
});

test('a typed-over number put back while still in the box is not offered by Amend, and Amend opens only one form @regression', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);
  await r.mn.fill('12.6'); await r.mn.blur();   // stored as typed over
  await r.mn.fill('0.1');   // put back, still in the box
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min'), 'never the withdrawn 12.6').toHaveValue('0.1');
  await r.msg.locator('.tc-max').fill('0.4');
  await page.waitForTimeout(200);
  await expect(r.msg.getByRole('button', { name: 'Amend', exact: true }), 'no second Amend beside the open form').toHaveCount(0);
  await expect(r.am.getByRole('button', { name: 'Amend', exact: true }), 'Amend stays once, in its own place').toHaveCount(1);
  await expect(r.msg.locator('.tcorr-form'), 'only one form').toHaveCount(1);
  await expect(r.msg.locator('.tc-max'), 'what was typed in the form stays').toHaveValue('0.4');
});

test('going back into a box that only shows the saved number again does not withdraw the typed-over number @regression', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);
  await r.mn.fill('12.6'); await r.mn.blur();
  await expect(r.mn).toHaveValue('0.1');   // the page put the saved number back
  await r.mn.focus();   // back in the box, nothing typed
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min'), 'the typed 12.6 is still offered').toHaveValue('12.6');
});

// A typed-over number that is not 1 decimal place is never offered rounded: Amend opens with the saved reading.
test('@regression a typed-over number with two decimals is not offered rounded by Amend', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);
  await r.mn.fill('19.35'); await r.mn.blur();
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min'), 'never a rounded 19.4').toHaveValue('0.1');
});

// Cancel drops the typed-over number: the next Amend does not send it.
test('@regression Cancel drops the typed-over number, so the next Amend opens with the saved reading', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);
  await r.mn.fill('12.6'); await r.mn.blur();
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min')).toHaveValue('12.6');
  await r.msg.getByRole('button', { name: 'Cancel' }).click();
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min'), 'the cancelled 12.6 is gone').toHaveValue('0.1');
});

// Clicking into a box and out again, typing nothing, keeps the typed-over number.
test('@regression leaving a box without typing does not withdraw the typed-over number', async ({ page, guard }) => {
  const { r } = await savedRound(page, guard, 780);
  await r.mn.fill('12.6'); await r.mn.blur();
  await r.mn.focus(); await r.mn.blur();
  await r.am.getByRole('button', { name: 'Amend', exact: true }).click();
  await expect(r.msg.locator('.tc-min')).toHaveValue('12.6');
});
