/** Regression: mobile menu sheet identity + learning search must not
 * leak across role switch (deep-test defect «هویت کهنه منوی موبایل»). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');

describe('mobile sheet identity follows current role', () => {
  const nav = read('public/js/app-nav.js');
  it('sheet is rebuilt when owner (id/role/name) changes', () => {
    assert.match(nav, /sh\.dataset\.owner !== ownerKey/);
    assert.match(nav, /sh\.dataset\.owner = ownerKey/);
  });
  it('sheet is removed on logout', () => {
    assert.match(nav, /getElementById\('appSheet'\)[\s\S]{0,60}sh\.remove\(\)/);
  });
});

describe('learning filters reset on role switch', () => {
  const lv = read('public/js/views/accreditation/learning-view.js');
  it('filter owner sync resets q/axis/status', () => {
    assert.match(lv, /function lrnSyncFilterOwner\(\)/);
    assert.match(lv, /LRN\.filters = \{ q: '', axis: 'all', status: 'all'/);
  });
  it('catalog render and filtering both sync owner first', () => {
    assert.match(lv, /function lrnCatalogHtml\(\) \{\s*\n\s*lrnSyncFilterOwner\(\);/);
    assert.match(lv, /function lrnFilteredChapters\(\) \{\s*\n\s*lrnSyncFilterOwner\(\);/);
  });
});
