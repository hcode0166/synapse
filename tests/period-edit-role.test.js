/** Regression: period edit allowed for مدیر بهبود کیفیت.
 * canEditPeriod compared role_code to the alias 'quality_manager' only,
 * so the canonical 'quality_control_manager' was denied (403) when
 * setting the accreditation period. It must resolve via role-registry. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { canonicalRole } = require('../src/config/role-registry');
const src = fs.readFileSync(path.join(__dirname,
  '../src/modules/accreditation/timeline.routes.js'), 'utf8');

describe('period edit role check', () => {
  it('canonical and alias both resolve to quality_control_manager', () => {
    assert.equal(canonicalRole('quality_control_manager'), 'quality_control_manager');
    assert.equal(canonicalRole('quality_manager'), 'quality_control_manager');
  });

  it('other roles do not resolve to quality_control_manager', () => {
    for (const r of ['nursing_director', 'admin', 'head_nurse', 'staff_nurse', 'nurse']) {
      assert.notEqual(canonicalRole(r), 'quality_control_manager', r);
    }
    assert.equal(canonicalRole('unknown_role'), null);
  });

  it('timeline route uses the registry, not the bare alias', () => {
    assert.ok(src.includes("canonicalRole(u.role_code) === 'quality_control_manager'"));
    assert.ok(!src.includes("u.role_code === 'quality_manager'"));
  });
});
