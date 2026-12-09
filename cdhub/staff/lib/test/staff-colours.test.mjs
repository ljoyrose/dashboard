// Owner 8 Dec 2026 (staff Where screenshot: green text and bright solid buttons): every colour on the staff pages comes
// from the house tokens (tokens.css). This fails on a colour typed into staff CSS or JS: a hex, rgb() or hsl() value that
// is not inside a comment or the fallback of var(--token, ...). Allowed, with the reason, in ALLOW below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');   // cdhub/staff
const ALLOW = {
  'lib/qr.js': 'the QR image is black on white so any camera can read it',
  'print/': 'print sheets keep their own colours (phase 3, the Steward\'s print rules)'
};
const allowed = (rel) => Object.keys(ALLOW).some((k) => rel === k || (k.endsWith('/') && rel.startsWith(k)));
function files(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'test' || n === 'node_modules' ? [] : files(p);
    return /\.(css|js|html)$/.test(n) ? [p] : [];
  });
}
/** The text with comments and var(--x, fallback) fallbacks taken out. */
function strip(src, js) {
  const keepLines = (m) => m.replace(/[^\n]/g, '');   // line numbers stay true
  let s = src.replace(/\/\*[\s\S]*?\*\//g, keepLines).replace(/<!--[\s\S]*?-->/g, keepLines);
  if (js) s = s.replace(/(^|[^:'"\\])\/\/[^\n]*/g, '$1');
  for (let i = 0; i < 4; i++) s = s.replace(/var\(\s*--[\w-]+\s*,[^()]*(\([^()]*\)[^()]*)*\)/g, 'var()');
  return s;
}
const COLOUR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?)\(/g;

test('staff pages use only house colour tokens: no hex, rgb() or hsl() typed into staff CSS or JS @regression', () => {
  const bad = [];
  for (const f of files(ROOT)) {
    const rel = relative(ROOT, f).split('\\').join('/');
    if (allowed(rel)) continue;
    const text = strip(readFileSync(f, 'utf8'), /\.(js|html)$/.test(f));
    text.split('\n').forEach((line, i) => {
      for (const m of line.matchAll(COLOUR)) {
        if (/^#[0-9a-fA-F]{3,8}$/.test(m[0]) && /(href|id|location\.hash|['"]#)/.test(line.slice(Math.max(0, m.index - 12), m.index + 1)) && !/:\s*$/.test(line.slice(0, m.index))) continue;   // a link or id, not a colour
        bad.push(rel + ':' + (i + 1) + ' ' + m[0]);
      }
    });
  }
  assert.deepEqual(bad, [], 'colours typed into staff files (use a house token, or add the file to ALLOW with a reason)');
});
