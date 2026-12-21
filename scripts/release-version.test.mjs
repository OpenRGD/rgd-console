import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('Console package and reported API versions stay coherent across Rust, Web and Doctor', () => {
  const webPackage = JSON.parse(file('apps/web/package.json'));
  const cargoPackage = file('services/api/Cargo.toml');
  const cargoVersion = cargoPackage.match(/^version = "([^"]+)"$/m)?.[1];
  assert.ok(cargoVersion, 'Cargo package version is missing');
  assert.equal(webPackage.version, cargoVersion, 'Rust and Web package versions diverged');

  const routes = file('services/api/src/routes.rs');
  const versionFields = routes.match(/"console_version"\s*:\s*env!\("CARGO_PKG_VERSION"\)/g) ?? [];
  assert.equal(versionFields.length, 2, 'status and installation diagnostics must share Cargo version');

  const doctor = file('scripts/doctor.py');
  assert.ok(doctor.includes("assert diag['console_version'] == status['console_version']"));

  // Package/API version is retained until explicit release qualification.
  assert.equal(webPackage.version, '0.4.3');
});

test('Development identity is explicit and shared by Workspace and Robot Live', () => {
  const version = file('apps/web/src/lib/console-version.ts');
  assert.match(version, /CONSOLE_DEVELOPMENT_VERSION = 'v0\.5-dev';/);
  const shell = file('apps/web/src/components/console-shell.tsx');
  const live = file('apps/web/src/components/robot-live.tsx');
  assert.ok(shell.includes('Console / {CONSOLE_DEVELOPMENT_VERSION}'));
  assert.ok(live.includes('LIVE / {CONSOLE_DEVELOPMENT_VERSION}'));
  assert.doesNotMatch(shell, /FOUNDATION v0\.4C|Console \/ v0\.4C/);
  assert.match(file('README.md'), /Latest published release.*v0\.4\.3/);
});
