// Dog card fixes, 12 Nov 2026 (the owner): the weight graph is back, Add weight in the weighings panel (no source column),
// vaccine codes read as words, Add vaccination and Remove (newest only), status words without code letters ("Bitch",
// not "BI Bitch"), no "Colour" word, and the microchip is a plain line. Invented dogs and rows only; pretend save script.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { SINK, csv, put } = require('../support/dog-photo-world');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
  'sub-x1,t,Pretend Dam One,Female,2021-01-01,Breeding Female,entire',
  'sub-x2,t,Pretend Stud Two,Male,2022-01-01,Stud,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active']);
const WEIGHT = csv('id,subject_id,performed_on,weight_kg,unit,body_condition_score,bcs_scale,source', [
  'w1,sub-x1,2026-01-01,8.1,kg,,,Pretend source', 'w2,sub-x1,2026-02-12,8.4,kg,5,9,Pretend source', 'w3,sub-x1,2026-03-12,8.9,kg,,,Pretend source']);
const VAX_H = 'id,tenant_id,subject_id,event_kind,product,product_shorthand,diseases_covered,batch,batch_use_by,given_on,route,administered_by,practice,titre_result,titre_lab,titre_protective,next_due_on_card,next_due_source,certificate_media_id,source,ruling_needed,note,voided_on,voided_by';
const VAX = csv(VAX_H, [
  'v1,t,sub-x1,vaccination,Pretend DHP,DHP,distemper;adenovirus_ich;parvovirus,,,2025-01-15,,,Pretend Vets,,,,2026-01-15,card,https://example.test/pretend-card.jpg,Pretend,,,,',
  'v2,t,sub-x1,vaccination,Pretend KC,KC,bordetella_kennel_cough;parainfluenza;canine_herpesvirus,,,2025-06-01,,,,,,,,,,Pretend,,,,',
  'v0,t,sub-x1,vaccination,Pretend Old,OLD,rabies,,,2024-01-01,,,,,,,,,,Pretend,,,2025-01-01T10:00:00+00:00,Pretend Staff']);

async function open(page, guard, weight) {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-weight.csv', weight || WEIGHT); put(w, 'BLD-vaccination.csv', VAX);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
}
async function saves(page, answer) {
  const bodies = [];
  // the save script's status (?status=1), asked when Edit opens the diet part: no switches on, so no diet form
  await page.route((u) => u.href.startsWith(SINK) && u.searchParams.get('status') === '1',
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 'pretend', switches: [] }) }));
  await page.route(SINK, async (route) => {
    const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer ? answer(b) : { ok: true, result: { status: 'saved', id: 'new-1' } }) });
  });
  return bodies;
}
const dog = (page) => page.locator('#rows article.dc');
async function openMore(page) { await dog(page).locator('details[data-k="more"] > summary').click(); await dog(page).locator('details.vacc > summary').click(); }

test.describe('CD Hub dog card, 12 Nov 2026 fixes', () => {
  // the owner 29 Nov 2026: "take image as well as upload ... for all items needing verification". A vaccination or a
  // medicine given had no way to add the card, label or vet's note (a pasted link only, or nothing).
  // the owner 29 Nov 2026: the kinds of file allowed come from the Settings row file.types, never from code. Before
  // this, the vaccination and medicine offers ignored it and only ever offered photos and PDFs.
  test('the vaccination proof offer follows the Settings row file.types: Word allowed there is offered here @regression @live', async ({ page, guard }) => {
    const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    put(guard.world, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from', ['r1,t,file.types,image/jpeg|application/pdf|' + DOCX + ',2026-01-01']));
    await open(page, guard);
    await saves(page, (b) => ({ ok: true, result: { status: 'saved', id: b.action === 'vaccination' ? 'v-new' : 'x-1' } }));
    await page.evaluate(() => go('dogs/sub-x1'));
    await openMore(page);
    const f = dog(page).locator('form[data-vax-form]');
    await f.locator('input[name=on]').fill('2026-02-01');
    await f.locator('input[name=product]').fill('Pretend L4');
    await f.locator('button[type=submit]').click();
    const vax = dog(page).locator('[data-proof-for="vaccination"]');
    await expect(vax.getByRole('button', { name: 'Choose photo or file' })).toBeVisible();
    expect(await vax.locator('input[type=file]').getAttribute('accept')).toContain('.docx');
  });
  test('a vaccination and a medicine given each offer proof after the save: Take photo and Choose photo or PDF, joined to the row @regression @live', async ({ page, guard }) => {
    put(guard.world, 'BLD-dispense.csv', csv('id,subject_id,given_on,product,dose_volume,route,note', []));
    await open(page, guard);
    const bodies = await saves(page, (b) => ({ ok: true, result: { status: 'saved', id: b.action === 'vaccination' ? 'v-new' : b.table === 'dispense' ? 'dsp-new' : b.action === 'file_add' ? 'fil-9' : 'lnk-' + Date.now() } }));
    await page.evaluate(() => go('dogs/sub-x1'));
    await openMore(page);
    const f = dog(page).locator('form[data-vax-form]');
    await f.locator('input[name=on]').fill('2026-02-01');
    await f.locator('input[name=product]').fill('Pretend L4');
    await f.locator('button[type=submit]').click();
    const vax = dog(page).locator('[data-proof-for="vaccination"]');
    await expect(vax).toContainText('A photo or PDF of the vaccination card, or skip.');
    await expect(vax.getByRole('button', { name: 'Take photo' })).toBeVisible();
    await expect(vax.getByRole('button', { name: 'Choose photo or PDF' })).toBeVisible();
    expect(await vax.locator('input[type=file]').getAttribute('accept')).toContain('application/pdf');
    await vax.locator('input[type=file]').setInputFiles({ name: 'card.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF\n') });
    await expect(vax).toContainText('File kept with the record');
    expect(bodies.find((b) => b.action === 'file_add').fields).toMatchObject({ kind: 'upload', mime: 'application/pdf', name: 'vaccination-card.pdf' });
    expect(bodies.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'vaccination', from_id: 'v-new', role: 'evidence', to_table: 'files', to_id: 'fil-9' });
    // a medicine given goes to the save script (1 Dec 2026), and its answer id is what the label photo is joined to
    bodies.length = 0;
    await dog(page).locator('details.meds > summary').click();
    const m = dog(page).locator('details.meds form.dcs-form');
    await m.locator('input[name=product]').fill('Pretend wormer');
    await m.locator('button[type=submit]').click();
    const med = dog(page).locator('[data-proof-for="dispense"]');
    await expect(med).toContainText('label or the vet');
    await expect(med.getByRole('button', { name: 'Take photo' })).toBeVisible();
    await expect(med.getByRole('button', { name: 'Choose photo or PDF' })).toBeVisible();
    await expect(m.locator('[data-med-msg] [data-saved="good"]')).toContainText(/^Saved \d\d:\d\d$/);   // its own line, in the hub's words (1 Dec 2026)
    expect(bodies.find((b) => b.table === 'dispense')).toMatchObject({ action: 'add', fields: { product: 'Pretend wormer', subject_id: 'sub-x1' } });
    const id = 'dsp-new';
    await med.locator('input[type=file]').setInputFiles({ name: 'label.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await expect(med).toContainText('Photo kept with the record');
    expect(bodies.find((b) => b.action === 'link_add').fields).toMatchObject({ from_table: 'dispense', from_id: id, role: 'evidence', to_table: 'files' });
  });

  test('weight graph: small line on the card, a labelled graph in the fold and in the weighings panel', async ({ page, guard }) => {
    await open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    await expect(dog(page).locator('[data-k="wgraph"] svg.spk')).toHaveCount(1);   // visible without opening anything
    await expect(dog(page).locator('[data-k="wgraph"]').first()).toBeVisible();
    await dog(page).locator('details.wtc > summary').click();   // opens in place (the owner 15 Nov 2026), no panel at the top
    const g = dog(page).locator('details.wtc svg.wgraph');
    await expect(g).toHaveAttribute('aria-label', 'Weight from 8.1 kg on 1 Jan 2026 to 8.9 kg on 12 Mar 2026');
    await expect(g.locator('circle')).toHaveCount(3);
    await expect(dog(page).locator('details.wtc')).not.toContainText('Pretend source');   // no source shown
  });

  test('Add weight: date defaults to today, kg and optional BCS, sent as action weighing; the new weight shows', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page);
    await page.evaluate(() => go('dogs/sub-x1'));
    await dog(page).locator('details.wtc > summary').click();
    const f = dog(page).locator('details.wtc form[data-weigh-form]');
    const today = await page.evaluate(() => todayLondon());
    await expect(f.locator('input[name=on]')).toHaveValue(today);
    await f.locator('input[name=kg]').fill('999');
    await f.locator('button[type=submit]').click();
    await expect(f.locator('[data-weigh-msg]')).toHaveText('Type the weight in kg, e.g. 12.4');
    expect(bodies.length).toBe(0);
    await f.locator('input[name=kg]').fill('9.25');
    await f.locator('select[name=bcs]').selectOption('6');
    await f.locator('button[type=submit]').click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].action).toBe('weighing');
    expect(bodies[0].fields).toEqual({ subject_id: 'sub-x1', performed_on: today, weight_kg: '9.25', body_condition_score: '6' });
    await expect(dog(page).locator('details.wtc [data-k="wrow"]').first()).toContainText('9.25 kg');
    await expect(dog(page).locator('[data-k="weight"]')).toContainText('9.25 kg');
  });

  test('Correct a weight: the pencil opens Add weight filled in, and the list shows the new row', async ({ page, guard }) => {
    const corrected = csv('id,subject_id,performed_on,weight_kg,unit,body_condition_score,bcs_scale,source,corrects_id', [
      'w1,sub-x1,2026-01-01,8.1,kg,,,Pretend source,',
      'w2,sub-x1,2026-02-12,8.4,kg,5,9,Pretend source,',
      'w3,sub-x1,2026-03-12,8.9,kg,,,Pretend source,',
      'w4,sub-x1,2026-03-12,9.1,kg,6,9,Pretend source,w3']);
    await open(page, guard, corrected);
    await page.evaluate(() => go('dogs/sub-x1'));
    await dog(page).locator('details.wtc > summary').click();
    const rows = dog(page).locator('details.wtc [data-k="wrow"]');
    await expect(rows).toHaveCount(3);
    await expect(rows.first()).toContainText('9.1 kg');
    await expect(rows.first()).toContainText('BCS 6');
    await expect(dog(page).locator('details.wtc')).not.toContainText('8.9');
    await expect(dog(page).locator('[data-k="weight"]')).toContainText('9.1 kg');
    const f = dog(page).locator('details.wtc form[data-weigh-form]');
    await rows.first().locator('[data-weigh-edit]').click();
    await expect(f.locator('.wft')).toHaveText('Amend weight');
    await expect(f.locator('input[name=on]')).toHaveValue('2026-03-12');
    await expect(f.locator('input[name=kg]')).toHaveValue('9.1');
    await expect(f.locator('select[name=bcs]')).toHaveValue('6');
    await f.locator('[data-weigh-cancel]').click();
    await expect(f.locator('.wft')).toHaveText('Add weight');
    await expect(f.locator('input[name=kg]')).toHaveValue('');
    await rows.first().locator('[data-weigh-edit]').click();
    const bodies = await saves(page);
    await f.locator('input[name=on]').fill('2026-03-10');
    await f.locator('input[name=kg]').fill('9.4');
    await f.locator('select[name=bcs]').selectOption('4');
    await f.locator('button[type=submit]').click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].action).toBe('weighing');
    expect(bodies[0].fields).toEqual({ subject_id: 'sub-x1', performed_on: '2026-03-10', weight_kg: '9.4', body_condition_score: '4', corrects_id: 'w4' });
    await expect(dog(page).locator('details.wtc [data-k="wrow"]')).toHaveCount(3);
    await expect(dog(page).locator('details.wtc [data-k="wrow"]').first()).toContainText('9.4 kg');
    await expect(dog(page).locator('details.wtc [data-k="wrow"]').first()).toContainText('BCS 4');
    await expect(dog(page).locator('details.wtc')).not.toContainText('9.1 kg');
    await expect(dog(page).locator('details.wtc')).not.toContainText('8.9');
  });

  test('an older save script says so plainly and nothing changes', async ({ page, guard }) => {
    await open(page, guard);
    await saves(page, () => ({ ok: false, code: 'BAD_REQUEST', message: 'Unknown action.' }));
    await page.evaluate(() => go('dogs/sub-x1'));
    await dog(page).locator('details.wtc > summary').click();
    const f = dog(page).locator('details.wtc form[data-weigh-form]');
    await f.locator('input[name=kg]').fill('9.3');
    await f.locator('button[type=submit]').click();
    await expect(f.locator('[data-weigh-msg]')).toHaveText('Not saved: The save script has not been updated for this yet. Nothing was saved.');
    await expect(dog(page).locator('details.wtc [data-k="wrow"]')).toHaveCount(3);
  });

  test('vaccines: codes as words, archived rows apart, card link, Archive and Delete forever on every row', async ({ page, guard }) => {
    await open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    await openMore(page);
    const rows = dog(page).locator('details.vacc > .dcs-bd > .dcs-row');
    await expect(rows).toHaveCount(2);   // v0 is archived
    await expect(dog(page).locator('details[data-k="vax-arch"] > summary')).toHaveText('Archived (1)');
    await expect(rows.nth(1).locator('[data-k="covers"]')).toHaveText('Distemper, Hepatitis (adenovirus), Parvovirus');
    await expect(rows.nth(0).locator('[data-k="covers"]')).toHaveText('Kennel cough (Bordetella), Parainfluenza, Canine herpesvirus');
    await expect(rows.nth(1).locator('[data-k="vcard"]')).toHaveAttribute('href', 'https://example.test/pretend-card.jpg');
    for (const i of [0, 1]) {   // the owner's records: any row (the owner 17 Nov 2026)
      await expect(rows.nth(i).locator('[data-vax-void]')).toHaveText('Archive');
      await expect(rows.nth(i).locator('[data-vax-del]')).toHaveText('Delete forever');
    }
    await expect(dog(page).locator('[data-vax-arch] [data-vax-void]')).toHaveCount(0);
    await expect(dog(page).locator('[data-vax-arch] [data-vax-del]')).toHaveCount(1);
    expect(await page.evaluate(() => vaxWords('some_new_thing;rabies'))).toBe('Some new thing, Rabies');
  });

  test('Add vaccination sends one row; Archive moves a row under Archived; Delete forever takes it away; each ticks @live', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, (b) => ({ ok: true, result: { status: 'saved', id: b.action === 'vaccination' ? 'v-new' : b.fields.id } }));
    await page.evaluate(() => go('dogs/sub-x1'));
    await openMore(page);
    const f = dog(page).locator('form[data-vax-form]');
    await f.locator('input[name=on]').fill('2026-02-01');
    await f.locator('input[name=product]').fill('Pretend L4');
    await f.locator('input[value=leptospirosis]').check();
    await f.locator('input[name=card]').fill('https://example.test/pretend-card-2.jpg');
    await f.locator('button[type=submit]').click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({ action: 'vaccination', fields: { subject_id: 'sub-x1', given_on: '2026-02-01', product: 'Pretend L4', diseases_covered: 'leptospirosis', certificate_link: 'https://example.test/pretend-card-2.jpg' } });
    const rows = dog(page).locator('details.vacc > .dcs-bd > .dcs-row');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Leptospirosis');
    page.once('dialog', (d) => d.accept());
    await rows.nth(1).locator('[data-vax-void]').click();   // not the newest: allowed
    await expect.poll(() => bodies.length).toBe(2);
    const archived = bodies[1].fields.id;
    expect(bodies[1]).toMatchObject({ action: 'vaccination_void', fields: { subject_id: 'sub-x1' } });
    await expect(rows).toHaveCount(2);
    await expect(dog(page).locator('details.vacc [data-vax-msg] [data-saved="good"]')).toBeVisible();
    await expect(dog(page).locator('details[data-k="vax-arch"] > summary')).toHaveText('Archived (2)');
    page.once('dialog', (d) => { expect(d.message()).toContain('cannot be undone'); d.accept(); });
    await dog(page).locator('details[data-k="vax-arch"] > summary').click();
    await dog(page).locator('[data-vax-arch="' + archived + '"] [data-vax-del]').click();
    await expect.poll(() => bodies.length).toBe(3);
    expect(bodies[2]).toMatchObject({ action: 'vaccination_delete', fields: { subject_id: 'sub-x1', id: archived } });
    await expect(dog(page).locator('details[data-k="vax-arch"] > summary')).toHaveText('Archived (1)');
    await expect(dog(page).locator('details.vacc [data-vax-msg] [data-saved="good"]')).toBeVisible();
    // a dismissed question sends nothing
    page.once('dialog', (d) => d.dismiss());
    await rows.nth(0).locator('[data-vax-del]').click();
    await page.waitForTimeout(200);
    expect(bodies.length).toBe(3);
  });

  test('status words without code letters, no "Colour" word, and the microchip is a plain line', async ({ page, guard }) => {
    await open(page, guard);
    await page.evaluate(() => go('dogs'));
    const one = page.locator('#rows article.dc', { hasText: 'Pretend Dam One' });
    await expect(one).toBeVisible();   // Dogs draws after its parts load
    await expect(one.locator('.nl .st')).toHaveCount(0);   // no role badge on the card: sex is the icon on the photo
    const chips = await page.locator('.sfb.st').allTextContents();
    expect(chips.map((t) => t.replace(/\s*\d+$/, '').trim())).toEqual(expect.arrayContaining(['Bitch', 'Stud']));
    await expect(page.locator('#rows')).not.toContainText(/\bBI\b/);
    await expect(one.locator('[data-k="colour"]')).not.toContainText('Colour');
    await expect(one.locator('[data-k="chip"]')).toHaveText('Add chip');   // was "no chip recorded": a button says what it does (1 Dec 2026)
    expect(await one.locator('[data-k="chip"]').evaluate((e) => e.tagName)).toBe('DIV');
    for (const t of await page.locator('.sfb.st').allTextContents()) expect(t).not.toMatch(/^[A-Z]{2}[A-Z]/);
  });

  test('size is worked out from the latest weight only: Add weight changes every size mark (frame, word, room check)', async ({ page, guard }) => {
    put(guard.world, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', [
      'r3,t,size_from_kg.medium,10,2026-01-01,Pretend vet,,,', 'r4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,']));
    await open(page, guard);
    await saves(page);
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = dog(page);
    await expect(card).toHaveAttribute('data-size', 'small');
    await expect(card.locator('[data-k="size"]')).toHaveText('Small');
    const frame = () => card.locator('.ph').evaluate((e) => getComputedStyle(e).borderTopColor);
    const small = await frame();
    expect(await page.evaluate(() => [roomDogs(['sub-x1'])[0].size, sizeOn(CD._byId['sub-x1'])])).toEqual(['small', 'small']);
    await card.locator('details.wtc > summary').click();
    const f = card.locator('details.wtc form[data-weigh-form]');
    await f.locator('input[name=kg]').fill('12.5');
    await f.locator('button[type=submit]').click();
    await expect(card).toHaveAttribute('data-size', 'medium');
    await expect(card.locator('[data-k="size"]')).toHaveText('Medium');
    expect(await frame()).not.toBe(small);
    expect(await page.evaluate(() => [roomDogs(['sub-x1'])[0].size, sizeOn(CD._byId['sub-x1'])])).toEqual(['medium', 'medium']);
    expect(await page.evaluate(() => sizeDot(CD._byId['sub-x1'].sizeWord))).toContain('data-size="medium"');
    // the dog with no weight and no kg range in its size cell has no size at all
    await page.evaluate(() => go('dogs/sub-x2'));
    await expect(dog(page)).not.toHaveAttribute('data-size', /./);
  });

  test('header: one sex mark (the photo icon), Edit opens the fields and saves only what changed as dog_details @live', async ({ page, guard }) => {
    put(guard.world, 'BLD-coat_colour.csv', csv('id,name,base_family,swatch_hex,nose_pigment_applies', ['col-a,Pretend Red,red,#aa3322,false']));
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'edited', changed: ['name'] } }));
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = dog(page);
    await expect(card.locator('.gicon')).toHaveCount(1);
    await expect(card.locator('.nl .st, .szb')).toHaveCount(0);
    await card.locator('[data-dog-edit]').click();
    const f = card.locator('form[data-dedit-form]');
    await expect(f.locator('input[name=name]')).toHaveValue('Pretend Dam One');
    await f.locator('input[name=chip_number]').fill('123');
    await f.locator('button[type=submit]').click();
    await expect(f.locator('[data-dedit-msg]')).toHaveText('A microchip number is 15 digits.');
    await f.locator('input[name=chip_number]').fill('');
    await f.locator('input[name=name]').fill('Pretend Dam Renamed');
    await f.locator('select[name=coat_colour_id]').selectOption('col-a');
    await f.locator('button[type=submit]').click();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({ action: 'dog_details', fields: { subject_id: 'sub-x1', name: 'Pretend Dam Renamed', coat_colour_id: 'col-a' } });
    expect(Object.keys(bodies[0].fields).sort()).toEqual(['coat_colour_id', 'name', 'subject_id']);
    await expect(dog(page).locator('.nm')).toHaveText('Pretend Dam Renamed');
    await expect(dog(page).locator('[data-k="colour"]')).toContainText('Pretend Red');
  });

  test('saving on this device: the staff page set-up is reused, and a #join link switches it on in one tap', async ({ page, guard }) => {
    await HUBS.cdhub.open(page, guard);
    expect(await page.evaluate(() => sinkOn())).toBe(false);
    await page.evaluate(() => { localStorage.setItem('bld.scriptUrl', 'https://script.google.com/a/macros/example.test/s/PRETENDSCRIPT/exec'); localStorage.setItem('bld.device.code', 'pretend-code'); });
    expect(await page.evaluate(() => sinkOn())).toBe(true);
    await page.evaluate(() => go('round'));
    await expect(page.locator('#sinkcard')).toContainText('Saving on this device: on');
    await page.locator('#sinkoff').click();
    expect(await page.evaluate(() => sinkOn())).toBe(false);   // switching off here wins over the staff page's set-up
    await expect(page.locator('#sinkcard')).toContainText('The save address is already on this phone');
    await expect(page.locator('#sinkurl')).toBeHidden();
    await page.locator('#sinkcode').fill('pretend-code-2');
    await page.locator('#sinkon').click();
    expect(await page.evaluate(() => [sinkOn(), localStorage.getItem('cdhub.sink.code')])).toEqual([true, 'pretend-code-2']);
  });

  test('licence counts are one bar: bitches and studs as parts of the adults, a tick when the counts agree, a part opens its list', async ({ page, guard }) => {
    await open(page, guard);
    await page.evaluate(() => go('today'));
    const bar = page.locator('[data-k="licence"]');
    await expect(bar).toBeVisible();
    await expect(page.locator('#main')).not.toContainText('Both counts agree');
    await expect(bar.locator('.lbok, .lbgap')).toHaveCount(1);
    await expect(bar.locator('.lbhead')).toContainText('adults');
    const html = await page.evaluate(() => licenceBar({ adults: new Array(27), bitches: new Array(25), active: new Array(24), studs: new Array(2) }));
    expect(html).toContain('data-list="active"'); expect(html).toContain('1 more in law'); expect(html).toContain('<b>2</b> studs');
    expect(await page.evaluate(() => licenceBar({ adults: new Array(27), bitches: new Array(25), active: new Array(25), studs: new Array(2) }))).toContain('lbok');
  });

  // the owner 30 Nov 2026: "show a line like 18 of 23 saved". The round's top line counts the rooms the records have
  // confirmed for each slot; a reading still waiting on the phone is not counted as saved.
  test('the round says how many rooms are saved this morning and this afternoon, and only counts what the records confirmed @regression @live', async ({ page, guard }) => {
    await open(page, guard);
    let answer = { ok: true, result: { status: 'saved', id: 'ar-new', at: '2026-11-11T09:00:00Z' } };
    const bodies = await saves(page, () => answer);
    await page.evaluate(() => go('round'));
    await page.locator('#rdate').fill('2026-11-11');
    await page.locator('#rdate').dispatchEvent('change');
    const n = await page.evaluate(() => liveCabins().length);
    const line = page.locator('#rstat');
    await expect(line).toHaveText(`Temperatures saved: 0 of ${n} rooms this morning · 0 of ${n} this afternoon`);
    const mins = page.locator('.tmin[data-slot="am"]');
    const a1 = await mins.nth(0).getAttribute('data-area'), a2 = await mins.nth(1).getAttribute('data-area');
    await page.locator(`.tmin[data-area="${a1}"][data-slot="am"]`).fill('11.3'); await page.locator(`.tmin[data-area="${a1}"][data-slot="am"]`).blur();
    await page.locator(`.tmax[data-area="${a1}"][data-slot="am"]`).fill('13.2'); await page.locator(`.tmax[data-area="${a1}"][data-slot="am"]`).blur();
    await expect(line).toHaveText(`Temperatures saved: 1 of ${n} rooms this morning · 0 of ${n} this afternoon`);
    await page.locator(`.rempty[data-area="${a1}"][data-slot="pm"]`).click();   // an Empty mark counts for its slot
    await expect(line).toHaveText(`Temperatures saved: 1 of ${n} rooms this morning · 1 of ${n} this afternoon`);
    answer = { ok: false, code: 'NETWORK', message: 'Could not reach the save script.' };   // no answer: kept on the phone
    await page.locator(`.tmin[data-area="${a2}"][data-slot="am"]`).fill('12.0'); await page.locator(`.tmin[data-area="${a2}"][data-slot="am"]`).blur();
    await page.locator(`.tmax[data-area="${a2}"][data-slot="am"]`).fill('14.0'); await page.locator(`.tmax[data-area="${a2}"][data-slot="am"]`).blur();
    await expect.poll(() => bodies.length).toBe(3);
    await expect(line).toHaveText(`Temperatures saved: 1 of ${n} rooms this morning · 1 of ${n} this afternoon`);   // not counted until confirmed
  });

  test('a saved reading shows at once in the count and Readings; Empty saves room_empty for the slot', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'ar-new', at: '2026-11-11T09:00:00Z' } }));
    await page.evaluate(() => go('round'));
    await page.locator('#rdate').fill('2026-11-11');
    await page.locator('#rdate').dispatchEvent('change');
    await expect(page.locator('#rstat')).toContainText(/Temperatures saved: 0 of \d+ rooms this morning · 0 of \d+ this afternoon/);
    const min = page.locator('.tmin[data-slot="am"]').first();
    const area = await min.getAttribute('data-area');
    await min.fill('11.3'); await min.blur();
    const max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
    await max.fill('13.2'); await max.blur();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({ table: 'area_reading', fields: { area_id: area, min_c: '11.3', max_c: '13.2' } });
    await expect(page.locator('#rstat')).toContainText(/Temperatures saved: 1 of \d+ rooms this morning · 0 of \d+ this afternoon/);   // the owner 30 Nov: "18 of 23 saved"
    await expect(page.locator('#kept-readings')).toContainText('11.3–13.2');
    const dialogs = []; page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });   // the owner 16 Nov: one tap, no pop-up
    await page.locator(`.rempty[data-area="${area}"][data-slot="pm"]`).click();
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1]).toMatchObject({ table: 'area_reading', fields: { area_id: area, room_empty: 'yes' } });
    expect(bodies[1].fields.min_c).toBeUndefined();
    await expect(page.locator('#kept-readings')).toContainText('Room empty');
    expect(dialogs).toEqual([]);
  });

  test('a comma decimal saves as a point; text is refused and nothing saves; a saved reading that is not a number shows as a problem (OV11 15 Nov)', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'ar-new', at: '2026-11-11T09:00:00Z' } }));
    await page.evaluate(() => go('round'));
    await page.locator('#rdate').fill('2026-11-11');
    await page.locator('#rdate').dispatchEvent('change');
    const min = page.locator('.tmin[data-slot="am"]').first();
    const area = await min.getAttribute('data-area');
    const max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
    await min.fill('abc'); await min.blur();
    await expect(page.locator('.tmp').first()).toContainText('Min: not a number. Type e.g. 18.5');
    await expect(min).toHaveClass(/bad/);
    await min.fill('11,3'); await min.blur();
    await expect(min).toHaveValue('11.3');
    await max.fill('13,2'); await max.blur();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({ table: 'area_reading', fields: { area_id: area, min_c: '11.3', max_c: '13.2' } });
    // a row typed straight into the sheet as text, and one with max blank: both are problems, never hidden
    const st = await page.evaluate(() => ({ text: tempState('24.1', '25,3', { min: 10, max: 30 }), half: tempState('26.4', '', { min: 10, max: 30 }), ok: tempState('24.1', '25.3', { min: 10, max: 30 }) }));
    expect(st).toEqual({ text: 'unread', half: 'unread', ok: 'ok' });
    await page.evaluate(() => { T['BLD-area_reading.csv'] = [{ id: 'r-x', area_id: CD.areas[0].id, min_c: '24.1', max_c: '25,3', period_start: '2026-11-11T00:00:00Z', taken_at: '2026-11-11T08:00:00Z' }]; ROUND = {}; foldAreaReadings(T['BLD-area_reading.csv']); go('round', false); });
    await expect(page.locator('#kept-readings')).toContainText('24.1–25,3 °C — Check: not a number');
    expect(await page.evaluate(() => CD.tempUnread.map((x) => x.id))).toEqual(['r-x']);
  });

  test('the round has one temperature line per thermometer (two in one room stay apart) and saves its thermometer_id; a corridor gets a temperature-only card (OV11 15 Nov)', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'ar-new', at: '2026-11-11T09:00:00Z' } }));
    await page.evaluate(() => go('round'));
    await page.locator('#rdate').fill('2026-11-11');
    await page.locator('#rdate').dispatchEvent('change');
    const ids = await page.evaluate(() => {
      const hall = { id: 'area-hall-x', code: 'Pretend Hall', m2: '' };   // a pretend corridor: in use, no dogs
      [CD.allAreas, CD.areas].forEach((l) => { if (l && !l.some((a) => a.id === hall.id)) l.push(hall); });
      const w = walkList().map((c) => c.area.id); return { two: w[0], one: w[1], hall: hall.id };
    });
    await page.evaluate((x) => {
      T['BLD-thermometer.csv'] = [{ id: 'thm-a', name: 'Pretend A', area_id: x.two }, { id: 'thm-b', name: 'Pretend B', area_id: x.two },
        { id: 'thm-c', name: 'Pretend C', area_id: x.one }, { id: 'thm-h', name: 'Pretend Hall', area_id: x.hall }];
      CD.req = (CD.req || []).concat([{ need_type: 'room.no_dogs', target_table: 'area', target_id: x.hall, from_date: '2026-01-01' }]);   // the hall becomes a corridor
      go('round', false);
    }, ids);
    const card = page.locator(`.card[data-area="${ids.two}"]`);
    await expect(card.locator('.tline')).toHaveText(['Pretend A', 'Pretend B']);
    await expect(card.locator('.tmp')).toHaveCount(2);
    await expect(page.locator(`.card[data-area="${ids.one}"] .tline`)).toHaveCount(0);   // one thermometer: one line, no name
    await card.locator('.tmin[data-th="thm-b"][data-slot="am"]').fill('12.0');
    await card.locator('.tmin[data-th="thm-b"][data-slot="am"]').blur();
    await card.locator('.tmax[data-th="thm-b"][data-slot="am"]').fill('15.0');
    await card.locator('.tmax[data-th="thm-b"][data-slot="am"]').blur();
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0]).toMatchObject({ table: 'area_reading', fields: { area_id: ids.two, thermometer_id: 'thm-b', min_c: '12.0', max_c: '15.0' } });
    await expect(card.locator('.tmsg[data-th="thm-b"][data-slot="am"]')).toContainText('Saved');
    await expect(card.locator('.tmin[data-th="thm-a"][data-slot="am"]')).toHaveValue('');   // the other thermometer is still due
    const one = page.locator(`.card[data-area="${ids.one}"]`);
    await one.locator('.tmin[data-slot="am"]').fill('11.0'); await one.locator('.tmin[data-slot="am"]').blur();
    await one.locator('.tmax[data-slot="am"]').fill('14.0'); await one.locator('.tmax[data-slot="am"]').blur();
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1].fields).toMatchObject({ area_id: ids.one, thermometer_id: 'thm-c' });   // a single thermometer is named too
    const hall = page.locator(`.card[data-temp-only][data-area="${ids.hall}"]`);
    await expect(hall).toHaveCount(1);
    await expect(hall.locator('.tmin[data-th="thm-h"]')).toHaveCount(2);
    await expect(page.locator(`.card[data-area="${ids.hall}"]:not([data-temp-only])`)).toHaveCount(0);
  });

  test('guard: the room temperatures sheet with its heading row moved (sorted or filtered) shows on Readings and Data checks (OV11 15 Nov)', async ({ page, guard }) => {
    await open(page, guard);
    await page.evaluate(() => go('round'));
    await expect(page.locator('[data-hdrbad]')).toHaveCount(0);
    const r = await page.evaluate(() => {
      const H = 'id,area_id,min_c,max_c,period_start,taken_at';
      const sorted = parseCSV('r-1,area-a,12.0,18.0,2026-11-11T00:00:00Z,2026-11-11T08:00:00Z\n' + H + '\n');
      const twice = parseCSV(H + '\nr-1,area-a,12.0,18.0,2026-11-11T00:00:00Z,2026-11-11T08:00:00Z\n' + H + '\n');
      return { sorted: areaHeaderProblem(sorted), twice: areaHeaderProblem(twice), ok: areaHeaderProblem(parseCSV(H + '\nr-1,area-a,12.0,18.0,,\n')), sortedRows: sorted };
    });
    expect(r).toMatchObject({ sorted: 'row 1 is not the heading row', twice: 'a heading row is also lower down', ok: '' });
    await page.evaluate((rows) => { T['BLD-area_reading.csv'] = rows; ROUND = {}; foldAreaReadings(rows); go('round', false); }, r.sortedRows);
    await expect(page.locator('#kept-readings [data-hdrbad]')).toContainText('row 1 is not the heading row');
    const line = await page.evaluate(() => checks().find((c) => c.k === 'room temps sheet'));
    expect(line.ok).toBe(false);
    expect(line.msg).toContain('never sort the sheet');
  });

  test('Round present saves a check_log row against the owner\'s round.presence row; the tick shows once the save lands; a failed save puts the buttons back (15 Nov) @live', async ({ page, guard }) => {
    await open(page, guard);
    let fail = false;
    const bodies = await saves(page, () => (fail ? { ok: false, code: 'BUSY_FOR_GOOD', message: 'Pretend failure' } : { ok: true, result: { status: 'saved', id: 'clg-new' } }));
    await page.evaluate(() => { T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-p', type_key: 'round.presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]); go('round'); });
    const here = page.locator('button[data-here]').first();
    const sid = await here.getAttribute('data-here'), area = await here.getAttribute('data-area');
    const not = page.locator(`button[data-nothere="${sid}"][data-area="${area}"]`), line = page.locator(`[data-hsave="${area}|${sid}"]`);
    await here.click();
    await expect(here).toHaveAttribute('aria-pressed', 'true');
    // 28 Nov 2026: a tap is noted on the phone and the day's ONE row goes when the round is left (or 2 minutes after the last tap)
    const one = await page.evaluate(() => dogWord(1));   // the species word
    await expect(line).toContainText('This room: 1 present · Round: 1 ' + one + ', saved together');
    await page.waitForTimeout(200); expect(bodies.length).toBe(0);
    await page.evaluate(() => presentSendAll());
    await expect.poll(() => bodies.length).toBe(1);
    // Present is one row for the whole site for the day (the dogs present, no room) unless Settings turns that off.
    expect(bodies[0]).toMatchObject({ table: 'check_log', action: 'add_session', fields: { check_type_id: 'cty-p', outcome: 'recorded', how_recorded: 'tapped', dog_ids: sid, exceptions: '' } });
    expect(bodies[0].fields.area_id).toBeUndefined();
    expect(bodies[0].fields.subject_id).toBeUndefined();
    expect(bodies[0].fields.item).toBeUndefined();
    await expect(line.locator('[data-saved="good"]')).toContainText(/^Saved \d\d:\d\d$/);
    await here.click();   // a second tap on the saved button sends nothing
    await page.waitForTimeout(200); expect(bodies.length).toBe(1);
    await not.click();   // already saved today: the other button does not write another row
    await page.waitForTimeout(200); expect(bodies.length).toBe(1);
    await expect(line).toContainText('Done today');
    await page.evaluate(() => go('round', false));   // after a redraw the saved row still shows pressed, and says done today
    await expect(page.locator(`button[data-here="${sid}"][data-area="${area}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect(line.locator('[data-saved="good"]')).toHaveCount(1);
    await page.locator(`[data-pcorrect="${sid}"][data-area="${area}"]`).click();
    fail = true;
    await not.click();
    await page.evaluate(() => presentSendAll());
    await expect.poll(() => bodies.length).toBe(2);
    expect(bodies[1].fields.corrects_id).toBe('clg-new');
    await expect(line).toContainText('Not saved');
    await expect(not).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator(`button[data-here="${sid}"][data-area="${area}"]`)).toHaveAttribute('aria-pressed', 'true');
  });

  test('Present already saved today is not written again on a later round @regression', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page);
    await page.evaluate(() => {
      T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
      go('round');
    });
    const here = page.locator('button[data-here]').first();
    const sid = await here.getAttribute('data-here'), area = await here.getAttribute('data-area');
    await page.evaluate(({ sid, area }) => {
      var date = todayISO();
      (T['BLD-check_log.csv'] || (T['BLD-check_log.csv'] = [])).push({ id: 'clg-am', check_type_id: 'cty-round_presence-1', area_id: area, subject_id: sid, item: 'present', outcome: 'recorded', happened_at: date + 'T08:00:00Z', taken_at: date + 'T08:00:00Z' });
      go('round', false);
    }, { sid, area });
    const line = page.locator(`[data-hsave="${area}|${sid}"]`);
    await expect(line).toContainText('Done today');
    await here.click();
    await page.locator(`button[data-nothere="${sid}"][data-area="${area}"]`).click();
    await page.waitForTimeout(200);
    expect(bodies).toEqual([]);
    await page.locator(`[data-pcorrect="${sid}"][data-area="${area}"]`).click();
    await page.locator(`button[data-nothere="${sid}"][data-area="${area}"]`).click();
    await page.evaluate(() => presentSendAll());
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].action).toBe('add_session');
    expect(bodies[0].fields).toMatchObject({ check_type_id: 'cty-round_presence-1', outcome: 'recorded', corrects_id: 'clg-am' });
    expect(bodies[0].fields.dog_ids).toContain(sid);
    expect(bodies[0].fields.exceptions).toContain(sid + ':not_here');
  });

  test('Present not here with reasons: each dog its own reason or one for all, in the same one row; All present marks a room in one tap @regression @live', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'clg-day' } }));
    await page.evaluate(() => {
      T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
      const occ = T['BLD-occupancy.csv'] || [], first = (occ.find((o) => o.area_id && !o.moved_out) || {}).area_id;
      occ.forEach((o) => { if (o.area_id && !o.moved_out && !o.off_site_kind) o.area_id = first; });   // several dogs in one room
      go('round');
    });
    const area = await page.locator('[data-pall]').first().getAttribute('data-pall');
    const dogs = await page.evaluate((a) => inCabin(a, CD._roundDate || todayISO()), area);
    expect(dogs.length).toBeGreaterThanOrEqual(2);
    await page.locator(`button[data-nothere="${dogs[0]}"][data-area="${area}"]`).click();
    await page.locator(`button[data-nothere="${dogs[1]}"][data-area="${area}"]`).click();
    await expect(page.locator('[data-present-panel]')).toBeVisible();
    await page.locator('[data-pwhy-all]').fill('At the vet');
    await page.locator('[data-pwhy-apply]').click();                                   // one reason for all not here
    await expect(page.locator(`[data-pwhy="${dogs[1]}"]`)).toHaveValue('At the vet');
    await page.locator(`[data-pwhy="${dogs[1]}"]`).fill('Out on a walk | with staff'); // then its own reason
    await page.locator(`[data-pall="${area}"]`).click();                               // the rest of the room present in one tap
    for (const sid of dogs.slice(2)) await expect(page.locator(`button[data-here="${sid}"][data-area="${area}"]`)).toHaveAttribute('aria-pressed', 'true');
    await page.waitForTimeout(300);
    expect(bodies).toEqual([]);                                                        // still nothing sent per tap
    await page.evaluate(() => go('areas'));                                            // the round is left: one row
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].fields.dog_ids.split('|').sort()).toEqual([...dogs].sort());
    const ex = bodies[0].fields.exceptions.split('|').sort();
    expect(ex).toEqual([dogs[0] + ':not_here:At the vet', dogs[1] + ':not_here:Out on a walk with staff'].sort());
  });

  // Save audit H3 (17 Dec 2026): typing a Not here reason never loses words. Typing restarts the wait before the round's row
  // is sent (it used to go mid-typing), and once the row has gone its reason boxes close, so no text is typed into nothing.
  test('@regression typing a Not here reason restarts the wait, the whole reason is sent, and the box closes once the row has gone', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'clg-day' } }));
    await page.evaluate(() => {
      T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
      PRESENT_IDLE_MS = 600;   // the 2-minute wait, shortened for the test
      go('round');
    });
    const area = await page.locator('[data-pall]').first().getAttribute('data-pall');
    const sid = (await page.evaluate((a) => inCabin(a, CD._roundDate || todayISO()), area))[0];
    await page.locator(`button[data-nothere="${sid}"][data-area="${area}"]`).click();
    const box = page.locator(`[data-pwhy="${sid}"]`);
    await page.waitForTimeout(400);
    await box.pressSequentially('At the vet', { delay: 60 });   // typing goes on past the first wait
    await page.waitForTimeout(250);
    expect(bodies, 'not sent mid-typing').toEqual([]);
    await expect.poll(() => bodies.length, { timeout: 5000 }).toBe(1);
    expect(bodies[0].fields.exceptions).toBe(sid + ':not_here:At the vet');
    await expect(box).toBeHidden();   // the row has gone: no box left to type into
  });

  // the owner 30 Nov 2026: "presence is one tap". All present, no moves marks every dog in every room present and sends
  // the day's ONE presence row at once (before: a tap per room, and the row went only after a 2-minute wait or on leaving).
  test('All present, no moves: one tap marks every dog in every room and saves one presence row at once @regression @live', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'clg-day' } }));
    await page.evaluate(() => { T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]); go('round'); });
    const all = await page.evaluate(() => { const d = CD._roundDate || todayISO(); return walkList().flatMap((c) => inCabin(c.area.id, d)); });
    expect(all.length).toBeGreaterThanOrEqual(2);
    await page.locator('[data-pall-site]').click();
    await expect.poll(() => bodies.length).toBe(1);                                   // sent at once, no 2-minute wait
    expect(bodies[0].action).toBe('add_session');
    expect(bodies[0].fields).toMatchObject({ check_type_id: 'cty-round_presence-1', outcome: 'recorded', exceptions: '' });
    expect(bodies[0].fields.dog_ids.split('|').sort()).toEqual([...new Set(all)].sort());
    await expect(page.locator('[data-pall-site-msg]')).toContainText('Saved');
    await page.locator('[data-pall-site]').click();                                   // a second tap sends nothing more
    await expect(page.locator('[data-pall-site-msg]')).toContainText('already marked');
    expect(bodies).toHaveLength(1);
  });

  test('Present row time is the first tap of the round, not when the row is sent @regression @live', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'clg-day' } }));
    await page.evaluate(() => { T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]); go('round'); });
    const before = await page.evaluate(() => Date.now());
    await page.locator('button[data-here]').first().click();
    const afterTap = await page.evaluate(() => Date.now());
    await page.waitForTimeout(1500);                                   // the round goes on before the row is sent
    const beforeSend = await page.evaluate(() => Date.now());
    await page.evaluate(() => go('areas'));
    await expect.poll(() => bodies.length).toBe(1);
    const at = Date.parse(bodies[0].fields.happened_at);
    expect(at).toBeGreaterThanOrEqual(before);
    expect(at).toBeLessThanOrEqual(afterTap);
    expect(at).toBeLessThan(beforeSend);
  });

  test('Present once a day: eight taps in a round make ONE row for the whole site, sent when the round is left; a later round writes nothing @regression @live', async ({ page, guard }) => {
    await open(page, guard);
    const bodies = await saves(page, () => ({ ok: true, result: { status: 'saved', id: 'clg-day' } }));
    await page.evaluate(() => {
      T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
      go('round');
    });
    const buttons = page.locator('button[data-here]');
    const n = await buttons.count();
    const sids = [];
    for (let i = 0; i < n; i++) sids.push(await buttons.nth(i).getAttribute('data-here'));
    for (let t = 0; t < 8; t++) {   // eight taps: present, not here, present again, across the round's dogs
      const i = t % n, sid = sids[i], area = await buttons.nth(i).getAttribute('data-area');
      const which = t % 3 === 1 ? 'data-nothere' : 'data-here';
      await page.locator(`button[${which}="${sid}"][data-area="${area}"]`).click();
    }
    for (let i = 0; i < n; i++) await buttons.nth(i).click();   // end with every dog present
    await page.waitForTimeout(300);
    expect(bodies).toEqual([]);   // nothing goes per tap
    await page.evaluate(() => go('areas'));   // the round is left: the day's one row goes
    await expect.poll(() => bodies.length).toBe(1);
    expect(bodies[0].action).toBe('add_session');
    expect(bodies[0].fields.area_id).toBeUndefined();
    expect(bodies[0].fields.dog_ids.split('|').sort()).toEqual([...new Set(sids)].sort());
    await page.evaluate(() => go('round'));   // a later round the same day
    for (let i = 0; i < n; i++) await buttons.nth(i).click();
    await page.evaluate(() => go('areas'));
    await page.waitForTimeout(300);
    expect(bodies.length).toBe(1);
  });

  test('Present with no signal: the day\'s one row is kept on this phone and sent by itself once the signal is back, with the same request id and no second row @regression @live', async ({ page, guard, allowedConsole }) => {
    allowedConsole.push(/ERR_INTERNET_DISCONNECTED/);   // the no-signal part cuts the send off on purpose
    await open(page, guard);
    const net = { down: true }, tries = [];
    await page.route((u) => u.href.startsWith(SINK) && u.searchParams.get('status') === '1',
      (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, version: 'pretend', switches: [] }) }));
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); tries.push(b);
      if (net.down) return route.abort('internetdisconnected');   // no signal: the row never reaches the script
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-day' } }) });
    });
    await page.evaluate(() => {
      T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
      go('round');
    });
    const buttons = page.locator('button[data-here]');
    const n = await buttons.count();
    for (let i = 0; i < n; i++) await buttons.nth(i).click();
    await page.evaluate(() => go('areas'));   // the round is left: the day's one row tries to go
    await expect.poll(() => tries.length).toBeGreaterThan(0);
    const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('cdhub.outbox') || '[]').filter((x) => x.body && x.body.action === 'add_session').length);
    await expect.poll(kept).toBe(1);                                   // kept on this phone, not lost
    const first = tries.find((b) => b.action === 'add_session'), rid = first.request_id || first.requestId;
    expect(rid, 'the row carries a request id').toBeTruthy();
    const before = tries.length;
    // the signal comes back: nobody taps again, the kept row goes by itself
    net.down = false;
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect.poll(kept, { timeout: 15000 }).toBe(0);
    const after = tries.slice(before).filter((b) => b.action === 'add_session');
    expect(after).toHaveLength(1);                                     // sent once, not twice
    expect(after[0].request_id || after[0].requestId).toBe(rid);       // same id: the script cannot save it twice
    expect(after[0].fields).toMatchObject({ check_type_id: 'cty-round_presence-1', outcome: 'recorded' });
    await page.waitForTimeout(500);
    expect(tries.slice(before).filter((b) => b.action === 'add_session')).toHaveLength(1);
  });

  test('Present on a script that does not know the one-row save yet is kept, never refused, and the line says it saves after the next script update @regression', async ({ page, guard }) => {
    await open(page, guard);
    let knows = false;
    const bodies = await saves(page, (b) => (b.action === 'add_session' && !knows ? { ok: false, code: 'BAD_REQUEST', message: 'Unknown action.' } : { ok: true, result: { status: 'saved', id: 'clg-day' } }));
    await page.evaluate(() => {
      T['BLD-check_type.csv'] = (T['BLD-check_type.csv'] || []).concat([{ id: 'cty-round_presence-1', type_key: 'round_presence', label: 'Present', target: 'dog', active: 'true', effective_from: '2026-01-01', source: 'Pretend' }]);
      go('round');
    });
    const here = page.locator('button[data-here]').first();
    const sid = await here.getAttribute('data-here'), area = await here.getAttribute('data-area');
    await here.click();
    await page.evaluate(() => presentSendAll());
    await expect.poll(() => bodies.length).toBe(1);
    await expect(page.locator(`[data-hsave="${area}|${sid}"]`)).toContainText('Present saves after the next script update');
    await expect(page.locator('#hub-outbox [data-outbox-later="1"]')).toContainText('Present saves after the next script update');
    expect(await page.evaluate(() => localStorage.getItem('cdhub.outbox.refused'))).toBeNull();
    expect(JSON.parse(await page.evaluate(() => localStorage.getItem('cdhub.outbox'))).map((x) => x.body.action)).toEqual(['add_session']);
    await expect(here).toHaveAttribute('aria-pressed', 'true');   // kept: the tap stays
    knows = true;   // the script is updated
    await page.evaluate(() => hubFlush());
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cdhub.outbox'))).toBeNull();
  });

  test('a slow save says it is saving and can take up to a minute, never Not saved; an already-saved answer shows as saved @regression @live', async ({ page, guard }) => {
    await open(page, guard);
    let release, dup = false;
    const gate = new Promise((r) => { release = r; });
    const bodies = [];
    await page.route(SINK, async (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); bodies.push(b);
      if (!dup) await gate;   // the save script is slow (9-16 s live)
      const out = dup ? { ok: false, code: 'DUPLICATE', message: 'This looks like the same entry as one already saved.' } : { ok: true, result: { status: 'saved', id: 'ar-new', at: '2026-11-11T09:00:00Z' } };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out) });
    });
    await page.evaluate(() => go('round'));
    await page.locator('#rdate').fill('2026-11-11');
    await page.locator('#rdate').dispatchEvent('change');
    const min = page.locator('.tmin[data-slot="am"]').first();
    const area = await min.getAttribute('data-area');
    const max = page.locator(`.tmax[data-area="${area}"][data-slot="am"]`);
    await min.fill('11.3'); await min.blur();
    await max.fill('13.2'); await max.blur();
    await expect.poll(() => bodies.length).toBe(1);
    const line = page.locator('.tmp').first();
    await expect(line).toContainText('Saving\u2026 (can take up to a minute)');
    await expect(line).not.toContainText('Not saved');
    release();
    await expect(line).toContainText(/Saved \d\d:\d\d/);
    dup = true;   // a reading the records already hold is answered DUPLICATE: it is saved
    await page.locator(`.tmin[data-area="${area}"][data-slot="pm"]`).fill('12.0');
    await page.locator(`.tmin[data-area="${area}"][data-slot="pm"]`).blur();
    await page.locator(`.tmax[data-area="${area}"][data-slot="pm"]`).fill('14.0');
    await page.locator(`.tmax[data-area="${area}"][data-slot="pm"]`).blur();
    await expect.poll(() => bodies.length).toBe(2);
    await expect(line).toContainText('Saved (already in the records)');
    await expect(line).not.toContainText('Not saved');
  });

  test('Round "add a dog": puppies under their litter heading, a whole-litter-with-dam choice, cabin names not codes', async ({ page, guard }) => {
    await open(page, guard);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');   // the later reads reset CD.litters: set the pretend litter after them
    await page.evaluate(() => {
      const born = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
      CD.litters = [{ id: 'lit-x', dam_subject_id: 'sub-x1' }];
      ['Pretend Pup A', 'Pretend Pup B'].forEach((n, i) => { const d = { id: 'sub-p' + i, name: n, birthLitter: 'lit-x', dob: born, sex: 'Female', state: 'Active', classification: '', area_id: '', off: '', treats: [], weights: [], findings: [], dna: [], vacc: [], littersAsDam: [] }; CD.dogs.push(d); CD._byId[d.id] = d; });
    });
    const html = await page.evaluate(() => roundPickOptions(CD.dogs.filter((d) => !d.birthLitter), [], { 'sub-x2': (CD.allAreas[0] || { id: 'a' }).id }, 'other'));
    expect(html).toContain('<optgroup label="Pretend Dam One litter">');
    expect(html).toContain('value="litter:lit-x">Whole litter with Pretend Dam One (2)');
    expect(html).toContain('Pretend Pup A');
    expect(html).not.toMatch(/in area-/);
  });
});
