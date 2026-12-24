/** Regression: responsible_role stored under an alias code (e.g.
 * safety_officer) rendered as '—' in evidence/search/report views because
 * ROLE_FA only had canonical labels, and five canonical roles had no label
 * at all. Every canonical + alias code must resolve to a Persian label. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CANONICAL_ROLES, ROLE_ALIASES } = require('../src/config/role-registry');

const src = fs.readFileSync(path.join(__dirname,
  '../public/js/core/01-roles-permissions.js'), 'utf8');

function labelledCodes() {
  const codes = new Set();
  const blocks = [
    src.match(/const ROLE_FA = \{([\s\S]*?)\n\};/)[1],
    src.match(/Object\.assign\(ROLE_FA, \{([\s\S]*?)\}\);/)[1],
  ];
  for (const block of blocks) {
    for (const m of block.matchAll(/(?:^|[\s,{])([a-z_]+):'/g)) codes.add(m[1]);
  }
  return codes;
}

describe('ROLE_FA labels cover canonical and alias role codes', () => {
  it('every canonical role has a Persian label', () => {
    const labelled = labelledCodes();
    for (const code of CANONICAL_ROLES) assert.ok(labelled.has(code), code);
  });
  it('alias labels are filled from their canonical role', () => {
    assert.ok(src.includes('ROLE_FA[alias] = ROLE_FA[canonical]'));
    const labelled = labelledCodes();
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.ok(labelled.has(canonical), `${alias} -> ${canonical}`);
    }
  });
  it('role icon lookup canonicalizes the code first', () => {
    const catalog = fs.readFileSync(path.join(__dirname,
      '../public/js/views/dashboard/catalog-part3.js'), 'utf8');
    assert.ok(catalog.includes('canonicalRoleCode(code)'));
  });
});
