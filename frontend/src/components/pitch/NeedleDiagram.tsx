/**
 * The haystack, drawn to scale.
 *
 * Every bar is a page of a 10-K; one carries the answer. Stating "two hundred pages, one
 * sentence" asks the reader to imagine it — drawing it does not.
 */
export function NeedleDiagram() {
  const rows = 10;
  const cols = 20;
  const hit = 7 * cols + 12;

  return (
    <svg
      viewBox="0 0 420 108"
      className="w-full"
      role="img"
      aria-label="A two-hundred-page filing, with the one relevant passage marked"
    >
      {Array.from({ length: rows * cols }, (_, i) => (
        <rect
          key={i}
          x={(i % cols) * 21}
          y={Math.floor(i / cols) * 10.8}
          width={17}
          height={7}
          rx={1}
          fill={i === hit ? 'hsl(var(--primary))' : 'hsl(var(--border))'}
        />
      ))}
    </svg>
  );
}
