import { useEffect, useMemo, useRef } from 'react';
import { cn } from '@/lib/utils.ts';

/**
 * A filing rendered as pages.
 *
 * The source is one unbroken string — nothing in the data knows where a page ended in
 * the original document, and the SEC text export does not preserve it. So the pages here
 * are honest fiction: fixed-length slices, numbered, set on a sheet with margins. The
 * point is not to reproduce the printed filing, it is to stop a quarter of a million
 * characters arriving as one wall of monospace.
 *
 * Slicing happens on paragraph boundaries where possible. Cutting mid-sentence to hit an
 * exact character count makes the page break feel like a bug rather than a page break.
 */

/** Target characters per sheet. Roughly a printed page at this type size. */
const PAGE = 3200;

export interface Marked {
  before: string;
  hit: string;
  after: string;
}

function paginate(text: string): string[] {
  const pages: string[] = [];
  let at = 0;

  while (at < text.length) {
    if (text.length - at <= PAGE * 1.3) {
      // The tail: a 200-character final page looks like a mistake, so anything within a
      // third of a page of the end stays with the page before it.
      pages.push(text.slice(at));
      break;
    }

    // Prefer a paragraph break, then a line break, then give up and cut on the count.
    const window = text.slice(at, at + PAGE);
    const para = window.lastIndexOf('\n\n');
    const line = window.lastIndexOf('\n');
    const cut = para > PAGE * 0.5 ? para + 2 : line > PAGE * 0.5 ? line + 1 : PAGE;

    pages.push(text.slice(at, at + cut));
    at += cut;
  }

  return pages.length ? pages : [''];
}

export function Sheets({ text, marked }: { text: string; marked: Marked | null }) {
  const pages = useMemo(() => paginate(text), [text]);
  const mark = useRef<HTMLElement>(null);

  // Which page the highlight landed on, by character offset. Without this the mark could
  // be a hundred thousand characters down and nothing would bring it into view.
  const hitPage = useMemo(() => {
    if (!marked) return -1;
    const offset = marked.before.length;
    let seen = 0;
    for (let i = 0; i < pages.length; i += 1) {
      seen += pages[i]!.length;
      if (offset < seen) return i;
    }
    return -1;
  }, [marked, pages]);

  useEffect(() => {
    if (hitPage >= 0) mark.current?.scrollIntoView({ block: 'center' });
  }, [hitPage, text]);

  // Where the highlight sits inside its own page, so only that page is split.
  const local = useMemo(() => {
    if (!marked || hitPage < 0) return null;
    const before = pages.slice(0, hitPage).reduce((total, page) => total + page.length, 0);
    const start = marked.before.length - before;
    const page = pages[hitPage]!;
    return {
      before: page.slice(0, start),
      hit: page.slice(start, start + marked.hit.length),
      after: page.slice(start + marked.hit.length),
    };
  }, [marked, hitPage, pages]);

  return (
    <div className="space-y-6 py-6">
      {pages.map((page, index) => (
        <article
          key={index}
          className={cn(
            'sheet mx-auto w-full max-w-[52rem] rounded-sm border border-border bg-card px-12 py-10',
            // The page carrying the citation is lifted by lightness, never a shadow.
            index === hitPage && 'ring-1 ring-primary/40',
          )}
        >
          <pre className="whitespace-pre-wrap break-words font-mono text-[0.8125rem] leading-[1.75] text-foreground/80">
            {index === hitPage && local ? (
              <>
                {local.before}
                <mark
                  ref={mark}
                  className="bg-accent text-foreground outline outline-1 outline-primary"
                >
                  {local.hit}
                </mark>
                {local.after}
              </>
            ) : (
              page
            )}
          </pre>

          <footer className="mt-8 flex items-baseline justify-between border-t border-border pt-3">
            <span className="label">{index === hitPage ? 'Cited passage' : ''}</span>
            <span data-figure className="text-xs text-muted-foreground">
              {index + 1} / {pages.length}
            </span>
          </footer>
        </article>
      ))}
    </div>
  );
}
