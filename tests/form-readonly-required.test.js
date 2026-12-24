/** Regression: required + read_only field must not block the filling role.
 * head_nurse_notes is required in schema but read_only for nurse;
 * nurse submitting without it must succeed and the field must not be stored. */
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const formService = require('../src/modules/forms/form.service');
const { db } = require('../src/config/database-sqlite');

describe('required read_only field', () => {
  let hospitalId;
  const nurse = { id: 'usr-nurse-ro-test', role_code: 'nurse' };
  before(() => {
    const hosp = db.prepare('SELECT id FROM hospitals LIMIT 1').get();
    hospitalId = hosp ? hosp.id : 'hosp-default';
    nurse.hospital_id = hospitalId;
  });

  it('nurse submits monthly-program without head_nurse_notes', async () => {
    const res = await formService.submitForm(hospitalId, 'monthly-program', nurse, {
      ward_name: 'اورژانس', month_jalali: 'آذر', year_jalali: 1405, has_night_oncall: false
    });
    assert.ok(res.submissionId);
    const saved = db.prepare('SELECT data_json FROM form_submissions WHERE id = ?').get(res.submissionId);
    assert.equal(JSON.parse(saved.data_json).head_nurse_notes, undefined);
  });

  it('head_nurse still must provide head_nurse_notes (required for writer)', async () => {
    await assert.rejects(
      () => formService.submitForm(hospitalId, 'monthly-program',
        { id: 'usr-hn-ro-test', role_code: 'head_nurse', hospital_id: hospitalId },
        { ward_name: 'اورژانس', month_jalali: 'آذر', year_jalali: 1405 }),
      /همخوانی ندارند/
    );
  });
});
