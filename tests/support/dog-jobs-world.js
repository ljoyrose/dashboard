// The dog card's jobs, grouped (the owner approved the design 2 Dec 2026): one invented dog with daily jobs (a miss, a not
// here day, a concern), repeating jobs late, due today and up to date, and as-needed jobs. Invented dogs and rows only.
const { SINK, csv, put } = require('./dog-photo-world');
const { partsFor } = require('./lazy');

const london = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
const TODAY = london(new Date());
const day = (n) => { const t = new Date(TODAY + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded,litter_id,note_for_id,item_id,time_given,grant_id,counts_due,covered_ids,exceptions';
const TYPE_H = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,group,includes,asks_item,item_label,asks_amount,amount_unit';

function world(w, opts) {
  const o = opts || {};
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-g1,t,Dog A,Female,2020-01-01,Breeding Female,entire', 'sub-g2,t,Dog B,Male,2020-01-01,Stud,entire']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active', 's2,t,sub-g2,Active']));
  if (!o.noRoom) put(w, 'BLD-occupancy.csv', csv('id,tenant_id,subject_id,area_id,off_site_kind,moved_in,moved_out,classification,classification_note', ['oc1,t,sub-g1,area-dj1,,2020-01-01,,,', 'oc2,t,sub-g2,area-dj1,,2020-01-01,,,'].concat(o.occ || [])));   // in a room, so on the round (15 Dec 2026)
  put(w, 'BLD-check_type.csv', csv(TYPE_H, [
    'ct-p,t,round.presence,Present,dog,2020-01-01,true,,Daily checks,,,,,',
    'ct-h,t,health_check_all,Health check,dog,2020-01-01,true,1,Daily checks,,,,,',
    'ct-x,t,exercise_all,Exercise and play,dog,2020-01-01,true,1,Daily checks,,,,,',
    'ct-bbc,t,brush_bath_clip,"Brush, bath, clip",dog,2020-01-01,true,42,Grooming,,,,,',
    'ct-ear,t,ear_strip,Ear strip,dog,2020-01-01,true,42,Grooming,,,,,',
    'ct-fg,t,full_groom,Full groom,dog,2020-01-01,true,84,Grooming,mini_groom,,,,',
    'ct-mg,t,mini_groom,Mini groom,dog,2020-01-01,true,42,Grooming,,,,,',
    'ct-sh,t,full_shave,Full shave,dog,2020-01-01,true,,Grooming,,,,,',
    'ct-wt,t,weight_condition,Weight and condition,dog,2020-01-01,true,30,Health,,,,true,kg',
    'ct-net,t,nails_ears_teeth,"Nails, ears, teeth",dog,2020-01-01,true,30,Health,,,,,',
    'ct-par,t,parasites,"Flea, worm and tapeworm",dog,2020-01-01,true,,Parasites and medicine,,true,Product,,',
    'ct-med,t,medicine,Medicine given,dog,2020-01-01,true,,Parasites and medicine,,true,Medicine,true,dose',
    'ct-chip,t,microchip_check,Microchip checked,dog,2020-01-01,true,365,Records and ID,,,,,',
    'ct-seas,t,season,In season,dog,2020-01-01,true,,,,,,,'
  ].concat(o.types || [])));
  const rows = [];
  for (let i = 0; i < 400; i++) {
    const d = day(-i);
    if (i === 0) { rows.push(`p0,t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,sub-g1|sub-g2,`); rows.push(`h0,t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,sub-g1|sub-g2,`); continue; }   // exercise not yet today
    const pres = i === 7 ? 'sub-g2' : i === 4 ? 'sub-g2' : 'sub-g1|sub-g2';   // 7 days ago left out; 4 days ago not here
    rows.push(`p${i},t,ct-p,,,present,,recorded,${d}T08:00:00Z,,${d}T08:00:00Z,Staff A,,,tapped,,,,,,,${pres},${i === 4 ? 'sub-g1:not_here:at the vet' : ''}`);
    rows.push(`h${i},t,ct-h,,,,,ok,${d}T09:00:00Z,,${d}T09:00:00Z,Staff B,,,tapped,,,,,,,sub-g1|sub-g2,${i === 1 ? 'sub-g1:concern:sore paw' : i === 90 ? 'sub-g1:concern:old cut' : ''}`);
    rows.push(`x${i},t,ct-x,,,,,ok,${d}T10:00:00Z,,${d}T10:00:00Z,Staff B,,,tapped,,,,,,,sub-g1|sub-g2,`);
  }
  rows.push(`b1,t,ct-bbc,,sub-g1,,,ok,${day(-54)}T09:00:00Z,,${day(-54)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);   // 42 days: 12 late
  rows.push(`e1,t,ct-ear,,sub-g1,,,ok,${day(-42)}T09:00:00Z,,${day(-42)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);   // due today
  rows.push(`f1,t,ct-fg,,sub-g1,,,ok,${day(-20)}T09:00:00Z,,${day(-20)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`m1,t,ct-mg,,sub-g1,,,ok,${day(-10)}T09:00:00Z,,${day(-10)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`s1,t,ct-sh,,sub-g1,,,ok,${day(-120)}T09:00:00Z,,${day(-120)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`n1,t,ct-net,,sub-g1,,,ok,${day(-2)}T09:00:00Z,,${day(-2)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`pa1,t,ct-par,,sub-g1,Product A,,ok,${day(-18)}T09:00:00Z,,${day(-18)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  rows.push(`c1,t,ct-chip,,sub-g1,,,ok,${day(-10)}T09:00:00Z,,${day(-10)}T09:00:00Z,Staff A,,,tapped,,,,,,,,`);
  put(w, 'BLD-check_log.csv', csv(LOG_H, rows.concat(o.extra || [])));
}
async function openCard(page, HUBS, guard, id, opts) {
  world(guard.world, opts);
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await partsFor(page, 'dogs');   // the Dogs page's on-demand parts (job calendar, Breed Better, Enquiries) before the card
  await page.evaluate((d) => go('dogs/' + d), id || 'sub-g1');
  const c = page.locator('#rows article.dc[data-dog="' + (id || 'sub-g1') + '"]');
  return c;
}
module.exports = { world, openCard, day, TODAY, SINK };
