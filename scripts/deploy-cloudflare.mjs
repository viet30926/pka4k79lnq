// Used as the Cloudflare Workers Builds "Deploy command": npm run deploy:cloudflare
// 1) refuse to run with placeholder config or from a non-production branch,
// 2) apply pending REMOTE D1 migrations (a failure aborts the deployment),
// 3) deploy the Worker.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const config = readFileSync(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
if (config.includes('REPLACE_WITH_D1_DATABASE_ID')) {
  console.error('\n[deploy] wrangler.jsonc still contains REPLACE_WITH_D1_DATABASE_ID.');
  console.error('[deploy] Create the D1 database in Cloudflare and paste its real ID (see README.md, step 1).\n');
  process.exit(1);
}

const branch = process.env.WORKERS_CI_BRANCH;
const production = process.env.PRODUCTION_BRANCH || 'main';
if (branch && branch !== production) {
  console.error(`\n[deploy] Branch "${branch}" is not "${production}". Refusing to touch production D1/R2 from a preview build.`);
  console.error('[deploy] Disable non-production branch builds in Cloudflare (README.md, step 6).\n');
  process.exit(1);
}

function run(args) {
  console.log(`\n$ npx wrangler ${args.join(' ')}`);
  const res = spawnSync('npx', ['wrangler', ...args], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (res.status !== 0) {
    console.error(`\n[deploy] "wrangler ${args[0]}" failed. Deployment aborted.`);
    process.exit(res.status ?? 1);
  }
}

run(['d1', 'migrations', 'apply', 'DB', '--remote']);
run(['deploy']);
