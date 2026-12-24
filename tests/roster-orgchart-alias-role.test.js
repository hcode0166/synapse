/** Regression: roster query matched only canonical 'staff_nurse' and the
 * org-chart admins query only canonical 'admin', so users stored under the
 * alias codes ('nurse' / 'hospital_admin') never appeared. Both queries must
 * expand both shapes via the role registry. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { codesForCanonical } = require('../src/config/role-registry');
const nursing = fs.readFileSync(path.join(__dirname,
  '../src/modules/clinical/nursing-hierarchy.routes.js'), 'utf8');
const org = fs.readFileSync(path.join(__dirname,
  '../src/modules/users/org-structure.routes.js'), 'utf8');

describe('roster and org-chart alias roles', () => {
  it('registry codes cover canonical and alias shapes', () => {
    assert.deepEqual(codesForCanonical('staff_nurse').sort(), ['nurse', 'staff_nurse']);
    assert.deepEqual(codesForCanonical('admin').sort(), ['admin', 'hospital_admin']);
  });

  it('roster query expands staff_nurse via registry, no hardcoded code', () => {
    assert.ok(nursing.includes("codesForCanonical('staff_nurse')"));
    assert.ok(!nursing.includes("r.code = 'staff_nurse'"));
    assert.ok(nursing.includes('[req.hospitalId, ...nurseCodes]'));
  });

  it('org-chart admins query expands admin via registry, no hardcoded code', () => {
    assert.ok(org.includes("require('../../config/role-registry')"));
    assert.ok(org.includes("codesForCanonical('admin')"));
    assert.ok(!org.includes("r.code = 'admin'"));
    assert.ok(org.includes('[req.hospitalId, ...adminCodes]'));
  });
});
