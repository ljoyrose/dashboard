'use strict';
// Settings > Rota (cdhub/rota-settings.js): staff list, managers, year start, hours left, and the save-script parts.
const test = require('node:test');
const assert = require('node:assert/strict');
const RS = require('../cdhub/rota-settings.js');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
function view(over) {
  const saved = [];
  const v = {
    today: '2026-12-27', esc, rerender() {}, saved,
    T: Object.assign({
      'BLD-code_register.csv': [
        { code_id: 'sc-aaa111', who: 'Staff B', role: 'STAFF', from_date: '2026-12-01' },
        { code_id: 'sc-bbb222', who: 'Staff A', role: 'STAFF', from_date: '2026-12-01' },
        { code_id: 'sc-old333', who: 'Gone', role: 'STAFF', from_date: '2026-01-01', to_date: '2026-06-01' },
        { code_id: 'go-x', who: 'Owner', role: 'OWNER' }
      ],
      'BLD-breeding_rule.csv': [
        { rule_key: 'rota.managers', value: 'person:sc-aaa111', effective_from: '2026-12-20' },
        { rule_key: 'leave.allowance_hours.person.sc-bbb222', value: '27', effective_from: '2026-12-21' }
      ]
    }, over || {}),
    save(table, fields) { saved.push([table, fields]); return Promise.resolve({ ok: true, result: { id: 'r' + saved.length } }); },
    send() { return Promise.resolve({ ok: false, code: 'BAD_REQUEST' }); }
  };
  return v;
}

test('staff with a code in force today, by name; ended codes and the owner sign-in are left out', () => {
  assert.deepEqual(RS.people(view()).map((p) => p.id), ['sc-bbb222', 'sc-aaa111']);
});

test('the panel ticks the current managers and fills hours left and the year start (default 1 Apr)', () => {
  RS._state.sw = []; RS._state.swErr = 'na';
  const html = RS.body(view());
  assert.match(html, /value="sc-aaa111" checked/);
  assert.doesNotMatch(html, /value="sc-bbb222" checked/);
  assert.match(html, /<h4>Allowance<\/h4>/);
  assert.match(html, /data-rs-person="sc-bbb222" value="27"/);
  assert.match(html, /<option value="04" selected>Apr<\/option>/);
  assert.match(html, /<option value="01" selected>1<\/option>/);
  assert.match(html, /Not available yet\./);
  assert.doesNotMatch(html, /Share rota/);
  assert.equal(RS.sub(view()), '1 manager');
});

test('with the save script ready the switches and Share rota show', () => {
  RS._state.sw = [{ key: 'duty_assignment', on: true, ready: true }, { key: 'leave', on: false, ready: false }]; RS._state.swErr = '';
  const html = RS.body(view());
  assert.match(html, /<span>Rota<\/span> <button type="button" class="btn" role="switch" aria-checked="true" data-rs-switch="duty_assignment">On<\/button>/);
  assert.match(html, /<span>Leave<\/span> <button type="button" class="btn" data-rs-setup="leave">Set up<\/button>/);
  assert.match(html, /data-rs-share>Share rota</);
});

test('rule rows save one after another with today as the date, and stop at the first refusal', async () => {
  const v = view();
  assert.equal(await RS.saveRules(v, [['rota.managers', 'person:sc-aaa111|person:sc-bbb222'], ['leave.year_start', '04-01']]), null);
  assert.deepEqual(v.saved, [['breeding_rule', { rule_key: 'rota.managers', value: 'person:sc-aaa111|person:sc-bbb222', effective_from: '2026-12-27' }],
    ['breeding_rule', { rule_key: 'leave.year_start', value: '04-01', effective_from: '2026-12-27' }]]);
  const w = view(); let n = 0;
  w.save = () => Promise.resolve(++n === 1 ? { ok: false, message: 'No.' } : { ok: true });
  assert.deepEqual(await RS.saveRules(w, [['a', '1'], ['b', '2']]), { ok: false, message: 'No.' });
  assert.equal(n, 1);
});
