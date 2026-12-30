const { test, expect, HUBS } = require('../fixtures/job34/load');

const at = async (page, iso) => { await page.clock.setFixedTime(new Date(iso)); return page.evaluate(() => [todayLondon(), todayISO(), londonDayOf(new Date().toISOString())]); };
const same = (day) => [day, day, day];

test('a page left open says the right day after midnight, and on both nights the clocks change @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const nights = [
    ['2026-12-29T23:59:50Z', '2026-12-29'], ['2026-12-30T00:00:10Z', '2026-12-30'],
    ['2027-03-27T23:59:50Z', '2027-03-27'], ['2027-03-28T00:59:50Z', '2027-03-28'], ['2027-03-28T01:00:10Z', '2027-03-28'], ['2027-03-28T22:59:50Z', '2027-03-28'], ['2027-03-28T23:00:10Z', '2027-03-29'],
    ['2027-10-30T22:59:50Z', '2027-10-30'], ['2027-10-30T23:00:10Z', '2027-10-31'], ['2027-10-31T01:00:10Z', '2027-10-31'], ['2027-10-31T23:59:50Z', '2027-10-31'], ['2027-11-01T00:00:10Z', '2027-11-01']
  ];
  for (const [iso, day] of nights) expect(await at(page, iso), iso).toEqual(same(day));
});

test('the day follows the time zone it is given, also after a change to another and back @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const days = await page.evaluate(() => ['Europe/London', 'Pacific/Auckland', 'America/New_York', 'Europe/London'].map((zone) => dayFmt(zone).format(new Date('2026-12-30T02:00:00Z'))));
  expect(days).toEqual(['2026-12-30', '2026-12-30', '2026-12-29', '2026-12-30']);
  const late = await page.evaluate(() => ['Europe/London', 'Pacific/Auckland', 'America/New_York', 'Europe/London'].map((zone) => dayFmt(zone).format(new Date('2026-12-30T20:00:00Z'))));
  expect(late).toEqual(['2026-12-30', '2026-12-31', '2026-12-30', '2026-12-30']);
});

test('working out the day ten thousand times makes one date tool, not ten thousand @regression', async ({ page, guard }) => {
  await HUBS.cdhub.open(page, guard);
  const made = await page.evaluate(() => {
    const Real = Intl.DateTimeFormat; let n = 0;
    Intl.DateTimeFormat = function (...a) { n += 1; return new Real(...a); };
    for (let i = 0; i < 10000; i += 1) { todayLondon(); londonDayOf('2026-12-30T02:00:00Z'); }
    Intl.DateTimeFormat = Real; return n;
  });
  expect(made).toBeLessThanOrEqual(1);
});
