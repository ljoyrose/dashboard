// "Caught after merge": every bug that got past the tests once, and the @regression test that now stops it.
// 29 Nov 2026: new entries are one file each in tests/caught/ (one table row per file), so two pull requests never edit
// the same line; GitHub ignores TESTS.md merge=union and every PR used to add its row at the same place. The rows already
// in TESTS.md stay there as the legacy list. tests/mocked/ci-guards.spec.js reads both.
const fs = require('fs');
const path = require('path');

const DIR = path.join('tests', 'caught');
const NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9-]+\.md$/;
const isRow = (l) => /^\|/.test(l) && !/^\|[-| ]+\|$/.test(l) && !/^\| Date /.test(l);

/** The legacy rows of the TESTS.md table. */
function legacyRows(md) {
  const sec = md.slice(md.indexOf('## Caught after merge'));
  const end = sec.indexOf('\n## ', 5);
  return (end > 0 ? sec.slice(0, end) : sec).split('\n').filter(isRow);
}

/** Entry files: { name, rows } for every .md in tests/caught except README.md. */
function entryFiles(repo) {
  const dir = path.join(repo, DIR);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()
    .map((f) => ({ name: f, rows: fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(isRow) }));
}

/** Every row: the legacy table, then one row per entry file. */
function allRows(repo) {
  return legacyRows(fs.readFileSync(path.join(repo, 'TESTS.md'), 'utf8')).concat(...entryFiles(repo).map((e) => e.rows));
}

/** Entry files that break the one-entry-per-file rule. */
function badEntries(entries) {
  return entries.filter((e) => !NAME.test(e.name) || e.rows.length !== 1)
    .map((e) => `tests/caught/${e.name}: ` + (!NAME.test(e.name) ? 'name it YYYY-MM-DD-short-slug.md' : `holds ${e.rows.length} table rows, needs exactly 1`));
}

/** @regression tests (one per line of spec text: "test('title @regression'," ) whose title start is in no row. */
function unlisted(rows, specs) {
  const table = rows.join('\n'), out = [];
  specs.forEach(({ file, text }) => {
    // @regression anywhere in the closing tag list counts ("… @regression @live'" too, 27 Nov 2026).
    text.split('\n').filter((l) => /^\s*test\(/.test(l) && /@regression(?:\s+@[\w-]+)*\s*['"`]\s*,/.test(l)).forEach((l) => {
      const m = /test\((['"`])(.*?)\s*@regression/.exec(l);
      const start = (m ? m[2] : l).replace(/\\'/g, "'").slice(0, 40);
      if (!table.includes(start)) out.push(`${file}: "${start}…" is tagged @regression but has no "Caught after merge" entry (add a file in tests/caught/)`);
    });
  });
  return out;
}

module.exports = { DIR, legacyRows, entryFiles, allRows, badEntries, unlisted };
