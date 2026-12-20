/**
 * Reports: writing them, listing them, and opening a shared one.
 *
 * Two audiences in one file, which is why the router is split in two below. Everything
 * under `/api/reports` belongs to the account that made it. `/api/share/:shareId` has no
 * session at all — it is the link you send to a partner who will never sign in.
 *
 * The public half is the part to be careful with, and the care is all in what it does
 * NOT say: a bad share id and a bad passcode return the same error, so the endpoint
 * cannot be used to discover which links exist.
 */
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { report as generateReport } from '../agent/client.js';
import { logger } from '../config/logger.js';
import { requireAuth } from '../auth/index.js';
import { AppError } from '../middleware/errorHandler.js';
import ReportModel, {
  newPasscode,
  newShareId,
  passcodeMatches,
  revealPasscode,
  sealPasscode,
} from '../models/Report.js';
import { successResponse } from '../utils/helpers.js';

export const reportRoutes: Router = Router();
export const shareRoutes: Router = Router();

/**
 * The title, taken from the document the agent wrote.
 *
 * `<title>` first because that is what the prompt asks for, then the first `<h1>`. The
 * fallback is deliberately not "Untitled" — a report with no heading is more likely a
 * malformed document than an unnamed one, and saying so is more useful.
 */
function titleFrom(html: string, fallback: string): string {
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const heading = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  const found = (title ?? heading ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!found) return fallback;
  return found.length > 120 ? `${found.slice(0, 120).trimEnd()}…` : found;
}

// --- Owner routes -----------------------------------------------------------------

reportRoutes.use(requireAuth);

// Writing a report is a long model call over whole filings — far more expensive than a
// chat turn, and worth its own, tighter ceiling.
const writeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => req.authUser?.id ?? req.ip ?? 'anonymous',
});

/**
 * Fill in a report that has already been created, in the background.
 *
 * Not awaited by the request that starts it. A report takes minutes, and holding a
 * connection open for that long means the browser cannot navigate away, a proxy may cut
 * it, and the only UI possible is a spinner. The row exists from the outset with
 * `status: 'generating'`, so the queue is readable from anywhere.
 *
 * Every exit path writes a terminal status. A row stuck on 'generating' because an error
 * escaped would be indistinguishable from one still working, forever.
 */
async function fill(
  id: unknown,
  payload: Parameters<typeof generateReport>[0],
  fallbackTitle: string,
): Promise<void> {
  try {
    const generated = await generateReport(payload);
    await ReportModel.updateOne(
      { _id: id },
      {
        html: generated.html,
        title: titleFrom(generated.html, fallbackTitle),
        status: 'ready',
        error: null,
      },
    );
  } catch (err) {
    logger.error({ err, id }, 'Report generation failed');
    await ReportModel.updateOne(
      { _id: id },
      {
        status: 'failed',
        error: err instanceof AppError ? err.message : 'The report could not be written.',
      },
    ).catch(() => undefined);
  }
}

/**
 * POST /api/reports — start one.
 *
 * Returns as soon as the row exists, carrying the id, the link and the passcode. The
 * document itself arrives later; the client watches `status`.
 */
reportRoutes.post('/', writeLimiter, async (req, res) => {
  const { messages, instruction, documentIds, depth, threadId } = req.body as {
    messages?: { role: string; content: string }[];
    instruction?: string;
    documentIds?: string[];
    depth?: 'brief' | 'standard' | 'deep';
    threadId?: string;
  };

  if ((!messages || messages.length === 0) && !instruction?.trim()) {
    throw new AppError('A report needs a conversation or an instruction', 400, 'VALIDATION_ERROR');
  }

  const fallbackTitle = instruction?.trim()?.slice(0, 70) || 'Filing report';
  const passcode = newPasscode();

  const saved = await ReportModel.create({
    ownerId: req.authUser!.id,
    ...(threadId && { threadId }),
    // A placeholder until the document names itself. Shown in the queue, so it has to
    // mean something to the person waiting.
    title: fallbackTitle,
    html: '',
    status: 'generating',
    shareId: newShareId(),
    ...sealPasscode(passcode),
  });

  // Deliberately not awaited. `fill` handles its own errors and always writes a terminal
  // status, so there is nothing for this request to wait on or report.
  void fill(
    saved._id,
    {
      ...(messages?.length ? { messages } : { message: instruction! }),
      ...(documentIds?.length && { document_ids: documentIds.slice(0, 20) }),
      ...(depth && { depth }),
    },
    fallbackTitle,
  );

  res.status(202).json(
    successResponse(
      {
        _id: saved._id,
        title: saved.title,
        shareId: saved.shareId,
        passcode,
        status: saved.status,
        createdAt: saved.createdAt,
      },
      'Report started',
    ),
  );
});

/** GET /api/reports — the owner's reports, newest first. No HTML, no hashes. */
reportRoutes.get('/', async (req, res) => {
  const reports = await ReportModel.find({ ownerId: req.authUser!.id })
    // No `html`: a hundred reports of it is megabytes to render a list that shows none.
    .select('title shareId status error revokedAt viewCount createdAt threadId passcodeEnc')
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  // Decrypted here rather than stored in the clear. This is the owner's own list, behind
  // their session — the same place the report itself would be shown.
  const withPasscodes = reports.map(({ passcodeEnc, passcodeHash, passcodeSalt, ...rest }) => ({
    ...rest,
    // Rows predating asynchronous generation have no status. They were only ever
    // written after the document existed, so their existence means 'ready'.
    status: rest.status ?? 'ready',
    passcode: revealPasscode({ passcodeEnc, passcodeHash, passcodeSalt }),
  }));

  res.status(200).json(successResponse(withPasscodes, 'Reports retrieved'));
});

/**
 * GET /api/reports/share/:shareId/passcode — the code, if you are the one who made it.
 *
 * Registered before `/:id` for readability; it cannot collide either way, since that
 * route matches a single segment and this one has three.
 *
 * This is what lets the share page let its own author straight in. A non-owner gets the
 * same 404 as a share id that does not exist — the endpoint must not become a way to
 * test whether a link belongs to someone.
 */
reportRoutes.get('/share/:shareId/passcode', async (req, res) => {
  const found = await ReportModel.findOne({
    shareId: req.params.shareId,
    ownerId: req.authUser!.id,
  })
    .select('passcodeEnc passcodeHash passcodeSalt')
    .lean();

  if (!found) throw new AppError('Report not found', 404, 'NOT_FOUND');

  const passcode = revealPasscode(found);
  // A legacy row's passcode is genuinely unrecoverable, so say so rather than returning
  // null and letting the page look like it failed.
  if (!passcode) throw new AppError('That passcode cannot be recovered', 409, 'PASSCODE_LEGACY');

  res.status(200).json(successResponse({ passcode }, 'Passcode retrieved'));
});

/** GET /api/reports/:id — the full document, for the owner reading their own. */
reportRoutes.get('/:id', async (req, res) => {
  const found = await ReportModel.findOne({
    _id: req.params.id,
    ownerId: req.authUser!.id,
  }).lean();

  if (!found) throw new AppError('Report not found', 404, 'NOT_FOUND');

  const { passcodeEnc, passcodeHash, passcodeSalt, ...rest } = found;
  res.status(200).json(
    successResponse(
      {
        ...rest,
        status: rest.status ?? 'ready',
        passcode: revealPasscode({ passcodeEnc, passcodeHash, passcodeSalt }),
      },
      'Report retrieved',
    ),
  );
});

/** POST /api/reports/:id/passcode — issue a new one, invalidating the old. */
reportRoutes.post('/:id/passcode', async (req, res) => {
  const passcode = newPasscode();
  const updated = await ReportModel.findOneAndUpdate(
    { _id: req.params.id, ownerId: req.authUser!.id },
    sealPasscode(passcode),
    { new: true },
  );

  if (!updated) throw new AppError('Report not found', 404, 'NOT_FOUND');
  res.status(200).json(successResponse({ passcode }, 'Passcode replaced'));
});

/**
 * DELETE /api/reports/:id — stop sharing.
 *
 * Revoked rather than deleted: the owner keeps the document, the link stops working.
 * Deleting would also destroy the owner's copy, which is not what "unshare" means.
 */
reportRoutes.delete('/:id', async (req, res) => {
  const updated = await ReportModel.findOneAndUpdate(
    { _id: req.params.id, ownerId: req.authUser!.id },
    { revokedAt: new Date() },
    { new: true },
  );

  if (!updated) throw new AppError('Report not found', 404, 'NOT_FOUND');
  res.status(200).json(successResponse({ revokedAt: updated.revokedAt }, 'Sharing stopped'));
});

// --- Public share -----------------------------------------------------------------

// Per IP, because there is no account to key on. Twenty attempts an hour is generous for
// someone typing a passcode from a message and far too few to work through the space.
const unlockLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many attempts. Try later.', code: 'LOCKED' } },
});

/**
 * GET /api/share/:shareId — does this link exist, without saying whose it is.
 *
 * Returns nothing but whether a passcode is needed, so the page can show a prompt rather
 * than a form that might be pointless. A revoked or unknown link is the same answer.
 */
shareRoutes.get('/:shareId', async (req, res) => {
  const found = await ReportModel.findOne({ shareId: req.params.shareId })
    .select('revokedAt status')
    .lean();

  const live = Boolean(found && !found.revokedAt && (found.status ?? 'ready') === 'ready');
  res.status(200).json(successResponse({ exists: live }, 'Share checked'));
});

/** POST /api/share/:shareId — the passcode, in exchange for the report. */
shareRoutes.post('/:shareId', unlockLimiter, async (req, res) => {
  const { passcode } = req.body as { passcode?: string };

  const found = await ReportModel.findOne({ shareId: req.params.shareId });

  // One error for three different failures — unknown link, revoked link, wrong passcode.
  // Distinguishing them would turn this endpoint into a way to enumerate what exists.
  const refuse = () => {
    throw new AppError('That link and passcode do not match a report', 401, 'SHARE_DENIED');
  };

  if (!passcode?.trim()) refuse();
  // `status` joins the same set of indistinguishable refusals: a link handed out before
  // the document finished should not confirm that it exists and is merely not ready.
  // `?? 'ready'` for the same reason as the list: a row with no status predates the
  // field, and refusing it would break links already in circulation.
  if (!found || found.revokedAt || (found.status ?? 'ready') !== 'ready') refuse();
  if (!passcodeMatches(found!, passcode!)) {
    logger.warn({ shareId: req.params.shareId }, 'Failed share unlock');
    refuse();
  }

  // Best effort: a counter that failed to increment is not a reason to withhold the
  // report from someone who gave the right passcode.
  ReportModel.updateOne({ _id: found!._id }, { $inc: { viewCount: 1 } }).catch(() => undefined);

  res
    .status(200)
    .json(
      successResponse(
        { title: found!.title, html: found!.html, createdAt: found!.createdAt },
        'Report unlocked',
      ),
    );
});
