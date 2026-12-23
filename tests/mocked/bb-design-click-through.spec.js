// Breed Better built to the owner's design (13 Nov 2026): every Breed Better button and tab, collapsed and expanded, at 360px
// and on a desktop. Each click checks where it landed: no dead buttons, no silent loops, no sideways scroll at 360px.
// Invented animals and rows only: the hub's own test dogs (sub-test-dog-1, sub-test-dog-2, sub-test-pup-1) and the rows below.
// BB_SHOTS=<folder> also saves a picture of each screen (built screens only, invented data).
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const FTB_HEAD = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'breed-better', 'BLD-fit_to_breed.csv'), 'utf8').trim();
const csv = (rows) => rows.join('\n') + '\n';
const ROWS = {
  'BLD-score_scheme.csv': csv(['id,name,species_id,breed,version,effective_from,status,target_points,target_is,source',
    's-look,Invented look scheme,dog,,1,2026-01-01,active,70,percent,invented']),
  // section icons from the optional icon cell (main reads it); colours as colour words
  'BLD-score_band.csv': csv(['id,scheme_id,key,label,colour,sort_order,kind,icon',
    'b-a,s-look,a,Section A,purple,1,points,target',
    'b-g,s-look,g,Must pass,red,2,gate,star',
    'b-h,s-look,h,Section B,orange,3,points,heart',
    'b-f,s-look,f,Section C,yellow,4,points,stethoscope',
    'b-t,s-look,t,Section D,green,5,points,smile',
    'b-r,s-look,r,Section E,blue,6,points,family',
    'b-s,s-look,s,Status,black,7,status,']),
  // the species row names the Dogs tab (main: species words)
  'BLD-species.csv': csv(['id,code,common_name,plural_word', 'dog,dog,Dog,Dogs']),
  'BLD-score_criterion.csv': csv(['id,scheme_id,band_id,key,label,evidence_source,subject_field,evidence_match,answer_field,date_field,reads,applies_to,valid_months,due_soon_days,lapsed_affects_verdict,when_missing,guidance,proof_label,authority',
    'c-look,s-look,b-a,look,Looks answer,judged,,,,,latest,,,,,unknown,,,invented',
    'c-hips-g,s-look,b-g,hips_g,Hips X-ray,BLD-health_screen,subject_id,test=hips,grade,tested_on,latest,,24,60,FALSE,unknown,,hip score certificate,invented',
    'c-elb-g,s-look,b-g,elb_g,Elbows X-ray,BLD-health_screen,subject_id,test=elbows,grade,tested_on,latest,,24,60,FALSE,unknown,,elbow score sheet,invented',
    'c-pat-g,s-look,b-g,pat_g,Patella check,BLD-health_screen,subject_id,test=patella,grade,tested_on,latest,,12,60,FALSE,unknown,,patella grade record,invented',
    'c-ftb-g,s-look,b-g,ftb_g,Fit to Breed,BLD-fit_to_breed,subject_id,,outcome,assessed_on,latest,,12,60,FALSE,unknown,,signed Fit to Breed form,invented',
    'c-eyes,s-look,b-h,eyes,Eyes,BLD-health_screen,subject_id,test=eyes,grade,tested_on,latest,,12,60,FALSE,unknown,,,invented',
    'c-hips-p,s-look,b-h,hips_p,Hips grade,BLD-health_screen,subject_id,test=hips,grade,tested_on,latest,,,,,unknown,,,invented',
    'c-ftb-p,s-look,b-f,ftb_p,Fit to Breed points,BLD-fit_to_breed,subject_id,,outcome,assessed_on,latest,,,,,unknown,,,invented',
    'c-temp,s-look,b-t,temp,Temperament answer,judged,,,,,latest,,,,,unknown,,,invented',
    'c-lit,s-look,b-r,litters,Litters on file,BLD-litter,dam_subject_id,,,born_on,count,sex=F,,,,unknown,,,invented',
    'c-status,s-look,b-s,status,Status,BLD-subject_status,subject_id,,state,,latest,,,,,unknown,,,invented']),
  'BLD-score_point.csv': csv(['id,criterion_id,answer_match,points,gate_outcome,note',
    'p1,c-look,is:Yes,5,,', 'p2,c-look,any,0,,',
    'p3,c-hips-g,in:Excellent|Good,,pass,', 'p4,c-hips-g,any,,fail,',
    'p5,c-elb-g,in:0,,pass,', 'p6,c-elb-g,any,,fail,',
    'p7,c-pat-g,in:0,,pass,', 'p8,c-pat-g,any,,fail,',
    'p9,c-ftb-g,is:fit,,pass,', 'p10,c-ftb-g,any,,fail,',
    'p11,c-eyes,is:Unaffected,10,,', 'p12,c-eyes,any,0,,',
    'p13,c-hips-p,is:Excellent,15,,', 'p14,c-hips-p,is:Good,10,,', 'p15,c-hips-p,any,0,,',
    'p16,c-ftb-p,is:fit,25,,', 'p17,c-ftb-p,any,0,,',
    'p18,c-temp,is:Calm,15,,', 'p19,c-temp,any,5,,',
    'p20,c-lit,range:1-6,12,,', 'p21,c-lit,any,0,,']),
  'BLD-score_enrolment.csv': csv(['id,tenant_id,scheme_id,subject_id,valid_from,is_active,source',
    'e1,t-test,s-look,sub-test-dog-1,2026-01-01,TRUE,invented', 'e2,t-test,s-look,sub-test-dog-2,2026-01-01,TRUE,invented', 'e3,t-test,s-look,sub-test-pup-1,2026-01-01,TRUE,invented']),
  'BLD-score_judgement.csv': csv(['id,tenant_id,subject_id,criterion_id,answer,judged_on,judged_by,note',
    'j1,t-test,sub-test-dog-1,look,Yes,2026-09-01,Owner,', 'j2,t-test,sub-test-dog-1,temp,Calm,2026-09-01,Owner,']),
  'BLD-health_screen.csv': csv(['id,subject_id,test,grade,tested_on',
    'h1,sub-test-dog-1,hips,Good,2025-06-01', 'h2,sub-test-dog-1,elbows,0,2025-06-01', 'h3,sub-test-dog-1,patella,0,2025-12-02', 'h4,sub-test-dog-1,eyes,Unaffected,2025-11-20',
    'h5,sub-test-dog-2,hips,Poor,2025-06-01', 'h6,sub-test-dog-2,eyes,Unaffected,2025-11-07', 'h7,sub-test-pup-1,elbows,0,2026-10-02']),
  'BLD-fit_to_breed.csv': FTB_HEAD + '\nftb-1,t-test,sub-test-dog-1,2026-10-03,fit,,,,,,,,,,,,,,2027-10-03\n',
  'BLD-dna_marker.csv': csv(['code,name,group_label,inheritance_mode,copies_0,copies_1,copies_2,breeding_rule,source,scored',
    'TESTR,Recessive example,Group A,autosomal recessive,clear,carrier,affected,Never carrier x carrier.,example source,false']),
  'BLD-dna_result.csv': csv(['id,tenant_id,subject_id,marker_code,copies,genotype,interpretation,lab,tested_on', 'd1,t-test,sub-test-dog-1,TESTR,1,N/r,carrier,Lab A,2026-03-02']),
  'BLD-grade_band.csv': csv(['id,species_id,test,test_label,scale,grade_match,level,label,sort_order,source',
    'g1,dog,hips,Hips,invented scale,in:Excellent|Good,good,Excellent or Good,1,invented', 'g2,dog,hips,Hips,,is:Fair,watch,Fair,2,invented', 'g3,dog,hips,Hips,,in:Borderline|Poor,poor,Borderline or Poor,3,invented'])
};
function world() {
  const d = buildWorld();
  Object.keys(ROWS).forEach((f, i) => d.file('bbd-' + i, f, ROWS[f], { parents: [IDS.bld], driveId: 'drv-alpha1' }));
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });
const SHOTS = process.env.BB_SHOTS;
async function shot(page, name, w) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(SHOTS, name + '-' + w + '.png'), fullPage: true });
}

const signIn = async (page) => {
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await expect(page.locator('#nav button[data-go]').first()).toBeVisible();
};
async function openBB(page, hash) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00Z'));
  await page.goto('cdhub/' + (hash || ''));
  await signIn(page);
  if (!hash) await tabClick(page, '#nav button[data-go="breed"]');
  await expect(page.locator('#main h2')).toContainText('Breed 7');
}
const root = (page) => page.locator('#bbRoot');
const tab = (page, k) => page.locator('#bbRoot nav.bb-tabs [data-bb-tab="' + k + '"]');
async function noSideways(page) {
  const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(o, 'no sideways scroll').toBeLessThanOrEqual(0);
}

for (const [w, h] of [[360, 800], [1280, 900]]) {
  test.describe('Breed Better to the owner\'s design at ' + w + 'px', () => {
    test.use({ viewport: { width: w, height: h } });

    test('five tabs at the bottom, above the house bar, in order; each lands and has its own address; they stay on a dog page', async ({ page }) => {
      await openBB(page);
      const bar = page.locator('#bbRoot nav.bb-tabs');
      await expect(bar.locator('.bb-tab .bb-tabw')).toHaveText(['Score', 'Evidence', 'Dogs', 'Calendar', 'More']);
      await expect(tab(page, 'dogs')).toHaveAttribute('aria-current', 'page');
      const bb = await bar.boundingBox(), house = await page.locator('nav.house-tabs').boundingBox();
      expect(bb.y + bb.height).toBeLessThanOrEqual(house.y + 1);
      expect(bb.y + bb.height).toBeGreaterThan(house.y - 2);
      await noSideways(page);
      await shot(page, 'list', w);
      const lands = [['cal', /#\/breed\/calendar$/, 'Calendar'], ['more', /#\/breed\/more$/, 'More'], ['evidence', /#\/breed\/evidence\.sub-test-dog-1$/, 'Evidence'],
        ['score', /#\/breed\/score\.sub-test-dog-1$/, 'Breed 7 verdict'], ['dogs', /#\/breed\/dogs$/, 'All dogs']];
      for (const [k, url, text] of lands) {
        await tab(page, k).click();
        await expect(page).toHaveURL(url);
        await expect(root(page)).toContainText(text);
        await expect(tab(page, k)).toHaveAttribute('aria-current', 'page');
        await expect(page.locator('#bbRoot nav.bb-tabs .bb-tab')).toHaveCount(5);
        await noSideways(page);
      }
      // Back goes to the tab before; a reload keeps the tab
      await page.goBack();
      await expect(page).toHaveURL(/#\/breed\/score\.sub-test-dog-1$/);
      await tab(page, 'cal').click();
      await page.reload();
      if (await page.locator('#signinbtn').count()) await signIn(page);
      await expect(page).toHaveURL(/#\/breed\/calendar$/);
      await expect(root(page).locator('h3')).toHaveText('Calendar');
    });

    test('the last row and controls clear both bars; the house bar is unchanged and has no Breed Better item', async ({ page }) => {
      await openBB(page);
      await expect(page.locator('nav.house-tabs > [data-go="breed"], nav.house-tabs > a[data-nav="breed"]')).toHaveCount(0);
      await expect(page.locator('nav.house-tabs')).not.toContainText('Calendar');
      // 29 Nov 2026: the list draws after the heading, so scrolling at once could happen on a short page with no rows yet
      // (the last row then sat below the bar, about 1 run in 3). Wait for every row, then scroll and measure until settled.
      await expect(page.locator('#bbList .bb-dog')).toHaveCount(3);
      await expect.poll(async () => {
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        const last = await page.locator('#bbList .bb-dog').last().boundingBox();
        const bar = await page.locator('#bbRoot nav.bb-tabs').boundingBox();
        return last.y + last.height - bar.y;
      }, { message: 'the last row ends above the Breed Better bar' }).toBeLessThanOrEqual(1);
    });

    test('Score tab with no dog chosen opens the first in the list; then the last dog viewed; prev and next walk the list', async ({ page }) => {
      await openBB(page);
      await expect(page.locator('#bbList .bb-dog .bb-name')).toHaveText(['Test Dog One', 'Test Pup One', 'Test Dog Two']);
      await tab(page, 'score').click();
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Dog One');
      await expect(root(page)).toContainText('1 of 3');
      await page.getByRole('button', { name: 'Next: Test Pup One' }).click();
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Pup One');
      await expect(page).toHaveURL(/#\/breed\/score\.sub-test-pup-1$/);
      await page.getByRole('button', { name: 'Previous: Test Dog One' }).click();
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Dog One');
      await page.locator('#bbRoot [data-bb-back]').click();
      await expect(page).toHaveURL(/#\/breed\/dogs$/);
      await page.locator('#bbRoot [data-bb-open="sub-test-dog-2"]').click();
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Dog Two');
      await tab(page, 'cal').click();
      await tab(page, 'score').click();
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Dog Two');
    });

    test('every verdict filter, the sex filter, the search and all seven sorts', async ({ page }) => {
      await openBB(page);
      const rows = page.locator('#bbList .bb-dog');
      const counts = { '': 3, pass: 1, below_target: 0, unverified: 1, fail: 1 };
      for (const k of Object.keys(counts)) {
        await page.locator('#bbRoot [data-bb-filter="' + k + '"]').click();
        await expect(page.locator('#bbRoot [data-bb-filter="' + k + '"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(rows).toHaveCount(counts[k]);
      }
      await page.locator('#bbRoot [data-bb-filter=""]').click();
      for (const [k, n] of [['F', 2], ['M', 1], ['', 3]]) {
        await page.locator('#bbRoot [data-bb-sex="' + k + '"]').click();
        await expect(rows).toHaveCount(n);
      }
      await page.locator('#bbSearch').fill('pup');
      await expect(rows).toHaveCount(1);
      await expect(root(page)).toContainText('1 of 3 shown');
      await page.locator('#bbSearch').fill('');
      const firsts = { verdict: 'Test Dog One', high: 'Test Dog One', low: 'Test Pup One', name: 'Test Dog One', oldest: 'Test Dog Two', youngest: 'Test Pup One', attention: 'Test Dog Two' };
      for (const k of Object.keys(firsts)) {
        await page.locator('#bbSort').selectOption(k);
        await expect(rows.first().locator('.bb-name')).toHaveText(firsts[k]);
      }
    });

    test('the list row: name 16px, score 18px, verdict word, one section icon per section; a tap opens the Score tab at its address', async ({ page }) => {
      await openBB(page);
      const row = page.locator('#bbList .bb-dog').first();
      expect(await row.locator('.bb-name').evaluate((e) => getComputedStyle(e).fontSize)).toBe('16px');
      expect(await row.locator('.bb-name').evaluate((e) => getComputedStyle(e).fontWeight)).toBe('600');
      expect(await row.locator('.bb-l2').evaluate((e) => getComputedStyle(e).fontWeight)).toBe('400');
      expect(await row.locator('.bb-l2 span').first().evaluate((e) => getComputedStyle(e).fontWeight)).toBe('400');
      expect(await row.locator('.bb-pts').evaluate((e) => getComputedStyle(e).fontWeight)).toBe('400');
      const space = await row.evaluate((el) => {
        const icons = el.querySelector('.bb-secs');
        const pad = getComputedStyle(el).paddingBottom;
        const gap = el.getBoundingClientRect().bottom - icons.getBoundingClientRect().bottom;
        return { pad, gap };
      });
      expect(space.pad, 'house pad under the row').toBe('12px');
      expect(space.gap, 'icons clear the bottom edge').toBeGreaterThanOrEqual(12);
      expect(await row.locator('.bb-big').evaluate((e) => getComputedStyle(e).fontSize)).toBe('18px');
      await expect(row.locator('.bb-big')).toHaveText('77');
      await expect(row).toContainText('77 of 82');
      await expect(row.locator('.bb-vw')).toHaveText('Pass');
      await expect(row.locator('.bb-secs i')).toHaveCount(6);
      expect(await row.evaluate((e) => getComputedStyle(e).backgroundColor)).toMatch(/rgba\(0, 0, 0, 0\)|transparent|rgb\(/);
      await row.click();
      await expect(page).toHaveURL(/#\/breed\/score\.sub-test-dog-1$/);
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Dog One');
      await expect(tab(page, 'score')).toHaveAttribute('aria-current', 'page');
    });

    test('the dog page: verdict box with the worked-out percent line, Scored on, section counts, folds and Show done, To prove, Open', async ({ page }) => {
      await openBB(page, '#/breed/score.sub-test-dog-1');
      const box = page.locator('#bbRoot .bb-vbox');
      await expect(box).toContainText('Pass');
      await expect(box).toContainText('of 82 points');
      await expect(box.locator('.bb-pct')).toHaveText('Target 70%. This dog ' + Math.round(100 * 77 / 82) + '%.');
      await expect(box).toContainText('77 earned');
      await expect(box).toContainText('0 to prove');
      await expect(box).toContainText('5 lost');
      await expect(box).toContainText('Scored on 13 Nov 2026');
      const must = page.locator('#bbRoot details.bb-band[data-bb-band="b-g"]');
      await expect(must.locator(':scope > summary')).toContainText('Must pass');
      await expect(must.locator(':scope > summary .cnt')).toHaveText('4 of 4 met');
      await expect(page.locator('#bbRoot details.bb-band[data-bb-band="b-h"] > summary .cnt')).toHaveText('20 of 25');
      await expect(page.locator('#bbRoot details.bb-band[data-bb-band="b-s"] > summary .bb-tag')).toHaveCount(1);
      // Information fold
      await page.locator('#bbRoot details.bb-infobox summary').click();
      await expect(page.locator('#bbRoot details.bb-infobox')).toHaveAttribute('open', '');
      // every section folds open and shut
      for (const s of await page.locator('#bbRoot details.bb-band').all()) {
        await s.locator(':scope > summary').click();
        await expect(s).toHaveAttribute('open', '');
      }
      // the due line comes first; done lines sit under Show done
      await expect(must.locator('.bb-line').first()).toContainText('Patella check');
      await expect(must.locator('.bb-line').first()).toContainText('Due 2 Dec 2026');
      const done = must.locator('details.bb-showdone');
      await expect(done.locator('summary')).toContainText('Show done');
      await done.locator('summary').click();
      await expect(done.locator('.bb-line', { hasText: 'Hips X-ray' })).toBeVisible();
      await expect(page.locator('#bbRoot details.bb-band[data-bb-band="b-a"]')).toContainText('judged by Owner');
      await shot(page, 'score', w);
      // the DNA panel fold
      await page.locator('#bbRoot details.bb-dna summary').click();
      await expect(page.locator('#bbRoot details.bb-dna')).toContainText('DNA panel');
      await expect(page.locator('#bbRoot details.bb-dna')).toContainText('1 Carrier');
      await expect(page.locator('#bbRoot details.bb-dna .bb-gband[data-level="good"]')).toHaveText('Good');
      // Open on a line is the add/edit screen, and Back returns to the dog
      await done.locator('.bb-line', { hasText: 'Hips X-ray' }).getByRole('button', { name: 'Open' }).click();
      await expect(page.locator('[data-bb-edit-screen]')).toBeVisible();
      await expect(page.locator('#bbRoot nav.bb-tabs .bb-tab')).toHaveCount(5);
      await page.locator('[data-bb-edit-screen]').getByRole('button', { name: 'Back' }).click();
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Dog One');
      await noSideways(page);
    });

    test('an Unverified check shows what is still to prove; Unverified, never Unproven', async ({ page }) => {
      await openBB(page, '#/breed/score.sub-test-pup-1');
      const must = page.locator('#bbRoot details.bb-band[data-bb-band="b-g"]');
      await must.locator(':scope > summary').click();
      await expect(must.locator(':scope > summary .cnt')).toHaveText('1 of 4 met');
      await expect(must.locator('.bb-line', { hasText: 'Hips X-ray' })).toContainText('Unverified');
      await expect(must.locator('.bb-line', { hasText: 'Hips X-ray' }).locator('.bb-prove')).toHaveText('To prove: hip score certificate');
      await expect(must.locator('.bb-line', { hasText: 'Fit to Breed' }).locator('.bb-prove')).toHaveText('To prove: signed Fit to Breed form');
      await expect(page.locator('#main')).not.toContainText(/unproven/i);
      await expect(page.locator('#main')).not.toContainText(/\b\d{4}-\d{2}-\d{2}\b/);
    });

    test('Calendar: n due in the next 30 days, Due / Done / All with counts, pager, a tapped day and clearing it, a row opens that check', async ({ page }) => {
      await openBB(page, '#/breed/calendar');
      await expect(root(page).locator('h3')).toHaveText('Calendar');
      await expect(page.locator('#bbRoot [data-bb-caljump="soon"] .cnt')).toHaveText('2');   // 4 Dec 2026: three counts, each a button
      const f = (k) => page.locator('#bbRoot [data-bb-cal="' + k + '"]');
      await expect(f('due')).toHaveAttribute('aria-pressed', 'true');
      const num = async (k) => Number((await f(k).locator('.cnt').textContent()).trim());
      expect(await num('all')).toBe(await num('due') + await num('done'));
      await expect(root(page)).toContainText('November 2026');
      await expect(page.locator('#bbRoot .bb-today')).toHaveText(/^13/);
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow')).toHaveCount(2);
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow').first()).toContainText('Test Dog Two, Eyes');
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow').first()).toContainText('Overdue');
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow').nth(1)).toContainText('20 Nov 2026');
      await shot(page, 'calendar', w);
      // a day with nothing is not a button
      await expect(page.locator('#bbRoot button.bb-day', { hasText: /^8$/ })).toHaveCount(0);
      await page.locator('#bbRoot [data-bb-day="2026-11-07"]').click();
      await expect(root(page)).toContainText('Showing 7 Nov 2026');
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow')).toHaveCount(1);
      await page.locator('#bbRoot [data-bb-day="2026-11-07"]').click();
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow')).toHaveCount(2);
      await page.locator('#bbRoot [data-bb-day="2026-11-20"]').click();
      await page.getByRole('button', { name: 'Show the whole month' }).click();
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow')).toHaveCount(2);
      for (const k of ['done', 'all', 'due']) { await f(k).click(); await expect(f(k)).toHaveAttribute('aria-pressed', 'true'); }
      await page.getByRole('button', { name: 'Next month' }).click();
      await expect(root(page)).toContainText('December 2026');
      await expect(page.locator('#bbRoot .bb-callist .bb-calrow', { hasText: 'Patella check' })).toContainText('2 Dec 2026');
      await page.getByRole('button', { name: 'Previous month' }).click();
      await page.getByRole('button', { name: 'Previous month' }).click();
      await expect(root(page)).toContainText('October 2026');
      await page.getByRole('button', { name: 'Next month' }).click();
      // the undated: never recorded at all, listed above the month and open
      await expect(page.locator('#bbRoot details.bb-calnone > summary')).toContainText('No record');
      await expect(page.locator('#bbRoot details.bb-calnone .bb-calrow').first()).toBeVisible();
      await page.locator('#bbRoot .bb-calrow', { hasText: 'Test Dog Two, Eyes' }).click();
      await expect(page).toHaveURL(/#\/breed\/score\.sub-test-dog-2$/);
      await expect(page.locator('#bbRoot details.bb-band[data-bb-band="b-h"]')).toHaveAttribute('open', '');
      await noSideways(page);
    });

    test('Evidence: every dated record for the dog, newest first, filters by kind and by check with counts, used-by', async ({ page }) => {
      await openBB(page, '#/breed/evidence.sub-test-dog-1');
      await expect(root(page)).toContainText('Evidence');
      const items = page.locator('#bbRoot .bb-ev');
      const all = await items.count();
      expect(all).toBeGreaterThan(5);
      await expect(page.locator('#bbRoot [data-bb-evkind=""] .cnt')).toHaveText(String(all));
      await expect(items.first()).toContainText('3 Oct 2026');
      await expect(page.locator('#bbRoot .bb-ev', { hasText: 'Good' })).toContainText('Used by: Hips X-ray, Hips grade');
      await shot(page, 'evidence', w);
      for (const b of await page.locator('#bbRoot [data-bb-evkind]').all()) {
        const n = Number((await b.locator('.cnt').textContent()).trim());
        const k = await b.getAttribute('data-bb-evkind');
        await b.click();
        await expect(page.locator('#bbRoot [data-bb-evkind="' + k + '"]')).toHaveAttribute('aria-pressed', 'true');
        await expect(items).toHaveCount(n);
      }
      await page.locator('#bbRoot [data-bb-evkind=""]').click();
      await page.locator('#bbRoot [data-bb-evcheck]').selectOption({ label: 'Hips grade' });
      await expect(items).toHaveCount(1);
      await expect(items.first()).toContainText('Good');
      await page.locator('#bbRoot [data-bb-evcheck]').selectOption('');
      await expect(items).toHaveCount(all);
      await expect(root(page)).not.toContainText(/Take or add proof|Upload/i);
    });

    test('More: My system, Archive, History, DNA panel and Who sees what each open and come back', async ({ page }) => {
      await openBB(page, '#/breed/more');
      await expect(page.locator('#bbRoot .bb-more .bb-name')).toHaveText(['My system', 'Archive', 'History', 'DNA panel', 'Who sees what']);
      await shot(page, 'more', w);
      const go = async (label, url, text) => {
        await page.locator('#bbRoot .bb-more', { hasText: label }).click();
        await expect(page).toHaveURL(url);
        await expect(root(page)).toContainText(text);
        await expect(tab(page, 'more')).toHaveAttribute('aria-current', 'page');
      };
      await go('My system', /#\/breed\/system$/, '★ = must pass.');
      await page.locator('#bbRoot details.bb-band').first().locator('summary').click();
      await page.locator('#bbRoot [data-bb-tab="more"]').first().click();
      await go('Archive', /#\/breed\/archive$/, 'Animals whose scoring has ended');
      await page.locator('#bbRoot [data-bb-tab="more"]').first().click();
      await go('History', /#\/breed\/history\.sub-test-dog-1$/, 'History');
      await expect(page.locator('#bbRoot .bb-hist').first()).toContainText('3 Oct 2026');
      await expect(page.locator('#bbRoot .bb-hist').first().locator('.bb-v')).toHaveText('Pass');
      await shot(page, 'history', w);
      await page.getByRole('button', { name: 'Next: Test Pup One' }).click();
      await expect(page).toHaveURL(/#\/breed\/history\.sub-test-pup-1$/);
      await page.locator('#bbRoot [data-bb-tab="more"]').first().click();
      await go('DNA panel', /#\/breed\/dna$/, 'Grade to colour');
      await expect(page.locator('#bbRoot .bb-gradebands .bb-gband')).toHaveText(['Excellent or Good', 'Fair', 'Borderline or Poor']);
      await page.locator('#bbRoot [data-bb-calc="sire:1"]').click();
      await page.locator('#bbRoot [data-bb-calc="dam:1"]').click();
      await expect(page.locator('#bbRoot .bb-calcout')).toContainText('25%');
      await page.locator('#bbRoot .bb-setup details summary').first().click();
      await expect(page.locator('#bbRoot .bb-setup')).toContainText('Never carrier x carrier.');
      await shot(page, 'dna', w);
      await page.locator('#bbRoot [data-bb-tab="more"]').first().click();
      await go('Who sees what', /#\/breed\/viewers$/, 'Level A sees records');
      await expect(page.locator('#bbRoot [data-bb-viewer="inspector"] li[data-on="true"]', { hasText: 'Pass, Unverified or Fail' })).toHaveCount(1);
      for (const t of ['Points', 'The target', 'Ranking (best to worst)']) {
        await expect(page.locator('#bbRoot li[data-on="true"]', { hasText: t })).toHaveCount(0);
      }
      await expect(root(page).locator('input, select, textarea, form')).toHaveCount(0);
      await shot(page, 'viewers', w);
    });

    test('the dog card heading (main\'s card) opens that dog\'s Score tab with the five tabs; Back returns to the card', async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-11-13T10:00:00Z'));
      await page.goto('cdhub/');
      await signIn(page);
      await tabClick(page, '#nav button[data-go="dogs"]');
      const card = page.locator('article.dc[data-dog="sub-test-dog-1"]');
      await card.locator('section.bb-sec .bb-sechd').click();
      await expect(page.locator('#bbRoot .bb-head h3')).toHaveText('Test Dog One');
      await expect(page.locator('#bbRoot .bb-vbox')).toContainText('Breed 7 verdict');
      await expect(page.locator('#bbRoot nav.bb-tabs .bb-tab')).toHaveCount(5);
      await expect(tab(page, 'score')).toHaveAttribute('aria-current', 'page');
      await page.getByRole('button', { name: /Back to Test Dog One/ }).click();
      await expect(page.locator('#main h2')).toContainText('Dogs');
      await noSideways(page);
    });

    test('look: Lexend 400/500/600 only, nothing under 14px, no outline wider than 1px', async ({ page }) => {
      await openBB(page, '#/breed/score.sub-test-dog-1');
      const bad = await page.locator('#bbRoot *').evaluateAll((els) => els.filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').map((e) => {
        const c = getComputedStyle(e);
        return { w: c.fontWeight, s: parseFloat(c.fontSize), o: c.outlineStyle !== 'none' ? parseFloat(c.outlineWidth) : 0, t: e.textContent.trim().slice(0, 20) };
      }).filter((x) => !['400', '500', '600'].includes(x.w) || (x.t && x.s < 14) || x.o > 1));
      expect(bad).toEqual([]);
      await page.emulateMedia({ colorScheme: 'dark' });
      await shot(page, 'score-dark', w);
    });
  });
}

// The Breed Better list and Information box show the dog card's own photo (the open main link), not the old photo cell.
const MAIN = 'drv-photo-bb-main', OLD = 'drv-photo-bb-old';
const photoTest = base.extend({ world: async ({}, use) => {
  const w = world();
  w.file(MAIN, 'main.png', '', { mimeType: 'image/png' });
  w.file(OLD, 'old.png', '', { mimeType: 'image/png' });
  await use(w);
} });
photoTest('the Breed Better list and Information show the dog card main photo, not the old photo cell @regression @live', async ({ page }) => {
  await openBB(page);
  await page.evaluate(([main, old]) => {
    T['BLD-files.csv'] = (T['BLD-files.csv'] || []).concat([{ id: 'fil-pretend-main', kind: 'photo', drive_file_id: main }]);
    T['BLD-links.csv'] = (T['BLD-links.csv'] || []).concat([{ id: 'lnk-pretend-main', from_table: 'subject', from_id: 'sub-test-dog-1', role: 'main', to_table: 'files', to_id: 'fil-pretend-main', from_date: '2026-01-01' }]);
    CD._byId['sub-test-dog-1'].photo = old;
    go(SHOWN, false);
  }, [MAIN, OLD]);
  const row = page.locator('#bbList .bb-dog[data-bb-open="sub-test-dog-1"] img[data-photo-id]');
  await expect(row).toHaveAttribute('data-photo-id', MAIN);
  await page.goto('cdhub/#/breed/score.sub-test-dog-1');
  await expect(page.locator('#bbRoot .bb-infobox img[data-photo-id]')).toHaveAttribute('data-photo-id', MAIN);
  await expect(page.locator('#bbRoot img[data-photo-id="' + OLD + '"]')).toHaveCount(0);
});

/* THE DOG PAGE HEADER (4 Dec 2026: the name was the least visible thing and there was no photo). The dog card main photo
   sits large beside the name, which is the page heading; sex and age under it; the verdict and the score on one line;
   previous and next are icon buttons. */
photoTest('Breed Better dog page header shows the main photo large, the name as the heading, sex and age, verdict and score @regression', async ({ page }) => {
  await openBB(page);
  await page.evaluate((main) => {
    T['BLD-files.csv'] = (T['BLD-files.csv'] || []).concat([{ id: 'fil-pretend-main', kind: 'photo', drive_file_id: main }]);
    T['BLD-links.csv'] = (T['BLD-links.csv'] || []).concat([{ id: 'lnk-pretend-main', from_table: 'subject', from_id: 'sub-test-dog-1', role: 'main', to_table: 'files', to_id: 'fil-pretend-main', from_date: '2026-01-01' }]);
  }, MAIN);
  await page.goto('cdhub/#/breed/score.sub-test-dog-1');
  const head = page.locator('#bbRoot [data-subject-head]');
  await expect(head.locator('img[data-photo-id]')).toHaveAttribute('data-photo-id', MAIN);
  // 20 Dec 2026: the header photo is the round photo with the score ring, larger than the list's (84px), not a square
  const box = await head.locator('.bb-ph-big').boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(120);
  await expect(head.locator('.bb-ph-big svg.bb-ring')).toHaveCount(1);
  expect(await head.locator('.bb-ph-big .bb-pic').evaluate((e) => getComputedStyle(e).borderRadius)).toBe('50%');
  const name = head.locator('h3[data-subject]');
  const nameText = (await name.textContent()).trim();
  expect(nameText.length).toBeGreaterThan(0);
  expect(await name.evaluate((e) => [getComputedStyle(e).fontSize, getComputedStyle(e).fontWeight])).toEqual(['18px', '600']);
  await expect(head.locator('.bb-dsub')).toContainText(/(Male|Female)/);
  await expect(head.locator('.bb-dscore .bb-v')).toHaveCount(1);
  await expect(head.locator('.bb-dscore')).toContainText(/\d+ of \d+/);
  const steps = page.locator('#bbRoot .bb-nav .bb-pn button');
  await expect(steps.first()).toHaveAttribute('aria-label', /^Previous/);
  await expect(steps.last()).toHaveAttribute('aria-label', /^Next/);
  expect(((await steps.first().textContent()) || '').trim()).toBe('');
});

photoTest('Breed Better dog page with no photo offers Add photo, which opens the dog card photo menu @regression', async ({ page }) => {
  await openBB(page, '#/breed/score.sub-test-dog-2');
  const add = page.locator('#bbRoot [data-subject-head] [data-bb-photo]');
  await expect(add).toContainText('Add photo');
  await add.click();
  const card = page.locator('article.dc[data-dog="sub-test-dog-2"]');
  await expect(card.locator('[data-photo-menu]')).toBeVisible();
  await expect(card.locator('[data-photo-open]')).toHaveAttribute('aria-expanded', 'true');
});

/* NO DEAD ENDS IN BREED BETTER (4 Dec 2026, the owner: Calendar said "0 due in the next 30 days" while Due said 220, and the
   month had no dots). Each Calendar count is a button to its list, the lists sit above the month, and every count, filter
   and row in Score, Evidence, Dogs, Calendar and More opens something or says none: the usability guard's dead rule. */
const { usabilityInPage } = require('../support/usability-guard');
test('Breed Better Calendar counts jump to their lists above the month, and no tab has a dead count @regression', async ({ page }) => {
  await openBB(page, '#/breed/calendar');
  const jumps = page.locator('#bbRoot [data-bb-caljump]');
  await expect(jumps).toHaveText([/^Overdue \d+$/, /^No record \d+$/, /^Due in 30 days \d+$/]);
  for (const k of ['overdue', 'missing', 'soon']) {
    const b = page.locator('#bbRoot [data-bb-caljump="' + k + '"]');
    const n = Number((await b.locator('.cnt').textContent()).trim());
    expect(n, k).toBeGreaterThan(0);
    await page.locator('#bbRoot details[data-bb-band="cal-' + k + '"] > summary').click();   // closed by hand: the count opens it again
    await expect(page.locator('#bbRoot details[data-bb-band="cal-' + k + '"]')).not.toHaveAttribute('open', '');
    await b.click();
    const sec = page.locator('#bbRoot details[data-bb-band="cal-' + k + '"]');
    await expect(sec).toHaveAttribute('open', '');
    await expect(sec.locator('.bb-calrow')).toHaveCount(n);
    await expect(sec.locator('.bb-calrow').first()).toBeInViewport();
    await expect(sec.locator('h4.bb-caldog').first()).toBeVisible();
  }
  const listAbove = await page.evaluate(() => document.querySelector('#bbRoot .bb-calsec').compareDocumentPosition(document.querySelector('#bbRoot .bb-month')) & Node.DOCUMENT_POSITION_FOLLOWING);
  expect(listAbove).toBeTruthy();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(root(page)).not.toContainText('Nothing here');
  await expect(page.locator('#bbRoot .bb-callist')).toContainText('January 2027: none');
  const U = usabilityInPage.toString();
  for (const h of ['#/breed/score.sub-test-dog-2', '#/breed/evidence.sub-test-dog-2', '#/breed/dogs', '#/breed/calendar', '#/breed/more']) {
    await page.goto('cdhub/' + h);
    await expect(page.locator('#bbRoot nav.bb-tabs')).toBeVisible();
    await page.evaluate(() => document.querySelectorAll('#bbRoot details').forEach((d) => { d.open = true; }));
    const dead = (await page.evaluate(`(${U})('#bbRoot', {dead: true})`)).filter((o) => o.rule === 'dead').map((o) => o.el + ' "' + o.text + '"');
    expect(dead, h).toEqual([]);
    await expect(root(page), h).not.toContainText('Nothing here');
    // "... in Settings" always opens Settings: never plain text
    const settingsText = await page.evaluate(() => Array.from(document.querySelectorAll('#bbRoot *')).filter((e) => Array.from(e.childNodes).some((n) => n.nodeType === 3 && /in Settings/i.test(n.textContent)))
      .filter((e) => !e.closest('a[href], button:not([disabled]), [data-go]')).map((e) => e.textContent.trim()));
    expect(settingsText, h).toEqual([]);
  }
  // More > Inspector links with no owner page address: opens Settings at the owner page address box
  await page.goto('cdhub/#/breed/more');
  const ins = page.locator('#bbRoot [data-go="admin/owner-url"]', { hasText: 'Inspector links' });
  await ins.click();
  await expect(page).toHaveURL(/#\/admin/);   // Settings; the box itself is checked in cdhub-admin.spec.js (an owner world)
  await expect(page.locator('#main h2')).toContainText('Settings');
});

/* 18 Dec 2026: the list row's icons sat on the bottom edge, and sex and age were heavier than the name.
   House pad is 12px (tokens.css --house-pad). Phone, tablet and desktop. Invented rows only. */
const ROW_SHOTS = process.env.BB_ROW_SHOTS;
test.describe('Breed 7 row spacing and type at phone, tablet and desktop', () => {
  for (const w of [390, 768, 1280]) {
    test('Breed 7 list row: name is bold, sex and age are not, icons keep 12px under them at ' + w + 'px @regression', async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      await openBB(page);
      const row = page.locator('#bbList .bb-dog').first();
      await expect(row.locator('.bb-name')).toBeVisible();
      const got = await row.evaluate((el) => {
        const name = getComputedStyle(el.querySelector('.bb-name'));
        const sub = getComputedStyle(el.querySelector('.bb-l2 span'));
        const pts = getComputedStyle(el.querySelector('.bb-pts'));
        const icons = el.querySelector('.bb-secs').getBoundingClientRect();
        const box = el.getBoundingClientRect();
        return {
          nameW: name.fontWeight, subW: sub.fontWeight, ptsW: pts.fontWeight,
          namePx: name.fontSize, pad: getComputedStyle(el).paddingBottom,
          gap: box.bottom - icons.bottom,
        };
      });
      expect(got.nameW).toBe('600');
      expect(got.subW).toBe('400');
      expect(got.ptsW).toBe('400');
      expect(got.namePx).toBe('16px');
      expect(got.pad).toBe('12px');
      expect(got.gap).toBeGreaterThanOrEqual(12);
      if (ROW_SHOTS) {
        fs.mkdirSync(ROW_SHOTS, { recursive: true });
        await row.screenshot({ path: path.join(ROW_SHOTS, 'list-row-' + w + '.png') });
        await page.locator('#bbList').screenshot({ path: path.join(ROW_SHOTS, 'list-' + w + '.png') });
      }
      await page.goto('cdhub/#/dogs');
      if (await page.locator('#signinbtn').isVisible()) await signIn(page);
      await tabClick(page, '#nav button[data-go="dogs"]');
      const sec = page.locator('article.dc section.bb-sec:not(.bb-out)').first();
      await expect(sec).toBeVisible();
      const card = await sec.evaluate((el) => {
        const head = el.querySelector('.bb-sechd');
        const s = getComputedStyle(el), h = getComputedStyle(head);
        const last = el.lastElementChild.getBoundingClientRect();
        return {
          pad: s.paddingBottom,
          headTop: parseFloat(h.paddingTop),
          under: el.getBoundingClientRect().bottom - last.bottom,
          title: getComputedStyle(el.querySelector('.bb-sect')).fontWeight,
        };
      });
      expect(card.pad).toBe('12px');
      expect(card.headTop).toBeGreaterThanOrEqual(6);
      expect(card.under).toBeGreaterThanOrEqual(12);
      expect(card.title).toBe('600');
      if (ROW_SHOTS) await sec.screenshot({ path: path.join(ROW_SHOTS, 'dog-section-' + w + '.png') });
    });
  }
});

test.describe('Breed Better tab bar matches the house tab bar', () => {
  test.use({ viewport: { width: 390, height: 900 } });
  test('the five tabs are light cards on the frame with a short line that widens and takes a colour on hover and when selected', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-13T10:00:00Z'));
    await page.goto('cdhub/#/breed/dogs');
    await signIn(page);
    const tabs = page.locator('#bbRoot nav.bb-tabs .bb-tab');
    await expect(tabs).toHaveCount(5);
    const look = () => page.evaluate(() => {
      const q = (el) => { const cs = getComputedStyle(el), bar = getComputedStyle(el.querySelector('.bar')); return { bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, border: cs.borderTopWidth, bar: parseFloat(bar.width), barBg: bar.backgroundColor, cur: el.getAttribute('aria-current') }; };
      return Array.from(document.querySelectorAll('#bbRoot nav.bb-tabs .bb-tab')).map(q);
    });
    await expect.poll(async () => { const r = await look(); const a = r.find((x) => x.cur === 'page'), b = r.find((x) => x.cur !== 'page'); return a.bar > b.bar; }).toBe(true);
    const rest = await look();
    expect(rest.every((x) => x.radius === rest[0].radius && parseFloat(x.radius) > 0 && x.border === '0px')).toBe(true);
    const sel = rest.find((x) => x.cur === 'page'), idle = rest.find((x) => x.cur !== 'page');
    expect(sel.bar).toBeGreaterThan(idle.bar);
    expect(sel.barBg).not.toBe(idle.barBg);
    await expect(page.locator('#bbRoot nav.bb-tabs .bb-tab[aria-current=page]')).toHaveCSS('box-shadow', 'none');
    const after = await page.evaluate(() => getComputedStyle(document.querySelector('#bbRoot nav.bb-tabs .bb-tab[aria-current=page] > span'), '::after').content);
    expect(['none', 'normal']).toContain(after);
    await tabs.nth(3).hover();
    await expect.poll(async () => (await look())[3].bar).toBeGreaterThan(idle.bar);
  });
});
