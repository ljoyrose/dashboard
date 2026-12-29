const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const { world, day } = require('../support/dog-jobs-world');
const { partsFor } = require('../support/lazy');

const IDS = Array.from({ length: 12 }, (_, i) => `sub-g${i + 1}`);
const log = (id, type, dog, outcome, on, more) => {
  const m = more || {}, at = `${on}T09:30:00Z`;
  return `${id},t,${type},${m.area || ''},${dog},,,${outcome},${at},,${m.taken || at},Staff A,${m.corrects || ''},,tapped,,${m.undo || ''},,,,,${m.covered || ''},${m.exceptions || ''}`;
};
const EXTRA = [
  log('u1', 'ct-bbc', 'sub-g3', 'ok', day(-3)),
  log('u2', 'ct-bbc', 'sub-g3', 'not_done', day(-3), { corrects: 'u1', taken: `${day(-3)}T10:00:00Z` }),
  log('u3', 'ct-ear', 'sub-g4', 'ok', day(-5)),
  log('u4', 'ct-ear', 'sub-g4', 'ok', day(-60), { corrects: 'u3', taken: `${day(-5)}T11:00:00Z` }),
  log('u5', 'ct-fg', 'sub-g5', 'not_needed', day(-1)),
  log('u6', 'ct-net', 'sub-g6', 'part_done', day(-1)),
  log('u7', 'ct-h', '', 'ok', day(0), { covered: IDS.join('|'), exceptions: 'sub-g7:not_here:away', taken: `${day(0)}T09:45:00Z` }),
  log('u8', 'ct-wt', 'sub-g8', 'ok', day(-31)),
  log('u10', 'ct-ear', 'sub-g10', 'not_needed', day(-2)),
  log('u11', 'ct-ear', 'sub-g10', 'needed', day(-1), { undo: 'u10' }),
  log('u9', 'ct-chip', 'sub-g9', 'ok', day(-365))
];

async function dogsPage(page, guard) {
  const w = guard.world;
  world(w, { extra: EXTRA });
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', IDS.map((id, i) => `${id},t,Pretend ${i + 1},${i % 2 ? 'Male,2020-01-01,Stud' : 'Female,2020-01-01,Breeding Female'},entire`)));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', IDS.map((id, i) => `s${i},t,${id},Active`)));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', IDS.map((id, i) => `oc${i},t,${id},area-dj1,,${day(-40 * (i + 1))},,,`)));
  await HUBS.cdhub.open(page, guard);
  await partsFor(page, 'dogs');
  await page.evaluate(() => go('dogs'));
  await expect(page.locator('#rows article.dc')).toHaveCount(IDS.length);
}

test('every animal on the Dogs page has the same due list as when its jobs are worked out alone from the whole log @regression', async ({ page, guard }) => {
  await dogsPage(page, guard);
  const got = await page.evaluate(() => {
    const shown = {}, real = BLDDogJobs.model;
    BLDDogJobs.model = (o) => { shown.next = o.jobs; return real(o); };
    const each = {}, html = window.dogDaysHtml;
    window.dogDaysHtml = function (d) { const h = html.apply(this, arguments); each[d.id] = shown.next; return h; };
    drawDogs();
    window.dogDaysHtml = html; BLDDogJobs.model = real;
    const alone = {};
    CD.dogs.forEach((d) => {
      const v = jobsV(), t = { subject_id: d.id, everyDog: true, dogArea: d.area_id || '', groups: BLDDue.groupsOf(v.links, d.id, v.today), dob: d.dob || '' }, since = BLDDue.arrivedOn(d, v.occupancy);
      if (since) t.since = since;
      alone[d.id] = BLDDue.forTarget(v.types, v.logs, t, v.today, v.visits, { rules: v.rules, settings: v.settings, records: v.records, areas: v.areas });
    });
    return { each, alone };
  });
  expect(Object.keys(got.each).sort()).toEqual(IDS.slice().sort());
  expect(got.each).toEqual(got.alone);
  const last = (id, key) => got.each[id].find((j) => j.type_key === key).last_done;
  expect(last('sub-g3', 'brush_bath_clip')).toBe('');
  expect(last('sub-g4', 'ear_strip')).toBe(day(-60));
  expect(last('sub-g10', 'ear_strip')).toBe('');
  expect(got.each['sub-g5'].find((j) => j.type_key === 'full_groom').last_done).toBe(day(-1));
  expect(new Set(IDS.map((id) => JSON.stringify(got.each[id]))).size).toBeGreaterThan(5);
});

test('one draw of the Dogs page works out the job view and reads the log once, not once for each animal @regression', async ({ page, guard }) => {
  await dogsPage(page, guard);
  const n = await page.evaluate(() => {
    const row = T['BLD-check_log.csv'].find((r) => r.id === 'u5'), was = row.exceptions, view = window.jobsV;
    let reads = 0, views = 0;
    Object.defineProperty(row, 'exceptions', { configurable: true, enumerable: true, get() { reads++; return was; } });
    window.jobsV = function () { views++; return view.apply(this, arguments); };
    drawDogs(); const all = { reads, views };
    reads = 0; views = 0; ddayRedraw('sub-g1'); const one = { reads, views };
    window.jobsV = view; Object.defineProperty(row, 'exceptions', { configurable: true, enumerable: true, writable: true, value: was });
    return { all, one };
  });
  expect(n.all.views).toBe(n.one.views);
  expect(n.all.reads).toBe(n.one.reads);
  expect(n.one.reads).toBeGreaterThan(0);
});

test('a row added to or changed in the log shows on the next draw, on every card @regression', async ({ page, guard }) => {
  await dogsPage(page, guard);
  const got = await page.evaluate((today) => {
    const line = (id) => ddueAll(CD._byId[id]).find((j) => j.type_key === 'ear_strip'), text = () => document.querySelector('#rows article.dc[data-dog="sub-g2"] [data-k="daily"]').innerHTML;
    const out = { before: line('sub-g2').last_done, html: text() };
    const L = T['BLD-check_log.csv'], r = Object.assign({}, L.find((x) => x.id === 'u3'), { id: 'n1', subject_id: 'sub-g2', corrects_id: '', happened_at: today + 'T08:00:00Z', taken_at: today + 'T08:00:00Z' });
    L.push(r); drawDogs(); out.added = line('sub-g2').last_done; out.redrawn = text() !== out.html;
    r.outcome = 'not_done'; drawDogs(); out.changed = line('sub-g2').last_done; out.back = text() === out.html;
    return out;
  }, day(0));
  expect(got).toMatchObject({ before: '', added: day(0), redrawn: true, changed: '', back: true });
});
