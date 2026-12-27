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
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active,every_days', ['ct-p,t,round.presence,Present,dog,2020-01-01,true,', 'ct-h,t,health_check_all,Health check,dog,2020-01-01,true,1']));   // Present: blank, as live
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
  const today = card.locator('details.dj-today');   // the daily lines sit in Today, closed when all is done
  if (await today.count() && !(await today.evaluate((d) => d.open))) await today.locator(':scope > summary').click();
  return card;
}

// 2 Dec 2026: a concern day, a not here day and a dog note, besides one real miss.
async function openMixed(page, guard) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2020-01-01,Breeding Female,entire', 'sub-x2,t,Dog B,Male,2020-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active,every_days', ['ct-p,t,round.presence,Present,dog,2020-01-01,true,1', 'ct-h,t,health_check_all,Health check,dog,2020-01-01,true,1', 'ct-n,t,dog_note,Dog note,dog,2020-01-01,true,']));
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const d = day(-i);
    const covered = i === 12 || i === 5 ? 'sub-x2' : 'sub-x1|sub-x2';   // 12 days ago left out; 5 days ago not here
    rows.push(`p${i},t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,${covered},${i === 5 ? 'sub-x1:not_here:at the vet' : ''}`);
    rows.push(`h${i},t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,sub-x1|sub-x2,${i === 3 ? 'sub-x1:concern:sore paw' : ''}`);
  }
  rows.push(`n1,t,ct-n,,sub-x1,,,recorded,${day(-2)}T10:00:00Z,ate well,${day(-2)}T10:00:00Z,Staff C,,,typed,,,,,,,,`);
  put(w, 'BLD-check_log.csv', csv(LOG_H, rows));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc[data-dog="sub-x1"]');
  await expect(card).toBeVisible();
  return card;
}

test('a concern day counts as done, a not here day is not a miss, a real miss still shows, a dog note is not a daily line @regression @live', async ({ page, guard }) => {
  const card = await openMixed(page, guard);
  const daily = card.locator('[data-k="daily"]');
  await expect(daily.locator('.dday-line')).toHaveCount(2);
  await expect(daily.locator('.dday-line', { hasText: 'Dog note' })).toHaveCount(0);
  // the approved grouped card (2 Dec 2026): counts on the line, the miss as a count and a red day on the 14-day strip
  const health = daily.locator('[data-dj-daily="healthcheckall"]');
  await expect(health).toContainText('done today · 30 of 30 days');
  await expect(health.locator('[data-dj-missed]')).toHaveCount(0);
  await expect(health.locator('.dj-d.con')).toHaveCount(1);   // the concern day is done, with a mark
  const present = daily.locator('[data-dj-daily="roundpresence"]');
  await expect(present).toContainText('done today · 28 of 29 days');
  await expect(present.locator('[data-dday-away]')).toHaveText('1 not here');
  await expect(present.locator('[data-dj-missed]')).toHaveText('1 missed');
  await expect(present.locator('.dj-d.missed')).toHaveCount(1);
  await expect(present.locator('.dj-d.away')).toHaveCount(1);
  await expect(card.locator('[data-k="notes"] summary')).toContainText('Notes 1');   // the note stays under Notes
});

test('a six-year-old dog card shows one line per daily job, not one per day @regression @live', async ({ page, guard }) => {
  const card = await open(page, guard);
  const daily = card.locator('[data-k="daily"]');
  await expect(daily.locator('.dday-line')).toHaveCount(2);
  await expect(daily.locator('[data-dj-daily="roundpresence"]')).toContainText('done today · 29 of 30 days');
  await expect(daily.locator('[data-dj-daily="roundpresence"] [data-dj-missed]')).toHaveText('1 missed');
  await expect(daily.locator('[data-dj-daily="healthcheckall"]')).toContainText('done today · 30 of 30 days');
  await expect(daily.locator('[data-k="daily-notes"] li')).toHaveCount(1);
  await expect(daily.locator('[data-k="daily-notes"]')).toContainText('concern: sore paw');
  await expect(card).not.toContainText('included in the round');
  await expect(daily.locator('.dj-daily')).toHaveCount(2);   // one line per job, whatever the age of the dog
  await expect(daily.locator('.dj-strip .dj-d')).toHaveCount(28);   // and 14 days each, never one per day on file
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

// 2 Dec 2026: a blank every_days is an as needed job. One flea and worm treatment record showed a daily line
// "Flea, worm and tapeworm treatment today not yet · 1/1 last 30 days". Present (round.presence) has a blank every_days
// too and is daily.
test('an as needed job (blank every_days) shows one quiet line with its last date, never today or a count of 30; Present and an every 1 job are unchanged @regression @live', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2020-01-01,Breeding Female,entire', 'sub-x2,t,Dog B,Male,2020-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,effective_from,active,every_days', ['ct-p,t,round.presence,Present,dog,2020-01-01,true,',
    'ct-h,t,health_check_all,Health check,dog,2020-01-01,true,1', 'ct-par,t,parasites,"Flea, worm and tapeworm treatment",dog,2020-01-01,true,',
    'ct-sh,t,full_shave,Full shave,dog,2020-01-01,true,']));
  const rows = [];
  for (let i = 0; i < 40; i++) {
    const d = day(-i);
    rows.push(`p${i},t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,sub-x1|sub-x2,`);
    rows.push(`h${i},t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,sub-x1|sub-x2,`);
  }
  rows.push(`pa1,t,ct-par,,sub-x1,,,ok,${day(-3)}T10:00:00Z,,${day(-3)}T10:00:00Z,Staff C,,,typed,,,,,,,,`);
  rows.push(`sh1,t,ct-sh,,sub-x1,,,concern,${day(-4)}T10:00:00Z,matted coat,${day(-4)}T10:00:00Z,Staff C,,,typed,,,,,,,,`);
  put(w, 'BLD-check_log.csv', csv(LOG_H, rows));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc[data-dog="sub-x1"]');
  await expect(card).toBeVisible();
  const daily = card.locator('[data-k="daily"]');
  await expect(daily.locator('[data-dj-daily="roundpresence"]')).toContainText('done today · 30 of 30 days');
  await expect(daily.locator('[data-dj-daily="healthcheckall"]')).toContainText('done today · 30 of 30 days');
  await expect(daily.locator('.dj-daily')).toHaveCount(2);
  // an as-needed job with no group sits under Repeating, in Done (nothing owed), with no group label
  const rep = daily.locator('details.dj-rep');
  await expect(rep.locator(':scope > summary [data-dj-pill="n"]')).toHaveText('2');
  await expect(rep.locator(':scope > summary [data-dj-pill="ok"]')).toHaveText('up to date');
  await rep.locator(':scope > summary').click();
  const other = rep.locator('details.dj-rpart[data-dj-grp="repeat-done"]');
  await other.locator(':scope > summary').click();
  await expect(other.locator('[data-dj-glab]')).toHaveCount(0);
  const words = (iso) => page.evaluate((x) => BLDDogJobs.day(x, todayISO()), iso);
  const flea = other.locator('[data-ddue="parasites"]'), shave = other.locator('[data-ddue="full_shave"]');
  await expect(flea).toContainText('Flea, worm and tapeworm treatment');
  await expect(flea.locator('.dj-s')).toHaveText('as needed · last ' + await words(day(-3)));
  await expect(shave.locator('.dj-s')).toHaveText('as needed · last ' + await words(day(-4)));
  for (const l of [flea, shave]) {
    const t = await l.locator('.dj-s').textContent();
    expect(t).not.toMatch(/today|not yet|\/30|last 30 days|missed/);
    await expect(l.locator('.dday-miss')).toHaveCount(0);
  }
  expect(await daily.locator('details.dj-today, details.dj-rep').evaluateAll((els) => els.map((e) => e.getAttribute('data-dj-grp')))).toEqual(['today', 'repeat']);   // Repeating after the daily lines
  await expect(daily.locator('[data-k="daily-notes"]')).toContainText('Full shave · concern: matted coat');   // its concern is still a note
  await flea.locator('.dday-line').click();
  await expect(card.locator('[data-dday-cal]')).toHaveAttribute('data-dday-key', 'parasites');   // a tap opens its month
});
