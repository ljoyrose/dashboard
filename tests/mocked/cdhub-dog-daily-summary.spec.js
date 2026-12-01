// The dog card's daily records (the owner 1 Dec 2026: "If a dog is 6 years old there will be 365 x 6 Present lines ... Need a
// better idea."): one line per daily job, and that dog's month calendar on tap. Invented dogs and rows only.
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
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active', ['ct-p,t,round.presence,Present,dog,2020-01-01,true', 'ct-h,t,health_check_all,Health check,dog,2020-01-01,true']));
  const rows = [];
  for (let i = 0; i < 365 * 6; i++) {
    const d = day(-i);
    const miss = i === 12;   // twelve days ago the round left Dog A out
    rows.push(`p${i},t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,${miss ? 'sub-x2' : 'sub-x1|sub-x2'},`);
    rows.push(`h${i},t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,sub-x1|sub-x2,${i === 40 ? 'sub-x1:concern:sore paw' : ''}`);
  }
  put(w, 'BLD-check_log.csv', csv(LOG_H, rows));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc[data-dog="sub-x1"]');
  await expect(card).toBeVisible();
  return card;
}

test('a six-year-old dog card shows one line per daily job, not one per day @regression @live', async ({ page, guard }) => {
  const card = await open(page, guard);
  const daily = card.locator('[data-k="daily"]');
  await expect(daily.locator('.dday-line')).toHaveCount(2);
  await expect(daily.locator('.dday-line', { hasText: 'Present' })).toContainText('Present today ✓');
  await expect(daily.locator('.dday-line', { hasText: 'Present' })).toContainText('29/30 last 30 days');
  await expect(daily.locator('.dday-line', { hasText: 'Present' }).locator('.dday-miss')).toHaveCount(2);   // the count and "last missed" in orange
  await expect(daily.locator('.dday-line', { hasText: 'Health check' })).toContainText('30/30 last 30 days');
  await expect(daily.locator('[data-k="daily-notes"] li')).toHaveCount(1);
  await expect(daily.locator('[data-k="daily-notes"]')).toContainText('concern: sore paw');
  await expect(card).not.toContainText('included in the round');
  const box = await daily.boundingBox();
  expect(box.height).toBeLessThan(200);   // a handful of lines, whatever the age of the dog
});

test('a line opens that dog\'s month calendar on this month; < goes back a month, the year jump and a day open its record @live', async ({ page, guard }) => {
  const card = await open(page, guard);
  await card.locator('.dday-line', { hasText: 'Present' }).click();
  const cal = card.locator('[data-dday-cal]');
  await expect(cal).toHaveAttribute('data-dday-ym', TODAY.slice(0, 7));
  await expect(cal.locator('.jd.missed')).toHaveCount(day(-12).slice(0, 7) === TODAY.slice(0, 7) ? 1 : 0);
  await cal.getByRole('button', { name: 'Previous month' }).click();
  const prev = new Date(TODAY + 'T12:00:00Z'); prev.setUTCDate(1); prev.setUTCMonth(prev.getUTCMonth() - 1);
  await expect(card.locator('[data-dday-cal]')).toHaveAttribute('data-dday-ym', prev.toISOString().slice(0, 7));
  const year = String(Number(TODAY.slice(0, 4)) - 3);
  await card.locator('[data-dday-year]').selectOption(year);
  await expect(card.locator('[data-dday-cal]')).toHaveAttribute('data-dday-ym', new RegExp('^' + year + '-'));
  const first = card.locator('[data-dday-cal] button[data-dday-day]').first();
  const iso = await first.getAttribute('data-dday-day');
  await first.click();
  await expect(card.locator('[data-dday-detail="' + iso + '"]')).toContainText('Staff A · ');
  await card.locator('[data-dday-close]').click();
  await expect(card.locator('[data-dday-cal]')).toHaveCount(0);
});
