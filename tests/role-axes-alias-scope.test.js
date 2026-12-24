/** Regression: alias role codes must get the canonical role's axis scope.
 * ROLE_AXES kept narrower lists for some aliases (safety_officer 3 axes vs
 * patient_safety_officer 9), so the same سمت saw different measures
 * depending on which code its account carried. scopeFor now resolves
 * through the role registry first. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { scopeFor } = require('../src/config/role-axes');
const { ROLE_ALIASES } = require('../src/config/role-registry');

describe('role axes alias scope', () => {
  it('every alias gets exactly its canonical scope', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.deepEqual(scopeFor(alias, []), scopeFor(canonical, []), alias);
    }
  });

  it('patient safety alias sees all canonical axes', () => {
    assert.equal(scopeFor('safety_officer', []).length, 9);
    assert.ok(scopeFor('safety_officer', []).includes('ج-2'));
  });

  it('unknown role still defaults to deny, full view only with permission', () => {
    assert.deepEqual(scopeFor('no_such_role', []), []);
    assert.equal(scopeFor('no_such_role', ['view_all_dashboards']), '*');
    assert.deepEqual(scopeFor('anonymous_reporter', []), []);
  });
});
