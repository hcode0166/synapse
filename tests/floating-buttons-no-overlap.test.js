/** Regression: admin gear must not sit on the float dock (both were
 * left:18px/bottom:18px on desktop, so one clipped/hid the other —
 * deep-test defect «دکمه‌های شناور بریده»). Gear goes right, dock
 * stays left, both respect safe-area insets. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const css = fs.readFileSync(path.join(__dirname, '..', 'public/css/app.css'), 'utf8');

describe('floating buttons do not overlap', () => {
  it('admin gear anchored right, not on the left dock', () => {
    assert.match(css, /\.admin-gear\{position:fixed;right:18px;/);
    assert.doesNotMatch(css, /\.admin-gear\{position:fixed;left:/);
  });
  it('admin gear panel anchored right above gear', () => {
    assert.match(css, /\.admin-gear-panel\{position:fixed;right:18px;/);
  });
  it('float dock stays left with safe-area insets', () => {
    assert.match(css, /\.floatdock\{position:fixed;left:calc\(18px \+ env\(safe-area-inset-left/);
    assert.match(css, /bottom:calc\(18px \+ env\(safe-area-inset-bottom/);
  });
  it('mobile float dock also respects safe-area', () => {
    assert.match(css, /\.floatdock\{left:calc\(10px \+ env\(safe-area-inset-left/);
  });
});
