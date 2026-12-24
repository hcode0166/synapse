/** Regression: alias-blind role checks resolve via role registry.
 * nursing cross-cover: infection_supervisor was rejected for the flag.
 * export roleLabel: aliases (safety_officer etc.) printed as raw codes. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { canonicalRole, ROLE_ALIASES } = require('../src/config/role-registry');
const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');

describe('alias role consumers (nursing cross-cover/export labels)', () => {
  it('infection_supervisor resolves for nursing cross-cover flag', () => {
    assert.equal(canonicalRole('infection_supervisor'), 'infection_control_supervisor');
    assert.equal(canonicalRole('education_supervisor'), 'education_supervisor');
    const src = read('../src/modules/clinical/nursing-hierarchy.routes.js');
    assert.match(src, /includes\(canonicalRole\(u\.role_code\)\)/);
    assert.doesNotMatch(src, /includes\(u\.role_code\)/);
  });

  it('export role labels fall back to canonical code for every alias', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.equal(canonicalRole(alias), canonical, alias);
    }
    const src = read('../src/routes/export.js');
    assert.match(src, /const canon = canonicalRole\(k\)/);
    assert.match(src, /map\[canon\] \|\| ROLE_FA\[canon\]/);
  });

  it('unknown codes stay unresolved (no silent fallback)', () => {
    assert.equal(canonicalRole('unknown_role'), null);
    assert.equal(canonicalRole(undefined), null);
  });
});
