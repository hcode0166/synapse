/** Regression: "my work" empty-measure count must match responsible_role
 * stored under either canonical or alias code — exact match silently hid
 * the role's unstatused measures from its monthly bucket. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { codesForAny, ROLE_ALIASES } = require('../src/config/role-registry');

describe('my-work measure responsibility alias resolution', () => {
  it('alias and canonical expand to the same code set', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.deepEqual([...codesForAny(alias)].sort(), [...codesForAny(canonical)].sort(), alias);
      assert.ok(codesForAny(alias).includes(alias) && codesForAny(alias).includes(canonical), alias);
    }
  });
  it('unknown code stays alone and my-work uses the expansion', () => {
    assert.deepEqual(codesForAny('no_such_role'), ['no_such_role']);
    const src = fs.readFileSync(path.join(__dirname, '..', 'src/services/my-work.js'), 'utf8');
    assert.ok(src.includes('codesForAny(ctx.roleCode)'));
    assert.ok(src.includes('m.responsible_role IN ('));
    assert.ok(!src.includes('m.responsible_role = ?'));
  });
});
