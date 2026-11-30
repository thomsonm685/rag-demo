/**
 * What the app will connect to, and whether it is up.
 *
 *   npm run db:status
 */
import { isListening, readPidFile, resolveMongo, resolvePostgres } from './dev-db-lib.js';

async function main(): Promise<void> {
  const mongo = resolveMongo();
  const postgres = resolvePostgres();

  const mongoUp = await isListening(mongo.port, mongo.host);
  console.log(
    `MongoDB   ${mongoUp ? 'up  ' : 'down'}  mongodb://${mongo.host}:${mongo.port}/${mongo.dbName}` +
      `${mongo.local ? '' : '  (remote — not managed here)'}` +
      `${readPidFile('mongo') !== null ? '  [started by this project]' : ''}`,
  );

  if (!postgres.configured) {
    console.log('Postgres  off   no POSTGRES_* vars in .env — the app runs on MongoDB alone');
    return;
  }
  const postgresUp = await isListening(postgres.port, postgres.host);
  console.log(
    `Postgres  ${postgresUp ? 'up  ' : 'down'}  postgres://${postgres.host}:${postgres.port}/${postgres.database}` +
      `${postgres.local ? '' : '  (remote — not managed here)'}` +
      `${readPidFile('postgres') !== null ? '  [started by this project]' : ''}`,
  );
}

main().catch((err) => {
  console.error('Failed to read database status:', err);
  process.exit(1);
});
