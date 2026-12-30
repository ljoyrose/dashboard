import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const SKIP = new Set(['sw.js']);
const TAG = /<(script|link)\b[^>]*>/gi;
const ATTR = /(\s(?:src|href)\s*=\s*)(["'])([^"']*)\2/i;

export function commitId(env = process.env) {
  let c = env.GITHUB_SHA || env.CF_PAGES_COMMIT_SHA || '';
  if (!c) { try { c = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { c = ''; } }
  if (!/^[0-9a-f]{12,40}$/.test(c)) throw new Error('No commit id to version the site with');
  return c.slice(0, 12);
}

export function own(addr) {
  if (!addr || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(addr) || /[?#]/.test(addr)) return false;
  if (!/\.(js|css)$/i.test(addr)) return false;
  return !SKIP.has(addr.split('/').pop());
}

export function versionHtml(html, v, exists) {
  const missing = [];
  let n = 0;
  const out = html.replace(TAG, (tag) => tag.replace(ATTR, (all, pre, q, addr) => {
    if (!own(addr)) return all;
    if (!exists(addr)) { missing.push(addr); return all; }
    n++;
    return pre + q + addr + '?v=' + v + q;
  }));
  return { html: out, n, missing };
}

function pages(dir) {
  const found = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) found.push(...pages(p));
    else if (/\.html?$/i.test(e.name)) found.push(p);
  }
  return found;
}

export function stampWorker(code, v) {
  const line = /^var CACHE = '([^'\\]+)';$/gm;
  const found = code.match(line) || [];
  if (found.length !== 1) throw new Error('sw.js: expected one plain "var CACHE = \'...\';" line, found ' + found.length);
  return code.replace(line, (all, name) => "var CACHE = '" + name + '-' + v + "';");
}

export function versionSite(root, v) {
  const missing = [];
  let n = 0;
  for (const file of pages(root)) {
    const here = path.dirname(file);
    const exists = (addr) => fs.existsSync(addr.startsWith('/') ? path.join(root, addr) : path.join(here, addr));
    const r = versionHtml(fs.readFileSync(file, 'utf8'), v, exists);
    missing.push(...r.missing.map((m) => path.relative(root, file) + ': ' + m));
    if (r.n) fs.writeFileSync(file, r.html);
    n += r.n;
  }
  if (missing.length) throw new Error('Named in a page but not in the site:\n' + missing.join('\n'));
  const sw = path.join(root, 'sw.js');
  if (fs.existsSync(sw)) fs.writeFileSync(sw, stampWorker(fs.readFileSync(sw, 'utf8'), v));
  return n;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const root = process.argv[2];
  if (!root || !fs.existsSync(root)) { console.error('Usage: node tools/build-site/version.mjs <site folder>'); process.exit(1); }
  try {
    const v = commitId(), n = versionSite(root, v);
    if (!n) throw new Error('No script or style address was versioned');
    console.log('Versioned ' + n + ' script and style addresses with ?v=' + v);
  } catch (e) { console.error(e.message); process.exit(1); }
}
