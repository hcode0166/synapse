/** Regression: form submissions leaked to every viewer; review was repeatable,
 * rejection needed no reason, and a submitter could approve their own answer. */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const formService = require('../src/modules/forms/form.service');
const { db } = require('../src/config/database-sqlite');

describe('form submissions privacy + review workflow', () => {
  let hospitalId;
  const slug = 'test-submissions-privacy';
  const formId = 'id-' + slug;
  const subA = 'sub-test-a';
  const subB = 'sub-test-b';
  const nurseA = { id: 'usr-nurse-a-test', role_code: 'nurse' };
  const approver = { id: 'usr-approver-test', role_code: 'head_nurse' };

  before(() => {
    const hosp = db.prepare('SELECT id FROM hospitals LIMIT 1').get();
    hospitalId = hosp ? hosp.id : 'hosp-default';
    nurseA.hospital_id = hospitalId;
    approver.hospital_id = hospitalId;
    db.prepare(`INSERT OR REPLACE INTO forms (id, hospital_id, slug, title, description, category, status)
                VALUES (?, ?, ?, 'فرم تست ثبت‌ها', '', 'general', 'active')`).run(formId, hospitalId, slug);
    db.prepare(`INSERT OR REPLACE INTO form_versions (id, form_id, version_number, schema_json, ui_schema_json, status)
                VALUES ('ver-test-sub', ?, 1, '{"type":"object","properties":{}}', '{}', 'published')`).run(formId);
    db.prepare(`INSERT OR REPLACE INTO form_permissions (id, form_id, role_code, can_view, can_fill, can_edit, can_approve, can_delete)
                VALUES ('perm-test-sub-nurse', ?, 'nurse', 1, 1, 0, 0, 0)`).run(formId);
    db.prepare(`INSERT OR REPLACE INTO form_permissions (id, form_id, role_code, can_view, can_fill, can_edit, can_approve, can_delete)
                VALUES ('perm-test-sub-head', ?, 'head_nurse', 1, 0, 0, 1, 0)`).run(formId);
    for (const [id, uid] of [[subA, nurseA.id], [subB, 'usr-nurse-b-test']]) {
      db.prepare(`INSERT OR REPLACE INTO form_submissions (id, hospital_id, form_id, form_version_id, user_id, data_json, status)
                  VALUES (?, ?, ?, 'ver-test-sub', ?, '{"x":1}', 'submitted')`).run(id, hospitalId, formId, uid);
    }
  });
  after(() => {
    db.prepare('DELETE FROM form_submissions WHERE form_id = ?').run(formId);
    db.prepare('DELETE FROM form_permissions WHERE form_id = ?').run(formId);
    db.prepare('DELETE FROM form_versions WHERE form_id = ?').run(formId);
    db.prepare('DELETE FROM forms WHERE id = ?').run(formId);
  });

  it('filler sees only own submissions, approver sees all, no user sees none', async () => {
    const mine = await formService.listSubmissions(hospitalId, slug, nurseA);
    assert.deepEqual(mine.map((s) => s.id), [subA]);
    const queue = await formService.listSubmissions(hospitalId, slug, approver);
    assert.equal(queue.length, 2);
    assert.deepEqual(await formService.listSubmissions(hospitalId, slug, null), []);
  });

  it('rejection without reason and self-review are refused', async () => {
    await assert.rejects(
      formService.reviewSubmission(slug, subA, approver, { status: 'rejected', rejection_reason: '  ' }),
      /دلیل الزامی/);
    await assert.rejects(
      formService.reviewSubmission(slug, subA, { ...approver, id: nurseA.id }, { status: 'approved' }),
      /خودش/);
  });

  it('review is one-way: second review of a final submission conflicts', async () => {
    const ok = await formService.reviewSubmission(slug, subA, approver, { status: 'approved' });
    assert.equal(ok.status, 'approved');
    await assert.rejects(
      formService.reviewSubmission(slug, subA, approver, { status: 'rejected', rejection_reason: 'دلیل تست' }),
      /قبلاً بازبینی/);
    const row = db.prepare('SELECT status FROM form_submissions WHERE id = ?').get(subA);
    assert.equal(row.status, 'approved');
  });
});
