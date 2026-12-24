/* نگهبان کامل‌بودن فهرست مجوزها: permission_codes.list در
 * ROLES_AND_PERMISSIONS.json خودش را «لیست کامل مجوزهای اتمی سیستم» معرفی
 * می‌کند، ولی فقط ۳۷ کد داشت درحالی‌که نقش‌ها ۱۰۵ کد به کار می‌بردند و
 * کد منبع هم کدهایی را چک می‌کند که در هیچ نقشی نیستند. هر مصرف‌کننده‌ای
 * که به این فهرست تکیه کند (اعتبارسنجی سید، صفحه مدیریت نقش‌ها) کدهای
 * واقعی را نامعتبر می‌دید. این تست هر دو منبع را با فهرست تطبیق می‌دهد.
 * اجرا: node --test tests/permission-codes-complete.test.js */
const fs = require('fs');
const path = require('path');
const { test } = require('node:test');
const assert = require('node:assert/strict');

const ROOT = path.join(__dirname, '..');
const data = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'database', 'ROLES_AND_PERMISSIONS.json'), 'utf8'));
const list = data.permission_codes.list;

test('فهرست مجوزها تکراری ندارد', () => {
  assert.equal(new Set(list).size, list.length);
});

test('هر مجوز استفاده‌شده در نقش‌ها در فهرست کامل هست', () => {
  const have = new Set(list);
  const missing = [];
  for (const [role, def] of Object.entries(data.roles)) {
    for (const perm of def.permissions || []) {
      if (!have.has(perm)) missing.push(`${role}:${perm}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('هر مجوز چک‌شده در کد منبع در فهرست کامل هست', () => {
  const have = new Set(list);
  const missing = new Set();
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.js')) {
        const src = fs.readFileSync(p, 'utf8');
        for (const m of src.matchAll(/(?:requirePermission|hasPermission|checkPermission)\('([a-z_]+)'/g)) {
          if (!have.has(m[1])) missing.add(m[1]);
        }
      }
    }
  };
  walk(path.join(ROOT, 'src'));
  assert.deepEqual([...missing].sort(), []);
});
