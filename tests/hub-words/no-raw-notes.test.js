'use strict';
// Free text on screen guard. Screens show what a person typed; text a script, import or job wrote stays in the record and
// the CSV and is not shown. Every free-text column put into the page goes through the one filter, BLDShowNote.human
// (staff/lib/show-note.js: hn() on the hub page, Show.human or a file's own hn() elsewhere). This fails when one is written
// to the page as stored: esc(x.note), e(r.end_reason) and the like. An edit box showing its own value is allowed.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const COLS = 'note|notes|end_reason|change_reason|classification_note|mitigation_note|source_text|outcome_summary|blocked_on|phrase|evidence|wording_as_given|action_agreed|tenant_response';
const RAW = new RegExp('\\b(?:esc|e|v\\.esc|safe|txt)\\(\\s*[\\w.$\\[\\]\']+?\\.(?:' + COLS + ')\\s*(?:\\|\\|\\s*\'\')?\\s*\\)', 'g');
// Not stored data: a message about the import being previewed.
const ALLOWED = ['cdhub/import-ui.js: esc(p.note)'];

function files() {
  const out = ['cdhub/index.html', 'cdhub/history.html'];
  const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).forEach((d) => {
    const rel = dir + '/' + d.name;
    if (d.isDirectory()) { if (d.name !== 'test' && d.name !== 'node_modules') walk(rel); return; }
    if (/\.(js|html)$/.test(d.name)) out.push(rel);
  });
  walk('cdhub');
  return [...new Set(out)];
}

test('no free-text column is put on the page as stored: it goes through BLDShowNote.human @regression', () => {
  const bad = [];
  for (const f of files()) {
    fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      for (const m of line.matchAll(RAW)) {
        if (/value="'\s*\+\s*$/.test(line.slice(0, m.index)) || /<textarea[^>]*>'\s*\+\s*$/.test(line.slice(0, m.index))) continue;   // an edit box's own value
        const key = f + ': ' + m[0];
        if (!ALLOWED.includes(key)) bad.push(f + ':' + (i + 1) + ': ' + m[0]);
      }
    });
  }
  assert.deepEqual(bad, []);
});

test('the filter is loaded on every page that shows records', () => {
  for (const f of ['cdhub/index.html', 'cdhub/history.html', 'cdhub/staff/index.html', 'cdhub/staff/print/index.html', 'cdhub/staff/inspect/index.html']) {
    assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /<script src="[^"]*show-note\.js"><\/script>/, f);
  }
});
