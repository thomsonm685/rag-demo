/** Every company in the corpus, as itself. Breadth is easier to see than to state. */
export function CoverageGrid({ tickers }: { tickers: string[] }) {
  if (tickers.length === 0) return null;

  return (
    <div
      className="grid grid-cols-6 gap-1.5 sm:grid-cols-9 lg:grid-cols-14"
      aria-label={`${tickers.length} companies indexed`}
    >
      {tickers.map((t) => (
        <span key={t} className="ticker">
          {t}
        </span>
      ))}
    </div>
  );
}
