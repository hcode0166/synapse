/** Regression: tenure lookup by role must match both canonical and alias
 * stored codes — exact match missed holders recorded under the other form. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { codesForAny, ROLE_ALIASES } = require('../src/config/role-registry');

describe('tenure role alias resolution', () => {
  it('alias and canonical expand to the same code set', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.deepEqual([...codesForAny(alias)].sort(), [...codesForAny(canonical)].sort(), alias);
      assert.ok(codesForAny(alias).includes(alias) && codesForAny(alias).includes(canonical), alias);
    }
  });
  it('unknown code stays alone and route uses the expansion', () => {
    assert.deepEqual(codesForAny('no_such_role'), ['no_such_role']);
    const src = fs.readFileSync(path.join(__dirname, '..', 'src/modules/documents/controlled-docs.routes.js'), 'utf8');
    assert.ok(src.includes('codesForAny(code)'));
    assert.ok(!src.includes("AND t.role_code = ?"));
  });
});
