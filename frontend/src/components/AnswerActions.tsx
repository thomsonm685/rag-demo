import { useState } from 'react';
import { Check, Copy, FileDown } from 'lucide-react';
import type { Citation } from '@/lib/api.ts';

/**
 * What you can do with an answer once you have it.
 *
 * Copy takes the references with it. An answer pasted into a memo without its sources is
 * the exact thing this product exists not to produce, so the clipboard carries the
 * numbered list too.
 *
 * Export opens the print view in a new tab, which then calls `print()` itself. The
 * browser's own engine handles page breaks, widows and font rendering better than
 * anything hand-built, and it costs no bundle weight.
 */

function asText(question: string, answer: string, citations: Citation[]): string {
  const sources = citations.map((citation, index) => {
    const label = [citation.ticker, citation.form, citation.filing_date].filter(Boolean).join(' ');
    return `[${index + 1}] ${label || citation.document_id || 'unknown source'}${
      citation.url ? ` — ${citation.url}` : ''
    }`;
  });

  return [
    question && `Q: ${question}`,
    '',
    answer,
    '',
    sources.length ? 'References' : '',
    ...sources,
  ]
    .filter((line) => line !== undefined)
    .join('\n')
    .trim();
}

export function AnswerActions({
  question,
  answer,
  citations,
  threadId,
  index,
}: {
  question: string;
  answer: string;
  citations: Citation[];
  threadId?: string;
  index: number;
}) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(asText(question, answer, citations));
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard access can be refused outright; silently doing nothing is better than
      // an error dialog for something the reader can still do by selecting the text.
    }
  }

  // The report reads the thread back from the API, so it only works on a saved thread.
  // Before the first save there is nothing at a URL to print.
  const canExport = Boolean(threadId);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => void copy()}
        className="hover-elevate bordered flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm"
        aria-label="Copy the answer with its references"
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? 'Copied' : 'Copy'}
      </button>

      {canExport && (
        <a
          href={`/report/${threadId}/${index}`}
          target="_blank"
          rel="noopener"
          className="hover-elevate bordered flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm"
        >
          <FileDown className="size-3.5" />
          PDF
        </a>
      )}
    </div>
  );
}
