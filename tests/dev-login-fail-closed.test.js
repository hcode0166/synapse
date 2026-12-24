/** Regression: passwordless dev login (/auth/dev-users, /auth/dev-login)
 * was gated only on NODE_ENV=production, so on a host where NODE_ENV is
 * unset (e.g. shared hosting after migration) anyone could log in as any
 * role without a password (deep-test defect «ورود بدون رمز»). It is now
 * fail-closed: explicit ENABLE_DEV_LOGIN=1 opt-in, never in production,
 * DISABLE_DEV_LOGIN=1 still wins. Tile role-login is untouched (owner's
 * documented choice). */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '..', 'src/routes/auth.js'), 'utf8');

function loadGate(env, isProduction) {
  const m = src.match(/function devLoginEnabled\(\) \{[\s\S]*?\n\}/);
  assert.ok(m, 'devLoginEnabled helper exists');
  const process = { env };
  const config = { isProduction };
  return eval(`(${m[0].replace('function devLoginEnabled', 'function')})`)();
}

describe('dev login fail-closed', () => {
  it('closed by default when NODE_ENV unset (shared-hosting case)', () => {
    assert.equal(loadGate({}, false), false);
  });
  it('closed in development without explicit opt-in', () => {
    assert.equal(loadGate({ NODE_ENV: 'development' }, false), false);
  });
  it('open only with ENABLE_DEV_LOGIN=1 outside production', () => {
    assert.equal(loadGate({ ENABLE_DEV_LOGIN: '1' }, false), true);
  });
  it('never open in production, even with opt-in', () => {
    assert.equal(loadGate({ ENABLE_DEV_LOGIN: '1' }, true), false);
  });
  it('DISABLE_DEV_LOGIN=1 wins over opt-in', () => {
    assert.equal(loadGate({ ENABLE_DEV_LOGIN: '1', DISABLE_DEV_LOGIN: '1' }, false), false);
  });
  it('both dev routes use the gate and answer 404 when closed', () => {
    const gates = src.match(/if \(!devLoginEnabled\(\)\) return res\.status\(404\)\.end\(\);/g) || [];
    assert.equal(gates.length, 2);
  });
});
