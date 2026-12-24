/** Regression: the "other public services" back link (and the
 * post-submit "back to services" link) on the complaint,
 * error-report and FMEA public pages pointed at '/?hospital=<id>'
 * — the staff SPA/login root — instead of the public services
 * list '/public/services/<id>' that the satisfaction page uses.
 * base-path.js prefixes /public/... with /synapse on subpath
 * deploys, so the root-relative form is correct on both. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
describe('public form back links go to the public services list', () => {
  it('complaint/error-report/fmea/satisfaction all use /public/services/<id>', () => {
    const pub = path.join(__dirname, '..', 'public');
    const bad = [];
    for (const name of ['complaint-public.html', 'error-report-public.html',
                        'fmea-public.html', 'satisfaction-public.html']) {
      const src = fs.readFileSync(path.join(pub, name), 'utf8');
      if (!src.includes("'/public/services/' + encodeURIComponent(hospital)")) {
        bad.push(name + ': no /public/services/<id> back link');
      }
      if (src.includes("'/?hospital=' + encodeURIComponent(hospital)")) {
        bad.push(name + ': still links back to /?hospital=<id> (SPA root)');
      }
    }
    assert.deepEqual(bad, []);
  });
});
