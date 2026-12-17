// SectionMenu (../section-menu.js): the shared "Show a group…" jump for long pages (the owner, 17 Dec 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../section-menu.js');

test('count sums the numbers in .cnt counts, blanks and words count as 0', () => {
  assert.equal(M.count('<span class="cnt need">2</span><span class="cnt">3</span><span class="cnt"></span>'), 5);
  assert.equal(M.count(''), 0);
});

test('html: a select with a placeholder and one option per group, a counted heading per group, Back to menu after each @regression', () => {
  const h = M.html([['Needs you', '<span class="cnt">2</span>'], ['Inspector & access', '<p>x</p>', 7]], { id: 'cg' });
  assert.match(h, /<select id="cgSel" onchange="if\(this\.value\)\{document\.getElementById\('cg'\+this\.value\)\.scrollIntoView\(\);this\.value=''\}">/);
  assert.match(h, /<option value="">a group…<\/option><option value="1">Needs you<\/option><option value="2">Inspector &#38; access<\/option>/);
  assert.match(h, /<h3 class="cg" id="cg1">Needs you <span class="cnt">2<\/span><\/h3>/);
  assert.match(h, /<h3 class="cg" id="cg2">Inspector &#38; access <span class="cnt">7<\/span><\/h3><p>x<\/p>/);
  assert.equal((h.match(/Back to menu/g) || []).length, 2);
  assert.match(h, /onclick="document\.getElementById\('cgSel'\)\.scrollIntoView\(\)"/);
});

test('html: a count of 0 shows 0, never blank', () => {
  assert.match(M.html([['A', '<p>nothing</p>']]), /<span class="cnt">0<\/span>/);
});
