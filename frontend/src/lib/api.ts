/**
 * Typed access to the backend's response envelope.
 *
 * Every endpoint the app writes returns `{ success, message, data }` or
 * `{ success: false, error: { message, code } }`. `request()` unwraps the first and throws
 * the second as an `ApiError` carrying `code`, so callers branch on a stable machine code
 * rather than on display text.
 *
 * Paths are relative on purpose: the Vite dev server proxies /api to the backend and nginx
 * serves the same origin in production. An absolute URL here breaks both.
 */

export interface ApiErrorBody {
  message: string;
  code: string;
  details?: unknown;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(body: ApiErrorBody, status: number) {
    super(body.message);
    this.name = 'ApiError';
    this.code = body.code;
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    // The session is an httpOnly cookie; without this it is not sent.
    credentials: 'include',
    ...init,
  });

  const body = (await response.json().catch(() => null)) as
    | { success: true; data: T }
    | { success: false; error: ApiErrorBody }
    | null;

  if (!response.ok || !body || body.success === false) {
    const error = body && body.success === false ? body.error : null;
    throw new ApiError(
      error ?? { message: `Request failed (${response.status})`, code: 'UNKNOWN' },
      response.status,
    );
  }

  return body.data;
}

// --- Chat --------------------------------------------------------------------

export interface Citation {
  document_id?: string | null;
  company?: string | null;
  ticker?: string | null;
  form?: string | null;
  filing_date?: string | null;
  quarter?: string | null;
  url?: string | null;
  score?: number | null;
  snippet?: string | null;
}

export interface ChatAnswer {
  response: string;
  citations: Citation[];
  threadId: string | null;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

/** How hard the agent looks, and how much it writes. */
export type Depth = 'brief' | 'standard' | 'deep';

export const DEPTHS: Depth[] = ['brief', 'standard', 'deep'];
export const MIN_REFERENCES = 1;
export const MAX_REFERENCES = 50;
export const DEFAULT_REFERENCES = 10;
export const DEFAULT_DEPTH: Depth = 'standard';

// --- Reports -------------------------------------------------------------------

export type ReportStatus = 'generating' | 'ready' | 'failed';

export interface ReportSummary {
  _id: string;
  title: string;
  shareId: string;
  status: ReportStatus;
  error?: string | null;
  /** Readable: stored encrypted, decrypted for the owner. See models/Report.ts. */
  passcode: string | null;
  revokedAt: string | null;
  viewCount: number;
  createdAt: string;
  threadId?: string;
}

/** A report with its document. `html` is empty until `status` is 'ready'. */
export interface Report extends ReportSummary {
  html: string;
}

/** What `POST /api/reports` returns — immediately, before the document exists. */
export interface StartedReport {
  _id: string;
  title: string;
  shareId: string;
  passcode: string;
  status: ReportStatus;
  createdAt: string;
}

export function createReport(payload: {
  messages?: ChatTurn[];
  instruction?: string;
  documentIds?: string[];
  depth?: Depth;
  threadId?: string;
}): Promise<StartedReport> {
  return request<StartedReport>('/api/reports', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function listReports(): Promise<ReportSummary[]> {
  return request<ReportSummary[]>('/api/reports');
}

/**
 * The passcode for a report you own, looked up by its share id.
 *
 * Throws for anyone else, exactly as it does for a share id that does not exist — so
 * this cannot be used to discover whose links are whose.
 */
export function ownPasscodeFor(shareId: string): Promise<{ passcode: string }> {
  return request<{ passcode: string }>(`/api/reports/share/${shareId}/passcode`);
}

export function getReport(id: string): Promise<Report> {
  return request<Report>(`/api/reports/${id}`);
}

export function replacePasscode(id: string): Promise<{ passcode: string }> {
  return request<{ passcode: string }>(`/api/reports/${id}/passcode`, { method: 'POST' });
}

export function stopSharing(id: string): Promise<unknown> {
  return request(`/api/reports/${id}`, { method: 'DELETE' });
}

/** Public. No session — the passcode is the credential. */
export function checkShare(shareId: string): Promise<{ exists: boolean }> {
  return request<{ exists: boolean }>(`/api/share/${shareId}`);
}

export function unlockShare(
  shareId: string,
  passcode: string,
): Promise<{ title: string; html: string; createdAt: string }> {
  return request(`/api/share/${shareId}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ passcode }),
  });
}

/** PUT /api/user/:id — first and last name. Email changes are refused by the server. */
export function updateProfile(
  userId: string,
  payload: { firstName: string; lastName: string },
): Promise<unknown> {
  return request(`/api/user/${userId}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/** PUT /api/user/:id/settings — a partial update; omitted fields are left alone. */
export function updateSettings(
  userId: string,
  payload: {
    themePreference?: 'light' | 'dark';
    defaultDepth?: Depth;
    defaultReferences?: number;
  },
): Promise<unknown> {
  return request(`/api/user/${userId}/settings`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function askAgent(payload: {
  messages: ChatTurn[];
  threadId?: string | null;
  depth?: Depth;
  references?: number;
}): Promise<ChatAnswer> {
  return request<ChatAnswer>('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    // Fields are listed explicitly rather than spread, so adding one to the payload type
    // without adding it here fails to compile instead of vanishing silently in transit.
    body: JSON.stringify({
      messages: payload.messages,
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
      ...(payload.depth ? { depth: payload.depth } : {}),
      ...(payload.references !== undefined ? { references: payload.references } : {}),
    }),
  });
}

// --- Documents ---------------------------------------------------------------

export interface IndexedDocument {
  text?: string;
  /**
   * Where the list found it. `catalogue` has a Mongo row (uploaded through the app);
   * `store` is in the document bucket only, which is how the bulk ingest leaves them.
   */
  source?: 'catalogue' | 'store';
  _id: string;
  documentId: string;
  filename: string;
  chunks: number | null;
  company?: string;
  ticker?: string;
  form?: string;
  filingDate?: string;
  quarter?: string;
  url?: string;
  sizeBytes: number;
  createdAt: string;
}

export function listDocuments(): Promise<IndexedDocument[]> {
  return request<IndexedDocument[]>('/api/documents');
}

/** One filing including its text. The list endpoint omits text; this is the viewer's. */
export function getDocument(documentId: string): Promise<IndexedDocument> {
  return request<IndexedDocument>(`/api/documents/${encodeURIComponent(documentId)}`);
}

export function uploadDocument(file: File): Promise<IndexedDocument> {
  const form = new FormData();
  form.append('file', file);
  // No content-type header — the browser sets the multipart boundary.
  return request<IndexedDocument>('/api/documents', { method: 'POST', body: form });
}

// --- Conversations ------------------------------------------------------------

export interface ThreadSummary {
  _id: string;
  title: string;
  updatedAt: string;
}

export interface Thread extends ThreadSummary {
  messages: { role: 'user' | 'assistant'; content: string; citations?: Citation[] }[];
}

export function listThreads(): Promise<ThreadSummary[]> {
  return request<ThreadSummary[]>('/api/conversations');
}

export function getThread(id: string): Promise<Thread> {
  return request<Thread>(`/api/conversations/${id}`);
}

export function saveThread(payload: {
  id?: string;
  messages: { role: string; content: string; citations?: Citation[] }[];
}): Promise<Thread> {
  return request<Thread>('/api/conversations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function deleteThread(id: string): Promise<{ id: string }> {
  return request<{ id: string }>(`/api/conversations/${id}`, { method: 'DELETE' });
}

// --- Corpus ------------------------------------------------------------------

export interface Corpus {
  filings: number;
  companies: number;
  passages: number;
  firstYear: string | null;
  lastYear: string | null;
  tickers: string[];
}

/** Public — /overview shows these to someone who has no account yet. */
export function getCorpus(): Promise<Corpus> {
  return request<Corpus>('/api/corpus');
}
