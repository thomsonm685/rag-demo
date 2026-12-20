import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils.ts';
import type { Step } from '@/lib/stream.ts';

/**
 * What the agent is doing, while it does it.
 *
 * This replaces a static "Searching the filings…" line. The difference matters more than
 * it sounds: a question that takes thirty seconds with no signal reads as broken, and the
 * same thirty seconds reads as thorough when you can see four searches going out.
 *
 * Collapses once the answer is complete. During the run it is the most interesting thing
 * on screen; afterwards it is provenance, and the answer should have the space.
 */
export function RunSteps({ steps, streaming }: { steps: Step[]; streaming?: boolean }) {
  const [open, setOpen] = useState(false);
  if (steps.length === 0) return null;

  const done = steps.filter((step) => step.phase !== 'started').length;
  const show = streaming || open;

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        disabled={streaming}
        className="label flex items-center gap-1.5 disabled:cursor-default"
        aria-expanded={show}
      >
        {!streaming && (
          <ChevronRight className={cn('size-3 transition-transform', open && 'rotate-90')} />
        )}
        {streaming ? `Searching — ${done} of ${steps.length} done` : `${steps.length} searches`}
      </button>

      {show && (
        <ol className="register mt-2 border-l border-border pl-3">
          {steps.map((step) => (
            <li key={step.id} className="rise flex flex-wrap items-baseline gap-x-2 py-1.5 text-xs">
              <span
                aria-hidden="true"
                className={cn(
                  'size-1.5 shrink-0 rounded-full',
                  step.phase === 'started' && 'animate-pulse bg-primary',
                  step.phase === 'finished' && 'bg-muted-foreground',
                  step.phase === 'failed' && 'bg-[hsl(var(--critical))]',
                )}
              />
              {step.ticker && <span className="font-mono text-foreground">{step.ticker}</span>}
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {step.query ?? 'searching'}
              </span>
              {step.phase === 'finished' && (
                <span data-figure className="text-muted-foreground">
                  {step.passages} passages · {((step.ms ?? 0) / 1000).toFixed(1)}s
                </span>
              )}
              {step.phase === 'failed' && <span className="chip chip-flag">failed</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
