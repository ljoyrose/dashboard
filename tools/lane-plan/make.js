#!/usr/bin/env node
// Builds tests/support/lane-plan.json (see tests/support/lanes.js) from one CI run's blob reports.
//   node tools/lane-plan/make.js <folder with the run's unzipped blob reports> [parts=4] [note]
// Each rest-lane test's time is added to the spec file Playwright loaded it from (a file that only requires another,
// like hub-contracts.spec.js, gets the required file's tests). Whole files go to parts, longest first, each to the part
// with the least time so far. Reads results only; changes no test.
const fs = require('fs');
const path = require('path');
const { specFiles, CRAWL } = require('../../tests/support/lanes');

const dir = process.argv[2];
const parts = Number(process.argv[3] || 4);
const note = process.argv[4] || '';
if (!dir || !(parts >= 1)) { console.error('usage: node tools/lane-plan/make.js <blob folder> [parts] [note]'); process.exit(2); }
const TESTS = path.join(__dirname, '..', '..', 'tests');

// a file required by a loaded spec (tests/contract/*.contract.spec.js) is timed as that spec
const owner = {};
for (const f of specFiles()) {
  const src = fs.readFileSync(path.join(TESTS, f), 'utf8');
  for (const m of src.matchAll(/require\('(\.\.?\/[^']+\.spec\.js)'\)/g)) owner[path.posix.join(path.posix.dirname(f), m[1])] = f;
}
const ms = {};
const reports = [];
const find = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) find(p); else if (e.name === 'report.jsonl') reports.push(p); } };
find(dir);
for (const r of reports) {
  const where = {};
  const walk = (s, file) => {
    const f = (s.location && s.location.file) || file;
    for (const e of s.entries || []) { if (e.testId) where[e.testId] = (e.location && e.location.file) || f; else walk(e, f); }
  };
  for (const line of fs.readFileSync(r, 'utf8').split('\n')) {
    if (!line) continue;
    const ev = JSON.parse(line);
    if (ev.method === 'onProject') (ev.params.project.suites || []).forEach((s) => walk(s));
    if (ev.method === 'onTestEnd') {
      let f = String(where[ev.params.test.testId] || '').split(path.sep).join('/');
      f = owner[f] || f;
      if (!f || CRAWL.test(f)) continue;
      ms[f] = (ms[f] || 0) + ev.params.result.duration;
    }
  }
}
const known = new Set(specFiles());
const files = Object.entries(ms).filter(([f]) => known.has(f)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
if (!files.length) { console.error('no rest-lane times found in ' + dir); process.exit(1); }
const load = Array.from({ length: parts }, () => 0);
const plan = {};
for (const [f, t] of files) { let k = 0; load.forEach((v, i) => { if (v < load[k]) k = i; }); load[k] += t; plan[f] = k + 1; }
const sorted = {};
Object.keys(plan).sort().forEach((f) => { sorted[f] = plan[f]; });
const out = { parts, measured: note, seconds: load.map((v) => Math.round(v / 1000)), files: sorted };
fs.writeFileSync(path.join(TESTS, 'support', 'lane-plan.json'), JSON.stringify(out, null, 1) + '\n');
console.log('parts ' + parts + ', files ' + files.length + ', test-seconds per part: ' + out.seconds.join(' / '));
