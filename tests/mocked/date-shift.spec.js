const { execFileSync } = require('child_process');
const path = require('path');
const base = require('@playwright/test');
const { test, expect } = require('../support/test');
const { DAY, browserSource } = require('../support/date-shift');

const ROOT = path.resolve(__dirname, '..', '..');
const NEAR = 60000;
const near = (got, want) => expect(Math.abs(got - want)).toBeLessThan(NEAR);
const node = (code, env) => execFileSync(process.execPath, ['-e', code], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_OPTIONS: '', DATE_SHIFT_DAYS: '', ...env } }).trim();
const real = () => Number(node('process.stdout.write(String(Date.now()))'));

test.describe('date shift', () => {
  base.test('in the page, every way of asking for now moves; given dates stay', async ({ page }) => {
    await page.addInitScript(browserSource(90));
    await page.goto('about:blank');
    const before = real() + 90 * DAY;
    const got = await page.evaluate(() => {
      class Own extends Date {}
      const now = Date.now;
      return {
        now: Date.now(), loose: now(), made: new Date().getTime(), text: Date.parse(Date()), own: new Own().getTime(), isOwn: new Own() instanceof Own,
        again: new (new Date(0).constructor)().getTime(), given: new Date('2026-01-02T03:04:05Z').toISOString(), parts: Date.UTC(2026, 0, 2),
        parsed: Date.parse('2026-01-02T00:00:00Z'), is: new Date() instanceof Date, name: Date.name, args: Date.length,
        fresh: new File(['x'], 'x').lastModified, old: new File(['x'], 'x', { lastModified: 1700000000000 }).lastModified, doc: Date.parse(document.lastModified)
      };
    });
    for (const k of ['now', 'loose', 'made', 'text', 'own', 'again', 'fresh', 'doc']) near(got[k], before);
    expect(got).toMatchObject({ isOwn: true, given: '2026-01-02T03:04:05.000Z', parts: Date.UTC(2026, 0, 2), parsed: Date.UTC(2026, 0, 2), is: true, name: 'Date', args: 7, old: 1700000000000 });
  });

  base.test('a pinned page clock wins over the shift', async ({ page }) => {
    await page.addInitScript(browserSource(90));
    const pin = new Date('2026-12-20T12:00:00Z');
    await page.clock.setFixedTime(pin);
    await page.goto('about:blank');
    expect(await page.evaluate(() => [Date.now(), new Date().getTime()])).toEqual([pin.getTime(), pin.getTime()]);
  });

  test.describe('switched on for a test', () => {
    let had;
    test.beforeAll(() => { had = process.env.DATE_SHIFT_DAYS; process.env.DATE_SHIFT_DAYS = '400'; });
    test.afterAll(() => { if (had === undefined) delete process.env.DATE_SHIFT_DAYS; else process.env.DATE_SHIFT_DAYS = had; });
    test('the shared set-up moves the page before anything is opened', async ({ page, guard }) => {
      expect(guard).toBeTruthy();
      near(await page.evaluate(() => Date.now()), real() + 400 * DAY);
    });
  });

  base.test('the test config moves the test process and the programs it starts; off, nothing moves', () => {
    const code = "require('./playwright.config.js'); process.stdout.write(JSON.stringify([Date.now(), Number(require('child_process').execFileSync(process.execPath, ['-e', 'process.stdout.write(String(Date.now()))'], { encoding: 'utf8' }))]))";
    const now = real();
    for (const n of [0, 90, -30]) for (const got of JSON.parse(node(code, { DATE_SHIFT_DAYS: n ? String(n) : '' }))) near(got, now + n * DAY);
    expect(() => node(code, { DATE_SHIFT_DAYS: '3 months' })).toThrow(/whole number of days/);
  });
});
