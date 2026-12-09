import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { BLDDisplay } = createRequire(import.meta.url)('../display.js');

const H = BLDDisplay.hideSource;

assert.equal(H('Whelping/housing with free access (needs remeasure)'), 'Whelping/housing with free access');
assert.equal(H('(Cabin List 2026, Staff 11 Nov 2026)'), '');
assert.equal(H('Cabin List 2026 internal capacity, Staff 11 Nov 2026'), '');
assert.equal(H('Whelping/housing with free access'), 'Whelping/housing with free access');
assert.equal(H(''), '');
assert.equal(H(null), '');
// A bracketed initials/date note goes, whoever wrote it; the same words in a real note stay (no names in code).
assert.equal(H('Room use (Owner 3 Dec)'), 'Room use');
assert.equal(H('Room use (Staff 11 Nov 2026)'), 'Room use');
assert.equal(H('R3 12 Nov 2026 deep clean'), 'R3 12 Nov 2026 deep clean');
assert.equal(H('Room 2 3 Dec: new bedding'), 'Room 2 3 Dec: new bedding');
assert.equal(H('Dog A 11 Nov 2026 weighed in Room 2'), 'Dog A 11 Nov 2026 weighed in Room 2');
assert.equal(H('Whelping (Room 3 bins)'), 'Whelping (Room 3 bins)');
assert.equal(H('Moved (Dog A 11 Nov)'), 'Moved (Dog A 11 Nov)');
const short = BLDDisplay.marblePupName;
assert.equal(short('Blue merle marble', ''), 'z-b-merle');
assert.equal(short('Marble pup', 'Blue merle'), 'z-b-merle');
assert.equal(short('Red merle 2', ''), 'z-r-merle-2');
assert.equal(short('z-b-merle', ''), 'z-b-merle');
assert.equal(short('Nell', 'solid'), '');
// leftover source should not survive
['needs remeasure', 'Cabin List 2026', 'internal capacity', 'Staff 11 Nov 2026'].forEach(function (p) {
  const out = H('Room use (' + p + ')');
  assert.equal(out.includes(p), false, p + ' remained in ' + out);
});
