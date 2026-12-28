// Print page and medicines print page wording (Steward verdicts, 9 Dec 2026): screen messages name no product or device,
// a stored source tag names no product, and the print page's sign-in message never reaches paper. Reads the files only.
const fs = require('fs');
const path = require('path');
const { test, expect } = require('../support/test');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', '..', f), 'utf8');
const code = (src) => src.replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');

test('print page and medicines print page: no product name or device word in what the screen shows, no stored tag text, the sign-in message is screen only @regression', () => {
  const print = code(read('cdhub/staff/print/print.js'));
  expect(print).not.toMatch(/CD Hub/);
  expect(print).not.toMatch(/\bthis phone\b/);
  expect(print).toContain("source: ''");
  expect(print).not.toContain("'App, ");
  expect(print).toMatch(/class: 'sub noprint', text: owner \? 'The save address is not on this device yet/);
  const meds = code(read('cdhub/meds-print.html'));
  expect(meds).toContain('<title>Medicines register</title>');
  expect(meds).toContain('Open this from Compliance, Medicines register, then Print.');
  expect(meds).not.toMatch(/CD Hub/);
  expect(read('cdhub/staff/print/print.css')).toMatch(/@media print\{\s*\.noprint\{display:none!important\}/);
});
