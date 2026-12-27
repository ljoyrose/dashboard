// SAVE SWITCHES (4 Dec 2026: 30 Fit to Breed records were made while fit_to_breed was switched off on the save script; each
// was refused TABLE_OFF and retried for ever as "Other · Waiting for update"). Never lose a tap: a save answered "switched
// off" is kept, HELD (not sent by itself), named by its table; while the table is known off nothing more is sent, only held,
// and the buttons say why; Send now sends the held ones. Invented rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const BB = path.resolve(__dirname, '..', 'fixtures', 'breed-better');
const CRIT = ['c-prog,s-test,b-health,prog,Fits the plan,BLD-check_log,subject_id,check_type_id=cty-plan-test,outcome,happened_at,latest,,,unknown,,invented',
  'c-handle,s-test,b-health,handle,Handling,BLD-fit_to_breed,subject_id,,handling_finding,assessed_on,latest,,,unknown,,invented'].join('\n');
const POINTS = ['pp1,c-prog,in:yes|ok,5,,', 'pp2,c-prog,any,0,,', 'ph1,c-handle,is:tolerant,15,,', 'ph2,c-handle,is:some_concern,5,,', 'ph3,c-handle,any,0,,'];
function world() {
  const d = buildWorld();
  fs.readdirSync(BB).filter((f) => f.endsWith('.csv')).forEach((f, i) => {
    let text = fs.readFileSync(path.join(BB, f), 'utf8');
    if (f === 'BLD-score_criterion.csv') text = text.trimEnd() + '\n' + CRIT + '\n';
    if (f === 'BLD-score_point.csv') text = text.trimEnd() + '\n' + POINTS.join('\n') + '\n';
    d.file('bb-' + i, f, text, { parents: [IDS.bld], driveId: 'drv-alpha1' });
  });
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });

async function openCheck(page, sent, label) {
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ saveEnabled: true, readEnabled: true, tables: [] }) });
    const b = JSON.parse(route.request().postData() || '{}');
    sent.push(b);
    const off = { ok: false, code: 'TABLE_OFF', message: 'That table is switched off.' };
    if (b.action === 'add_many') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { items: b.items.map((x) => (x.table === 'fit_to_breed' ? Object.assign({ request_id: x.request_id }, off) : { request_id: x.request_id, ok: true, result: { status: 'saved', id: 'clg-new' } })) } }) });
    if (b.table === 'fit_to_breed') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(off) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-new' } }) });
  });
  await page.addInitScript(() => {
    localStorage.setItem('cdhub.sink.url', 'https://script.google.com/macros/s/AKfyTEST_only_123/exec');
    localStorage.setItem('cdhub.sink.code', 'test-code-1');
  });
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="dogs"]');
  await page.locator('article.dc[data-dog="sub-test-dog-2"]').locator('section.bb-sec .bb-sechd').click();
  await expect(page.locator('#bbRoot h3')).toContainText('Test Dog Two');
  const band = page.locator('details.bb-band', { hasText: label });
  await band.locator('summary').first().click();
  const line = band.locator('.bb-line', { hasText: label });
  if (!(await line.first().isVisible())) await band.locator('details summary', { hasText: 'Show done' }).first().click();
  await line.getByRole('button', { name: 'Open' }).click();
  return page.locator('[data-bb-edit-screen]');
}
const box = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').map((x) => ({ table: x.body && x.body.table, held: x.held || '', dog: x.body && x.body.fields && x.body.fields.subject_id })));
const NOTE = 'Fit to Breed is switched off on the save script: saves are kept on this device and go when it\u2019s on';
const ftb = (sent) => sent.filter((b) => b.table === 'fit_to_breed' || (b.items || []).some((x) => x.table === 'fit_to_breed')).length;

test('a save to a table switched off on the save script is sent once, every tap is kept and held with the buttons live, and Send now sends them: many dogs and one @regression', async ({ page }) => {
  const sent = [];
  const screen = await openCheck(page, sent, 'Handling');
  await screen.getByRole('button', { name: 'Same result for many animals' }).click();
  const many = page.locator('[data-bb-many-screen]');
  const n = await many.locator('input[name="dog"]').count();
  expect(n).toBeGreaterThan(1);
  await many.locator('input[name="on"]').fill('2026-08-13');
  await many.locator('select[name="answer"]').selectOption('tolerant');
  await many.getByRole('button', { name: 'Save for the ticked animals' }).click();
  await expect(page.locator('[data-bb-many-msg]')).toHaveText(`Saved 0 of ${n}. Kept on this device ${n}. ${NOTE}.`);
  expect(ftb(sent)).toBe(1);                                              // one try, not one per dog
  const kept = await box(page);
  expect(kept.filter((x) => x.table === 'fit_to_breed' && x.held === 'off')).toHaveLength(n);   // one held entry per dog: nothing lost
  expect(new Set(kept.map((x) => x.dog)).size).toBe(n);
  // the buttons stay live (the owner grades now; taps are kept) with the note beside them
  const manyScreen = page.locator('[data-bb-many-screen]');
  await expect(manyScreen.getByRole('button', { name: 'Save for the ticked animals' })).toBeEnabled();
  await expect(manyScreen.locator('[data-bb-off]')).toHaveText(NOTE);
  await manyScreen.getByRole('button', { name: 'Back' }).click();
  const edit = page.locator('[data-bb-edit-screen]');
  await expect(edit.locator('[data-bb-off]')).toHaveText(NOTE);
  const one = edit.getByRole('button', { name: 'Save result' });
  await expect(one).toBeEnabled();
  await one.click();   // a tap while known off: kept and held, not sent
  await expect.poll(async () => (await box(page)).filter((x) => x.table === 'fit_to_breed' && x.held === 'off').length).toBe(n + 1);
  expect(ftb(sent)).toBe(1);
  // any caller while it is known off: kept and held, not sent
  const r = await page.evaluate(() => sinkPost('fit_to_breed', { subject_id: 'sub-test-dog-1', assessed_on: '2026-08-15', handling_finding: 'tolerant' }));
  expect(r).toMatchObject({ ok: false, code: 'TABLE_OFF', kept: true, held: true });
  expect(await page.evaluate((x) => sinkMsg(x), r)).toBe('Kept on this device: Fit to Breed is switched off on the save script');
  expect(ftb(sent)).toBe(1);
  // the automatic resend leaves held entries alone; Send now sends them
  await page.evaluate(() => hubFlush());
  expect(ftb(sent)).toBe(1);
  await page.evaluate(() => hubFlush({ ask: true }));
  await expect.poll(() => ftb(sent)).toBeGreaterThan(1);
  expect((await box(page)).filter((x) => x.table === 'fit_to_breed')).toHaveLength(n + 2);   // still switched off: still kept
  // a table that is on still saves
  const ok = await page.evaluate(() => sinkPost('check_log', { check_type_id: 'cty-plan-test', subject_id: 'sub-test-dog-2', happened_at: '2026-08-13', outcome: 'ok' }));
  expect(ok.ok).toBe(true);
});

test('a kept save answered switched off is held, names its table in the outbox and says switched off, not Other or waiting for update @regression', async ({ page }) => {
  const sent = [];
  await page.addInitScript(() => {
    if (!localStorage.getItem('zz-once')) { localStorage.setItem('zz-once', '1'); localStorage.setItem('cdhub.outbox', JSON.stringify([{ id: 'rid-kept-ftb-1', at: new Date().toISOString(), body: { v: 1, request_id: 'rid-kept-ftb-1', table: 'fit_to_breed', action: 'add', fields: { subject_id: 'sub-test-dog-2', assessed_on: '2026-08-13', handling_finding: 'tolerant' } } }])); }
  });
  await openCheck(page, sent, 'Handling');
  await page.evaluate(() => hubFlush());
  await expect.poll(() => sent.filter((b) => b.request_id === 'rid-kept-ftb-1').length).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => { const a = JSON.parse(localStorage.getItem('cdhub.outbox') || '[]'); return a[0] && [a[0].held, HUB_WHY_WORDS[a[0].why]].join('|'); })).toBe('off|Switched off on the save script');
  expect(await page.evaluate(() => hubWhatOf(JSON.parse(localStorage.getItem('cdhub.outbox'))[0].body))).toBe('Fit to Breed');
  const bar = page.locator('#hub-outbox');
  await expect(bar).toContainText('Fit to Breed');
  await expect(bar).not.toContainText('Other');
  await expect(bar).not.toContainText('Waiting for update');
  const n = sent.length;
  await page.evaluate(() => hubFlush());   // held: not sent again by itself
  expect(sent.length).toBe(n);
});
