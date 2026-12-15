// Dog card Medications spacing (8 Dec 2026, house tokens): every inner box (now, due today, courses, stock, prescriptions) pads
// --house-pad, rows inside a box sit 4px apart (the inner step), boxes 8px apart, and every button row is even (same space above
// and below, no touching or overlap; tests/support/button-gaps.js). A dog with a running course, a prescription, two batches
// and doses; invented rows only, clock fixed.
const { test, expect, HUBS } = require('../fixtures/job34/load');
const { csv, put } = require('../support/dog-photo-world');
const { buttonGaps, buttonClash } = require('../support/button-gaps');

const SUBJECT = csv('id,tenant_id,name,sex,dob,kind,neuter_status', ['sub-x1,t,Dog A,Female,2021-01-01,Breeding Female,entire']);
const STATUS = csv('id,tenant_id,subject_id,state', ['s1,t,sub-x1,Active']);
const BATCH_HEAD = 'id,tenant_id,product,batch,use_by,quantity,unit,received_on,supplier,note,corrects_id,change_reason,end_reason,set_by,set_at';
const COURSE_HEAD = 'id,tenant_id,subject_id,product,dose_volume,route,times,start_on,days,end_on,prescription_id,note,corrects_id,change_reason,end_reason,set_by,set_at';
const DSP_HEAD = 'id,tenant_id,subject_id,given_on,product,dose_volume,route,batch,batch_use_by,given_by,note,end_reason,corrects_id,change_reason,course_id,planned_at,outcome,outcome_reason';
const RX_HEAD = 'id,tenant_id,subject_id,vet,issued_on,product,dose,course_days,repeats,valid_until,note,corrects_id,change_reason,end_reason,set_by,set_at';

test('dog card Medications: every inner box pads 12px, rows 4px apart, boxes 8px apart, button rows even, at 412px and 1280px @regression @live', async ({ page, guard }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T09:30:00Z'));
  put(guard.world, 'BLD-subject.csv', SUBJECT); put(guard.world, 'BLD-subject_status.csv', STATUS);
  put(guard.world, 'BLD-med_batch.csv', csv(BATCH_HEAD, ['mbt-1,t,Pretend tablet,PT-1,2027-06-30,30,tablets,2026-11-01,Supplier 1,,,,,Staff A,2026-11-01T10:00:00Z', 'mbt-2,t,Pretend drops,PD-1,2026-12-20,2,bottles,2026-11-01,Supplier 1,,,,,Staff A,2026-11-01T10:00:00Z']));
  put(guard.world, 'BLD-med_course.csv', csv(COURSE_HEAD, ['mcr-1,t,sub-x1,Pretend tablet,1 tablet,Oral,08:00|18:00,2026-11-29,7,,,,,,,Staff A,2026-11-29T07:00:00Z']));
  put(guard.world, 'BLD-prescription.csv', csv(RX_HEAD, ['rx-1,t,sub-x1,Vet practice 1,2026-11-27,Pretend tablet,1 tablet twice daily,7,0,2027-05-27,,,,,Staff A,2026-11-27T10:00:00Z']));
  put(guard.world, 'BLD-dispense.csv', csv(DSP_HEAD, ['g1,t,sub-x1,2026-11-29,Pretend tablet,1 tablet,Oral,PT-1,2027-06-30,Staff A,,,,,mcr-1,2026-11-29T08:00,given,', 'd3,t,sub-x1,2026-11-30,Pretend drops,1 drop,Topical,PD-1,2026-12-20,Staff A,,,,,,,,']));
  await HUBS.cdhub.open(page, guard);
  await page.evaluate(() => go('dogs/sub-x1'));
  const meds = page.locator('#rows article.dc details.meds');
  await meds.locator('> summary').click();
  for (const width of [412, 1280]) {
    await test.step(`live: Medications at ${width}px`, async () => {
      await page.setViewportSize({ width, height: 900 });
      await meds.evaluate((d) => d.querySelectorAll('details').forEach((x) => { x.open = true; }));
      await page.waitForTimeout(250);
      const r = await meds.evaluate((d) => {
        const one = (s) => { const e = d.querySelector(s); if (!e) return null; const c = getComputedStyle(e); return { pad: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft], gap: c.rowGap }; };
        const boxes = Object.fromEntries(['.med-now', '.meds-due', '.med-courses', '.med-stock', '.med-rxs'].map((s) => [s, one(s)]));
        const rows = ['.med-slot', '.med-course', '.med-batch', '.med-rx'].map((s) => [s, one(s) && one(s).gap]);
        const bx = [...d.querySelectorAll(':scope > .dcs-bd > *')].filter((e) => e.getBoundingClientRect().height && /med-(now|due|courses|stock|rxs)/.test(e.className));
        const between = bx.slice(1).map((e, i) => Math.round(e.getBoundingClientRect().top - bx[i].getBoundingClientRect().bottom));
        return { boxes, rows, between };
      });
      for (const [s, b] of Object.entries(r.boxes)) { expect(b, s + ' is drawn').not.toBeNull(); expect(b.pad, s).toEqual(['12px', '12px', '12px', '12px']); expect(b.gap, s).toBe('4px'); }
      for (const [s, g] of r.rows) expect(g, s).toBe('4px');
      expect(r.between.length, 'boxes next to each other').toBeGreaterThan(0);
      for (const g of r.between) expect(g, 'between boxes').toBe(8);
      const CLASH = '(function (sel) { const buttonGaps = ' + buttonGaps.toString() + '; return (' + buttonClash.toString() + ')(sel); })';
      const bad = [...(await page.evaluate('(' + buttonGaps.toString() + ')("#rows article.dc details.meds")')).map((g) => `even: ${g.what}: ${g.above}/${g.below}`),
        ...(await page.evaluate(CLASH + '("#rows article.dc details.meds")')).map((g) => `${g.rule}: ${g.what}: ${g.got}`)];
      expect(bad, width + 'px').toEqual([]);
    });
  }
});
