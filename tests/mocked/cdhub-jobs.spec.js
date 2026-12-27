// Jobs on Compliance, SOP cards, dog cards and room cards. Invented rows only.
const { tabClick, compOpen } = require('../support/tabs');
const { test, expect, HUBS, IDS } = require('../fixtures/job34/load');

const tab = async (page, id) => {
  await page.waitForFunction(() => window.LOAD && LOAD.later !== 'wait');   // the second records batch redraws the nav
  await tabClick(page, `#nav button[data-go="${id}"]`);
  await expect(page.locator(`#nav button[data-go="${id}"]`)).toHaveAttribute('aria-current', 'page');
};
// Replaces a sample table that already exists (two files with one name stop the hub), else adds it.
const addTable = (world, name, content) => {
  const f = world.files.find((x) => x.name === name);
  if (f) { f.content = content; f.size = String(content.length); }
  else world.file('bld-jobs-' + name, name, content, { parents: [IDS.bld], driveId: 'drv-alpha1' });
};

const TYPE_H = 'id,tenant_id,type_key,label,target,active,effective_from,source,every_days,group,includes,sop';
const LOG_H = 'id,tenant_id,check_type_id,area_id,subject_id,item,amount,outcome,happened_at,note,taken_at,taken_by,corrects_id,photo,how_recorded';
const csv = (h, rows) => [h].concat(rows).join('\r\n') + '\r\n';
const TYPES = csv(TYPE_H, [
  't1,t,nails,Pretend nails,dog,true,2026-01-01,Condition X,28,Grooming,,Care Check',
  't2,t,clean,Pretend clean,area,true,2026-01-01,,1,,,Cleaning',
  't3,t,bowls,Pretend bowls,none,true,2026-01-01,Condition Y,1,,,Cleaning'
]);

test.describe('CD Hub: jobs', () => {
  test('the manifest check warns only when a table has fewer rows than listed', async ({ page, guard }) => {
    await HUBS.cdhub.open(page, guard);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
    const msg = (live, listed, copy) => page.evaluate(([l, r, c]) => {
      LOAD.rowCounts = { pretend: l }; LOAD.copy = !!c; CD.manifest = [{ file: 'BLD-pretend.csv', table: 'pretend', rows: r }];
      const x = checks().filter((k) => k.k === 'tables')[0]; LOAD.copy = false; return x;
    }, [live, listed, copy]);
    expect((await msg(12, '10')).msg).not.toContain('fewer rows');
    const fewer = await msg(9, '10');
    expect(fewer.ok).toBe(false);
    expect(fewer.msg).toContain('1 table has fewer rows than the manifest: pretend');
    // the copy on this device can be older than the manifest: no warning while it shows
    const onCopy = await msg(9, '10', true);
    expect(onCopy.ok).toBe(true);
    expect(onCopy.msg).toBe('Checking tables\u2026');
  });

  test('the manifest check counts the live read, not the rows on screen', async ({ page, guard }) => {
    await HUBS.cdhub.open(page, guard);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok' && !LOAD.copy);
    const x = await page.evaluate(() => {
      const n = LOAD.rowCounts.subject;
      CD.counts.subject = 0;   // what a copy or half read would show
      CD.manifest = [{ file: 'BLD-subject.csv', table: 'subject', rows: String(n) }];
      return checks().filter((k) => k.k === 'tables')[0];
    });
    expect(x.wait).toBeFalsy();
    expect(x.msg).not.toContain('fewer rows');
  });

  test('no job files yet: the page still loads and says so', async ({ page, guard }) => {
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'compliance');
    for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
    await expect(page.locator('#compJobs')).toContainText('No job rows yet');
  });

  test('Compliance: sections fold and stay folded; jobs run best to worst, done then due then late; counts open the SOP', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', TYPES);
    addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, [
      'l1,t,t1,,sub-test-dog-1,,,ok,2026-01-05T09:00:00Z,,2026-01-05T09:00:00Z,Staff A,,,scanned'
    ]));
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'compliance');
    await compOpen(page, 'compJobs');   // its sections sit on Compliance tabs
    await expect(page.locator('#compJobs .jcards')).toBeVisible();   //  one card per job, no table
    const late = await page.locator('#compJobs .jcard[data-job]').evaluateAll((rs) => rs.map((r) => +(r.querySelector('[data-n="late"]').textContent) || 0));
    expect(late).toEqual(late.slice().sort((a, b) => a - b));
    const link = page.locator('#compJobs .jcard[data-job="nails"] a.jc-sop');
    await expect(link).toHaveAttribute('href', '#/sops/Care%20Check');
    await compOpen(page, 'compRules');
    for (const id of ['compProblems', 'compRooms', 'compJobs', 'compRules']) await expect(page.locator('#' + id + ' > details.compfold')).toHaveAttribute('open', '');
    await expect(page.locator('#compAdd > details.compfold')).not.toHaveAttribute('open', '');   // off the Needs you tab, shut until opened
    await page.locator('#compRules details.compfold > summary').click();
    await expect(page.locator('#compRules details.compfold')).not.toHaveAttribute('open', '');
    await tab(page, 'dogs');
    await tab(page, 'compliance');
    await expect(page.locator('[data-ctab="rules"]')).toHaveAttribute('aria-selected', 'true');   // the tab it was left on
    await expect(page.locator('#compRules details.compfold')).not.toHaveAttribute('open', '');
    await expect(page.locator('#compJobs > details.compfold')).toHaveAttribute('open', '');
    await page.locator('[data-ctab="jobs"]').click();
    await link.click();
    await expect(page).toHaveURL(/#\/sops\/Care%20Check$/);
    await expect(page.locator('#nav button[data-go="sops"]')).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => SOP.open)).toBe('Care Check');
  });

  test('By licence source shows the source without dated asides, and a source that is only an aside counts as none', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
      't1,t,nails,Pretend nails,dog,true,2026-01-01,Condition X (edited 3 Dec 2026),28,Grooming,,Care Check',
      't2,t,clean,Pretend clean,area,true,2026-01-01,(changed 4 Dec 2026),1,,,Cleaning'
    ]));
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'compliance');
    await compOpen(page, 'compJobs');   // its sections sit on Compliance tabs
    await page.locator('#compJobs details[data-fold="bysource"] > summary').click();
    const tbl = page.locator('#compJobs details[data-fold="bysource"] table');
    await expect(tbl.locator('tr[data-source="Condition X"]')).toBeVisible();
    await expect(tbl.locator('tr[data-source=""]')).toContainText('No source entered');
    await expect(tbl).not.toContainText('Dec 2026');
  });

  test('Compliance shows late, due and source; dog card shows its history in plain words', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', TYPES);
    addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H + ',time_given', [
      'l1,t,t1,,sub-test-dog-1,,,ok,2026-01-05T09:00:00Z,,2026-01-05T09:00:00Z,Staff A,,,scanned',
      'l2,t,t1,,sub-test-dog-1,,,concern,2026-01-06T09:00:00Z,pretend note,2026-01-06T09:00:00Z,Staff A,,,tapped',
      'l3,t,t2,area-x,sub-test-dog-1,,,ok,2026-01-04T12:00:00Z,,2026-01-07T09:00:00Z,Staff A,,,paper,false',
      'l4,t,t2,area-x,sub-test-dog-1,,,ok,2026-01-03T09:00:00Z,,2026-01-07T09:00:00Z,Staff A,,,paper,part:morning'
    ]));
    addTable(guard.world, 'BLD-breeding_rule.csv', csv('id,rule_key,value,effective_from,to_date,source', ['r1,job.day_part.morning.label,Pretend morning,2026-01-01,,test']));
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'compliance');
    for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
    const row = page.locator('#compJobs .jcard[data-job="nails"]');
    await expect(row).toContainText('Care Check');
    await expect(row).toContainText('Pretend nails');
    const bySrc = page.locator('#compJobs details[data-fold="bysource"]');
    await expect(bySrc).not.toHaveAttribute('open', '');                          // folded until opened
    await bySrc.locator('> summary').click();
    await expect(page.locator('#compJobs tr[data-source="Condition X"]')).toBeVisible();
    await expect(page.locator('#compJobs tr[data-source=""]')).toContainText('No source entered');
    // the dog card has no job records (29 Nov 2026); the history words are checked on the shared renderer rooms use
    const hist = await page.evaluate(() => jobsHist({ subject_id: 'sub-test-dog-1' }));
    expect(hist).toContain('<b>4</b> job records');
    expect(hist).toContain('opened from tag');
    expect(hist).toContain('pretend note');
    expect(hist).toContain('6 Jan 2026');   // owner date: "2 Mar 2026"
    // the owner 22 Nov 2026: "entered later" words show only when the owner's row display.entered_later is on (none here)
    expect(hist).not.toContain('entered earlier');
    expect(hist).not.toContain('time not given');
    expect(hist).toContain('Pretend morning');   // a part of the day: the owner's label for it
    expect(hist).not.toMatch(/verified|attended/i);
    expect(await page.evaluate(() => BLDJobsView.sopHtml(jobsV(), 'Care Check'))).toContain('Pretend nails');
    expect(await page.evaluate(() => BLDJobsView.sopHtml(jobsV(), 'Nothing here'))).toBe('');
    await tab(page, 'areas');
    await expect(page.locator('[data-history]').first()).toContainText('no job records');
  });

  // the owner 29 Nov 2026: the dog card's job records list was long and mostly whole-site / all-dogs rows ("Exercise and play:
  // all dogs", "Present"), so it is gone from the dog card. Vaccinations, medicines and the rest stay. Rooms keep their list.
  test('the dog card has no job records section @regression @live', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', TYPES);
    addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H + ',time_given', [
      'l1,t,t1,,sub-test-dog-1,,,ok,2026-01-05T09:00:00Z,,2026-01-05T09:00:00Z,Staff A,,,scanned',
      'l2,t,t1,,sub-test-dog-1,,,concern,2026-01-06T09:00:00Z,pretend note,2026-01-06T09:00:00Z,Staff A,,,tapped'
    ]));
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'dogs');
    const card = page.locator('#rows article.dc[data-dog="sub-test-dog-1"]');
    await expect(card).toBeVisible();
    await card.locator('details[data-k="records"] > summary').click();
    await expect(card.locator('[data-history]')).toHaveCount(0);
    await expect(card).not.toContainText(/job records?/);
    await expect(card.locator('details.vacc > summary')).toContainText('Vaccines');   // the other sections stay
    await tab(page, 'areas');
    const more = page.locator('#main details.amore').filter({ has: page.locator('[data-history]') }).first();
    await more.locator(':scope > summary').click();   // a room's history sits under Details (3 Dec 2026)
    await expect(more.locator('[data-history]')).toBeVisible();   // rooms keep theirs
  });
});

test.describe('CD Hub: record an SOP check', () => {
  const URL_ = 'https://script.google.com/macros/s/AKfyTEST_only_123/exec';
  const REC = csv(TYPE_H, [
    't-chip,t,microchip_check,Microchip checked,dog,true,2020-01-01,,365,,,Microchip Audit',
    't-pup,t,pup_microchip,Puppy microchips checked,litter,true,2020-01-01,,,,,Microchip Audit'
  ]);

  test('Mark all saves each ticked dog, and a litter check saves litter_id @regression', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', REC);
    await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
    const sent = [];
    await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
      const dogs = b.fields && b.fields.dog_ids ? b.fields.dog_ids.split('|') : null;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-test', ids: dogs ? dogs.map((_, i) => 'clg-' + i) : undefined, at: '2026-11-25T12:00:00.000Z', who: 'Test Owner' } }) });
    });
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'sops');
    await page.locator('[data-sop-open="Microchip Audit"]').click();
    const body = page.locator('[data-sop-body="Microchip Audit"]');
    const ticks = body.locator('[data-sop-tick="microchip_check"]');
    await expect(ticks).toHaveCount(2);
    await expect(body).toContainText('2 late');   // never recorded, set up in 2020: late from the start (2 Dec 2026)
    await expect(body.getByRole('button', { name: 'Mark all due as done today' })).toBeVisible();
    await ticks.nth(0).uncheck();
    const kept = await ticks.nth(1).inputValue();
    await body.locator('[data-sop-save="microchip_check"]').click();
    await expect(body).toContainText('1 late');
    await expect(body.locator('[data-sop-record="microchip_check"] [data-done-photo="microchip_check"] [data-ev-photo]')).toContainText('Add photo');   // photo after Done
    expect(sent).toHaveLength(1);
    expect(sent[0].action).toBe('add');
    expect(sent[0].table).toBe('check_log');
    expect(sent[0].fields.subject_id).toBe(kept);
    expect(sent[0].fields.check_type_id).toBe('t-chip');
    expect(sent[0].fields.how_recorded).toBe('tapped');
    expect(sent[0].fields.happened_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(sent[0].fields.time_given).toBeUndefined();
    expect(sent[0].fields.litter_id).toBeUndefined();
    expect(sent[0].fields.how_recorded).not.toBe('bulk');
    await body.locator('[data-sop-save="pup_microchip"]').click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].action).toBe('add');
    expect(sent[1].fields.litter_id).toBe('lit-test-1');
    expect(sent[1].fields.subject_id).toBeUndefined();
    expect(sent[1].fields.how_recorded).toBe('tapped');
    expect(sent[1].fields.check_type_id).toBe('t-pup');
    await expect(body.locator('[data-sop-day="pup_microchip"]')).toBeVisible();
    await expect(body.locator('[data-sop-save="pup_microchip"]')).toHaveText('Done');
  });

  test('a Jobs row tick saves like a Board tap, and a dog job opens the chooser @regression @live', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, [
      't-bowls,t,bowls,Pretend bowls,none,true,2020-01-01,,1,,,Cleaning',
      't-nails,t,nails,Pretend nails,dog,true,2020-01-01,,28,,,Care Check'
    ]));
    await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
    const sent = [];
    await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id: 'clg-' + sent.length, at: '2026-11-20T12:00:00.000Z', who: 'Test Owner' } }) });
    });
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'compliance');
    for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
    const bowls = page.locator('#compJobs .jcard[data-job="bowls"]');
    const day = bowls.locator('[data-job-day="bowls"]');
    await expect(day).toHaveAttribute('max', /\d{4}-\d{2}-\d{2}/);
    const today = await day.inputValue();
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await day.fill('2026-11-20');
    await bowls.getByRole('button', { name: 'Done: Pretend bowls' }).click();
    await expect.poll(() => sent.length).toBe(1);
    expect(sent[0].table).toBe('check_log');
    expect(sent[0].action).toBe('add_site');
    expect(sent[0].fields.how_recorded).toBe('site_tap');
    expect(sent[0].fields.check_type_id).toBe('t-bowls');
    expect(sent[0].fields.outcome).toBe('ok');
    expect(sent[0].fields.happened_at).toMatch(/^2026-11-20T/);
    expect(sent[0].fields.confirm_unusual).toBe('yes');
    expect(sent[0].fields.subject_id).toBeUndefined();
    expect(sent[0].fields.taken_by).toBeUndefined();
    expect(sent[0].request_id).toMatch(/^.{8,}$/);
    await expect(page.locator('#compJobs .jcard[data-job="bowls"] [data-n="last"]')).toContainText('20 Nov 2026');
    const nails = page.locator('#compJobs .jcard[data-job="nails"]');
    const dueBefore = Number(await nails.locator('[data-n="late"]').innerText());   // never recorded since 2020: late, not due
    await expect(nails.locator('[data-job-pick="nails"]')).toBeHidden();
    await nails.getByRole('button', { name: 'Done: Pretend nails' }).click();
    expect(sent).toHaveLength(1);
    await expect(nails.locator('[data-job-pick="nails"]')).toBeVisible();
    const ticks = nails.locator('[data-job-tick="nails"]');
    expect(await ticks.count()).toBeGreaterThan(1);
    const n = await ticks.count();
    for (let i = 0; i < n - 1; i++) await ticks.nth(i).uncheck();
    const kept = await ticks.nth(n - 1).inputValue();
    await nails.getByRole('button', { name: 'Done: Pretend nails' }).click();
    await expect.poll(() => sent.length).toBe(2);
    expect(sent[1].action).toBe('add');
    expect(sent[1].fields.subject_id).toBe(kept);
    expect(sent[1].fields.how_recorded).toBe('tapped');
    expect(sent[1].fields.check_type_id).toBe('t-nails');
    expect(sent[1].fields.taken_by).toBeUndefined();
    await expect(page.locator('#compJobs .jcard[data-job="nails"] [data-n="late"]')).toHaveText(String(dueBefore - 1));
  });
  // Photo after a Jobs-row tick (shared helper staff/lib/evidence-photo.js): one photo joins every dog row just saved.
  test('a Jobs row tick for dogs offers a photo; a chosen one is linked to each saved dog row @regression', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', csv(TYPE_H, ['t-nails,t,nails,Pretend nails,dog,true,2020-01-01,,28,,,Care Check']));
    await page.addInitScript((u) => { try { localStorage.setItem('cdhub.sink.url', u); localStorage.setItem('cdhub.sink.code', 'test-code-1'); } catch (e) { /* private */ } }, URL_);
    const sent = [];
    await page.route(/^https:\/\/script\.google\.com\/macros\//, (route) => {
      const b = JSON.parse(route.request().postData() || '{}'); sent.push(b);
      const id = b.action === 'file_add' ? 'fil-1' : b.action === 'link_add' ? 'lnk-' + sent.length : 'clg-' + sent.length;
      const many = b.fields && b.fields.dog_ids ? b.fields.dog_ids.split('|').map((d, i) => 'clg-d' + i) : undefined;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, result: { status: 'saved', id, ids: many, at: '2026-11-20T12:00:00.000Z' } }) });
    });
    await HUBS.cdhub.open(page, guard);
    await tab(page, 'compliance');
    for (const id of ['compJobs']) await compOpen(page, id);   // its sections sit on Compliance tabs
    const nails = page.locator('#compJobs .jcard[data-job="nails"]');
    await nails.getByRole('button', { name: 'Done: Pretend nails' }).click();
    const ticks = nails.locator('[data-job-tick="nails"]');
    const n = await ticks.count();
    expect(n).toBeGreaterThan(1);
    for (let i = 0; i < n; i++) await ticks.nth(i).check();
    await nails.getByRole('button', { name: 'Done: Pretend nails' }).click();
    const offer = page.locator('#compJobs .jcard[data-job="nails"] [data-done-photo="nails"] [data-ev-photo]');
    await expect(offer).toContainText('Add photo');
    const saves = sent.length;
    expect(sent.every((b) => b.table === 'check_log')).toBe(true);   // the dog rows are saved before any photo
    await offer.locator('input[type=file]').setInputFiles({ name: 'nails.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') });
    await expect(offer).toContainText('Photo kept');
    const links = sent.slice(saves).filter((b) => b.action === 'link_add');
    expect(sent.slice(saves).filter((b) => b.action === 'file_add')).toHaveLength(1);
    expect(links.length).toBeGreaterThanOrEqual(n);
    links.forEach((l) => expect(l.fields).toMatchObject({ from_table: 'check_log', role: 'evidence', to_table: 'files', to_id: 'fil-1' }));
  });
  // 20 Dec 2026: a room said "52 job records" but listed only the newest 30, with nothing saying so. Now it names both
  // counts and Show 30 more adds the next ones in place (the open list is not redrawn), down to the oldest.
  test('a room with 52 job records names both counts, and Show 30 more reaches the oldest without redrawing @regression', async ({ page, guard }) => {
    addTable(guard.world, 'BLD-check_type.csv', TYPES);
    const day = (i) => new Date(Date.UTC(2026, 0, 1 + i, 9)).toISOString().replace('.000', '');
    addTable(guard.world, 'BLD-check_log.csv', csv(LOG_H, Array.from({ length: 52 }, (_, i) =>
      `l${i},t,t2,area-1,,,,ok,${day(i)},,${day(i)},Staff A,,,tapped`)));
    await HUBS.cdhub.open(page, guard);
    await page.waitForFunction(() => window.LOAD && LOAD.later === 'ok');
    await tab(page, 'areas');
    const more = page.locator('#main details.amore').filter({ has: page.locator('[data-history="area-1"]') });
    await more.locator(':scope > summary').click();   // a room's history sits under Details (3 Dec 2026)
    const hist = more.locator('[data-history="area-1"]');
    await hist.locator(':scope > summary').click();
    await hist.evaluate((d) => { d._kept = 1; });
    await expect(hist.locator(':scope > summary')).toHaveText(/52 job records · newest 30 shown/);
    await expect(hist.locator('.dcs-row')).toHaveCount(30);
    await expect(hist.locator('.dcs-row').first()).toContainText('21 Feb 2026');
    await hist.locator('[data-history-more]').click();
    await expect(hist.locator('.dcs-row')).toHaveCount(52);
    await expect(hist.locator(':scope > summary')).toHaveText(/^\s*52 job records\s*$/);
    await expect(hist.locator('[data-history-more]')).toHaveCount(0);
    await expect(hist.locator('.dcs-row').last()).toContainText('1 Jan 2026');
    expect(await hist.evaluate((d) => d._kept === 1 && d.open)).toBe(true);   // the same list, still open
    const dates = await hist.locator('.dcs-row > span.mut:first-child').allTextContents();
    expect(dates.filter((t) => /\d{1,2} \w{3} 2026/.test(t))).toHaveLength(52);   // every row keeps its date
  });
});
