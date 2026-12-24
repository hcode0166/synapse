/** Regression: submissions API had no UI (my submissions / approval queue),
 * and listSubmissions leaked client_token in every row. */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const formService = require('../src/modules/forms/form.service');
const { db } = require('../src/config/database-sqlite');

describe('form submissions UI + token stripping', () => {
  let hospitalId;
  const slug = 'test-submissions-ui';
  const formId = 'id-' + slug;
  const filler = { id: 'usr-filler-ui-test', role_code: 'nurse' };

  before(() => {
    const hosp = db.prepare('SELECT id FROM hospitals LIMIT 1').get();
    hospitalId = hosp ? hosp.id : 'hosp-default';
    filler.hospital_id = hospitalId;
    db.prepare(`INSERT OR REPLACE INTO forms (id, hospital_id, slug, title, description, category, status)
                VALUES (?, ?, ?, 'فرم تست نمای ثبت‌ها', '', 'general', 'active')`).run(formId, hospitalId, slug);
    db.prepare(`INSERT OR REPLACE INTO form_versions (id, form_id, version_number, schema_json, ui_schema_json, status)
                VALUES ('ver-test-sub-ui', ?, 1, '{"type":"object","properties":{}}', '{}', 'published')`).run(formId);
    db.prepare(`INSERT OR REPLACE INTO form_permissions (id, form_id, role_code, can_view, can_fill, can_edit, can_approve, can_delete)
                VALUES ('perm-test-sub-ui', ?, 'nurse', 1, 1, 0, 0, 0)`).run(formId);
    const cols = db.prepare('PRAGMA table_info(form_submissions)').all().map((r) => r.name);
    if (cols.includes('client_token')) {
      db.prepare(`INSERT OR REPLACE INTO form_submissions (id, hospital_id, form_id, form_version_id, user_id, data_json, status, client_token)
                  VALUES ('sub-test-ui', ?, ?, 'ver-test-sub-ui', ?, '{"x":1}', 'submitted', 'secret-token-test')`)
        .run(hospitalId, formId, filler.id);
    } else {
      db.prepare(`INSERT OR REPLACE INTO form_submissions (id, hospital_id, form_id, form_version_id, user_id, data_json, status)
                  VALUES ('sub-test-ui', ?, ?, 'ver-test-sub-ui', ?, '{"x":1}', 'submitted')`)
        .run(hospitalId, formId, filler.id);
    }
  });
  after(() => {
    db.prepare('DELETE FROM form_submissions WHERE form_id = ?').run(formId);
    db.prepare('DELETE FROM form_permissions WHERE form_id = ?').run(formId);
    db.prepare('DELETE FROM form_versions WHERE form_id = ?').run(formId);
    db.prepare('DELETE FROM forms WHERE id = ?').run(formId);
  });

  it('listSubmissions never returns client_token', async () => {
    const mine = await formService.listSubmissions(hospitalId, slug, filler);
    assert.equal(mine.length, 1);
    assert.ok(!('client_token' in mine[0]));
    assert.ok(!JSON.stringify(mine).includes('secret-token-test'));
  });

  it('catalog offers my-submissions / approval-queue and view escapes data', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/views/users/form-filler.js'), 'utf8');
    assert.match(src, /renderFormSubmissions/);
    assert.match(src, /ثبت‌های من/);
    assert.match(src, /صف تأیید/);
    assert.match(src, /\/submissions`/);
    assert.match(src, /\/review`/);
    assert.match(src, /دلیل رد \(برای رد الزامی است\)/);
    assert.match(src, /esc\(s\.submitter_name/);
    assert.doesNotMatch(src, /client_token.*submissions|submissions.*client_token/);
  });
});
