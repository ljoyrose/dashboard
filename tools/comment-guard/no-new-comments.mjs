import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { jsComments, cssComments, htmlComments, ymlComments } from '../lint/lint.mjs';

const SELF = realpathSync(fileURLToPath(import.meta.url));
const git = (args) => execFileSync('git', args, { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] });
class CannotCompare extends Error {}
const stop = (why) => { throw new CannotCompare(why); };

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
  let file = null, minus = 0, plus = 0;
  for (const l of diff.split('\n')) {
    if (minus > 0 && l[0] === '-') { minus--; continue; }
    if (plus > 0 && l[0] === '+') { plus--; continue; }
    if (l.startsWith('+++ ')) { file = l === '+++ /dev/null' ? null : l.slice(4).replace(/^b\//, '').replace(/\t$/, ''); continue; }
    const h = l.match(/^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (h) { minus = h[1] === undefined ? 1 : Number(h[1]); plus = h[3] === undefined ? 1 : Number(h[3]); }
    if (h && file) {
      const start = Number(h[2]), count = plus;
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

function commit(rev) {
  try { return git(['rev-parse', '--verify', '--quiet', '--end-of-options', rev + '^{commit}']).trim(); } catch { return stop('no such commit here: ' + rev); }
}

export function ranges(set) {
  const out = [];
  for (const n of [...set].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[1] === n - 1) last[1] = n; else out.push([n, n]);
  }
  return out.map(([a, b]) => (a === b ? String(a) : a + '-' + b)).join(', ');
}

function scanRange(baseRev, headRev, missed) {
  let top;
  try { top = git(['rev-parse', '--show-toplevel']).trim(); } catch { stop('this folder is not a git checkout: ' + process.cwd()); }
  for (const [name, rev] of [['base', baseRev], ['head', headRev]]) if (!/^[0-9a-f]{40}$/.test(rev)) stop(name + ' must be a full 40-character commit id, got: ' + (rev || 'nothing'));
  if (baseRev === headRev) stop('base and head are the same commit');
  const base = commit(baseRev), head = commit(headRev);
  if (base !== baseRev || head !== headRev) stop('base and head must be commit ids, not tag ids');
  console.log('repo ' + top);
  console.log('base ' + base);
  console.log('head ' + head);
  if (git(['rev-parse', 'HEAD']).trim() === head && git(['status', '--porcelain', '--untracked-files=no']).trim()) stop('uncommitted changes here would not be checked: commit first');
  let from;
  try { from = git(['merge-base', base, head]).trim(); } catch { stop('base and head share no history here (shallow clone?)'); }
  if (from === head) stop('head adds nothing to base');
  const range = ['--no-color', '--no-ext-diff', '--no-textconv', '-M', from, head];
  const stat = git(['diff', '--numstat', '--no-renames', '-z', ...range.filter((a) => a !== '-M')]).split('\0').filter(Boolean).map((l) => l.split('\t'));
  if (!stat.length) stop('no file differs between base and head');
  for (const [a, , ...path] of stat) if (a === '-' && scannerFor(path.join('\t'), '')) stop('git treats this file as binary: ' + path.join('\t'));
  const added = addedLines(git(['-c', 'core.quotePath=false', 'diff', '--unified=0', '--diff-filter=AMRT', '--src-prefix=a/', '--dst-prefix=b/', ...range]));
  const read = readAt(head);
  let lines = 0;
  for (const [file, set] of added) {
    lines += set.size;
    if (set.size && read(file) === null) stop('cannot read ' + file + ' at head');
  }
  for (const [file, set] of added) if (set.size && /\.json$/i.test(file) && !skipped(file)) console.log(file + ': read by eye, added line(s) ' + ranges(set));
  console.log('compared ' + stat.length + ' file(s), ' + lines + ' added line(s)');
  return findings(added, read, missed);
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

function gitCases() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'no-new-comments-')));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(BASE|HEAD_SHA|GIT_DIR|GIT_WORK_TREE|GIT_INDEX_FILE)$/.test(k)));
  const repo = join(dir, 'repo'), tree = join(dir, 'tree');
  const g = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const save = (cwd, files) => {
    for (const [f, t] of Object.entries(files)) writeFileSync(join(cwd, f), t);
    g(cwd, 'add', '-A');
    g(cwd, 'commit', '-qm', 'x');
    return g(cwd, 'rev-parse', 'HEAD');
  };
  const run = (cwd, args, more = {}, script = SELF) => {
    try { return [0, execFileSync(process.execPath, [script, ...args], { cwd, env: { ...env, ...more }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })]; } catch (e) { return [e.status, String(e.stdout) + String(e.stderr)]; }
  };
  const out = [];
  const want = (name, [code, text], wantCode, has) => out.push([name, code === wantCode && text.includes(has), 'exit ' + code + ' ' + text.trim()]);
  try {
    mkdirSync(repo);
    g(repo, 'init', '-q');
    const base = save(repo, { 'a.js': 'x();\n' });
    g(repo, 'worktree', 'add', '-q', '--detach', tree);
    const noted = save(tree, { 'a.js': 'x();\n// n\n' });
    want('worktree HEAD', run(tree, [base, 'HEAD']), 2, 'CANNOT COMPARE');
    want('worktree no head', run(tree, [base]), 2, 'usage');
    want('no base', run(tree, []), 2, 'usage');
    want('full ids from the worktree', run(tree, [base, noted]), 1, 'a.js:2');
    want('short head', run(tree, [base, noted.slice(0, 12)]), 2, 'full 40-character');
    want('short base', run(tree, [base.slice(0, 12), noted]), 2, 'full 40-character');
    want('at sign', run(tree, [base, '@']), 2, 'full 40-character');
    want('HEAD as base', run(tree, ['HEAD', noted]), 2, 'full 40-character');
    g(tree, 'branch', 'side');
    want('branch name', run(tree, [base, 'side']), 2, 'full 40-character');
    g(tree, 'tag', '-a', 'v', '-m', 'x');
    want('tag id', run(tree, [base, g(tree, 'rev-parse', 'v')]), 2, 'not tag ids');
    want('env HEAD', run(tree, [], { BASE: base, HEAD_SHA: 'HEAD' }), 2, 'full 40-character');
    want('full ids from the main checkout', run(repo, [base, noted]), 1, 'a.js:2');
    want('main checkout HEAD', run(repo, [base, 'HEAD']), 2, 'CANNOT COMPARE');
    want('unknown commit', run(repo, [base, '1'.repeat(40)]), 2, 'CANNOT COMPARE');
    want('not a checkout', run(dir, [base, noted]), 2, 'CANNOT COMPARE');
    want('same commit twice', run(repo, [noted, noted]), 2, 'same commit');
    want('env and arguments differ', run(repo, [base, noted], { BASE: noted }), 2, 'CANNOT COMPARE');
    want('env only', run(repo, [], { BASE: base, HEAD_SHA: noted }), 1, 'a.js:2');
    symlinkSync(SELF, join(dir, 'link.mjs'));
    want('through a link', run(repo, [base, noted], {}, join(dir, 'link.mjs')), 1, 'a.js:2');
    writeFileSync(join(tree, 'a.js'), 'x();\n// n\n// m\n');
    want('uncommitted change', run(tree, [base, noted]), 2, 'uncommitted');
    g(tree, 'checkout', '-q', '--', 'a.js');
    const spaced = save(tree, { 'b c.js': 'y(); // n\n', '\u00e9.js': 'z(); // n\n' });
    want('space in a name', run(repo, [noted, spaced]), 1, 'b c.js:1');
    want('accent in a name', run(repo, [noted, spaced]), 1, '\u00e9.js:1');
    const plus = save(tree, { 'd.js': 'let i = 0;\n++ i;\nq(); // n\n' });
    want('line that looks like a file header', run(repo, [spaced, plus]), 1, 'd.js:3');
    const nul = save(tree, { 'e.js': '\0 // n\n' });
    want('binary script', run(repo, [plus, nul]), 2, 'CANNOT COMPARE');
    const clean = save(tree, { 'f.js': 'w();\n' });
    want('clean change', run(repo, [nul, clean]), 0, 'CLEAN');
    g(tree, 'rm', '-q', 'f.js');
    g(tree, 'commit', '-qm', 'x');
    const gone = g(tree, 'rev-parse', 'HEAD');
    want('deletion only', run(tree, [clean, gone]), 0, 'CLEAN');
    const data = save(tree, { 'j.json': '{\n "a": 1,\n "b": 2\n}\n' });
    want('json lines listed', run(repo, [gone, data]), 0, 'j.json: read by eye, added line(s) 1-4\n');
    const data2 = save(tree, { 'j.json': '{\n "z": 0,\n "a": 1,\n "b": 3\n}\n' });
    want('json ranges', run(repo, [data, data2]), 0, 'j.json: read by eye, added line(s) 2, 4\n');
  } finally { rmSync(dir, { recursive: true, force: true }); }
  return out;
}

function selftest() {
  let bad = 0;
  CASES.forEach(([file, text, added, want], i) => {
    const got = findings(new Map([[file, new Set(added)]]), () => text).map((s) => Number(s.slice(s.lastIndexOf(':') + 1)));
    if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('selftest case ' + (i + 1) + ' ' + file + ': got ' + JSON.stringify(got) + ' want ' + JSON.stringify(want)); }
  });
  const diff = 'diff --git a/a.js b/a.js\n--- a/a.js\n+++ b/a.js\n@@ -1,0 +2,2 @@\n+x\n+y\n@@ -9 +11 @@\n-w\n+z\n--- a/b.js\n+++ /dev/null\n@@ -1 +0,0 @@\n';
  const got = JSON.stringify([...(addedLines(diff).get('a.js') || [])]);
  if (got !== '[2,3,11]') { bad++; console.log('selftest diff parse: got ' + got); }
  const missed = [];
  findings(new Map([['a.json', new Set([1])], ['a.js', new Set([1])], ['cdhub/vendor/a.png', new Set([1])], ['CODEOWNERS', new Set([1])], ['LICENSE', new Set([1])]]), () => 'x\n', missed);
  const gotMissed = JSON.stringify(missed);
  if (gotMissed !== '["a.json","LICENSE"]') { bad++; console.log('selftest unscanned: got ' + gotMissed); }
  const kinds = JSON.stringify(['a.json', 'b/CODEOWNERS', '.gitignore', 'c/d.min.js'].map(kind));
  if (kinds !== '["json","CODEOWNERS",".gitignore","js"]') { bad++; console.log('selftest kind: got ' + kinds); }
  const runs = gitCases();
  for (const [name, ok, out] of runs) if (!ok) { bad++; console.log('selftest git case ' + name + ': ' + out); }
  const total = CASES.length + 3 + runs.length;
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
  for (const [name, arg] of [['BASE', argv[0]], ['HEAD_SHA', argv[1]]]) if (process.env[name] && arg && process.env[name] !== arg) stop(name + ' is set to ' + process.env[name] + ' but the argument says ' + arg);
  const base = argv[0] || process.env.BASE, head = argv[1] || process.env.HEAD_SHA || '';
  if (!base || !head) { console.log('usage: no-new-comments.mjs <full base id> <full head id> | --selftest | --tree [rev] | --unscanned [rev]'); return 2; }
  const missed = [];
  const found = scanRange(base, head, missed);
  for (const f of missed) console.log(f + ': not scanned');
  for (const f of found) console.log(f + ': added comment line');
  console.log('no-new-comments: ' + (found.length ? found.length + ' added comment line(s)' : 'CLEAN'));
  return found.length ? 1 : 0;
}

if (process.argv[1] && realpathSync(resolve(process.argv[1])) === SELF) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) {
    if (!(e instanceof CannotCompare)) throw e;
    console.log('no-new-comments: CANNOT COMPARE, NOT CHECKED: ' + e.message);
    process.exitCode = 2;
  }
}
