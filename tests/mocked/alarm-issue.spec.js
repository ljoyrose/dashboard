const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const REPO = path.join(__dirname, '..', '..');
const FAKE = `#!/usr/bin/env node
const fs = require('fs'), dir = process.env.FAKE_GH, lag = Number(process.env.FAKE_LAG), a = process.argv.slice(2);
const val = (k) => a[a.indexOf(k) + 1], file = dir + '/db.json', nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
if (a[0] === 'label') process.exit(0);
for (;;) { try { fs.mkdirSync(dir + '/lock'); break; } catch (e) { nap(5); } }
const db = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [], now = Date.now(), one = db.find((i) => i.n === Number(a[2]));
let out = '';
if (a[1] === 'list') out = db.filter((i) => i.label === val('--label') && now - i.made >= lag && (!i.shut || now - i.shut < lag)).map((i) => i.n).reverse().join('\\n');
if (a[1] === 'view') out = one.shut ? 'CLOSED' : 'OPEN';
if (a[1] === 'create') { const n = db.length + 10; db.push({ n, label: val('--label'), made: now, notes: 0 }); out = 'https://github.com/o/r/issues/' + n; }
if (a[1] === 'comment') { if (one.shut) one.late = true; one.notes += 1; }
if (a[1] === 'close') one.shut = now;
fs.writeFileSync(file, JSON.stringify(db));
fs.rmdirSync(dir + '/lock');
console.log(out);
`;

let dir;
test.beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alarm-'));
  fs.writeFileSync(path.join(dir, 'gh'), FAKE, { mode: 0o755 });
});
test.afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const db = () => JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8'));
const open = () => db().filter((i) => !i.shut);
const alarm = (state, { label = 'live-site-red', lag = 600, more = [] } = {}) => new Promise((done, fail) => {
  const p = spawn('node', ['tests/support/report-issue.js', '--state', state, '--label', label, '--poll-ms', '50', ...more, '--wait-ms', '8000'], {
    cwd: REPO, env: { ...process.env, PATH: dir + path.delimiter + process.env.PATH, FAKE_GH: dir, FAKE_LAG: String(lag), GITHUB_RUN_ID: '1' },
  });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  p.on('close', (code) => (code ? fail(new Error(out)) : done(out)));
});

test.describe('Alarm issue when the issue list is slow', () => {
  test('red, red, green: one issue, reused, then closed and gone from the list', async () => {
    await alarm('red');
    await alarm('red');
    expect(db()).toHaveLength(1);
    expect(open()).toMatchObject([{ notes: 1 }]);
    await alarm('green');
    expect(open()).toEqual([]);
  });

  test('two alarms at the same moment end with one open issue, the oldest, and it holds both', async () => {
    await Promise.all([alarm('red'), alarm('red')]);
    expect(open()).toHaveLength(1);
    expect(open()[0].n).toBe(10);
    expect(open()[0].notes).toBe(db().length - 1);
  });

  test('three alarms at the same moment also end with one open issue', async () => {
    await Promise.all([alarm('red'), alarm('red'), alarm('red')]);
    expect(open().map((i) => i.n)).toEqual([10]);
  });

  test('a new alarm right after a green opens a new issue and never writes on the closed one', async () => {
    await alarm('red');
    await alarm('green', { more: ['--wait-ms', '0'] });
    await alarm('red');
    expect(open()).toHaveLength(1);
    expect(db().filter((i) => i.late)).toEqual([]);
  });

  test('green closes every open issue with its label and leaves other labels alone', async () => {
    const now = Date.now() - 60000;
    fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify([10, 11, 12].map((n) => ({ n, label: n === 12 ? 'tests-red' : 'live-site-red', made: now, notes: 0 }))));
    await alarm('green');
    expect(open().map((i) => i.n)).toEqual([12]);
  });

  test('the drill clean-up also closes an issue the list shows late', async () => {
    fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify([{ n: 10, label: 'fire-drill', made: Date.now(), notes: 0 }]));
    await alarm('green', { label: 'fire-drill', lag: 1200, more: ['--sweep-ms', '2500'] });
    expect(open()).toEqual([]);
    const wf = fs.readFileSync(path.join(REPO, '.github', 'workflows', 'issue-fire-drill.yml'), 'utf8');
    expect(wf.trim()).toMatch(/if: always\(\)\n {8}run: node tests\/support\/report-issue\.js --state green --label fire-drill --sweep-ms 30000$/);
  });
});
