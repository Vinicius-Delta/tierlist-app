// Builds release/Tierlist-<version>-Setup.exe and release/Tierlist-<version>-portable.zip.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { version } = require('../package.json');

const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'out');
const APP_DIR = path.join(OUT_DIR, 'Tierlist-win32-x64');
const PORTABLE_DIR = path.join(OUT_DIR, 'portable', 'Tierlist');
const RELEASE_DIR = path.join(ROOT_DIR, 'release');
const PORTABLE_ZIP = path.join(RELEASE_DIR, `Tierlist-${version}-portable.zip`);
const USER_DATA_NAMES = /^(data|session|posters|gallery|library.*\.json|settings\.json)$/i;

function run(command, args, cwd = ROOT_DIR) {
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Command failed (${result.status}): ${command} ${args.join(' ')}`);
}

function runNodeScript(packageJsonPath, binRelPath, args) {
  const pkgDir = path.dirname(require.resolve(packageJsonPath, { paths: [ROOT_DIR] }));
  run(process.execPath, [path.join(pkgDir, binRelPath), ...args]);
}

function assertNoUserData(dir) {
  const found = fs.readdirSync(dir).filter((name) => USER_DATA_NAMES.test(name));
  if (found.length > 0) throw new Error(`User data found in ${dir}: ${found.join(', ')}. Nothing was packaged.`);
}

function main() {
  if (process.platform !== 'win32') throw new Error('Run this script on Windows.');
  // Stop instead of deleting: an old build folder may hold someone's lists.
  for (const dir of [APP_DIR, PORTABLE_DIR]) {
    if (fs.existsSync(dir)) assertNoUserData(dir);
  }
  fs.rmSync(path.dirname(PORTABLE_DIR), { recursive: true, force: true });
  fs.rmSync(path.join(ROOT_DIR, 'dist-electron'), { recursive: true, force: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  runNodeScript('vite/package.json', 'bin/vite.js', ['build']);
  runNodeScript('typescript/package.json', 'bin/tsc', ['-p', 'tsconfig.electron.json']);
  runNodeScript('@electron-forge/cli/package.json', 'dist/electron-forge.js', ['package']);
  assertNoUserData(APP_DIR);

  runNodeScript('electron-builder/package.json', 'cli.js', [
    '--win', 'nsis', '--x64', '--prepackaged', APP_DIR, '--publish', 'never',
  ]);

  fs.cpSync(APP_DIR, PORTABLE_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(PORTABLE_DIR, 'portable.txt'),
    'Keep this file next to Tierlist.exe. It makes Tierlist save your lists in the "data" folder here.\r\n'
  );
  assertNoUserData(PORTABLE_DIR);
  fs.rmSync(PORTABLE_ZIP, { force: true });
  const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
  run(tar, ['-a', '-c', '-f', PORTABLE_ZIP, 'Tierlist'], path.dirname(PORTABLE_DIR));

  console.log(`\nReady in ${RELEASE_DIR}:`);
  for (const name of fs.readdirSync(RELEASE_DIR).filter((n) => /\.(exe|zip)$/.test(n))) console.log(`  ${name}`);
}

try {
  main();
} catch (err) {
  console.error(`\n[package-windows] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
