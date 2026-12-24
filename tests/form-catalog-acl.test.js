/** Regression P0: form catalog must not leak forms the role cannot access.
 * listForms previously returned every hospital form unfiltered, and the UI
 * had no catalog at all (route without slug only showed an error). */
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const formService = require('../src/modules/forms/form.service');
const { db } = require('../src/config/database-sqlite');

describe('form catalog ACL filtering', () => {
  let hospitalId;
  const slugAllowed = 'test-catalog-allowed';
  const slugHidden = 'test-catalog-hidden';
  before(() => {
    const hosp = db.prepare('SELECT id FROM hospitals LIMIT 1').get();
    hospitalId = hosp ? hosp.id : 'hosp-default';
    for (const [slug, title] of [[slugAllowed, 'فرم تست مجاز'], [slugHidden, 'فرم تست پنهان']]) {
      db.prepare(`INSERT OR REPLACE INTO forms (id, hospital_id, slug, title, description, category, status)
                  VALUES (?, ?, ?, ?, '', 'general', 'active')`)
        .run('id-' + slug, hospitalId, slug, title);
    }
    db.prepare(`INSERT OR REPLACE INTO form_permissions (id, form_id, role_code, can_view, can_fill, can_edit, can_approve, can_delete)
                VALUES (?, ?, 'nurse', 1, 1, 0, 0, 0)`)
      .run('perm-' + slugAllowed, 'id-' + slugAllowed);
  });
  after(() => {
    db.prepare('DELETE FROM form_permissions WHERE form_id IN (?, ?)').run('id-' + slugAllowed, 'id-' + slugHidden);
    db.prepare('DELETE FROM forms WHERE slug IN (?, ?)').run(slugAllowed, slugHidden);
  });

  it('nurse sees only the form her role may view/fill, with flags', async () => {
    const forms = await formService.listForms(hospitalId, { id: 'usr-nurse-catalog', role_code: 'nurse', hospital_id: hospitalId });
    const slugs = forms.map((f) => f.slug);
    assert.ok(slugs.includes(slugAllowed));
    assert.ok(!slugs.includes(slugHidden));
    const mine = forms.find((f) => f.slug === slugAllowed);
    assert.equal(mine.can_view, true);
    assert.equal(mine.can_fill, true);
    assert.equal(mine.can_approve, false);
  });

  it('no user gets an empty catalog (fail-closed)', async () => {
    assert.deepEqual(await formService.listForms(hospitalId, null), []);
  });

  it('filler UI renders catalog instead of slug error', () => {
    const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/views/users/form-filler.js'), 'utf8');
    assert.match(src, /renderFormCatalog/);
    assert.doesNotMatch(src, /شناسه فرم نامشخص است/);
    assert.match(src, /API\.get\('\/forms'\)/);
  });
});
