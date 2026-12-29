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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'date-check-')), file = path.join(dir, 'run.json');
  const code = (data) => { if (data) fs.writeFileSync(file, JSON.stringify(data)); return spawnSync(process.execPath, [SCRIPT, file], { env: { ...process.env, NODE_OPTIONS: '', DATE_SHIFT_DAYS: '90' } }).status; };
  const one = (status) => ({ suites: [{ title: 'a.spec.js', specs: [{ title: 'x', file: 'a.spec.js', line: 1, tests: [{ projectName: 'mocked', status }] }] }] });
  expect(code()).toBe(2);
  expect(code({ suites: [] })).toBe(2);
  expect(code(one('skipped'))).toBe(2);
  expect(code({ ...one('expected'), errors: [{ message: 'broke' }] })).toBe(2);
  expect(code(one('expected'))).toBe(0);
  fs.rmSync(dir, { recursive: true });
});

test('the weekly run looks 90 days ahead, checks every part and never touches the nightly result @regression', () => {
  const wf = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'tests.yml'), 'utf8');
  const step = (name) => { const at = wf.indexOf(`- name: ${name}`); expect(at, name).toBeGreaterThan(-1); return wf.slice(at, wf.indexOf('- name:', at + 9)); };
  const cron = "'41 1 * * 0'";
  expect(wf).toContain(`- cron: ${cron}`);
  expect(wf).toContain(`DATE_SHIFT_DAYS: \${{ github.event.schedule == ${cron} && '90' || inputs.days }}`);
  for (const name of ['Run this part on a later date', 'Run each failure again']) expect(step(name)).toContain("if: env.DATE_SHIFT_DAYS != '' && matrix.lane == 'rest'");
  expect(step('Run each failure again')).not.toContain('continue-on-error');
  for (const name of ['Run tests (this shard', 'Red on a scheduled run?', 'Green again?']) expect(step(name)).toContain("env.DATE_SHIFT_DAYS == ''");
  for (const name of ['A date fault?', 'No date fault?']) {
    expect(step(name)).toContain("env.DATE_SHIFT_DAYS != ''");
    expect(step(name)).toContain('--label date-check-red');
    expect(step(name)).not.toContain('--failed');
  }
});

test('on a quiet week the nightly run skips the browser and the weekly date run does not @regression', () => {
  const run = (days) => execFileSync('bash', [path.join(ROOT, 'tools/ci-local/docs-only.sh'), 'schedule', 'refs/heads/main'], { cwd: ROOT, env: { ...process.env, GITHUB_OUTPUT: '', NODE_OPTIONS: '', REPO_PRIVATE: 'false', NIGHTLY_SKIP_IDLE: 'true', NOW_EPOCH: '9999999999', ALWAYS_BROWSER: days } }).toString().trim();
  expect(run('')).toBe('browser=false');
  expect(run('90')).toBe('browser=true');
  expect(fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'tests.yml'), 'utf8')).toContain('ALWAYS_BROWSER: ${{ env.DATE_SHIFT_DAYS }}');
});
