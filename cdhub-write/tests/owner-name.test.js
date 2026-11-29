'use strict';
/**
 * Staff messages name the owner from a settings row (the owner 29 Nov 2026, option C): rule row owner.display_name in
 * BLD-breeding_rule. The code holds no name. No row or a blank value: "the owner". Invented name only ("Owner A").
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { standardEnv, req, save } = require('./harness');
const fx = require('./fixtures');

const NOW = Date.UTC(2026, 10, 29, 9, 0, 0);
const rules = (value, from) => fx.headerOnly(fx.BREEDING_RULE_HEADER).trimEnd() + '\r\n'
  + ['brl-t1', fx.TENANT, 'owner.display_name', value, from || '2026-11-01', 'test', '', '', 'test', ''].join(',') + '\r\n';

function missingFile(rulesText) {
  const env = standardEnv({ nowMs: NOW, noTargets: true, props: { MODE_area_reading: 'direct' } });
  if (rulesText !== undefined) env.addFile('BLD-breeding_rule.csv', rulesText);
  return save(env, req(env));
}

test('with an owner.display_name row, the message names that person, capitalised at a sentence start', () => {
  const r = missingFile(rules('owner A'));
  assert.equal(r.code, 'FILE_MISSING');
  assert.match(r.message, /\. Owner A needs to create it before this can be saved\./);
  assert.doesNotMatch(r.message, /the owner/i);
});

test('mid-sentence the name is as typed; with no row or a blank value it says "the owner"', () => {
  const env = standardEnv({ nowMs: NOW, props: { MODE_area_reading: 'direct' } });
  env.addFile('BLD-breeding_rule.csv', rules('Owner A'));
  assert.equal(env.ctx.ownerName_(), 'Owner A');
  for (const text of [undefined, rules(''), rules('Owner A', '2027-01-01')]) {   // no file, a blank value, a row not yet in force
    const r = missingFile(text);
    assert.match(r.message, /The owner needs to create it before this can be saved/, String(text));
  }
});
