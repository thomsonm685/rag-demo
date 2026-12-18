/**
 * GET /api/corpus — what is indexed, in figures.
 *
 * Public, because /overview is: the page shows the size of the corpus to someone who has
 * no account yet. It returns counts and ticker symbols only — never a filing, never a
 * passage, never anything owner-scoped.
 *
 * Counted from both stores, the same merge the filings list does: Mongo rows for anything
 * uploaded through the app, plus objects under `documents/` for anything the bulk ingest
 * wrote. The bucket is the authority on what exists; the rows only add chunk counts.
 */
import { Router } from 'express';
import { isS3Enabled } from '../config/env.js';
import { logger } from '../config/logger.js';
import DocumentModel from '../models/Document.js';
import { listObjects } from '../utils/storage.js';
import { successResponse } from '../utils/helpers.js';

const router: Router = Router();

/**
 * Listing a bucket on every hit of a public page is a cheap way to be rate-limited by
 * AWS, so the answer is held briefly. A corpus changes on ingest, not on page view.
 */
const TTL_MS = 60_000;
let cache: { at: number; body: unknown } | null = null;

/** `TICKER_FORM_DATE`, the slug the agent derives. Same parse as the filings list. */
const SLUG = /^([A-Z.]+)_(10-[KQ]|[A-Z0-9-]+)_(\d{4}-\d{2}-\d{2})$/;

/**
 * A filing with no catalogue row has no chunk count, so it is estimated from its size.
 * The splitter advances `chunk_size - overlap` characters per chunk; measured against a
 * real 10-K that lands within about 5%, which is why the figure is published with a ~.
 */
const BYTES_PER_PASSAGE = 760;

router.get('/', async (_req, res) => {
  if (cache && Date.now() - cache.at < TTL_MS) {
    res.json(successResponse(cache.body, 'Corpus retrieved'));
    return;
  }

  const seen = new Map<string, { ticker?: string; date?: string; passages: number }>();

  // Rows first: they carry exact chunk counts.
  const rows = await DocumentModel.find({}).select('documentId ticker filingDate chunks').lean();
  for (const row of rows) {
    seen.set(row.documentId, {
      ticker: row.ticker,
      date: row.filingDate,
      passages: row.chunks ?? 0,
    });
  }

  if (isS3Enabled) {
    try {
      for (const object of await listObjects('documents/', 2000)) {
        const documentId = (object.Key ?? '').slice('documents/'.length);
        if (!documentId || seen.has(documentId)) continue;

        const match = SLUG.exec(documentId);
        seen.set(documentId, {
          ticker: match?.[1],
          date: match?.[3],
          passages: Math.round((object.Size ?? 0) / BYTES_PER_PASSAGE),
        });
      }
    } catch (err) {
      // Report what the catalogue knows rather than failing the page outright.
      logger.warn({ err }, 'Could not list the document bucket for corpus figures');
    }
  }

  const entries = [...seen.values()];
  const tickers = [...new Set(entries.map((e) => e.ticker).filter(Boolean))].sort() as string[];
  const years = entries
    .map((e) => e.date?.slice(0, 4))
    .filter(Boolean)
    .sort() as string[];

  const body = {
    filings: entries.length,
    companies: tickers.length,
    passages: entries.reduce((total, e) => total + e.passages, 0),
    // Null rather than a made-up range when nothing has a parsable date — a blank is a
    // fact, an invented span is not.
    firstYear: years.at(0) ?? null,
    lastYear: years.at(-1) ?? null,
    tickers,
  };

  cache = { at: Date.now(), body };
  res.json(successResponse(body, 'Corpus retrieved'));
});

export default router;
