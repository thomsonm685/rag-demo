/**
 * Local development databases with no system installs.
 *
 *   npm run db              # start Mongo + Postgres, in the foreground
 *   npm run db -- --mongo   # just Mongo
 *   npm run db -- --postgres
 *
 * You rarely need to run this directly: `npm run dev` calls `scripts/ensure-db.ts`, which
 * starts whichever of these servers isn't already up and leaves it running in the
 * background. Run it here when you want to watch the output.
 *
 * Both servers are real binaries (not emulators) managed by npm packages, and both persist
 * to `backend/.devdata/` so data survives restarts. Ports, database names and credentials are
 * read from `.env`, so whatever the app connects to is what this script serves. Remote hosts
 * (Atlas, Supabase, RDS) are detected and skipped rather than shadowed by a local server.
 */
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import {
  clearPidFile,
  dataRoot,
  portInUse,
  resolveMongo,
  resolvePostgres,
  writePidFile,
  type Engine,
  type MongoConfig,
  type PostgresConfig,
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

async function startPostgres(config: PostgresConfig): Promise<Stopper> {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const databaseDir = path.join(dataRoot, 'postgres');

  const pg = new EmbeddedPostgres({
    databaseDir,
    user: config.user,
    password: config.password,
    port: config.port,
    persistent: true,
  });

  // initialise() runs initdb, which refuses to touch a non-empty directory.
  if (!existsSync(path.join(databaseDir, 'PG_VERSION'))) {
    console.log('  (first run — initialising the Postgres cluster)');
    await pg.initialise();
  }
  await pg.start();

  // embedded-postgres creates a database named after the user; ensure the configured one exists.
  try {
    await pg.createDatabase(config.database);
  } catch {
    // Already exists — expected on every run after the first.
  }

  console.log(
    `  Postgres  postgres://${config.user}:${config.password}@127.0.0.1:${config.port}/${config.database}`,
  );
  return () => pg.stop();
}

async function main(): Promise<void> {
  const flags = process.argv.slice(2);
  const only = flags.find((flag) => flag === '--mongo' || flag === '--postgres');
  const wantMongo = only !== '--postgres';
  const wantPostgres = only !== '--mongo';

  const mongo = resolveMongo();
  const postgres = resolvePostgres();

  const runMongo = wantMongo && mongo.local;
  const runPostgres = wantPostgres && postgres.local;

  if (wantMongo && !mongo.local) {
    console.log(`→ Skipping MongoDB: MONGODB_URI points at a remote host (${mongo.host}).`);
  }
  if (wantPostgres && !postgres.local) {
    console.log(`→ Skipping Postgres: credentials point at a remote host (${postgres.host}).`);
  }
  if (!runMongo && !runPostgres) {
    console.log('Nothing to start.');
    return;
  }

  if (runMongo) await assertPortFree('MongoDB', mongo.port, mongo.host);
  if (runPostgres) await assertPortFree('Postgres', postgres.port, postgres.host);

  console.log('\nStarting local databases (first run downloads binaries)...\n');

  // Each engine this process owns gets a pid file, so `npm run db:stop` can find it and
  // `npm run dev` knows a start is already in flight instead of launching a second one.
  const started: Engine[] = [];
  const stoppers: Stopper[] = [];
  const claim = (engine: Engine): void => {
    started.push(engine);
    writePidFile(engine, process.pid);
  };

  if (runMongo) {
    stoppers.push(await startMongo(mongo));
    claim('mongo');
  }
  if (runPostgres) {
    stoppers.push(await startPostgres(postgres));
    claim('postgres');
  }

  console.log(`\n  Data persists in backend/.devdata — 'npm run db:reset' wipes it.`);

  if (runPostgres && !postgres.configured) {
    console.log(
      `\n  Postgres is running but the app ignores it until .env has:\n` +
        `    POSTGRES_HOST=127.0.0.1\n` +
        `    POSTGRES_PORT=${postgres.port}\n` +
        `    POSTGRES_DB=${postgres.database}\n` +
        `    POSTGRES_USER=${postgres.user}\n` +
        `    POSTGRES_PASSWORD=${postgres.password}`,
    );
  }

  console.log('\nReady. Press Ctrl+C to stop.\n');

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log('\nStopping databases...');
    for (const engine of started) clearPidFile(engine);
    for (const stop of stoppers) {
      try {
        await stop();
      } catch (err) {
        console.error('Error during shutdown:', err);
      }
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  process.on('SIGHUP', () => void shutdown());
}

main().catch((err) => {
  console.error('Failed to start local databases:', err);
  process.exit(1);
});
