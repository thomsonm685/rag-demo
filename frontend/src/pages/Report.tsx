import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getThread, type Citation, type Thread } from '@/lib/api.ts';
import { Markdown } from '@/components/Markdown.tsx';

/**
 * One answer, formatted to print.
 *
 * Opened in its own tab, with a button that prints it. The browser's print engine
 * handles pagination, widows, hyphenation and font rendering better than a JavaScript
 * PDF library, costs nothing in bundle weight, and produces a file the reader chooses
 * where to put — so "export as PDF" is "Save as PDF" in a dialog they already know.
 *
 * References go at the bottom, numbered to match the markers left in the prose. A memo
 * that arrives without them is the thing this product exists not to produce.
 */

function sourceLine(citation: Citation): string {
  return (
    [citation.company, citation.ticker, citation.form, citation.filing_date]
      .filter(Boolean)
      .join(' · ') ||
    citation.document_id ||
    'Unknown source'
  );
}

export function ReportPage() {
  const { threadId, index } = useParams();
  const [thread, setThread] = useState<Thread | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!threadId) return;
    void getThread(threadId)
      .then(setThread)
      .catch(() => setError('That conversation could not be loaded.'));
  }, [threadId]);

  const at = Number(index ?? 0);
  const answer = thread?.messages[at];
  // The question is whatever the reader asked immediately before this answer.
  const question = at > 0 ? thread?.messages[at - 1] : undefined;

  useEffect(() => {
    if (!answer) return;
    // The filename the browser proposes comes from the title, so this is also what the
    // saved PDF ends up called.
    document.title = (question?.content ?? 'Haystack report').slice(0, 70);
  }, [answer, question]);

  if (error) return <p className="p-10 text-sm">{error}</p>;
  if (!thread) return <p className="p-10 text-sm">Preparing the report…</p>;
  if (!answer) return <p className="p-10 text-sm">That answer is not in this conversation.</p>;

  const citations = answer.citations ?? [];

  return (
    <main className="report mx-auto max-w-[46rem] px-10 py-10">
      {/* Printing is a click, not something the page does to you on arrival. Seeing the
          report first is the point — it is the last chance to notice the answer is not
          the one you wanted before it becomes a file. Hidden when printing. */}
      <div className="no-print mb-8 flex items-center justify-between gap-4 rounded-lg border border-border bg-card px-4 py-3">
        <p className="text-sm text-muted-foreground">
          Print to PDF from your browser&rsquo;s dialog — choose &ldquo;Save as PDF&rdquo;.
        </p>
        <button
          type="button"
          onClick={() => window.print()}
          className="hover-elevate shrink-0 rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
        >
          Save as PDF
        </button>
      </div>

      <header className="report-head mb-8 border-b border-border pb-4">
        <p className="label">Haystack · research with receipts</p>
        <p className="label">
          {new Date().toLocaleDateString(undefined, {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </p>
      </header>

      {question && <h1 className="mb-6 text-xl leading-snug">{question.content}</h1>}

      <div className="prose">
        <Markdown>{answer.content}</Markdown>
      </div>

      {citations.length > 0 && (
        <section className="mt-10 border-t border-border pt-5">
          <h2 className="mb-3 text-base">References</h2>
          <ol className="space-y-2">
            {citations.map((citation, i) => (
              // Kept whole across a page break: a reference split over two pages is
              // harder to follow than one pushed to the next.
              <li key={i} className="reference flex gap-3 text-sm">
                <span data-figure className="w-6 shrink-0 text-muted-foreground">
                  {i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block">{sourceLine(citation)}</span>
                  {citation.url && (
                    <span className="block break-all text-xs text-muted-foreground">
                      {citation.url}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <p className="label mt-10 border-t border-border pt-4">
        Generated from SEC filings. Every claim above is numbered to the passage it came from.
      </p>
    </main>
  );
}
