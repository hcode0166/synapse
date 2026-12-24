/** Regression: base-path hardcoded '/synapse' even on root deploys, so
 * /api/server-time was rewritten to /synapse/api/server-time and returned
 * SPA HTML (JSON parse error) and the first root request failed.
 * Base must be detected from the actual mount path. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public/js/base-path.js'), 'utf8');

function load(pathname) {
  const fetched = [];
  const sandbox = {
    location: { pathname, origin: 'https://example.test' },
    navigator: {},
    document: { documentElement: null, addEventListener() {} },
    Element: { prototype: { setAttribute() {} } },
    MutationObserver: undefined,
    Request: undefined,
    XMLHttpRequest: undefined,
    console,
  };
  sandbox.window = sandbox;
  sandbox.fetch = (input) => { fetched.push(input); return Promise.resolve({ ok: true }); };
  sandbox.history = {};
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  return { sandbox, fetched };
}

describe('base-path mount detection', () => {
  it('root deploy: no prefix is added to API or asset paths', async () => {
    const { sandbox, fetched } = load('/');
    assert.equal(sandbox.__SYNAPSE_BASE__, '');
    assert.equal(sandbox.__synUrl('/api/server-time'), '/api/server-time');
    assert.equal(sandbox.__synUrl('/'), '/');
    await sandbox.fetch('/api/server-time');
    assert.deepEqual(fetched, ['/api/server-time']);
  });

  it('subpath deploy: /synapse prefix still applied exactly once', async () => {
    const { sandbox, fetched } = load('/synapse/');
    assert.equal(sandbox.__SYNAPSE_BASE__, '/synapse');
    assert.equal(sandbox.__synUrl('/api/server-time'), '/synapse/api/server-time');
    assert.equal(sandbox.__synUrl('/synapse/api/server-time'), '/synapse/api/server-time');
    await sandbox.fetch('/api/server-time');
    assert.deepEqual(fetched, ['/synapse/api/server-time']);
  });

  it('server-time sync rejects non-JSON instead of a raw parse error', () => {
    const src = fs.readFileSync(
      path.join(__dirname, '..', 'public/js/core/02-visual-theme.js'), 'utf8');
    assert.match(src, /content-type/);
    assert.match(src, /application\/json/);
    assert.match(src, /پاسخ ساعت سرور JSON نیست/);
  });
});
