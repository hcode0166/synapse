/** Regression: light theme is the calm default the owner asked for, but
 * entry/super reported it disabled when the settings row was missing,
 * the fresh-install seed created it as '0', and super PUT used UPDATE
 * only — silently no-op when a settings row had never been seeded. */
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

describe('light theme policy + platform settings upsert', () => {
  it('missing light_theme_enabled row defaults to enabled everywhere', () => {
    assert.match(read('src/routes/entry.js'), /light_theme_enabled: row \? row\.value === '1' : true/);
    assert.match(read('src/routes/super.js'), /light_theme_enabled: lt \? lt\.value === '1' : true/);
    assert.match(read('database/seed-platform-settings.js'), /set\('light_theme_enabled', '1'\)/);
  });

  it('super settings PUT upserts instead of silently updating zero rows', () => {
    const src = read('src/routes/super.js');
    for (const key of ['require_password', 'profile_fields_enabled', 'light_theme_enabled']) {
      assert.match(src, new RegExp(`INSERT OR REPLACE INTO platform_settings \\(key, value\\) VALUES \\(\\?, \\?\\)', \\['${key}'`));
    }
    assert.doesNotMatch(src, /UPDATE platform_settings SET value/);
  });

  it('frontend initial theme stays light by default', () => {
    assert.match(read('public/index.html'), /initTheme=\(s\.theme==='dark'\|\|s\.theme==='light'\)\?s\.theme:'light'/);
  });
});
