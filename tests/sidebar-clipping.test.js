/** Regression: long sidebar titles were clipped by .side overflow:hidden
 * because flex text had min-width:auto, and count badges sat on titles. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const css = fs.readFileSync(path.join(__dirname, '..', 'public/css/app.css'), 'utf8');
describe('sidebar titles are not clipped', () => {
  it('flex text can shrink and wrap', () => {
    assert.match(css, /\.nitem \.ntxt,\.navgroup-hd \.ngt,\.sect,\.axi \.anm\{flex:1;min-width:0;overflow-wrap:anywhere/);
  });
  it('icon and count badge keep their size', () => {
    assert.match(css, /\.nitem \.ic\{width:18px;text-align:center;flex:none\}/);
    assert.match(css, /\.nitem \.nbadge,\.cnt,\.chev,\.nlock\{flex:none\}/);
  });
});
