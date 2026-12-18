/**
 * Saved chat threads.
 *
 * Handlers are inline rather than in a controller: four CRUD operations with no branching
 * do not earn a second file, and the indirection would cost more to read than it saves.
 */
import { Router } from 'express';
import { requireAuth } from '../auth/index.js';
import { AppError } from '../middleware/errorHandler.js';
import ConversationModel from '../models/Conversation.js';
import { successResponse } from '../utils/helpers.js';

const router: Router = Router();

/** First question, trimmed — the only title anyone would write by hand anyway. */
const titleFrom = (messages: { role: string; content: string }[]): string => {
  const first = messages.find((m) => m.role === 'user')?.content ?? 'Untitled';
  return first.length > 70 ? `${first.slice(0, 70).trimEnd()}…` : first;
};

router.use(requireAuth);

// The list is for the sidebar, so it omits messages — a thread of ten answers with
// citations is tens of kilobytes, and none of it is shown until one is opened.
router.get('/', async (req, res) => {
  const threads = await ConversationModel.find({ ownerId: req.authUser!.id })
    .select('title updatedAt')
    .sort({ updatedAt: -1 })
    .limit(100)
    .lean();
  res.json(successResponse(threads, 'Conversations retrieved'));
});

router.get('/:id', async (req, res) => {
  const thread = await ConversationModel.findOne({
    _id: req.params.id,
    ownerId: req.authUser!.id,
  }).lean();
  if (!thread) throw new AppError('Conversation not found', 404, 'NOT_FOUND');
  res.json(successResponse(thread, 'Conversation retrieved'));
});

// One endpoint for create and update: the client sends the whole thread after each
// answer, so there is no partial state to reconcile.
router.post('/', async (req, res) => {
  const { id, messages } = req.body as {
    id?: string;
    messages: { role: string; content: string; citations?: unknown[] }[];
  };
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new AppError('A conversation needs at least one message', 400, 'VALIDATION_ERROR');
  }

  const ownerId = req.authUser!.id;
  const fields = { ownerId, title: titleFrom(messages), messages };

  const saved = id
    ? await ConversationModel.findOneAndUpdate({ _id: id, ownerId }, fields, { new: true })
    : await ConversationModel.create(fields);

  if (!saved) throw new AppError('Conversation not found', 404, 'NOT_FOUND');
  res.status(id ? 200 : 201).json(successResponse(saved, 'Conversation saved'));
});

router.delete('/:id', async (req, res) => {
  const result = await ConversationModel.deleteOne({
    _id: req.params.id,
    ownerId: req.authUser!.id,
  });
  if (result.deletedCount === 0) throw new AppError('Conversation not found', 404, 'NOT_FOUND');
  res.json(successResponse({ id: req.params.id }, 'Conversation deleted'));
});

export default router;
