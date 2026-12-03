/**
 * Runs the suite in two parts and merges them into one report.
 *
 *   npm test                  main projects, then the serial project (even if main failed), then merge
 *   npm run test:main         only the main projects (chromium, firefox, mobile-chrome)
 *   npm run test:serial       only the serial project (tests that change shared mock state)
 *   npm run report:merge      merge whatever blob reports exist into playwright-report/ and results.json
 *
 * Anything after the mode goes to Playwright, for example `npm test -- --grep @smoke` or
 * `npm run test:main -- --project=chromium --repeat-each=2` (npm drops the `--` before the script sees it).
 * Exit code: 1 if any run that took place failed, else 0. CI runs the three steps separately and gives the
 * serial and merge steps `if: always()`.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

type Part = 'main' | 'serial';

const ROOT = join(import.meta.dirname, '..');
const CLI = join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js');
const BLOBS = join(ROOT, 'blob-report');
const blobDir = (part: Part | 'merged') => join(BLOBS, part);

const [first, ...rest] = process.argv.slice(2);
const hasMode = first !== undefined && !first.startsWith('-');
const mode = hasMode ? first : 'all';
const extra = (hasMode ? rest : process.argv.slice(2)).filter((a) => a !== '--');

function playwright(args: string[], env: NodeJS.ProcessEnv): number {
  const result = spawnSync(process.execPath, [CLI, ...args], {
    cwd: ROOT,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  return result.status ?? 1;
}

function run(part: Part): number {
  console.log(`\n=== ${part} run ===\n`);
  rmSync(blobDir(part), { recursive: true, force: true });
  return playwright(['test', '--reporter=list,blob', ...extra], {
    E2E_SERIAL: part === 'serial' ? '1' : '',
    PLAYWRIGHT_BLOB_OUTPUT_DIR: blobDir(part),
  });
}

function merge(): number {
  const merged = blobDir('merged');
  rmSync(merged, { recursive: true, force: true });
  mkdirSync(merged, { recursive: true });
  let found = 0;
  for (const part of ['main', 'serial'] as const) {
    if (!existsSync(blobDir(part))) continue;
    for (const file of readdirSync(blobDir(part)).filter((f) => f.endsWith('.zip'))) {
      copyFileSync(join(blobDir(part), file), join(merged, `${part}-${file}`));
      found++;
    }
  }
  if (!found) {
    console.error('No blob reports to merge.');
    return 1;
  }
  console.log(`\n=== merging ${found} report(s) into playwright-report/ ===\n`);
  return playwright(['merge-reports', '--reporter=html,json', merged], {
    PLAYWRIGHT_HTML_OPEN: 'never',
    PLAYWRIGHT_JSON_OUTPUT_NAME: join(ROOT, 'test-results', 'results.json'),
  });
}

let failed = false;
switch (mode) {
  case 'main':
  case 'serial':
    failed = run(mode) !== 0;
    break;
  case 'merge':
    failed = merge() !== 0;
    break;
  case 'all': {
    const mainFailed = run('main') !== 0;
    const serialFailed = run('serial') !== 0;
    const mergeFailed = merge() !== 0;
    console.log(
      `\nmain: ${mainFailed ? 'FAILED' : 'passed'}, serial: ${serialFailed ? 'FAILED' : 'passed'}, ` +
        `report: ${mergeFailed ? 'not merged' : 'playwright-report/index.html'}`,
    );
    failed = mainFailed || serialFailed || mergeFailed;
    break;
  }
  default:
    console.error(`Unknown mode "${mode}". Use all, main, serial or merge.`);
    failed = true;
}
process.exit(failed ? 1 : 0);
