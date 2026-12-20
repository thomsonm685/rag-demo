const STAGES: [string, string][] = [
  ['Haystack', 'loaded once'],
  ['Passages', 'tagged with company, form, date'],
  ['Your question', 'in plain English'],
  ['Answer + sources', 'numbered to the filing'],
];

/**
 * Four stages, left to right. Deliberately not the engineering diagram — a partner needs
 * the shape of it, and /docs carries the one with the signing and the vector store in it.
 */
export function FlowDiagram() {
  return (
    <ol className="grid gap-3 sm:grid-cols-4">
      {STAGES.map(([title, sub], i) => (
        <li key={title} className="relative rounded-lg border border-border bg-card p-5">
          <span className="font-mono text-xs text-primary">{String(i + 1).padStart(2, '0')}</span>
          <p className="mt-2 font-display text-base font-semibold">{title}</p>
          <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
          {i < STAGES.length - 1 && (
            <span
              aria-hidden="true"
              className="absolute -right-3 top-1/2 hidden -translate-y-1/2 font-mono text-muted-foreground sm:block"
            >
              ›
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
