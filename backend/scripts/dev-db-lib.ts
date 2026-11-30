/**
 * Shared plumbing for the local development databases.
 *
 * Three scripts use this module:
 *   scripts/dev-db.ts     `npm run db`      — starts the servers in the foreground
 *   scripts/ensure-db.ts  `npm run dev`     — starts them in the background if they aren't up
 *   scripts/stop-db.ts    `npm run db:stop` — stops whatever either of those started
 *
 * Everything here reads `backend/.env`, so the servers always serve the ports, database
 * names and credentials the app is configured to connect to. Remote hosts (Atlas,
 * Supabase, Neon, RDS) are detected and left alone rather than shadowed by a local server.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';

export const backendDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const dataRoot = path.join(backendDir, '.devdata');

export type Engine = 'mongo' | 'postgres';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);
export const isLocal = (host: string): boolean => LOCAL_HOSTS.has(host);

/** `0.0.0.0` is bindable but not connectable; everything else connects as written. */
const connectHost = (host: string): string => (host === '0.0.0.0' ? '127.0.0.1' : host);

export interface MongoConfig {
  host: string;
  port: number;
  dbName: string;
  local: boolean;
}

export interface PostgresConfig {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  local: boolean;
  /** True when `.env` actually switches Postgres on for the app. */
  configured: boolean;
}

export function resolveMongo(): MongoConfig {
  const raw = process.env.MONGODB_URI?.trim() || 'mongodb://127.0.0.1:27017/template';
  try {
    const url = new URL(raw);
    return {
      host: url.hostname,
      port: Number(url.port) || 27017,
      dbName: url.pathname.replace(/^\//, '') || 'template',
      // mongodb+srv always points at a hosted cluster.
      local: url.protocol === 'mongodb:' && isLocal(url.hostname),
    };
  } catch {
    console.error(`MONGODB_URI is not a valid URI: ${raw}`);
    process.exit(1);
  }
}

export function resolvePostgres(): PostgresConfig {
  const url = process.env.POSTGRES_URL?.trim();
  if (url) {
    try {
      const parsed = new URL(url);
      return {
        host: parsed.hostname,
        port: Number(parsed.port) || 5432,
        database: parsed.pathname.replace(/^\//, '') || 'template',
        user: decodeURIComponent(parsed.username) || 'postgres',
        password: decodeURIComponent(parsed.password) || 'postgres',
        local: isLocal(parsed.hostname),
        configured: true,
      };
    } catch {
      console.error(`POSTGRES_URL is not a valid URI: ${url}`);
      process.exit(1);
    }
  }

  const host = process.env.POSTGRES_HOST?.trim() || '127.0.0.1';
  return {
    host,
    port: Number(process.env.POSTGRES_PORT?.trim()) || 5432,
    database: process.env.POSTGRES_DB?.trim() || 'template',
    user: process.env.POSTGRES_USER?.trim() || 'postgres',
    password: process.env.POSTGRES_PASSWORD?.trim() || 'postgres',
    local: isLocal(host),
    configured: Boolean(process.env.POSTGRES_HOST?.trim()),
  };
}

/** Can we bind the port? `true` means something already owns it. */
export function portInUse(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', (err: NodeJS.ErrnoException) => {
      resolve(err.code === 'EADDRINUSE');
    });
    probe.once('listening', () => probe.close(() => resolve(false)));
    probe.listen(port, host === '::1' ? '::1' : '127.0.0.1');
  });
}

/** Can we open a TCP connection? `true` means a server is accepting connections. */
export function isListening(port: number, host: string, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host: connectHost(host) });
    const done = (result: boolean): void => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

/** Polls until the port accepts connections, or the deadline passes. */
export async function waitForPort(
  port: number,
  host: string,
  timeoutMs: number,
  onWaiting?: (elapsedMs: number) => void,
): Promise<boolean> {
  const started = Date.now();
  let lastTick = 0;
  while (Date.now() - started < timeoutMs) {
    if (await isListening(port, host, 1000)) return true;
    const elapsed = Date.now() - started;
    if (onWaiting && elapsed - lastTick >= 15_000) {
      lastTick = elapsed;
      onWaiting(elapsed);
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return isListening(port, host, 1000);
}

export const logFile = (engine: Engine): string => path.join(dataRoot, `${engine}.log`);
const pidFile = (engine: Engine): string => path.join(dataRoot, `${engine}.pid`);

export function isProcessAlive(pid: number): boolean {
  try {
    // Signal 0 checks for existence without delivering anything.
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export function writePidFile(engine: Engine, pid: number): void {
  mkdirSync(dataRoot, { recursive: true });
  writeFileSync(pidFile(engine), `${pid}\n`, 'utf8');
}

/** The live pid for an engine, or `null`. Stale files are cleaned up as a side effect. */
export function readPidFile(engine: Engine): number | null {
  const file = pidFile(engine);
  if (!existsSync(file)) return null;
  const pid = Number.parseInt(readFileSync(file, 'utf8').trim(), 10);
  if (!Number.isInteger(pid) || pid <= 0 || !isProcessAlive(pid)) {
    clearPidFile(engine);
    return null;
  }
  return pid;
}

export function clearPidFile(engine: Engine): void {
  rmSync(pidFile(engine), { force: true });
}

/**
 * How to run a TypeScript script in a child process. `node_modules/.bin/tsx` is the normal
 * answer; `npx tsx` is the fallback for an install that hasn't finished linking binaries.
 */
export function tsxCommand(
  script: string,
  args: string[] = [],
): { command: string; args: string[] } {
  const local = path.join(
    backendDir,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx',
  );
  const scriptPath = path.join(backendDir, script);
  return existsSync(local)
    ? { command: local, args: [scriptPath, ...args] }
    : { command: 'npx', args: ['tsx', scriptPath, ...args] };
}

/** The last few lines of an engine's background log — what to show when a start fails. */
export function tailLog(engine: Engine, lines = 25): string {
  const file = logFile(engine);
  if (!existsSync(file)) return '(no log output)';
  const content = readFileSync(file, 'utf8').trimEnd();
  if (!content) return '(no log output)';
  return content.split('\n').slice(-lines).join('\n');
}
