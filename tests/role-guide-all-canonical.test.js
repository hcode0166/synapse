/** Regression: 5 canonical roles (pharmacist, lab_manager, imaging_manager,
 *  blood_bank, disaster_officer) had no dedicated ROLE_GUIDES entry and fell
 *  back to the generic _default guide. Every canonical role must have its
 *  own guide entry (or an explicit alias assignment). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CANONICAL_ROLES } = require('../src/config/role-registry');

const src = fs.readFileSync(path.join(__dirname,
  '../public/js/views/users/users-management.js'), 'utf8');
const block = src.slice(src.indexOf('const ROLE_GUIDES'),
  src.indexOf('function roleGuide'));

describe('role guide covers every canonical role', () => {
  it('each canonical role has a dedicated guide entry', () => {
    for (const code of CANONICAL_ROLES) {
      const own = new RegExp(`(^|\\n)  ${code}:\\{`).test(block);
      const aliased = block.includes(`ROLE_GUIDES.${code} = ROLE_GUIDES.`);
      assert.ok(own || aliased, code);
    }
  });
  it('the five previously-missing guides carry who/steps/ev/help', () => {
    for (const code of ['pharmacist', 'lab_manager', 'imaging_manager',
      'blood_bank', 'disaster_officer']) {
      const start = block.indexOf(`\n  ${code}:{`);
      assert.ok(start >= 0, code);
      const entry = block.slice(start, block.indexOf('\n  },', start));
      for (const field of ['who:', 'why:', 'steps:', 'ev:', 'help:']) {
        assert.ok(entry.includes(field), `${code} ${field}`);
      }
    }
  });
});
