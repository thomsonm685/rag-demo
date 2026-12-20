import type { RequestHandler } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { errorResponse } from '../utils/helpers.js';
import { getAuth } from './better-auth.js';

/**
 * Identity attached to every authenticated request.
 *
 * Read `req.authUser` in your own routes rather than reaching into a Better Auth session
 * directly — route code then stays independent of how the session is resolved.
 */
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  themePreference: 'light' | 'dark';
  defaultDepth: 'brief' | 'standard' | 'deep';
  defaultReferences: number;
  emailVerified: boolean;
}

declare module 'express-serve-static-core' {
  interface Request {
    authUser?: AuthUser;
  }
}

function themeOf(value: unknown): 'light' | 'dark' {
  return value === 'light' ? 'light' : 'dark';
}

function depthOf(value: unknown): 'brief' | 'standard' | 'deep' {
  return value === 'brief' || value === 'deep' ? value : 'standard';
}

/** Clamped on read as well as on write: a value stored under older bounds still has to
 *  be usable, and the agent would reject anything outside 1-50. */
function referencesOf(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 50 ? n : 10;
}

/** Splits Better Auth's single `name` when firstName/lastName were never set. */
function splitName(name: string | null | undefined): { firstName: string; lastName: string } {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') };
}

/** Reads the Better Auth session cookie, returning null when there is no valid session. */
export async function getSessionUser(
  headers: NodeJS.Dict<string | string[]>,
): Promise<AuthUser | null> {
  const session = await getAuth().api.getSession({ headers: fromNodeHeaders(headers) });
  if (!session?.user) return null;

  const user = session.user as typeof session.user & {
    firstName?: string;
    lastName?: string;
    themePreference?: string;
  };
  const fallback = splitName(user.name);

  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName || fallback.firstName,
    lastName: user.lastName || fallback.lastName,
    themePreference: themeOf(user.themePreference),
    defaultDepth: depthOf(user.defaultDepth),
    defaultReferences: referencesOf(user.defaultReferences),
    emailVerified: Boolean(user.emailVerified),
  };
}

/**
 * Guards a route and populates `req.authUser`. Use this on everything that needs a
 * signed-in user.
 */
export const requireAuth: RequestHandler = async (req, res, next) => {
  try {
    const authUser = await getSessionUser(req.headers);
    if (!authUser) {
      res.status(401).json(errorResponse('Not authorized to access this route', 'UNAUTHORIZED'));
      return;
    }
    req.authUser = authUser;
    next();
  } catch (err) {
    next(err);
  }
};

export { getAuth } from './better-auth.js';
