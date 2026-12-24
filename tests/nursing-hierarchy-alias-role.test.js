/** Regression: linked-supervisors query in nursing hierarchy matched only
 * canonical codes, so a user stored under the infection-supervisor alias
 * never appeared in the linked list (while cross-cover PUT accepted it).
 * The query must expand both shapes via the role registry. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { codesForCanonical } = require('../src/config/role-registry');
const src = fs.readFileSync(path.join(__dirname,
  '../src/modules/clinical/nursing-hierarchy.routes.js'), 'utf8');

describe('nursing hierarchy linked supervisors alias roles', () => {
  it('linked codes cover canonical and alias shapes', () => {
    const codes = [
      ...codesForCanonical('education_supervisor'),
      ...codesForCanonical('infection_control_supervisor'),
    ];
    assert.ok(codes.includes('education_supervisor'));
    assert.ok(codes.includes('infection_control_supervisor'));
    assert.ok(codes.includes('infection_supervisor'));
  });

  it('query builds placeholders from registry codes, no hardcoded IN list', () => {
    assert.ok(src.includes("codesForCanonical('infection_control_supervisor')"));
    assert.ok(!src.includes("r.code IN ('education_supervisor','infection_control_supervisor')"));
    assert.ok(src.includes('[req.hospitalId, ...linkedCodes]'));
  });
});
