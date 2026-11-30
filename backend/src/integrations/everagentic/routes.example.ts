/**
 * EXAMPLE — not mounted, and not compiled into `dist` (tsconfig.build.json excludes
 * `*.example.ts`). It is typechecked, so it cannot rot silently.
 *
 * One route: ask an agent something and return its answer. To use it, copy to
 * `src/routes/everagentic.ts`, mount it in `app.ts`, and read `./INTEGRATION.md`.
 *
 * Note that this route cannot work until someone sets EVERAGENTIC_ALLOW_WRITES=true: an
 * agent run is classified as a write because the agent can use tools that change data.
 * That is the intended friction — turning it on is a decision, not a default.
 */
import { Router, type Request, type Response } from 'express';
import rateLimit from 'express-rate-limit';
import { requireAuth } from '../../auth/index.js';
import { logger } from '../../config/logger.js';
import { errorResponse, successResponse } from '../../utils/helpers.js';
import { IntegrationHttpError } from '../http.js';
import { UnsafeOperationError } from '../safety.js';
import { EveragenticClient } from './client.js';

const router: Router = Router();

// Agent runs cost real money and take seconds, so they get their own low ceiling.
const agentLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.authUser?.id ?? req.ip ?? 'anonymous',
});

router.post('/ask', requireAuth, agentLimiter, async (req: Request, res: Response) => {
  const { message, agentId, chatId } = req.body as {
    message?: string;
    agentId?: string;
    chatId?: string;
  };
  if (!message?.trim() || !agentId) {
    res.status(422).json(errorResponse('message and agentId are required', 'INVALID_REQUEST'));
    return;
  }

  try {
    const client = new EveragenticClient();
    const result = await client.invoke('agent', agentId, message, {
      ...(chatId && { chatId }),
      metadata: { userId: req.authUser?.id },
      requestId: req.header('x-request-id') ?? undefined,
    });
    res.json(successResponse({ answer: result.response, requestId: result.request_id }));
  } catch (err) {
    // The guard refusing a call is a configuration decision, not a server fault.
    if (err instanceof UnsafeOperationError) {
      logger.warn({ err: err.message, risk: err.risk }, 'Everagentic call refused by guard');
      res.status(503).json(errorResponse('Agent calls are not enabled', 'NOT_ENABLED'));
      return;
    }
    // 503 details from their side name environment variables — don't pass them through.
    if (err instanceof IntegrationHttpError) {
      logger.error({ status: err.status, err: err.message }, 'Everagentic call failed');
      res.status(502).json(errorResponse('The agent could not answer', 'UPSTREAM_FAILED'));
      return;
    }
    throw err;
  }
});

export default router;
