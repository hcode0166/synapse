'use strict';
/**
 * آموزش شخصی: وقتی ستون step_owners دیتابیس خالی است، مالکان گام‌ها باید از
 * JSON مرجع کتاب خوانده شوند تا «سنجه مرتبط» برای سمت‌ها صفر نشود.
 * اجرا: node --test tests/learning-step-owners.test.js
 */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const { ownersForMeasure, normalizeFa, ownerHit } = require('../src/modules/accreditation/step-owners-reference');
const { ROLE_AXES, axisCodeOf } = require('../src/config/role-axes');

// همان نام مستعار مالک گام که learning.routes.js برای این دو سمت دارد.
const ROLE_ALIAS = {
  nursing_director: 'مدیر پرستاری',
  quality_control_manager: 'بهبود کیفیت',
};

function referenceMeasures() {
  const data = JSON.parse(fs.readFileSync(
    path.join(__dirname, '..', 'database', 'accreditation-standards-data.json'), 'utf8'));
  const measures = [];
  for (const sec of Object.values(data)) {
    if (!sec || typeof sec !== 'object' || !sec.axes) continue;
    for (const ax of Object.values(sec.axes)) {
      for (const m of (ax.measures || [])) measures.push(m);
    }
  }
  return measures;
}

// شمارش «سنجه مرتبط» دقیقاً با همان قاعدهٔ مسیر آموزش: سنجه در دامنهٔ محورهای
// سمت باشد و دست‌کم یک گامش مالکِ هم‌سمت داشته باشد. step_owners دیتابیس در
// این تست عمداً خالی (null) است تا fallback ثابت شود.
function relatedCount(roleCode) {
  const scope = ROLE_AXES[roleCode];
  const alias = normalizeFa(ROLE_ALIAS[roleCode]);
  let inScope = 0;
  let related = 0;
  let relatedSteps = 0;
  for (const m of referenceMeasures()) {
    if (scope !== '*' && !scope.includes(axisCodeOf(m.code))) continue;
    inScope += 1;
    const owners = ownersForMeasure({ code: m.code, step_owners: null });
    const hits = owners.filter(o => ownerHit(alias, normalizeFa(o))).length;
    if (hits > 0) { related += 1; relatedSteps += hits; }
  }
  return { inScope, related, relatedSteps };
}

describe('step owners fallback from reference JSON', () => {
  it('مدیر پرستاری: سنجه مرتبط با step_owners خالی صفر نیست', () => {
    const r = relatedCount('nursing_director');
    console.log('nursing_director', JSON.stringify(r));
    assert.equal(r.inScope, 252);
    assert.ok(r.related > 0, 'سنجه مرتبط مدیر پرستاری باید بزرگ‌تر از صفر باشد');
  });

  it('مدیر بهبود کیفیت: سنجه مرتبط با step_owners خالی صفر نیست', () => {
    const r = relatedCount('quality_control_manager');
    console.log('quality_control_manager', JSON.stringify(r));
    assert.equal(r.inScope, 395);
    assert.ok(r.related > 0, 'سنجه مرتبط مدیر بهبود کیفیت باید بزرگ‌تر از صفر باشد');
  });

  it('مقدار پرِ دیتابیس بر مرجع مقدم است و همه-null به مرجع برمی‌گردد', () => {
    const withDb = ownersForMeasure({ code: 'الف-1-1-1', step_owners: '["واحد تست"]' });
    assert.deepEqual(withDb, ['واحد تست']);
    const allNull = ownersForMeasure({ code: 'الف-1-1-1', step_owners: '[null,null]' });
    assert.ok(allNull.some(Boolean), 'همه-null باید از مرجع پر شود');
    const empty = ownersForMeasure({ code: 'الف-1-1-1', step_owners: '' });
    assert.deepEqual(empty, allNull);
  });
});
