// A fold or tablet showing the dog cards two a row (2 Dec 2026). At 673px each card was 307px wide and the 160px photo
// left the name 24px, cut to two lines of a few letters. Invented dogs and rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';

test('two dog cards a row (673 and 820px): the name, the daily lines and the card are never cut or scroll sideways @regression', async ({ page, guard }) => {
  const w = guard.world;
  { // invented rows, read on each open
    put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A Longer Kennel Name Here,Female,2020-01-01,Breeding Female,entire', 'sub-x2,t,Dog B,Male,2020-01-01,Stud,entire']));
    put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active']));
    put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active,every_days', ['ct-p,t,round.presence,Present,dog,2020-01-01,true,',
      'ct-h,t,health_check_all,Health check of every dog in Room 1,dog,2020-01-01,true,1']));
    const rows = [];
    for (let i = 0; i < 60; i++) {
      const d = day(-i);
      rows.push(`p${i},t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,${i === 12 ? 'sub-x2' : 'sub-x1|sub-x2'},`);
      if (i) rows.push(`h${i},t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,${i === 9 ? 'sub-x2' : 'sub-x1|sub-x2'},${i === 3 ? 'sub-x1:concern:sore paw on the left front leg, keep an eye on it overnight' : ''}`);
    }
    put(w, 'BLD-check_log.csv', csv(LOG_H, rows));
  }
  await page.setViewportSize({ width: 673, height: 900 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs'));
  for (const width of [673, 820]) {
    await page.setViewportSize({ width, height: 900 });
    const card = page.locator('#rows article.dc[data-dog="sub-x1"]');
    await expect(card.locator('[data-k="daily"] .dday-line')).toHaveCount(2);
    const m = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('#rows article.dc')], c = document.querySelector('#rows article.dc[data-dog="sub-x1"]'), nm = c.querySelector('.nm');
      return {
        cols: new Set(cards.map((x) => Math.round(x.getBoundingClientRect().left))).size,
        page: [document.documentElement.scrollWidth, innerWidth], card: [c.scrollWidth, c.clientWidth],
        name: [nm.scrollWidth, nm.clientWidth, nm.scrollHeight, nm.clientHeight],
        lines: [...c.querySelectorAll('.dday-line .dcs-label')].map((l) => [l.scrollWidth, l.clientWidth]),
      };
    });
    expect(m.cols, width + 'px').toBe(2);
    expect(m.page[0]).toBeLessThanOrEqual(m.page[1]);
    expect(m.card[0]).toBeLessThanOrEqual(m.card[1]);
    expect(m.name[0], width + 'px: the name is not cut sideways').toBeLessThanOrEqual(m.name[1]);
    expect(m.name[2], width + 'px: the name is not cut to two lines').toBeLessThanOrEqual(m.name[3] + 1);
    expect(m.name[1], 'the name has room for a few words a line').toBeGreaterThan(150);
    for (const [sw, cw] of m.lines) expect(sw).toBeLessThanOrEqual(cw);
    await expect(card.locator('.nm')).toHaveText('Dog A Longer Kennel Name Here');
  }
});
