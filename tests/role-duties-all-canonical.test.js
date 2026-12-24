/** Regression: every canonical role must have dedicated duties, not only the
 * common profile duty — 13 roles previously saw an effectively empty
 * "my duties" list. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { dutiesFor, DUTIES } = require('../src/services/role-duties');
const { CANONICAL_ROLES } = require('../src/config/role-registry');

describe('role duties cover all canonical roles', () => {
  it('every canonical role has dedicated duties with unique keys and pages', () => {
    const seen = new Set();
    for (const role of CANONICAL_ROLES) {
      const list = DUTIES[role];
      assert.ok(Array.isArray(list) && list.length >= 1, role + ' has no dedicated duties');
      for (const d of list) {
        assert.ok(d.key && d.title && d.desc && d.page && d.cadence, role + '/' + d.key);
        assert.ok(!seen.has(d.key), 'duplicate duty key ' + d.key);
        seen.add(d.key);
      }
      const mine = dutiesFor(role, 0, 0);
      assert.ok(mine.length > list.length, role + ' should also get common duties');
    }
    assert.equal(CANONICAL_ROLES.length, 31);
  });
});
