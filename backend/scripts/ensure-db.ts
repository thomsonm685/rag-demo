/**
 * Make sure the database the app is about to connect to is actually running.
 *
 * This runs as the first half of `npm run dev`. When `.env` points at a local host, it:
 *
 *   1. probes the port — if something is already listening, it does nothing;
 *   2. otherwise starts `scripts/dev-db.ts` as a detached background process, logging to
 *      `backend/.devdata/mongo.log`;
 *   3. waits until the port answers, so the server never races the database.
 *
 * The background process outlives this script and the dev server, which is what you want:
 * `tsx watch` restarts constantly and a database that restarted with it would be useless.
 * Stop it with `npm run db:stop`.
 *
 * A remote host (Atlas) is skipped — there is nothing to start.
 *
 *   npm run dev          # calls this, then starts the server
 *   npm run dev:no-db    # skips this, for when you manage the database yourself
 */
import { spawn } from 'node:child_process';
import { mkdirSync, openSync } from 'node:fs';
import {
  backendDir,
  dataRoot,
  isListening,
  logFile,
  readPidFile,
  resolveMongo,
  tailLog,
  tsxCommand,
  waitForPort,
} from './dev-db-lib.js';

/** First run downloads the MongoDB binary (~75 MB), so this is deliberately generous. */
const READY_TIMEOUT_MS = 300_000;

const LABEL = 'MongoDB';

function spawnEngine(): void {
  mkdirSync(dataRoot, { recursive: true });
  const out = openSync(logFile('mongo'), 'a');
  const { command, args } = tsxCommand('scripts/dev-db.ts');

  const child = spawn(command, args, {
    cwd: backendDir,
    detached: true,
    stdio: ['ignore', out, out],
    // Windows needs a shell to run the .cmd shim that npm installs for tsx.
    shell: process.platform === 'win32',
  });

  child.once('error', (err) => {
    console.error(`✖ Could not launch the ${LABEL} server: ${err.message}`);
  });
  // Let this script (and the dev server after it) exit without taking the database down.
  child.unref();
}

async function main(): Promise<void> {
  const mongo = resolveMongo();
  if (!mongo.local) return;

  if (await isListening(mongo.port, mongo.host)) return;

  // Another `npm run dev` may already be starting it — wait for that rather than
  // launching a second server onto the same port.
  const inFlight = readPidFile('mongo') !== null;
  if (!inFlight) {
    console.log(`  starting ${LABEL} on ${mongo.host}:${mongo.port}...`);
    spawnEngine();
  } else {
    console.log(`  waiting for ${LABEL} on ${mongo.host}:${mongo.port}...`);
  }

  const ready = await waitForPort(mongo.port, mongo.host, READY_TIMEOUT_MS, (elapsed) => {
    console.log(
      `  still waiting for ${LABEL} (${Math.round(elapsed / 1000)}s — first run downloads the database binary)`,
    );
  });

  if (!ready) {
    console.error(
      `\n✖ ${LABEL} did not come up on ${mongo.host}:${mongo.port}.\n\n` +
        `${tailLog('mongo')}\n\n` +
        `  Full log: backend/.devdata/mongo.log\n` +
        `  Try 'npm run db' in backend/ to watch it start in the foreground.\n` +
        `  If something non-database owns port ${mongo.port}, change it in backend/.env.\n`,
    );
    process.exit(1);
  }

  console.log(`  ${LABEL} ready — mongodb://${mongo.host}:${mongo.port}/${mongo.dbName}`);
}

main().catch((err) => {
  console.error('Failed to check the local database:', err);
  process.exit(1);
});
