/** Regression: alias role codes in personal learning.
 * learningScope/makeMatcher looked up LEARNING_EXTRA_AXES,
 * ROLE_OWNER_ALIASES and TEAM_OWNER_ALIASES by the raw role_code, so an
 * account carrying an alias (e.g. safety_officer, quality_manager,
 * infection_supervisor) lost its extra learning axes and its
 * «گام سمت شما»/«تیم شما» labels, while the canonical code kept them.
 * Lookups must resolve through the role registry first. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { canonicalRole, ROLE_ALIASES } = require('../src/config/role-registry');
const src = fs.readFileSync(path.join(__dirname,
  '../src/modules/accreditation/learning.routes.js'), 'utf8');

describe('learning alias role resolution', () => {
  it('every alias resolves to its canonical role', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.equal(canonicalRole(alias), canonical, alias);
    }
    assert.equal(canonicalRole('safety_officer'), 'patient_safety_officer');
    assert.equal(canonicalRole('quality_manager'), 'quality_control_manager');
    assert.equal(canonicalRole('infection_supervisor'), 'infection_control_supervisor');
  });

  it('learning route resolves role code via the registry', () => {
    assert.ok(src.includes("require('../../config/role-registry')"));
    assert.ok(src.includes('canonicalRole(user && user.role_code)'));
  });

  it('extra axes and owner/team labels use the resolved code, not raw', () => {
    assert.ok(src.includes('LEARNING_EXTRA_AXES[learningRoleCode(user)]'));
    assert.ok(src.includes('ROLE_OWNER_ALIASES[learningRoleCode(user)]'));
    assert.ok(src.includes('TEAM_OWNER_ALIASES[learningRoleCode(user)]'));
    assert.ok(!src.includes('LEARNING_EXTRA_AXES[user.role_code]'));
    assert.ok(!src.includes('ROLE_OWNER_ALIASES[user.role_code]'));
    assert.ok(!src.includes('TEAM_OWNER_ALIASES[user.role_code]'));
  });

  it('unknown role stays unresolved (no widened scope)', () => {
    assert.equal(canonicalRole('no_such_role'), null);
  });
});
