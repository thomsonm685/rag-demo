/**
 * Stop the local development databases started by `npm run db` or `npm run dev`.
 *
 *   npm run db:stop
 *
 * Sends SIGTERM to each pid recorded in `backend/.devdata/*.pid`, which lets the
 * database processes shut down cleanly and keep their data directories intact. Servers
 * this project never started (Homebrew, Docker, another project) have no pid file here
 * and are left alone.
 */
import { clearPidFile, isProcessAlive, readPidFile, type Engine } from './dev-db-lib.js';

const ENGINES: Engine[] = ['mongo', 'postgres'];
const LABELS: Record<Engine, string> = { mongo: 'MongoDB', postgres: 'Postgres' };

async function main(): Promise<void> {
  // One `npm run db` can own both engines, so the same pid may appear twice.
  const pids = new Map<number, Engine[]>();
  for (const engine of ENGINES) {
    const pid = readPidFile(engine);
    if (pid === null) continue;
    pids.set(pid, [...(pids.get(pid) ?? []), engine]);
  }

  if (pids.size === 0) {
    console.log('No local databases started by this project are running.');
    return;
  }

  for (const [pid, engines] of pids) {
    const labels = engines.map((engine) => LABELS[engine]).join(' + ');
    try {
      process.kill(pid, 'SIGTERM');
      console.log(`Stopping ${labels} (pid ${pid})...`);
    } catch (err) {
      console.error(`Could not signal pid ${pid}: ${(err as Error).message}`);
      for (const engine of engines) clearPidFile(engine);
    }
  }

  // Give the shutdown handlers a moment, then clear anything that has actually exited.
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline && [...pids.keys()].some(isProcessAlive)) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  for (const [pid, engines] of pids) {
    if (isProcessAlive(pid)) {
      console.error(`  pid ${pid} is still running — 'kill -9 ${pid}' if it stays stuck.`);
      continue;
    }
    for (const engine of engines) clearPidFile(engine);
  }

  console.log('Stopped. Data is still in backend/.devdata.');
}

main().catch((err) => {
  console.error('Failed to stop the local databases:', err);
  process.exit(1);
});
