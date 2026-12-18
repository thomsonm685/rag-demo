/**
 * Stop the local development database started by `npm run db` or `npm run dev`.
 *
 *   npm run db:stop
 *
 * Sends SIGTERM to the pid recorded in `backend/.devdata/mongo.pid`, which lets the
 * database process shut down cleanly and keep its data directory intact. A server this
 * project never started (Homebrew, Docker, another project) has no pid file here and is
 * left alone.
 */
import { clearPidFile, isProcessAlive, readPidFile } from './dev-db-lib.js';

async function main(): Promise<void> {
  const pid = readPidFile('mongo');

  if (pid === null) {
    console.log('No local database started by this project is running.');
    return;
  }

  try {
    process.kill(pid, 'SIGTERM');
    console.log(`Stopping MongoDB (pid ${pid})...`);
  } catch (err) {
    console.error(`Could not signal pid ${pid}: ${(err as Error).message}`);
    clearPidFile('mongo');
    return;
  }

  // Give the shutdown handler a moment, then clear the file if it has actually exited.
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline && isProcessAlive(pid)) {
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  if (isProcessAlive(pid)) {
    console.error(`  pid ${pid} is still running — 'kill -9 ${pid}' if it stays stuck.`);
    return;
  }

  clearPidFile('mongo');
  console.log('Stopped. Data is still in backend/.devdata.');
}

main().catch((err) => {
  console.error('Failed to stop the local database:', err);
  process.exit(1);
});
