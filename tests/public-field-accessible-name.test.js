/** Regression: the satisfaction form's comment textarea (f_comment)
 * had only a placeholder and no label/aria-label, so screen readers
 * announced it without a name. Every field on the public pages must
 * have an accessible name: a <label for=id> or an aria-label. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
describe('public page fields have an accessible name', () => {
  it('every input/select/textarea in public/*.html has label for= or aria-label', () => {
    const pub = path.join(__dirname, '..', 'public');
    const bad = [];
    for (const name of fs.readdirSync(pub).filter(n => n.endsWith('.html'))) {
      const src = fs.readFileSync(path.join(pub, name), 'utf8');
      const labelFors = new Set([...src.matchAll(/<label\b[^>]*\bfor="([^"]+)"/g)].map(m => m[1]));
      for (const m of src.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)) {
        const tag = m[0];
        if (/type="(?:hidden|submit)"/.test(tag)) continue;
        if (/\baria-label="[^"]+"/.test(tag)) continue;
        const id = tag.match(/\bid="([^"]*)"/);
        if (id && labelFors.has(id[1])) continue;
        bad.push(name + ': ' + tag.slice(0, 100));
      }
    }
    assert.deepEqual(bad, []);
  });
});
