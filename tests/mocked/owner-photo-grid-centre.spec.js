// The photo grid sits in the middle of its section: the same free space left and right,
// gaps on the house steps, at 412 and 1280 px (the owner 8 Dec 2026). Invented rows only.
const { test, expect } = require('../support/test');
const { HUBS } = require('../support/hubs');

const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
function put(world, name, content) {
  const f = world.files.find((x) => x.name === name && !x.trashed);
  if (f) { f.content = content; f.size = String(content.length); return; }
  const like = world.files.find((x) => x.name === 'BLD-area.csv' && !x.trashed);
  world.file('fx-' + name, name, content, { parents: like.parents, driveId: like.driveId, mimeType: like.mimeType });
}
const N = 7;
function seed(w) {
  put(w, 'BLD-subject.csv', csv('id,tenant_id,name,sex,dob,kind,neuter_status,photo', [
    'sub-g1,t,Dog A,Female,2021-03-02,Breeding,entire,', 'sub-g2,t,Dog B,Male,2022-01-01,Stud,entire,']));
  put(w, 'BLD-subject_status.csv', csv('id,tenant_id,subject_id,state', ['s1,t,sub-g1,Active', 's2,t,sub-g2,Active']));
  const files = [], links = [];
  for (let i = 1; i <= N; i++) {
    const id = 'DRIVEfakePhoto' + String(i).padStart(2, '0');
    files.push(`fil-${i},t,photo,${id},,image/jpeg,,,2026-06-0${i},,camera,owner,2026-06-0${i}T10:00:00Z`);
    links.push(`l${i},t,subjects,sub-g1,files,fil-${i},gallery,,,2026-06-0${i},,dog card,owner,2026-06-0${i}T10:00:00Z`);
    w.file(id, id + '.png', '', { mimeType: 'image/png' });
    w.byId(id).thumbnailLink = 'https://example.com/pretend-' + id + '.png';
  }
  put(w, 'BLD-files.csv', csv('id,tenant_id,kind,drive_file_id,url,mime,name,size_bytes,taken_on,sha256,source,set_by,set_on', files));
  links.push('m1,t,subjects,sub-g1,files,fil-3,main,,,2026-06-03,,dog card,owner,2026-06-03T11:00:00Z');   // one Main, so the cells differ
  put(w, 'BLD-links.csv', csv('id,tenant_id,from_table,from_id,to_table,to_id,role,sort,note,from_date,to_date,source,set_by,set_on', links));
  put(w, 'BLD-breeding_rule.csv', csv('id,tenant_id,rule_key,value,effective_from,source,note,set_at,set_by,to_date', [
    'k1,t,link_kind.gallery,Photos,2026-01-01,Pretend,,,,', 'k2,t,link_kind.main,Main photo,2026-01-01,Pretend,,,,', 'k3,t,link_kind.main.max_per_from,1,2026-01-01,Pretend,,,,']));
}
async function measure(page) {
  return page.evaluate(() => {
    const ul = document.querySelector('.dc[data-dog="sub-g1"] details[data-k="gallery"] .glist');
    const r = ul.getBoundingClientRect(), cs = getComputedStyle(ul);
    const box = { l: r.left + parseFloat(cs.paddingLeft), r: r.right - parseFloat(cs.paddingRight) };
    const it = Array.from(ul.children).map((li) => li.getBoundingClientRect());
    const top = Math.min(...it.map((b) => b.top));
    const row = it.filter((b) => Math.abs(b.top - top) < 1);
    const left = Math.min(...row.map((b) => b.left)) - box.l, right = box.r - Math.max(...row.map((b) => b.right));
    const col = row.length > 1 ? row.slice(1).map((b, i) => Math.round((b.left - row[i].right) * 10) / 10) : [];
    const over = Math.max(...Array.from(ul.children).map((li) => { const e = li.getBoundingClientRect(); return Math.max(...Array.from(li.querySelectorAll('*')).map((c) => { const b = c.getBoundingClientRect(); return b.width ? Math.max(b.right - e.right, e.left - b.left) : 0; })); }));
    const lefts = [...new Set(it.map((b) => Math.round(b.left)))].length;
    const rows = [...new Set(it.map((b) => Math.round(b.top)))].sort((a, b) => a - b);
    return { left: Math.round(left * 10) / 10, right: Math.round(right * 10) / 10, col, rowGap: rows.length > 1 ? Math.round(rows[1] - rows[0] - row[0].height) : null, perRow: row.length, over: Math.round(over * 10) / 10, lefts, rows: rows.length, cs: cs.columnGap + '/' + cs.rowGap };
  });
}
for (const vw of [412, 1280]) {
  test(`photo grid at ${vw}: the same free space left and right, gaps on the house steps @regression @live`, async ({ page, guard }) => {
    await page.setViewportSize({ width: vw, height: 900 });
    seed(guard.world);
    await HUBS.cdhub.open(page, guard);
    await page.evaluate(() => go('dogs'));
    await expect(page.locator('#rows article.dc')).toHaveCount(2);
    const gal = page.locator('.dc[data-dog="sub-g1"] details[data-k="gallery"]');
    await gal.locator('> summary').click();
    await expect(gal.locator('.glist > .gi')).toHaveCount(N);
    const m = await measure(page);
    await test.step('live: the photo grid has the same free space left and right, within 1px', async () => {
      expect(m.perRow, 'more than one photo a row').toBeGreaterThan(1);
      expect(Math.abs(m.left - m.right), `left ${m.left} right ${m.right}`).toBeLessThanOrEqual(1);
    });
    await test.step('live: the gaps between photos are on the house steps, the columns line up, nothing sticks out of its cell', async () => {
      for (const g of m.col.concat(m.rowGap)) expect([4, 8, 12]).toContain(g);
      expect(m.lefts, 'every row starts on the same columns').toBe(m.perRow);
      expect(m.over, 'a date, Main or button wider than its photo').toBeLessThanOrEqual(0.5);
    });
  });
}
