// The Round's Jobs today card on a phone, an unfolded phone and between: buttons never touch or cross a row line, one gap
// apart, the same space above and below (tests/support/button-gaps.js), its heading as close to the card's edge as the
// Round's other cards, the save line beside or wholly under All done today, and its last row clear of the outbox line.
// Invented jobs; pretend save script that never answers, so the outbox line shows.
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const { buttonGaps, buttonClash } = require('../support/button-gaps');
const RUN = '(' + buttonGaps.toString() + ')';
const CLASH = '(function (sel) { const buttonGaps = ' + buttonGaps.toString() + '; return (' + buttonClash.toString() + ')(sel); })';
const addTable = (world, name, content) => { const f = world.files.find((x) => x.name === name); if (f) { f.content = content; f.size = String(content.length); } else world.file('bld-jtg-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' }); };
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,note_required';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

for (const width of [390, 412, 860]) {
  test(`Round Jobs today at ${width}px: buttons one gap apart inside their rows, heading near the edge, save line neat, last row clear of the outbox line @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height: 900 });
    addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
      'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line,',
      'j2,t,bedding,Pretend bedding changed,none,true,2020-01-01,,1,,,Cleaning,per_dog,',
      'j3,t,water_bowls,Pretend water bowls,none,true,2020-01-01,,1,,,Cleaning,one_line,true',
      'j4,t,toys,Pretend toys washed,none,true,2020-01-01,,1,,,Cleaning,one_line,'
    ]));
    addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, []));
    await page.route(SINK, () => new Promise(() => {}));   // never answers: the save waits and the outbox line shows
    await HUBS.cdhub.open(page, guard);
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
    await page.evaluate(() => { location.hash = '#/round'; });
    const card = page.locator('#roundJobs');
    await expect(card.locator('[data-jcal-row]')).toHaveCount(4);
    // buttons: the house rules, read on the card alone
    expect(await page.evaluate(RUN + '("#roundJobs")')).toEqual([]);
    expect(await page.evaluate(CLASH + '("#roundJobs")')).toEqual([]);
    const rows = await card.locator('[data-jcal-row]').evaluateAll((rs) => rs.map((r) => { const a = r.getBoundingClientRect(), b = r.querySelector('button, a').getBoundingClientRect(); return { top: a.top, bottom: a.bottom, bTop: b.top, bBottom: b.bottom }; }));
    for (const r of rows) { expect(r.bTop).toBeGreaterThanOrEqual(r.top + 3); expect(r.bBottom).toBeLessThanOrEqual(r.bottom - 3); }   // inside its row, off the line
    for (let i = 1; i < rows.length; i++) expect(rows[i].bTop - rows[i - 1].bBottom).toBeGreaterThanOrEqual(8);   // 8px between neighbours
    // heading: as near the card's edge as the Round's other cards
    const gaps = await page.evaluate(() => { const top = (c) => { const h = c.querySelector('h3, h4'); return Math.round(h.getBoundingClientRect().top - c.getBoundingClientRect().top); };
      return { jobs: top(document.getElementById('roundJobs')), other: top(document.getElementById('kept-readings') || document.querySelector('#main .card:not(#roundJobs)')) }; });
    expect(gaps.jobs).toBe(gaps.other);
    // the save line: beside All done today, or wholly on its own line under it
    await card.locator('[data-jcal-all]').click();
    await card.locator('[data-jcal-all-yes]').click();
    await expect(card.locator('[data-jcal-all-msg]')).not.toBeEmpty();
    const line = await page.evaluate(() => { const b = document.querySelector('#roundJobs [data-jcal-all]'), m = document.querySelector('#roundJobs [data-jcal-all-msg]'), box = m.parentElement.getBoundingClientRect();
      const br = b.getBoundingClientRect(), mr = m.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(m); const lines = [...new Set([...r.getClientRects()].map((x) => Math.round(x.top)))].length;
      return { beside: mr.left >= br.right && Math.abs(mr.top - br.top) < br.height, under: mr.top >= br.bottom, full: Math.round(mr.left) === Math.round(box.left), lines }; });
    expect(line.beside || (line.under && line.full), 'the line sits beside the button or wholly under it').toBe(true);
    // the outbox line: the page leaves room for it, so the card's last row can be scrolled clear of it
    const bar = page.locator('#hub-outbox');
    await expect(bar).toBeVisible();
    const clear = await page.evaluate(() => { const last = [...document.querySelectorAll('#roundJobs [data-jcal-row]')].pop();
      window.scrollTo(0, document.documentElement.scrollHeight);   // as far down as the page goes
      const b = document.getElementById('hub-outbox').getBoundingClientRect(), r = last.getBoundingClientRect(); return { rowBottom: r.bottom, barTop: b.top }; });
    expect(clear.rowBottom).toBeLessThanOrEqual(clear.barTop);
    // and with the Round's rooms taken away (the card is then the page's last card), the room under the page still clears it
    const alone = await page.evaluate(() => { document.querySelectorAll('#main > :not(#roundJobs):not(h2)').forEach((x) => { x.style.display = 'none'; });
      const last = [...document.querySelectorAll('#roundJobs [data-jcal-row]')].pop(); window.scrollTo(0, document.documentElement.scrollHeight);
      const b = document.getElementById('hub-outbox').getBoundingClientRect(), r = last.getBoundingClientRect(); return { rowBottom: r.bottom, barTop: b.top }; });
    expect(alone.rowBottom).toBeLessThanOrEqual(alone.barTop);
  });
}
