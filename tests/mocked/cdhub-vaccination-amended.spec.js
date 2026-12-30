const fs = require('fs');
const path = require('path');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const { partsFor } = require('../support/lazy');
const Due = require('../../cdhub/staff/lib/due.js');
const Sop = require('../../cdhub/sop-records.js');
const Yearly = require('../../cdhub/yearly-print.js');
const Better = require('../../breed-better/hub-view.js');

const H = ['id', 'tenant_id', 'subject_id', 'event_kind', 'product', 'product_shorthand', 'diseases_covered', 'given_on', 'next_due_on_card', 'voided_on', 'corrects_id'];
const OLD = { id: 'v1', tenant_id: 't', subject_id: 'sub-a', event_kind: 'vaccination', product: 'Pretend old', product_shorthand: 'Pretend old', diseases_covered: 'rabies', given_on: '2025-09-10', next_due_on_card: '2026-09-01' };
const now = (o) => Object.assign({}, OLD, { id: 'v2', corrects_id: 'v1', product: 'Pretend new', product_shorthand: 'Pretend new' }, o);
const CASES = {
  'a later next due': { row: now({ next_due_on_card: '2027-08-01' }), last: '2025-09-10', card: ['1 vaccination', 'data-due="ok"'], print: 1 },
  'an earlier day given': { row: now({ given_on: '2025-09-05', next_due_on_card: '2027-08-01' }), last: '2025-09-05', card: ['1 vaccination', 'data-due="ok"'], print: 1 },
  'the newer one archived': { row: now({ next_due_on_card: '2027-08-01', voided_on: '2026-10-20' }), last: '', card: ['no vaccinations', ''], print: 1 }
};

function seed(w, rows) {
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,moved_in,moved_out', ['o1,t,sub-a,area-z,2024-01-01,']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from,every_days', ['cty-v,t,vaccination,Vaccination,dog,true,2024-01-01,365']));
  put(w, 'BLD-vaccination.csv', csv(H.join(','), rows.map((r) => H.map((k) => r[k] || '').join(','))));
}

for (const [name, x] of Object.entries(CASES)) {
  test(`an amended vaccination, ${name}: the card, the job list and every print follow the newer entry @regression`, async ({ page, guard }) => {
    await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
    const rows = [OLD, x.row];
    seed(guard.world, rows);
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

test('a browser still holding the older due.js: the hub opens, the card and the job list count every entry @regression', async ({ page, guard }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  seed(guard.world, [OLD, now({ next_due_on_card: '2027-08-01' })]);
  const file = path.join(__dirname, '../../cdhub/staff/lib/due.js'), full = fs.readFileSync(file, 'utf8');
  const older = full.replace(' standingRows: standingRows, vaxStanding: standingRows,', '').replace("if (table === 'vaccination') return standingRows(records.vaccination);", '');
  expect(full.length - older.length).toBeGreaterThan(100);
  let served = 0;
  await page.route(/\/staff\/lib\/due\.js/, (r) => { served++; return r.fulfill({ contentType: 'text/javascript', body: older }); });
  await HUBS.cdhub.open(page, guard);
  await partsFor(page, 'dogs');
  expect(served).toBeGreaterThan(0);
  expect(await page.evaluate(() => typeof BLDDue.standingRows)).toBe('undefined');
  await page.evaluate(() => go('dogs/sub-a'));
  await expect(page.locator('#rows article.dc details.vacc [data-k="vacc"]')).toContainText('2 vaccinations');
  expect(await page.evaluate(() => BLDJobsView.summary(jobsV()).find((r) => r.key === 'vaccination').last_done)).toBe('2025-09-10');
});

test('with the older due.js the prints and the scores read every entry, as before @regression', () => {
  const rows = [OLD, now({ next_due_on_card: '2027-08-01' })], T = { 'BLD-vaccination.csv': rows };
  const ctx = { tables: T, types: [], logs: [], dogs: [], areas: [], today: '2026-12-01', dogName: () => 'Dog A', areaName: () => '' };
  const choice = { period: 'month', year: 2025, month: 8, ids: ['vaccination'], today: '2026-12-01' };
  const dated = { from_date: '', to_date: '', date_field: 'given_on', evidence_source: 'BLD-vaccination' };
  const scored = Object.assign({
    'BLD-score_scheme.csv': [{ id: 's1', status: 'active', effective_from: '2026-01-01' }],
    'BLD-score_band.csv': [{ id: 'g', scheme_id: 's1', kind: 'gate', label: 'Gates', colour: 'red', sort_order: '1' }],
    'BLD-score_criterion.csv': [Object.assign({ id: 'c', scheme_id: 's1', band_id: 'g', label: 'Check', answer_field: 'product' }, dated)],
    'BLD-score_point.csv': [{ id: 'p', criterion_id: 'c', answer_match: 'any', gate_outcome: 'pass' }],
    'BLD-score_enrolment.csv': [{ id: 'e1', scheme_id: 's1', subject_id: 'sub-a' }],
    'BLD-subject.csv': [{ id: 'sub-a', name: 'Dog A' }]
  }, T);
  const read = () => {
    const c = Better.compute({ T: Object.assign({}, scored), today: '2026-12-01', esc: String }), r = c.results[0];
    return [c.error, r && r.gate_result, Better.evidenceItems({ T: scored, today: '2026-12-01' }, r).length,
      Sop.printPack(ctx, 'Vaccinations', { month: '2025-09' }).lines.length,
      (Yearly.build(choice, ctx).html.match(/Pretend (old|new)/g) || []).length > 1,
      /replaced by a newer entry/.test(Yearly.toCsv(choice, ctx))];
  };
  expect(read()).toEqual(['', 'pass', 1, 1, false, true]);
  const keep = Due.standingRows;
  try { delete Due.standingRows; expect(read()).toEqual(['', 'pass', 2, 2, true, false]); }
  finally { Due.standingRows = keep; }
});
