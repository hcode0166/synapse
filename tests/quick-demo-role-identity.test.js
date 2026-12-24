/** Regression: quick-demo entry must not silently log in as another role.
 * If the requested role had no user it fell back to admin, then to any
 * role with a user — wrong identity/permissions. Also the quality
 * improvement manager (a key role) had no quick-demo tile. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const gen6 = fs.readFileSync(path.join(root, 'public/js/gen6-executive.js'), 'utf8');
const entry = fs.readFileSync(path.join(root, 'public/js/views/dashboard/catalog-part3.js'), 'utf8');

describe('quick demo role identity', () => {
  it('no silent fallback to admin or any other role', () => {
    const fn = gen6.slice(gen6.indexOf('quickDemoEnter'), gen6.indexOf('var _lastReport'));
    assert.match(fn, /r\.role_code === roleCode/);
    assert.doesNotMatch(fn, /role_code === 'admin'/);
    assert.doesNotMatch(fn, /\|\|\s*roles\.find\(function \(r\) \{ return r\.users/);
    assert.match(fn, /کاربر نمونه برای این سمت یافت نشد/);
  });

  it('all four key roles have a quick-demo tile', () => {
    for (const code of ['hospital_president', 'accreditation_manager', 'nursing_director', 'quality_control_manager']) {
      assert.match(entry, new RegExp("quickDemoEnter\\('" + code + "'"), code);
    }
  });
});
