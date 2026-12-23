// Owner print rules (8 Dec 2026), checked on every CD Hub print and export:
// records only - no symbol key or legend, no explanatory note, no sign-off or declaration line, no agent or tool name.
// A print still being fixed has one file in tests/print-rules/pending/ naming it; its fix PR deletes that file.
// Run: node --test tests/print-rules/print-rules.test.js
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const PRINTS = [
  'cdhub/yearly-print.js',
  'cdhub/feeding-view.js',
  'cdhub/temps-report.js',
  'cdhub/history.html',
  'cdhub/checks-register.js',
  'cdhub/meds-register.js',
  'cdhub/meds-pdf.js',
  'cdhub/meds-export.js',
  'cdhub/staff/print/due-list.js',
  'cdhub/staff/print/print.js'
];
const RULES = [
  ['a sign-off or declaration line', /Checked by|\bSigned\b|Signature|_{6,}/],
  ['a symbol key or legend', /class=\\?["'][^"']*\b[a-z]+-(key|legend)\b/],
  ['an explanatory note', /nothing is filled in or guessed|Other details are left blank|Set the kennel name in Settings/],
  ['an agent or tool name, or an app attribution', /\b(Claude|Anthropic|ChatGPT|OpenAI|Copilot|Gemini)\b|Generated (with|by)|\bfrom CD Hub\b/]
];
const pending = new Set(fs.readdirSync(path.join(__dirname, 'pending'))
  .filter((f) => f.endsWith('.txt'))
  .map((f) => fs.readFileSync(path.join(__dirname, 'pending', f), 'utf8').trim()));

/** The text a print can show: comments are taken out first, so a note to the next developer is never flagged. */
function printable(src) {
  return src.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
}

for (const file of PRINTS) {
  const skip = pending.has(file);
  test('print rules: ' + file + (skip ? ' (pending fix)' : ''), { skip: skip && 'listed in tests/print-rules/pending' }, () => {
    const text = printable(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    for (const [what, re] of RULES) {
      const m = re.exec(text);
      assert.equal(m, null, file + ' prints ' + what + ': "' + (m && m[0]) + '"');
    }
  });
}

test('every pending print is a real print file, so the list cannot hide a typo', () => {
  for (const f of pending) assert.ok(PRINTS.includes(f), f + ' is not in PRINTS');
});
