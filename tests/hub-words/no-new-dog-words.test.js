'use strict';
// The hub and the staff app are cross-species: screen words for the animals come from the species words (spW, spMany,
// spG, dogWord in cdhub/index.html), never typed in. This guard reads every quoted text in the hub's own files and fails on
// a NEW one with a dog word. The texts that stay on purpose (the dog card, licence wording, stored values, CSV columns, the
// owner's own words she has not decided yet) are listed in known.json. Print files (and cdhub/staff/print) belong to the Steward and are not read.
// To accept a reviewed change: UPDATE=1 node --test tests/hub-words/ and commit known.json with the PR.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const DOG_WORDS = /\b(dogs?|pups?|puppy|puppies|litters?|whelp\w*|kennels?|bitch(es)?|studs?)\b/i;
const SKIP = new Set(['yearly-print.js', 'meds-pdf.js', 'meds-register.js', 'temps-report.js', 'checks-register.js']);   // print (Steward)
const KNOWN = path.join(__dirname, 'known.json');

/** Every quoted text in JavaScript source: comments skipped, regex literals skipped, template text taken between ${}. */
function quoted(src) {
  const out = []; let i = 0, prev = '';
  const n = src.length;
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '\'' || c === '"' || c === '`') {
      let j = i + 1, s = '';
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') { s += src[j] + src[j + 1]; j += 2; continue; }
        if (c === '`' && src[j] === '$' && src[j + 1] === '{') { out.push(s); s = ''; let depth = 1; j += 2; while (j < n && depth) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; } continue; }
        if (c !== '`' && src[j] === '\n') break;
        s += src[j]; j++;
      }
      out.push(s); i = j + 1; prev = 'x'; continue;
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
function scriptsOf(html) { return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n'); }
function textOf(html) { return html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' '); }

function scan() {
  const out = {};
  const files = fs.readdirSync(path.join(ROOT, 'cdhub')).filter((f) => /\.js$/.test(f) && !SKIP.has(f)).sort();
  const add = (f, s) => { s = String(s).trim(); if (s && DOG_WORDS.test(s)) (out[f] = out[f] || new Set()).add(s); };
  files.forEach((f) => quoted(fs.readFileSync(path.join(ROOT, 'cdhub', f), 'utf8')).forEach((s) => add(f, s)));
  const walk = (d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (/^(print|test|node_modules)$/.test(e.name) ? [] : walk(d + '/' + e.name)) : [d + '/' + e.name]);
  walk('cdhub/staff').filter((f) => /\.js$/.test(f)).sort().forEach((f) => quoted(fs.readFileSync(path.join(ROOT, f), 'utf8')).forEach((s) => add(f.slice(6), s)));   // staff app (print excluded)
  const html = fs.readFileSync(path.join(ROOT, 'cdhub', 'index.html'), 'utf8');
  quoted(scriptsOf(html)).forEach((s) => add('index.html', s));
  textOf(html).replace(/<[^>]*>/g, '\n').split('\n').forEach((s) => add('index.html#markup', s));
  const res = {}; Object.keys(out).sort().forEach((k) => { res[k] = [...out[k]].sort(); });
  return res;
}

test('the hub and staff app add no new dog word to what people see: species words come from spW/spMany or BLDSave.w, the rest is in known.json', () => {
  const now = scan();
  if (process.env.UPDATE) { fs.writeFileSync(KNOWN, JSON.stringify(now, null, 1) + '\n'); return; }
  const known = JSON.parse(fs.readFileSync(KNOWN, 'utf8'));
  const added = [];
  Object.keys(now).forEach((f) => { const k = new Set(known[f] || []); now[f].forEach((s) => { if (!k.has(s)) added.push(f + ': ' + JSON.stringify(s.slice(0, 120))); }); });
  assert.deepStrictEqual(added, [], 'New dog words. Use the species words (hub: spW, spMany, spG, dogWord; staff: BLDSave.w) or plain words. If one must stay, run UPDATE=1 and say why in the PR.');
});

test('the scanner finds quoted text and skips comments and regex literals', () => {
  const got = quoted("// 'a dog in a comment'\nvar x = 'Pick a dog', y = /dogs?/i, z = `Hi ${n} pups`; /* \"no dog\" */");
  assert.deepStrictEqual(got, ['Pick a dog', 'Hi ', ' pups']);
});

test('the staff app is read too, but never its print files', () => {
  const keys = Object.keys(scan());
  assert.ok(keys.some((k) => k.startsWith('staff/modules/')), 'staff modules are scanned');
  assert.ok(!keys.some((k) => /^staff\/(print|.*\/test)\//.test(k)), 'print and test files are not scanned');
});
