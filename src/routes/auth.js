/**
 * Auth Routes - SQLite compatible
 */
const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query } = require('../config/database-sqlite');
const config = require('../config/app');
const { authRequired, authOptional, superAdminRequired } = require('../middleware/auth');
const { logAction } = require('../middleware/audit');
const { uuid } = require('../utils/db');
const { body, validationResult } = require('express-validator');

// بخش‌هایی که این کاربر سرپرستار/جانشینِ آن‌هاست — reference-based، نه permission
// (نگاه کنید به src/routes/api.js: headNurseWardsOf / database/seed-head-nurse.js)
function headNurseWards(userId) {
  try {
    return query(`SELECT id, title FROM nursing_wards
      WHERE head_nurse_id = ? OR deputy1_id = ? OR deputy2_id = ?`, [userId, userId, userId]).rows;
  } catch (e) { return []; } // جدول ممکن است هنوز seed نشده باشد
}

// آیا این کاربر رئیس حوزه‌ی «پشتیبانی» است — reference-based، مثل headNurseWards بالا
// (نگاه کنید به src/routes/api.js: GET/PUT /org-divisions، database/seed-org-divisions.js)
function isSupportDivisionHead(userId) {
  try {
    const r = query(`SELECT 1 FROM org_divisions WHERE code = 'support' AND head_user_id = ?`, [userId]).rows;
    return r.length > 0;
  } catch (e) { return false; } // جدول ممکن است هنوز seed نشده باشد
}

// آیا این کاربر رئیس حوزه‌ی «مدیریت» است — همان الگوی isSupportDivisionHead
// (نگاه کنید به src/routes/api.js: GET/PUT /management/positions، database/seed-management-hierarchy.js)
function isManagementDivisionHead(userId) {
  try {
    const r = query(`SELECT 1 FROM org_divisions WHERE code = 'management' AND head_user_id = ?`, [userId]).rows;
    return r.length > 0;
  } catch (e) { return false; }
}

const loginPolicy = require('../services/login-policy');
const DUMMY_BCRYPT_HASH = bcrypt.hashSync('synapse_timing_guard_constant_v1', config.bcrypt.rounds || 12);

function ensureSuperAdminLockCols() {
  try {
    const cols = query('PRAGMA table_info(super_admins)').rows.map(c => c.name);
    if (cols.length && !cols.includes('failed_login_attempts')) {
      query('ALTER TABLE super_admins ADD COLUMN failed_login_attempts INTEGER DEFAULT 0');
    }
    if (cols.length && !cols.includes('locked_until')) {
      query('ALTER TABLE super_admins ADD COLUMN locked_until TEXT');
    }
  } catch (e) { /* non-fatal */ }
}

router.post('/login', [
  body('username').trim().notEmpty(),
  body('password').notEmpty(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'نام کاربری و رمز عبور الزامی است' });

  const { username, password } = req.body;
  try {
    const result = query(
      `SELECT u.id, u.hospital_id, u.full_name, u.username, u.password_hash, u.is_active,
              u.failed_login_attempts, u.locked_until, u.role_id,
              r.code as role_code, r.title_fa as role_title, r.permissions
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.username = ?`,
      [username]
    );

    if (result.rows.length === 0) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است' });
    }
    const user = result.rows[0];

    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const remaining = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return res.status(429).json({ error: `حساب قفل است. ${remaining} دقیقه` });
    }

    // حساب بدون رمز (password_hash خالی) قبلاً bcrypt.compare(…, null) را می‌شکست و ۵۰۰ می‌داد
    const passwordMatch = user.password_hash
      ? await bcrypt.compare(String(password), user.password_hash)
      : (await bcrypt.compare(String(password), DUMMY_BCRYPT_HASH), false);
    if (!passwordMatch) {
      const newAttempts = (user.failed_login_attempts || 0) + 1;
      const shouldLock = newAttempts >= 5;
      query('UPDATE users SET failed_login_attempts = ?, locked_until = ? WHERE id = ?',
        [newAttempts, shouldLock ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null, user.id]);
      // ثبت تلاش ناموفق در audit_log همین بیمارستان — برای پنل سوپرادمین (لاگ فعالیت کراس‌بیمارستان)
      await logAction({ hospitalId: user.hospital_id, userId: user.id, action: 'user_login_failed', ipAddress: req.ip });
      // پیام یکسان با حالت «کاربر یافت نشد» تا از کشف نام‌کاربری معتبر توسط مهاجم جلوگیری شود
      return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است' });
    }

    // وضعیت حساب/مرکز فقط پس از رمز درست افشا می‌شود (جلوگیری از کشف حساب‌های غیرفعال)
    if (!user.is_active) return res.status(403).json({ error: 'حساب غیرفعال است' });
    const hospital = query('SELECT is_active FROM hospitals WHERE id = ?', [user.hospital_id]).rows[0];
    if (!hospital || Number(hospital.is_active) !== 1) {
      return res.status(403).json({ error: 'این مرکز غیرفعال است' });
    }
    if (loginPolicy.rejectPublicDefaultInProduction(String(password))) {
      await logAction({ hospitalId: user.hospital_id, userId: user.id, action: 'user_login_default_password_blocked', ipAddress: req.ip });
      return res.status(403).json({ error: loginPolicy.DEFAULT_PASSWORD_BLOCKED_MESSAGE });
    }

    query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
      [new Date().toISOString(), user.id]);

    // توکن فقط شناسه هویتی + jti یکتا را حمل می‌کند تا خروج و ورود مجدد در یک ثانیه با بلاک‌لیست برخورد نکند.
    const token = jwt.sign({ id: user.id }, config.jwt.secret, { expiresIn: config.jwt.expiresIn, jwtid: uuid() });

    const _https = !!(req.secure || (req.headers && req.headers['x-forwarded-proto'] === 'https'));
    res.cookie(config.jwt.cookieName, token, {
      httpOnly: true, secure: config.isProduction ? _https : false, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000,
    });

    await logAction({ hospitalId: user.hospital_id, userId: user.id, action: 'user_login', ipAddress: req.ip });

    const normalizedUser = {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      role_code: user.role_code,
      role_title: user.role_title,
      hospital_id: user.hospital_id,
      permissions: typeof user.permissions === 'string' ? JSON.parse(user.permissions) : user.permissions,
    };
    res.json({ user: buildUserPayload(normalizedUser, null) });
  } catch (err) {
    console.error('[Auth] Login error:', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

// ===== ورود سوپرادمین پلتفرم (مدیریت بیمارستان‌ها، مستقل از هر hospital_id) =====
router.post('/super-login', [
  body('username').trim().notEmpty(), body('password').notEmpty(),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'نام کاربری و رمز عبور الزامی است' });
  try {
    ensureSuperAdminLockCols();
    const row = query('SELECT id, full_name, username, password_hash, is_active, failed_login_attempts, locked_until FROM super_admins WHERE username = ?',
      [req.body.username]).rows[0];
    if (!row) {
      await bcrypt.compare(req.body.password, DUMMY_BCRYPT_HASH);
      return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است' });
    }
    if (row.locked_until && new Date(row.locked_until) > new Date()) {
      const remaining = Math.ceil((new Date(row.locked_until) - new Date()) / 60000);
      return res.status(429).json({ error: `حساب قفل است. ${remaining} دقیقه` });
    }
    const match = row.password_hash
      ? await bcrypt.compare(String(req.body.password), row.password_hash)
      : (await bcrypt.compare(String(req.body.password), DUMMY_BCRYPT_HASH), false);
    if (!match) {
      const newAttempts = (row.failed_login_attempts || 0) + 1;
      const shouldLock = newAttempts >= 5;
      query('UPDATE super_admins SET failed_login_attempts = ?, locked_until = ? WHERE id = ?',
        [newAttempts, shouldLock ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null, row.id]);
      await logAction({ hospitalId: null, userId: row.id, action: 'super_login_failed', ipAddress: req.ip });
      return res.status(401).json({ error: 'نام کاربری یا رمز عبور اشتباه است' });
    }

    if (!row.is_active) return res.status(403).json({ error: 'حساب غیرفعال است' });
    if (loginPolicy.rejectPublicDefaultInProduction(String(req.body.password))) {
      await logAction({ hospitalId: null, userId: row.id, action: 'super_login_default_password_blocked', ipAddress: req.ip });
      return res.status(403).json({ error: loginPolicy.DEFAULT_PASSWORD_BLOCKED_MESSAGE + ' (npm run reset-super-password)' });
    }
    query('UPDATE super_admins SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', [new Date().toISOString(), row.id]);
    const token = jwt.sign({ id: row.id, type: 'super_admin' }, config.jwt.secret, { expiresIn: config.jwt.expiresIn, jwtid: uuid() });
    const _shttps = !!(req.secure || (req.headers && req.headers['x-forwarded-proto'] === 'https'));
    res.cookie(config.jwt.superCookieName, token, {
      httpOnly: true, secure: config.isProduction ? _shttps : false, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000,
    });
    res.json({ superAdmin: { id: row.id, full_name: row.full_name, username: row.username } });
  } catch (err) {
    console.error('[Auth] Super-login error:', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.post('/super-logout', (req, res) => {
  try {
    const t = req.cookies?.[config.jwt.superCookieName] ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    if (t) require('../services/jwt-blocklist').add(t);
  } catch (e) { /* logout نباید به‌خاطر بلاک‌لیست ۵۰۰ بدهد */ }
  res.clearCookie(config.jwt.superCookieName);
  res.json({ message: 'خروج موفقیت‌آمیز' });
});

router.get('/super-me', superAdminRequired, (req, res) => {
  res.json({ superAdmin: req.superAdmin });
});

// ===== ورود سریع بدون رمز (فقط توسعه) =====
// فقط برای تست محلی. پیش‌فرض بسته است (fail-closed): گیت قبلی فقط
// NODE_ENV=production را می‌بست، پس روی هاستی که NODE_ENV تنظیم نشده
// (مثلاً هاست اشتراکی بعد از کوچ) ورود بدون رمز برای همه باز می‌ماند.
// حالا فقط با opt-in صریح ENABLE_DEV_LOGIN=1 و هرگز در production باز است؛
// DISABLE_DEV_LOGIN=1 همچنان بر همه‌چیز مقدم است.
function devLoginEnabled() {
  return process.env.ENABLE_DEV_LOGIN === '1'
    && process.env.DISABLE_DEV_LOGIN !== '1'
    && !config.isProduction;
}
router.get('/dev-users', (req, res) => {
  if (!devLoginEnabled()) return res.status(404).end();
  try {
    const result = query(
      `SELECT u.username, u.full_name, r.code as role_code, r.title_fa as role_title,
              u.hospital_id, h.name as hospital_name
       FROM users u JOIN roles r ON u.role_id = r.id JOIN hospitals h ON u.hospital_id = h.id
       WHERE u.is_active = 1 ORDER BY h.name, r.title_fa`
    );
    res.json({ users: result.rows });
  } catch (err) {
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.post('/dev-login', [body('username').trim().notEmpty()], async (req, res) => {
  if (!devLoginEnabled()) return res.status(404).end();
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'نام کاربری الزامی است' });
  try {
    const result = query(
      `SELECT u.id, u.hospital_id, u.full_name, u.username, u.is_active, u.role_id,
              r.code as role_code, r.title_fa as role_title, r.permissions
       FROM users u JOIN roles r ON u.role_id = r.id WHERE u.username = ?`,
      [req.body.username]
    );
    if (result.rows.length === 0) return res.status(401).json({ error: 'کاربر یافت نشد' });
    const user = result.rows[0];
    if (!user.is_active) return res.status(403).json({ error: 'حساب غیرفعال است' });

    query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
      [new Date().toISOString(), user.id]);
    const token = jwt.sign({ id: user.id }, config.jwt.secret, { expiresIn: config.jwt.expiresIn, jwtid: uuid() });
    const _dhttps = !!(req.secure || (req.headers && req.headers['x-forwarded-proto'] === 'https'));
    res.cookie(config.jwt.cookieName, token, {
      httpOnly: true, secure: config.isProduction ? _dhttps : false, sameSite: 'lax', maxAge: 8 * 60 * 60 * 1000,
    });
    await logAction({ hospitalId: user.hospital_id, userId: user.id, action: 'user_login_dev', ipAddress: req.ip });

    const normalizedUser = {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      role_code: user.role_code,
      role_title: user.role_title,
      hospital_id: user.hospital_id,
      permissions: typeof user.permissions === 'string' ? JSON.parse(user.permissions) : user.permissions,
    };
    res.json({ user: buildUserPayload(normalizedUser, null) });
  } catch (err) {
    console.error('[Auth] Dev-login error:', err);
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.post('/logout', (req, res) => {
  try {
    const t = req.cookies?.[config.jwt.cookieName] ||
      (req.headers.authorization?.startsWith('Bearer ') ? req.headers.authorization.slice(7) : null);
    if (t) require('../services/jwt-blocklist').add(t);
  } catch (e) { /* logout نباید به‌خاطر بلاک‌لیست ۵۰۰ بدهد */ }
  res.clearCookie(config.jwt.cookieName);
  res.json({ message: 'خروج موفقیت‌آمیز' });
});

function profileFieldsOf(userId) {
  const row = query('SELECT gender, title_prefix, avatar_file, bio, contact_method FROM users WHERE id = ?', [userId]).rows[0];
  return row || { gender: null, title_prefix: null, avatar_file: null, bio: null, contact_method: null };
}
function profileFieldsEnabled() {
  try {
    const row = query('SELECT value FROM platform_settings WHERE key = ?', ['profile_fields_enabled']).rows[0];
    return row ? row.value === '1' : true;
  } catch (e) { return true; }
}

function buildUserPayload(u, previewAdmin) {
  let hospitalName = null, hospitalHasLogo = false;
  try {
    const h = query('SELECT name, logo_url FROM hospitals WHERE id = ?', [u.hospital_id]).rows[0];
    hospitalName = h?.name || null;
    hospitalHasLogo = !!(h && h.logo_url);
  } catch (e) { /* non-fatal */ }
  return {
    id: u.id, full_name: u.full_name, username: u.username,
    role_code: u.role_code, role_title: u.role_title,
    hospital_id: u.hospital_id, hospital_name: hospitalName,
    hospital_has_logo: hospitalHasLogo,
    permissions: u.permissions,
    head_nurse_wards: headNurseWards(u.id),
    is_support_division_head: isSupportDivisionHead(u.id),
    is_management_division_head: isManagementDivisionHead(u.id),
    preview: previewAdmin ? { real_admin_name: previewAdmin.full_name } : null,
    ...profileFieldsOf(u.id),
    profile_fields_enabled: profileFieldsEnabled(),
  };
}

function userPayload(req) {
  return buildUserPayload(req.user, req.previewAdmin);
}

router.get('/me', authRequired, (req, res) => {
  res.json({ user: userPayload(req) });
});

router.get('/session', authOptional, (req, res) => {
  if (!req.user) return res.json({ authenticated: false });
  res.json({ authenticated: true, user: userPayload(req) });
});

router.post('/change-password', authRequired, [
  body('current_password').notEmpty(),
  body('new_password').isLength({ min: 8 }),
], async (req, res) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) return res.status(400).json({ error: 'رمز جدید حداقل ۸ کاراکتر' });
  const { current_password, new_password } = req.body;
  try {
    const result = query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'کاربر یافت نشد' });
    const match = await bcrypt.compare(current_password, result.rows[0].password_hash);
    if (!match) return res.status(400).json({ error: 'رمز فعلی اشتباه است' });
    const newHash = await bcrypt.hash(new_password, config.bcrypt.rounds);
    query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, req.user.id]);
    res.json({ message: 'رمز تغییر یافت' });
  } catch (err) {
    res.status(500).json({ error: 'خطای سرور' });
  }
});

router.buildUserPayload = buildUserPayload;
module.exports = router;
