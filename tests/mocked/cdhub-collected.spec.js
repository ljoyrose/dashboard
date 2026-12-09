// Owner records a pup as collected from the litter card and the dog card.
// A status of Collected shows as Collected and leaves the live lists. Invented pups only.
const { test, expect, HUBS } = require('../fixtures/job34/load');

test('Collected: owner confirm writes the leaving row and the status row; a status of Collected leaves the live lists @regression', async ({ page }) => {
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && window.CD && CD.dogs && CD.dogs.length);
  await page.evaluate(() => {
    var day = todayISO();
    T['BLD-litter.csv'].push({ id: 'lit-c', dam_subject_id: 'sub-test-dog-1', sire_subject_id: 'sub-test-dog-2', dob: '2026-09-01', born_on: '2026-09-01' });
    [
      { id: 'sub-pa', name: 'Pup A', sex: 'Female' },
      { id: 'sub-pb', name: 'Pup B', sex: 'Male' },
      { id: 'sub-pc', name: 'Pup C', sex: 'Female' }
    ].forEach(function (p) {
      T['BLD-subject.csv'].push({ id: p.id, name: p.name, sex: p.sex, dob: '2026-09-01', kind: 'Pup', neuter_status: 'entire', birth_litter_id: 'lit-c', species: 'dog' });
      T['BLD-occupancy.csv'].push({ subject_id: p.id, area_id: 'area-1', classification: 'Litter', off_site_kind: '', moved_in: '2026-09-01' });
    });
    T['BLD-subject_status.csv'].push(
      { subject_id: 'sub-pa', state: 'Active', from_date: '2026-09-01' },
      { subject_id: 'sub-pb', state: 'Collected', from_date: day },
      { subject_id: 'sub-pc', state: 'Active', from_date: '2026-09-01' }
    );
    build(); CD._pups = null; CD._cnt = null;
  });

  const placed = await page.evaluate(() => {
    var day = todayISO();
    return {
      labelB: statusOf(CD._byId['sub-pb']).label,
      onB: onPrem(CD._byId['sub-pb']),
      pupB: pupOnSite(CD._byId['sub-pb']),
      today: inCabin('area-1', day).filter(function (id) { return id === 'sub-pa' || id === 'sub-pb' || id === 'sub-pc'; }),
      history: inCabin('area-1', '2026-10-01').filter(function (id) { return id === 'sub-pa' || id === 'sub-pb' || id === 'sub-pc'; }),
      litters: currentLitters().map(function (l) { return l.id; }),
      young: (function () { var n = 0; (CD.dogs || []).forEach(function (d) { if (d.birthLitter === 'lit-c' && pupOnSite(d)) n++; }); return n; })(),
      jobsB: ddueAll(CD._byId['sub-pb']).length
    };
  });
  expect(placed.labelB).toBe('Collected');
  expect(placed.onB).toBe(false);
  expect(placed.pupB).toBe(false);
  expect(placed.today.sort()).toEqual(['sub-pa', 'sub-pc']);
  expect(placed.history.sort()).toEqual(['sub-pa', 'sub-pb', 'sub-pc']);
  expect(placed.litters).toContain('lit-c');
  expect(placed.young).toBe(2);
  expect(placed.jobsB).toBe(0);

  await page.evaluate(() => go('dogs'));
  await page.waitForSelector('#fst', { state: 'attached' });
  await page.evaluate(() => { document.getElementById('fst').value = 'CL'; drawDogs(); });
  const cardB = page.locator('article.dc[data-dog="sub-pb"]');
  await expect(cardB).toBeVisible();
  await expect(cardB.locator('.whor')).toHaveAttribute('aria-label', /Collected/);
  await expect(cardB.locator('[data-collected-go]')).toHaveCount(0);
  await expect(page.locator('article.dc[data-dog="sub-pa"]')).toHaveCount(0);

  await page.evaluate(() => go('litters/lit-c'));
  const card = page.locator('section.litcard[data-litter="lit-c"]');
  await expect(card).toBeVisible();
  const rowA = card.locator('li', { has: page.locator('[data-lit-pup="sub-pa"]') });
  const rowB = card.locator('li', { has: page.locator('[data-lit-pup="sub-pb"]') });
  const rowC = card.locator('li', { has: page.locator('[data-lit-pup="sub-pc"]') });
  await expect(rowB).toContainText('Collected');
  await expect(rowB.locator('[data-collected-go]')).toHaveCount(0);
  await expect(rowA.locator('[data-collected-go]')).toBeVisible();
  await expect(rowC.locator('[data-collected-go]')).toBeVisible();
  const today = await page.evaluate(() => todayLondon());
  await expect(rowA.locator('[data-collected-date]')).toHaveValue(today);
  await expect(page.locator('#littersCard')).toContainText('2 young linked');

  await page.emulateMedia({ media: 'print' });
  await expect(rowA.locator('.colctl')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });

  const hidden = await page.evaluate(() => {
    var real = actingState;
    window.actingState = function () { return 'staff'; };
    var html = collectedBox(CD._byId['sub-pa']);
    window.actingState = real;
    return html;
  });
  expect(hidden).toBe('');

  await rowA.locator('[data-collected-go]').click();
  await expect(rowA.locator('[data-collected-ask]')).toBeVisible();
  await expect(rowA.locator('[data-collected-q]')).toContainText('Record as collected on');
  await rowA.locator('[data-collected-no]').click();
  await expect(rowA.locator('[data-collected-ask]')).toBeHidden();

  const hooked = await page.evaluate(() => {
    window.__colSent = [];
    var stub = async function (table, fields) {
      window.__colSent.push({ table: table, fields: fields });
      return { ok: true, result: { status: 'saved', id: 'new-' + table } };
    };
    window.sinkPost = stub;
    return sinkPost === stub;
  });
  expect(hooked).toBe(true);
  await rowA.locator('[data-collected-go]').click();
  await rowA.locator('[data-collected-yes]').click();
  await expect(rowA.locator('[data-collected-go]')).toHaveCount(0);
  await expect(rowA).toContainText('Collected');
  await expect(rowC.locator('[data-collected-go]')).toBeVisible();
  await expect(page.locator('#littersCard')).toContainText('1 young linked');

  const sent = await page.evaluate(() => window.__colSent);
  expect(sent.map((x) => x.table)).toEqual(['occupancy_out', 'subject_status']);
  expect(sent[0].fields).toMatchObject({ subject_id: 'sub-pa', off_site_kind: 'sold', classification: 'Collected', moved_in: today });
  expect(sent[1].fields).toMatchObject({ subject_id: 'sub-pa', state: 'Collected', from_date: today });

  const after = await page.evaluate(() => ({
    today: inCabin('area-1', todayISO()).filter(function (id) { return /^sub-p/.test(id); }).sort(),
    history: inCabin('area-1', '2026-10-01').filter(function (id) { return /^sub-p/.test(id); }).sort(),
    litters: currentLitters().some(function (l) { return l.id === 'lit-c'; }),
    jobsA: ddueAll(CD._byId['sub-pa']).length
  }));
  expect(after.today).toEqual(['sub-pc']);
  expect(after.history).toEqual(['sub-pa', 'sub-pb', 'sub-pc']);
  expect(after.litters).toBe(true);
  expect(after.jobsA).toBe(0);

  await page.evaluate(() => go('dogs/sub-pc'));
  const cardC = page.locator('article.dc[data-dog="sub-pc"]');
  await expect(cardC.locator('.nmrow [data-dog-edit]')).toHaveText('Amend');
  await expect(cardC.locator('[data-collected-go]')).toBeVisible();
});
