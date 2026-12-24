/** Accessibility: help text and the error box must be wired to the field via
 * aria-describedby (with per-instance unique ids), otherwise screen readers
 * never announce the help or the validation error for that field. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'public/js/enterprise-form-engine.js'), 'utf8');

describe('form engine aria-describedby wiring', () => {
  it('help and error elements get per-instance unique ids', () => {
    assert.ok(src.includes("helpEl.id = `${this.uid}-help-${name}`"), 'help id');
    assert.ok(src.includes("errEl.id = `${this.uid}-error-${name}`"), 'error id');
  });
  it('input points at both help and error via aria-describedby', () => {
    assert.ok(src.includes("inputEl.setAttribute('aria-describedby', describedBy.join(' '))"), 'describedby set');
    assert.ok(src.includes('describedBy.push(helpEl.id)'), 'help included');
    assert.ok(src.includes('describedBy.push(errEl.id)'), 'error included');
  });
  it('label/for and aria-invalid wiring stays intact', () => {
    assert.ok(src.includes("label.setAttribute('for', inputEl.id)"), 'label for');
    assert.ok(src.includes("setAttribute('aria-invalid', 'true')"), 'aria-invalid on error');
  });
});
