/** Regression: more frontend role checks matched only canonical codes, so
 * alias-coded users lost edit rights: measure edit gates (hospital_admin),
 * indicator-slide edit (hospital_admin / quality_manager), hub measure edit
 * (hospital_admin / quality_manager) and policy author auto-assign
 * (quality_manager). All must resolve through the registry mirror. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = p => fs.readFileSync(path.join(__dirname, p), 'utf8');

describe('frontend alias roles (round 2)', () => {
  it('measure edit gates accept hospital_admin alias', () => {
    const s = read('../public/js/core/06-data-loader.js');
    assert.equal((s.match(/canonicalRoleCode\(S\.user\.role_code\)!=='admin'/g) || []).length, 2);
    assert.ok(!s.includes("S.user.role_code!=='admin'"));
  });

  it('indicator slide edit accepts alias codes', () => {
    const s = read('../public/js/views/quality/indicator-slides-view.js');
    assert.ok(s.includes('].includes(canonicalRoleCode(S.user.role_code))'));
    assert.ok(!s.includes('].includes(S.user.role_code)'));
  });

  it('hub measure edit resolves alias before role check', () => {
    const s = read('../public/js/hassan-hubs.js');
    assert.ok(s.includes('canonicalRoleCode(u.role_code)'));
    assert.ok(!s.includes('u.role_code === "admin"'));
    assert.ok(!s.includes('u.role_code === "quality_control_manager"'));
  });

  it('policy author auto-assign accepts quality_manager alias', () => {
    const s = read('../public/accreditation/policy.html');
    assert.ok(s.includes("u.role_code === 'quality_manager'"));
  });
});
