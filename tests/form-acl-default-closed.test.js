/** Regression: form ACL defaults must be fail-closed.
 * UpdateFormPermissionsSchema defaulted can_view=true and the
 * form_permissions table defaulted can_view=1, so an ACL entry sent
 * without explicit flags silently granted view access. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { UpdateFormPermissionsSchema } = require('../src/modules/forms/form.dto');

describe('form ACL defaults fail-closed', () => {
  it('omitted flags default to no access', () => {
    const parsed = UpdateFormPermissionsSchema.parse({
      permissions: [{ role_code: 'staff_nurse' }]
    });
    assert.deepEqual(parsed.permissions[0], {
      role_code: 'staff_nurse',
      can_view: false,
      can_fill: false,
      can_edit: false,
      can_approve: false,
      can_delete: false
    });
  });

  it('explicit grants still parse', () => {
    const parsed = UpdateFormPermissionsSchema.parse({
      permissions: [{ role_code: 'head_nurse', can_view: true, can_fill: true }]
    });
    assert.equal(parsed.permissions[0].can_view, true);
    assert.equal(parsed.permissions[0].can_fill, true);
    assert.equal(parsed.permissions[0].can_approve, false);
  });

  it('fresh-install table default for can_view is 0', () => {
    const src = fs.readFileSync(
      path.join(__dirname, '..', 'database', 'migrate-enterprise-core.js'), 'utf8');
    assert.match(src, /can_view INTEGER DEFAULT 0/);
    assert.doesNotMatch(src, /can_view INTEGER DEFAULT 1/);
  });
});
