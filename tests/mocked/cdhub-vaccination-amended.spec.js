const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const { partsFor } = require('../support/lazy');
const Due = require('../../cdhub/staff/lib/due.js');
const Sop = require('../../cdhub/sop-records.js');
const Yearly = require('../../cdhub/yearly-print.js');

const H = ['id', 'tenant_id', 'subject_id', 'event_kind', 'product', 'product_shorthand', 'diseases_covered', 'given_on', 'next_due_on_card', 'voided_on', 'corrects_id'];
const OLD = { id: 'v1', tenant_id: 't', subject_id: 'sub-a', event_kind: 'vaccination', product: 'Pretend old', product_shorthand: 'Pretend old', diseases_covered: 'rabies', given_on: '2025-09-10', next_due_on_card: '2026-09-01' };
const now = (o) => Object.assign({}, OLD, { id: 'v2', corrects_id: 'v1', product: 'Pretend new', product_shorthand: 'Pretend new' }, o);
const CASES = {
  'a later next due': { row: now({ next_due_on_card: '2027-08-01' }), last: '2025-09-10', card: ['1 vaccination', 'data-due="ok"'], print: 1 },
  'an earlier day given': { row: now({ given_on: '2025-09-05', next_due_on_card: '2027-08-01' }), last: '2025-09-05', card: ['1 vaccination', 'data-due="ok"'], print: 1 },
  'the newer one archived': { row: now({ next_due_on_card: '2027-08-01', voided_on: '2026-10-20' }), last: '', card: ['no vaccinations', ''], print: 1 }
};

for (const [name, x] of Object.entries(CASES)) {
  test(`an amended vaccination, ${name}: the card, the job list and every print follow the newer entry @regression`, async ({ page, guard }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
    const w = guard.world, rows = [OLD, x.row];
    put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire']));
    put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active']));
    put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,moved_in,moved_out', ['o1,t,sub-a,area-z,2024-01-01,']));
    put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days', ['cty-v,t,vaccination,Vaccination,dog,true,2024-01-01,365']));
    put(w, 'BLD-vaccination.csv', csv(H.join(','), rows.map((r) => H.map((k) => r[k] || '').join(','))));
    await HUBS.cdhub.open(page, guard);
    await partsFor(page, 'dogs');
    await page.evaluate(() => go('dogs/sub-a'));
    const label = page.locator('#rows article.dc details.vacc [data-k="vacc"]');
    await expect(label).toContainText(x.card[0]);
    expect(await label.innerHTML()).toContain(x.card[1]);
    expect(await label.innerHTML()).not.toContain('data-due="late"');
    const got = await page.evaluate(() => [ddueAll(CD.dogs.find((d) => d.id === 'sub-a')).find((y) => y.type_key === 'vaccination').last_done || '', BLDJobsView.summary(jobsV()).find((r) => r.key === 'vaccination').last_done || '']);
    expect(got).toEqual([x.last, x.last]);

    const ctx = { tables: { 'BLD-vaccination.csv': rows }, types: [], logs: [], dogs: [], areas: [], today: '2026-12-01', dogName: () => 'Dog A', areaName: () => '' };
    const choice = { period: 'month', year: 2025, month: 8, ids: ['vaccination'], today: '2026-12-01' };
    const html = Yearly.build(choice, ctx).html;
    expect(html).toContain('Pretend new');
    expect(html).not.toContain('Pretend old');
    const lines = Yearly.toCsv(choice, ctx).split('\r\n').filter((l) => /Pretend/.test(l));
    expect(lines.length).toBe(2);
    expect(lines.filter((l) => /replaced by a newer entry/.test(l)).map((l) => /Pretend old/.test(l))).toEqual([true]);
    expect(Sop.printPack(ctx, 'Vaccinations', { month: '2025-09' }).lines.map((l) => l.date)).toEqual([x.row.given_on]);
  });
}

test('an entry that names itself as corrected still stands; only an entry another one names is left out @regression', () => {
  const ids = (rows) => Due.standingRows(rows).map((r) => r.id);
  expect(ids([{ id: 'a', corrects_id: 'a' }, { id: 'b' }])).toEqual(['a', 'b']);
  expect(ids([{ id: 'a' }, { id: 'b', corrects_id: 'a' }, { id: 'c', corrects_id: 'b' }])).toEqual(['c']);
  expect(ids([{ id: 'a' }, { id: 'b', corrects_id: 'gone' }, null])).toEqual(['a', 'b']);
  expect(ids(undefined)).toEqual([]);
});
