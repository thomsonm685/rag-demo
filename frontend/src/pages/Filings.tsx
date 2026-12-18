import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import {
  ApiError,
  getDocument,
  listDocuments,
  uploadDocument,
  type IndexedDocument,
} from '@/lib/api.ts';
import { viewerDocumentId, viewerPath } from '@/lib/documents.ts';
import { cn } from '@/lib/utils.ts';

function formatSize(bytes: number | null | undefined): string {
  // Named, not blank: a filing read straight from the bucket has no catalogue row, so
  // its size is genuinely unknown rather than zero.
  if (bytes == null || Number.isNaN(bytes)) return 'unknown';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Split a filing around the cited passage so it can be marked in place.
 *
 * Matching is fuzzy on whitespace only: the chunk text came from the same file, so the
 * characters agree, but line wrapping does not survive the round trip. Anything cleverer
 * (fuzzy distance, token alignment) would cost far more than it buys — a miss simply
 * shows the document unmarked, which is still the right document.
 */
function locate(
  text: string,
  quote: string,
): { before: string; hit: string; after: string } | null {
  const needle = quote
    .replace(/^\[[^\]]*\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (needle.length < 12) return null;

  // Build a pattern that treats any run of whitespace in the document as a match for the
  // single spaces in the needle.
  const pattern = needle
    .slice(0, 300)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/ /g, '\\s+');

  const match = new RegExp(pattern, 'i').exec(text);
  if (!match) return null;

  return {
    before: text.slice(0, match.index),
    hit: match[0],
    after: text.slice(match.index + match[0].length),
  };
}

/** The filing corpus: a list on the left, the document itself on the right. */
export function FilingsPage() {
  const { documentId: routeParam } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  // The id may arrive in the path or, when it contains a slash, as `?doc=`.
  const documentId = viewerDocumentId(routeParam, params);
  const quote = params.get('q') ?? '';

  const [documents, setDocuments] = useState<IndexedDocument[]>([]);
  const [open, setOpen] = useState<IndexedDocument | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mark = useRef<HTMLElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setDocuments(await listDocuments());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The filing list did not load.');
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!documentId) {
      setOpen(null);
      return;
    }
    let cancelled = false;
    setError(null);
    void getDocument(documentId)
      .then((doc) => !cancelled && setOpen(doc))
      .catch((err: unknown) => {
        if (cancelled) return;
        setOpen(null);
        setError(
          err instanceof ApiError && err.status === 404
            ? 'That filing is not stored for viewing. Filings added by the bulk ingest script are searchable but not kept here — re-upload it to read it.'
            : 'That filing did not load.',
        );
      });
    return () => {
      cancelled = true;
    };
  }, [documentId]);

  // Bring the cited passage into view once the document has painted.
  useEffect(() => {
    if (open && quote) mark.current?.scrollIntoView({ block: 'center' });
  }, [open, quote]);

  const [dragging, setDragging] = useState(false);
  const [query, setQuery] = useState('');

  // Matches what the row actually shows, so searching for the text on screen finds it.
  // Bulk-ingested filings have the slug as their filename, which is why documentId is
  // not searched separately — it is the same string.
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? documents.filter((doc) =>
        [doc.filename, doc.company, doc.ticker, doc.form, doc.filingDate].some((field) =>
          field?.toLowerCase().includes(needle),
        ),
      )
    : documents;

  async function ingest(file: File) {
    setBusy(true);
    setError(null);
    setStatus(`Indexing ${file.name}…`);

    try {
      const saved = await uploadDocument(file);
      setStatus(`${saved.filename} is searchable — ${saved.chunks} passages indexed.`);
      await refresh();
      navigate(viewerPath(saved.documentId));
    } catch (err) {
      setStatus(null);
      setError(err instanceof ApiError ? err.message : 'The upload did not complete.');
    } finally {
      setBusy(false);
    }
  }

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared before awaiting, so re-selecting the same file fires change again.
    event.target.value = '';
    if (file) await ingest(file);
  }

  /**
   * Drag counter rather than a boolean.
   *
   * `dragleave` fires every time the pointer crosses into a child element, so toggling a
   * flag on it makes the drop zone flicker over anything with content in it. Counting
   * enters against leaves is the only reading that survives nesting.
   */
  const dragDepth = useRef(0);

  function onDragEnter(event: DragEvent<HTMLDivElement>) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function onDragLeave() {
    dragDepth.current -= 1;
    if (dragDepth.current <= 0) {
      dragDepth.current = 0;
      setDragging(false);
    }
  }

  async function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (busy) return;

    const files = [...event.dataTransfer.files];
    if (files.length === 0) return;
    if (files.length > 1) {
      setError('One filing at a time. Drop a single file.');
      return;
    }
    await ingest(files[0]!);
  }

  const located = open?.text && quote ? locate(open.text, quote) : null;

  return (
    <div
      className="relative flex h-full min-h-0"
      onDragEnter={onDragEnter}
      onDragOver={(e) => {
        // Without preventDefault on dragover the browser refuses the drop and opens the
        // file in a new tab instead.
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDragLeave={onDragLeave}
      onDrop={(e) => void onDrop(e)}
    >
      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-20 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-background/80">
          <p className="font-display text-lg font-semibold">Drop the filing to index it</p>
        </div>
      )}
      <div className="flex w-72 shrink-0 flex-col border-r border-border">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <span className="text-sm font-semibold">
            {needle ? `${visible.length} of ${documents.length}` : documents.length} filing
            {documents.length === 1 ? '' : 's'}
          </span>

          <div className="group relative">
            <button
              type="button"
              onClick={() => picker.current?.click()}
              disabled={busy}
              aria-label="Add a filing"
              className="grid size-9 place-items-center rounded-md border border-border transition-colors hover:border-primary hover:text-primary disabled:opacity-40"
            >
              <Plus className="size-5" />
            </button>
            {/* Wraps inside a fixed width rather than running on one line: the rail is
                18rem, and a nowrap tooltip anchored to its right edge is clipped by it. */}
            <span
              role="tooltip"
              className="pointer-events-none absolute right-0 top-full z-10 mt-2 w-48 rounded-md border border-border bg-card px-2 py-1.5 text-xs leading-snug text-muted-foreground opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
            >
              Add a filing
              <span className="mt-0.5 block font-mono text-[0.6875rem]">
                .txt, .html or .pdf, up to 25 MB. Drop one anywhere on this page.
              </span>
            </span>
          </div>

          <input
            ref={picker}
            id="file"
            type="file"
            className="sr-only"
            accept=".txt,.html,.htm,.pdf,text/plain,text/html,application/pdf"
            onChange={onFile}
            disabled={busy}
          />
        </div>

        {documents.length > 0 && (
          <div className="relative border-b border-border px-4 py-2.5">
            <Search className="pointer-events-none absolute left-6 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search filings"
              aria-label="Search filings by name"
              className="h-8 w-full rounded-md border border-border bg-transparent pl-7 pr-2 text-sm placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
          </div>
        )}

        {status && <p className="px-4 py-2 text-sm text-muted-foreground">{status}</p>}

        {documents.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            No filings yet. Use the plus button to add one, or run the bulk ingest from the agent.
          </p>
        ) : visible.length === 0 ? (
          <p className="px-4 py-3 text-sm text-muted-foreground">
            Nothing matches &ldquo;{query.trim()}&rdquo;.
          </p>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            {visible.map((doc) => (
              <button
                key={doc._id}
                type="button"
                onClick={() => navigate(viewerPath(doc.documentId))}
                className={cn(
                  'block w-full border-b border-border px-4 py-3 text-left transition-colors',
                  doc.documentId === documentId ? 'bg-muted' : 'hover:bg-muted/50',
                )}
              >
                <span className="flex items-baseline gap-2 font-mono text-xs">
                  <span className="text-foreground">{doc.ticker ?? '—'}</span>
                  <span className="text-muted-foreground">{doc.form ?? '—'}</span>
                  <span className="ml-auto text-muted-foreground">{doc.filingDate ?? ''}</span>
                </span>
                <span className="mt-1 flex items-baseline gap-2 text-sm text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate">{doc.company ?? doc.filename}</span>
                  {/* A missing chunk count is named, not blank: these filings are in the
                      bucket but have no catalogue row, so the count simply is not known. */}
                  {doc.source === 'store' && (
                    <span className="chip chip-quiet">Not catalogued</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto">
        {error && <p className="measure px-8 py-6 text-sm text-destructive">{error}</p>}

        {!open && !error && (
          <p className="px-8 py-6 text-sm text-muted-foreground">
            Select a filing to read it, or follow a reference from a chat answer to land on the
            cited passage.
          </p>
        )}

        {open && (
          <article className="px-8 py-6">
            <header className="mb-6 border-b border-border pb-4">
              <h1 className="text-xl">{open.company ?? open.filename ?? open.documentId}</h1>
              <p className="mt-1 flex flex-wrap gap-x-5 font-mono text-xs text-muted-foreground">
                <span className="text-foreground">{open.ticker ?? '—'}</span>
                <span>{open.form ?? '—'}</span>
                <span>{open.filingDate ?? '—'}</span>
                {open.chunks == null ? (
                  <span className="chip chip-quiet">Not catalogued</span>
                ) : (
                  <span>{open.chunks} passages</span>
                )}
                <span>{formatSize(open.sizeBytes)}</span>
                {open.url && (
                  <a
                    href={open.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    EDGAR
                  </a>
                )}
              </p>
            </header>

            {open.text ? (
              <pre className="whitespace-pre-wrap break-words font-mono text-[0.8125rem] leading-relaxed text-muted-foreground">
                {located ? (
                  <>
                    {located.before}
                    <mark
                      ref={mark}
                      className="bg-accent text-foreground outline outline-1 outline-primary"
                    >
                      {located.hit}
                    </mark>
                    {located.after}
                  </>
                ) : (
                  open.text
                )}
              </pre>
            ) : (
              <p className="text-sm text-muted-foreground">
                This filing was indexed before its text was kept. Re-upload it to read it here.
              </p>
            )}
          </article>
        )}
      </div>
    </div>
  );
}
