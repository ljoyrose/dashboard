// One record per kind of "not here" (tests/fixtures/not-here.js) on the owner page: gone records are left out of the
// Round, the room lists, the add list, the Dogs list and the counts; the rows stay in the tables for history.
// Invented records only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const F = require('../fixtures/not-here');

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const goneIds = F.GONE.map((r) => r.id);

async function open(page, guard, extra) {
  const T = F.tables(today());
  const w = guard.world;
  put(w, 'BLD-area.csv', csv('id,code,grouping,group_sort', T.area.map((a) => [a.id, a.code, a.grouping, a.group_sort].join(','))));
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,dod', T.subject.map((s) => [s.id, 't', s.name, 'Female', '2021-01-01', 'Breeding Female', 'entire', s.dod].join(','))));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state,from_date,to_date', T.subject_status.map((r) => [r.id, 't', r.subject_id, r.state, r.from_date, r.to_date].join(','))));
  put(w, 'BLD-occupancy.csv', csv('id,subject_id,area_id,classification,off_site_kind,moved_in,moved_out', T.occupancy.map((r) => [r.id, r.subject_id, r.area_id, r.classification, r.off_site_kind, r.moved_in, r.moved_out].join(','))));
  if (extra) await extra(page);
  await HUBS.cdhub.open(page, guard);
}

test('@regression not here: gone records leave the Round, the room list, the counts and the Dogs list; their rows stay', async ({ page, guard }) => {
  await open(page, guard);
  const r = await page.evaluate((a) => ({
    cabin: inCabin(a),
    onPrem: CD.dogs.filter(onPrem).map((d) => d.id),
    gone: CD.dogs.filter((d) => hubGone(d)).map((d) => d.id),
    rows: CD.dogs.length,
    dod: (CD._byId['sub-nh-dod'] || {}).dod
  }), F.AREA);
  for (const id of goneIds) {
    expect(r.cabin, id).not.toContain(id);
    expect(r.onPrem, id).not.toContain(id);
    expect(r.gone, id).toContain(id);
  }
  expect(r.cabin).toContain(F.HERE);
  for (const s of F.STILL_HERE) expect(r.cabin, s.id).toContain(s.id);
  expect(r.cabin).toContain('sub-nh-away-status');   // away for now keeps its room
  expect(r.rows).toBe(1 + F.AWAY.length + F.GONE.length + F.STILL_HERE.length);   // every record is still read
  expect(r.dod).not.toBe('');
  await page.evaluate(() => go('round'));
  for (const id of goneIds) await expect(page.locator(`#main [data-dog-open="${id}"]`)).toHaveCount(0);
  await expect(page.locator(`#main [data-dog-open="${F.HERE}"]`).first()).toBeVisible();
  await page.evaluate(() => go('dogs'));
  await expect(page.locator(`#rows article.dc[data-dog="${F.HERE}"]`)).toHaveCount(1);
  for (const id of goneIds) await expect(page.locator(`#rows article.dc[data-dog="${id}"]`)).toHaveCount(0);
});

test('@regression not here: a leaving row waiting for approval takes the record off the lists at once', async ({ page, guard }) => {
  await open(page, guard);
  const before = await page.evaluate((a) => inCabin(a), F.AREA);
  expect(before).toContain(F.HERE);
  const after = await page.evaluate(({ a, id }) => { presWait('occupancy_out', { subject_id: id, area_id: '', off_site_kind: 'sold', classification: 'Collected', moved_in: todayISO() }); return inCabin(a); }, { a: F.AREA, id: F.HERE });
  expect(after).not.toContain(F.HERE);
  // kept on this device (the outbox) counts the same
  const kept = await page.evaluate(({ a, id }) => {
    localStorage.removeItem(PRES_WAIT);
    localStorage.setItem(HUB_BOX, JSON.stringify([{ id: 'nh-kept', at: new Date().toISOString(), body: { table: 'subject_status', request_id: 'nh-kept', fields: { subject_id: id, state: 'Deceased' } } }]));
    return inCabin(a);
  }, { a: F.AREA, id: F.HERE });
  expect(kept).not.toContain(F.HERE);
});
