const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { tests, judge } = require('../support/date-check');

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = path.join(ROOT, 'tests', 'support', 'date-check.js');
const run = (list) => tests({ suites: [{ title: 'mocked/a.spec.js', suites: [{ title: 'group', specs: list.map(([title, status]) => ({ title, file: 'mocked/a.spec.js', line: 3, tests: [{ projectName: 'mocked', status }] })) }] }] });
const titles = (list) => list.map((t) => t.title);

test('only a failure that comes back 90 days ahead and goes away today is a date fault @regression', () => {
  const failed = run([['date', 'unexpected'], ['always', 'unexpected'], ['load', 'unexpected'], ['gone', 'unexpected'], ['half', 'unexpected']]);
  const ahead = run([['date', 'unexpected'], ['always', 'unexpected'], ['load', 'expected'], ['half', 'unexpected']]);
  const today = run([['date', 'expected'], ['always', 'unexpected'], ['half', 'skipped']]);
  const r = judge(failed, ahead, today);
  expect(titles(r.faults)).toEqual(['group › date']);
  expect(titles(r.other)).toEqual(['group › always', 'group › load']);
  expect(titles(r.unknown)).toEqual(['group › gone', 'group › half']);
});

test('the date check fails when no test ran or the run broke, and passes only when tests ran and none failed @regression', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'date-check-')), file = path.join(dir, 'run.json'), out = path.join(dir, 'out.json');
  const code = (data) => { if (data) fs.writeFileSync(file, JSON.stringify(data)); return spawnSync(process.execPath, [SCRIPT, file, out], { env: { ...process.env, NODE_OPTIONS: '', DATE_SHIFT_DAYS: '90' } }).status; };
  const one = (status) => ({ suites: [{ title: 'a.spec.js', specs: [{ title: 'x', file: 'a.spec.js', line: 1, tests: [{ projectName: 'mocked', status }] }] }] });
  expect(code()).toBe(2);
  expect(code({ suites: [] })).toBe(2);
  expect(code(one('skipped'))).toBe(2);
  expect(code({ ...one('expected'), errors: [{ message: 'broke' }] })).toBe(2);
  expect(code(one('expected'))).toBe(0);
  execFileSync(process.execPath, [SCRIPT, '--join', path.join(dir, 'all.json'), out, path.join(dir, 'missing.json')]);
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'all.json'), 'utf8'))).toEqual({ suites: [] });
  fs.rmSync(dir, { recursive: true });
});

test('the weekly run covers every part of the rest lane and looks 90 days ahead @regression', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, '.github', 'workflows', f), 'utf8');
  const weekly = read('date-check.yml'), parts = weekly.match(/part: \[([\d, ]+)\]/)[1].split(', ');
  expect(parts).toEqual([...read('tests.yml').matchAll(/lane: rest, shard: (\d+)/g)].map((m) => m[1]));
  expect(weekly).toContain(`/${parts.length}\n`);
  expect(weekly).toContain("DATE_SHIFT_DAYS: '90'");
  expect(weekly).toMatch(/cron: '\d+ \d+ \* \* \d'/);
});
