/** Regression: decision-engine map must cover every canonical role.
 * pharmacist/lab_manager/imaging_manager/blood_bank/disaster_officer/
 * anonymous_reporter had no entry, so getSmartDecisions fell back to the
 * admin map: wrong role title (مدیر داخلی), wrong primary axes and admin
 * duties on /duties/smart-decisions. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { CANONICAL_ROLES } = require('../src/config/role-registry');
const { ROLE_AXES } = require('../src/config/role-axes');
const { ROLE_ACCREDITATION_MAP } = require('../src/services/decision-engine');

describe('decision engine covers all canonical roles', () => {
  it('every canonical role has its own entry, not the admin fallback', () => {
    assert.equal(CANONICAL_ROLES.length, 31);
    for (const role of CANONICAL_ROLES) {
      const cfg = ROLE_ACCREDITATION_MAP[role];
      assert.ok(cfg, role + ' has no decision-engine entry');
      if (role !== 'admin') {
        assert.notEqual(cfg, ROLE_ACCREDITATION_MAP.admin, role);
        assert.notEqual(cfg.title, ROLE_ACCREDITATION_MAP.admin.title, role);
      }
      assert.ok(cfg.title, role + ' title');
      assert.ok(Array.isArray(cfg.primaryAxes), role + ' primaryAxes');
      for (const cadence of ['dailyDuties', 'weeklyDuties', 'monthlyDuties', 'yearlyDuties']) {
        assert.ok(Array.isArray(cfg[cadence]) && cfg[cadence].length >= 1,
          role + ' ' + cadence);
      }
    }
  });

  it('previously missing roles use their own axes from role-axes scope', () => {
    for (const role of ['pharmacist', 'lab_manager', 'imaging_manager',
      'blood_bank', 'disaster_officer', 'anonymous_reporter']) {
      assert.deepEqual(ROLE_ACCREDITATION_MAP[role].primaryAxes,
        ROLE_AXES[role], role + ' axes must match its axis scope');
    }
  });

  it('duty keys are unique across the whole map', () => {
    const seen = new Set();
    for (const [role, cfg] of Object.entries(ROLE_ACCREDITATION_MAP)) {
      for (const cadence of ['dailyDuties', 'weeklyDuties', 'monthlyDuties', 'yearlyDuties']) {
        for (const d of cfg[cadence] || []) {
          assert.ok(d.key && d.title && d.desc && d.page && d.measureCode,
            role + '/' + d.key);
          assert.ok(!seen.has(d.key), 'duplicate duty key ' + d.key);
          seen.add(d.key);
        }
      }
    }
  });
});
