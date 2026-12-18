import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import { Markdown } from '@/components/Markdown.tsx';

/**
 * An answer, set as a document with its citations in the margin.
 *
 * The agent is prompted to mark claims inline as [1], [2]. Leaving those in the prose
 * litters the sentence with brackets; dropping them loses the attribution. So they are
 * lifted out: each paragraph's markers move to the margin column beside it, and the prose
 * reads clean.
 *
 * Paragraph granularity rather than per-line, because CSS cannot tell you where a line
 * broke — and paragraph is the unit a critical edition annotates anyway.
 */

const MARKER = /\[(\d{1,3})\]/g;

interface Block {
  text: string;
  markers: number[];
}

function parse(answer: string): Block[] {
  return (
    answer
      // Split on blank lines only, so a bulleted list stays one block and renders as a
      // list rather than as several one-line paragraphs.
      .split(/\n{2,}/)
      .map((raw) => raw.trim())
      .filter(Boolean)
      .map((paragraph) => {
        const markers = [...paragraph.matchAll(MARKER)].map((m) => Number(m[1]));
        return {
          // Strip the markers and tidy the space they leave behind, including before
          // punctuation — "disruption [2][5]." would otherwise become "disruption ."
          text: paragraph
            .replace(MARKER, '')
            .replace(/\s+([.,;:)])/g, '$1')
            .replace(/[ \t]{2,}/g, ' ')
            .trim(),
          markers: [...new Set(markers)].sort((a, b) => a - b),
        };
      })
  );
}

export function Answer({
  text,
  activeCitation,
  onHoverCitation,
  hrefForCitation,
}: {
  text: string;
  activeCitation: number | null;
  onHoverCitation: (n: number | null) => void;
  /**
   * Where a single numeral goes. Given, the numeral becomes a real link to that one
   * passage in the filing viewer, opened in a new tab — checking a source should not cost
   * you the conversation you were reading. The References button is the other half of the
   * pair: one numeral is one passage, the button is all of them.
   */
  hrefForCitation?: (n: number) => string | null;
}) {
  const blocks = useMemo(() => parse(text), [text]);

  return (
    <div className="space-y-5">
      {blocks.map((block, index) => (
        <div key={index} className="apparatus">
          <div className="markers flex flex-wrap items-start gap-x-1 pt-px sm:flex-col sm:items-end sm:gap-x-0">
            {block.markers.map((n) => {
              const href = hrefForCitation?.(n);
              const shared = {
                className: 'marker',
                'data-active': activeCitation === n,
                onMouseEnter: () => onHoverCitation(n),
                onMouseLeave: () => onHoverCitation(null),
                onFocus: () => onHoverCitation(n),
                onBlur: () => onHoverCitation(null),
                // Says "new tab" out loud: opening one unannounced is disorienting for
                // anyone who cannot see it happen.
                'aria-label': `Open source ${n} in the filing, in a new tab`,
                title: `Open source ${n} in the filing (new tab)`,
              };

              return href ? (
                // target on a react-router Link makes it fall through to a normal browser
                // navigation rather than a client-side one, which is what opens the tab.
                // `noopener` is implied by target="_blank" in current browsers; stated
                // anyway so the intent survives a future refactor.
                <Link key={n} to={href} target="_blank" rel="noopener" {...shared}>
                  {n}
                </Link>
              ) : (
                <button
                  key={n}
                  type="button"
                  {...shared}
                  onClick={() =>
                    document
                      .getElementById(`source-${n}`)
                      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
                  }
                >
                  {n}
                </button>
              );
            })}
          </div>

          <div className="measure">
            <Markdown>{block.text}</Markdown>
          </div>
        </div>
      ))}
    </div>
  );
}
