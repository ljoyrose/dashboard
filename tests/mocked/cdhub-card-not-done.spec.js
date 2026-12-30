const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const DOGS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'k', 'l', 'm', 'n'];
const job = (id, dog, day, o) => [id, 't', o && o.type || 'cty-m', 'sub-' + dog, (o && o.item) || 'Pretend Tablet', (o && o.amount) || '1 tablet', (o && o.outcome) || 'ok', day + 'T09:00:00Z', day + 'T09:00:00Z', 'Pretend Person', 'tapped', (o && o.fixes) || '', (o && o.note) || ''].join(',');
const LOGS = [
  job('a1', 'a', '2026-11-03'), job('a2', 'a', '2026-11-20', { outcome: 'not_done', note: 'spat it out' }),
  job('b1', 'b', '2026-11-03'), job('b2', 'b', '2026-11-20'), job('b3', 'b', '2026-11-20', { outcome: 'not_done', fixes: 'b2' }),
  job('c1', 'c', '2026-11-20', { outcome: 'not_done' }), job('c2', 'c', '2026-11-20', { fixes: 'c1' }),
  job('d1', 'd', '2026-11-03'), job('d2', 'd', '2026-11-20', { outcome: 'part_done' }),
  job('e1', 'e', '2026-11-20', { outcome: 'part_done' }),
  job('f1', 'f', '2026-11-20', { outcome: 'concern' }),
  job('g1', 'g', '2026-11-20'), job('g2', 'g', '2026-11-12', { fixes: 'g1' }),
  job('h1', 'h', '2026-11-12', { amount: '1 tablet' }), job('h2', 'h', '2026-11-12', { amount: '2 tablets', fixes: 'h1' }),
  job('i1', 'i', '2026-11-20', { outcome: 'not_done' }),
  job('k0', 'k', '2026-11-03'), job('k1', 'k', '2026-11-20', { outcome: 'part_done' }), job('k2', 'k', '2026-11-20'),
  job('l1', 'l', '2026-11-20'), job('l2', 'l', '2026-11-20', { outcome: 'part_done' }),
  job('m1', 'm', '2026-11-20', { outcome: 'part_done' }), job('m2', 'm', '2026-11-20', { outcome: 'part_done' }),
  job('n1', 'n', '2026-11-20', { outcome: 'part_done' })
];
const world = (w, logs) => {
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', DOGS.map((d) => 'sub-' + d + ',t,Dog ' + d.toUpperCase() + ',Female,2021-01-01,Breeding Female,entire')));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', DOGS.map((d) => 's' + d + ',t,sub-' + d + ',Active')));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,moved_in,moved_out', DOGS.map((d) => 'o' + d + ',t,sub-' + d + ',area-z,2024-01-01,')));
  put(w, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,given_by', ['n0,t,sub-n,2026-11-20,Pretend Tablet,1 tablet,Pretend Person']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,asks_item,active,effective_from,every_days', ['cty-m,t,medicine,Medicine,dog,true,true,2024-01-01,30']));
  put(w, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,subject_id,item,amount,outcome,happened_at,taken_at,taken_by,how_recorded,corrects_id,note', logs));
};
const open = async (page, guard, logs) => {
  await page.clock.setFixedTime(new Date('2026-11-24T09:30:00Z'));
  world(guard.world, logs);
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
  await page.evaluate(() => { go('dogs'); if (!document.getElementById('wpanel')) { const w = document.createElement('div'); w.id = 'wpanel'; document.body.appendChild(w); } });
};
const card = async (page, dog) => {
  await page.evaluate((id) => go('dogs/' + id), 'sub-' + dog);
  await expect(page.locator('#rows article.dc[data-dog="sub-' + dog + '"] [data-k="meds"]')).toHaveCount(1);
  return page.evaluate((id) => {
  const d = CD.dogs.find((x) => x.id === id), b = document.createElement('div'), t = (e) => (e ? e.textContent.replace(/\s+/g, ' ').trim() : '');
  b.innerHTML = medsBody(d); showTreats(id);
  return { top: t(document.querySelector('#rows article.dc[data-dog="' + id + '"] [data-k="meds"]')), sum: t(b.querySelector('[data-k="med-sum"]')), recent: t(b.querySelector('[data-k="med-recent"]')),
    list: [...b.querySelectorAll('.med-months .med-dose')].map((x) => t(x.querySelector('.dcs-row'))), table: [...document.querySelectorAll('#wpanel tbody tr')].map((r) => [...r.cells].slice(0, 3).map(t).join(' ')) };
  }, 'sub-' + dog);
};

test('animal card: a medicine marked not done is never shown or counted as given, also when it corrects a given one @regression', async ({ page, guard }) => {
  await open(page, guard, LOGS);
  for (const dog of ['a', 'b']) expect(await card(page, dog), dog).toEqual({ top: '1 medication \u00b7 last 3 Nov 2026', sum: 'Last given 3 Nov 2026 \u00b7 1 this month', recent: 'Last 30 daysPretend Tablet1 tabletlast 3 Nov 2026',
    list: ['3 Nov 2026Pretend Tablet1 tabletPretend Person'], table: ['3 Nov 2026 Pretend Tablet 1 tablet'] });
  expect(await card(page, 'i')).toEqual({ top: 'no medications', sum: 'Nothing given yet', recent: '', list: [], table: [] });
  expect((await card(page, 'c')).sum).toBe('Last given 20 Nov 2026 \u00b7 1 this month');
});

test('animal card: a part-done medicine is listed with its words and counted, but is not the last given; a concern is given, with its word @regression', async ({ page, guard }) => {
  await open(page, guard, LOGS);
  const d = await card(page, 'd');
  expect(d.top).toBe('2 medications \u00b7 last 3 Nov 2026');
  expect(d.sum).toBe('Last given 3 Nov 2026 \u00b7 2 this month');
  expect(d.recent).toBe('Last 30 daysPretend Tablet1 tabletlast 3 Nov 2026');
  expect(d.list).toEqual(['20 Nov 2026Pretend Tablet1 tablet, part donePretend Person', '3 Nov 2026Pretend Tablet1 tabletPretend Person']);
  expect(d.table[0]).toBe('20 Nov 2026 Pretend Tablet 1 tablet, part done');
  const e = await card(page, 'e');
  expect(e.top).toBe('1 medication');
  expect(e.sum).toBe('1 this month');
  expect(e.recent).toBe('Last 30 daysPretend Tablet1 tablet, part done20 Nov 2026');
  const f = await card(page, 'f');
  expect(f.sum).toBe('Last given 20 Nov 2026 \u00b7 1 this month');
  expect(f.list).toEqual(['20 Nov 2026Pretend Tablet1 tablet, concernPretend Person']);
});

const once = async (page) => {
  expect((await card(page, 'g')).sum).toBe('Last given 12 Nov 2026 \u00b7 1 this month');
  expect((await card(page, 'g')).list).toEqual(['12 Nov 2026Pretend Tablet1 tabletPretend Person']);
  expect((await card(page, 'h')).list).toEqual(['12 Nov 2026Pretend Tablet2 tabletsPretend Person']);
};
test('animal card: a corrected medicine shows once, on its corrected date and with its corrected amount @regression', async ({ page, guard }) => { await open(page, guard, LOGS); await once(page); });
test('animal card: the same when the correction stands above the old row @regression', async ({ page, guard }) => { await open(page, guard, LOGS.slice().reverse()); await once(page); });

const sameDay = async (page) => {
  for (const dog of ['k', 'l', 'n']) {
    const c = await card(page, dog), day = c.list.filter((x) => x.startsWith('20 Nov 2026')).map((x) => x.replace('Pretend Person', '').replace('20 Nov 2026Pretend Tablet', '')).sort();
    expect(day, dog).toEqual(['1 tablet', '1 tablet, part done']);
    expect(c.sum, dog).toBe('Last given 20 Nov 2026 \u00b7 ' + (dog === 'k' ? 3 : 2) + ' this month');
    expect(c.recent, dog).toBe('Last 30 daysPretend Tablet1 tabletlast 20 Nov 2026');
  }
  const m = await card(page, 'm');
  expect(m.list).toHaveLength(2);
  expect(m.sum).toBe('2 this month');
};
test('animal card: a full dose and a part dose of the same day both show, and the full one is the last given @regression', async ({ page, guard }) => { await open(page, guard, LOGS); await sameDay(page); });
test('animal card: full and part doses of the same day, with the rows in the other order @regression', async ({ page, guard }) => { await open(page, guard, LOGS.slice().reverse()); await sameDay(page); });

test('animal card: the job stays due by its last full dose, before and after @regression', async ({ page, guard }) => {
  await open(page, guard, LOGS);
  const due = await page.evaluate(() => { const v = jobsV(); return ['a', 'b', 'd', 'g'].map((x) => { const j = BLDDue.forTarget(v.types, v.logs, { subject_id: 'sub-' + x, everyDog: true }, v.today, [], {}).filter((y) => y.type_key === 'medicine')[0]; return j && j.last_done; }); });
  expect(due).toEqual(['2026-11-03', '2026-11-03', '2026-11-03', '2026-11-12']);
});
