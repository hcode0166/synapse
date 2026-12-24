/** Regression: 9 coded admin forms must be fillable from their own fields,
 * not by hand-typing raw JSON (deep-test defect «فرم‌های اداری کددار»). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

describe('coded admin forms are fillable in UI', () => {
  const md = read('public/js/md-modules.js');
  it('formsubs tab is a custom fillable view, not the generic JSON textarea', () => {
    assert.match(md, /custom: \{ formsubs: \(\) => renderAdminFormSubs\(\) \}/);
    assert.match(md, /async function renderAdminFormSubs\(\)/);
  });
  it('fields are rendered from the selected form fields_json', () => {
    assert.match(md, /function _adminFormFields\(f\)/);
    assert.match(md, /JSON\.parse\(f\.fields_json/);
    assert.match(md, /function adminFormPick\(\)/);
  });
  it('submit builds data_json from field inputs and posts to formsubs', () => {
    assert.match(md, /API\.post\('\/mdadmin\/formsubs'/);
    assert.match(md, /data_json: JSON\.stringify\(data\)/);
  });
  it('submissions list shows label:value pairs, not raw JSON', () => {
    assert.match(md, /labels\[k\] \|\| k/);
  });
});

describe('server rejects invalid coded-form submissions', () => {
  const routes = read('src/modules/operations/pharmacy.routes.js');
  it('form must exist', () => {
    assert.match(routes, /SELECT fields_json FROM admin_forms WHERE id = \?/);
    assert.match(routes, /فرم انتخاب‌شده یافت نشد/);
  });
  it('unknown keys and empty answers are rejected', () => {
    assert.match(routes, /فیلد ناشناخته در پاسخ فرم/);
    assert.match(routes, /دست‌کم یک فیلد فرم را پر کنید/);
  });
});
