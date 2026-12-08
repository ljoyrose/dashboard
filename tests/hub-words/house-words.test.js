'use strict';
// House words guard (grown from the dog-words guard, 8 Dec 2026). App wording must work on any device and in any business.
// It reads every quoted text in the hub, the staff app and the save script, plus the hub's HTML text and visible attributes,
// and fails on a NEW text that holds a word from one of three classes:
//   species - a dog word. The animal words come from the species words: hub spW, spMany, spG, dogWord; staff app BLDSave.w;
//             save script the staff words.
//   device  - phone, mobile, laptop, tap, swipe. Say "device" and "select". (Not "tablet": here that is a dose form.)
//   inhouse - CD Hub, a BLD- file name in a message, a helper session name in capitals. Say "the owner app", "the <name> table".
// Texts that stay for now are listed in house-words.json, one section per class. The list only shrinks: a listed text that is
// no longer in the code fails too, so each fix removes its entry.
// Not read: print files (the Steward's), tests, vendor files, comments, regex literals.
// Not counted, as they are not screen text: a selector or data attribute, a single lower-case key or a key list, a value given
// to source: or host: (stored tags), a text compared with === or !== or used as a case label.
// To accept a reviewed change: UPDATE=1 node --test tests/hub-words/*.test.js and say why in the PR.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const KNOWN = path.join(__dirname, 'house-words.json');
const PRINT = /^cdhub\/(yearly-print\.js|meds-pdf\.js|meds-register\.js|temps-report\.js|checks-register\.js|meds-print\.html|staff\/print\/)/;   // the Steward's
const CLASSES = {
  species: {
    has: (t) => /\b(dogs?|pups?|puppy|puppies|litters?|whelp\w*|kennels?|bitch(es)?|studs?|canines?|breeders?)\b/i.test(t),
    use: 'the species words (hub: spW, spMany, spG, dogWord; staff app: BLDSave.w; save script: the staff words) or plain words',
  },
  device: {
    has: (t) => /\b(phones?|mobiles?|laptops?|taps?|tapped|tapping|swip(e|es|ed|ing))\b/i.test(t),
    use: '"device" for the thing in the hand and "select" for the action',
  },
  inhouse: {
    has: (t) => /\bCD ?Hub\b/i.test(t) || /\bBLD-[a-z]/.test(t) || /\b(STAFF|OVERSEER|STEWARD|REGISTERS|LIVECHECK|SPEED|MEDS)\b/.test(t),
    use: '"the owner app", "the <name> table" for a BLD- file, or the role in plain words',
  },
};

/** Every quoted text in JavaScript or Apps Script source, with a little of the code either side of it. Comments and regex
 *  literals are skipped; template text is taken between ${}. */
function quoted(src) {
  const out = []; let i = 0, prev = '';
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '\'' || c === '"' || c === '`') {
      let j = i + 1, s = '';
      const parts = [];
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') { s += src[j] + src[j + 1]; j += 2; continue; }
        if (c === '`' && src[j] === '$' && src[j + 1] === '{') { parts.push(s); s = ''; let depth = 1; j += 2; while (j < n && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; } continue; }
        if (c !== '`' && src[j] === '\n') break;
        s += src[j]; j++;
      }
      parts.push(s);
      const pre = src.slice(Math.max(0, i - 24), i), post = src.slice(j + 1, j + 12);
      parts.forEach((p) => out.push({ s: p, pre, post }));
      i = j + 1; prev = 'x'; continue;
    }
    if (c === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev))) {   // a regex literal
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; }
      i = j + 1; prev = 'x'; continue;
    }
    if (!/\s/.test(c)) prev = /[\w$)\]]/.test(c) ? 'x' : c;
    i++;
  }
  return out;
}

/** The quoted texts of an HTML file's inline scripts, then its text nodes and visible attributes. */
function htmlPieces(html) {
  const out = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) out.push(...quoted(m[1]));
  const markup = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/g, ' ');
  for (const m of markup.matchAll(/>([^<]+)</g)) out.push({ s: m[1], pre: '', post: '' });
  for (const m of markup.matchAll(/\b(?:title|placeholder|aria-label|alt|value)="([^"]*)"/g)) out.push({ s: m[1], pre: '', post: '' });
  return out;
}

/** What a reader sees of one quoted text: its words with tags and entities taken out, plus any visible attribute inside it. */
function seen(s) {
  const attrs = [...s.matchAll(/\b(?:title|placeholder|aria-label|alt)=\\?["']([^"'\\]+)/g)].map((m) => m[1]);
  const text = s.replace(/<[^>]*>?/g, ' ').replace(/^[^<>]*["']\s*\/?>/, ' ').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim();
  return [text, ...attrs.map((a) => a.trim())].filter(Boolean);
}

/** Why a text is not screen text, or '' when it is. */
function notScreen(t, raw, pre, post) {
  if (/(^|\s)data-[\w-]+=|\[data-/.test(t)) return 'selector';
  if (!/\s/.test(raw) && (/^[a-z0-9_$.\-\/#:[\]=*>|,]+$/.test(t) || /^[A-Z0-9_]+$/.test(t) || /[_\/#[\]=]|\.\w/.test(t))) return 'key';   // one code token
  if (/^[a-z0-9_]+([,|] ?[a-z0-9_]+)+[,|]?$/.test(t)) return 'key list';
  if (/\b(source|host)\s*:\s*$/.test(pre)) return 'stored tag';
  if (/[!=]==?\s*$|\bcase\s+$/.test(pre) || /^\s*[!=]==?/.test(post)) return 'code value';
  return '';
}

function files() {
  const res = [];
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).forEach((e) => {
    const p = d + '/' + e.name;
    if (e.isDirectory()) { if (!/^(node_modules|test|tests|vendor)$/.test(e.name)) walk(p); return; }
    if (/\.(js|html)$/.test(e.name) && !/\.min\.js$/.test(e.name) && !PRINT.test(p)) res.push(p);
  });
  walk('cdhub');
  fs.readdirSync(path.join(ROOT, 'cdhub-write/apps-script')).filter((f) => /\.(gs|html)$/.test(f)).forEach((f) => res.push('cdhub-write/apps-script/' + f));
  return res.sort();
}

/** { class: { file: [texts] } } for every screen text that holds a house word. */
function scan() {
  const out = {}; Object.keys(CLASSES).forEach((k) => { out[k] = {}; });
  files().forEach((f) => {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    (/\.html$/.test(f) ? htmlPieces(src) : quoted(src)).forEach((p) => {
      seen(p.s).forEach((t) => {
        if (notScreen(t, p.s, p.pre, p.post)) return;
        Object.keys(CLASSES).forEach((k) => { if (CLASSES[k].has(t)) (out[k][f] = out[k][f] || new Set()).add(t); });
      });
    });
  });
  const res = {};
  Object.keys(out).forEach((k) => { res[k] = {}; Object.keys(out[k]).sort().forEach((f) => { res[k][f] = [...out[k][f]].sort(); }); });
  return res;
}
const count = (byFile) => Object.values(byFile).reduce((a, l) => a + l.length, 0);

test('no new house word on screen: species words come from spW/spMany/BLDSave.w, devices are "device", no in-house names; the rest is in house-words.json', (t) => {
  const now = scan();
  if (process.env.UPDATE) { fs.writeFileSync(KNOWN, JSON.stringify(now, null, 1) + '\n'); return; }
  const known = JSON.parse(fs.readFileSync(KNOWN, 'utf8'));
  Object.keys(CLASSES).forEach((k) => t.diagnostic(k + ': ' + count(known[k] || {}) + ' texts still listed'));
  const added = [];
  Object.keys(CLASSES).forEach((k) => Object.keys(now[k]).forEach((f) => {
    const listed = new Set((known[k] || {})[f] || []);
    now[k][f].forEach((s) => { if (!listed.has(s)) added.push(k + ' in ' + f + ': ' + JSON.stringify(s.slice(0, 120)) + ' (use ' + CLASSES[k].use + ')'); });
  }));
  assert.deepStrictEqual(added, [], 'New house words. If one must stay, run UPDATE=1 and say why in the PR.');
});

test('the house-words list only shrinks: a listed text that is no longer in the code fails until its entry is removed', () => {
  if (process.env.UPDATE) return;
  const now = scan();
  const known = JSON.parse(fs.readFileSync(KNOWN, 'utf8'));
  const gone = [];
  Object.keys(known).forEach((k) => Object.keys(known[k]).forEach((f) => {
    const have = new Set(((now[k] || {})[f]) || []);
    known[k][f].forEach((s) => { if (!have.has(s)) gone.push(k + ' in ' + f + ': ' + JSON.stringify(s.slice(0, 120))); });
  }));
  assert.deepStrictEqual(gone, [], 'These are fixed: remove them from tests/hub-words/house-words.json (UPDATE=1 does it).');
});

test('the scanner finds quoted text and skips comments and regex literals', () => {
  const got = quoted("// 'a dog in a comment'\nvar x = 'Pick a dog', y = /dogs?/i, z = `Hi ${n} pups`; /* \"no dog\" */").map((p) => p.s);
  assert.deepStrictEqual(got, ['Pick a dog', 'Hi ', ' pups']);
});

test('what is counted: the words a reader sees, not selectors, keys, stored tags or code values', () => {
  assert.deepStrictEqual(seen('<div class="card"><h3>Litters</h3>'), ['Litters']);
  assert.deepStrictEqual(seen('<p data-bld-litter="'), []);
  assert.deepStrictEqual(seen('<button title="Remove this dog">x</button>'), ['x', 'Remove this dog']);
  assert.deepStrictEqual(seen('">Tap to add'), ['Tap to add']);
  const why = (s, pre = '', post = '') => notScreen(seen(s)[0], s, pre, post);
  assert.strictEqual(why('" data-dday-dog="'), 'selector');
  assert.strictEqual(why('dog'), 'key');
  assert.strictEqual(why('BLD-litter.csv'), 'key');
  assert.strictEqual(why('STAFF'), 'key');
  assert.strictEqual(why('dog_id, litter_id, room'), 'key list');
  assert.strictEqual(why('CD Hub, Make main', "{ source: "), 'stored tag');
  assert.strictEqual(why('litter', "t.target === "), 'key');
  assert.strictEqual(why('a litter', "t.kind === "), 'code value');
  assert.strictEqual(why('a litter', '', " === x"), 'code value');
  assert.strictEqual(why('Litters'), '');
  assert.strictEqual(why(' pups'), '');
  assert.strictEqual(why('Open it on your phone'), '');
});

test('the word classes: each finds its own words only', () => {
  assert.ok(CLASSES.species.has('Add a puppy') && CLASSES.species.has('Breeder name') && !CLASSES.species.has('Add an animal'));
  assert.ok(CLASSES.device.has('Tap Save') && CLASSES.device.has('on this phone') && !CLASSES.device.has('Select Save on this device') && !CLASSES.device.has('e.g. 1 tablet'));
  assert.ok(CLASSES.inhouse.has('Back to CD Hub') && CLASSES.inhouse.has('Add it to BLD-room.csv') && CLASSES.inhouse.has('Ask STAFF to add them'));
  assert.ok(!CLASSES.inhouse.has('Ask the staff to add them'));
});

test('what is read: the hub, the staff app and the save script, never print, test or vendor files', () => {
  const f = files();
  assert.ok(f.includes('cdhub/index.html') && f.includes('cdhub/staff/shell.js') && f.some((x) => x.startsWith('cdhub/staff/modules/')));
  assert.ok(f.includes('cdhub-write/apps-script/Specs.gs') && f.includes('cdhub-write/apps-script/ApprovePage.html'));
  assert.ok(!f.some((x) => PRINT.test(x)), 'print files are the Steward\'s');
  assert.ok(!f.some((x) => /\/(test|tests|vendor|node_modules)\//.test(x)), 'no test or vendor file');
});
