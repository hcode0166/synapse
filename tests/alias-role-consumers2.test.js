/** Regression: remaining alias-blind role checks resolve via role registry.
 * controlled-docs: hospital_admin was not a global manager (edit/create docs).
 * shift-attendance: supervisor_clinical was not a supervisor.
 * legal-duties: only nurse/head_nurse fell back to staff_nurse duties;
 * every other alias (e.g. safety_officer) got an empty list. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { canonicalRole, ROLE_ALIASES } = require('../src/config/role-registry');
const read = (p) => fs.readFileSync(path.join(__dirname, p), 'utf8');

describe('alias role consumers (docs/shift/legal-duties)', () => {
  it('hospital_admin resolves to admin for controlled documents', () => {
    assert.equal(canonicalRole('hospital_admin'), 'admin');
    const src = read('../src/modules/documents/controlled-docs.routes.js');
    assert.equal((src.match(/canonicalRole\(req\.user\.role_code\) === "admin"/g) || []).length, 2);
    assert.doesNotMatch(src, /role_code === "admin"/);
  });

  it('supervisor_clinical resolves to clinical_supervisor for shift attendance', () => {
    assert.equal(canonicalRole('supervisor_clinical'), 'clinical_supervisor');
    const src = read('../src/modules/clinical/shift-attendance.routes.js');
    assert.match(src, /canonicalRole\(req\.user\.role_code\) === 'clinical_supervisor'/);
    assert.doesNotMatch(src, /role_code === 'clinical_supervisor'/);
  });

  it('legal duties fall back to canonical code for every alias', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.equal(canonicalRole(alias), canonical, alias);
    }
    const src = read('../src/modules/core/assistant-legacy.routes.js');
    assert.match(src, /fallbackRole = role === 'head_nurse' \? 'staff_nurse' : canonicalRole\(role\)/);
    assert.doesNotMatch(src, /role === 'head_nurse' \|\| role === 'nurse'/);
  });

  it('unknown codes stay unresolved (no silent fallback)', () => {
    assert.equal(canonicalRole('unknown_role'), null);
    assert.equal(canonicalRole(undefined), null);
  });
});
