import type { Metrics } from '@/lib/stream.ts';

/**
 * What the answer cost, in time and in evidence.
 *
 * Deliberately a quiet footer rather than a panel: it is the sort of thing you look at
 * when an answer seems slow or thin, and ignore the rest of the time.
 *
 * `otherMs` is named "thinking" rather than "generation" because that is what it honestly
 * is — everything that was not retrieval, including queueing, not just the model writing.
 */

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export function RunMetrics({ metrics }: { metrics: Metrics }) {
  const parts: [string, string][] = [
    ['total', seconds(metrics.totalMs)],
    ...(metrics.ttftMs !== null
      ? ([['first word', seconds(metrics.ttftMs)]] as [string, string][])
      : []),
    ['retrieval', seconds(metrics.retrievalMs)],
    ['thinking', seconds(metrics.otherMs)],
    ['searches', String(metrics.searches)],
    ['passages', String(metrics.passages)],
  ];

  return (
    <dl className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
      {parts.map(([label, value]) => (
        <div key={label} className="flex items-baseline gap-1.5">
          <dt className="label">{label}</dt>
          <dd data-figure className="text-xs text-muted-foreground">
            {value}
          </dd>
        </div>
      ))}
      <dd className="label ml-auto">{metrics.model.replace(/^anthropic:/, '')}</dd>
    </dl>
  );
}
