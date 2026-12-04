// File names as the app shows them (4 Dec 2026, the owner: "remove all references to claude code in naming of my files
// showing in the app"). Files whose names carry a machine tag ("__CLAUDE-CODE") are put on a dog's card (an upload in the
// gallery, a document) and a job's evidence; every hub screen, the dog card with every fold open, and the staff pages must
// show no tag. Display only: the rows keep their names. And no code in the app names a file with such a tag. Invented rows.
const fs = require('fs');
const path = require('path');
const base = require('../support/test');
const { buildWorld } = require('../support/world');
const c27 = require('../support/cdhub27');

const test = base.test.extend({ world: async ({}, use) => use(c27.install(buildWorld())) });
const { expect } = base;
const TAG = /CLAUDE|claude[-_ ]?code/;

test('no screen shows a machine tag in a file name; the stored names are left as they are @regression @live', async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.clock.setFixedTime(c27.NOW);
  await page.goto('cdhub/');
  await page.locator('#signinbtn').click();
  await page.waitForFunction(() => typeof LOAD !== 'undefined' && LOAD.state === 'ok' && LOAD.later !== 'wait');
  const dog = await page.evaluate(() => (CD.dogs || []).filter((d) => d.area_id)[0].id);
  const add = (d) => {
    const day = new Date().toISOString().slice(0, 10);
    T['BLD-files.csv'] = (T['BLD-files.csv'] || []).concat([
      { id: 'fil-t1', kind: 'upload', name: 'AA_Pretend_FTB_2026-08-13__CLAUDE-CODE.pdf', drive_file_id: '1PretendDriveFileIdAAAAAAAAAAAA', mime: 'application/pdf', taken_on: day },
      { id: 'fil-t2', kind: 'upload', name: 'RR_pretend-pedigree_CLAUDE.pdf', drive_file_id: '1PretendDriveFileIdBBBBBBBBBBBB', mime: 'application/pdf', taken_on: day }]);
    T['BLD-links.csv'] = (T['BLD-links.csv'] || []).concat([
      { id: 'lnk-t1', from_table: 'subjects', from_id: d, role: 'gallery', to_table: 'files', to_id: 'fil-t1', from_date: day },
      { id: 'lnk-t2', from_table: 'subjects', from_id: d, role: 'document', to_table: 'files', to_id: 'fil-t2', from_date: day, source: 'doc_type:pedigree' }]);
  };
  await page.evaluate(add, dog);
  const ids = await page.evaluate(() => [...new Set(Array.from(document.querySelectorAll('#nav [data-go]')).map((b) => b.dataset.go))].concat(['litters', 'areas', 'round', 'today', 'compliance', 'items', 'work']));
  const seen = [];
  for (const h of [...new Set(ids.map((i) => '#/' + i))].concat(['#/dogs/' + dog])) {
    await page.evaluate((x) => { history.replaceState(null, '', x); go(x.slice(2), false); }, h);
    await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
    await page.waitForTimeout(200);
    const text = await page.locator('#main').innerText();
    const titles = await page.evaluate(() => [...document.querySelectorAll('#main [title]')].map((e) => e.getAttribute('title')).join(' '));
    if (TAG.test(text) || TAG.test(titles)) seen.push(h);
  }
  expect(seen, 'screens showing a tagged file name').toEqual([]);
  // the dog card does show the two files, by their names without the tag
  const card = await page.locator('#rows article.dc, #main').first().innerText();
  expect(card).toContain('AA_Pretend_FTB_2026-08-13');
  // the stored rows are not changed
  expect(await page.evaluate(() => T['BLD-files.csv'].filter((f) => /^fil-t/.test(f.id)).map((f) => f.name))).toEqual(['AA_Pretend_FTB_2026-08-13__CLAUDE-CODE.pdf', 'RR_pretend-pedigree_CLAUDE.pdf']);
});

test('no code in the app names a file with a machine tag @regression', async () => {
  const root = path.resolve(__dirname, '..', '..');
  const dirs = ['cdhub', 'breed-better', 'cdhub-write/apps-script', 'cdhub-write/client'];
  const bad = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (!/^(node_modules|test|tests|vendor)$/.test(e.name)) walk(p); return; }
    if (!/\.(js|html|gs)$/.test(e.name) || /file-name\.js$/.test(e.name)) return;
    fs.readFileSync(p, 'utf8').split('\n').forEach((l, i) => { if (/claude[-_ ]?code|__claude|_CLAUDE\b/i.test(l)) bad.push(path.relative(root, p) + ':' + (i + 1)); });
  });
  dirs.forEach((d) => { const p = path.join(root, d); if (fs.existsSync(p)) walk(p); });
  expect(bad).toEqual([]);
});
