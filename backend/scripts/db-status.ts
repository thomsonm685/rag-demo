/**
 * What the app will connect to, and whether it is up.
 *
 *   npm run db:status
 */
import { isListening, readPidFile, resolveMongo } from './dev-db-lib.js';

async function main(): Promise<void> {
  const mongo = resolveMongo();
  const mongoUp = await isListening(mongo.port, mongo.host);

  console.log(
    `MongoDB   ${mongoUp ? 'up  ' : 'down'}  mongodb://${mongo.host}:${mongo.port}/${mongo.dbName}` +
      `${mongo.local ? '' : '  (remote — not managed here)'}` +
      `${readPidFile('mongo') !== null ? '  [started by this project]' : ''}`,
  );
}

main().catch((err) => {
  console.error('Failed to read database status:', err);
  process.exit(1);
});
