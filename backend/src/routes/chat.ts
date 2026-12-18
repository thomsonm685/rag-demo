/**
 * Chat routes — authenticated, and rate limited below the global /api allowance because
 * every call spends Anthropic tokens in the agent.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { postChat } from '../controllers/chatController.js';
import { chatValidation, validate } from '../middleware/validation.js';
import { requireAuth } from '../auth/index.js';

const router: Router = Router();

const chatLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Per user, not per IP: colleagues behind one office NAT should not exhaust each
  // other's allowance.
  keyGenerator: (req) => req.authUser?.id ?? req.ip ?? 'anonymous',
});

router.post('/', requireAuth, chatLimiter, chatValidation, validate, postChat);

export default router;
