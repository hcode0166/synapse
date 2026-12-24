/** Regression: policy-engine alias expansion covered only nurse/clinical
 * supervisor pairs; other alias codes (quality_manager, safety_officer,
 * infection_supervisor, hr_officer, ...) never matched role_permissions /
 * form_permissions rows stored under the canonical code, and vice versa.
 * Both evaluatePolicy and getUserPermissionSet must expand via registry. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ROLE_ALIASES } = require('../src/config/role-registry');
const { candidateRolesFor } = require('../src/modules/rbac/policy-engine');
const src = fs.readFileSync(path.join(__dirname,
  '../src/modules/rbac/policy-engine.js'), 'utf8');

describe('policy engine alias role expansion', () => {
  it('every alias expands to canonical + alias, same as canonical input', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.deepEqual(candidateRolesFor(alias).sort(),
        [alias, canonical].sort(), alias);
      assert.deepEqual(candidateRolesFor(canonical).sort(),
        [alias, canonical].sort(), canonical);
    }
  });

  it('unknown code stays alone (no invented fallback)', () => {
    assert.deepEqual(candidateRolesFor('unknown_x'), ['unknown_x']);
  });

  it('both policy paths use the registry helper, no hardcoded map left', () => {
    assert.equal(src.split('= candidateRolesFor(roleCode);').length - 1, 2);
    assert.ok(!src.includes("nurse: ['nurse', 'staff_nurse']"));
    assert.ok(src.includes("codesForCanonical } = require('../../config/role-registry')"));
  });
});
