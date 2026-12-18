import { Link } from 'react-router-dom';
import type { Citation } from '@/lib/api.ts';
import { viewerPath } from '@/lib/documents.ts';

/**
 * Where "Read the filing" goes: the in-app viewer, scrolled to the cited passage.
 *
 * The quote travels as a query parameter rather than a character offset — offsets break
 * the moment a document is re-ingested with different chunking, whereas the text finds
 * itself. Truncated to 300 characters because that is all the viewer matches on and URLs
 * should stay readable.
 */
function viewerLink(citation: Citation): string | null {
  if (!citation.document_id) return null;
  const quote = (citation.snippet ?? '')
    .replace(/^\[[^\]]*\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return viewerPath(citation.document_id, quote);
}

/**
 * Deep-link into the filing at the cited passage.
 *
 * Uses a URL text fragment (`#:~:text=`), so the browser scrolls to the quoted text and
 * highlights it with no server, no PDF viewer and no page-offset bookkeeping — EDGAR
 * serves these as plain HTML. Long passages use the `start,end` form rather than the whole
 * quote: an exact match of 900 characters fails on a single whitespace difference between
 * the extracted text and the rendered page, whereas two short anchors survive it.
 *
 * Firefox ignores fragments and simply opens the document, which is the right fallback.
 */
function edgarLink(citation: Citation): string | null {
  if (!citation.url) return null;

  const quote = (citation.snippet ?? '')
    // Drop the identity stamp we prepend to every chunk for retrieval — it is not in the
    // filing, so including it would match nothing.
    .replace(/^\[[^\]]*\]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (quote.length < 12) return citation.url;

  // `-` and `,` are syntax inside a text fragment, so they must stay encoded.
  const enc = (part: string) => encodeURIComponent(part).replace(/-/g, '%2D');
  const words = quote.split(' ');
  const target =
    words.length <= 12
      ? enc(quote)
      : `${enc(words.slice(0, 5).join(' '))},${enc(words.slice(-5).join(' '))}`;

  return `${citation.url}#:~:text=${target}`;
}

/**
 * The sources behind an answer, as a register.
 *
 * Numbered to match the margin numerals in the prose, so a claim can be traced to the
 * filing it came from. Deliberately not cards: ten citations as ten identical bordered
 * boxes buries the only thing that separates them, which is the figures. Hairline rules
 * and a fixed numeral column let the eye run down ticker, form and date as columns.
 */
export function Citations({
  citations,
  activeCitation,
  onHoverCitation,
}: {
  citations: Citation[];
  activeCitation?: number | null;
  onHoverCitation?: (n: number | null) => void;
}) {
  if (citations.length === 0) return null;

  return (
    <div className="register border-t border-border">
      {citations.map((citation, index) => {
        const n = index + 1;
        const link = edgarLink(citation);
        const viewer = viewerLink(citation);
        return (
          <div
            key={`${citation.document_id ?? 'doc'}-${index}`}
            id={`source-${n}`}
            data-selected={activeCitation === n}
            className="hover-elevate apparatus rounded-md py-3"
            onMouseEnter={() => onHoverCitation?.(n)}
            onMouseLeave={() => onHoverCitation?.(null)}
          >
            <div className="pt-0.5 text-right font-mono text-[11px] text-primary">{n}</div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 font-mono text-xs">
                <span className="text-foreground" title={citation.company ?? undefined}>
                  {citation.ticker ?? '—'}
                </span>
                <span className="text-muted-foreground">{citation.form ?? '—'}</span>
                <span className="text-muted-foreground">{citation.filing_date ?? '—'}</span>
                {/* A missing reading gets a chip too: a blank where a measurement should
                    be reads as zero, and the system has no empty cells. */}
                {typeof citation.score === 'number' ? (
                  <span className="ml-auto text-muted-foreground" title="Relevance">
                    {citation.score.toFixed(3)}
                  </span>
                ) : (
                  <span className="chip chip-quiet ml-auto">Not scored</span>
                )}
              </div>

              {citation.snippet && (
                // One line, clipped. Ten citations each running to three lines turns the
                // register into a wall and buries the figures that distinguish them; the
                // full passage is one click away in the viewer.
                <blockquote
                  className="band truncate text-sm text-muted-foreground"
                  title={citation.snippet.replace(/^\[[^\]]*\]\s*/, '')}
                >
                  {citation.snippet.replace(/^\[[^\]]*\]\s*/, '')}
                </blockquote>
              )}

              <div className="flex flex-wrap gap-x-5 font-mono text-xs">
                {/* New tab, same as the margin numerals: this link lives inside a modal,
                    so navigating in place would cost the reader both the dialog and the
                    conversation behind it. */}
                {viewer && (
                  <Link
                    to={viewer}
                    target="_blank"
                    rel="noopener"
                    title="Open the passage in the filing (new tab)"
                    className="text-primary underline-offset-4 hover:underline"
                  >
                    Open the passage
                  </Link>
                )}
                {link && (
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="text-muted-foreground underline-offset-4 hover:underline"
                  >
                    Read on EDGAR
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
