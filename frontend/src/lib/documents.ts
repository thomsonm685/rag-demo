/**
 * Addressing a filing in the viewer.
 *
 * `documentId` is the agent's, and the two ingest paths derive it differently — the bulk
 * script uses the file's path relative to its directory, the upload route uses a slug
 * built from the filing header. So this treats it as an opaque string and never assumes a
 * shape.
 *
 * One shape it genuinely cannot carry is a slash: a path segment ends at `/`, and an
 * encoded `%2F` is rejected or silently decoded by a good share of servers and proxies. An
 * id containing one is therefore passed as a query parameter instead, and the viewer reads
 * whichever arrived.
 */

const VIEWER_ROOT = '/filings';

export function viewerPath(documentId: string, quote?: string | null): string {
  const search = new URLSearchParams();
  if (quote) search.set('q', quote.slice(0, 300));

  if (documentId.includes('/')) {
    search.set('doc', documentId);
    return `${VIEWER_ROOT}?${search.toString()}`;
  }

  const query = search.toString();
  return `${VIEWER_ROOT}/${encodeURIComponent(documentId)}${query ? `?${query}` : ''}`;
}

/** The id the viewer should open, from whichever place it arrived. */
export function viewerDocumentId(
  param: string | undefined,
  search: URLSearchParams,
): string | undefined {
  return param ?? search.get('doc') ?? undefined;
}
