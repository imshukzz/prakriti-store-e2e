/**
 * Starts the storefront for the tests, wired to the fake WordPress. Playwright runs this as its second web
 * server.
 *
 * Locally it never builds inside your storefront folder: it copies STOREFRONT_DIR into .storefront/
 * (without node_modules, .next or any .env file), installs its packages there, and builds there. Each step
 * runs only when needed: the copy when a source file changed (a hash of every file), `npm ci` when
 * package.json or package-lock.json changed, the build when either of those or the build-time settings
 * changed. With STOREFRONT_IN_PLACE=1, a storefront checkout that belongs to the run (a CI job, for example)
 * is built where it is.
 *
 * The fake WordPress's host name resolves only inside the storefront's process, through a preload
 * (support/resolve-mock-host.cjs), so no hosts-file entry is needed.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';
import {
  BFF_SECRET,
  CLIENT_IP_HEADER,
  MOCK_HOST,
  MOCK_URL,
  REVALIDATE_SECRET,
  STOREFRONT_DIR,
  STOREFRONT_PORT,
  STOREFRONT_URL,
} from '../support/env.ts';

const ROOT = join(import.meta.dirname, '..');
const IN_PLACE = process.env.STOREFRONT_IN_PLACE === '1';
const APP = IN_PLACE ? STOREFRONT_DIR : join(ROOT, '.storefront');
const STAMP = join(ROOT, '.cache', 'storefront-build.json');
const PRELOAD = join(ROOT, 'support', 'resolve-mock-host.cjs').replace(/\\/g, '/');

const env: NodeJS.ProcessEnv = {
  ...process.env,
  WP_BASE_URL: MOCK_URL,
  MOCK_WP_HOST: MOCK_HOST,
  PRAKRITI_BFF_SECRET: BFF_SECRET,
  REVALIDATE_SECRET,
  SITE_URL: STOREFRONT_URL,
  TRUSTED_IP_HEADER: CLIENT_IP_HEADER,
  // next/image refuses private-IP hosts unless this is set and the host ends in ".local" (next.config.mjs).
  ALLOW_LOCAL_IMAGES: MOCK_HOST.endsWith('.local') ? '1' : '',
  // Never staging or pre-launch behaviour, whatever the shell has set.
  STAGING: '',
  STAGING_PASSWORD: '',
  PRELAUNCH: '',
  CANONICAL_HOST: '',
  NEXT_TELEMETRY_DISABLED: '1',
};

if (!existsSync(join(STOREFRONT_DIR, 'package.json'))) {
  console.error(`[storefront] No storefront at ${STOREFRONT_DIR}. Set STOREFRONT_DIR.`);
  process.exit(1);
}

/* ---------- What the build depends on ---------- */

const SKIP_DIRS = new Set(['node_modules', '.next', 'test-results', 'playwright-report', 'coverage']);
// next-env.d.ts is rewritten by `next build` itself, so it must not count as a source change.
const skipped = (name: string) =>
  SKIP_DIRS.has(name) || name.startsWith('.env') || name.endsWith('.tsbuildinfo') || name === 'next-env.d.ts';

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skipped(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(path));
    else if (entry.isFile()) out.push(path);
  }
  return out.sort();
}

const sha = (...parts: (string | Buffer)[]) => {
  const hash = createHash('sha256');
  for (const part of parts) hash.update(part).update('\0');
  return hash.digest('hex');
};

const files = sourceFiles(STOREFRONT_DIR);
const sourceHash = sha(
  ...files.flatMap((f) => [relative(STOREFRONT_DIR, f).replace(/\\/g, '/'), readFileSync(f)]),
);
const depsHash = sha(
  readFileSync(join(STOREFRONT_DIR, 'package.json')),
  readFileSync(join(STOREFRONT_DIR, 'package-lock.json')),
);
const envHash = sha(`${env.WP_BASE_URL}|${env.ALLOW_LOCAL_IMAGES}|${env.SITE_URL}`);

type Stamp = { sourceHash: string; depsHash: string; envHash: string; buildId: string };
const stamp: Partial<Stamp> = existsSync(STAMP) ? (JSON.parse(readFileSync(STAMP, 'utf8')) as Stamp) : {};
const buildIdFile = join(APP, '.next', 'BUILD_ID');

function run(command: string, args: string[], label: string, runEnv: NodeJS.ProcessEnv): void {
  console.log(`[storefront] ${label}`);
  const result = spawnSync(command, args, {
    cwd: APP,
    env: runEnv,
    stdio: 'inherit',
    // npm is npm.cmd on Windows, which needs a shell.
    shell: command === 'npm' && process.platform === 'win32',
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

// npm ci must install the dev packages the build needs, so never with NODE_ENV=production.
const installEnv: NodeJS.ProcessEnv = { ...env };
delete installEnv.NODE_ENV;

/* ---------- Copy ---------- */

if (!IN_PLACE && (stamp.sourceHash !== sourceHash || !existsSync(join(APP, 'package.json')))) {
  console.log(`[storefront] copying ${files.length} files from ${STOREFRONT_DIR}`);
  mkdirSync(APP, { recursive: true });
  // Start clean, but keep the installed packages: npm ci below replaces them when the lock file changed.
  for (const entry of readdirSync(APP)) {
    if (entry !== 'node_modules') rmSync(join(APP, entry), { recursive: true, force: true });
  }
  for (const file of files) {
    const target = join(APP, relative(STOREFRONT_DIR, file));
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target);
  }
}

/* ---------- Packages ---------- */

const nextBin = join(APP, 'node_modules', 'next', 'dist', 'bin', 'next');
if (!existsSync(nextBin) || (!IN_PLACE && stamp.depsHash !== depsHash)) {
  run('npm', ['ci', '--no-audit', '--no-fund'], 'npm ci (packages changed)', installEnv);
}

/* ---------- Build ---------- */

const builtId = existsSync(buildIdFile) ? readFileSync(buildIdFile, 'utf8').trim() : '';
// A fresh checkout builds on its first run; later runs, such as the serial run, reuse that build.
const upToDate =
  process.env.FORCE_STOREFRONT_BUILD !== '1' &&
  builtId !== '' &&
  stamp.buildId === builtId &&
  stamp.sourceHash === sourceHash &&
  stamp.depsHash === depsHash &&
  stamp.envHash === envHash;

if (upToDate) {
  console.log('[storefront] build is up to date');
} else {
  run(
    process.execPath,
    [nextBin, 'build', '--webpack'],
    'building (next build --webpack), this takes a few minutes',
    {
      ...env,
      NODE_ENV: 'production',
    },
  );
  mkdirSync(dirname(STAMP), { recursive: true });
  const next: Stamp = { sourceHash, depsHash, envHash, buildId: readFileSync(buildIdFile, 'utf8').trim() };
  writeFileSync(STAMP, JSON.stringify(next, null, 2));
}

/* ---------- Start ---------- */

const server = spawn(process.execPath, [nextBin, 'start', '-p', String(STOREFRONT_PORT)], {
  cwd: APP,
  env: {
    ...env,
    NODE_ENV: 'production',
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require "${PRELOAD}"`.trim(),
  },
  stdio: 'inherit',
});
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
