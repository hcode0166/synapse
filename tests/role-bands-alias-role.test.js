/** Regression: login role bands listed alias codes by hand and missed
 * canonical patient_safety_officer / medical_equipment_engineer /
 * medical_records_manager; bandOf must canonicalize via the registry mirror. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const core = fs.readFileSync(path.join(root, 'public/js/core/01-roles-permissions.js'), 'utf8');
const cat = fs.readFileSync(path.join(root, 'public/js/views/dashboard/catalog-part3.js'), 'utf8');
const aliasSrc = core.match(/const ROLE_ALIAS_TO_CANONICAL = \{[\s\S]*?\};/)[0];
const bandSrc = cat.slice(cat.indexOf('const ROLE_BANDS='), cat.indexOf('\n}\n', cat.indexOf('function bandOf')) + 3);
const bandOf = new Function(`${aliasSrc}
  function canonicalRoleCode(code){ return ROLE_ALIAS_TO_CANONICAL[code] || code; }
  ${bandSrc}
  return bandOf;`)();
describe('role bands resolve alias codes', () => {
  it('alias codes land in the canonical band without title guessing', () => {
    assert.equal(bandOf({ role_code: 'safety_officer', role_title: 'تست' }), 'unit');
    assert.equal(bandOf({ role_code: 'nurse', role_title: 'تست' }), 'care');
    assert.equal(bandOf({ role_code: 'quality_manager', role_title: 'تست' }), 'exec');
    assert.equal(bandOf({ role_code: 'infection_supervisor', role_title: 'تست' }), 'sup');
  });
  it('previously missing canonical codes are banded', () => {
    assert.equal(bandOf({ role_code: 'patient_safety_officer', role_title: 'تست' }), 'unit');
    assert.equal(bandOf({ role_code: 'medical_equipment_engineer', role_title: 'تست' }), 'unit');
    assert.equal(bandOf({ role_code: 'medical_records_manager', role_title: 'تست' }), 'unit');
  });
});
