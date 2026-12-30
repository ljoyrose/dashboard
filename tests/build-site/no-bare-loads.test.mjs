import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const SKIP_DIRS = new Set(['node_modules', 'tests', 'tools', 'docs', '_site', '.git', '.github', 'vendor', 'test', 'cdhub-write']);
const TAGS_ONLY = new Set(['index.html', 'marketplace/index.html']);

function files(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.(js|html)$/.test(e.name)) out.push(path.relative(ROOT, p));
  }
  return out;
}
const ALL = files(ROOT).filter((f) => !TAGS_ONLY.has(f));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const LOADS = /createElement\(\s*['"]script['"]\s*\)|\bel\(\s*doc\s*,\s*['"]script['"]\s*\)/g;

test('every script made later is asked for through BLDVer.src, with the plain address when it is not there', () => {
  const bare = [];
  let n = 0;
  for (const f of ALL) {
    const s = read(f);
    for (const m of s.matchAll(LOADS)) {
      n++;
      const after = s.slice(m.index, m.index + 400);
      if (!/\bsrc\s*[:=]\s*\(typeof BLDVer\s*===\s*'object'\s*&&\s*BLDVer\s*\?\s*BLDVer\.src\(/.test(after) && !/BLDVer\.v\s*\?\s*BLDVer\.src\(/.test(after)) bare.push(f + ' @' + s.slice(0, m.index).split('\n').length);
    }
  }
  assert.ok(n >= 20, 'found only ' + n + ' later loads');
  assert.deepEqual(bare, []);
});

test('own data files, workers and worker scripts carry the version too', () => {
  const bare = [];
  for (const f of ALL) {
    read(f).split('\n').forEach((line, i) => {
      const at = f + ':' + (i + 1);
      if (/\bfetch\(/.test(line) && /['"][\w./-]+\.(json|svg)['"]/.test(line) && !/BLD-|BLDVer\.src\(/.test(line)) bare.push(at);
      if (/new Worker\(/.test(line) && !/BLDVer\.src\(/.test(line)) bare.push(at);
      if (/importScripts\(/.test(line) && !/v=\[0-9a-f\]\{12\}/.test(line)) bare.push(at);
    });
  }
  assert.deepEqual(bare, []);
});

test('every page that holds a later loader names ver.js before its other scripts', () => {
  const loaders = new Set(ALL.filter((f) => f.endsWith('.js') && LOADS.test(read(f)) && (LOADS.lastIndex = 0, true)));
  const pages = ALL.concat([...TAGS_ONLY]).filter((f) => f.endsWith('.html'));
  const missing = [];
  let held = 0;
  for (const p of pages) {
    const s = read(p), dir = path.dirname(p);
    const srcs = [...s.matchAll(/<script\b[^>]*\ssrc="([^"?#]+)"/g)].map((m) => path.normalize(path.join(dir, m[1])));
    const own = LOADS.test(s); LOADS.lastIndex = 0;
    if (!own && !srcs.some((x) => loaders.has(x))) continue;
    held++;
    if (srcs[0] !== 'ver.js') missing.push(p + ' starts with ' + srcs[0]);
  }
  assert.ok(held >= 3, 'only ' + held + ' pages hold a loader');
  assert.deepEqual(missing, []);
});
