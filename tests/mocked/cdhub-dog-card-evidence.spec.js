// Dog card job lines, job evidence photos (4 Dec 2026, the owner: grooming jobs take photos as evidence; driven only by the
// check_type evidence column). A line whose job says evidence = optional or required shows "+ Photo" beside its Done, with
// each dog's own photo list. Required: Done waits for one, and says so at the button. After the save each photo is kept and
// joined to the saved row as evidence; the words show at the button. Invented dogs and rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');
test.beforeEach(async ({ page }) => { await require('../support/dog-photo-world').statusNoVersion(page); });   // 19 Dec 2026: the photo outbox asks ?status

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const pic = (n) => ({ name: 'pretend-' + n + '.png', mimeType: 'image/png', buffer: PNG });
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,evidence';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

async function open(page, guard) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-e1,t,Dog A,Female,2020-01-01,Breeding Female,entire', 'sub-e2,t,Dog B,Male,2020-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-e1,Active', 's2,t,sub-e2,Active']));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-g,t,pretend_groom,Pretend groom,dog,2020-01-01,true,56,optional',
    'ct-e,t,pretend_ears,Pretend ears,dog,2020-01-01,true,28,required',
    'ct-n,t,pretend_nails,Pretend nails,dog,2020-01-01,true,28,'
  ]));
  put(w, 'BLD-check_log.csv', csv(LOG_H, []));
  const sent = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
    const one = (x) => ({ request_id: x.request_id, ok: true, result: x.action === 'file_add' ? { id: 'file-' + sent.length } : x.action === 'link_add' ? { id: 'lnk-' + sent.length } : { status: 'saved', id: 'chk-' + sent.length, at: new Date().toISOString() } });
    const body = b.action === 'add_many' ? { ok: true, result: { items: b.items.map(one) } } : one(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  return sent;
}
async function card(page, id) {
  await page.evaluate((d) => go('dogs/' + d), id);
  const c = page.locator('#rows article.dc[data-dog="' + id + '"]');
  await expect(c).toBeVisible();
  const rep = c.locator('details.dj-rep');   // repeating jobs start closed; opened here to reach their rows
  if (await rep.count() && !(await rep.evaluate((d) => d.open))) {
    await rep.locator(':scope > summary').click();
    await expect(rep).toHaveAttribute('open', '');
  }
  return c;
}
const flat = (sent) => sent.flatMap((b) => (b.action === 'add_many' ? b.items : [b]));

test('Dog card: an optional job line takes several photos beside Done, each joined to the saved row; a job with no setting shows none @regression @live', async ({ page, guard }) => {
  const sent = await open(page, guard);
  const c = await card(page, 'sub-e1');
  const line = c.locator('[data-ddue="pretend_groom"]');
  await expect(c.locator('[data-ddue="pretend_nails"] [data-ev-pick]')).toHaveCount(0);
  await line.locator('[data-ev-file]').setInputFiles([pic(1), pic(2), pic(3)]);
  await expect(line.locator('.ev-th img')).toHaveCount(3);
  await line.locator('[data-ev-rm]').nth(1).click();
  await expect(line.locator('[data-ev-say]')).toHaveText('2 photos');
  await line.getByRole('button', { name: 'Done: Pretend groom' }).click();
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(2);
  const save = flat(sent).find((x) => x.table === 'check_log');
  expect(save.fields).toMatchObject({ check_type_id: 'ct-g', subject_id: 'sub-e1' });
  const ids = new Set(flat(sent).filter((x) => x.action === 'link_add').map((x) => x.fields.from_id));
  expect(ids.size).toBe(1);
  flat(sent).filter((x) => x.action === 'link_add').forEach((x) => expect(x.fields).toMatchObject({ from_table: 'check_log', role: 'evidence', to_table: 'files' }));
  await expect(c.locator('[data-ddue-rmsg]')).toContainText('2 photos on their way');   // the words at the button
});

test('Dog card: a required job line will not save Done without a photo and says so at the button; each dog keeps its own photos @regression', async ({ page, guard }) => {
  const sent = await open(page, guard);
  let c = await card(page, 'sub-e1');
  const line = () => c.locator('[data-ddue="pretend_ears"]');
  await expect(line().locator('[data-ev-say]')).toHaveText('A photo is needed for Done');
  await line().getByRole('button', { name: 'Done: Pretend ears' }).click();
  await expect(line().locator('[data-ddue-rmsg]')).toHaveText('Add a photo first: this job needs one. Nothing was sent.');
  expect(sent).toHaveLength(0);
  await line().locator('[data-ev-file]').setInputFiles([pic(1)]);
  c = await card(page, 'sub-e2');                                                        // another dog: its own, empty list
  await expect(line().locator('.ev-th img')).toHaveCount(0);
  c = await card(page, 'sub-e1');
  await expect(line().locator('.ev-th img')).toHaveCount(1);
  await line().getByRole('button', { name: 'Done: Pretend ears' }).click();
  await expect.poll(() => flat(sent).filter((x) => x.action === 'link_add').length).toBe(1);
});
