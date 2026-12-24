// tests/regression-index.json lists every @regression test: its exact title and a ref number, nothing else.
// tests/mocked/ci-guards.spec.js reads it with these helpers.
const fs = require('fs');
const path = require('path');

const FILE = path.join('tests', 'regression-index.json');

/** The index entries. */
function load(repo) {
  return JSON.parse(fs.readFileSync(path.join(repo, FILE), 'utf8'));
}

/** Exact titles of the @regression tests in spec text: one per line that starts a test. */
function titles(specs) {
  const out = [];
  specs.forEach(({ file, text }) => {
    text.split('\n').forEach((l) => {
      if (!/^\s*test\(/.test(l) || !/@regression(?:\s+@[\w-]+)*\s*['"`]\s*,/.test(l)) return;
      const m = /test\((['"`])((?:\\.|(?!\1).)*)\1\s*,/.exec(l);
      if (m) out.push({ file, title: m[2] });
    });
  });
  return out;
}

/** @regression tests with no index entry. */
function unlisted(index, specs) {
  const have = new Set(index.map((e) => e.title));
  return titles(specs).filter((t) => !have.has(t.title)).map((t) => `${t.file}: "${t.title}" is tagged @regression but is not in ${FILE}`);
}

/** Index entries that name no @regression test. */
function stale(index, specs) {
  const have = new Set(titles(specs).map((t) => t.title));
  return index.filter((e) => !have.has(e.title)).map((e) => `${FILE}: "${e.title}" names no @regression test`);
}

/** Entries that are not exactly { title, ref } with a positive whole ref, or that repeat a title. */
function badEntries(index) {
  const seen = new Set(), out = [];
  index.forEach((e, i) => {
    const keys = Object.keys(e || {}).sort().join(',');
    if (keys !== 'ref,title' || typeof e.title !== 'string' || !Number.isInteger(e.ref) || e.ref < 1) out.push(`${FILE} entry ${i}: needs exactly { "title": "...", "ref": N }`);
    else if (seen.has(e.title)) out.push(`${FILE} entry ${i}: title listed twice`);
    else seen.add(e.title);
  });
  return out;
}

module.exports = { FILE, load, titles, unlisted, stale, badEntries };
