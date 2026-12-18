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

export function askAgent(payload: {
  messages: ChatTurn[];
  threadId?: string | null;
}): Promise<ChatAnswer> {
  return request<ChatAnswer>('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: payload.messages,
      ...(payload.threadId ? { threadId: payload.threadId } : {}),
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
