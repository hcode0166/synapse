/** Regression: decision-engine alias role resolution.
 * Its local alias map missed hospital_admin/env_health/hr_officer, so
 * those accounts fell back to the admin accreditation map (wrong axes
 * and duties). Resolution must go through the role registry, and
 * measure ownership must match both canonical and alias codes. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ROLE_ALIASES } = require('../src/config/role-registry');
const { resolveDecisionRole, ROLE_ACCREDITATION_MAP } =
  require('../src/services/decision-engine');
const src = fs.readFileSync(path.join(__dirname,
  '../src/services/decision-engine.js'), 'utf8');

describe('decision engine alias role resolution', () => {
  it('every registry alias resolves to its canonical role', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.equal(resolveDecisionRole(alias), canonical, alias);
    }
  });

  it('previously missing aliases no longer fall back to admin map', () => {
    assert.equal(resolveDecisionRole('env_health'), 'environmental_health_officer');
    assert.equal(resolveDecisionRole('hr_officer'), 'hr_manager');
    assert.equal(resolveDecisionRole('hospital_admin'), 'admin');
    assert.ok(ROLE_ACCREDITATION_MAP[resolveDecisionRole('env_health')]);
    assert.notEqual(ROLE_ACCREDITATION_MAP[resolveDecisionRole('env_health')],
      ROLE_ACCREDITATION_MAP.admin);
    assert.notEqual(ROLE_ACCREDITATION_MAP[resolveDecisionRole('hr_officer')],
      ROLE_ACCREDITATION_MAP.admin);
  });

  it('canonical and unknown codes pass through unchanged', () => {
    assert.equal(resolveDecisionRole('nursing_director'), 'nursing_director');
    assert.equal(resolveDecisionRole('quality_control_manager'),
      'quality_control_manager');
    assert.equal(resolveDecisionRole('unknown_code'), 'unknown_code');
  });

  it('ownership matches canonical and alias codes, no local alias map', () => {
    assert.ok(src.includes("require('../config/role-registry')"));
    assert.ok(src.includes('codesForCanonical(canonicalRole)'));
    assert.ok(src.includes('m.responsible_role IN (${ownerPlaceholders})'));
    assert.ok(src.includes('ownerCodes.includes(r.responsible_role)'));
    assert.ok(!src.includes('ROLE_MAP_ALIASES'));
  });
});
