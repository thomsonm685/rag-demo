/**
 * The most common local failure is not a broken connection string — it is a database
 * that simply isn't running. These helpers turn `ECONNREFUSED 127.0.0.1:5432` into a
 * sentence that says what to do about it.
 *
 * `npm run dev` starts the local databases before the server (see scripts/ensure-db.ts),
 * so a refused connection on a local port usually means the server was started another
 * way, the background database was stopped, or the machine rebooted.
 */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

export const isLocalHost = (host: string): boolean => LOCAL_HOSTS.has(host);

/** Mongoose wraps the driver error, so the code is often only visible in the message. */
function looksRefused(err: unknown): boolean {
  const code = (err as NodeJS.ErrnoException | undefined)?.code;
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'ETIMEDOUT') return true;
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /ECONNREFUSED|ETIMEDOUT|connect ECONNREFUSED|Server selection timed out/i.test(message);
}

/**
 * A one-line, actionable hint, or `undefined` when the failure isn't "nothing is
 * listening on a local port" — a remote host or a credentials problem needs a different
 * answer and a wrong hint is worse than none.
 */
export function localDbHint(options: {
  engine: 'MongoDB' | 'Postgres';
  host: string | undefined;
  port: number | undefined;
  err: unknown;
}): string | undefined {
  const { engine, host, port, err } = options;
  if (!host || !isLocalHost(host) || !looksRefused(err)) return undefined;
  return (
    `no local ${engine} is listening on ${host}:${port}. ` +
    `Start the local databases with 'npm run db' in backend/ (or use 'npm run dev', which starts them for you). ` +
    `If another program owns port ${port}, change the port in backend/.env.`
  );
}

/** Host, port and a credential-free display string for a MongoDB connection URI. */
export function describeMongoTarget(uri: string): {
  host?: string;
  port?: number;
  display: string;
} {
  try {
    const url = new URL(uri);
    if (url.password) url.password = '********';
    return {
      // mongodb+srv has no port and resolves through DNS — treat it as remote.
      host: url.protocol === 'mongodb:' ? url.hostname : undefined,
      port: Number(url.port) || 27017,
      display: url.toString(),
    };
  } catch {
    return { display: 'mongodb://<invalid-uri>' };
  }
}
