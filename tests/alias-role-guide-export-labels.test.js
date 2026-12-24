/** Regression: two alias/canonical coverage gaps.
 * 1) Frontend role guide (ROLE_GUIDES) only aliased 6 of 11 alias codes, so
 *    safety_officer / env_health / equipment / him_officer / hr_officer
 *    users fell back to the generic guide instead of their own role guide.
 * 2) Excel export ROLE_FA lacked 12 of 31 canonical roles, so those
 *    responsible roles printed as raw English codes in .xlsx exports. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CANONICAL_ROLES, ROLE_ALIASES } = require('../src/config/role-registry');

const guideSrc = fs.readFileSync(path.join(__dirname,
  '../public/js/views/users/users-management.js'), 'utf8');
const exportSrc = fs.readFileSync(path.join(__dirname,
  '../src/routes/export.js'), 'utf8');

describe('role guide covers every alias code', () => {
  it('each alias is assigned its canonical guide', () => {
    for (const [alias, canonical] of Object.entries(ROLE_ALIASES)) {
      assert.ok(
        guideSrc.includes(`ROLE_GUIDES.${alias} = ROLE_GUIDES.${canonical};`),
        `${alias} -> ${canonical}`);
    }
  });
});

describe('excel export labels cover every canonical role', () => {
  it('ROLE_FA in export.js has a Persian label per canonical role', () => {
    const block = exportSrc.match(/const ROLE_FA = \{([\s\S]*?)\n\};/)[1];
    const keys = new Set([...block.matchAll(/(?:^|[\s,{])([a-z_]+):/g)].map(m => m[1]));
    for (const code of CANONICAL_ROLES) assert.ok(keys.has(code), code);
  });
});
