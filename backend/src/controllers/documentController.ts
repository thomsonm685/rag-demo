import type { RequestHandler } from 'express';
import { ingest } from '../agent/client.js';
import { isS3Enabled } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';
import DocumentModel, { type DocumentAttrs } from '../models/Document.js';
import { buildObjectKey, getObjectBuffer, listObjects, uploadObject } from '../utils/storage.js';
import { successResponse } from '../utils/helpers.js';

/**
 * POST /api/documents — upload one filing and index it.
 *
 * Order matters: the agent indexes first, and only a successful ingest writes a catalogue
 * row. Doing it the other way round leaves rows claiming documents the vector store never
 * received, and the list page would then lie about what is searchable.
 */
export const uploadDocument: RequestHandler = async (req, res) => {
  const file = req.file;
  if (!file) throw new AppError('No file was uploaded', 400, 'UPLOAD_ERROR');

  const ownerId = req.authUser!.id;
  const indexed = await ingest(file);
  const citation = indexed.citation ?? {};

  // Archiving the original is best-effort: the searchable copy is already in the vector
  // store, so a storage failure must not fail a request that otherwise succeeded.
  let objectKey: string | undefined;
  if (isS3Enabled) {
    try {
      objectKey = await uploadObject({
        key: buildObjectKey(file.originalname, `filings/${ownerId}`),
        body: file.buffer,
        contentType: file.mimetype,
      });
    } catch (err) {
      logger.error({ err, filename: file.originalname }, 'Archiving the filing to S3 failed');
    }
  }

  // Match on the filing's identity when the header gave us one, so re-ingesting the same
  // 10-K updates its row — and corrects its documentId — rather than adding a second under
  // whichever id the other path happens to derive. Falls back to documentId for a document
  // with no parsable header, which is the only identity available for it.
  const identity =
    citation.ticker && citation.form && citation.filing_date
      ? {
          ownerId,
          ticker: citation.ticker.toUpperCase(),
          form: citation.form,
          filingDate: citation.filing_date,
        }
      : { ownerId, documentId: indexed.document_id };

  const saved = await DocumentModel.findOneAndUpdate(
    identity,
    {
      ownerId,
      documentId: indexed.document_id,
      filename: file.originalname,
      chunks: indexed.chunks,
      sizeBytes: file.size,
      company: citation.company,
      ticker: citation.ticker,
      form: citation.form,
      filingDate: citation.filing_date,
      quarter: citation.quarter,
      cik: citation.cik,
      url: citation.url,
      ...(objectKey && { objectKey }),
    },
    { new: true, upsert: true, runValidators: true },
  );

  res.status(201).json(successResponse(saved, 'Document indexed'));
};

/**
 * A document in the bucket but not in the catalogue.
 *
 * The bulk ingest writes straight to S3 and the vector store, so those filings have no
 * Mongo row. They are still searchable and still openable, so the list would be lying by
 * omission if it showed only what the upload route happened to record.
 *
 * `documentId` is the slug the agent derives — `TICKER_FORM_DATE` — so the display
 * metadata can be read back off the key without opening the object.
 */
function fromSlug(documentId: string): Partial<DocumentAttrs> {
  const parts = documentId.split('_');
  const last = parts.at(-1) ?? '';
  if (parts.length !== 3 || !/^\d{4}-\d{2}-\d{2}$/.test(last)) return {};
  return { ticker: parts[0], form: parts[1], filingDate: last };
}

/** GET /api/documents — everything the caller can open, newest first. */
export const listDocuments: RequestHandler = async (req, res) => {
  const rows = await DocumentModel.find({ ownerId: req.authUser!.id })
    // Without this the list ships every filing's full text — megabytes to render a table.
    .select('-text')
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();

  const documents: Record<string, unknown>[] = rows.map((row) => ({
    ...row,
    source: 'catalogue',
  }));

  if (isS3Enabled) {
    try {
      const known = new Set(rows.map((row) => row.documentId));
      const objects = await listObjects('documents/', 500);

      for (const object of objects) {
        const documentId = (object.Key ?? '').slice('documents/'.length);
        if (!documentId || known.has(documentId)) continue;

        documents.push({
          // The key is the identity here; there is no Mongo _id to use.
          _id: documentId,
          documentId,
          filename: documentId,
          sizeBytes: object.Size ?? 0,
          createdAt: object.LastModified ?? new Date(0),
          // Unknown rather than zero: the chunk count lives on the row this has none of,
          // and a 0 would read as "indexed nothing".
          chunks: null,
          source: 'store',
          ...fromSlug(documentId),
        });
      }
    } catch (err) {
      // The catalogue half already succeeded; a bucket that cannot be listed should
      // narrow the list, not fail the request.
      logger.warn({ err }, 'Could not list the document bucket');
    }
  }

  documents.sort(
    (a, b) => new Date(b.createdAt as string).getTime() - new Date(a.createdAt as string).getTime(),
  );

  res.status(200).json(successResponse(documents, 'Documents retrieved'));
};

/**
 * GET /api/documents/:documentId — one filing, with its text, for the viewer.
 *
 * The text comes from the document bucket, which the agent writes on every ingest. That
 * is also why this does not require a catalogue row: a filing loaded by the bulk script
 * has no row, but its object exists, so the viewer can still open it.
 *
 * `text` on the row is read only as a fallback, for rows written before the bucket was
 * the store. Nothing writes it any more.
 */
export const getDocument: RequestHandler = async (req, res) => {
  const { documentId } = req.params;

  const row = await DocumentModel.findOne({
    ownerId: req.authUser!.id,
    documentId,
  }).lean();

  let text = row?.text;

  if (!text && isS3Enabled) {
    try {
      text = (await getObjectBuffer(`documents/${documentId}`)).toString('utf8');
    } catch (err) {
      // A missing object is an ordinary outcome for a filing that was never ingested;
      // only the unexpected kind is worth a log line.
      logger.debug({ err, documentId }, 'No stored original for this filing');
    }
  }

  if (!row && !text) throw new AppError('Filing not found', 404, 'NOT_FOUND');

  res.status(200).json(successResponse({ ...(row ?? { documentId }), text }, 'Filing retrieved'));
};
