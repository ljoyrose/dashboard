// LIVECHECK records, 14 Dec 2026: an isolation job (target room, every day, saved per dog, no room list) was on every dog
// card as "not yet today", and on every occupied room. An isolation job with no room list is for the isolation room
// (a room whose use starts "Isolation") and the dogs in it only; a room list set on the job still wins. Invented rows only.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { world, SINK } = require('../support/dog-jobs-world');
const { csv, put } = require('../support/dog-photo-world');
const { partsFor } = require('../support/lazy');

const TYPES = 'id,tenant_id,type_key,label,target,effective_from,active,every_days,group,site_scope,only_in_areas';
async function setUp(page, guard, only) {
  world(guard.world);
  put(guard.world, 'BLD-area.csv', csv('id,code,grouping,group_sort,use', ['area-r1,R1,rooms,1,room', 'area-iso,H2,rooms,2,Isolation']));
  put(guard.world, 'BLD-occupancy.csv', csv('subject_id,area_id,moved_in,moved_out,classification,off_site_kind', ['sub-g1,area-r1,2020-01-01,,,', 'sub-g2,area-iso,2020-01-01,,,']));
  const f = guard.world.files.find((x) => x.name === 'BLD-check_type.csv');
  put(guard.world, 'BLD-check_type.csv', csv(TYPES, f.content.trim().split(/\r?\n/).slice(1).map((l) => l.split(',').slice(0, 9).join(',') + ',,')
    .concat(['ct-iso,t,iso_checks,Pretend isolation check,area,2020-01-01,true,1,Daily checks,per_dog,' + (only || '')])));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
  await partsFor(page, 'dogs');
}
const card = async (page, id) => { await page.evaluate((d) => go('dogs/' + d), id); return page.locator('#rows article.dc[data-dog="' + id + '"] [data-k="daily"]'); };

test('an isolation job with no room list shows only on a dog in the isolation room, and only that room counts it @regression @live', async ({ page, guard }) => {
  await setUp(page, guard);
  const inRoom = await card(page, 'sub-g1');
  await expect(inRoom.locator('[data-dj-who]')).toBeVisible();
  await expect(inRoom).not.toContainText('Pretend isolation check');
  const inIso = await card(page, 'sub-g2');
  await expect(inIso).toContainText('Pretend isolation check');
  const rooms = await page.evaluate(() => {
    const v = jobsV(), on = (id) => BLDDue.forTarget(v.types, v.logs, { area_id: id, roomDogIds: ['x'] }, v.today, v.visits, { areas: v.areas }).some((j) => j.type_key === 'iso_checks');
    return { r1: on('area-r1'), iso: on('area-iso') };
  });
  expect(rooms).toEqual({ r1: false, iso: true });
});

test('a room list set on an isolation job still wins over the isolation room', async ({ page, guard }) => {
  await setUp(page, guard, 'area-r1');
  await expect(await card(page, 'sub-g1')).toContainText('Pretend isolation check');
  await expect(await card(page, 'sub-g2')).not.toContainText('Pretend isolation check');
});

// OV13 audit, 14 Dec 2026: an iso_ job is judged by the rooms the caller passes (opts.areas, or a room's own use). Every
// call of forTarget in the page code passes its options (6th argument), so none falls back to "rooms not known".
test('every forTarget call in the page code passes its options, so isolation rooms are known @regression', () => {
  const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../../cdhub'), bad = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!/^(test|tests|node_modules)$/.test(e.name)) walk(p); return; }
    if (!/\.(js|html)$/.test(e.name)) return;
    const src = fs.readFileSync(p, 'utf8');
    let at = 0;
    while ((at = src.indexOf('forTarget(', at)) >= 0) {
      const before = src.slice(Math.max(0, at - 9), at);
      at += 10;
      if (/function\s*$/.test(before) || /\*\s*$|jobs: BLDDue\.$/.test(src.slice(Math.max(0, at - 30), at - 10))) continue;
      let depth = 1, commas = 0, i = at;
      for (; i < src.length && depth; i++) { const ch = src[i]; if ('([{'.includes(ch)) depth++; else if (')]}'.includes(ch)) depth--; else if (ch === ',' && depth === 1) commas++; }
      if (commas < 5) bad.push(path.relative(root, p) + ':' + src.slice(0, at).split('\n').length);
    }
  });
  walk(root);
  expect(bad).toEqual([]);
});
