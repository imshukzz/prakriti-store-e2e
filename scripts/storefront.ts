/**
 * Builds the storefront (only when its code or the test settings changed) and starts it on :3100, wired to
 * the fake WordPress. Playwright runs this as its second web server.
 *
 * The storefront reads its own .env.local too, so every variable that could point it somewhere else is set
 * here; Next never lets a .env file override a variable that is already set, even to an empty string.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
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

const env: NodeJS.ProcessEnv = {
  ...process.env,
  WP_BASE_URL: MOCK_URL,
  PRAKRITI_BFF_SECRET: BFF_SECRET,
  REVALIDATE_SECRET,
  SITE_URL: STOREFRONT_URL,
  TRUSTED_IP_HEADER: CLIENT_IP_HEADER,
  // next/image refuses private-IP hosts unless this is set and the host ends in ".local" (next.config.mjs).
  ALLOW_LOCAL_IMAGES: MOCK_HOST.endsWith('.local') ? '1' : '',
  STAGING: '',
  STAGING_PASSWORD: '',
  PRELAUNCH: '',
  CANONICAL_HOST: '',
  NEXT_TELEMETRY_DISABLED: '1',
};

const nextBin = join(STOREFRONT_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
if (!existsSync(nextBin)) {
  console.error(`No storefront at ${STOREFRONT_DIR} (or its npm ci has not run). Set STOREFRONT_DIR.`);
  process.exit(1);
}

const git = (...args: string[]) =>
  spawnSync('git', ['-C', STOREFRONT_DIR, ...args], { encoding: 'utf8' }).stdout?.trim() ?? '';

/** What the build depends on: the storefront's code (commit and uncommitted changes) and the build-time env. */
function buildFingerprint(): string {
  return createHash('sha256')
    .update(git('rev-parse', 'HEAD'))
    .update(git('status', '--porcelain'))
    .update(git('diff'))
    .update(`${env.WP_BASE_URL}|${env.ALLOW_LOCAL_IMAGES}|${env.SITE_URL}`)
    .digest('hex');
}

const stampFile = join(import.meta.dirname, '..', '.cache', 'storefront-build.json');
const buildIdFile = join(STOREFRONT_DIR, '.next', 'BUILD_ID');
const fingerprint = buildFingerprint();

function upToDate(): boolean {
  if (process.env.CI || process.env.FORCE_STOREFRONT_BUILD === '1') return false;
  if (!existsSync(stampFile) || !existsSync(buildIdFile)) return false;
  const stamp = JSON.parse(readFileSync(stampFile, 'utf8')) as { buildId: string; fingerprint: string };
  return stamp.fingerprint === fingerprint && stamp.buildId === readFileSync(buildIdFile, 'utf8').trim();
}

if (upToDate()) {
  console.log('[storefront] build is up to date');
} else {
  console.log('[storefront] building (next build --webpack), this takes a few minutes');
  const build = spawnSync(process.execPath, [nextBin, 'build', '--webpack'], {
    cwd: STOREFRONT_DIR,
    env: { ...env, NODE_ENV: 'production' },
    stdio: 'inherit',
  });
  if (build.status !== 0) process.exit(build.status ?? 1);
  mkdirSync(join(stampFile, '..'), { recursive: true });
  writeFileSync(
    stampFile,
    JSON.stringify({ buildId: readFileSync(buildIdFile, 'utf8').trim(), fingerprint }),
  );
}

const server = spawn(process.execPath, [nextBin, 'start', '-p', String(STOREFRONT_PORT)], {
  cwd: STOREFRONT_DIR,
  env: { ...env, NODE_ENV: 'production' },
  stdio: 'inherit',
});
server.on('exit', (code) => process.exit(code ?? 0));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill(signal));
