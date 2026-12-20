// CI LANES AND REST PARTS (playwright.config.js, tests.yml, pages.yml).
// The click-crawl spec runs in its own lane (PW_LANE=crawl, split with Playwright's --shard). Everything else is the
// rest lane (PW_LANE=rest), split into parts by MEASURED TIME, not by test count.
// 20 Dec 2026, run 50606775272: Playwright's --shard splits by test count, in file order, so the long files sat together:
// the rest shards took 396 / 588 / 846 / 913 s (every-click, house-sweep, house-look and the studio clicks in two shards).
// Each whole test file now goes to one part (PW_PART=k/N), from tests/support/lane-plan.json, which
// tools/lane-plan/make.js builds from a run's blob reports. A file with no measured time (a new file) goes to a part
// chosen from its name, so it always runs, in exactly one part. Every test still runs; only where it runs changes.
const fs = require('fs');
const path = require('path');

const TESTS = path.join(__dirname, '..');
const CRAWL = /cdhub-crawl\.spec\.js$/;
// the rest lane's projects (playwright.config.js testDir). 20 Dec 2026: 'live' too, so with PW_PART and no --project the
// live-smoke project's files list in one part, not in every part (CI names --project mocked --project phone, so no change there)
const DIRS = ['mocked', 'phone', 'live'];
const PLAN = require('./lane-plan.json');

/** Every spec file the rest lane's projects load, as 'mocked/x.spec.js' (relative to tests/, with '/'). */
function specFiles() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(TESTS, dir), { withFileTypes: true })) {
      const rel = dir + '/' + e.name;
      if (e.isDirectory()) walk(rel);
      else if (/\.spec\.js$/.test(e.name)) out.push(rel);
    }
  };
  DIRS.forEach(walk);
  return out.sort();
}
/** The part (1..n) a rest file runs in: the plan's, when the plan was made for n parts; else one from the file's name. */
function partOf(rel, n) {
  if (PLAN.parts === n && PLAN.files[rel]) return PLAN.files[rel];
  let h = 0;
  for (let i = 0; i < rel.length; i++) h = (h * 31 + rel.charCodeAt(i)) >>> 0;
  return 1 + (h % n);
}
/** The rest files of part k of n. Parts 1..n together hold every rest file exactly once. */
function restPart(k, n) { return specFiles().filter((f) => !CRAWL.test(f) && partOf(f, n) === k); }
/** PW_PART 'k/n' → {k, n}, or null (unset: the whole lane, as in local runs). */
function parsePart(s) {
  const m = /^(\d+)\/(\d+)$/.exec(String(s || ''));
  if (!m) return null;
  const k = Number(m[1]), n = Number(m[2]);
  if (!(n >= 1 && k >= 1 && k <= n)) throw new Error('PW_PART must be k/n with 1 <= k <= n, not ' + s);
  return { k, n };
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** testMatch for one project's files of a part (an exact path each; an empty list matches nothing). */
function matchFor(dir, files) { return files.filter((f) => f.startsWith(dir + '/')).map((f) => new RegExp('[\\\\/]tests[\\\\/]' + esc(f).replace(/\//g, '[\\\\/]') + '$')); }

module.exports = { CRAWL, specFiles, partOf, restPart, parsePart, matchFor };
