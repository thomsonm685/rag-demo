/**
 * A local development MongoDB with no system install.
 *
 *   npm run db
 *
 * You rarely need to run this directly: `npm run dev` calls `scripts/ensure-db.ts`, which
 * starts the server if it isn't already up and leaves it running in the background. Run it
 * here when you want to watch the output.
 *
 * The server is a real mongod (not an emulator) managed by an npm package, and it persists
 * to `backend/.devdata/` so data survives restarts. The port and database name are read
 * from `.env`, so whatever the app connects to is what this script serves. A remote host
 * (Atlas) is detected and skipped rather than shadowed by a local server.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  clearPidFile,
  dataRoot,
  portInUse,
  resolveMongo,
  writePidFile,
  type MongoConfig,
} from './dev-db-lib.js';

async function assertPortFree(label: string, port: number, host: string): Promise<void> {
  if (!(await portInUse(port, host))) return;
  console.error(
    `\n✖ ${label} port ${port} is already in use.\n` +
      `  Something else (a system ${label} install, Docker, or another 'npm run db') owns it.\n` +
      `  Stop it, or point .env at a different port and re-run.\n`,
  );
  process.exit(1);
}

type Stopper = () => Promise<void>;

async function startMongo(config: MongoConfig): Promise<Stopper> {
  const { MongoMemoryReplSet } = await import('mongodb-memory-server-core');
  const dbPath = path.join(dataRoot, 'mongo');
  mkdirSync(dbPath, { recursive: true });

  // A 1-node replica set (not a standalone) so transactions and change streams work,
  // matching what a real deployment supports. The replica set name and port are written
  // into the data directory — change the port and you must `npm run db:reset`.
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, name: 'rs0', storageEngine: 'wiredTiger', dbName: config.dbName },
    instanceOpts: [{ port: config.port, dbPath, storageEngine: 'wiredTiger' }],
  });

  console.log(`  MongoDB   mongodb://127.0.0.1:${config.port}/${config.dbName}`);
  // doCleanup:false keeps the data directory on disk between runs.
  return async () => {
    await replSet.stop({ doCleanup: false });
  };
}

async function main(): Promise<void> {
  const mongo = resolveMongo();

  if (!mongo.local) {
    console.log(`→ Skipping MongoDB: MONGODB_URI points at a remote host (${mongo.host}).`);
    console.log('Nothing to start.');
    return;
  }

  await assertPortFree('MongoDB', mongo.port, mongo.host);

  console.log('\nStarting the local database (first run downloads the binary)...\n');

  // The engine this process owns gets a pid file, so `npm run db:stop` can find it and
  // `npm run dev` knows a start is already in flight instead of launching a second one.
  const stop = await startMongo(mongo);
  writePidFile('mongo', process.pid);

  console.log(`\n  Data persists in backend/.devdata — 'npm run db:reset' wipes it.`);
  console.log('\nReady. Press Ctrl+C to stop.\n');

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\nStopping the database...');
    clearPidFile('mongo');
    try {
      await stop();
    } catch (err) {
      console.error('Error during shutdown:', err);
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGHUP', () => void shutdown());
}

main().catch((err) => {
  console.error('Failed to start the local database:', err);
  process.exit(1);
});
