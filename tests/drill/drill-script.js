// Save drill (owner approved 4 Dec 2026): talks to the throwaway TEST copy of the save script, never the live one.
// The test address and its fake staff code come only from the environment (DRILL_URL, DRILL_CODE), set by hand from a
// file outside the repo; neither is ever written to a file here. Every call is timed; the test copy's own ?status=1 gives
// the step timings and refusals. Made-up data only (tenant ten-drill).
const crypto = require('crypto');

const URL_ = process.env.DRILL_URL || '';
const CODE = process.env.DRILL_CODE || '';
const ready = () => /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(URL_) && !!CODE;
const rid = () => 'drill' + crypto.randomBytes(9).toString('hex');
const results = [];

async function post(body, what) {
  const t0 = Date.now();
  let status = 0, j = null, error = '';
  try {
    const r = await fetch(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ v: 1, code: CODE }, body)), redirect: 'follow' });
    status = r.status;
    const text = await r.text();
    try { j = JSON.parse(text); } catch (e) { error = 'not JSON: ' + text.slice(0, 80).replace(/\s+/g, ' '); }
  } catch (e) { error = String(e && e.message || e); }
  const ms = Date.now() - t0;
  const items = j && j.result && Array.isArray(j.result.items) ? j.result.items : null;
  const row = { what, ms, status, ok: !!(j && j.ok), code: (j && j.code) || '', error,
    items: items ? items.length : undefined, itemsOk: items ? items.filter((x) => x && x.ok).length : undefined,
    itemCodes: items ? [...new Set(items.filter((x) => x && !x.ok).map((x) => x.code + (x.fields ? ':' + Object.keys(x.fields).join('+') : '')))] : undefined };
  results.push(row);
  return { j, ms, row };
}

async function status() {
  const r = await fetch(URL_ + '?status=1', { redirect: 'follow' });
  return JSON.parse(await r.text());
}

async function read(table) {
  const { j } = await post({ action: 'read', table, request_id: rid() }, 'read ' + table);
  return (j && j.ok && j.result && j.result.rows) || [];
}

module.exports = { ready, rid, post, status, read, results, URL_ };
