/** Regression P1: hidden conditional field stale value + unknown extra
 * keys must not be stored server-side (additionalProperties effectively
 * closed), and a hidden conditional field must not be required. */
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const formService = require('../src/modules/forms/form.service');
const { db } = require('../src/config/database-sqlite');

describe('hidden conditional + extra fields stripped', () => {
  let hospitalId;
  before(() => {
    const hosp = db.prepare('SELECT id FROM hospitals LIMIT 1').get();
    hospitalId = hosp ? hosp.id : 'hosp-default';
  });
  const nurse = () => ({ id: 'usr-nurse-hidden-test', role_code: 'nurse', hospital_id: hospitalId });

  it('stale oncall phone dropped when oncall off; extra key dropped', async () => {
    const res = await formService.submitForm(hospitalId, 'monthly-program', nurse(), {
      ward_name: 'اورژانس', month_jalali: 'آذر', year_jalali: 1405,
      has_night_oncall: false, oncall_contact: '09120000000', injected_extra: 'x'
    });
    const saved = JSON.parse(db.prepare('SELECT data_json FROM form_submissions WHERE id = ?').get(res.submissionId).data_json);
    assert.equal(saved.oncall_contact, undefined);
    assert.equal(saved.injected_extra, undefined);
    assert.equal(saved.ward_name, 'اورژانس');
  });

  it('oncall phone kept when oncall on', async () => {
    const res = await formService.submitForm(hospitalId, 'monthly-program', nurse(), {
      ward_name: 'اورژانس', month_jalali: 'آذر', year_jalali: 1405,
      has_night_oncall: true, oncall_contact: '09120000000'
    });
    const saved = JSON.parse(db.prepare('SELECT data_json FROM form_submissions WHERE id = ?').get(res.submissionId).data_json);
    assert.equal(saved.oncall_contact, '09120000000');
  });
});
