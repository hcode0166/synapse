/**
 * qa-deep-audit-fixes.test.js — تست‌های رگرسیون خودکار برای اصلاح‌های ممیزی عمیق
 * ---------------------------------------------------------------------------
 * پوشش: سیاست ورود امن، قفل حساب، jti و خروج/ورود سریع، جداسازی نشست،
 * فرم‌های کددار اداری، اعتبارسنجی و چرخه تأیید monthly-program، کد پیگیری شکایت،
 * امضای PDF در آپلود، جست‌وجوی نیم‌فاصله، دامنه محور/شواهد/داشبورد، و مالک گام‌ها.
 *
 * همه رکوردهای تستی با پیشوند «تست» ساخته و در پایان پاک می‌شوند.
 */
'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const BASE = (process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const { db } = require('../src/config/database-sqlite');

function withPolicyEnv(envPatch, fn) {
  const saved = {};
  for (const k of Object.keys(envPatch)) {
    saved[k] = process.env[k];
    if (envPatch[k] === undefined) delete process.env[k];
    else process.env[k] = envPatch[k];
  }
  const appCfgPath = require.resolve('../src/config/app');
  const polPath = require.resolve('../src/services/login-policy');
  const prevApp = require.cache[appCfgPath];
  const prevPol = require.cache[polPath];
  delete require.cache[appCfgPath];
  delete require.cache[polPath];
  try {
    const mod = require('../src/services/login-policy');
    return fn(mod);
  } finally {
    delete require.cache[appCfgPath];
    delete require.cache[polPath];
    if (prevApp) require.cache[appCfgPath] = prevApp;
    if (prevPol) require.cache[polPath] = prevPol;
    for (const k of Object.keys(envPatch)) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
}

async function roleLogin(userId) {
  const r = await fetch(`${BASE}/api/entry/role-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_id: userId }),
  });
  let data = null;
  try { data = await r.json(); } catch (e) {}
  const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [])
    .map(c => c.split(';')[0]).join('; ');
  return { status: r.status, data, cookie, headers: r.headers };
}

async function api(cookie, p, opts = {}) {
  const headers = { ...(opts.headers || {}) };
  if (cookie) headers.cookie = cookie;
  if (opts.body !== undefined && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const r = await fetch(`${BASE}${p}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.rawBody !== undefined ? opts.rawBody : (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
  });
  let data = null;
  try { data = await r.json(); } catch (e) {}
  return { status: r.status, data, headers: r.headers };
}

describe('🔐 سیاست ورود و جست‌وجوی کاتالوگ (Unit)', () => {
  it('ورود سمت‌ها طبق دستور مالک ۲۰۲۶-۱۲-۲۵ هرگز رمز نمی‌خواهد، حتی production', () => {
    withPolicyEnv({ NODE_ENV: 'development', ALLOW_PASSWORDLESS_ROLE_LOGIN: '' }, (defDev) => {
      assert.equal(defDev.passwordlessAllowedByEnv(), true);
      assert.equal(defDev.effectivePasswordRequired('0'), false);
      assert.equal(defDev.effectivePasswordRequired('1'), false);
    });

    withPolicyEnv({ NODE_ENV: 'development', ALLOW_PASSWORDLESS_ROLE_LOGIN: '1' }, (optInDev) => {
      assert.equal(optInDev.passwordlessAllowedByEnv(), true);
      assert.equal(optInDev.effectivePasswordRequired('0'), false);
      assert.equal(optInDev.effectivePasswordRequired('1'), false);
    });

    withPolicyEnv({
      NODE_ENV: 'production',
      JWT_SECRET: crypto.randomBytes(32).toString('hex'),
      ALLOW_PASSWORDLESS_ROLE_LOGIN: '1',
    }, (prod) => {
      assert.equal(prod.passwordlessAllowedByEnv(), true);
      assert.equal(prod.effectivePasswordRequired('0'), false);
      assert.equal(prod.effectivePasswordRequired('1'), false);
      // رد رمز پیش‌فرض عمومی برای پنل دولوپر در production سر جایش است
      assert.equal(typeof prod.rejectPublicDefaultInProduction, 'function');
    });
  });

  it('CatalogUtils.matchQ نیم‌فاصله فارسی، ي/ك عربی و ارقام فارسی/انگلیسی را یکسان پیدا می‌کند', () => {
    const code = fs.readFileSync(path.join(__dirname, '../public/js/catalog/utils.js'), 'utf8');
    const sandbox = { window: {}, document: { querySelector: () => null } };
    vm.runInNewContext(code, sandbox);
    const { matchQ } = sandbox.window.CatalogUtils;
    assert.equal(matchQ('پیش‌گیری و کنترل عفونت', 'پیشگیری'), true);
    assert.equal(matchQ('پیش‌گیری و کنترل عفونت', 'پيشگيري'), true);
    assert.equal(matchQ('سنجه‌های محور ب-5-4-1', 'ب-۵-۴-۱'), true);
    assert.equal(matchQ('کنترل کیفی آزمایشگاه', 'كيفي  آزمايشگاه'), true);
  });
});

describe('🏥 تست یکپارچه اصلاح‌های QA روی سرور زنده', () => {
  const created = {
    formSubIds: [],
    schemaSubIds: [],
    errorReportIds: [],
    complaintIds: [],
  };
  let uNursing, uQuality, uNurse, uSocial, uHeadNurse, hospitalId;

  before(() => {
    const pick = (code) => db.prepare(
      `SELECT u.id, u.username, u.hospital_id FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.code = ? AND u.is_active = 1 LIMIT 1`
    ).get(code);
    uNursing = pick('nursing_director');
    uQuality = pick('quality_control_manager');
    uNurse = pick('staff_nurse');
    uSocial = pick('social_worker');
    uHeadNurse = db.prepare(
      `SELECT u.id, u.hospital_id FROM users u JOIN nursing_wards w ON w.head_nurse_id = u.id
       WHERE u.is_active = 1 LIMIT 1`
    ).get();
    hospitalId = uNursing.hospital_id;
    assert.ok(uNursing && uQuality && uNurse && uSocial, 'کاربران دمو باید موجود باشند');
  });

  after(() => {
    for (const id of created.formSubIds) db.prepare('DELETE FROM admin_form_submissions WHERE id = ?').run(id);
    for (const id of created.schemaSubIds) db.prepare('DELETE FROM form_submissions WHERE id = ?').run(id);
    for (const id of created.errorReportIds) db.prepare('DELETE FROM medical_error_reports WHERE id = ?').run(id);
    for (const id of created.complaintIds) db.prepare('DELETE FROM patient_complaints_suggestions WHERE id = ?').run(id);
    // اطمینان از پاک‌شدن قفل تستی در صورت خطا
    if (uSocial) db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(uSocial.id);
  });

  it('مسیر /synapse/dist/app.bundle.js و هدر Service-Worker-Allowed درست برمی‌گردد', async () => {
    const r1 = await fetch(`${BASE}/synapse/dist/app.bundle.js`);
    await r1.text();
    assert.equal(r1.status, 200);
    const r2 = await fetch(`${BASE}/sw.js`);
    await r2.text();
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get('service-worker-allowed'), '/');
  });

  it('ورود نامعتبر، خروج/ورود سریع در یک ثانیه (jti)، کوکی خراب و جداسازی هم‌زمان دو سمت', async () => {
    // فیلد خالی → 400
    const empty = await api(null, '/api/auth/login', { method: 'POST', body: { username: '', password: '' } });
    assert.equal(empty.status, 400);

    // نام کاربری ناموجود و رمز اشتباه هر دو پیام یکسان 401
    const noUser = await api(null, '/api/auth/login', { method: 'POST', body: { username: 'not_exist_qa_test_999', password: 'WrongPassword123!' } });
    const badPw = await api(null, '/api/auth/login', { method: 'POST', body: { username: uNursing.username, password: 'WrongPassword123!' } });
    assert.equal(noUser.status, 401);
    assert.equal(badPw.status, 401);
    assert.equal(noUser.data.error, badPw.data.error);
    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(uNursing.id);

    // کوکی خراب → 401
    const badCookie = await api('sid=tampered.jwt.value', '/api/auth/me');
    assert.equal(badCookie.status, 401);

    // ورود هم‌زمان مدیر پرستاری و مدیر بهبود کیفیت
    const sN = await roleLogin(uNursing.id);
    const sQ = await roleLogin(uQuality.id);
    assert.equal(sN.status, 200);
    assert.equal(sQ.status, 200);
    assert.ok(sN.headers.get('set-cookie').toLowerCase().includes('httponly'));

    const meN = await api(sN.cookie, '/api/auth/me');
    const meQ = await api(sQ.cookie, '/api/auth/me');
    assert.equal(meN.data.user.role_code, 'nursing_director');
    assert.equal(meQ.data.user.role_code, 'quality_control_manager');

    // خروج و استفاده دوباره از نشست قبلی → 401، سپس ورود مجدد در همان ثانیه → 200
    const out = await api(sN.cookie, '/api/auth/logout', { method: 'POST' });
    assert.equal(out.status, 200);
    const reused = await api(sN.cookie, '/api/auth/me');
    assert.equal(reused.status, 401);

    const sN2 = await roleLogin(uNursing.id);
    assert.equal(sN2.status, 200);
    const meN2 = await api(sN2.cookie, '/api/auth/me');
    assert.equal(meN2.status, 200);
    assert.equal(meN2.data.user.role_code, 'nursing_director');

    // نشست مدیر بهبود کیفیت همچنان سالم و مستقل است
    const meQ2 = await api(sQ.cookie, '/api/auth/me');
    assert.equal(meQ2.status, 200);
    assert.equal(meQ2.data.user.role_code, 'quality_control_manager');
  });

  it('قفل حساب حتی از مسیر role-login رعایت می‌شود و سرپرستار head_nurse_wards می‌گیرد', async () => {
    const future = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    db.prepare('UPDATE users SET failed_login_attempts = 5, locked_until = ? WHERE id = ?').run(future, uSocial.id);
    const lockedRes = await roleLogin(uSocial.id);
    assert.equal(lockedRes.status, 429);
    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(uSocial.id);

    if (uHeadNurse) {
      const sH = await roleLogin(uHeadNurse.id);
      assert.equal(sH.status, 200);
      assert.ok(Array.isArray(sH.data.user.head_nurse_wards) && sH.data.user.head_nurse_wards.length > 0);
    }
  });

  it('فرم‌های کددار اداری (/api/mdadmin/formsubs) بدون خطای ۵۰۰ برای پرستار ثبت و بازیابی می‌شوند', async () => {
    const sNurse = await roleLogin(uNurse.id);
    const forms = await api(sNurse.cookie, '/api/mdadmin/adminforms');
    assert.equal(forms.status, 200);
    const list = forms.data.items || forms.data.rows || forms.data;
    assert.ok(Array.isArray(list) && list.length > 0);
    const targetForm = list[0];
    let fields = [];
    try { fields = JSON.parse(targetForm.fields_json || '[]'); } catch (e) {}
    const payloadObj = {};
    for (const f of fields) {
      const k = f.k || f.name || f.key || f.id;
      if (k) payloadObj[k] = f.type === 'number' ? 1 : (f.type === 'date' ? '1405-01-15' : 'داده تست معتبر');
    }
    if (Object.keys(payloadObj).length === 0) payloadObj.note = 'داده تست معتبر';

    const sub = await api(sNurse.cookie, '/api/mdadmin/formsubs', {
      method: 'POST',
      body: {
        form_id: targetForm.id,
        data_json: JSON.stringify(payloadObj),
      },
    });
    assert.ok([200, 201].includes(sub.status), `expected 200/201, got ${sub.status}: ${JSON.stringify(sub.data)}`);
    const id = (sub.data && (sub.data.id || (sub.data.item && sub.data.item.id))) || null;
    if (id) created.formSubIds.push(id);
  });

  it('فرم monthly-program سال منفی را ۴۰۰، تأیید خودی را ۴۰۳ و بررسی مجدد را ۴۰۹ می‌دهد (بدون ۵۰۰)', async () => {
    const sN = await roleLogin(uNursing.id);
    const sQ = await roleLogin(uQuality.id);
    const formRow = db.prepare("SELECT id FROM forms WHERE hospital_id = ? AND slug = 'monthly-program'").get(hospitalId);
    assert.ok(formRow, 'monthly-program form must exist');

    const badYear = await api(sN.cookie, `/api/forms/${formRow.id}/submit`, {
      method: 'POST',
      body: { ward_name: 'اورژانس', month_jalali: 'فروردین', year_jalali: -1405, head_nurse_notes: 'تست سال منفی' },
    });
    assert.equal(badYear.status, 400);

    const okSub = await api(sN.cookie, `/api/forms/${formRow.id}/submit`, {
      method: 'POST',
      body: { ward_name: 'اورژانس', month_jalali: 'فروردین', year_jalali: 1405, head_nurse_notes: 'تست چرخه تأیید' },
    });
    assert.ok([200, 201].includes(okSub.status), `submit failed: ${okSub.status} ${JSON.stringify(okSub.data)}`);
    const subId = (okSub.data && (okSub.data.submission ? okSub.data.submission.id : okSub.data.id)) || null;
    assert.ok(subId);
    created.schemaSubIds.push(subId);

    // تأیید رکورد خود → 403 (نه 500)
    const selfRev = await api(sN.cookie, `/api/forms/${formRow.id}/submissions/${subId}/review`, {
      method: 'POST',
      body: { status: 'approved' },
    });
    assert.equal(selfRev.status, 403);

    // تأیید توسط مدیر بهبود کیفیت → 200
    const revOk = await api(sQ.cookie, `/api/forms/${formRow.id}/submissions/${subId}/review`, {
      method: 'POST',
      body: { status: 'approved' },
    });
    assert.equal(revOk.status, 200);

    // بررسی دوباره رکورد تعیین‌تکلیف‌شده → 409 (نه 500)
    const revAgain = await api(sQ.cookie, `/api/forms/${formRow.id}/submissions/${subId}/review`, {
      method: 'POST',
      body: { status: 'rejected', rejection_reason: 'تست بررسی مجدد' },
    });
    assert.equal(revAgain.status, 409);
  });

  it('گزارش خطای پزشکی برای همه سمت‌ها باز است و نام ارسال‌کننده بدون مجوز محرمانه مخفی می‌ماند', async () => {
    const sS = await roleLogin(uSocial.id);
    const sN = await roleLogin(uNursing.id);

    const postErr = await api(sS.cookie, '/api/users/medical-errors', {
      method: 'POST',
      body: {
        error_type: 'other',
        severity: 'near_miss',
        department: 'بخش تست',
        description: 'گزارش تست برای بررسی دسترسی همه سمت‌ها',
      },
    });
    assert.ok([200, 201].includes(postErr.status), `got ${postErr.status}: ${JSON.stringify(postErr.data)}`);
    const errId = (postErr.data && (postErr.data.id || (postErr.data.report && postErr.data.report.id))) || null;
    if (errId) created.errorReportIds.push(errId);

    // مدیر پرستاری مجوز لیست گزارش خطا را دارد ولی مجوز view_confidential_records ندارد → reported_by باید null باشد
    const listRes = await api(sN.cookie, '/api/users/medical-errors/list');
    assert.equal(listRes.status, 200);
    const items = listRes.data.reports || listRes.data.items || [];
    assert.ok(items.length > 0);
    assert.equal(items[0].reported_by, null);
  });

  it('شکایت عمومی کد پیگیری CMP برمی‌گرداند و با /api/public/track/:code قابل پیگیری است', async () => {
    const r = await api(null, '/api/public/complaint', {
      method: 'POST',
      body: {
        hospital_id: hospitalId,
        type: 'suggestion',
        content: 'متن تست برای بررسی کد پیگیری شکایت عمومی',
        is_anonymous: true,
      },
    });
    assert.ok([200, 201].includes(r.status), `complaint failed: ${r.status} ${JSON.stringify(r.data)}`);
    assert.match(String(r.data.tracking_code || ''), /^CMP-/);
    if (r.data.id) created.complaintIds.push(r.data.id);

    const track = await api(null, `/api/public/track/${encodeURIComponent(r.data.tracking_code)}`);
    assert.equal(track.status, 200);
    assert.equal(track.data.tracking_code, r.data.tracking_code);
    assert.equal(track.data.content, undefined, 'متن حساس شکایت نباید در پیگیری عمومی برگردد');
  });

  it('آپلود PDF جعلی با ۴۰۰ رد می‌شود و شواهد خارج از دامنه ۴۰۳ می‌دهد', async () => {
    const sN = await roleLogin(uNursing.id);
    const sS = await roleLogin(uSocial.id);

    // یک سنجه داخل دامنه مدیر پرستاری و خارج از دامنه مددکار
    const mOut = db.prepare("SELECT id FROM accreditation_sections WHERE level_type='measure' AND code='الف-4-1-1'").get();
    assert.ok(mOut);

    const fd = new FormData();
    fd.append('file', new Blob(['NOT_A_REAL_PDF_CONTENT'], { type: 'application/pdf' }), 'تست-جعلی.pdf');
    const upRes = await fetch(`${BASE}/api/evidence/measure/${mOut.id}`, {
      method: 'POST',
      headers: { cookie: sN.cookie },
      body: fd,
    });
    assert.equal(upRes.status, 400);

    // دسترسی افقی مددکار به شواهد سنجه خارج از دامنه → 403
    const evRes = await api(sS.cookie, `/api/evidence/measure/${mOut.id}`);
    assert.equal(evRes.status, 403);
  });

  it('داشبورد محدود به دامنه سمت است، جست‌وجوی نیم‌فاصله کار می‌کند و هیچ گامی بدون مالک نیست', async () => {
    const sN = await roleLogin(uNursing.id);
    const sQ = await roleLogin(uQuality.id);

    const dN = await api(sN.cookie, '/api/dashboard');
    const dQ = await api(sQ.cookie, '/api/dashboard');
    assert.equal(dN.status, 200);
    assert.equal(dQ.status, 200);
    assert.equal(dQ.data.accreditation.total, 395);
    assert.ok(dN.data.accreditation.total > 0 && dN.data.accreditation.total < 395,
      `nursing_director dashboard must be role-scoped, got ${dN.data.accreditation.total}`);
    assert.equal(dN.data.hospital_accreditation.total, 395);

    const srch = await api(sQ.cookie, '/api/search?q=' + encodeURIComponent('پیشگیری'));
    assert.equal(srch.status, 200);
    const groups = srch.data.groups || [];
    const totalHits = srch.data.total || 0;
    assert.ok(totalHits > 0 && groups.length > 0, 'جست‌وجوی «پیشگیری» باید سنجه‌ها/اسناد دارای «پیش‌گیری» را برگرداند');

    const rows = db.prepare("SELECT step_owners FROM accreditation_sections WHERE level_type='measure'").all();
    assert.equal(rows.length, 395);
    let nullSteps = 0;
    for (const r of rows) {
      const arr = JSON.parse(r.step_owners || '[]');
      for (const s of arr) if (!s || !String(s).trim()) nullSteps++;
    }
    assert.equal(nullSteps, 0, 'نباید هیچ گامی بدون مالک باقی مانده باشد');
  });
});
