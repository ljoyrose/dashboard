// A dog checklist under a job (owner 4 Dec 2026, phone screenshot): a dog with a long name must wrap beside its tick box,
// never drop under it and run into "Note". Invented dog and job only.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, IDS, HUBS } = require('../fixtures/job34/load');

const LONG = 'Pretend Litter One - golden girl number three test'; // 50 characters
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,note_required,note_label';
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-tick-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

test('a dog with a 50-character name sits on the same row as its tick box at 390px, and Note is on its own line @regression', async ({ page, guard }) => {
  expect(LONG.length).toBe(50);
  await page.setViewportSize({ width: 390, height: 900 });
  const subj = guard.world.files.find((x) => x.name === 'BLD-subject.csv');
  subj.content = subj.content.replace('Test Dog One', LONG); subj.size = String(subj.content.length);
  addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-ear,t,ear_check,Pretend ear check,dog,true,2020-01-01,,42,,,Care Check,true,Note']));
  await HUBS.cdhub.open(page, guard);
  await tabClick(page, '#nav button[data-go="compliance"]');
  for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
  const job = page.locator('#compJobs [data-job="ear_check"]');
  await job.getByRole('button', { name: 'Done: Pretend ear check' }).click();
  const pick = job.locator('[data-job-pick="ear_check"]');
  await expect(pick).toBeVisible();
  const row = pick.locator('label.dcs-row', { hasText: LONG });
  await expect(row).toBeVisible();
  const g = await row.evaluate((l) => {
    const box = l.querySelector('input[type=checkbox]').getBoundingClientRect();
    const r = document.createRange(); r.selectNodeContents(l); const rects = Array.from(r.getClientRects()).filter((x) => x.width > 1 && x.left > box.right - 1);
    const first = rects[0];
    return { boxTop: box.top, boxRight: box.right, textLeft: Math.min.apply(null, rects.map((x) => x.left)), textTop: first ? first.top : -1, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect(g.textLeft).toBeGreaterThanOrEqual(g.boxRight - 1);      // every line of the name starts right of the box
  expect(Math.abs(g.textTop - g.boxTop)).toBeLessThan(12);         // the first line is level with the box, not below it
  expect(g.over).toBeLessThanOrEqual(0);
  // "Note" is on its own line below the last dog, with space above
  const note = pick.locator('[data-job-note="ear_check"]');
  await expect(note).toBeVisible();
  const gap = await pick.evaluate((p) => {
    const rows = p.querySelectorAll('label.dcs-row'); const last = rows[rows.length - 1].getBoundingClientRect();
    return p.querySelector('[data-job-note]').closest('.frow').getBoundingClientRect().top - last.bottom;
  });
  expect(gap).toBeGreaterThanOrEqual(8);
});
