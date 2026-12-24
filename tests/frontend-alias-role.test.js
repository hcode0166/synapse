/** Regression: frontend role checks matched only canonical codes, so a user
 * stored under an alias code missed their own UI: the infection-control
 * panel (infection_supervisor), the internal-manager gear (hospital_admin)
 * and the full axis scope (e.g. safety_officer saw 3 axes, not 9). The
 * frontend alias map must mirror the backend role registry exactly. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ROLE_ALIASES } = require('../src/config/role-registry');
const core = fs.readFileSync(path.join(__dirname,
  '../public/js/core/01-roles-permissions.js'), 'utf8');
const divisions = fs.readFileSync(path.join(__dirname,
  '../public/js/views/dashboard/dashboard-divisions.js'), 'utf8');
const router = fs.readFileSync(path.join(__dirname,
  '../public/js/core/08-router-routes.js'), 'utf8');

describe('frontend alias roles', () => {
  it('frontend alias map mirrors backend registry (11 aliases)', () => {
    const block = core.match(/ROLE_ALIAS_TO_CANONICAL = \{([\s\S]*?)\};/)[1];
    const pairs = Object.fromEntries(
      [...block.matchAll(/(\w+):'(\w+)'/g)].map(m => [m[1], m[2]]));
    assert.deepEqual(pairs, ROLE_ALIASES);
    assert.ok(core.includes('function canonicalRoleCode(code)'));
  });

  it('axis scope resolves alias to canonical before lookup', () => {
    assert.ok(core.includes('ROLE_AXES[canonicalRoleCode(u.role_code)]'));
    assert.ok(!core.includes('ROLE_AXES[u.role_code]'));
  });

  it('infection-control panel and admin gear accept alias codes', () => {
    assert.ok(divisions.includes('canonicalRoleCode(S.user?.role_code)'));
    assert.ok(router.includes("canonicalRoleCode(S.user.role_code)==='admin'"));
    assert.ok(!router.includes("S.user.role_code==='admin'"));
  });
});
