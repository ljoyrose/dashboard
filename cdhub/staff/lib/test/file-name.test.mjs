// BLDFileName (4 Dec 2026, the owner: no machine tags in the names of her files). Display only. Invented names.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const F = createRequire(import.meta.url)('../file-name.js');

test('a machine tag and the ending are left out; the owner\'s own prefixes stay', () => {
  assert.equal(F.shown('AA_Dog A_FTB_2026-08-13__CLAUDE-CODE.pdf'), 'AA_Dog A_FTB_2026-08-13');
  assert.equal(F.shown('RR_pretend-scan_claude.jpg'), 'RR_pretend-scan');
  assert.equal(F.shown('Pretend Claude Code notes.docx'), 'Pretend notes');
  assert.equal(F.shown('CLAUDE-CODE_pedigree.pdf'), 'pedigree');
  assert.equal(F.shown('vet-history.pdf'), 'vet-history');
  assert.equal(F.shown('Pretend video'), 'Pretend video');
});

test('a word that only contains the letters is kept; empty stays empty; a name that is only a tag shows as it is', () => {
  assert.equal(F.shown('Claudette_report.pdf'), 'Claudette_report');
  assert.equal(F.shown(''), '');
  assert.equal(F.shown(null), '');
  assert.equal(F.shown('CLAUDE.pdf'), 'CLAUDE');
});
