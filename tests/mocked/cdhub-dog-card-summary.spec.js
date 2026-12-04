// CD Hub dog card summary (the owner's dog card mock-up, 7 Nov 2026): weight change, last medication date,
// DNA clear/carrier/affected pills, and litters as dam with a link. Invented rows only. Dates as "2 Mar 2026" (13 Nov 2026).
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { londonDay: londonDayFromToday } = require('../support/london-day');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status,size_band', [
  'sub-x1,t,Pretend Dam One,Female,2021-01-01,Breeding Female,entire,',
  'sub-x2,t,Pretend Stud Two,Male,2022-01-01,Stud,entire,'
]);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active']);
const WEIGHT = csv('id,subject_id,performed_on,weight_kg,unit,body_condition_score,bcs_scale,source', [
  'w1,sub-x1,2026-01-01,8.1,kg,,,Pretend',
  'w2,sub-x1,2026-01-12,8.4,kg,5,9,Pretend',
  'w3,sub-x2,2026-02-01,14.6,kg,,,Pretend',
  'w4,sub-x2,2026-02-15,14.1,kg,,,Pretend'
]);
const DISPENSE = csv('id,subject_id,given_on,product,presentation,dose_volume,route,source', [
  'm1,sub-x1,2026-10-01,Pretend Wormer,,1 tab,Oral,Pretend',
  'm2,sub-x1,2026-11-03,Pretend Spot-on,,1 pipette,Topical,Pretend'
]);
const DNA = csv('id,subject_id,marker_code,genotype,copies,interpretation,ruling_needed,lab,tested_on', [
  'd1,sub-x1,PRA,N/N,0,Clear,,Pretend Lab,2025-03-01',
  'd2,sub-x1,VWD,N/M,1,Carrier,,Pretend Lab,2025-03-01',
  'd3,sub-x1,DM,M/M,2,,,Pretend Lab,2025-03-01'
]);
// 4 Dec 2026: a result is read only against its marker row; a test not in the list is "Not read"; a hidden or beta
// marker (the owner: "remove all CDDY and IVDD results, it's beta only") and its results are not shown. Invented codes.
const MARKER = csv('id,code,name,status', ['mk1,PRA,Pretend marker one,', 'mk2,VWD,Pretend marker two,', 'mk3,DM,Pretend marker three,', 'mk4,HIDX,Pretend beta marker,beta']);
const LITTER = csv('id,dam_subject_id,sire_subject_id,born_on,notes', [
  'lit-1,sub-x1,sub-x2,2023-11-20,',
  'lit-2,sub-x1,sub-x2,2025-06-02,'
]);

function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}

test('a parasite dose is on the dog card medications, once, newest first @regression', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-subject.csv', SUBJECT);
  put(w, 'BLD-subject_status.csv', STATUS);
  put(w, 'BLD-dispense.csv', csv('id,subject_id,given_on,product,dose_volume,route,note', [
    'm1,sub-x1,2026-11-01,Moxiclear,1 pipette,Topical,'
  ]));
  put(w, 'BLD-check_type.csv', csv('id,tenant_id,type_key,label,target,active,effective_from', [
    'cty-parasites-1,t,parasites,Flea worm and tick,dog,true,2026-01-01',
    'ct-med,t,medicine,Medicine given,dog,true,2026-01-01'
  ]));
  put(w, 'BLD-check_log.csv', csv('id,tenant_id,check_type_id,subject_id,item,amount,outcome,happened_at,note,taken_by', [
    'clg-1,t,cty-parasites-1,sub-x1,Moxiclear,1 pipette,ok,2026-11-01T12:00:00Z,backfill 25 Nov,Owner A',
    'clg-2,t,cty-parasites-1,sub-x1,Panacur,4.5 ml,ok,2026-11-20T12:00:00Z,with food,Owner A',
    'clg-3,t,ct-med,sub-x1,Propofol,2 ml,ok,2026-11-21T12:00:00Z,vet procedure,Owner A'
  ]));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-x1'));
  const card = page.locator('#rows article.dc');
  await expect(card.locator('[data-k="meds"]')).toContainText('2 medications');
  await card.locator('details.meds > summary').click();
  const rows = card.locator('details.meds .med-dose');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('Panacur');
  await expect(rows.nth(1)).toContainText('Moxiclear');
  await expect(card.locator('details.meds')).not.toContainText('Propofol');
  await expect(card.locator('details.meds')).not.toContainText('backfill');
});

test.describe('CD Hub dog card summary', () => {
  test('weight change, last medication, DNA pills and litters as dam', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT);
    put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-weight.csv', WEIGHT);
    put(w, 'BLD-dispense.csv', DISPENSE);
    put(w, 'BLD-dna_result.csv', DNA);
    put(w, 'BLD-dna_marker.csv', MARKER);
    put(w, 'BLD-litter.csv', LITTER);
    await HUBS.cdhub.open(page, guard);

    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await expect(card).toHaveCount(1);
    await expect(card.locator('[data-k="weight"]')).toHaveText('8.4 kg ↑ 0.3 · 12 Jan 2026 BCS 5');
    await expect(card.locator('[data-k="bcs"]')).toHaveAttribute('title', 'BCS 5/9 on 12 Jan 2026');
    await expect(card.locator('[data-k="meds"]')).toHaveText('2 medications · last 3 Nov 2026');
    await expect(card.locator('[data-k="dna"] [data-dna="clear"]')).toHaveText('PRA clear');
    await expect(card.locator('[data-k="dna"] [data-dna="carrier"]')).toHaveText('VWD carrier');
    await expect(card.locator('[data-k="dna"] [data-dna="affected"]')).toHaveText('DM affected');
    await expect(card.locator('[data-k="litters"]')).toHaveText('2 litters · last 2 Jun 2025');

    // layout A (the owner 12 Nov 2026): weight, medications and chip show; DNA, litters and the rest sit behind More
    await expect(card.locator('[data-k="weight"]')).toBeVisible();
    await expect(card.locator('[data-k="meds"]')).toBeVisible();
    await expect(card.locator('.dc-sects > [data-k="chip"]')).toBeVisible();   // a plain line now, not a fold (12 Nov)
    await expect(card.locator('[data-k="more"]')).not.toHaveAttribute('open', '');
    await expect(card.locator('[data-k="dna"]')).toBeHidden();
    await expect(card.locator('[data-k="litters"]')).toBeHidden();
    await card.locator('[data-k="more"] > summary').click();
    await expect(card.locator('[data-k="dna"]')).toBeVisible();
    await card.locator('[data-dam-link]').click();
    await expect(page).toHaveURL(/#\/litters\/sub-x1$/);
    await expect(page.locator('#lm')).toHaveValue('sub-x1');

    // a weight drop shows a down arrow; a dog with no litters, meds or DNA shows no such rows
    await page.evaluate(() => go('dogs/sub-x2'));
    const stud = page.locator('#rows article.dc');
    await expect(stud.locator('[data-k="weight"]')).toHaveText('14.1 kg ↓ 0.5 · 15 Feb 2026');
    await expect(stud.locator('[data-k="meds"]')).toHaveText('no medications');
    await expect(stud.locator('[data-k="dna"]')).toHaveCount(0);
    await expect(stud.locator('[data-k="litters"]')).toHaveCount(0);
  });

  test('header: DOB and Colour labels, a small room icon on a phone, status chips folded into Filter', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT);
    put(w, 'BLD-subject_status.csv', STATUS);
    await page.setViewportSize({ width: 390, height: 800 });
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await expect(card.locator('[data-k="dob"]')).toHaveText('\u00b7 DOB 1 Jan 2021');
    await expect(card.locator('[data-k="colour"]')).not.toContainText('Colour');   // the word itself is gone (12 Nov)
    const box = await card.locator('.dc-info .ricon').boundingBox();
    expect(box.width).toBeLessThanOrEqual(16);
    expect(box.height).toBeLessThanOrEqual(16);
    await page.evaluate(() => go('dogs'));
    await expect(page.locator('.sfb').first()).toBeHidden();
    await page.locator('[data-fpanel="fp-dogs"]').click();
    await expect(page.locator('.sfb').first()).toBeVisible();
  });

  test('size from the latest weight: the owner\'s cut-off rows set the badge, the coloured line and the room check', async ({ page, guard }) => {
    const w = guard.world;
    const SUBJ = csv('id,tenant_id,name,sex,dob,kind,neuter_status,size_band', [
      'sub-x1,t,Pretend Dam One,Female,2021-01-01,Breeding Female,entire,10-25kg (medium)',
      'sub-x2,t,Pretend Stud Two,Male,2022-01-01,Stud,entire,',
      'sub-x3,t,Pretend No Weight,Female,2022-01-01,Breeding Female,entire,25kg+ (large)'
    ]);
    const RULES = csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', [
      'r1,t,size_colour.small,orange,2026-11-11,Pretend poster,,,',
      'r2,t,size_colour.medium,green,2026-11-11,Pretend poster,,,',
      'r3,t,size_from_kg.medium,10,2026-01-01,Pretend vet,,,',
      'r4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,',
      'r5,t,size_from_kg.large,12,2099-01-01,Pretend future row,,,'
    ]);
    put(w, 'BLD-subject.csv', SUBJ);
    put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-x2,Active', 's3,t,sub-x3,Active']));
    put(w, 'BLD-weight.csv', WEIGHT);
    put(w, 'BLD-breeding_rule.csv', RULES);
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await expect(card).toHaveAttribute('data-size', 'small');          // 8.4 kg beats the record's medium
    await expect(card).toHaveAttribute('data-size-from', 'weight');
    await expect(card.locator('[data-k="size"]')).toHaveText('Small');
    await expect(card.locator('[data-k="size"]')).toHaveAttribute('title', /8\.4 kg on 12 Jan 2026/);
    expect(await card.locator('.ph').evaluate((e) => getComputedStyle(e).borderTopWidth)).toBe('3px');   // the photo has the size-coloured frame (12 Nov)
    await page.evaluate(() => go('dogs/sub-x2'));
    await expect(page.locator('#rows article.dc')).toHaveAttribute('data-size', 'medium');   // 14.1 kg; the future row is not in force
    await page.evaluate(() => go('dogs/sub-x3'));
    await expect(page.locator('#rows article.dc')).not.toHaveAttribute('data-size', /./);  // no weight: no size (never the record, 12 Nov)
    await expect(page.locator('#rows [data-k="size"]')).toHaveCount(0);
    expect(await page.evaluate(() => roomDogs(['sub-x1', 'sub-x2']).map((d) => d.size))).toEqual(['small', 'medium']);
  });

  test('size words are the owner\'s size_label rows (newest in force); without them Small / Medium / Large', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Pretend Dam One,Female,2021-01-01,Breeding Female,entire']));
    put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']));
    put(w, 'BLD-weight.csv', csv('id,subject_id,performed_on,weight_kg', ['w1,sub-x1,2026-01-12,24.9']));
    put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', [
      'r3,t,size_from_kg.medium,10,2026-01-01,Pretend SOP,,,', 'r4,t,size_from_kg.large,25,2026-01-01,Pretend SOP,,,',
      'l1,t,size_label.medium,Pretend Old Word,2026-01-01,Pretend SOP,,,', 'l2,t,size_label.medium,Pretend Mid,2026-06-01,Pretend SOP,,,',
      'l3,t,size_label.medium,Pretend Future,2099-01-01,Pretend SOP,,,']));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const card = page.locator('#rows article.dc');
    await expect(card).toHaveAttribute('data-size', 'medium');   // 24.9 kg is medium; 25.0 counts as large (live row)
    await expect(card.locator('[data-k="size"]')).toHaveText('Pretend Mid');
    expect(await page.evaluate(() => [sizeName('small'), sizeName('large')])).toEqual(['Small', 'Large']);
  });

  test('a pup under puppy.under_weeks shows in the size_colour.puppy colour on its card and move chip; an adult keeps its size colour', async ({ page, guard }) => {
    const w = guard.world;
    const day = (n) => londonDayFromToday(-n);   // n whole London calendar days ago
    put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', [
      'sub-x1,t,Pretend Dam One,Female,2021-01-01,Breeding Female,entire', 'sub-p1,t,Pretend Pup One,Male,' + day(20) + ',Pup,entire',
      'sub-p2,t,Pretend Pup Two,Female,' + day(120) + ',Pup,entire']));
    put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active', 's2,t,sub-p1,Active', 's3,t,sub-p2,Active']));
    put(w, 'BLD-weight.csv', csv('id,subject_id,performed_on,weight_kg', ['w1,sub-x1,2026-01-12,8.4', 'w2,sub-p1,' + day(1) + ',2.1', 'w3,sub-p2,' + day(1) + ',9']));
    put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', [
      'r1,t,size_colour.small,orange,2026-01-01,Pretend poster,,,', 'r3,t,size_from_kg.medium,10,2026-01-01,Pretend vet,,,', 'r4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,',
      'p1,t,size_colour.puppy,purple,2026-01-01,Pretend owner rule,,,', 'p2,t,puppy.under_weeks,12,2026-01-01,Pretend owner rule,,,']));
    await HUBS.cdhub.open(page, guard);
    const frame = () => page.locator('#rows article.dc .ph').evaluate((e) => getComputedStyle(e).borderTopColor);
    await page.evaluate(() => go('dogs/sub-p1'));
    await expect(page.locator('#rows article.dc')).toHaveAttribute('data-pup', '1');
    expect(await frame()).toBe('rgb(128, 0, 128)');                                        // 20 days old: purple
    expect(await page.evaluate(() => dogMoveChip(CD._byId['sub-p1'], '', 'sub-p1'))).toMatch(/--sz:purple/);
    await page.evaluate(() => go('dogs/sub-p2'));
    await expect(page.locator('#rows article.dc')).not.toHaveAttribute('data-pup', /./);   // 120 days: past the puppy age
    expect(await frame()).toBe('rgb(255, 165, 0)');                                        // small (9 kg): orange
    await page.evaluate(() => go('dogs/sub-x1'));
    expect(await frame()).toBe('rgb(255, 165, 0)');
  });

  test('size: no cut-off rows means no size from weight; a row without a source does not count', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT);
    put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-weight.csv', WEIGHT);
    put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', [
      'r3,t,size_from_kg.medium,10,2026-01-01,,,,', 'r4,t,size_from_kg.large,25,2026-01-01,Pretend vet,,,']));
    await HUBS.cdhub.open(page, guard);
    expect(await page.evaluate(() => CD.sizeCut)).toBeNull();
    await page.evaluate(() => go('dogs/sub-x1'));
    await expect(page.locator('#rows article.dc')).not.toHaveAttribute('data-size', /./);
    await expect(page.locator('#rows [data-k="size"]')).toHaveCount(0);
  });

  test('vaccinations: count, last date, next due from the card (late marked), newest first inside', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT);
    put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-vaccination.csv', csv('id,tenant_id,subject_id,event_kind,product,product_shorthand,diseases_covered,batch,batch_use_by,given_on,route,administered_by,practice,titre_result,titre_lab,titre_protective,next_due_on_card,next_due_source,certificate_media_id,source,ruling_needed,note', [
      'v1,t,sub-x1,vaccination,Pretend Vax Long Name,PVX,DHP,,,2024-02-01,,,,,,,2025-02-01,Pretend card,,Pretend,,',
      'v2,t,sub-x1,vaccination,Pretend Vax Long Name,PVX,DHP,,,2025-02-03,,,,,,,2026-02-03,Pretend card,,Pretend,,',
      'v3,t,sub-x2,vaccination,Pretend Vax,PV,L4,,,2026-10-01,,,,,,,2099-10-01,Pretend card,,Pretend,,'
    ]));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const v = page.locator('#rows [data-k="vacc"]');
    await expect(v).toHaveText('2 vaccinations \u00b7 last 3 Feb 2025 due 3 Feb 2026');
    await expect(v.locator('[data-due]')).toHaveAttribute('data-due', 'late');
    await page.locator('#rows details.vacc').locator('xpath=ancestor::details[@data-k="more"]').first().locator('summary').first().click();
    await page.locator('#rows details.vacc summary').click();
    await expect(page.locator('#rows details.vacc .dcs-row').first()).toContainText('3 Feb 2025');
    await page.evaluate(() => go('dogs/sub-x2'));
    await expect(page.locator('#rows [data-k="vacc"] [data-due]')).toHaveAttribute('data-due', 'ok');
    // next due is blank by design on some rows: say so (licence audit 12 Nov, item 28)
    expect(await page.evaluate(() => { var d = CD._byId['sub-x2']; var keep = d.vacc; d.vacc = [{ on: '2026-10-01', product: 'PV', due: '' }]; var h = vaccRow(d); d.vacc = keep; return h; })).toContain('next due not entered');
  });

  test('DNA kind reads the lab words first, then the copy count', async ({ page, guard }) => {
    await HUBS.cdhub.open(page, guard);
    const k = await page.evaluate(() => { CD.markers = { tst: { code: 'TST' } };
      return [dnaKind({ code: 'TST', interp: 'Not affected' }), dnaKind({ code: 'TST', interp: 'Non-carrier' }), dnaKind({ code: 'TST', interp: 'At risk' }),
        dnaKind({ code: 'tst', copies: '1' }), dnaKind({ code: 'TST', copies: '', interp: 'B/b colour' })]; });
    expect(k).toEqual(['clear', 'clear', 'affected', 'carrier', '']);
  });

  test('a DNA test not in the marker list says Not read, never Clear; a hidden (beta) marker and its results are not shown @regression @live', async ({ page, guard }) => {
    const w = guard.world;
    put(w, 'BLD-subject.csv', SUBJECT); put(w, 'BLD-subject_status.csv', STATUS);
    put(w, 'BLD-dna_marker.csv', MARKER);
    put(w, 'BLD-dna_result.csv', csv('id,subject_id,marker_code,genotype,copies,interpretation,ruling_needed,lab,tested_on', [
      'd1,sub-x1,PRA,N/N,0,Clear,,Pretend Lab,2025-03-01', 'd2,sub-x1,UNLISTED-1,N/N,0,Clear,,Pretend Lab,2025-03-01', 'd3,sub-x1,hidx,N/M,1,Carrier,,Pretend Lab,2025-03-01']));
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs/sub-x1'));
    const dna = page.locator('#rows article.dc [data-k="dna"]');
    await expect(dna.locator('[data-dna="clear"]')).toHaveText('PRA clear');
    await expect(dna.locator('[data-dna="other"]')).toHaveText('UNLISTED-1 Not read');
    await expect(dna).not.toContainText('HIDX');
    await expect(dna.locator('.pill')).toHaveCount(2);
  });
});

test('Areas: a room\'s size columns come from its own capacity rows, never fixed kg bands', async ({ page, guard }) => {
  const w = guard.world;
  const AREA = csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', ['ar-a,t,Room A,A,1,10,u-m2,yes,,,', 'ar-b,t,Room B,A,1,8,u-m2,yes,,,']);
  put(w, 'BLD-area.csv', AREA);
  put(w, 'BLD-area_capacity.csv', csv('id,area_id,access_type,size_band,max_dogs,basis', [
    'c1,ar-a,limited,Pretend medium band (medium),2,', 'c2,ar-a,limited,Pretend small band (small),3,', 'c3,ar-a,limited,small + pups,1,']));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('areas/ar-a'));
  await expect(page.locator('[data-room="ar-a"] thead th')).toHaveText(['flap', 'Small', 'Medium', 'Small + pups']);
  await page.evaluate(() => go('areas/ar-b'));
  await expect(page.locator('[data-nolimits="ar-b"]')).toHaveText('no limits recorded');
});

test('Areas room card: limits as door-sign chips for the current flap mode, the table folded, a Print sign link', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', ['ar-a,t,Room A,A,1,10,u-m2,yes,,,']));
  put(w, 'BLD-area_access.csv', csv('id,area_id,access_type,reason', ['aa-a,ar-a,limited,invented']));
  put(w, 'BLD-area_capacity.csv', csv('id,area_id,access_type,size_band,max_dogs,basis', [
    'c1,ar-a,limited,Pretend (medium),2,', 'c2,ar-a,limited,Pretend (small),3,', 'c3,ar-a,limited,Pretend (large),0,', 'c4,ar-a,limited,small + pups,1,', 'c5,ar-a,free,Pretend (small),9,']));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by', ['r2,t,size_colour.medium,green,2026-11-11,Pretend poster,,,']));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('areas/ar-a'));
  const room = page.locator('[data-room="ar-a"]');
  await expect(room.locator('[data-k="limits"] .lim')).toHaveText(['3 small', 'or 2 medium']);
  await expect(room.locator('.lim[data-size="medium"]')).toHaveAttribute('style', /green/);
  await expect(room.locator('table')).toBeHidden();
  await room.locator('details.allfig summary').click();
  await expect(room.locator('table')).toBeVisible();
  await expect(room.locator('[data-print-sign="ar-a"]')).toHaveAttribute('href', 'staff/print/?sign=ar-a');
});

test('Areas room card: today\'s temperature line in the round\'s words, the limit from the band rows, and a history link', async ({ page, guard }) => {
  const w = guard.world;
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source', ['ar-a,t,Room A,A,1,10,u-m2,yes,,,', 'ar-b,t,Room B,A,1,8,u-m2,yes,,,']));
  put(w, 'BLD-temperature_band.csv', csv('id,band,age_from_days,age_to_days,min_temp,max_temp,basis,note', ['tb-1,Pretend adult,,,10,26,Pretend vet,']));
  put(w, 'BLD-thermometer.csv', csv('id,tenant_id,area_id,name', ['th-1,t,ar-a,Pretend left', 'th-2,t,ar-a,Pretend right']));
  put(w, 'BLD-area_reading.csv', csv('id,area_id,thermometer_id,min_c,max_c,period_start,taken_at,room_empty,corrects_id', [
    `rd-1,ar-a,th-1,12,15,${today}T08:00:00,${today}T08:05:00,,`,
    `rd-2,ar-a,th-1,9,15,${today}T18:00:00,${today}T18:05:00,,`,
    `rd-3,ar-a,th-2,12,14,${today}T08:00:00,${today}T08:05:00,,`]));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('areas/ar-a'));
  const t = page.locator('[data-temp="ar-a"]');
  await expect(t.locator('> div').first()).toContainText('Pretend left AM 12.0–15.0 ✓ · PM Outside 9.0–15.0');
  await expect(t.locator('[data-tstate="out"]')).toHaveClass(/pill no/);           // a ring, never a fill
  await expect(t.locator('> div').nth(1)).toContainText('Pretend right AM 12.0–14.0 ✓');
  await expect(t.locator('[data-temp-limit]')).toHaveText('Limit 10.0–26.0 °C');
  await expect(t.locator('a[href="./history.html"]')).toHaveText('Temperature history');
  await expect(t.locator('a[data-round-what="temp"]')).toHaveText('Add reading');   // the line also offers a reading (1 Dec 2026)
  await page.evaluate(() => go('areas/ar-b'));
  await expect(page.locator('[data-temp="ar-b"]')).toHaveCount(0);                    // no thermometer here: no line
});

test('dated limits: a past day uses the cut-offs in force then and the weight on or before it; room rows are read as at that day', async ({ page, guard }) => {
  const w = guard.world;
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'r1,t,size_from_kg.medium,10,2026-01-01,Pretend poster,,,,', 'r2,t,size_from_kg.large,25,2026-01-01,Pretend poster,,,,2026-06-30',
    'r3,t,size_from_kg.large,20,2026-07-01,Pretend council,,,,']));
  await HUBS.cdhub.open(page, guard);
  const r = await page.evaluate(() => {
    const d = { weights: [{ on: '2026-03-01', kg: 22 }, { on: '2026-11-01', kg: 9 }], size: '' };
    const cap = [{ area_id: 'z', access_type: 'free', size_band: 'small', max_dogs: '4', to_date: '2026-11-11' },
      { area_id: 'z', access_type: 'free', size_band: 'small', max_dogs: '3', from_date: '2026-11-12' }];
    const four = [1, 2, 3, 4].map((i) => ({ id: 'q' + i, size: 'small' }));
    return { march: sizeOn(d, '2026-03-15'), august: sizeOn(d, '2026-08-01'), nov: sizeOn(d, '2026-11-05'),
      on11: BLDCapacity.check({ areaId: 'z', access: 'free', capacity: cap, dogs: four, date: '2026-11-11' }).status,
      on12: BLDCapacity.check({ areaId: 'z', access: 'free', capacity: cap, dogs: four, date: '2026-11-12' }).status };
  });
  expect(r).toEqual({ march: 'medium', august: 'large', nov: 'small', on11: 'ok', on12: 'over' });   // 22 kg: medium under the 25 kg row, large under the 20 kg row
});
