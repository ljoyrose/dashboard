// Keeps ONE GitHub Issue per kind of problem up to date. Uses only the GitHub CLI (`gh`) and the run's own
// built-in token (GITHUB_TOKEN). No Slack, no webhooks, no extra secrets. GitHub emails the repo owner about issues.
//
//   node tests/support/report-issue.js --state red   --label tests-red
//   node tests/support/report-issue.js --state green --label tests-red
//
// red   : opens the issue, or (if one is already open with that label) updates its title and adds one comment. Never a second issue.
// green : closes the open issue with that label (if any), with a short comment.
// Environment: GH_TOKEN, GITHUB_REPOSITORY, GITHUB_SERVER_URL, GITHUB_RUN_ID (all provided by GitHub Actions).
const { execFileSync } = require('child_process');

const arg = (name, dflt) => { const i = process.argv.indexOf('--' + name); return i > -1 ? process.argv[i + 1] : dflt; };
const state = arg('state');
const label = arg('label', 'tests-red');
const dry = process.argv.includes('--dry-run');

const gh = (...a) => {
  if (dry) { console.log('gh ' + a.join(' ')); return ''; }
  return execFileSync('gh', a, { encoding: 'utf8' }).trim();
};

const WAIT_MS = Number(arg('wait-ms', 60000)), POLL_MS = Number(arg('poll-ms', 3000)), SWEEP_MS = Number(arg('sweep-ms', 0));
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function listed() {
  if (dry) return [];
  return gh('issue', 'list', '--label', label, '--state', 'open', '--json', 'number', '--jq', '.[].number').split('\n').filter(Boolean).map(Number).sort((a, b) => a - b);
}
const isOpen = (n) => gh('issue', 'view', String(n), '--json', 'state', '--jq', '.state') === 'OPEN';
const openIssues = () => listed().filter(isOpen);
function waitUntil(done) {
  if (dry) return true;
  for (const end = Date.now() + WAIT_MS; ; sleep(POLL_MS)) {
    if (done()) return true;
    if (Date.now() >= end) return false;
  }
}
function closeAll() {
  const nums = openIssues();
  nums.forEach((n) => { gh('issue', 'close', String(n), '--comment', 'Technical check passed.'); console.log(`Closed issue #${n}`); });
  if (nums.length && !waitUntil(() => !listed().some((n) => nums.includes(n)))) console.log('The issue list still shows a closed issue.');
  return nums.length;
}
function ensureLabel() {
  try { gh('label', 'create', label, '--color', 'B60205', '--description', 'Opened and closed by the test robot. Do not delete by hand.', '--force'); } catch (e) { /* label exists */ }
}

const TITLES = { 'cdhub: live feature check failed': 1 }; // the only titles --title may set (technical text only)

if (state === 'red') {
  const title = TITLES[arg('title')] ? arg('title') : 'cdhub: check failed';
  const run = /^\d+$/.test(process.env.GITHUB_RUN_ID || '') ? ' Run ' + process.env.GITHUB_RUN_ID : '';
  const body = 'Technical check failed.' + run;
  ensureLabel();
  const update = (n) => {
    gh('issue', 'edit', String(n), '--title', title);
    gh('issue', 'comment', String(n), '--body', body);
    console.log(`Updated issue #${n}`);
  };
  const [n] = openIssues();
  if (n) update(n);
  else {
    const own = Number((/\/issues\/(\d+)\s*$/.exec(gh('issue', 'create', '--title', title, '--label', label, '--body', body)) || [])[1]);
    console.log('Opened a new issue');
    if (own && !waitUntil(() => listed().includes(own))) console.log('The issue list does not show the new issue yet.');
    const [first] = own ? openIssues() : [];
    if (first < own) {
      update(first);
      gh('issue', 'close', String(own), '--reason', 'not planned');
      console.log(`Closed issue #${own}: #${first} was open already`);
    }
  }
} else if (state === 'green') {
  let closed = 0;
  for (const end = Date.now() + SWEEP_MS; ; sleep(POLL_MS)) {
    closed += closeAll();
    if (Date.now() >= end) break;
  }
  if (!closed) console.log('Green, and no open issue. Nothing to do.');
} else {
  console.error('Use --state red or --state green');
  process.exit(2);
}
