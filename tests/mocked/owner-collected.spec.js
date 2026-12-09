// Collected (a young one gone to a new home): the owner's control under Amend, young ones only, loaded on first use.
// Two rows: a leaving row (sold, licence label Collected) then her own status word. A later room row puts it back.
// Invented animals only (Dog A, Litter 1).
const { test, expect, HUBS } = require('../fixtures/job34/load');

async function seed(page, extra) {
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && window.CD && CD.dogs && CD.dogs.length);
  await page.evaluate((x) => {
    T['BLD-litter.csv'].push({ id: 'lit-t1', dam_subject_id: 'sub-test-dog-1', sire_subject_id: 'sub-test-dog-2', dob: '2026-09-01', born_on: '2026-09-01' });
    T['BLD-subject.csv'].push({ id: 'sub-ya', name: 'Young A', sex: 'Female', dob: '2026-09-01', kind: 'Pup', neuter_status: 'entire', birth_litter_id: 'lit-t1', species: 'dog' });
    T['BLD-occupancy.csv'].push({ subject_id: 'sub-ya', area_id: 'area-1', classification: 'Litter', off_site_kind: '', moved_in: '2026-09-01' });
    T['BLD-subject_status.csv'].push({ subject_id: 'sub-ya', state: 'Active', from_date: '2026-09-01' });
    if (x.word) T['BLD-subject_status.csv'].push({ subject_id: 'sub-test-dog-2', state: x.word, from_date: '2025-01-01', to_date: '2025-02-01' });
    (x.rows || []).forEach(function (r) { T[r.f].push(r.row); });
    build(); CD._pups = null; CD._cnt = null;
    window.__sent = [];
    window.sinkPost = async function (table, fields) {
      window.__sent.push({ table: table, fields: fields });
      var a = (window.__answer || {})[table];
      return a || { ok: true, result: { status: 'saved', id: table + '-new-' + window.__sent.length } };
    };
  }, extra || {});
  await page.evaluate(() => go('dogs'));
  await page.waitForSelector('article.dc[data-dog="sub-ya"]', { state: 'attached' });
}
async function amend(page, id) {
  const card = page.locator(`article.dc[data-dog="${id}"]`);
  await card.locator('[data-dog-edit]').click();
  await expect(card.locator('[data-dedit-form]')).toBeVisible();
  return card;
}

test('Collected: only a young one still here gets the control, under Amend; her own word for Collected must exist @regression @live', async ({ page }) => {
  await seed(page, { word: 'collected' });
  const grown = await amend(page, 'sub-test-dog-1');
  await expect(grown.locator('[data-collected]')).toHaveCount(0);
  await expect(page.locator('article.dc [data-collected]')).toHaveCount(0);   // never on the card face
  const young = await amend(page, 'sub-ya');
  await test.step('live: the young one\'s Amend shows Collected with a day, the grown one\'s does not', async () => {
    await expect(young.locator('[data-collected] [data-collected-go]')).toBeVisible();
    await expect(young.locator('[data-collected-date]')).toHaveValue(await page.evaluate(() => todayLondon()));
  });
  await young.locator('[data-collected-go]').click();
  await expect(young.locator('[data-collected-q]')).toContainText('Record Young A as collected on');
  await young.locator('[data-collected-yes]').click();
  await expect.poll(() => page.evaluate(() => window.__sent.map((s) => s.table))).toEqual(['occupancy_out', 'subject_status']);
  const sent = await page.evaluate(() => window.__sent);
  expect(sent[0].fields).toMatchObject({ subject_id: 'sub-ya', off_site_kind: 'sold', classification: 'Collected' });
  expect(sent[1].fields).toMatchObject({ subject_id: 'sub-ya', state: 'collected' });   // her own spelling
  const after = await page.evaluate(() => ({ code: statusOf(CD._byId['sub-ya']).code, here: pupOnSite(CD._byId['sub-ya']) }));
  expect(after).toEqual({ code: 'CL', here: false });
});

test('Collected: no control when none of her status rows uses the word Collected', async ({ page }) => {
  await seed(page, {});
  const young = await amend(page, 'sub-ya');
  await page.waitForFunction(() => !!window.BLDCollected);
  await expect(young.locator('[data-collected]')).toHaveCount(0);
});

test('Collected: a young one collected and then brought back is on the lists again and is offered Collected again @regression @live', async ({ page }) => {
  await seed(page, { word: 'Collected', rows: [
    { f: 'BLD-occupancy.csv', row: { subject_id: 'sub-ya', area_id: '', off_site_kind: 'sold', classification: 'Collected', moved_in: '2026-11-01' } },
    { f: 'BLD-subject_status.csv', row: { subject_id: 'sub-ya', state: 'Collected', from_date: '2026-11-01' } },
    { f: 'BLD-occupancy.csv', row: { subject_id: 'sub-ya', area_id: 'area-1', off_site_kind: '', classification: 'Litter', moved_in: '2026-11-05' } },
    { f: 'BLD-subject_status.csv', row: { subject_id: 'sub-ya', state: 'Active', from_date: '2026-11-05' } }] });
  await test.step('live: back in a room after being collected, the young one is on site again', async () => {
    const st = await page.evaluate(() => ({ code: statusOf(CD._byId['sub-ya']).code, here: pupOnSite(CD._byId['sub-ya']) }));
    expect(st).toEqual({ code: 'PU', here: true });
  });
  const young = await amend(page, 'sub-ya');
  await expect(young.locator('[data-collected-go]')).toBeVisible();
});

test('Collected: a leaving row sent for approval keeps the young one on the lists and says so; a refusal is in plain words', async ({ page }) => {
  await seed(page, { word: 'Collected' });
  await page.evaluate(() => { window.__answer = { occupancy_out: { ok: true, result: { status: 'queued', id: 'p-1' } } }; });
  let young = await amend(page, 'sub-ya');
  await young.locator('[data-collected-go]').click();
  await young.locator('[data-collected-yes]').click();
  await expect(young.locator('[data-collected-msg]')).toContainText('waiting for approval. Young A stays on the lists until it is approved');
  expect(await page.evaluate(() => pupOnSite(CD._byId['sub-ya']))).toBe(true);
  await expect(young.locator('[data-collected-go]')).toBeDisabled();   // no second send while it waits
  await page.evaluate(() => { window.__answer = { occupancy_out: { ok: false, code: 'SOME_CODE', message: '' } }; });
  await young.locator('[data-dog-edit]').click();   // close Amend, then open it again
  young = await amend(page, 'sub-ya');
  await young.locator('[data-collected-go]').click();
  await young.locator('[data-collected-yes]').click();
  await expect(young.locator('[data-collected-msg]')).toContainText('Not saved. Select Collected again');
  await expect(young.locator('[data-collected-msg]')).not.toContainText('SOME_CODE');
});
