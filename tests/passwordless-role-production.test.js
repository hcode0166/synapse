/**
 * passwordless-role-production.test.js
 * دستور مالک ۲۰۲۶-۱۲-۲۵: ورود کاربران/سمت‌ها اصلاً رمز ندارد (کارفرما هر لحظه
 * هر سمت را با کلیک باز کند)؛ فقط پنل دولوپر/سوپرادمین رمز دارد.
 * این تست سرور را در حالت production روی کپی دیتابیس بالا می‌آورد و ثابت می‌کند:
 *  - حتی با require_password=1 ذخیره‌شده، ورود کاشی‌ای سمت‌ها بدون رمز ۲۰۰ است
 *  - مدیر پرستاری و مدیر بهبود کیفیت بدون رمز وارد می‌شوند
 *  - پنل دولوپر بدون رمز ۴۰۰ و با رمز اشتباه ۴۰۱ می‌گیرد
 *  - پاسخ‌های عمومی هیچ credentialای نشان نمی‌دهند
 */
'use strict';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const Database = require('better-sqlite3');

const PORT = 3217;
const BASE = `http://127.0.0.1:${PORT}`;
let child, tmpDir, nursing, quality, hospitalId, superUsername;

async function waitUp() {
  for (let i = 0; i < 90; i++) {
    try {
      const r = await fetch(`${BASE}/api/entry/require-password`);
      if (r.status === 200) return;
    } catch (e) { /* هنوز بالا نیامده */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('production test server did not start');
}

describe('ورود بدون رمز سمت‌ها در production + رمز فقط برای پنل دولوپر', () => {
  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'synapse-test-prod-'));
    fs.mkdirSync(path.join(tmpDir, 'database'), { recursive: true });
    const srcDb = path.join(__dirname, '..', 'database', 'hospital.db');
    const dstDb = path.join(tmpDir, 'database', 'hospital.db');
    fs.copyFileSync(srcDb, dstDb);
    const db = new Database(dstDb);
    // عمداً require_password را روشن می‌گذاریم تا ثابت شود دیگر اثری ندارد
    db.prepare("INSERT OR REPLACE INTO platform_settings (key, value) VALUES ('require_password', '1')").run();
    const pick = (code) => db.prepare(
      `SELECT u.id, u.hospital_id FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.code = ? AND u.is_active = 1 LIMIT 1`).get(code);
    nursing = pick('nursing_director');
    quality = pick('quality_control_manager');
    hospitalId = nursing.hospital_id;
    const sup = db.prepare('SELECT username FROM super_admins WHERE is_active = 1 LIMIT 1').get();
    superUsername = sup && sup.username;
    db.prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id IN (?, ?)').run(nursing.id, quality.id);
    const superCols = db.prepare('PRAGMA table_info(super_admins)').all().map(c => c.name);
    if (superUsername && superCols.includes('failed_login_attempts')) {
      db.prepare('UPDATE super_admins SET failed_login_attempts = 0, locked_until = NULL WHERE username = ?').run(superUsername);
    }
    db.close();
    assert.ok(nursing && quality && superUsername, 'کاربران تست و سوپرادمین باید در دیتابیس باشند');

    child = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'app.js')], {
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(PORT),
        DATA_DIR: tmpDir,
        JWT_SECRET: 'test-only-production-secret-0123456789abcdef',
        ALLOW_PASSWORDLESS_ROLE_LOGIN: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', () => {});
    child.stderr.on('data', () => {});
    await waitUp();
  });

  after(() => {
    if (child) child.kill('SIGTERM');
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('require-password در production false است، حتی با تنظیم ذخیره‌شده روشن', async () => {
    const r = await fetch(`${BASE}/api/entry/require-password`);
    assert.equal(r.status, 200);
    const data = await r.json();
    assert.equal(data.require_password, false);
  });

  it('مدیر پرستاری و مدیر بهبود کیفیت بدون رمز وارد می‌شوند', async () => {
    for (const [user, code] of [[nursing, 'nursing_director'], [quality, 'quality_control_manager']]) {
      const r = await fetch(`${BASE}/api/entry/role-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: user.id }),
      });
      assert.equal(r.status, 200, `role-login ${code}`);
      const data = await r.json();
      assert.equal(data.user.role_code, code);
      const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [])
        .map(c => c.split(';')[0]).join('; ');
      const me = await fetch(`${BASE}/api/auth/me`, { headers: { cookie } });
      assert.equal(me.status, 200);
      assert.equal((await me.json()).user.role_code, code);
    }
  });

  it('پنل دولوپر بدون رمز و با رمز اشتباه رد می‌شود', async () => {
    const noPw = await fetch(`${BASE}/api/auth/super-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: superUsername, password: '' }),
    });
    assert.equal(noPw.status, 400);
    const wrong = await fetch(`${BASE}/api/auth/super-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: superUsername, password: 'WrongPassword123!' }),
    });
    assert.equal(wrong.status, 401);
  });

  it('پاسخ‌های عمومی هیچ credentialای نشان نمی‌دهند', async () => {
    const rolesRes = await fetch(`${BASE}/api/entry/hospital/${hospitalId}/roles`);
    assert.equal(rolesRes.status, 200);
    const rolesText = await rolesRes.text();
    assert.ok(!rolesText.includes('password_hash') && !rolesText.includes('"password":'), 'roles response must not contain password fields');
    assert.ok(!rolesText.includes('username'), 'roles response must not contain usernames');
    const home = await fetch(`${BASE}/`);
    const homeText = await home.text();
    assert.ok(!homeText.includes('password_hash'));
  });
});
