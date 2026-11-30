/**
 * Make sure the databases the app is about to connect to are actually running.
 *
 * This runs as the first half of `npm run dev`. For every engine `.env` points at a
 * local host, it:
 *
 *   1. probes the port — if something is already listening, it does nothing;
 *   2. otherwise starts `scripts/dev-db.ts` for that engine as a detached background
 *      process, logging to `backend/.devdata/<engine>.log`;
 *   3. waits until the port answers, so the server never races the database.
 *
 * The background process outlives this script and the dev server, which is what you want:
 * `tsx watch` restarts constantly and a database that restarted with it would be useless.
 * Stop it with `npm run db:stop`.
 *
 * Remote hosts (Atlas, Supabase, Neon, RDS) are skipped — there is nothing to start. So is
 * Postgres when `.env` has no POSTGRES_* vars, because the app skips it too.
 *
 *   npm run dev          # calls this, then starts the server
 *   npm run dev:no-db    # skips this, for when you manage the databases yourself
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
  resolvePostgres,
  tailLog,
  tsxCommand,
  waitForPort,
  type Engine,
} from './dev-db-lib.js';

/** First run downloads the MongoDB binary (~75 MB), so this is deliberately generous. */
const READY_TIMEOUT_MS = 300_000;

interface Target {
  engine: Engine;
  label: string;
  host: string;
  port: number;
  describe: string;
}

function spawnEngine(target: Target): void {
  mkdirSync(dataRoot, { recursive: true });
  const out = openSync(logFile(target.engine), 'a');
  const { command, args } = tsxCommand('scripts/dev-db.ts', [`--${target.engine}`]);

  const child = spawn(command, args, {
    cwd: backendDir,
    detached: true,
    stdio: ['ignore', out, out],
    // Windows needs a shell to run the .cmd shim that npm installs for tsx.
    shell: process.platform === 'win32',
  });

  child.once('error', (err) => {
    console.error(`✖ Could not launch the ${target.label} server: ${err.message}`);
  });
  // Let this script (and the dev server after it) exit without taking the database down.
  child.unref();
}

async function ensure(target: Target): Promise<boolean> {
  if (await isListening(target.port, target.host)) return true;

  // Another `npm run dev` may already be starting this engine — wait for it rather than
  // launching a second server onto the same port.
  const inFlight = readPidFile(target.engine) !== null;
  if (!inFlight) {
    console.log(`  starting ${target.label} on ${target.host}:${target.port}...`);
    spawnEngine(target);
  } else {
    console.log(`  waiting for ${target.label} on ${target.host}:${target.port}...`);
  }

  const ready = await waitForPort(target.port, target.host, READY_TIMEOUT_MS, (elapsed) => {
    console.log(
      `  still waiting for ${target.label} (${Math.round(elapsed / 1000)}s — first run downloads the database binary)`,
    );
  });

  if (!ready) {
    console.error(
      `\n✖ ${target.label} did not come up on ${target.host}:${target.port}.\n\n` +
        `${tailLog(target.engine)}\n\n` +
        `  Full log: backend/.devdata/${target.engine}.log\n` +
        `  Try 'npm run db' in backend/ to watch it start in the foreground.\n` +
        `  If something non-database owns port ${target.port}, change it in backend/.env.\n`,
    );
    return false;
  }

  console.log(`  ${target.label} ready — ${target.describe}`);
  return true;
}

async function main(): Promise<void> {
  const mongo = resolveMongo();
  const postgres = resolvePostgres();
  const targets: Target[] = [];

  if (mongo.local) {
    targets.push({
      engine: 'mongo',
      label: 'MongoDB',
      host: mongo.host,
      port: mongo.port,
      describe: `mongodb://${mongo.host}:${mongo.port}/${mongo.dbName}`,
    });
  }
  // `configured` is what switches Postgres on for the app; without it the app never
  // connects, so there is nothing to start.
  if (postgres.local && postgres.configured) {
    targets.push({
      engine: 'postgres',
      label: 'Postgres',
      host: postgres.host,
      port: postgres.port,
      describe: `postgres://${postgres.host}:${postgres.port}/${postgres.database}`,
    });
  }

  if (targets.length === 0) return;

  const results = await Promise.all(targets.map(ensure));
  if (results.some((ok) => !ok)) process.exit(1);
}

main().catch((err) => {
  console.error('Failed to check the local databases:', err);
  process.exit(1);
});
