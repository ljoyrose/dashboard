// Compliance > Jobs, a job that asks an amount (a weight), several dogs ticked (1 Dec 2026). One shared Amount box was
// copied onto every ticked dog, so each dog was saved with the same weight. Now each dog row has its own amount box; a
// ticked dog with a blank amount stops the whole save: nothing is sent,
// the message names it in the warning colour, and the ticks and typed amounts stay. Invented rows only.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-amt-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,asks_amount,amount_unit';
const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';

test('two ticked dogs with 12.1 and 14.0 send two rows with those amounts; a blank one stops the save, named, ticks kept @regression @live', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-wt,t,weight_condition,Pretend weight,dog,true,2020-01-01,,28,,,Care Check,true,kg']));
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-' + sent.length, at: '2026-12-01T12:00:00.000Z', who: 'Test Owner' } }) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const row = page.locator('#compJobs .jcard[data-job="weight_condition"]');
  await row.getByRole('button', { name: 'Done: Pretend weight' }).click();
  const pick = row.locator('[data-job-pick="weight_condition"]');
  await expect(pick).toBeVisible();
  const ticks = pick.locator('[data-job-tick="weight_condition"]');
  await expect(ticks).toHaveCount(2);
  await expect(pick.locator('[data-job-amount]')).toHaveCount(0);   // no shared box: one per dog
  await expect(pick.locator('.job-amt')).toHaveCount(2);
  await ticks.nth(0).check(); await ticks.nth(1).check();
  const ids = [await ticks.nth(0).inputValue(), await ticks.nth(1).inputValue()];
  const amt = (id) => page.locator('#compJobs [data-job-pick="weight_condition"] .job-amt[data-for="' + id + '"]');
  await amt(ids[0]).fill('12.1');
  await amt(ids[1]).fill('14.0');
  const box = await amt(ids[0]).boundingBox();
  expect(box.height).toBeGreaterThanOrEqual(44);
  await row.getByRole('button', { name: 'Done: Pretend weight' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent.map((b) => [b.table, b.action, b.fields.subject_id, b.fields.amount, b.fields.check_type_id, b.fields.how_recorded])).toEqual([
    ['check_log', 'add', ids[0], '12.1', 't-wt', 'tapped'],
    ['check_log', 'add', ids[1], '14.0', 't-wt', 'tapped']
  ]);
  const msg = page.locator('#compJobs [data-job-msg="weight_condition"]');
  await expect(msg).toContainText('Saved');
  await expect(msg.locator('[data-saved="bad"]')).toHaveCount(0);

  // again: both ticked, one amount left blank. Nothing is sent; the message names the blank one as not saved, in the
  // warning colour, and the ticks and the typed amount stay for a second try.
  await row.getByRole('button', { name: 'Done: Pretend weight' }).click();
  await expect(pick).toBeVisible();
  await ticks.nth(0).check(); await ticks.nth(1).check();
  await amt(ids[0]).fill('12.3');
  await amt(ids[1]).fill('');
  const blankName = await amt(ids[1]).getAttribute('data-label');
  await row.getByRole('button', { name: 'Done: Pretend weight' }).click();
  const bad = msg.locator('[data-saved="bad"]');
  await expect(bad).toHaveText('Not saved: no amount typed for ' + blankName + '. Nothing was sent.');
  await expect(msg).not.toContainText('Saved');
  await page.waitForTimeout(300);
  expect(sent).toHaveLength(2);   // nothing sent at all, not even the typed one
  await expect(ticks.nth(0)).toBeChecked(); await expect(ticks.nth(1)).toBeChecked();
  await expect(amt(ids[0])).toHaveValue('12.3');
  // the blank one filled in: both are sent
  await amt(ids[1]).fill('13.0');
  await row.getByRole('button', { name: 'Done: Pretend weight' }).click();
  await expect.poll(() => sent.length).toBe(4);
  expect(sent.slice(2).map((b) => [b.fields.subject_id, b.fields.amount])).toEqual([[ids[0], '12.3'], [ids[1], '13.0']]);
});

// 9 Dec 2026: one of the ticked dogs already in the records (DUPLICATE) no longer stops the rest: both are sent, and
// the message says how many were saved and that the rest were already there.
test('two ticked dogs, the first already in the records: the second is still sent and the job shows done @regression', async ({ page, guard }) => {
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-wt,t,weight_condition,Pretend weight,dog,true,2020-01-01,,28,,,Care Check,true,kg']));
  await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
  const sent = [];
  await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const body = sent.length === 1 ? { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.', duplicate_of: 'clg-old-1' }
      : { ok: true, result: { status: 'saved', id: 'clg-' + sent.length, at: '2026-12-01T12:00:00.000Z', who: 'Test Owner' } };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const row = page.locator('#compJobs .jcard[data-job="weight_condition"]');
  await row.getByRole('button', { name: 'Done: Pretend weight' }).click();
  const pick = row.locator('[data-job-pick="weight_condition"]');
  const ticks = pick.locator('[data-job-tick="weight_condition"]');
  await ticks.nth(0).check(); await ticks.nth(1).check();
  const ids = [await ticks.nth(0).inputValue(), await ticks.nth(1).inputValue()];
  const amt = (id) => page.locator('#compJobs [data-job-pick="weight_condition"] .job-amt[data-for="' + id + '"]');
  await amt(ids[0]).fill('12.1'); await amt(ids[1]).fill('14.0');
  await row.getByRole('button', { name: 'Done: Pretend weight' }).click();
  await expect.poll(() => sent.length).toBe(2);   // the second is not stopped by the first
  expect(sent[1].fields.subject_id).toBe(ids[1]);
  await expect(page.locator('#compJobs').getByText('Saved: 1 of 2, the rest were already in the records')).toBeVisible();
});
