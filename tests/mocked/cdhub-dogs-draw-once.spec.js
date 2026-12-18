// Dogs opens slowly (18 Dec 2026, profile on invented live-sized rows on an emulated device, 4G, CPU 4x: the Dogs page
// showed at about 24 s and drawing its cards took over 6 s). Every card built the jobs view about three times, each build
// made a new London date formatter, each dog read the whole job log again, and every photo was measured even with no turn.
// Now one draw builds the jobs view and reads the log once, the date formatter is made once (the day still changes at
// midnight), and only a turned photo is measured. The page drawn is the same as before, byte for byte (golden below,
// captured from the code before this change). Invented dogs, rooms and rows only.
const fs = require('fs');
const path = require('path');
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const { partsFor } = require('../support/lazy');

const NOW = new Date('2026-12-10T12:00:00Z');   // a fixed clock, so the golden page never moves with the real date
const day = (n) => { const t = new Date('2026-12-10T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const GOLDEN = path.join(__dirname, '..', 'fixtures', 'job34', 'cdhub', 'dogs-draw-once.golden.html');
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,group,includes,asks_item,item_label,asks_amount,amount_unit';
const DOGS = ['sub-d1', 'sub-d2', 'sub-d3', 'sub-p1', 'sub-p2'];

function world(w) {
  put(w, 'BLD-area.csv', csv('id,tenant_id,code,grouping,group_sort,area_value,area_unit_id,m2_confirmed,m2_note,use,source',
    ['ar-1,t,Room 1,Block A,1,12,u-m2,yes,,Housing,invented', 'ar-2,t,Room 2,Block A,1,12,u-m2,yes,,Housing,invented']));
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,birth_litter_id', [
    'sub-d1,t,Dog A,Female,2020-01-01,Breeding Female,entire,', 'sub-d2,t,Dog B,Male,2019-05-01,Stud,entire,',
    'sub-d3,t,Dog C,Female,2021-03-01,Breeding Female,entire,', 'sub-p1,t,Pup A,Male,2026-10-01,Pup,entire,lit-1',
    'sub-p2,t,Pup B,Female,2026-10-01,Pup,entire,lit-1']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', DOGS.map((d, i) => `s${i},t,${d},Active`)));
  put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note',
    DOGS.map((d, i) => `o${i},t,${d},${i % 2 ? 'ar-2' : 'ar-1'},,${i > 2 ? '2026-10-01' : '2025-01-01'},,,`)));
  put(w, 'BLD-litter.csv', csv('id,tenant_id,dam_subject_id,sire_subject_id,born_on,notes', ['lit-1,t,sub-d1,sub-d2,2026-10-01,']));
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-p,t,round.presence,Present,dog,2020-01-01,true,,Daily checks,,,,,',
    'ct-h,t,health_check_all,Health check,dog,2020-01-01,true,1,Daily checks,,,,,',
    'ct-bbc,t,brush_bath_clip,"Brush, bath, clip",dog,2020-01-01,true,42,Grooming,,,,,',
    'ct-fg,t,full_groom,Full groom,dog,2020-01-01,true,84,Grooming,mini_groom,,,,',
    'ct-mg,t,mini_groom,Mini groom,dog,2020-01-01,true,42,Grooming,,,,,',
    'ct-net,t,nails_ears_teeth,"Nails, ears, teeth",dog,2020-01-01,true,30,Health,,,,,',
    'ct-par,t,parasites,"Flea, worm and tapeworm",dog,2020-01-01,true,,Parasites and medicine,,true,Product,,',
    'ct-chip,t,microchip_check,Microchip checked,dog,2020-01-01,true,365,Records and ID,,,,,',
    'ct-pchip,t,puppy_microchip,Puppy microchips,litter,2020-01-01,true,56,,,,,,',
    'ct-deep,t,deep_clean,Deep clean,area,2020-01-01,true,14,,,,,,']));
  const rows = [];
  for (let i = 0; i < 120; i++) {
    const d = day(-i);
    rows.push(`p${i},t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,${i === 3 ? 'sub-d1|sub-d2' : DOGS.join('|')},${i === 5 ? 'sub-d3:not_here:at the vet' : ''}`);
    if (i) rows.push(`h${i},t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,${DOGS.join('|')},${i === 2 ? 'sub-d2:concern:sore paw' : ''}`);
  }
  rows.push(`b1,t,ct-bbc,,sub-d1,,,ok,${day(-54)}T09:00:00Z,,${day(-54)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`b2,t,ct-bbc,,sub-d2,,,ok,${day(-42)}T09:00:00Z,,${day(-42)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`f1,t,ct-fg,,sub-d3,,,ok,${day(-20)}T09:00:00Z,,${day(-20)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`n1,t,ct-net,,sub-d1,,,ok,${day(-2)}T09:00:00Z,,${day(-2)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`pa1,t,ct-par,,sub-d2,Product A,,ok,${day(-18)}T09:00:00Z,,${day(-18)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`c1,t,ct-chip,,sub-d3,,,ok,${day(-10)}T09:00:00Z,,${day(-10)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`dc1,t,ct-deep,ar-1,,,,ok,${day(-3)}T09:00:00Z,,${day(-3)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  put(w, 'BLD-check_log.csv', csv(LOG_H, rows));
  // photos: a main photo for three dogs (Dog B's turned 90 degrees), and a gallery photo for Dog A
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', [
    'fil-1,t,photo,DRIVEdogA0001,,image/jpeg,,,2026-06-02,,camera,owner,2026-06-02T10:00:00Z',
    'fil-2,t,photo,DRIVEdogB0002,,image/jpeg,,,2026-06-02,,camera,owner,2026-06-02T10:00:00Z',
    'fil-3,t,photo,DRIVEdogC0003,,image/jpeg,,,2026-06-02,,camera,owner,2026-06-02T10:00:00Z',
    'fil-4,t,photo,DRIVEdogA0004,,image/jpeg,,,2026-01-01,,camera,owner,2026-01-01T10:00:00Z']));
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on,end_reason', [
    'm1,t,subjects,sub-d1,files,fil-1,main,,,2026-06-02,,dog card,owner,2026-06-02T11:00:00Z,',
    'm2,t,subjects,sub-d2,files,fil-2,main,,,2026-06-02,,dog card,owner,2026-06-02T11:00:00Z,',
    'm3,t,subjects,sub-d3,files,fil-3,main,,,2026-06-02,,dog card,owner,2026-06-02T11:00:00Z,',
    'l1,t,subjects,sub-d1,files,fil-1,gallery,,,2026-06-02,,dog card,owner,2026-06-02T10:00:00Z,',
    'l4,t,subjects,sub-d1,files,fil-4,gallery,,,2026-01-01,,dog card,owner,2026-01-01T10:00:00Z,']));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'k1,t,link_kind.gallery,Photos,2026-01-01,Sample,,,,', 'k2,t,link_kind.main,Main photo,2026-01-01,Sample,,,,',
    'k3,t,photo.rotate.fil-2,90,2026-06-03,Sample,,,,']));
  for (const id of ['DRIVEdogA0001', 'DRIVEdogB0002', 'DRIVEdogC0003', 'DRIVEdogA0004']) { w.file(id, id + '.png', '', { mimeType: 'image/png' }); w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png'; }
}

async function openDogs(page, guard) {
  await page.clock.setFixedTime(NOW);
  world(guard.world);
  await page.setViewportSize({ width: 390, height: 760 });
  await HUBS.cdhub.open(page, guard);
  await page.waitForFunction(() => window.LOAD && LOAD.state === 'ok' && LOAD.later === 'ok' && !READING);
  await partsFor(page, 'dogs');
  await page.evaluate(() => go('dogs'));
  await expect(page.locator('#rows article.dc')).toHaveCount(5);
  await expect(page.locator('#rows [data-diet-wait]')).toHaveCount(0);   // the food line's part has come
}

// the cards as drawn, without the photo-loading state (that depends on when each picture arrives)
const drawn = (page) => page.evaluate(() => { drawDogs(); return document.getElementById('rows').innerHTML; })
  .then((h) => h.replace(/ (src|data-loaded|style|data-rot|data-wired|data-tried|data-gt|data-fallback)="[^"]*"/g, '').replace(/dogphoto off/g, 'dogphoto').replace(/ class="off"/g, ''));

test('the Dogs page is drawn exactly as before: same cards, jobs, litters and photos, byte for byte @regression', async ({ page, guard }) => {
  await openDogs(page, guard);
  const h = await drawn(page);
  expect((h.match(/<img class="dogphoto" alt="" data-photo-id="/g) || []).length).toBe(3);   // three dogs' photos (Dog B's turned)
  expect(h).toContain('data-dj-grp="Grooming"');   // the dogs' jobs are on the cards
  if (process.env.DOGS_GOLDEN_WRITE) fs.writeFileSync(GOLDEN, h);   // only from the commit before a deliberate card change
  expect(h.length).toBe(fs.readFileSync(GOLDEN, 'utf8').length);
  expect(h === fs.readFileSync(GOLDEN, 'utf8')).toBe(true);
  expect(await drawn(page)).toBe(h);   // a second draw: the same again
});

test('one Dogs draw builds the jobs view once, and the next draw builds it again with the new rows @regression', async ({ page, guard }) => {
  await openDogs(page, guard);
  const n = await page.evaluate(() => {
    const f = BLDSopRecords.withSop; let calls = 0;
    BLDSopRecords.withSop = function () { calls++; return f.apply(this, arguments); };
    const out = [];
    drawDogs(); out.push(calls); calls = 0;
    drawDogs(); out.push(calls);
    return out;
  });
  expect(n).toEqual([1, 1]);
  // a Brush, bath, clip saved now: the next draw shows it (nothing kept from the last draw)
  const late = page.locator('#rows article.dc[data-dog="sub-d1"] [data-ddue="brush_bath_clip"] [data-ddue-state="late"]');
  await expect(late).toHaveCount(1);
  await page.evaluate((d) => { T['BLD-check_log.csv'] = T['BLD-check_log.csv'].concat([{ id: 'b9', tenant_id: 't', check_type_id: 'ct-bbc', subject_id: 'sub-d1', outcome: 'ok', happened_at: d + 'T10:00:00Z', taken_at: d + 'T10:00:00Z', taken_by: 'Staff A' }]); drawDogs(); }, day(0));
  await expect(late).toHaveCount(0);
});

test('one Dogs draw reads the job log once for every dog, and each dog is worked out from that one read @regression', async ({ page, guard }) => {
  await openDogs(page, guard);
  const r = await page.evaluate(() => {
    const prep = BLDDue.prepare, ft = BLDDue.forTarget, made = [], seen = [];
    BLDDue.prepare = function () { const p = prep.apply(this, arguments); made.push(p); return p; };
    BLDDue.forTarget = function (types, logs, target, today, visits, o) { seen.push({ p: o && o.prep, ok: !!(o && o.prep && o.prep.logs === logs && o.prep.types === types && o.prep.today === today) }); return ft.apply(this, arguments); };
    try { drawDogs(); } finally { BLDDue.prepare = prep; BLDDue.forTarget = ft; }
    return { made: made.length, calls: seen.length, same: seen.every((s) => s.p && s.p === made[0]), valid: seen.every((s) => s.ok) };
  });
  expect(r.made).toBe(1);
  expect(r.calls).toBeGreaterThanOrEqual(5);
  expect(r.same).toBe(true);
  expect(r.valid).toBe(true);
});

test('a dog photo with no turn is never measured; a turned one still is @regression', async ({ page, guard }) => {
  await openDogs(page, guard);
  const reads = await page.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth'), e = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight');
    let n = 0;
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get() { n++; return d.get.call(this); } });
    Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get() { n++; return e.get.call(this); } });
    const img = document.querySelector('#rows article.dc[data-dog="sub-d1"] img.dogphoto'), out = {};
    try {
      applyTurn(img, 0); out.none = n; out.noneCss = img.style.cssText; n = 0;
      applyTurn(img, 90); out.turned = n; out.turnedCss = img.style.cssText;
    } finally { Object.defineProperty(Element.prototype, 'clientWidth', d); Object.defineProperty(Element.prototype, 'clientHeight', e); }
    return out;
  });
  expect(reads.none).toBe(0);
  expect(reads.noneCss).toBe('');
  expect(reads.turned).toBeGreaterThan(0);
  expect(reads.turnedCss).toContain('rotate(90deg)');
});

test("today's London date makes its formatter once, however often it is asked @regression", async ({ page, guard }) => {
  await openDogs(page, guard);
  const made = await page.evaluate(() => {
    const D = Intl.DateTimeFormat; let n = 0;
    Intl.DateTimeFormat = new Proxy(D, { construct(t, a) { if (a[1] && a[1].timeZone === 'Europe/London') n++; return Reflect.construct(t, a); } });
    try { for (let i = 0; i < 500; i++) todayLondon(); } finally { Intl.DateTimeFormat = D; }
    return n;
  });
  expect(made).toBeLessThanOrEqual(1);
  await page.clock.setFixedTime(new Date(NOW.getTime() + 5000));   // later: the same formatter
  expect(await page.evaluate(() => { const D = Intl.DateTimeFormat; let n = 0;
    Intl.DateTimeFormat = new Proxy(D, { construct(t, a) { if (a[1] && a[1].timeZone === 'Europe/London') n++; return Reflect.construct(t, a); } });
    try { todayLondon(); todayLondon(); } finally { Intl.DateTimeFormat = D; }
    return n; })).toBe(0);
  expect(await page.evaluate(() => todayLondon())).toBe('2026-12-10');
});

test("today's London date turns over right at midnight, winter and summer: never yesterday's day kept @regression", async ({ page, guard }) => {
  await openDogs(page, guard);
  const at = async (iso) => { await page.clock.setFixedTime(new Date(iso)); return page.evaluate(() => [todayLondon(), todayLondon()]); };
  expect(await at('2026-12-10T23:59:59.999Z')).toEqual(['2026-12-10', '2026-12-10']);
  expect(await at('2026-12-11T00:00:00.000Z')).toEqual(['2026-12-11', '2026-12-11']);   // GMT: midnight is 00:00 UTC
  expect(await at('2027-07-01T22:59:59.950Z')).toEqual(['2027-07-01', '2027-07-01']);
  expect(await at('2027-07-01T23:00:00.000Z')).toEqual(['2027-07-02', '2027-07-02']);   // BST: midnight is 23:00 UTC
  expect(await at('2027-07-01T22:59:59.999Z')).toEqual(['2027-07-01', '2027-07-01']);   // the clock put back: the day goes back too
});
