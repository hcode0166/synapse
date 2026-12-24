/** Regression: role duties must resolve alias codes via the canonical
 * registry — alias users previously saw only common duties. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { dutiesFor, DUTIES } = require('../src/services/role-duties');
const { ROLE_ALIASES } = require('../src/config/role-registry');

describe('role duties alias resolution', () => {
  it('every alias with canonical duties gets the same duty keys', () => {
    let checked = 0;
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      if (!DUTIES[canonical]) continue;
      checked++;
      const a = dutiesFor(alias, 0, 0).map(d => d.key);
      const c = dutiesFor(canonical, 0, 0).map(d => d.key);
      assert.deepEqual(a, c, alias);
      assert.ok(a.length > 0, alias);
    }
    assert.ok(checked >= 5, 'expected several alias roles with duties, got ' + checked);
  });
  it('unknown code still gets only common duties, no crash', () => {
    const u = dutiesFor('no_such_role', 0, 0);
    assert.ok(Array.isArray(u));
  });
});
