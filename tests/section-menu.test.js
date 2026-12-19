// SectionMenu (../section-menu.js): the shared "Show a group…" jump for long pages (the owner, 17 Dec 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../section-menu.js');

test('count sums the numbers in .cnt counts, blanks and words count as 0', () => {
  assert.equal(M.count('<span class="cnt need">2</span><span class="cnt">3</span><span class="cnt"></span>'), 5);
  assert.equal(M.count(''), 0);
});

test('html: a select with a placeholder and one option per group, a counted heading per group, Back to menu after each @regression', () => {
  const h = M.html([['Needs you', '<span class="cnt">2</span>'], ['Visits & access', '<p>x</p>', 7]], { id: 'cg' });
  assert.match(h, /<select id="cgSel" data-sm="cg" style="min-height:max\(var\(--house-btn, 36px\), min\(44px, \(601px - 100vw\) \* 999\)\);font-size:16px">/);
  assert.match(h, /<option value="">a group…<\/option><option value="1">Needs you<\/option><option value="2">Visits &#38; access<\/option>/);
  assert.match(h, /<h3 class="cg" id="cg1">Needs you <span class="cnt">2<\/span><\/h3>/);
  assert.match(h, /<h3 class="cg" id="cg2">Visits &#38; access <span class="cnt">7<\/span><\/h3><p>x<\/p>/);
  assert.equal((h.match(/Back to menu/g) || []).length, 2);
  assert.equal((h.match(/<button type="button" class="btn quiet" data-sm-back="cg">/g) || []).length, 2);
});

// House rule (house-audit "0 shows a ring"; house.css hides .cnt:empty), the overseer 19 Dec 2026: replaces the test
// "html: a count of 0 shows 0, never blank".
test('a count of 0 leaves the pill empty (house rule: 0 shows no ring)', () => {
  assert.match(M.html([['A', '<p>nothing</p>']]), /<h3 class="cg" id="sm1">A <span class="cnt"><\/span><\/h3>/);
  assert.match(M.html([['B', '<p>x</p>', 0, ' need']]), /<span class="cnt need"><\/span>/);
  assert.match(M.html([['C', '<p>x</p>', 3]]), /<span class="cnt">3<\/span>/);
});

test('html: an optional count class rides on the count (e.g. the rose LATE ring)', () => {
  assert.match(M.html([['A', '', 2, ' need']]), /<span class="cnt need">2<\/span>/);
  assert.match(M.html([['A', '', 2]]), /<span class="cnt">2<\/span>/);
});

test('jump: a select only, each option carries its target selector; placeholder first; house height / 16px', () => {
  const h = M.jump([['Red (9)', 'details[data-group="Red"]'], ['Rex', '#rows article.dc:nth-of-type(2)']], { id: 'sgSel', pick: 'a group…' });
  assert.match(h, /<select id="sgSel" data-smj style="min-height:max\(var\(--house-btn, 36px\), min\(44px, \(601px - 100vw\) \* 999\)\);font-size:16px"><option value="">a group…<\/option>/);
  assert.match(h, /<option value="details\[data-group=&#34;Red&#34;\]">Red \(9\)<\/option>/);
  assert.match(h, /<option value="#rows article\.dc:nth-of-type\(2\)">Rex<\/option>/);
});

test('html: a count of 100 or more gets the wide chip, so 3+ digits are never clipped; 99 stays the fixed chip @regression', () => {
  // Bugbot on #1492 via the overseer, 17 Dec 2026: the house chip is a fixed width unless it is .wide
  const h = M.html([['Big', '<p>x</p>', 123], ['Small', '<p>y</p>', 99], ['Late', '<p>z</p>', 1000, ' need']], { id: 'w' });
  assert.match(h, /<span class="cnt wide">123<\/span>/);
  assert.match(h, /<span class="cnt">99<\/span>/);
  assert.match(h, /<span class="cnt wide need">1000<\/span>/);
});

// The overseer (19 Dec 2026): iPhone Safari marks a pressed button :active only when the page has a touchstart listener.
// config.js (on every page, before section-menu.js loads) listens for it, so the menu's wait sees a finger already down.
test('config.js listens for touchstart (passive), so iPhone Safari shows a finger press as :active', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'config.js'), 'utf8');
  assert.match(src, /\['keydown', 'pointerdown', 'input', 'touchstart'\]\.forEach\(function \(ev\) \{\n\s+root\.addEventListener\(ev, function \(\) \{ touched = true; \}, \{ capture: true, passive: true \}\);/);
});
