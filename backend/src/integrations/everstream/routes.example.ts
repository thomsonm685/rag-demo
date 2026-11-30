/**
 * EXAMPLE — not mounted, and not compiled into `dist` (tsconfig.build.json excludes
 * `*.example.ts`). It is typechecked, so it cannot rot silently.
 *
 * This is what "Sign in with Everstream" looks like in this template's idiom. To use it:
 * copy it to `src/routes/everstream.ts`, replace the two session stubs with however this
 * app stores per-user state, mount it in `app.ts`, and read `./INTEGRATION.md` first.
 *
 * Before copying it, be sure the app actually needs Everstream. Most don't.
 */
import { Router, type Request, type Response } from 'express';
import { requireAuth } from '../../auth/index.js';
import { logger } from '../../config/logger.js';
import { errorResponse, successResponse } from '../../utils/helpers.js';
import { EverstreamClient } from './client.js';
import { buildConnectUrl, createConnectState, readConnectCallback } from './connect.js';

const router: Router = Router();

/**
 * Replace these two with real storage. `state` has to survive one redirect and belong to
 * one user, and the token has to be stored per user — a module-level Map is neither
 * (it dies on restart and is shared across every process).
 */
const pendingState = new Map<string, string>();
const tokensByUser = new Map<string, string>();

/** Step 1 — send the user to Everstream. */
router.get('/connect', requireAuth, (req: Request, res: Response) => {
  const userId = req.authUser?.id;
  if (!userId) {
    res.status(401).json(errorResponse('Not signed in', 'UNAUTHORIZED'));
    return;
  }

  const state = createConnectState();
  pendingState.set(userId, state);
  res.redirect(buildConnectUrl({ state }));
});

/**
 * Step 2 — the callback. Note what this does *not* do: it never logs the token, and a
 * state mismatch is discarded rather than retried.
 */
router.get('/callback', requireAuth, (req: Request, res: Response) => {
  const userId = req.authUser?.id;
  const expected = userId ? pendingState.get(userId) : undefined;
  if (!userId || !expected) {
    res.status(400).json(errorResponse('No connect in progress', 'INVALID_REQUEST'));
    return;
  }

  const result = readConnectCallback(req.query, expected);
  pendingState.delete(userId);

  if (!result.ok) {
    logger.warn({ reason: result.reason }, 'Everstream connect callback rejected');
    res.status(400).json(errorResponse('Could not connect Everstream', 'INVALID_REQUEST'));
    return;
  }

  tokensByUser.set(userId, result.token);
  res.json(successResponse({ connected: true }, 'Everstream connected'));
});

/**
 * Step 3 — read-only discovery with that user's token. Reads need no ALLOW_WRITES flag.
 *
 * `tools` being empty is not an error: it means this user's account holds no module that
 * exposes tools.
 */
router.get('/tools', requireAuth, async (req: Request, res: Response) => {
  const token = req.authUser?.id ? tokensByUser.get(req.authUser.id) : undefined;
  if (!token) {
    res.status(409).json(errorResponse('Everstream is not connected', 'NOT_CONNECTED'));
    return;
  }

  // Express 5 forwards a rejected promise to the error handler, so no try/catch is needed
  // for the unexpected case — but a 401 from Everstream is expected, and means "reconnect".
  const client = new EverstreamClient({ token });
  const tools = await client.listTools();
  res.json(
    successResponse({ tools: tools.map(({ id, title, module }) => ({ id, title, module })) }),
  );
});

export default router;
