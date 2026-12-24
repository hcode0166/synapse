/** Regression: admin checks must resolve the hospital_admin alias.
 * canAssignRole (duplicated in common.js and overrides.routes.js) only
 * matched code 'admin', so assigning the alias role hospital_admin
 * (axis '*') did not require manage_roles — a privilege-escalation gap.
 * policy-engine admin bypass and directives isAdmin had the same gap.
 * All must resolve through the role registry. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { canAssignRole } = require('../src/modules/common');
const { evaluatePolicy } = require('../src/modules/rbac/policy-engine');
const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');

describe('admin alias role resolution', () => {
  it('assigning hospital_admin requires manage_roles like admin', () => {
    const weak = { permissions: ['manage_users'] };
    const strong = { permissions: ['manage_users', 'manage_roles'] };
    assert.equal(canAssignRole(weak, { code: 'hospital_admin', permissions: [] }), false);
    assert.equal(canAssignRole(strong, { code: 'hospital_admin', permissions: [] }), true);
    assert.equal(canAssignRole(weak, { code: 'admin', permissions: [] }), false);
  });

  it('non-admin roles stay assignable without manage_roles', () => {
    const weak = { permissions: ['manage_users'] };
    assert.equal(canAssignRole(weak, { code: 'nursing_director', permissions: [] }), true);
    assert.equal(canAssignRole(weak, { code: 'nurse', permissions: [] }), true);
  });

  it('policy engine treats hospital_admin as admin except purge', () => {
    const u = { id: 1, role_code: 'hospital_admin' };
    assert.equal(evaluatePolicy(u, 'monthly_program', 'view').allowed, true);
    assert.notEqual(evaluatePolicy(u, 'system_audit', 'purge_system_audit').permissionKey,
      'admin:*:purge_system_audit');
  });

  it('all four sites resolve via the role registry', () => {
    for (const p of ['../src/modules/common.js',
      '../src/modules/accreditation/overrides.routes.js',
      '../src/modules/rbac/policy-engine.js',
      '../src/routes/directives.js']) {
      assert.match(read(p), /canonicalRole\(/, p);
      assert.doesNotMatch(read(p), /code === 'admin'|role_code === 'admin'/, p);
    }
  });
});
