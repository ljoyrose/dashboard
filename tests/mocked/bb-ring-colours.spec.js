// Breed 7 colour ring (18 Dec 2026): red at the top, then orange, yellow, green, blue, purple.
// The sections are stored out of rainbow order on purpose. Invented rows only.
const fs = require('fs');
const path = require('path');
const { test: base, expect } = require('../support/test');
const { buildWorld, IDS } = require('../support/world');
const { tabClick } = require('../support/tabs');

const csv = (rows) => rows.join('\n') + '\n';
const COLOURS = ['purple', 'blue', 'green', 'yellow', 'orange', 'red'];
const ROWS = {
  'BLD-score_scheme.csv': csv(['id,name,species_id,breed,version,effective_from,status,target_points,target_is,source',
    's-rain,Invented rainbow,dog,,1,2026-01-01,active,50,percent,invented']),
  'BLD-score_band.csv': csv(['id,scheme_id,key,label,colour,sort_order,kind,icon'].concat(COLOURS.map((c, i) =>
    c + ',s-rain,' + c + ',' + c + ',' + c + ',' + (i + 1) + ',' + (c === 'red' ? 'gate' : 'points') + ','))),
  'BLD-score_criterion.csv': csv(['id,scheme_id,band_id,key,label,evidence_source,subject_field,evidence_match,answer_field,date_field,reads,source'].concat(COLOURS.map((c) =>
    'c-' + c + ',s-rain,' + c + ',' + c + ',' + c + ',judged,,,,,,latest,invented'))),
  'BLD-score_point.csv': csv(['id,criterion_id,answer_match,points,gate_outcome,note'].concat(COLOURS.map((c) =>
    c === 'red' ? 'p-red,c-red,is:Yes,,pass,' : 'p-' + c + ',c-' + c + ',is:Yes,10,,'))),
  'BLD-score_enrolment.csv': csv(['id,tenant_id,scheme_id,subject_id,valid_from,is_active,source',
    'e1,t-test,s-rain,sub-test-dog-1,2026-01-01,TRUE,invented',
    'e2,t-test,s-rain,sub-test-dog-2,2026-01-01,TRUE,invented']),
  'BLD-score_judgement.csv': csv(['id,tenant_id,subject_id,criterion_id,answer,judged_on,judged_by,note'].concat(
    COLOURS.map((c) => 'j1-' + c + ',t-test,sub-test-dog-1,c-' + c + ',Yes,2026-06-01,Owner,'),
    ['red', 'orange'].map((c) => 'j2-' + c + ',t-test,sub-test-dog-2,c-' + c + ',Yes,2026-06-01,Owner,')
  ))
};
function world() {
  const d = buildWorld();
  Object.keys(ROWS).forEach((f, i) => d.file('ring-' + i, f, ROWS[f], { parents: [IDS.bld], driveId: 'drv-alpha1' }));
  return d;
}
const test = base.extend({ world: async ({}, use) => use(world()) });
const SHOTS = process.env.BB_RING_SHOTS;

async function openList(page) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00Z'));
  await page.goto('cdhub/');
  await expect(page.locator('#signinbtn')).toBeEnabled();
  await page.locator('#signinbtn').click();
  await tabClick(page, '#nav button[data-go="breed"]');
  await expect(page.locator('#bbList .bb-dog')).toHaveCount(2);
}

function ringFacts(svg) {
  const fills = [...svg.querySelectorAll('[data-bb-fill]')].map((p) => p.getAttribute('data-bb-fill'));
  const slots = [...svg.querySelectorAll('[data-bb-slot]')].map((p) => {
    const m = /M([\d.]+) ([\d.]+)A[\d.]+ [\d.]+ 0 \d 1 ([\d.]+) ([\d.]+)/.exec(p.getAttribute('d'));
    return { colour: p.getAttribute('data-bb-slot'), x: Number(m[1]), y: Number(m[2]), x2: Number(m[3]), y2: Number(m[4]) };
  });
  return { fills, slots };
}

for (const w of [390, 1280]) {
  test.describe('Breed 7 colour ring at ' + w + 'px', () => {
    test.use({ viewport: { width: w, height: 900 } });

    test('Breed 7 colour ring: red starts at the top and the rainbow ends in purple @regression', async ({ page }) => {
      await openList(page);
      const full = page.locator('#bbList .bb-dog[data-bb-open="sub-test-dog-1"] .bb-ring');
      const part = page.locator('#bbList .bb-dog[data-bb-open="sub-test-dog-2"] .bb-ring');
      const got = await full.evaluate(ringFacts);
      const half = await part.evaluate(ringFacts);
      expect(got.fills).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
      expect(got.slots.map((s) => s.colour)).toEqual(['red', 'orange', 'yellow', 'green', 'blue', 'purple']);
      const stroke = await full.evaluate((svg) => {
        const p = svg.querySelector('[data-bb-fill="red"]');
        return { width: p.getAttribute('stroke-width'), cap: p.getAttribute('stroke-linecap') };
      });
      expect(stroke, 'option I: a thinner round outline').toEqual({ width: '4', cap: 'round' });
      const red = got.slots[0], green = got.slots[3], purple = got.slots[5];
      expect(red.x, 'red starts left of 12 o\'clock').toBeLessThan(42);
      expect(red.x2, 'red ends right of 12 o\'clock').toBeGreaterThan(42);
      expect(red.y, 'red sits across the top').toBeLessThan(16);
      expect(red.y2, 'red sits across the top').toBeLessThan(16);
      expect(green.y, 'green sits across the bottom').toBeGreaterThan(68);
      expect(green.y2, 'green sits across the bottom').toBeGreaterThan(68);
      expect(green.x, 'green starts right of 6 o\'clock').toBeGreaterThan(42);
      expect(green.x2, 'green ends left of 6 o\'clock').toBeLessThan(42);
      expect(purple.x, 'purple starts on the left').toBeLessThan(16);
      expect(purple.y2, 'purple ends towards the top').toBeLessThan(18);
      expect(half.fills, 'a partial ring fills only the colours earned').toEqual(['red', 'orange']);
      expect(half.slots.map((s) => s.y)).toEqual(got.slots.map((s) => s.y));
      if (SHOTS) {
        fs.mkdirSync(SHOTS, { recursive: true });
        await page.evaluate(() => {
          document.querySelectorAll('nav').forEach((n) => { n.style.visibility = 'hidden'; });
        });
        await full.scrollIntoViewIfNeeded();
        await full.screenshot({ path: path.join(SHOTS, 'ring-full-' + w + '.png') });
        await part.scrollIntoViewIfNeeded();
        await part.screenshot({ path: path.join(SHOTS, 'ring-part-' + w + '.png') });
      }
    });
  });
}
