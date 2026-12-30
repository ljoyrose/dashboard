const fs = require('fs');
const path = require('path');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');

const older = (file, gone) => {
  const src = fs.readFileSync(path.join(__dirname, '../../cdhub', file), 'utf8'), out = gone.reduce((s, k) => s.replace(new RegExp('\\b' + k + ': ' + k + ',\\s?'), ''), src);
  expect(out.length).toBeLessThan(src.length);
  return out;
};
const open = async (page, guard, file, gone) => {
  await page.clock.setFixedTime(new Date('2026-11-24T09:30:00Z'));
  const w = guard.world, job = (id, day, outcome, fixes) => [id, 't', 'cty-m', 'sub-a', 'Pretend Tablet', '1 tablet', outcome, day + 'T09:00:00Z', day + 'T09:00:00Z', 'Pretend Person', 'tapped', fixes || '', ''].join(',');
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active']));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,asks_item,active,effective_from,every_days', ['cty-m,t,medicine,Medicine,dog,true,true,2024-01-01,30']));
  put(w, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,subject_id,item,amount,outcome,happened_at,taken_at,taken_by,how_recorded,corrects_id,note', [job('j1', '2026-11-03', 'ok'), job('j2', '2026-11-12', 'ok'), job('j3', '2026-11-20', 'not_done')]));
  await page.route('**/cdhub/' + file, (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: older(file, gone) }));
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
};

test('with an older copy of the medicine rows file in the browser the hub opens, and the card and the register list what was given @regression', async ({ page, guard }) => {
  await open(page, guard, 'meds-rows.js', ['doseOf', 'doseWord', 'carriedBy']);
  expect(await page.evaluate(() => [typeof BLDMedRows.doseKey, typeof BLDMedRows.doseOf])).toEqual(['function', 'undefined']);
  expect(await page.evaluate(() => CD.dogs.find((d) => d.id === 'sub-a').treats.map((t) => t.on))).toEqual(['2026-11-12', '2026-11-03']);
  const lines = await page.evaluate(() => medsLib().then((R) => R.printed(R.build(R.combine([], T['BLD-check_log.csv'], T['BLD-check_type.csv'], '2026-11-24', []), { month: '2026-11', dog: () => ({ name: 'A' }), named: (x) => x })).map((l) => l.date)));
  expect(lines).toEqual(['2026-11-03', '2026-11-12']);
});

test('with an older copy of the register file in the browser the register still opens @regression', async ({ page, guard }) => {
  await open(page, guard, 'meds-register.js', ['printed']);
  const seen = await page.evaluate(() => medsLib().then((R) => { const x = { lines: R.build(R.combine([], T['BLD-check_log.csv'], T['BLD-check_type.csv'], '2026-11-24', []), { month: '2026-11', dog: () => ({ name: 'A' }), named: (n) => n }) }; return [typeof R.printed, medsListHtml(R, x).match(/data-meds-line=/g).length, ypCtx(R).meds('2026-11').lines.length]; }));
  expect(seen).toEqual(['undefined', 3, 3]);
});

test('with an older copy of the register file in the browser Print still opens the register @regression', async ({ page, guard }) => {
  await open(page, guard, 'meds-register.js', ['printed']);
  const said = await page.evaluate(async () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="zz"><select id="medsPeriod"><option value="month">m</option></select><select id="medsMonth"></select><button id="medsPrint"></button><button id="medsCsv"></button><span id="medsMsg"></span></div>');
    window.open = () => ({}); await medsLib(); bindMeds(); await new Promise((r) => setTimeout(r, 200));
    document.getElementById('medsMonth').innerHTML = '<option value="2026-11">Nov</option>'; document.getElementById('medsPrint').click();
    return document.getElementById('medsMsg').textContent;
  });
  expect(said).toBe('Opened 3 entries to print.');
});
