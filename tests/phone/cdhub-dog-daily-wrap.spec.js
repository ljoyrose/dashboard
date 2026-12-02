// The dog card's daily lines and month calendar on a 390px phone (2 Dec 2026): "· last missed 29 Nov 2026" was cut off by
// the one-line ellipsis, and the calendar's title, month, year and buttons wrapped onto two ragged lines. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';

async function open(page, guard) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2020-01-01,Breeding Female,entire', 'sub-x2,t,Dog B,Male,2020-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active,every_days', ['ct-p,t,round.presence,Present,dog,2020-01-01,true,', 'ct-h,t,health_check_all,Health check all dogs,dog,2020-01-01,true,1']));   // as live: Present blank, health check every 1 (a blank every_days is as needed, 2 Dec 2026)
  const rows = [];
  for (let i = 0; i < 800; i++) {
    const d = day(-i);
    rows.push(`p${i},t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,${i === 12 ? 'sub-x2' : 'sub-x1|sub-x2'},`);
    rows.push(`h${i},t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,${i === 20 ? 'sub-x2' : 'sub-x1|sub-x2'},`);
  }
  put(w, 'BLD-check_log.csv', csv(LOG_H, rows));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc[data-dog="sub-x1"]');
  await expect(card).toBeVisible();
  return card;
}

test.describe('Phone: dog card daily lines', () => {
  test('a daily line with a last missed date wraps, every word shown, at 390px @regression @live', async ({ page, guard }) => {
    const card = await open(page, guard);
    const line = card.locator('[data-k="daily"] .dday-line', { hasText: 'Health check' });
    await expect(line).toContainText('last missed');
    const m = await line.evaluate((el) => {
      const label = el.querySelector('.dcs-label'), miss = el.querySelector('.dday-miss:last-child'), c = el.closest('article.dc').getBoundingClientRect();
      const b = el.getBoundingClientRect();
      return { sw: label.scrollWidth, cw: label.clientWidth, missRight: miss.getBoundingClientRect().right, lineRight: b.right, cardRight: c.right, h: b.height };
    });
    expect(m.sw, 'the label is not cut off').toBeLessThanOrEqual(m.cw);
    expect(m.missRight, 'last missed ends inside the line').toBeLessThanOrEqual(m.lineRight + 0.5);
    expect(m.missRight, 'last missed ends inside the card').toBeLessThanOrEqual(m.cardRight + 0.5);
    expect(m.h, 'still a full tap target').toBeGreaterThanOrEqual(44);
  });

  test('the month calendar controls sit on one row under the title and nothing scrolls sideways at 390px @regression @live', async ({ page, guard }) => {
    const card = await open(page, guard);
    await card.locator('.dday-line', { hasText: 'Health check' }).click();
    const cal = card.locator('[data-dday-cal]');
    await expect(cal).toBeVisible();
    const m = await cal.evaluate((el) => {
      const r = (x) => x.getBoundingClientRect();
      const nav = el.querySelector('.jcal-nav'), title = el.querySelector('.jcal-t > b'), daily = el.closest('[data-k="daily"]'), card = el.closest('article.dc');
      const parts = Array.from(nav.children).map((x) => ({ top: Math.round(r(x).top), bottom: Math.round(r(x).bottom), h: r(x).height, w: r(x).width, tag: x.tagName }));
      return { parts, navRight: r(nav).right, calRight: r(el).right, cardRight: r(card).right, titleW: r(title).width, dailySW: daily.scrollWidth, dailyCW: daily.clientWidth, docSW: document.documentElement.scrollWidth, docCW: document.documentElement.clientWidth };
    });
    const lowestTop = Math.max(...m.parts.map((p) => p.top)), highestBottom = Math.min(...m.parts.map((p) => p.bottom));
    expect(lowestTop, 'month, year and buttons on one row').toBeLessThan(highestBottom);
    m.parts.filter((p) => p.tag === 'BUTTON' || p.tag === 'SELECT').forEach((p) => expect(p.h, 'tap target height').toBeGreaterThanOrEqual(44));
    m.parts.filter((p) => p.tag === 'BUTTON').forEach((p) => expect(p.w, 'tap target width').toBeGreaterThanOrEqual(44));
    expect(m.navRight).toBeLessThanOrEqual(m.calRight + 0.5);
    expect(m.titleW, 'the title is not squeezed').toBeGreaterThan(120);
    // the daily section, not the whole card: another section of the card (weight and condition) is 4px wider at 390px today
    expect(m.dailySW, 'no side scroll in the daily records').toBeLessThanOrEqual(m.dailyCW);
    expect(m.calRight, 'the calendar ends inside the card').toBeLessThanOrEqual(m.cardRight + 0.5);
    expect(m.docSW, 'no side scroll on the page').toBeLessThanOrEqual(m.docCW);
  });
});
