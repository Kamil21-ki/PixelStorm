// Uruchamia test E2E w Electronie ze zbudowanym dist/ i ponawia start, gdy okno padnie
// przedwcześnie (sporadyczna awaria procesu GPU, kod 2). Użycie:
//   node scripts/run-e2e.js smoke | tutorial | settings | perf [sekundy] [--throttle N] [--probe] [--json plik]
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const electron = createRequire(import.meta.url)('electron');
const ATTEMPTS = 4;
const build = spawnSync('npx', ['vite', 'build', '--logLevel', 'warn'], {
  stdio: 'inherit',
  shell: true,
});
if (build.status !== 0) process.exit(build.status ?? 1);
for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
  const run = spawnSync(electron, ['scripts/e2e.cjs', ...process.argv.slice(2)], {
    stdio: 'inherit',
  });
  if (run.status !== 2) process.exit(run.status ?? 1);
  console.log(`[e2e] próba ${attempt}/${ATTEMPTS} przerwana awarią okna, ponawiam`);
}
process.exit(1);
