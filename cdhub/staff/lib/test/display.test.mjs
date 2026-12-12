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
// Source tags (9 Dec 2026): a tag the app wrote under an old name shows in today's words; new tags and typed text are unchanged
const tag = BLDDisplay.tag;
assert.equal(tag('CD Hub, Make main'), 'App, Make main');
assert.equal(tag('CD Hub Settings, Menu'), 'App settings, Menu');
assert.equal(tag('CD Hub SOPs'), 'App SOPs');
assert.equal(tag('staff phone'), 'App, Jobs');
assert.equal(tag('dashboard'), 'App, Medicines');
assert.equal(tag('App, Make main'), 'App, Make main');
assert.equal(tag('owner'), 'owner');
assert.equal(tag('given on the staff phone at lunch'), 'given on the staff phone at lunch');
assert.equal(tag(null), '');
assert.equal(tag('Breed Better certificate'), 'Breed Better certificate');   // no product name loaded: shown as saved
globalThis.BB_NAME = 'Product Z';
assert.equal(tag('CD Hub, Breed Better'), 'App, Product Z');
assert.equal(H('Breed Better My system: own words'), 'Product Z My system: own words');
assert.equal(H('CD Hub, Compliance'), 'App, Compliance');
delete globalThis.BB_NAME;
