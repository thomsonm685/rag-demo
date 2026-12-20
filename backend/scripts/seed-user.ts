/**
 * Create a sign-in account.
 *
 *   npm run seed:user                                  # the demo account
 *   npm run seed:user -- someone@acme.com 'a-password' # a specific one
 *   npm run seed:user -- someone@acme.com 'pw' Jane Doe
 *
 * Public sign-up is disabled (AUTH_ALLOW_SIGNUP defaults to false), so this script is the
 * only way to add a user. It re-enables sign-up for its own process only — the env is read
 * once at import, so setting it here affects nothing else and the running server stays
 * closed.
 *
 * Idempotent: running it again on an existing email reports that and changes nothing,
 * rather than failing. It does NOT reset a forgotten password; delete the user first or
 * use the reset flow.
 */

// Must precede the env import: config/env.ts parses process.env once, at import time.
process.env.AUTH_ALLOW_SIGNUP = 'true';
// The demo password is shorter than the default floor, so the floor comes down for this
// process too. The server keeps whatever AUTH_MIN_PASSWORD_LENGTH it was started with.
process.env.AUTH_MIN_PASSWORD_LENGTH ??= '6';

const [emailArg, passwordArg, firstArg, lastArg] = process.argv.slice(2);

/**
 * The built-in defaults are a convenience for a laptop and a liability anywhere else:
 * a known address with a seven-character password, on a host the internet can reach.
 *
 * `docker compose run --rm seed` with no arguments is an easy thing to type on a server,
 * so refuse it there rather than quietly creating the account. NODE_ENV is `production`
 * in the deployed image and unset locally, which is exactly the distinction wanted.
 */
if (process.env.NODE_ENV === 'production' && (!emailArg || !passwordArg)) {
  console.error(
    '\n✖ Refusing to seed the built-in demo account in production.\n' +
      '  Pass an address and a password of your own:\n\n' +
      "    docker compose run --rm seed you@firm.com 'a-long-password' Jane Doe\n",
  );
  process.exit(1);
}

const email = emailArg ?? 'dev@michaelbuildsapps.com';
const password = passwordArg ?? 'test123';
const firstName = firstArg ?? 'Michael';
const lastName = lastArg ?? '';

const { env } = await import('../src/config/env.js');
const { connectDB, disconnectDB } = await import('../src/config/mongo.js');
const { getAuth } = await import('../src/auth/better-auth.js');
const mongoose = (await import('mongoose')).default;

async function main(): Promise<void> {
  await connectDB();

  const db = mongoose.connection.db;
  if (!db) throw new Error('No database handle after connectDB()');

  const existing = await db.collection('user').findOne({ email: email.toLowerCase() });
  if (existing) {
    console.log(`\n→ ${email} already exists. Nothing to do.`);
    console.log('  To change its password, delete the user and re-run, or use the reset flow.\n');
    return;
  }

  await getAuth().api.signUpEmail({
    body: {
      email,
      password,
      name: [firstName, lastName].filter(Boolean).join(' ') || firstName,
      firstName,
      lastName,
      themePreference: 'dark',
    },
  });

  console.log(`
✓ Account created.

    email     ${email}
    password  ${password}

  Sign in at ${env.FRONTEND_URL}/login
  Public sign-up stays disabled — re-run this script to add another account.
`);
}

main()
  .then(() => disconnectDB())
  .then(() => process.exit(0))
  .catch(async (err) => {
    console.error('\n✖ Could not create the account:', err instanceof Error ? err.message : err);
    await disconnectDB().catch(() => undefined);
    process.exit(1);
  });
