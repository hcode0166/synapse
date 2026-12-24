/** Regression: guide 'users_added' step must not count the system admin.
 * It excluded only the alias 'hospital_admin', so a canonical 'admin'
 * account counted toward the 3-user threshold. Both codes now come
 * from the role registry. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { codesForCanonical, canonicalRole } = require('../src/config/role-registry');
const src = fs.readFileSync(path.join(__dirname,
  '../src/services/guide-timeline.js'), 'utf8');

describe('guide users_added admin exclusion', () => {
  it('admin codes include canonical and alias', () => {
    assert.deepEqual(codesForCanonical('admin').sort(), ['admin', 'hospital_admin']);
    assert.equal(canonicalRole('hospital_admin'), 'admin');
  });

  it('unknown canonical yields no codes', () => {
    assert.deepEqual(codesForCanonical('no_such_role'), []);
    assert.deepEqual(codesForCanonical('hospital_admin'), []);
  });

  it('guide timeline excludes via registry, not bare alias', () => {
    assert.ok(src.includes("codesForCanonical('admin')"));
    assert.ok(!src.includes("r.code != 'hospital_admin'"));
  });
});
