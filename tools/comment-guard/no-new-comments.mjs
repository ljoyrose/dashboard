import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { jsComments, cssComments, htmlComments, ymlComments } from '../lint/lint.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });

function hashComments(src) {
  const nl = src.indexOf('\n');
  if (src.startsWith('#!')) {
    const rest = nl < 0 ? '' : src.slice(nl + 1);
    return ymlComments(rest).map(([o, t]) => [o + nl + 1, t]);
  }
  return ymlComments(src);
}

const markupComments = (src) => [...src.matchAll(/<!--[\s\S]*?-->/g)].map((m) => [m.index, m[0]]);
const lineHashComments = (src) => [...src.matchAll(/^[ \t]*#.*$/gm)].map((m) => [m.index, m[0]]);
const BY_EXT = { js: jsComments, mjs: jsComments, cjs: jsComments, gs: jsComments, html: htmlComments, htm: htmlComments, css: cssComments, yml: ymlComments, yaml: ymlComments, py: hashComments, sh: hashComments, conf: hashComments, md: markupComments, svg: markupComments, txt: lineHashComments, patch: patchComments, diff: patchComments };
function patchComments(src) {
  const out = [];
  let target = null, hunk = null, at = 0;
  const flush = () => {
    if (!hunk || !target) return;
    const scan = scannerFor(target, hunk.text);
    if (scan) {
      const starts = lineStarts(hunk.text);
      for (const [off, body] of scan(hunk.text)) {
        const first = lineOf(starts, off), n = body.split('\n').length;
        for (let k = first; k < first + n; k++) if (hunk.added[k - 1]) out.push([hunk.offs[k - 1], hunk.lines[k - 1]]);
      }
    }
    hunk = null;
  };
  for (const l of src.split('\n')) {
    const off = at;
    at += l.length + 1;
    if (l.startsWith('+++ ')) { flush(); target = l === '+++ /dev/null' ? null : l.slice(4).replace(/^b\//, '').replace(/\t.*$/, ''); continue; }
    if (l.startsWith('--- ') || l.startsWith('diff ')) { flush(); continue; }
    if (l.startsWith('@@')) { flush(); hunk = { text: '', added: [], offs: [], lines: [] }; continue; }
    if (!hunk || !(l[0] === '+' || l[0] === ' ' || l === '')) continue;
    hunk.text += l.slice(1) + '\n';
    hunk.added.push(l[0] === '+');
    hunk.offs.push(off);
    hunk.lines.push(l);
  }
  flush();
  return out;
}
const BY_NAME = { '.gitignore': lineHashComments, '.gitattributes': lineHashComments, '.nvmrc': lineHashComments, CODEOWNERS: lineHashComments, Dockerfile: lineHashComments };

export function skipped(path) {
  return /^cdhub\/vendor\//.test(path);
}

export function unscanned(path, text) {
  return !skipped(path) && !scannerFor(path, text);
}

function kind(path) {
  const name = path.replace(/^.*\//, '');
  const m = name.match(/\.([^.]+)$/);
  return m && m.index > 0 ? m[1].toLowerCase() : name;
}

export function scannerFor(path, text) {
  if (skipped(path)) return null;
  const name = path.replace(/^.*\//, '');
  if (Object.prototype.hasOwnProperty.call(BY_NAME, name)) return BY_NAME[name];
  const ext = (path.match(/\.([a-z0-9]+)$/i) || [, ''])[1].toLowerCase();
  if (BY_EXT[ext]) return BY_EXT[ext];
  if (!/\.[^/]*$/.test(path.replace(/^.*\//, '')) && /^#!.*\b(ba|z|da)?sh\b/.test(text)) return hashComments;
  return null;
}

function lineStarts(text) {
  const s = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1);
  return s;
}

function lineOf(starts, off) {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; }
  return lo + 1;
}

export function commentLines(path, text) {
  const scan = scannerFor(path, text);
  if (!scan) return new Set();
  const starts = lineStarts(text), out = new Set();
  for (const [off, body] of scan(text)) {
    const first = lineOf(starts, off);
    const n = body.split('\n').length;
    for (let k = first; k < first + n; k++) out.add(k);
  }
  return out;
}

export function addedLines(diff) {
  const out = new Map();
  let file = null;
  for (const l of diff.split('\n')) {
    if (l.startsWith('+++ ')) { file = l === '+++ /dev/null' ? null : l.slice(4).replace(/^b\//, ''); continue; }
    const h = l.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (h && file) {
      const start = Number(h[1]), count = h[2] === undefined ? 1 : Number(h[2]);
      if (!out.has(file)) out.set(file, new Set());
      for (let k = start; k < start + count; k++) out.get(file).add(k);
    }
  }
  return out;
}

export function findings(added, read, missed = []) {
  const out = [];
  for (const [file, lines] of added) {
    if (!lines.size) continue;
    const text = read(file);
    if (text === null) continue;
    if (unscanned(file, text)) missed.push(file);
    const hit = commentLines(file, text);
    for (const k of [...lines].sort((a, b) => a - b)) if (hit.has(k)) out.push(file + ':' + k);
  }
  return out;
}

function readAt(rev) {
  return (file) => {
    try { return git(['show', rev + ':' + file]); } catch { return null; }
  };
}

function scanRange(base, head, missed) {
  const diff = git(['diff', '--no-color', '--no-ext-diff', '--unified=0', '--diff-filter=AMR', '-M', base + '...' + head]);
  return findings(addedLines(diff), readAt(head), missed);
}

function unscannedKinds(rev) {
  const files = git(['ls-tree', '-r', '--name-only', rev]).split('\n').filter(Boolean);
  const read = readAt(rev), byKind = new Map();
  for (const f of files) {
    if (skipped(f)) continue;
    const text = read(f);
    if (text === null || !unscanned(f, text)) continue;
    const k = kind(f);
    byKind.set(k, (byKind.get(k) || 0) + 1);
  }
  return [...byKind].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

function scanTree(rev) {
  const files = git(['ls-tree', '-r', '--name-only', rev]).split('\n').filter(Boolean);
  const read = readAt(rev);
  let nFiles = 0, nLines = 0;
  for (const f of files) {
    const text = read(f);
    if (text === null) continue;
    const n = commentLines(f, text).size;
    if (n) { nFiles++; nLines += n; }
  }
  return { nFiles, nLines };
}

const CASES = [
  ['a.js', 'x = 1;\ny = 2; // note\n', [2], [2]],
  ['a.js', 'x = 1;\n/* one\n two */\ny();\n', [2, 3, 4], [2, 3]],
  ['a.js', 'const u = "https://example.test/a";\n', [1], []],
  ['a.js', "const u = 'https://x.test'; const t = `//a ${'b'}`;\n", [1], []],
  ['a.js', 'const r = /^https?:\\/\\//;\n', [1], []],
  ['a.js', 'function f(p) {\n  return /(^|\\/)v\\//.test(p);\n}\n', [2], []],
  ['a.js', 'const h = w / 2; // half\n', [1], [1]],
  ['a.gs', 'function f() {\n  return 1; // x\n}\n', [2], [2]],
  ['p/index.html', '<p>a</p>\n<!-- x -->\n', [2], [2]],
  ['p/index.html', '<a href="https://x.test/b">b</a>\n', [1], []],
  ['p/index.html', '<script>\nx(); // y\n</script>\n', [2], [2]],
  ['p/a.css', 'a { color: red; }\n/* x */\n', [2], [2]],
  ['p/a.css', 'a { background: url("https://x.test/a.png"); }\n', [1], []],
  ['.github/workflows/a.yml', 'on: push # x\n', [1], [1]],
  ['.github/workflows/a.yml', 'b: "a # b"\nc: d\n', [1, 2], []],
  ['.github/workflows/a.yml', '      - uses: actions/checkout@' + 'a'.repeat(40) + ' # v7.0.1\n', [1], [1]],
  ['.github/workflows/a.yml', '      - uses: actions/checkout@' + 'a'.repeat(40) + '\n', [1], []],
  ['t/a.py', '#!/usr/bin/env python3\nx = 1\n', [1, 2], []],
  ['t/a.py', 'x = "#a"  # b\n', [1], [1]],
  ['t/a.sh', 'echo "${#a}" # b\n', [1], [1]],
  ['githooks/pre-push', '#!/bin/sh\n# x\nexit 0\n', [2], [2]],
  ['cdhub/vendor/x/a.js', '// license\n', [1], []],
  ['cdhub/staff/lib/vendor/a.js', '/* license */\n', [1], [1]],
  ['node_modules/a/a.js', '// x\n', [1], [1]],
  ['a.min.js', '/*! x */\n', [1], [1]],
  ['README.md', '<!-- x -->\n', [1], [1]],
  ['d/a.md', '# Title\n\ntext <b>b</b>\n', [1, 3], []],
  ['d/a.md', 'a\n<!--\nb\n-->\n', [2, 3, 4], [2, 3, 4]],
  ['a.json', '{"a": "//b"}\n', [1], []],
  ['.gitignore', '*.csv\n# x\n!a#b.json\n', [1, 2, 3], [2]],
  ['t/.gitignore', '  # x\n', [1], [1]],
  ['.gitattributes', '* text=auto\n# x\n', [1, 2], [2]],
  ['.nvmrc', '22.22.0\n# x\n', [1, 2], [2]],
  ['.github/CODEOWNERS', '* @a\n# x\n', [1, 2], [2]],
  ['d/Dockerfile', 'FROM a\n# x\nRUN echo "#a"\n', [1, 2, 3], [2]],
  ['d/nginx.conf', 'listen 80; # x\nadd_header A "#b";\n', [1, 2], [1]],
  ['t/allow.txt', 'path a/*\n# x\n', [1, 2], [2]],
  ['i/a.svg', '<svg>\n<!-- x -->\n</svg>\n', [1, 2, 3], [2]],
  ['w/a.patch', '--- a/a.js\n+++ b/a.js\n@@ -1,2 +1,4 @@\n x();\n+y(); // z\n+u("//v");\n /* w */\n', [1, 2, 3, 4, 5, 6, 7], [5]],
  ['w/a.patch', '--- a/p.html\n+++ b/p.html\n@@ -1 +1,2 @@\n <p>a</p>\n+<!-- b -->\n--- a/b.sh\n+++ b/b.sh\n@@ -1 +1,2 @@\n x\n+y # z\n', [5, 10], [5, 10]],
  ['w/a.patch', '--- a/a.json\n+++ b/a.json\n@@ -1 +1 @@\n-{}\n+{"a": "//b"}\n', [5], []],
];

function selftest() {
  let bad = 0;
  CASES.forEach(([file, text, added, want], i) => {
    const got = findings(new Map([[file, new Set(added)]]), () => text).map((s) => Number(s.slice(s.lastIndexOf(':') + 1)));
    if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('selftest case ' + (i + 1) + ' ' + file + ': got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)); }
  });
  const diff = 'diff --git a/a.js b/a.js\n--- a/a.js\n+++ b/a.js\n@@ -1,0 +2,2 @@\n+x\n+y\n@@ -9 +11 @@\n+z\n--- a/b.js\n+++ /dev/null\n@@ -1 +0,0 @@\n';
  const got = JSON.stringify([...(addedLines(diff).get('a.js') || [])]);
  if (got !== '[2,3,11]') { bad++; console.log('selftest diff parse: got ' + got); }
  const missed = [];
  findings(new Map([['a.json', new Set([1])], ['a.js', new Set([1])], ['cdhub/vendor/a.png', new Set([1])], ['CODEOWNERS', new Set([1])], ['LICENSE', new Set([1])]]), () => 'x\n', missed);
  const gotMissed = JSON.stringify(missed);
  if (gotMissed !== '["a.json","LICENSE"]') { bad++; console.log('selftest unscanned: got ' + gotMissed); }
  const kinds = JSON.stringify(['a.json', 'b/CODEOWNERS', '.gitignore', 'c/d.min.js'].map(kind));
  if (kinds !== '["json","CODEOWNERS",".gitignore","js"]') { bad++; console.log('selftest kind: got ' + kinds); }
  const total = CASES.length + 3;
  console.log('no-new-comments selftest: ' + (total - bad) + '/' + total + ' ok');
  return bad ? 1 : 0;
}

function main(argv) {
  if (argv[0] === '--selftest') return selftest();
  if (argv[0] === '--unscanned') {
    const kinds = unscannedKinds(argv[1] || 'HEAD');
    for (const [k, n] of kinds) console.log(k + ' ' + n);
    console.log('unscanned file types: ' + kinds.length);
    return 0;
  }
  if (argv[0] === '--tree') {
    const { nFiles, nLines } = scanTree(argv[1] || 'HEAD');
    console.log('comment lines: ' + nLines + ' in ' + nFiles + ' files');
    return 0;
  }
  const base = process.env.BASE || argv[0], head = process.env.HEAD_SHA || argv[1] || 'HEAD';
  if (!base) { console.log('usage: no-new-comments.mjs <base> [head] | --selftest | --tree [rev] | --unscanned [rev]'); return 2; }
  const missed = [];
  const found = scanRange(base, head, missed);
  for (const f of missed) console.log(f + ': not scanned');
  for (const f of found) console.log(f + ': added comment line');
  console.log('no-new-comments: ' + (found.length ? found.length + ' added comment line(s)' : 'CLEAN'));
  return found.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
