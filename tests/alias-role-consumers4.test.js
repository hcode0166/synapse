/** Regression: alias-blind form field ACL + assistant persona.
 * Form ACL stored under canonical code was bypassed by alias-coded users
 * (read_only/hidden field locks skipped). hospital_admin fell back to the
 * generic persona with fewer tools instead of the admin persona. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { canonicalRole } = require('../src/config/role-registry');
const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');

describe('alias role consumers (form ACL/persona)', () => {
  it('form ACL matches canonical<->alias both ways', () => {
    assert.equal(canonicalRole('safety_officer'), canonicalRole('patient_safety_officer'));
    const src = read('../src/modules/forms/form.service.js');
    assert.match(src, /canonicalRole\(p\.role_code\) === canonRole/);
    assert.doesNotMatch(src, /const userFormAcl = permissions\.find\(p => p\.role_code === roleCode\);/);
  });

  it('persona candidates include canonical and sibling codes', () => {
    const src = read('../src/modules/assistant/persona.registry.js');
    assert.match(src, /codesForCanonical\(canon\)/);
    assert.match(src, /candidates\.map\(c => DEFAULT_PERSONAS\[c\]\)/);
    assert.equal(canonicalRole('hospital_admin'), 'admin');
    assert.equal(canonicalRole('nurse'), 'staff_nurse');
  });

  it('unknown codes stay unresolved (no silent fallback)', () => {
    assert.equal(canonicalRole('unknown_role'), null);
  });
});
