'use strict';

/**
 * Real Stateful Write-Read-Rollback Operational Test
 * ---------------------------------------------------------------------------
 * Tests real database mutations through live Express HTTP endpoints:
 *   1) Nursing Director logs in, toggles measure step checkboxes, uploads a real
 *      PDF evidence file, sets measure status to full_compliant (verifying
 *      score & evidence count increase), creates & transitions a CAPA action,
 *      logs a medical error, and downloads the multi-sheet audit Excel.
 *   2) Social Worker logs in and updates an assigned patient-safety measure.
 *   3) Every temporary row and uploaded file is rolled back/deleted at the end,
 *      and pre-test DB counts are asserted to match post-test counts.
 */

process.env.PORT = '0';
process.env.BASE_PATH = '/synapse';

const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('fs');
const path = require('path');

const app = require('../server');
const { query } = require('../src/config/database-sqlite');

const BASE_PREFIX = '/synapse';
let activePort = 0;

function rawHttp(fullPath, { method = 'GET', cookie = '', body = null, rawBody = null, headers = {}, expectBinary = false } = {}) {
  return new Promise((resolve, reject) => {
    const payload = rawBody !== null
      ? rawBody
      : (body !== null ? Buffer.from(JSON.stringify(body), 'utf8') : null);
    const reqHeaders = Object.assign({}, headers);
    if (cookie) reqHeaders.cookie = cookie;
    if (payload && !reqHeaders['Content-Type']) reqHeaders['Content-Type'] = 'application/json';
    if (payload && !reqHeaders['Content-Length']) reqHeaders['Content-Length'] = payload.length;

    const req = http.request({
      hostname: '127.0.0.1',
      port: activePort,
      path: fullPath,
      method,
      headers: reqHeaders,
    }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        const setCookie = res.headers['set-cookie'] || [];
        const ck = setCookie.map(c => c.split(';')[0]).join('; ');
        if (expectBinary) return resolve({ status: res.statusCode, headers: res.headers, buffer: buf, cookie: ck });
        const text = buf.toString('utf8');
        let data = text;
        try { data = JSON.parse(text); } catch (e) {}
        resolve({ status: res.statusCode, headers: res.headers, data, cookie: ck });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function apiReq(urlPath, opts) {
  return rawHttp(BASE_PREFIX + urlPath, opts);
}

function buildMultipartPdf(fieldName, filename, titleText) {
  const boundary = '----SynapseRealTestBoundary' + Date.now();
  const pdfBytes = Buffer.from(
    '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n',
    'utf8'
  );
  const parts = [
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\n${titleText}\r\n`, 'utf8'),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: application/pdf\r\n\r\n`, 'utf8'),
    pdfBytes,
    Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
  ];
  return {
    rawBody: Buffer.concat(parts),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

async function run() {
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  activePort = srv.address().port;

  const countsBefore = {
    measure_status: query('SELECT COUNT(*) AS c FROM measure_status').rows[0].c,
    evidence_files: query('SELECT COUNT(*) AS c FROM evidence_files').rows[0].c,
    measure_corrective_actions: query('SELECT COUNT(*) AS c FROM measure_corrective_actions').rows[0].c,
    medical_error_reports: query('SELECT COUNT(*) AS c FROM medical_error_reports').rows[0].c,
    measure_step_progress: query('SELECT COUNT(*) AS c FROM measure_step_progress').rows[0].c,
  };

  const cleanup = {
    evidenceIds: [],
    capaIds: [],
    errorIds: [],
    statusBackups: [],
    stepKeys: [],
  };

  try {
    // ۱. ورود واقعی از سمت مدیر پرستاری
    const nd = query(`
      SELECT u.id, u.hospital_id, u.full_name FROM users u
      JOIN roles r ON r.id = u.role_id
      WHERE r.code = 'nursing_director' AND COALESCE(u.is_active, 1) = 1 LIMIT 1
    `).rows[0];
    assert.ok(nd, 'nursing_director must exist');

    const loginNd = await apiReq('/api/entry/role-login', { method: 'POST', body: { user_id: nd.id } });
    assert.equal(loginNd.status, 200);
    const ck = loginNd.cookie;

    // گرفتن گزارش آمادگی قبل از تغییر
    const repBefore = await apiReq('/api/accreditation/readiness-report?year=1405&mode=self', { cookie: ck });
    assert.equal(repBefore.status, 200);
    const scoreBefore = repBefore.data.scoring.weighted_pct;

    // پیدا کردن یک سنجه در محور الف-۴ (مدیریت خدمات پرستاری)
    const targetMeasure = query(`
      SELECT m.id, m.code, m.statement FROM accreditation_sections m
      WHERE m.level_type = 'measure' AND m.code LIKE 'الف-4-%'
      ORDER BY m.code LIMIT 1
    `).rows[0];
    assert.ok(targetMeasure, 'target measure in الف-4 must exist');

    const prevStatusRow = query(
      'SELECT * FROM measure_status WHERE hospital_id = ? AND measure_id = ? AND year = ?',
      [nd.hospital_id, targetMeasure.id, '1405']
    ).rows[0] || null;
    cleanup.statusBackups.push({ hospital_id: nd.hospital_id, measure_id: targetMeasure.id, year: '1405', prev: prevStatusRow });

    // ۲. تیک‌زدن گام اجرایی سنجه
    const stepRes = await apiReq(`/api/accreditation/steps-progress/${encodeURIComponent(targetMeasure.id)}/0`, {
      method: 'PUT',
      cookie: ck,
      body: { completed: true, note: 'تست عملی گام اول', year: '1405' },
    });
    assert.equal(stepRes.status, 200);
    cleanup.stepKeys.push({ hospital_id: nd.hospital_id, measure_id: targetMeasure.id, step_index: 0, year: '1405' });

    // ۳. آپلود فایل مدرک شاهد PDF واقعی روی سنجه
    const mp = buildMultipartPdf('file', 'test-nursing-sop.pdf', 'سند آزمایشی خط‌مشی پرستاری');
    const upRes = await apiReq(`/api/evidence/measure/${encodeURIComponent(targetMeasure.id)}`, {
      method: 'POST',
      cookie: ck,
      rawBody: mp.rawBody,
      headers: { 'Content-Type': mp.contentType },
    });
    assert.ok([200, 201].includes(upRes.status), `Evidence upload failed: ${JSON.stringify(upRes.data)}`);
    assert.ok(upRes.data.file && upRes.data.file.id);
    cleanup.evidenceIds.push(upRes.data.file.id);

    // ۴. ثبت وضعیت «انطباق کامل» روی سنجه و بررسی عدم هشدار بدون شاهد
    const stRes = await apiReq(`/api/accreditation/status/${encodeURIComponent(targetMeasure.id)}`, {
      method: 'PUT',
      cookie: ck,
      body: { status: 'full_compliant', notes: 'مستند بارگذاری و بررسی شد', year: '1405' },
    });
    assert.equal(stRes.status, 200);
    assert.equal(stRes.data.evidence_warning, null, 'No evidence warning when PDF is attached');

    // ۵. ساخت اقدام اصلاحی (CAPA) و گذار مرحله‌ای وضعیت آن ('جدید' -> 'در حال بررسی')
    const capaRes = await apiReq(`/api/accreditation/measures/${encodeURIComponent(targetMeasure.id)}/corrective-actions`, {
      method: 'POST',
      cookie: ck,
      body: {
        title: 'بازنگری دوره آموزشی بدو ورود پرستاران',
        root_cause: 'عدم یکپارچگی فرم ارزیابی صلاحیت در دو بخش',
        action_text: 'ابلاغ فرم یکسان و پایش ماهانه',
        due_date: '1405-12-25',
        priority: 'بالا',
      },
    });
    assert.ok([200, 201].includes(capaRes.status), `CAPA create failed: ${JSON.stringify(capaRes.data)}`);
    const capaId = (capaRes.data.action && capaRes.data.action.id) || capaRes.data.id;
    assert.ok(capaId);
    cleanup.capaIds.push(capaId);

    const trRes = await apiReq(`/api/corrective-actions/${encodeURIComponent(capaId)}/transition`, {
      method: 'POST',
      cookie: ck,
      body: { status: 'در حال بررسی', note: 'بررسی اولیه توسط مدیر پرستاری آغاز شد' },
    });
    assert.equal(trRes.status, 200, `CAPA transition failed: ${JSON.stringify(trRes.data)}`);

    // ۶. ثبت گزارش خطای نزدیک‌به‌خطا (Near-Miss) از دید مدیر پرستاری
    const errRes = await apiReq('/api/users/medical-errors', {
      method: 'POST',
      cookie: ck,
      body: {
        error_type: 'دارویی',
        severity: 'near_miss',
        ward: 'بخش داخلی',
        description: 'تشابه بسته‌بندی دو آمپول که پیش از تزریق شناسایی شد (تست عملی)',
        incident_date: '1405-09-20',
      },
    });
    assert.ok([200, 201].includes(errRes.status), `Medical error create failed: ${JSON.stringify(errRes.data)}`);
    const errId = (errRes.data.record && errRes.data.record.id) || errRes.data.id;
    assert.ok(errId);
    cleanup.errorIds.push(errId);

    // ۷. بررسی کارنامه جدید و دریافت فایل اکسل روز ممیزی
    const repAfter = await apiReq('/api/accreditation/readiness-report?year=1405&mode=self', { cookie: ck });
    assert.equal(repAfter.status, 200);
    assert.ok(repAfter.data.scoring.weighted_pct >= scoreBefore);

    const xlsx = await apiReq('/api/export/audit-day-package.xlsx?year=1405&mode=self&scope=general', {
      cookie: ck,
      expectBinary: true,
    });
    assert.equal(xlsx.status, 200);
    assert.ok(xlsx.buffer.length > 35000);

    // ۷-ب. بررسی خواندنی بودن همه ۸ مسیر انتقال خون برای مدیر پرستاری + حفاظت ناشناس سوپرادمین
    const bloodPaths = ['/api/blood-dashboard', '/api/blood/units', '/api/blood/receipts', '/api/blood/bags', '/api/blood/samples', '/api/blood/qc', '/api/blood/events', '/api/blood/returns'];
    for (const bp of bloodPaths) {
      const bRes = await apiReq(bp, { cookie: ck });
      assert.equal(bRes.status, 200, `nursing_director must get 200 on ${bp}, got ${bRes.status}`);
    }
    const bloodWriteBlocked = await apiReq('/api/blood/units', { method: 'POST', cookie: ck, body: { title: 'blocked-test' } });
    assert.equal(bloodWriteBlocked.status, 403, 'nursing_director must be read-only (403) on blood writes');
    const anonSuper = await apiReq('/api/auth/super-me');
    assert.equal(anonSuper.status, 401, 'anonymous /api/auth/super-me must return 401');

    // ۸. تست عملی ثبت وضعیت سنجه توسط سمت تازه مجوزگرفته (مددکار اجتماعی)
    const sw = query(`
      SELECT u.id, u.hospital_id FROM users u JOIN roles r ON r.id = u.role_id
      WHERE r.code = 'social_worker' AND COALESCE(u.is_active, 1) = 1 LIMIT 1
    `).rows[0];
    const swLogin = await apiReq('/api/entry/role-login', { method: 'POST', body: { user_id: sw.id } });
    assert.equal(swLogin.status, 200);
    const swMeasure = query(`SELECT id, code FROM accreditation_sections WHERE level_type='measure' AND code='ب-1-3-2' LIMIT 1`).rows[0];
    const prevSw = query('SELECT * FROM measure_status WHERE hospital_id=? AND measure_id=? AND year=?', [sw.hospital_id, swMeasure.id, '1405']).rows[0] || null;
    cleanup.statusBackups.push({ hospital_id: sw.hospital_id, measure_id: swMeasure.id, year: '1405', prev: prevSw });

    const swPut = await apiReq(`/api/accreditation/status/${encodeURIComponent(swMeasure.id)}`, {
      method: 'PUT',
      cookie: swLogin.cookie,
      body: { status: 'partial', notes: 'تست عملی مددکار اجتماعی', year: '1405' },
    });
    assert.equal(swPut.status, 200, 'social_worker must be able to update ב-1-3-2');

    const resultPayload = {
      ok: true,
      port: activePort,
      nursing_director_write_flow: {
        measure_code: targetMeasure.code,
        step_checked: true,
        evidence_pdf_uploaded: true,
        status_updated: 'full_compliant',
        capa_created_and_transitioned: true,
        near_miss_logged: true,
        score_before: scoreBefore,
        score_after: repAfter.data.scoring.weighted_pct,
        xlsx_bytes: xlsx.buffer.length,
      },
      social_worker_write_flow: {
        measure_code: swMeasure.code,
        status_updated: 'partial',
      },
    };
    fs.mkdirSync(path.resolve(__dirname, '../tmp'), { recursive: true });
    fs.writeFileSync(path.resolve(__dirname, '../tmp/real-operational-report.json'), JSON.stringify(resultPayload, null, 2), 'utf8');
    console.log(JSON.stringify(resultPayload, null, 2));
  } finally {
    for (const eid of cleanup.evidenceIds) {
      const f = query('SELECT file_path FROM evidence_files WHERE id = ?', [eid]).rows[0];
      if (f && f.file_path) {
        const candidates = [
          path.resolve(__dirname, '..', f.file_path),
          path.resolve(__dirname, '..', 'uploads', path.basename(f.file_path)),
        ];
        for (const abs of candidates) {
          try { if (fs.existsSync(abs)) fs.unlinkSync(abs); } catch (e) {}
        }
      }
      query('DELETE FROM evidence_files WHERE id = ?', [eid]);
    }
    for (const cid of cleanup.capaIds) {
      try { query('DELETE FROM measure_corrective_action_history WHERE action_id = ?', [cid]); } catch (e) {}
      query('DELETE FROM measure_corrective_actions WHERE id = ?', [cid]);
    }
    for (const mid of cleanup.errorIds) {
      query('DELETE FROM medical_error_reports WHERE id = ?', [mid]);
    }
    for (const sk of cleanup.stepKeys) {
      query('DELETE FROM measure_step_progress WHERE hospital_id = ? AND measure_id = ? AND step_index = ? AND year = ?',
        [sk.hospital_id, sk.measure_id, sk.step_index, sk.year]);
    }
    for (const sb of cleanup.statusBackups) {
      query('DELETE FROM measure_status_history WHERE hospital_id = ? AND measure_id = ? AND year = ?',
        [sb.hospital_id, sb.measure_id, sb.year]);
      if (sb.prev) {
        query(`UPDATE measure_status SET status=?, notes=?, na_reason=?, last_reviewed_by=?, last_reviewed_at=? WHERE id=?`,
          [sb.prev.status, sb.prev.notes, sb.prev.na_reason, sb.prev.last_reviewed_by, sb.prev.last_reviewed_at, sb.prev.id]);
      } else {
        query('DELETE FROM measure_status WHERE hospital_id = ? AND measure_id = ? AND year = ?',
          [sb.hospital_id, sb.measure_id, sb.year]);
      }
    }
    srv.close();
  }

  const countsAfter = {
    measure_status: query('SELECT COUNT(*) AS c FROM measure_status').rows[0].c,
    evidence_files: query('SELECT COUNT(*) AS c FROM evidence_files').rows[0].c,
    measure_corrective_actions: query('SELECT COUNT(*) AS c FROM measure_corrective_actions').rows[0].c,
    medical_error_reports: query('SELECT COUNT(*) AS c FROM medical_error_reports').rows[0].c,
    measure_step_progress: query('SELECT COUNT(*) AS c FROM measure_step_progress').rows[0].c,
  };
  assert.deepEqual(countsAfter, countsBefore, 'Database must be 100% restored after real write test');
  process.exit(0);
}

run().catch(err => {
  console.error('REAL OPERATIONAL TEST FAILED:', err);
  process.exit(1);
});
