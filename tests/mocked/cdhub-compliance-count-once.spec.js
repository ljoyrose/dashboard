// Compliance opens slowly, part two (17 Dec 2026, profile on invented live-sized rows on an emulated device: the jobs-due
// count ran four times before Compliance showed, and the "Getting these records ready" card came after the tab and chip
// counts, about 40 s late). Each dog, room and litter is worked out once for one set of rows across Home and Compliance,
// and the wait card is on the page before the tabs and chips are drawn. Invented dogs, rooms and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

async function open(page, guard) {
  const w = guard.world;
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source',
    ['ar-1,t,Room 1,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-2,t,Room 2,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-3,t,Room 3,Block A,1,12,u-m2,yes,,Housing,invented']));
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
    'sub-h1,t,Dog A,Female,2021-01-01,Pet,neutered', 'sub-h2,t,Dog B,Male,2021-01-01,Pet,neutered', 'sub-h3,t,Dog C,Female,2021-01-01,Pet,neutered']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-h1,Active', 's2,t,sub-h2,Active', 's3,t,sub-h3,Active']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', [
    'o1,t,sub-h1,ar-1,,2025-01-01,,Pet,', 'o2,t,sub-h2,ar-2,,2025-01-01,,Pet,', 'o3,t,sub-h3,ar-3,,2025-01-01,,Pet,']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active,every_days,sop', [
    'ct-nails,t,nails_ears_teeth,Nails ears teeth,dog,2025-06-01,true,30,',
    'ct-deep,t,deep_clean,Deep clean,area,2025-06-01,true,14,']));
  put(w, 'BLD-check_log.csv', csv(LOG_H, [`l3,t,ct-deep,ar-3,,,,ok,${day(-1)}T09:00:00Z,,${day(-1)}T09:00:00Z,Staff A,,,tapped`]));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !READING);
}

test('Home and Compliance work out each dog, room and litter once for the same rows @regression', async ({ page, guard }) => {
  // every BLDDue.forTarget call, by build number, day, log size and target
  await page.addInitScript(() => {
    let due;
    window.__ft = {};
    Object.defineProperty(window, 'BLDDue', { configurable: true, get: () => due, set(v) {
      const f = v.forTarget;
      v.forTarget = function (types, logs, target, today) {
        const k = (window.CD && CD._built) + ' ' + today + ' ' + (logs || []).length + ' ' + JSON.stringify(target);
        window.__ft[k] = (window.__ft[k] || 0) + 1;
        return f.apply(this, arguments);
      };
      due = v;
    } });
  });
  await open(page, guard);
  await page.evaluate(() => go('map'));
  await expect(page.locator('[data-hub-main="cdhub"] .hm-needs .hm-t a', { hasText: /: \d+ (dogs?|rooms?) late$/ })).toHaveCount(2);
  await page.evaluate(() => { location.hash = '#/compliance'; });
  await expect(page.locator('#compJobs .jcard[data-job="deep_clean"] [data-n="late"]')).toHaveText('2');
  await expect(page.locator('#compJobs .jcard[data-job="nails_ears_teeth"] [data-n="late"]')).toHaveText('3');
  await page.waitForTimeout(800);   // the tab and chip counts are worked out after the page has drawn
  const n = await page.evaluate(() => Object.keys(window.__ft).length);
  expect(n).toBeGreaterThan(3);
  expect(await page.evaluate(() => Object.keys(window.__ft).filter((k) => window.__ft[k] > 1))).toEqual([]);
});

test('opening Compliance puts the wait card on the page before the tabs and chips are drawn @regression', async ({ page, guard }) => {
  await open(page, guard);
  const seen = await page.evaluate(() => {
    const out = [];
    ['navPatch', 'chipsDraw', 'needsToday'].forEach((name) => {
      const f = window[name];
      window[name] = function () { out.push(name + (document.getElementById('cdWait') ? ' after' : ' before')); return f.apply(this, arguments); };
    });
    LOAD.later = 'wait';   // the later files still reading: Compliance waits for them
    try { go('compliance', false); } finally { LOAD.later = 'ok'; }
    return out;
  });
  expect(seen.length).toBeGreaterThan(0);
  expect(seen.filter((x) => x.endsWith(' before'))).toEqual([]);
  await expect(page.locator('#cdWait')).toContainText('Getting these records ready');
  await page.evaluate(() => go('compliance', false));
  await expect(page.locator('#compJobs .jcard[data-job="deep_clean"] [data-n="late"]')).toHaveText('2');
});
