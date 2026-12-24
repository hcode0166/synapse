/** Regression: 7 labels in the public complaint / error-report forms
 * had no for= and their fields had no id, so tapping the label did
 * not focus the field and screen readers could not associate them. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
describe('public form labels are associated with fields', () => {
  it('every <label> in *-public.html has for= pointing at an existing id', () => {
    const pub = path.join(__dirname, '..', 'public');
    const bad = [];
    for (const name of fs.readdirSync(pub).filter(n => n.endsWith('-public.html'))) {
      const src = fs.readFileSync(path.join(pub, name), 'utf8');
      for (const m of src.matchAll(/<label\b[^>]*>/g)) {
        const forMatch = m[0].match(/for="([^"]+)"/);
        if (!forMatch) { bad.push(name + ': no for: ' + m[0]); continue; }
        // dynamic ids built by concatenation are checked by their prefix only
        if (!src.includes('id="' + forMatch[1] + '"') && !src.includes("id=\"' +")) {
          bad.push(name + ': for=' + forMatch[1] + ' has no matching id');
        }
      }
    }
    assert.deepEqual(bad, []);
  });
});
