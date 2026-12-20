/**
 * The moment between a correct passcode and the document.
 *
 * The report is already in hand by the time this shows, so the pause is deliberate: a
 * document that snaps into place gives no signal that anything was checked, and the
 * whole point of a passcode is that something was. The tick draws rather than appears —
 * see `.seal-tick` in index.css.
 *
 * Suppressed to a still tick under prefers-reduced-motion by the global rule, which is
 * the right outcome: the confirmation is the mark, not the drawing of it.
 */
export function Sealed({ label = 'Unlocked' }: { label?: string }) {
  return (
    <div className="grid min-h-screen place-items-center px-6" role="status" aria-live="polite">
      <div className="flex flex-col items-center gap-4">
        <svg
          viewBox="0 0 48 48"
          className="seal size-16"
          aria-hidden="true"
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="24" cy="24" r="21" strokeOpacity="0.25" />
          <path className="seal-tick" d="M14 24.5 L21 31.5 L34 17" />
        </svg>
        <p className="label">{label}</p>
      </div>
    </div>
  );
}
