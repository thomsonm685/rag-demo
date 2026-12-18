/**
 * A filing that has been ingested into the vector store.
 *
 * The chunks and their embeddings live in the S3 Vector Bucket; this collection is the
 * catalogue plus the readable original — what was uploaded, by whom, what it was
 * identified as, and the text itself so the viewer can show it.
 *
 * The text lives here rather than in S3 because a filing is a few hundred KB against
 * Mongo's 16MB document ceiling, and keeping it beside its metadata means the viewer is
 * one query with no second service to configure. Set AWS_S3_BUCKET as well if you want an
 * archive of the original bytes; that path is separate and still best-effort.
 */
import { Schema, model, type Model } from 'mongoose';

export interface DocumentAttrs {
  /** The agent's slug, e.g. `AAPL_10-K_2022-10-28`. Stable across re-ingests. */
  documentId: string;
  /** Better Auth user id — an opaque string, never an ObjectId. */
  ownerId: string;
  filename: string;
  chunks: number;
  company?: string;
  ticker?: string;
  form?: string;
  filingDate?: string;
  quarter?: string;
  cik?: string;
  url?: string;
  /** Set when the file was also archived to S3; absent when storage is off. */
  objectKey?: string;
  sizeBytes: number;
  /**
   * LEGACY. The decoded filing, inlined into the row before the document bucket existed.
   * Nothing writes it any more — `GET /api/documents/:documentId` reads the object from
   * S3 — and it is read only so rows written earlier still open. Safe to drop once those
   * are re-ingested.
   */
  text?: string;
}

const documentSchema = new Schema<DocumentAttrs>(
  {
    documentId: { type: String, required: true, index: true },
    ownerId: { type: String, required: true, index: true },
    filename: { type: String, required: true, trim: true },
    chunks: { type: Number, required: true },
    company: { type: String, trim: true },
    ticker: { type: String, trim: true, uppercase: true, index: true },
    form: { type: String, trim: true },
    filingDate: { type: String, trim: true },
    quarter: { type: String, trim: true },
    cik: { type: String, trim: true },
    url: { type: String, trim: true },
    objectKey: { type: String, trim: true },
    sizeBytes: { type: Number, required: true },
    text: { type: String },
  },
  { timestamps: true },
);

// `documentId` is the agent's id for the document and doubles as its key in the document
// bucket, so it must be unique per owner.
documentSchema.index({ ownerId: 1, documentId: 1 }, { unique: true });

// The filing's own identity, which is what actually makes two rows a duplicate.
//
// `documentId` alone is not enough: the bulk ingest and the upload route derive it
// differently (a filename against a slug), so the same 10-K ingested both ways produces
// two ids and, under the index above, two rows claiming one filing. Ticker + form + date
// come from the filing's own header and agree whichever path parsed it.
//
// Partial rather than plain sparse: a document with no parsable header has all three
// absent, and several of those must be allowed to coexist.
documentSchema.index(
  { ownerId: 1, ticker: 1, form: 1, filingDate: 1 },
  {
    unique: true,
    partialFilterExpression: {
      ticker: { $type: 'string' },
      form: { $type: 'string' },
      filingDate: { $type: 'string' },
    },
  },
);

export const DocumentModel: Model<DocumentAttrs> = model<DocumentAttrs>('Document', documentSchema);

export default DocumentModel;
