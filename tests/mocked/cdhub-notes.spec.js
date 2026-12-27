// Notes on a dog card and a litter card (the owner said yes 1 Dec 2026). A note is an ordinary check_log row against the
// owner's check_type row dog_note / litter_note. No row: the box says notes are not set up and sends nothing. A refused
// save keeps what was typed; a saved note shows in the list at once. Invented dogs and rows only. The save script is pretend.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status,species,breed,birth_litter_id', [
  'sub-a1,t,Dog A,Female,2021-01-01,Adult,entire,dog,Sample Breed,',
  'sub-a2,t,Dog B,Male,2021-01-01,Adult,entire,dog,Sample Breed,']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-a1,Active', 's2,t,sub-a2,Active']);
const LITTER = csv('id,tenant_id,dam_subject_id,sire_subject_id,born_on,notes', ['lit-a1,t,sub-a1,sub-a2,2026-10-01,']);
const TYPES = csv('id,tenant_id,type_key,label,target,active,effective_from,every_days', [
  'cty-dn,t,dog_note,Dog note,dog,true,2026-01-01,',
  'cty-ln,t,litter_note,Litter note,litter,true,2026-01-01,']);
const LOG = csv('id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id', [
  'clg-1,t,cty-dn,,sub-a1,,,recorded,2026-11-20T09:00:00Z,Ate well after the move,2026-11-20T09:00:00Z,Staff,,,typed,,']);

async function sink(page) {
  const bodies = [];
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}');
    bodies.push(b);
    const body = bodies.length === 1
      ? { ok: false, code: 'INVALID', message: 'Some details need fixing before this can be saved.', fields: { note: 'Pretend refusal.' } }
      : { ok: true, result: { status: 'saved', id: 'clg-new' + bodies.length } };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  return bodies;
}

test('a dog note and a litter note save from their cards; a refused save keeps the words @regression @live', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-litter.csv', LITTER);
  put(w, 'BLD-check_type.csv', TYPES);
  put(w, 'BLD-check_log.csv', LOG);
  await HUBS.cdhub.open(page, guard);
  const bodies = await sink(page);
  await page.evaluate(() => go('dogs/sub-a1'));
  const notes = page.locator('article.dc[data-dog="sub-a1"] details[data-note-for="dog:sub-a1"]');
  await notes.locator('summary').click();
  await expect(notes.locator('[data-note-list] li')).toHaveCount(1);
  await expect(notes.locator('[data-note-list] li').first()).toContainText('Ate well after the move');
  // empty: says so, sends nothing
  await notes.getByRole('button', { name: 'Save note' }).click();
  await expect(notes.locator('[data-note-msg]')).toHaveText('Type the note.');
  expect(bodies).toHaveLength(0);
  // refused: the words stay
  await notes.locator('[data-note-text]').fill('Limping on the left hind');
  await notes.getByRole('button', { name: 'Save note' }).click();
  await expect(page.locator('details[data-note-for="dog:sub-a1"] [data-note-msg]')).toContainText('Not saved');
  await expect(page.locator('details[data-note-for="dog:sub-a1"] [data-note-text]')).toHaveValue('Limping on the left hind');
  expect(bodies[0]).toMatchObject({ table: 'check_log', action: 'add' });
  expect(bodies[0].fields).toMatchObject({ check_type_id: 'cty-dn', subject_id: 'sub-a1', outcome: 'recorded', note: 'Limping on the left hind', how_recorded: 'typed' });
  // saved: listed at once, newest first, the box is empty
  await page.locator('details[data-note-for="dog:sub-a1"]').getByRole('button', { name: 'Save note' }).click();
  const again = page.locator('details[data-note-for="dog:sub-a1"]');
  await expect(again.locator('[data-note-msg] [data-saved="good"]')).toBeVisible();
  await expect(again.locator('[data-note-list] li')).toHaveCount(2);
  await expect(again.locator('[data-note-list] li').first()).toContainText('Limping on the left hind');
  await expect(again.locator('[data-note-text]')).toHaveValue('');
  // a litter note
  await page.evaluate(() => go('litters/lit-a1'));
  const ln = page.locator('section.litcard[data-litter="lit-a1"] details[data-note-for="litter:lit-a1"]');
  await ln.locator('summary').click();
  await expect(ln.locator('[data-note-empty]')).toHaveText('No notes yet. Add the first one below.');
  await ln.locator('[data-note-text]').fill('Eyes opening');
  await ln.getByRole('button', { name: 'Save note' }).click();
  await expect.poll(() => bodies.length).toBe(3);
  expect(bodies[2].fields).toMatchObject({ check_type_id: 'cty-ln', litter_id: 'lit-a1', outcome: 'recorded', note: 'Eyes opening' });
  await expect(page.locator('details[data-note-for="litter:lit-a1"] [data-note-list] li')).toContainText('Eyes opening');
});

test('no note row in the check list: the box says notes are not set up and nothing is sent', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => { T['BLD-check_type.csv'] = []; go('dogs/sub-a1'); });
  const notes = page.locator('article.dc[data-dog="sub-a1"] details[data-note-for="dog:sub-a1"]');
  await notes.locator('summary').click();
  await expect(notes.locator('[data-note-off]')).toContainText('Notes are not set up yet');
  await expect(notes.locator('form')).toHaveCount(0);
});

test('a printed dog card shows the latest note on one line, and not the notes box @regression @live', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-check_type.csv', TYPES);
  put(w, 'BLD-check_log.csv', LOG);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-a1'));
  const card = page.locator('article.dc[data-dog="sub-a1"]');
  await expect(card.locator('[data-note-print]')).toBeHidden();
  await page.emulateMedia({ media: 'print' });
  await expect(card.locator('[data-note-print]')).toBeVisible();
  await expect(card.locator('[data-note-print]')).toHaveText(/^Latest note, 20 Nov 2026 \d{1,2}:\d\d [AP]M: Ate well after the move$/);
  await expect(card.locator('details[data-note-for]')).toBeHidden();
});

test('a note answered as a repeat (DUPLICATE) reads as saved, clears the box and is listed once @regression', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-litter.csv', LITTER);
  put(w, 'BLD-check_type.csv', TYPES);
  put(w, 'BLD-check_log.csv', LOG);
  await HUBS.cdhub.open(page, guard);
  await page.route(SINK, (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved. If that one is wrong, tell the owner.', duplicate_of: 'clg-dup1' }) }));
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await page.evaluate(() => go('dogs/sub-a1'));
  const notes = page.locator('article.dc[data-dog="sub-a1"] details[data-note-for="dog:sub-a1"]');
  await notes.locator('summary').click();
  await notes.locator('[data-note-text]').fill('Repeat of a saved note');
  await notes.getByRole('button', { name: 'Save note' }).click();
  const again = page.locator('details[data-note-for="dog:sub-a1"]');
  await expect(again.locator('[data-note-msg]')).toContainText('Saved (already in the records)');
  await expect(again.locator('[data-note-msg]')).not.toContainText('tell the owner');
  await expect(again.locator('[data-note-text]')).toHaveValue('');
  await expect(again.locator('[data-note-list] li')).toHaveCount(2);
  await expect(again.locator('[data-note-list]')).toContainText('Repeat of a saved note');
});
