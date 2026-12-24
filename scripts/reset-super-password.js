#!/usr/bin/env node
/**
 * بازنشانی امن رمز سوپرادمین از خط فرمان (روی خود سرور).
 *   SUPER_ADMIN_NEW_PASSWORD='…' npm run reset-super-password
 *   SUPER_ADMIN_USERNAME=superadmin (اختیاری؛ پیش‌فرض superadmin)
 * رمز در خروجی چاپ نمی‌شود. حداقل ۱۲ نویسه و نباید یکی از رمزهای پیش‌فرض عمومی باشد.
 */
'use strict';
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { db } = require('../src/config/database-sqlite');
const { isPublicDefaultPassword } = require('../src/services/login-policy');

const username = process.env.SUPER_ADMIN_USERNAME || 'superadmin';
const pw = process.env.SUPER_ADMIN_NEW_PASSWORD || '';
if (pw.length < 12) { console.error('SUPER_ADMIN_NEW_PASSWORD باید حداقل ۱۲ نویسه باشد.'); process.exit(1); }
if (isPublicDefaultPassword(pw)) { console.error('این رمز یکی از رمزهای پیش‌فرض عمومی است.'); process.exit(1); }
const row = db.prepare('SELECT id FROM super_admins WHERE username = ?').get(username);
if (!row) { console.error('حساب سوپرادمین یافت نشد.'); process.exit(1); }
const cols = db.prepare("PRAGMA table_info('super_admins')").all().map(c => c.name);
const hash = bcrypt.hashSync(pw, 12);
if (cols.includes('failed_login_attempts') && cols.includes('locked_until')) {
  db.prepare('UPDATE super_admins SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL WHERE id = ?').run(hash, row.id);
} else {
  db.prepare('UPDATE super_admins SET password_hash = ? WHERE id = ?').run(hash, row.id);
}
console.log(`رمز سوپرادمین «${username}» بازنشانی شد.`);
process.exit(0);
