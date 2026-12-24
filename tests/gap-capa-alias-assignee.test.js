/** Regression: alias role codes in CAPA auto-assignment + learning axes fallback.
 * buildRoleUserMap keyed users by raw role_code, so a user carrying an alias
 * (e.g. safety_officer, quality_manager) was invisible to a measure whose
 * responsible_role used the canonical code (and vice versa); CAPA fell back
 * to the quality/accreditation/admin user instead of the responsible role.
 * axesOfRole likewise matched responsible_role by exact code only.
 * Both must resolve through the role registry. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { canonicalRole, codesForCanonical, ROLE_ALIASES } =
  require('../src/config/role-registry');
const gap = fs.readFileSync(path.join(__dirname,
  '../src/services/gap-analysis.js'), 'utf8');
const learning = fs.readFileSync(path.join(__dirname,
  '../src/modules/accreditation/learning.routes.js'), 'utf8');

describe('CAPA assignee alias role resolution', () => {
  it('every alias and its canonical code resolve to the same key', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.equal(canonicalRole(alias), canonical, alias);
      assert.ok(codesForCanonical(canonical).includes(alias), alias);
      assert.ok(codesForCanonical(canonical).includes(canonical), canonical);
    }
  });

  it('role-user map indexes alias users under the canonical code too', () => {
    assert.ok(gap.includes("require('../config/role-registry')"));
    assert.ok(gap.includes('const canonical = canonicalRole(r.role_code);'));
    assert.ok(gap.includes('if (canonical && !map[canonical]) map[canonical] = r;'));
  });

  it('assignee lookup resolves responsible_role via the registry', () => {
    assert.ok(gap.includes(
      'roleUsers[canonicalRole(g.responsible_role) || g.responsible_role]'));
    assert.ok(!gap.includes('roleUsers[g.responsible_role]'));
  });

  it('learning axes fallback reads both code forms of responsible_role', () => {
    assert.ok(learning.includes('codesForCanonical(canonical)'));
    assert.ok(learning.includes('responsible_role IN ('));
    assert.ok(!learning.includes('responsible_role = ?'));
  });

  it('unknown role stays unresolved (no widened assignment)', () => {
    assert.equal(canonicalRole('no_such_role'), null);
    assert.deepEqual(codesForCanonical('no_such_role'), []);
  });
});
