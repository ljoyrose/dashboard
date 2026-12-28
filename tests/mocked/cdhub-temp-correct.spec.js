// Owner "Correct" on a saved room reading (the owner 27 Nov 2026: a corrected temperature replaces the original).
// The saved row is never edited: a correction row (action correct, corrects_id = the saved row) is sent and waits for
// approval. Invented rooms and readings; the save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { tabClick } = require('../support/tabs');
const { unfold } = require('../support/fold-open');

const SCRIPT = 'https://script.google.com/macros/s/AKfyTEST_only_correct/exec';

async function openRound(page, guard, sent, signedIn, correctAnswer = 'queued') {
  await page.addInitScript(([u, c]) => {
    try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', c); } catch (e) {}
  }, [SCRIPT, 'test-code-1']);
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    let b = {};
    try { b = JSON.parse(route.request().postData() || '{}'); } catch (e) { b = {}; }
    if (route.request().method() === 'POST') sent.push(b);
    const queued = b.action === 'correct' && correctAnswer === 'queued';
    if (b.action === 'correct' && correctAnswer === 'refuse') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'INVALID', message: 'Please check the highlighted fields.', fields: { reason: 'Say briefly why it needs correcting (3 to 500 characters, one line).' } }) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(queued
      ? { ok: true, result: { status: 'queued', pending_id: 'pnd-1' } }
      : { ok: true, result: { status: 'saved', id: 'rd-' + sent.length, at: new Date().toISOString() } }) });
  });
  await HUBS.cdhub.open(page, guard);
  if (!signedIn) await page.evaluate(() => { window.TOKEN = ''; });
  await tabClick(page, '#nav button[data-go="round"]');
  const mn = page.locator('.tmin[data-slot="am"]').first();
  const area = await mn.getAttribute('data-area');
  await unfold(mn);
  return { mn, area, mx: page.locator(`.tmax[data-area="${area}"][data-slot="am"]`), msg: page.locator(`.tmsg[data-area="${area}"][data-slot="am"]`), am: page.locator(`.tamend[data-area="${area}"][data-slot="am"]`) };
}

test('owner Correct on a saved reading sends corrects_id and shows it waiting for approval (script before the publish) @regression @live', async ({ page, guard }) => {
  const sent = [];
  const { mn, mx, msg, am, area } = await openRound(page, guard, sent, true);
  await mn.fill('18.0'); await mn.blur();
  await mx.fill('23.0'); await mx.blur();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  const saved = sent.find((b) => b.table === 'area_reading' && b.action === 'add');
  expect(saved, 'the reading was saved first').toBeTruthy();
  await mn.fill('19.0'); await mn.blur();
  await expect(page.locator('#house-toast .ht-t')).toContainText(/^(\S+ not used\. )?Saved: [^ ]+\./);
  await am.getByRole('button', { name: 'Amend' }).click();
  await expect(msg.locator('.tc-min')).toHaveValue('19.0');   // the number typed over the saved one opens ready to send
  await msg.locator('.tc-min').fill('17.5');
  await msg.locator('.tc-why').fill('misread the dial');
  await msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(msg.locator('.tc-msg')).toContainText('waiting for approval');
  const c = sent.find((b) => b.action === 'correct');
  expect(c.table).toBe('area_reading');
  expect(c.corrects_id).toBe('rd-' + (sent.indexOf(saved) + 1));
  expect(c.reason).toBe('misread the dial');
  expect(c.fields).toMatchObject({ area_id: area, min_c: '17.5', max_c: '23.0' });
  expect(c.fields.period_start).toBe(saved.fields.period_start);
});

test('owner Correct saved direct shows Corrected and replaces the reading in place (script after the publish) @regression @live', async ({ page, guard }) => {
  const sent = [];
  const { mn, mx, msg, am, area } = await openRound(page, guard, sent, true, 'saved');
  await mn.fill('18.0'); await mn.blur();
  await mx.fill('23.0'); await mx.blur();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  await mn.fill('19.0'); await mn.blur();
  await am.getByRole('button', { name: 'Amend' }).click();
  await msg.locator('.tc-min').fill('17.5');
  await msg.locator('.tc-why').fill('misread the dial');
  await msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(msg.locator('.tc-hist')).toContainText('Amended');
  await expect(msg).not.toContainText('waiting');
  await expect(mn).toHaveValue('17.5');
  await expect(mx).toHaveValue('23.0');
  const c = sent.find((b) => b.action === 'correct');
  expect(c.corrects_id).toBeTruthy();
  const rows = await page.evaluate((a) => T['BLD-area_reading.csv'].filter((r) => r.area_id === a).map((r) => [r.min_c, r.corrects_id || '']), area);
  expect(rows).toContainEqual(['17.5', c.corrects_id]);
  const kept = page.locator('#kept-readings');
  await expect(kept).toContainText('17.5–23.0');
  await expect(kept).not.toContainText('18.0–23.0');
});

test('without an owner sign-in the saved line has no Correct button @regression', async ({ page, guard }) => {
  const sent = [];
  const { mn, mx, msg, am } = await openRound(page, guard, sent, false);
  await mn.fill('18.0'); await mn.blur();
  await mx.fill('23.0'); await mx.blur();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  await mn.fill('19.0'); await mn.blur();
  await expect(page.locator('#house-toast .ht-t')).toContainText('Already saved. Wrong? Tell');
  await expect(am.getByRole('button', { name: 'Amend' })).toHaveCount(0);
});

test('an approved correction replaces its original in the Round day view @regression', async ({ page, guard }) => {
  const sent = [];
  const { area } = await openRound(page, guard, sent, true);
  await page.evaluate((a) => {
    const d = CD._roundDate || todayISO(), ps = isoAt(d, '00');
    const rows = T['BLD-area_reading.csv'] = (T['BLD-area_reading.csv'] || []).filter((r) => r.area_id !== a);
    rows.push({ id: 'rd-orig', area_id: a, min_c: '18.0', max_c: '23.0', period_start: ps, taken_at: d + 'T07:00:00Z' });
    rows.push({ id: 'rd-fix', area_id: a, min_c: '17.5', max_c: '23.0', period_start: ps, taken_at: d + 'T09:00:00Z', corrects_id: 'rd-orig' });
    showTables();
  }, area);
  await tabClick(page, '#nav button[data-go="round"]');
  await expect(page.locator(`.tmin[data-area="${area}"][data-slot="am"]`)).toHaveValue('17.5');
  const kept = page.locator('#kept-readings');
  await expect(kept).toContainText('17.5–23.0');
  await expect(kept).not.toContainText('18.0–23.0');
});

test('change buttons say Amend, never Correct (the owner 30 Nov 2026)', async () => {
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'cdhub', 'index.html'), 'utf8');
  expect(html).not.toMatch(/>Correct<\/button>/);
  expect(html).not.toMatch(/textContent='(Correct|Correct weight|Save correction|Send correction)'/);
  expect(html).toContain(">Amend</button>");
});

// The owner 17 Dec 2026: "I need the save to work without the reason." Why is optional on Amend; quick reasons fill it;
// a saved amendment says what changed; a refusal from the save script is shown at the button with the Why box marked.
test('Amend with an empty Why sends a correcting row with corrects_id and says what changed @regression @live', async ({ page, guard }) => {
  const sent = [];
  const { mn, mx, msg, am } = await openRound(page, guard, sent, true, 'saved');
  await mn.fill('16.8'); await mn.blur();
  await mx.fill('19.0'); await mx.blur();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  const saved = sent.find((b) => b.table === 'area_reading' && b.action === 'add');
  await mx.focus(); await mx.blur();   // back on the saved line: Amend is offered
  await am.getByRole('button', { name: 'Amend' }).click();
  await msg.locator('.tc-max').fill('19.3');
  await msg.getByRole('button', { name: 'Send amendment' }).click();   // no Why typed
  await expect(msg.locator('.tc-hist')).toContainText(/Amended: max 19\.0 \u2192 19\.3 at \d{1,2}:\d\d [AP]M/);
  const c = sent.find((b) => b.action === 'correct');
  expect(c).toMatchObject({ table: 'area_reading', corrects_id: 'rd-' + (sent.indexOf(saved) + 1), reason: '' });
  expect(c.fields).toMatchObject({ min_c: '16.8', max_c: '19.3' });
  await expect(mx).toHaveValue('19.3');
});

test('Amend: a quick reason fills Why, and a refusal for the reason is shown at the button with the Why box marked @regression', async ({ page, guard }) => {
  const sent = [];
  const { mn, mx, msg, am } = await openRound(page, guard, sent, true, 'refuse');
  await mn.fill('16.8'); await mn.blur();
  await mx.fill('19.0'); await mx.blur();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  await mx.focus(); await mx.blur();
  await am.getByRole('button', { name: 'Amend' }).click();
  await msg.locator('.tc-pick').selectOption('Saved before I finished typing');
  await expect(msg.locator('.tc-why')).toHaveValue('Saved before I finished typing');
  await msg.locator('.tc-pick').selectOption('o');   // Other: Why is cleared for typing
  await expect(msg.locator('.tc-why')).toHaveValue('');
  await expect(msg.locator('.tc-why')).toBeFocused();
  await msg.locator('.tc-max').fill('19.3');
  await msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(msg.locator('.tc-msg')).toContainText('Not saved');
  await expect(msg.locator('.tc-why')).toHaveClass(/bad/);
  await expect(msg.locator('.tc-why')).toBeFocused();
  await expect(msg.getByRole('button', { name: 'Send amendment' })).toBeEnabled();   // the typed numbers stay; try again
  await expect(msg.locator('.tc-max')).toHaveValue('19.3');
});

test('Amend on an older reading stored as whole numbers shows them with 1 decimal place, so changing one side sends @regression', async ({ page, guard }) => {
  const sent = [];
  const { mn, mx, msg, am } = await openRound(page, guard, sent, true, 'saved');
  await mn.fill('16.8'); await mn.blur();
  await mx.fill('19.0'); await mx.blur();
  await expect(msg.locator('[data-saved="good"]')).toBeVisible();
  await page.evaluate(() => { Object.values(ROUND).forEach((r) => { Object.keys(r).forEach((k) => { if (/^t_am/.test(k) && r[k] && r[k].at) { r[k].min = '16'; r[k].max = '19'; } }); }); });   // as an older record holds them
  await mx.focus(); await mx.blur();
  await am.getByRole('button', { name: 'Amend' }).click();
  await expect(msg.locator('.tc-min')).toHaveValue('16.0');
  await expect(msg.locator('.tc-max')).toHaveValue('19.0');
  await msg.locator('.tc-max').fill('19.3');
  await msg.getByRole('button', { name: 'Send amendment' }).click();
  await expect(msg.locator('.tc-hist')).toContainText('Amended');
  expect(sent.find((b) => b.action === 'correct').fields).toMatchObject({ min_c: '16.0', max_c: '19.3' });
});
