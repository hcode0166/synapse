/** Regression: one canonical role registry.
 * Counts disagreed across sources (19 / 21 / 42) because aliases were
 * counted beside canonical roles. Every code in every source must now
 * resolve to a canonical role through src/config/role-registry.js. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { CANONICAL_ROLES, ROLE_ALIASES, ROLE_TITLES_FA, canonicalRole } =
  require('../src/config/role-registry');
const { ROLE_AXES } = require('../src/config/role-axes');

describe('canonical role registry', () => {
  it('31 canonical roles, 11 aliases, no overlap', () => {
    assert.equal(CANONICAL_ROLES.length, 31);
    assert.equal(Object.keys(ROLE_ALIASES).length, 11);
    for (const a of Object.keys(ROLE_ALIASES)) {
      assert.ok(!CANONICAL_ROLES.includes(a), a);
      assert.ok(CANONICAL_ROLES.includes(ROLE_ALIASES[a]), a);
    }
  });

  it('every role-axes key (42) resolves to a canonical role', () => {
    const keys = Object.keys(ROLE_AXES);
    assert.equal(keys.length, 42);
    for (const k of keys) assert.ok(canonicalRole(k), k);
  });

  it('every ROLES_AND_PERMISSIONS role (19) is canonical', () => {
    const d = JSON.parse(fs.readFileSync(
      path.join(root, 'database/ROLES_AND_PERMISSIONS.json'), 'utf8'));
    const codes = Object.keys(d.roles);
    assert.equal(codes.length, 19);
    for (const r of codes) assert.ok(CANONICAL_ROLES.includes(r), r);
  });

  it('every seed-management role code (21) is canonical', () => {
    const s = fs.readFileSync(
      path.join(root, 'database/seed-management-roles.js'), 'utf8');
    const codes = [...new Set([...s.matchAll(/code: '([a-z_]+)'/g)].map(m => m[1]))];
    assert.equal(codes.length, 21);
    for (const c of codes) assert.ok(CANONICAL_ROLES.includes(c), c);
  });

  it('key roles present with Persian titles', () => {
    assert.equal(ROLE_TITLES_FA.nursing_director, 'مدیر پرستاری');
    assert.equal(ROLE_TITLES_FA.quality_control_manager, 'مدیر بهبود کیفیت');
    assert.ok(CANONICAL_ROLES.includes('nursing_director'));
    assert.ok(CANONICAL_ROLES.includes('quality_control_manager'));
  });
});
