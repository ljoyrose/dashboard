// Collected: the owner records one dog (a puppy or an adult) as collected, under Amend.
// Invented animals only (Adult A, Young A, Young B). One dog changes. The litter is not handed over.
const path = require('path');
const { unfold } = require('../support/fold-open');
const { test, expect, HUBS } = require('../fixtures/job34/load');

const SHOTS = process.env.SHOTS || '';

async function shot(page, name) {
  if (!SHOTS) return;
  await page.screenshot({ path: path.join(SHOTS, name), fullPage: true });
}

async function seed(page) {
  await HUBS.cdhub.open(page);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && window.CD && CD.dogs && CD.dogs.length);
  await page.evaluate(() => {
    var area = (CD.areas || []).filter(function (a) { return BLDOccupancy.takesDogs(a, todayLondon(), CD.req || []); })[0];
    if (!area) throw new Error('no cabin');
    window.__area = area.id;
    T['BLD-litter.csv'] = T['BLD-litter.csv'] || [];
    T['BLD-litter.csv'].push({ id: 'lit-t1', dam_subject_id: '', sire_subject_id: '', dob: '2026-09-01', born_on: '2026-09-01' });
    T['BLD-subject.csv'].push(
      { id: 'sub-ad', name: 'Adult A', sex: 'Female', dob: '2020-01-01', kind: 'Breeding Female', neuter_status: 'entire', species: 'dog' },
      { id: 'sub-ya', name: 'Young A', sex: 'Female', dob: '2026-09-01', kind: 'Pup', neuter_status: 'entire', birth_litter_id: 'lit-t1', species: 'dog' },
      { id: 'sub-yb', name: 'Young B', sex: 'Male', dob: '2026-09-01', kind: 'Pup', neuter_status: 'entire', birth_litter_id: 'lit-t1', species: 'dog' });
    ['sub-ad', 'sub-ya', 'sub-yb'].forEach(function (id) {
      T['BLD-occupancy.csv'].push({ subject_id: id, area_id: area.id, classification: id === 'sub-ad' ? 'Breeding Bitch' : 'Litter', off_site_kind: '', moved_in: '2026-01-01' });
      T['BLD-subject_status.csv'].push({ subject_id: id, state: 'Active', from_date: '2026-01-01' });
    });
    T['BLD-check_type.csv'] = T['BLD-check_type.csv'] || [];
    T['BLD-check_type.csv'].push(
      { id: 'cty-feed', type_key: 'feeding', label: 'Feeding', target: 'dog', active: 'true', effective_from: '2020-01-01', every_days: '1' },
      { id: 'cty-ex', type_key: 'exercise_all', label: 'Exercise', target: 'dog', active: 'true', effective_from: '2020-01-01', every_days: '1' });
    build(); CD._pups = null; CD._cnt = null;
    window.__sent = [];
    window.sinkPost = async function (table, fields) {
      window.__sent.push({ table: table, fields: fields });
      return { ok: true, result: { status: 'saved', id: table + '-new-' + window.__sent.length } };
    };
  });
}

async function amend(page, id) {
  await page.evaluate(() => go('dogs'));
  const card = page.locator(`article.dc[data-dog="${id}"]`);
  await card.locator('[data-dog-edit]').click();
  await expect(card.locator('[data-dedit-form]')).toBeVisible();
  await expect(card.locator('[data-collected-go]')).toBeVisible();
  return card;
}

function dayBefore(iso) {
  const p = iso.split('-').map(Number);
  const t = new Date(Date.UTC(p[0], p[1] - 1, p[2] - 1));
  const m = String(t.getUTCMonth() + 1).padStart(2, '0');
  const d = String(t.getUTCDate()).padStart(2, '0');
  return t.getUTCFullYear() + '-' + m + '-' + d;
}

test('Collected: an adult or a young one still here gets the control under Amend, and saving one dog drops it from the active lists @regression @live', async ({ page }) => {
  await seed(page);
  const today = await page.evaluate(() => todayLondon());
  const earlier = dayBefore(today);
  const young = await amend(page, 'sub-ya');
  await expect(young.locator('[data-collected]')).toHaveCount(1);
  await young.locator('[data-dog-edit]').click();
  const adult = await amend(page, 'sub-ad');
  await expect(adult.locator('[data-collected-date]')).toHaveValue(today);
  await expect(page.locator('article.dc [data-collected]')).toHaveCount(1);
  await shot(page, 'collected-amend-adult.png');
  await adult.locator('[data-collected-go]').click();
  await expect(adult.locator('[data-collected-q]')).toContainText('Record Adult A as collected on');
  await adult.locator('[data-collected-yes]').click();
  await expect.poll(() => page.evaluate(() => window.__sent.map((s) => s.table))).toEqual(['occupancy_out', 'subject_status']);
  const sent = await page.evaluate(() => window.__sent);
  expect(sent[0].fields).toMatchObject({ subject_id: 'sub-ad', off_site_kind: 'sold', classification: 'Collected', moved_in: today });
  expect(sent[1].fields).toMatchObject({ subject_id: 'sub-ad', state: 'Collected', from_date: today });
  expect(sent.some((s) => s.table === 'sale')).toBe(false);
  await expect(page.locator('article.dc[data-dog="sub-ad"]')).toHaveCount(0);
  await expect(page.locator('article.dc[data-dog="sub-yb"]')).toHaveCount(1);
  await expect(page.locator('[data-collected-done]')).toContainText('collected on');
  await shot(page, 'collected-adult-gone-from-dogs.png');

  const after = await page.evaluate((earlierDay) => {
    var occ = T['BLD-occupancy.csv'], st = T['BLD-subject_status.csv'], rules = T['BLD-breeding_rule.csv'] || [];
    var jobs = jobsV();
    var id = 'sub-ad', sib = 'sub-yb';
    return {
      code: statusOf(CD._byId[id]).code,
      jobsToday: jobs.dogs.some(function (d) { return d.id === id; }),
      sibJobs: jobs.dogs.some(function (d) { return d.id === sib; }),
      onToday: BLDDue.onSite(CD._byId[id], occ, st, jobs.today, rules),
      onEarlier: BLDDue.onSite(CD._byId[id], occ, st, earlierDay, rules),
      dues: ddueAll(CD._byId[id]).length,
      roomToday: inCabin(window.__area, jobs.today).indexOf(id) >= 0,
      roomEarlier: inCabin(window.__area, earlierDay).indexOf(id) >= 0,
      sibRoom: inCabin(window.__area, jobs.today).indexOf(sib) >= 0,
      cabinStays: liveCabins(jobs.today).some(function (a) { return a.id === window.__area; }),
      oldStay: occ.some(function (r) { return r.subject_id === id && r.area_id === window.__area && r.moved_in === '2026-01-01'; }),
      staff: BLDCollected.offered(CD._byId[sib], { acting: function () { return 'staff'; }, statusOf: statusOf })
    };
  }, earlier);
  expect(after).toEqual({
    code: 'CL', jobsToday: false, sibJobs: true, onToday: false, onEarlier: true, dues: 0,
    roomToday: false, roomEarlier: true, sibRoom: true, cabinStays: true, oldStay: true, staff: false
  });

  await page.evaluate(() => go('round'));
  await expect(page.locator('#rdate')).toHaveValue(today);
  const room = page.locator(`[data-area="${await page.evaluate(() => window.__area)}"]`);
  await expect(room.locator('[data-dog-open="sub-ad"]')).toHaveCount(0);
  await expect(room.locator('[data-dog-open="sub-yb"]')).toHaveCount(1);
  await unfold(room.locator('[data-dog-open="sub-yb"]'));
  await expect(room.locator('.tmin, .tmax, [data-temp]').first()).toBeVisible();
  await shot(page, 'collected-round-today-room-stays.png');
  await page.locator('#rdate').fill(earlier);
  await page.locator('#rdate').dispatchEvent('change');
  await expect(page.locator(`[data-area="${await page.evaluate(() => window.__area)}"] [data-dog-open="sub-ad"]`)).toHaveCount(1);
  await shot(page, 'collected-round-earlier-date-still-shows.png');
});

test('Collected: saving one young one does not hand the rest of the litter over @regression @live', async ({ page }) => {
  await seed(page);
  const young = await amend(page, 'sub-ya');
  await young.locator('[data-collected-go]').click();
  await young.locator('[data-collected-yes]').click();
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(2);
  const sent = await page.evaluate(() => window.__sent);
  expect(sent.map((s) => s.table)).toEqual(['occupancy_out', 'subject_status']);
  expect(sent.every((s) => s.fields.subject_id === 'sub-ya')).toBe(true);
  expect(sent.some((s) => s.table === 'sale' || s.table === 'occupancy')).toBe(false);
  const left = await page.evaluate(() => ({
    ya: statusOf(CD._byId['sub-ya']).code,
    yb: statusOf(CD._byId['sub-yb']).code,
    ybHere: inCabin(window.__area, todayLondon()).indexOf('sub-yb') >= 0,
    ybOff: CD._byId['sub-yb'].off
  }));
  expect(left).toEqual({ ya: 'CL', yb: 'PU', ybHere: true, ybOff: '' });
});
