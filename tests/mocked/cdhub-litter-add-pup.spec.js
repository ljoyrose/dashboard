// Litters: Add pup on the litter card (30 Nov 2026, no dead ends). The form sends the save script's subject_create with
// this litter as the birth litter. A refused save keeps what was typed and marks the field; a saved pup shows in the
// pup list at once and opens its dog card. Invented dogs and rows only. The save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status,species,breed,birth_litter_id', [
  'sub-a1,t,Dog A,Female,2021-01-01,Adult,entire,dog,Sample Breed,',
  'sub-a2,t,Dog B,Male,2021-01-01,Adult,entire,dog,Sample Breed,',
  'sub-a3,t,Dog C,Female,2026-10-01,Pup,entire,dog,Sample Breed,lit-a1']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-a1,Active', 's2,t,sub-a2,Active', 's3,t,sub-a3,Active']);
const LITTER = csv('id,tenant_id,dam_subject_id,sire_subject_id,born_on,notes', ['lit-a1,t,sub-a1,sub-a2,2026-10-01,']);

test('Add pup on a litter card: a refused save keeps what was typed; a saved pup is listed and opens its card @regression @live', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-litter.csv', LITTER);
  await HUBS.cdhub.open(page, guard);
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    bodies.push(b);
    const body = bodies.length === 1
      ? { ok: false, code: 'INVALID', message: 'Please check the highlighted fields.', fields: { sex: 'Pick Female or Male.' } }
      : { ok: true, result: { status: 'saved', id: 'sub-new1' } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('litters/lit-a1'));
  const card = page.locator('section.litcard[data-litter="lit-a1"]');
  await expect(card.locator('h4')).toHaveText('Pups (1)');
  const add = card.locator('details[data-lit-add="lit-a1"]');
  await add.locator('summary').click();
  // the date of birth starts as the litter's, and the kind as the one pups already use
  await expect(add.locator('[data-f="dob"]')).toHaveValue('2026-10-01');
  await expect(add.locator('[data-f="kind"]')).toHaveValue('Pup');
  // no name: says so and sends nothing
  await add.getByRole('button', { name: 'Save pup' }).click();
  await expect(add.locator('[data-lit-add-msg]')).toContainText('Not saved: the pup needs a name.');
  expect(bodies).toHaveLength(0);
  await add.locator('[data-f="name"]').fill('Dog D');
  await add.getByRole('button', { name: 'Save pup' }).click();
  await expect(add.locator('[data-lit-add-msg]')).toContainText('Not saved: Pick Female or Male.');
  await expect(add.locator('[data-f="name"]')).toHaveValue('Dog D');
  await expect(add.locator('[data-f="sex"]')).toHaveAttribute('aria-invalid', 'true');
  expect(bodies[0].action).toBe('subject_create');
  expect(bodies[0].fields).toMatchObject({ name: 'Dog D', kind: 'Pup', dob: '2026-10-01', species: 'dog', birth_litter_id: 'lit-a1' });
  await add.locator('[data-f="sex"]').selectOption('Male');
  await add.getByRole('button', { name: 'Save pup' }).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1].fields).toMatchObject({ name: 'Dog D', sex: 'Male', birth_litter_id: 'lit-a1' });
  const again = page.locator('section.litcard[data-litter="lit-a1"]');
  await expect(again.locator('h4')).toHaveText('Pups (2)');
  await expect(again.locator('[data-lit-add-msg]')).toContainText('Dog D added');
  await expect(again.locator('[data-lit-add-msg] [data-saved="good"]')).toBeVisible();
  await again.locator('a[data-lit-pup="sub-new1"]').click();
  await expect(page.locator('article.dc[data-dog="sub-new1"] a[data-birth-litter="lit-a1"]')).toContainText('Born in:');
});

test('Add pup controls are at least 44 px tall at phone width', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-litter.csv', LITTER);
  await page.setViewportSize({ width: 375, height: 800 });
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('litters/lit-a1'));
  const add = page.locator('details[data-lit-add="lit-a1"]');
  await add.locator('summary').click();
  for (const sel of ['summary', '[data-f="name"]', '[data-f="sex"]', '[data-f="kind"]', '[data-f="dob"]', 'button']) {
    const box = await add.locator(sel).first().boundingBox();
    expect(box.height, sel).toBeGreaterThanOrEqual(44);
  }
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(over).toBe(false);
});
