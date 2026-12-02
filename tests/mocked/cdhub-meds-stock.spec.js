// Medicine stock and batches on the dog card (owner 1 Dec 2026; medicines build PR 4). A batch received is one row; what is
// left is worked out from the doses that name it; a batch turns orange within 60 days of its use-by and red once past it;
// a dose from a batch past its use-by is refused (owner decision c). Closing a batch is a new row with a reason.
// Invented dogs and rows only; pretend save script; clock fixed at 09:30 UK on 1 Dec 2026.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const BATCH_HEAD = 'id,tenant_id,product,batch,use_by,quantity,unit,received_on,supplier,note,corrects_id,change_reason,end_reason,set_by,set_at';
const BATCHES = [
  'mbt-1,t,Pretend tablet,PT-1,2027-06-30,30,tablets,2026-11-01,Supplier 1,,,,,Staff A,2026-11-01T10:00:00Z',
  'mbt-2,t,Pretend drops,PD-1,2026-12-20,2,bottles,2026-11-01,Supplier 1,,,,,Staff A,2026-11-01T10:00:00Z',
  'mbt-3,t,Pretend tablet,PT-0,2026-11-15,20,tablets,2026-09-01,Supplier 1,,,,,Staff A,2026-09-01T10:00:00Z',
  'mbt-4,t,Other paste,OP-1,2027-03-01,5,tubes,2026-11-01,Supplier 2,,,,,Staff A,2026-11-01T10:00:00Z'
];
const DOSES = [
  'd1,t,sub-x1,2026-11-28,Pretend tablet,1 tablet,Oral,PT-1,2027-06-30,Staff A',
  'd2,t,sub-x1,2026-11-29,Pretend tablet,1 tablet,Oral,PT-1,2027-06-30,Staff A',
  'd3,t,sub-x1,2026-11-30,Pretend drops,1 drop,Topical,PD-1,2026-12-20,Staff A'
];

async function open(page, guard) {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-med_batch.csv', csv(BATCH_HEAD, BATCHES));
  put(guard.world, 'BLD-dispense.csv', csv('id,tenant_id,subject_id,given_on,product,dose_volume,route,batch,batch_use_by,given_by', DOSES));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  const st = { bodies: [] };
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    st.bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: (b.table === 'med_batch' ? 'mbt-new' : 'dsp-new') + st.bodies.length } }) });
  });
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await card.locator('details.meds > summary').click();
  return { st, meds: card.locator('details.meds') };
}

test('stock lists the batches of the medicines this dog has with what is left and use-by warnings; other stock is under Show all @regression @live', async ({ page, guard }) => {
  const { meds } = await open(page, guard);
  const stock = meds.locator('[data-k="med-stock"]');
  const b = (id) => stock.locator(`[data-k="med-batch"][data-batch="${id}"]`).first();
  await expect(b('mbt-1').locator('[data-k="med-left"]')).toContainText('28 of 30 tablets left');
  await expect(b('mbt-1')).toHaveAttribute('data-st', 'ok');
  await expect(b('mbt-2')).toHaveAttribute('data-st', 'soon');          // use by 20 Dec: within 60 days
  await expect(b('mbt-2').locator('[data-k="med-left"]')).toContainText('1 of 2 bottles left');
  await expect(b('mbt-3')).toHaveAttribute('data-st', 'expired');
  await expect(b('mbt-3')).toContainText('Past use-by');
  await expect(stock.locator('[data-k="med-stock-warn"]')).toContainText('2 near or past use-by');
  await expect(stock.locator('> [data-k="med-batch"][data-batch="mbt-4"]')).toHaveCount(0);   // not this dog's medicine
  await stock.locator('[data-k="med-stock-all"] summary').click();
  await expect(stock.locator('[data-k="med-stock-all"] [data-batch="mbt-4"]')).toBeVisible();
});

test('a dose from a batch past its use-by is refused; Batch received saves one row; Close batch needs a reason @regression @live', async ({ page, guard }) => {
  const { st, meds } = await open(page, guard);
  const f = meds.locator('form.med-form');
  await f.locator('input[name=product]').fill('Pretend tablet');
  await f.locator('input[name=batch]').fill('PT-0');
  await f.locator('input[name=batch]').dispatchEvent('change');
  await expect(f.locator('input[name=use_by]')).toHaveValue('2026-11-15');   // filled from the stock list
  await f.locator('button[type=submit]').click();
  await expect(f.locator('[data-med-msg]')).toContainText('past its use-by');
  expect(st.bodies.length).toBe(0);

  await meds.getByRole('button', { name: '+ Batch received' }).click();
  const bf = meds.locator('form.med-batchform');
  await bf.locator('input[name=product]').fill('Pretend tablet');
  await bf.locator('input[name=batch]').fill('PT-2');
  await bf.locator('input[name=use_by]').fill('2027-09-30');
  await bf.locator('input[name=qty]').fill('60');
  await bf.locator('input[name=unit]').fill('tablets');
  await bf.getByRole('button', { name: 'Save batch' }).click();
  await expect.poll(() => st.bodies.length).toBe(1);
  expect(st.bodies[0].table).toBe('med_batch');
  expect(st.bodies[0].fields).toMatchObject({ product: 'Pretend tablet', batch: 'PT-2', use_by: '2027-09-30', quantity: '60', unit: 'tablets', received_on: '2026-12-01' });
  await expect(meds.locator('[data-k="med-batch"][data-batch="mbt-new1"]').first()).toContainText('60 of 60 tablets left');

  const row = meds.locator('[data-k="med-stock"] > [data-k="med-batch"][data-batch="mbt-3"]');
  await row.getByRole('button', { name: 'Close batch' }).click();
  const cf = row.locator('form.med-bend');
  await cf.getByRole('button', { name: 'Close batch' }).click();
  expect(st.bodies.length).toBe(1);
  await cf.locator('select[name=why]').selectOption('Thrown away: past use-by');
  await cf.getByRole('button', { name: 'Close batch' }).click();
  await expect.poll(() => st.bodies.length).toBe(2);
  expect(st.bodies[1].fields).toMatchObject({ corrects_id: 'mbt-3', end_reason: 'Thrown away: past use-by', batch: 'PT-0' });
  await expect(meds.locator('[data-batch="mbt-3"]')).toHaveCount(0);
});
