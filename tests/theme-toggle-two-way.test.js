/** Regression: header theme button was one-way — toggleTheme() always
 * forced dark and never saved, so returning to the calm light theme
 * from the header was impossible; applyTheme also blanked the button
 * aria-label and the floating theme label (spaces only). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

describe('theme toggle is two-way', () => {
  it('toggleTheme flips current theme and saves the choice', () => {
    const src = read('public/js/core/04-floating-assistant.js');
    const fn = src.slice(src.indexOf('function toggleTheme()'));
    assert.match(fn, /getAttribute\('data-theme'\)/);
    assert.match(fn, /applyTheme\(cur==='light' \? 'dark' : 'light', true\)/);
    assert.doesNotMatch(fn.slice(0, 400), /applyTheme\('dark',false\)/);
  });
  it('applyTheme keeps a real Persian aria-label and fab label', () => {
    const src = read('public/js/core/01-roles-permissions.js');
    assert.match(src, /تغییر به حالت تیره/);
    assert.match(src, /تغییر به حالت روشن/);
    assert.match(src, /حالت تیره/);
    assert.doesNotMatch(src, /aria-label', m==='light' \? ' {2,}'/);
  });
  it('header render fallback theme is light, matching index default', () => {
    const src = read('public/js/core/04-floating-assistant.js');
    assert.doesNotMatch(src, /getAttribute\('data-theme'\)\|\|'dark'/);
  });
});
