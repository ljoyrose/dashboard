// A temperature box's empty hint never looks like a reading (the owner 20 Dec 2026, "yes change to min/max": the staff
// form showed a grey "00.0" that could be read as a value). Every decimal input for a temperature (min, max, lowest,
// highest, spot) has a placeholder with no digit.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'cdhub');
const files = [];
(function walk(d) { for (const f of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, f.name);
  if (f.isDirectory()) { if (!/node_modules|vendor/.test(f.name)) walk(p); } else if (/\.(js|html)$/.test(f.name)) files.push(p);
} })(ROOT);

test('no temperature input has a placeholder with a digit', () => {
  const bad = [];
  for (const f of files) fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (!/inputmode['"]?\s*[:=]\s*['"]decimal/.test(line)) return;
    if (!/tmin|tmax|\bMIN\b|\bMAX\b|lowest|highest|min °C|max °C|spot|Bed spot|\bph\b/.test(line)) return;
    const m = line.match(/placeholder['"]?\s*[:=]\s*(?:ph\s*\|\|\s*)?['"]([^'"]*)['"]/g) || [];
    m.forEach((x) => { if (/\d/.test(x)) bad.push(path.relative(ROOT, f) + ':' + (i + 1) + ' ' + x); });
  });
  assert.deepStrictEqual(bad, []);
});
