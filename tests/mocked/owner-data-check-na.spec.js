// Data checks: Not applicable per dog (the owner 17 Dec 2026: every missed item gets Complete and Not needed; Not needed never
// counts as missing; who and when are kept; nothing is deleted). Only per-dog checks (microchip, date of birth, placed in an
// area) offer it. A check_log row (data_check, item, outcome not_needed) marks it; Undo is a new row (outcome needed,
// note_for_id = the marker). Invented rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,note_for_id';

async function open(page, guard, logRows, answer, on = true) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,microchip', ['sub-a,t,Dog A,Female,2021-01-01,Breeding Female,entire,', 'sub-b,t,Dog B,Male,2021-01-01,Stud,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-a,Active', 's2,t,sub-b,Active']));
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', ['ar-a,t,Room A,A,1,10,u-m2,yes,,,']));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', ['o1,t,sub-a,ar-a,,,,Breeding Bitch,', 'o2,t,sub-b,ar-a,,,,Stud,']));
  put(w, 'BLD-check_log.csv', csv(LOG_H, logRows));
  await page.addInitScript(([url, on]) => {
    localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); localStorage.setItem('cdhub.google.saves', '1');
    if (on) window.NN_ON = true;   // the save script takes Not needed (1.5.89)
  }, [SINK, on]);
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(b)) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('today/nochip', false));
  return { sent, panel: page.locator('#tpanel') };
}
const saved = () => ({ ok: true, result: { status: 'saved', id: 'na-1', who: 'Owner', at: '2026-12-17T12:00:00Z' } });
const nochip = (page) => page.evaluate(() => { delete CD._cnt; return counts().nochip.map((d) => d.id); });

test('data checks: Not applicable takes a dog off the microchip list, with who, when and the note @regression @live', async ({ page, guard }) => {
  const { sent, panel } = await open(page, guard, [], saved);
  expect(await nochip(page)).toEqual(['sub-a', 'sub-b']);
  await panel.locator('tr[data-dog="sub-a"] [data-na-note]').fill('Exempt on vet advice');
  await test.step('live: Not applicable is saved and the dog leaves the missing list', async () => {
    await panel.locator('[data-na-mark="sub-a"]').click();
    await expect(page.locator('#tpanel [data-na-msg]')).toContainText('Not applicable: saved');
  });
  expect(sent[0]).toMatchObject({ table: 'check_log', action: 'add', fields: { check_type_id: 'data_check', subject_id: 'sub-a', item: 'microchip', outcome: 'not_needed', note: 'Exempt on vet advice' } });
  expect(await nochip(page)).toEqual(['sub-b']);
  await expect(page.locator('#tpanel [data-k="na-list"]')).toContainText('Not applicable (1)');
  await expect(page.locator('#tpanel [data-k="na-list"]')).toContainText('Owner');
});

test('data checks: a marker in the records keeps the dog off the list; Undo sends a correcting row and the dog is back @regression', async ({ page, guard }) => {
  const { sent, panel } = await open(page, guard, ['na-7,t,data_check,,sub-b,microchip,,not_needed,2026-12-10T09:00:00Z,,2026-12-10T09:00:00Z,Staff,,,,'], saved);
  expect(await nochip(page)).toEqual(['sub-a']);
  await panel.locator('[data-na-undo="na-7"]').click();
  await expect(page.locator('#tpanel [data-na-msg]')).toContainText('Undone');
  expect(sent[0].fields).toMatchObject({ check_type_id: 'data_check', subject_id: 'sub-b', item: 'microchip', outcome: 'needed', note_for_id: 'na-7' });
  expect(await nochip(page)).toEqual(['sub-a', 'sub-b']);
});

test('data checks: an Undo row in the records (outcome needed, note_for_id) puts the marked dog back on the list', async ({ page, guard }) => {
  await open(page, guard, ['na-7,t,data_check,,sub-b,microchip,,not_needed,2026-12-10T09:00:00Z,,2026-12-10T09:00:00Z,Staff,,,,',
    'na-8,t,data_check,,sub-b,microchip,,needed,2026-12-11T09:00:00Z,,2026-12-11T09:00:00Z,Owner,,,,na-7'], saved);
  expect(await nochip(page)).toEqual(['sub-a', 'sub-b']);
});

test('data checks: Not applicable waiting for approval or refused leaves the list as it was and says so @regression', async ({ page, guard }) => {
  let n = 0;
  const { panel } = await open(page, guard, [], () => (n++ ? { ok: false, code: 'VALIDATION', message: 'Pretend refusal' } : { ok: true, result: { status: 'queued', id: 'na-q' } }));
  await panel.locator('[data-na-mark="sub-a"]').click();
  await expect(panel.locator('[data-na-msg]')).toHaveText('Sent, waiting for approval');
  expect(await nochip(page)).toEqual(['sub-a', 'sub-b']);
  await panel.locator('[data-na-mark="sub-a"]').click();
  await expect(panel.locator('[data-na-msg]')).toHaveText('Not saved: Pretend refusal');
  expect(await nochip(page)).toEqual(['sub-a', 'sub-b']);
});

test('data checks: before the save script takes Not needed there is no Not applicable button', async ({ page, guard }) => {
  const { panel } = await open(page, guard, [], saved, false);
  await expect(panel.locator('tr[data-dog="sub-a"]')).toHaveCount(1);
  await expect(panel.locator('[data-na-mark]')).toHaveCount(0);
});
