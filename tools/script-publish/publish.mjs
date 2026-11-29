// Save script automatic publish (owner decision 29 Nov 2026: never hand-publish again).
// Pushes every file in cdhub-write/apps-script to the existing Apps Script project, makes a version, points the EXISTING
// web-app deployment at it (same address, never a new deployment), then checks ?status=1. A wrong version, or a status
// that cannot be read, puts the deployment back on the version it had before and fails.
// Everything secret comes from the environment (GitHub Actions secrets) and is never printed: GAS_CLIENT_ID,
// GAS_CLIENT_SECRET, GAS_REFRESH_TOKEN, GAS_SCRIPT_ID, GAS_DEPLOYMENT_ID, GAS_STATUS_URL.
// Run: node tools/script-publish/publish.mjs [--dry-run]   (--dry-run changes nothing: it reads and reports only)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://script.googleapis.com/v1/projects/';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const NEEDED = ['GAS_CLIENT_ID', 'GAS_CLIENT_SECRET', 'GAS_REFRESH_TOKEN', 'GAS_SCRIPT_ID', 'GAS_DEPLOYMENT_ID', 'GAS_STATUS_URL'];

/** The repo's script files as Apps Script API files: .gs = SERVER_JS, .html = HTML, appsscript.json = JSON. */
export function repoFiles(dir) {
  return fs.readdirSync(dir).filter((f) => /\.(gs|html)$/.test(f) || f === 'appsscript.json').sort().map((f) => {
    const source = fs.readFileSync(path.join(dir, f), 'utf8');
    if (f === 'appsscript.json') return { name: 'appsscript', type: 'JSON', source };
    return { name: f.replace(/\.(gs|html)$/, ''), type: f.endsWith('.html') ? 'HTML' : 'SERVER_JS', source };
  });
}

/** The VERSION the repo's Config.gs declares, e.g. '1.4.0'. */
export function repoVersion(dir) {
  const m = /VERSION:\s*'([^']+)'/.exec(fs.readFileSync(path.join(dir, 'Config.gs'), 'utf8'));
  if (!m) throw new Error('Config.gs has no VERSION line');
  return m[1];
}

/** Repo files replace the live ones of the same name; a live file the repo does not have is KEPT (never deleted). */
export function mergeContent(live, repo) {
  const key = (f) => f.type + ':' + f.name, mine = new Map(repo.map((f) => [key(f), f]));
  const kept = (live || []).filter((f) => !mine.has(key(f)));
  return { files: repo.concat(kept.map((f) => ({ name: f.name, type: f.type, source: f.source }))), kept: kept.map((f) => f.name) };
}

/** True when every repo file already matches the live project exactly. */
export function sameContent(live, repo) {
  const byKey = new Map((live || []).map((f) => [f.type + ':' + f.name, f.source]));
  return repo.every((f) => byKey.get(f.type + ':' + f.name) === f.source);
}

async function call(fetchFn, url, opts, what) {
  const r = await fetchFn(url, opts);
  const text = await r.text();
  if (!r.ok) throw new Error(what + ' failed (HTTP ' + r.status + ')');
  try { return text ? JSON.parse(text) : {}; } catch (e) { throw new Error(what + ' answered something that is not JSON'); }
}

/**
 * The publish, step by step. env holds the six secrets; fetchFn is fetch (tests pass a pretend one); log prints a line.
 * Returns { status: 'published' | 'unchanged' | 'dry-run', version, versionNumber, previous }.
 */
export async function publish({ env, fetchFn, dir, sha, dryRun = false, log = () => {}, statusTries = 6, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const missing = NEEDED.filter((k) => !env[k]);
  if (missing.length) throw new Error('Missing secrets: ' + missing.join(', ') + ' (see the one-time setup)');
  const want = repoVersion(dir), repo = repoFiles(dir);
  log('Repo: ' + repo.length + ' files, VERSION ' + want + ', commit ' + (sha || '?').slice(0, 12));

  const tok = await call(fetchFn, TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GAS_CLIENT_ID, client_secret: env.GAS_CLIENT_SECRET, refresh_token: env.GAS_REFRESH_TOKEN, grant_type: 'refresh_token' }).toString() }, 'Google sign-in');
  if (!tok.access_token) throw new Error('Google sign-in gave no access token');
  const auth = { Authorization: 'Bearer ' + tok.access_token }, json = { ...auth, 'Content-Type': 'application/json' };
  const base = API + encodeURIComponent(env.GAS_SCRIPT_ID);

  const live = await call(fetchFn, base + '/content', { headers: auth }, 'Reading the live script');
  const dep = await call(fetchFn, base + '/deployments/' + encodeURIComponent(env.GAS_DEPLOYMENT_ID), { headers: auth }, 'Reading the web-app deployment');
  const cfg = dep.deploymentConfig || {}, previous = cfg.versionNumber;
  if (!previous) throw new Error('The deployment has no version number (is GAS_DEPLOYMENT_ID the web-app deployment, not the head?)');
  log('Live deployment is on version ' + previous);

  const merged = mergeContent(live.files, repo);
  if (merged.kept.length) log('Kept live files the repo does not have: ' + merged.kept.join(', '));
  const unchanged = sameContent(live.files, repo);
  if (dryRun) { log('Dry run: ' + (unchanged ? 'nothing to publish' : 'would publish') + '. Nothing was changed.'); return { status: 'dry-run', version: want, previous }; }

  let versionNumber = previous;
  if (unchanged && await statusVersion(fetchFn, env.GAS_STATUS_URL, 1, wait) === want) {
    log('The live script already matches the repo and serves VERSION ' + want + ': nothing to publish.');
    return { status: 'unchanged', version: want, versionNumber, previous };
  }
  if (unchanged) log('The live files match the repo, but the web app does not serve VERSION ' + want + ' yet: deploying them.');
  else await call(fetchFn, base + '/content', { method: 'PUT', headers: json, body: JSON.stringify({ files: merged.files }) }, 'Uploading the files');
  const v = await call(fetchFn, base + '/versions', { method: 'POST', headers: json, body: JSON.stringify({ description: String(sha || 'publish') }) }, 'Making a version');
  versionNumber = v.versionNumber;
  if (!versionNumber) throw new Error('Making a version gave no version number');
  log('Made version ' + versionNumber);
  await point(fetchFn, base, env, json, cfg, versionNumber, sha);
  log('Web-app deployment now on version ' + versionNumber + ' (same address)');

  const seen = await statusVersion(fetchFn, env.GAS_STATUS_URL, statusTries, wait);
  if (seen === want) { log('?status=1 says VERSION ' + seen + ': published.'); return { status: 'published', version: want, versionNumber, previous }; }
  log('?status=1 says ' + (seen ? 'VERSION ' + seen : 'nothing readable') + ', expected ' + want + '.');
  if (versionNumber !== previous) {
    await point(fetchFn, base, env, json, cfg, previous, 'rollback after ' + (sha || ''));
    log('Rolled back: the deployment is on version ' + previous + ' again.');
  }
  throw new Error('Status check failed: expected VERSION ' + want + ', saw ' + (seen || 'nothing'));
}

async function point(fetchFn, base, env, json, cfg, versionNumber, note) {
  const body = { deploymentConfig: { scriptId: env.GAS_SCRIPT_ID, versionNumber, manifestFileName: cfg.manifestFileName || 'appsscript', description: String(note || '').slice(0, 100) } };
  await call(fetchFn, base + '/deployments/' + encodeURIComponent(env.GAS_DEPLOYMENT_ID), { method: 'PUT', headers: json, body: JSON.stringify(body) }, 'Updating the web-app deployment');
}

/** The version ?status=1 reports, or '' when it cannot be read. Retries: a new version can take a moment to serve. */
async function statusVersion(fetchFn, url, tries, wait) {
  const u = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'status=1';
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetchFn(u, { redirect: 'follow' });
      if (r.ok) { const j = JSON.parse(await r.text()); if (j && j.version) return String(j.version); }
    } catch (e) { /* not readable yet */ }
    if (i < tries - 1) await wait(10000);
  }
  return '';
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'cdhub-write', 'apps-script');
  publish({ env: process.env, fetchFn: fetch, dir, sha: process.env.GITHUB_SHA, dryRun: process.argv.includes('--dry-run'), log: (s) => console.log(s) })
    .then((r) => { console.log('Result: ' + r.status); })
    .catch((e) => { console.error('::error::' + e.message); process.exit(1); });
}
