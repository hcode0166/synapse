/** Regression: clinical-safety records must not be born "done".
 * Safe-surgery phase checks defaulted to 1 and overall_status to
 * 'completed'; med-recon defaulted physician_accepted=1/status='approved';
 * waste logs defaulted spore='negative', indicator pass and officer
 * approval. crudNormalize also falls back to the first enum value, so the
 * safest state must be listed first. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { crudNormalize } = require('../src/modules/core/crud-engine');

const root = path.join(__dirname, '..');
const routes = fs.readFileSync(path.join(root, 'src/modules/clinical/clinical-safety.routes.js'), 'utf8');
const migration = fs.readFileSync(path.join(root, 'database/migrate-clinical-crm.js'), 'utf8');

function enumValues(name) {
  const m = routes.match(new RegExp('(?<![\\w])' + name + ": \\[([^\\]]+)\\]"));
  assert.ok(m, name + ' enum not found');
  return [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]);
}

describe('clinical safety defaults fail-safe', () => {
  it('absent status falls back to the safest state, not completed/approved/negative', () => {
    for (const [field, safest] of [
      ['overall_status', 'in_progress'],
      ['status', 'under_review'],
      ['spore_test_status', 'pending']
    ]) {
      const values = enumValues(field);
      const out = crudNormalize({ fa: 'تست', fields: [field], enums: { [field]: values } }, {});
      assert.equal(out[field], safest);
      // explicit final states still accepted
      const explicit = crudNormalize({ fa: 'تست', fields: [field], enums: { [field]: values } }, { [field]: values[1] });
      assert.equal(explicit[field], values[1]);
    }
  });

  it('absent safety booleans normalize to 0', () => {
    const bools = ['phase1_patient_confirmed', 'phase3_sponge_needle_count', 'physician_accepted', 'chemical_indicator_pass', 'officer_approved'];
    const out = crudNormalize({ fa: 'تست', fields: bools, bools }, {});
    for (const b of bools) assert.equal(out[b], 0);
  });

  it('fresh-install table defaults are not pre-confirmed', () => {
    assert.doesNotMatch(migration, /phase[123]_\w+ INTEGER DEFAULT 1/);
    assert.doesNotMatch(migration, /physician_accepted INTEGER DEFAULT 1/);
    assert.doesNotMatch(migration, /chemical_indicator_pass INTEGER DEFAULT 1/);
    assert.doesNotMatch(migration, /officer_approved INTEGER DEFAULT 1/);
    assert.match(migration, /overall_status TEXT DEFAULT 'in_progress'/);
    assert.match(migration, /status TEXT DEFAULT 'under_review'/);
    assert.match(migration, /spore_test_status TEXT DEFAULT 'pending'/);
  });
});
