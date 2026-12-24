/** Regression: directive audience by role must match both canonical and
 * alias stored codes — exact match silently dropped recipients recorded
 * under the other form. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { codesForAny, ROLE_ALIASES } = require('../src/config/role-registry');

describe('directive audience role alias resolution', () => {
  it('every alias expands to include its canonical code and vice versa', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.ok(codesForAny(alias).includes(canonical), alias);
      assert.ok(codesForAny(canonical).includes(alias), canonical);
    }
  });
  it('route expands audience role codes via the registry', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'src/routes/directives.js'), 'utf8');
    assert.ok(src.includes('audience_ref.flatMap(code => codesForAny(code))'));
    assert.ok(src.includes('...roleCodes]).rows'));
  });
});
