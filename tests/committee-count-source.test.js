/** Regression: dashboard committee hero hardcoded "۱۴ کمیته" while the
 * committees page (API /committees) showed 26; gen6 modal hardcoded 24.
 * Counts must come from the same live source, never a fixed literal. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

describe('committee count single source', () => {
  it('dashboard hero has no hardcoded committee count and fetches API.committees', () => {
    const src = read('public/js/views/dashboard/dashboard-analytics.js');
    assert.doesNotMatch(src, /۱۴ کمیته/);
    assert.match(src, /id="accCommitteeHeroCount"/);
    assert.match(src, /API\.committees\(\)\.then/);
    assert.match(src, /fa\(list\.length\)\} کمیته مصوب/);
  });

  it('gen6 KPI/committee modal derives count from committee_summary', () => {
    const src = read('public/js/gen6-executive.js');
    assert.doesNotMatch(src, /۲۴ کمیته/);
    assert.match(src, /faNum\(cs\.total \|\| \(d\.committees \|\| \[\]\)\.length\)/);
  });

  it('committees page still renders the same API list length', () => {
    const src = read('public/js/views/collaboration/dana-messages.js');
    assert.match(src, /fa\(COMS\.length\)\} کمیته/);
  });
});
