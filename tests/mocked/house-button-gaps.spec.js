// Buttons on the owner page (the owner, 8 Dec 2026: "buttons touching then overlapping then being far apart"; tokens.css section C):
// on every owner tab at a 412px phone and a 1280px desk, and every dog card section open on its own, no two buttons touch (4px at
// least), one row has one gap beside and between its lines, no button crosses anything, a button row is never more than
// --house-gap + --house-pad from its neighbours, and it has the same space above as below (1px leeway; tests/support/button-gaps.js).
// Screen only; print and QR are not read. Pretend Google and Drive; every row is invented.
const base = require('../support/test');
const { HUBS, go } = require('../support/hubs');
const { buttonGaps, buttonClash } = require('../support/button-gaps');
const { unfold } = require('../support/fold-open');
const { expect } = base;
const RUN = '(' + buttonGaps.toString() + ')';
const CLASH = '(function (sel) { const buttonGaps = ' + buttonGaps.toString() + '; return (' + buttonClash.toString() + ')(sel); })';
// every button problem on the page now, as lines
const read = async (page, where) => [
  ...(await page.evaluate(RUN + '("#main")')).map((g) => `${where}: even: ${g.what}: ${g.above}px above, ${g.below}px below`),
  ...(await page.evaluate(CLASH + '("#main")')).map((g) => `${where}: ${g.rule}: ${g.what}: ${g.got}`),
];

base.test('owner page: buttons never touch or overlap, sit one gap apart, and have the same space above and below, every tab at 412px and 1280px @regression @live', async ({ page }) => {
  base.test.setTimeout(180_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await HUBS.cdhub.open(page);
  const views = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-go]')].map((b) => b.getAttribute('data-go')))]);
  expect(views.length, 'the owner tabs').toBeGreaterThan(5);
  const bad = [];
  for (const width of [412, 1280]) {
    await base.test.step(`live: every owner tab at ${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      for (const v of views) {
        await go(page, v);
        await page.evaluate(() => document.querySelectorAll('#main details').forEach((d) => { d.open = true; }));
        await page.waitForLoadState('networkidle').catch(() => {});
        await page.waitForTimeout(250);
        // the dog card opens one section at a time, so each is read open on its own
        const n = v === 'dogs' ? await page.locator('#main details.dcs').count() : 0;
        for (let i = -1; i < n; i++) {
          if (i >= 0) { await page.evaluate((k) => document.querySelectorAll('#main details.dcs').forEach((d, j) => { d.open = j === k; }), i); await page.waitForTimeout(120); }
          const where = `${width} #/${v}` + (i >= 0 ? ` section ${i + 1}` : '');
          // read twice, 300ms apart: a row still being drawn on a busy machine is not a fault; one that stays is
          const once = await read(page, where);
          await page.waitForTimeout(300);
          bad.push(...(await read(page, where)).filter((x) => once.includes(x)));
        }
      }
    });
  }
  expect(bad).toEqual([]);
});

// The same check on the staff screens (8 Dec 2026): the Board "Moved" row sat 12px under the room line and 24px over the card edge.
// Home, Where, Jobs and Temperature at 412px and 1280px. Pretend rooms and dogs; fake code and save address only.
base.test.describe('staff screens', () => {
  base.test.use({ allowedConsole: [/404/] });
  const SCRIPT = 'https://script.google.com/macros/s/FAKE-TEST-ID/exec';
  const CORS = { 'access-control-allow-origin': '*' };
  const dogs = ['a', 'b', 'c', 'd'];
  const T = {
    area: [{ id: 'area-1', code: 'R1' }, { id: 'area-2', code: 'R2' }],
    subject: dogs.map((x) => ({ id: 'dog-' + x, name: 'Dog ' + x.toUpperCase() })),
    occupancy: dogs.map((x, i) => ({ subject_id: 'dog-' + x, area_id: 'area-' + (1 + (i % 2)), moved_in: '2025-01-01' })),
    subject_status: [], litter: [], check_type: [], check_log: [], qr_tag: []
  };
  base.test('staff screens: buttons never touch or overlap, sit one gap apart, and have the same space above and below, at 412px and 1280px @regression @live', async ({ page }) => {
    base.test.setTimeout(120_000);
    await page.route(SCRIPT, (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ headers: CORS, json: { saveEnabled: true, readEnabled: true, tables: [{ key: 'occupancy', on: true, mode: 'direct' }], version: 'test' } });
      const b = JSON.parse(route.request().postData());
      return route.fulfill({ headers: CORS, json: { ok: true, result: { rows: T[b.table] || [], tables: T } } });
    });
    await page.addInitScript(([c, u]) => { localStorage.setItem('bld.device.code', c); localStorage.setItem('bld.scriptUrl', u); }, ['FAKE-CODE-1', SCRIPT]);
    const bad = [];
    for (const width of [412, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const h of ['#', '#m/where', '#m/jobs', '#m/temperature']) {
        await page.goto('cdhub/staff/' + h);
        await page.waitForLoadState('networkidle').catch(() => {});
        if (h === '#m/where') await expect(page.locator('.bs-card.bs-dog'), 'the Board cards are drawn').toHaveCount(4);
        await page.waitForTimeout(300);
        bad.push(...(await page.evaluate(RUN + '("body")')).map((g) => `${width} ${h}: even: ${g.what}: ${g.above}px above, ${g.below}px below`));
        bad.push(...(await page.evaluate(CLASH + '("body")')).map((g) => `${width} ${h}: ${g.rule}: ${g.what}: ${g.got}`));
      }
    }
    expect(bad).toEqual([]);
  });
});

// Section gaps and the dog card (8 Dec 2026): one gap (--house-section-gap, 4px) from each section heading to the card under it; a dog card
// summary line wraps between its pieces, never inside a date, with the same space between lines as above and below; the
// Medications panel pads --house-pad on every side and lays its buttons on an even grid, 2 a row on a 412px phone.
base.test('owner page: one gap under every section heading, and the dog card line and Medications panel are even, at 412px @regression @live', async ({ page }) => {
  base.test.setTimeout(120_000);
  await page.setViewportSize({ width: 412, height: 900 });
  await HUBS.cdhub.open(page);
  await base.test.step('live: every section heading sits 4px over its first card', async () => {
    for (const v of ['today', 'work', 'decide', 'yearly', 'sops', 'areas']) {
      await go(page, v);
      const gaps = await page.evaluate(() => [...document.querySelectorAll('#main h2, #main h3')].filter((h) => h.getBoundingClientRect().height && !h.closest('.card, .mcard')).map((h) => { let n = h.nextElementSibling; while (n && !n.getClientRects().length) n = n.nextElementSibling; const c = n && (n.matches('.card, .mcard') ? n : n.matches('.mecards, .grid') ? n.firstElementChild : null); return c ? Math.round(c.getBoundingClientRect().top - h.getBoundingClientRect().bottom) : null; }).filter((x) => x !== null));
      expect(gaps.length, v).toBeGreaterThan(0);
      for (const g of gaps) expect(g, v).toBe(4);
    }
  });
  await base.test.step('live: the Compliance sub-menu sits one house gap over its first card', async () => {
    await go(page, 'compliance');
    const gap = await page.evaluate(() => { const t = document.querySelector('.ctabs').getBoundingClientRect(), c = document.querySelector('[data-ctab-panel]:not([hidden]) > .card').getBoundingClientRect();
      return [Math.round(c.top - t.bottom), parseFloat(getComputedStyle(document.body).getPropertyValue('--house-gap'))]; });
    expect(gap[0]).toBe(gap[1]);
  });
  await go(page, 'dogs');
  await base.test.step('live: a wrapped dog card line keeps its date whole and spaces its lines evenly', async () => {
    const r = await page.locator('article.dc details.dcs.wtc').first().evaluate((d) => {
      const l = d.querySelector('[data-k=weight]');
      l.innerHTML = '<b>17.9 kg</b> <span class="szw" data-k="size">Medium</span> <span class="mut">↑ 0.4 · 13 Aug 2026</span> <span class="pill" data-k="bcs">BCS 5</span>';
      l.style.maxWidth = '200px';   // force a wrap at any width
      const s = d.querySelector('summary'), sr = s.getBoundingClientRect(), kids = [...l.children].map((k) => k.getBoundingClientRect());
      const lines = [...new Set(kids.map((k) => Math.round(k.top)))];
      const date = l.querySelector('.mut'), dr = date.getClientRects().length;
      const first = kids.filter((k) => Math.round(k.top) === lines[0]), last = kids.filter((k) => Math.round(k.top) === lines[lines.length - 1]);
      const above = Math.round(Math.min(...first.map((k) => k.top)) - sr.top), below = Math.round(sr.bottom - Math.max(...last.map((k) => k.bottom)));
      const pill = l.querySelector('.pill').getBoundingClientRect(), mates = kids.filter((k) => Math.abs(k.top - pill.top) < pill.height);
      return { lines: lines.length, dateBoxes: dr, gap: getComputedStyle(l).rowGap, pad: getComputedStyle(s).paddingTop, above, below, centred: mates.every((k) => Math.abs((k.top + k.bottom) / 2 - (pill.top + pill.bottom) / 2) <= 2) };
    });
    expect(r.lines, 'the line wraps').toBeGreaterThan(1);
    expect(r.dateBoxes, 'the date is never split across lines').toBe(1);
    expect(r.gap).toBe(r.pad);
    expect(Math.abs(r.above - r.below)).toBeLessThanOrEqual(2);
    expect(r.centred, 'pills centred on their line').toBe(true);
  });
  await base.test.step('live: the Medications panel pads 12px and puts 2 buttons a row', async () => {
    const m = page.locator('details.dcs:has(.med-add)').first();
    await m.evaluate((d) => { d.open = true; });
    const r = await m.locator('.med-bar').evaluate((b) => { const s = getComputedStyle(b), bs = [...b.querySelectorAll(':scope > button')].map((x) => x.getBoundingClientRect()); return { pad: [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft], rowGap: s.rowGap, colGap: s.columnGap, perRow: bs.filter((x) => Math.round(x.top) === Math.round(bs[0].top)).length, h: Math.min(...bs.map((x) => x.height)) }; });
    expect(r.pad).toEqual(['12px', '12px', '12px', '12px']);
    expect(r.rowGap).toBe(r.colGap);
    expect(r.perRow).toBe(2);
    expect(r.h).toBeGreaterThanOrEqual(43.5);
  });
});

// The Round's Jobs today card on a phone, an unfolded phone and between: buttons never touch or cross a row line, one gap
// apart, the same space above and below, its heading as close to the card's edge as the Round's other cards, the save line
// beside or wholly under All done today, and its last row clear of the outbox line. Invented jobs; a pretend save script that
// never answers, so the outbox line shows.
const J = require('../fixtures/job34/load');
const { SINK } = require('../support/dog-photo-world');
const IDS = J.IDS, test = J.test;
const addTableJ = (world, name, content) => { const f = world.files.find((x) => x.name === name); if (f) { f.content = content; f.size = String(content.length); } else world.file('bld-jtg-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' }); };
const csvJ = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPE_HJ = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop,site_scope,note_required';
const LOG_HJ = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';

for (const width of [390, 412, 860]) {
  test(`Round Jobs today at ${width}px: buttons one gap apart inside their rows, heading near the edge, save line neat, last row clear of the outbox line @regression`, async ({ page, guard }) => {
    await page.setViewportSize({ width, height: 900 });
    addTableJ(guard.world, 'BLD-check_type.csv', csvJ(TYPE_HJ, [
      'j1,t,food_bowls,Pretend bowls washed,none,true,2020-01-01,,1,,,Cleaning,one_line,',
      'j2,t,bedding,Pretend bedding changed,none,true,2020-01-01,,1,,,Cleaning,per_dog,',
      'j3,t,water_bowls,Pretend water bowls,none,true,2020-01-01,,1,,,Cleaning,one_line,true',
      'j4,t,toys,Pretend toys washed,none,true,2020-01-01,,1,,,Cleaning,one_line,'
    ]));
    addTableJ(guard.world, 'BLD-check_log.csv', csvJ(LOG_HJ, []));
    await page.route(SINK, () => new Promise(() => {}));   // never answers: the save waits and the outbox line shows
    await J.HUBS.cdhub.open(page, guard);
    await page.evaluate((url) => { localStorage.setItem('cdhub.sink.url', url); localStorage.setItem('cdhub.sink.code', 'pretend-code'); }, SINK);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
    await page.evaluate(() => { location.hash = '#/round'; });
    const card = page.locator('#roundJobs');
    await J.expect(card.locator('[data-jcal-row]')).toHaveCount(4);
    await unfold(card);
    // buttons: the house rules, read on the card alone
    J.expect(await page.evaluate(RUN + '("#roundJobs")')).toEqual([]);
    J.expect(await page.evaluate(CLASH + '("#roundJobs")')).toEqual([]);
    const rows = await card.locator('[data-jcal-row]').evaluateAll((rs) => rs.map((r) => { const a = r.getBoundingClientRect(), b = r.querySelector('button, a').getBoundingClientRect(); return { top: a.top, bottom: a.bottom, bTop: b.top, bBottom: b.bottom }; }));
    for (const r of rows) { J.expect(r.bTop).toBeGreaterThanOrEqual(r.top + 3); J.expect(r.bBottom).toBeLessThanOrEqual(r.bottom - 3); }   // inside its row, off the line
    for (let i = 1; i < rows.length; i++) J.expect(rows[i].bTop - rows[i - 1].bBottom).toBeGreaterThanOrEqual(8);   // 8px between neighbours
    // heading: as near the card's edge as the Round's other cards
    const gaps = await page.evaluate(() => { const top = (c) => { const h = c.querySelector('h3, h4'); return Math.round(h.getBoundingClientRect().top - c.getBoundingClientRect().top); };
      return { jobs: top(document.getElementById('roundJobs')), other: top(document.getElementById('kept-readings') || document.querySelector('#main .card:not(#roundJobs)')) }; });
    J.expect(gaps.jobs).toBe(gaps.other);
    // the save line: beside All done today, or wholly on its own line under it
    await card.locator('[data-jcal-all]').click();
    await card.locator('[data-jcal-all-yes]').click();
    await J.expect(card.locator('[data-jcal-all-msg]')).not.toBeEmpty();
    const line = await page.evaluate(() => { const b = document.querySelector('#roundJobs [data-jcal-all]'), m = document.querySelector('#roundJobs [data-jcal-all-msg]'), box = m.parentElement.getBoundingClientRect();
      const br = b.getBoundingClientRect(), mr = m.getBoundingClientRect(), r = document.createRange(); r.selectNodeContents(m); const lines = [...new Set([...r.getClientRects()].map((x) => Math.round(x.top)))].length;
      return { beside: mr.left >= br.right && Math.abs(mr.top - br.top) < br.height, under: mr.top >= br.bottom, full: Math.round(mr.left) === Math.round(box.left), lines }; });
    J.expect(line.beside || (line.under && line.full), 'the line sits beside the button or wholly under it').toBe(true);
    // the outbox line: the page leaves room for it, so the card's last row can be scrolled clear of it
    const bar = page.locator('#hub-outbox');
    await J.expect(bar).toBeVisible();
    const clear = await page.evaluate(() => { const last = [...document.querySelectorAll('#roundJobs [data-jcal-row]')].pop();
      window.scrollTo(0, document.documentElement.scrollHeight);   // as far down as the page goes
      const b = document.getElementById('hub-outbox').getBoundingClientRect(), r = last.getBoundingClientRect(); return { rowBottom: r.bottom, barTop: b.top }; });
    J.expect(clear.rowBottom).toBeLessThanOrEqual(clear.barTop);
    // and with the Round's rooms taken away (the card is then the page's last card), the room under the page still clears it
    const alone = await page.evaluate(() => { document.querySelectorAll('#main > :not(#roundJobs):not(h2):not(:has(#roundJobs)), #roundJobs ~ *, :has(> #roundJobs) > :not(#roundJobs)').forEach((x) => { x.style.display = 'none'; });
      const last = [...document.querySelectorAll('#roundJobs [data-jcal-row]')].pop(); window.scrollTo(0, document.documentElement.scrollHeight);
      const b = document.getElementById('hub-outbox').getBoundingClientRect(), r = last.getBoundingClientRect(); return { rowBottom: r.bottom, barTop: b.top }; });
    J.expect(alone.rowBottom).toBeLessThanOrEqual(alone.barTop);
    J.expect(await page.locator('#roundJobs [data-jcal-row]').last().isVisible()).toBe(true);
  });
}
