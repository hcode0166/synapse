/** Regression: ROLE_TITLES_FA must cover every canonical role.
 * Only 5 of 31 roles had a Persian title in the registry (the single
 * source of truth), so any consumer fell back to the English code for
 * the other 26 roles. Titles must also agree with the decision-engine
 * map so one role is never shown under two different names. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { CANONICAL_ROLES, ROLE_TITLES_FA } = require('../src/config/role-registry');
const { ROLE_ACCREDITATION_MAP } = require('../src/services/decision-engine');

describe('Persian role titles cover all canonical roles', () => {
  it('every canonical role has a non-empty Persian title, no extras', () => {
    assert.equal(CANONICAL_ROLES.length, 31);
    assert.deepEqual(Object.keys(ROLE_TITLES_FA).sort(),
      [...CANONICAL_ROLES].sort());
    for (const role of CANONICAL_ROLES) {
      const title = ROLE_TITLES_FA[role];
      assert.ok(title && title.trim(), role + ' title');
      assert.match(title, /[؀-ۿ]/, role + ' title must be Persian');
    }
  });

  it('titles are unique across roles', () => {
    const titles = Object.values(ROLE_TITLES_FA);
    assert.equal(new Set(titles).size, titles.length);
  });

  it('registry title agrees with decision-engine title for each role', () => {
    for (const role of CANONICAL_ROLES) {
      const engineTitle = ROLE_ACCREDITATION_MAP[role].title;
      assert.ok(engineTitle === ROLE_TITLES_FA[role]
        || engineTitle.startsWith(ROLE_TITLES_FA[role] + ' '),
        role + ': registry «' + ROLE_TITLES_FA[role]
        + '» vs engine «' + engineTitle + '»');
    }
  });

  it('key roles keep their exact titles', () => {
    assert.equal(ROLE_TITLES_FA.nursing_director, 'مدیر پرستاری');
    assert.equal(ROLE_TITLES_FA.quality_control_manager, 'مدیر بهبود کیفیت');
  });
});
