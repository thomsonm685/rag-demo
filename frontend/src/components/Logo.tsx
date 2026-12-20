/**
 * The Haystack lock-up: an ear of wheat, and the word set thick and leaning.
 *
 * The mark is drawn in strokes rather than filled shapes. Filled kernels merge into an
 * unreadable blob once the mark is under about twenty pixels, which is most of the places
 * it actually appears — the header, a browser tab, a favicon. Strokes keep their gaps.
 *
 * The top chevron is the accent colour. That is the whole idea in one detail: the needle
 * you were looking for, found, and part of the stack rather than floating beside it.
 *
 * `currentColor` throughout, so the mark takes the colour of whatever it sits in and
 * works in both themes without a second asset.
 */

export function HaystackMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" role="img" aria-label="Haystack" className={className}>
      <g transform="skewX(-8)" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round">
        <path d="M16 28.5V9" />
        <path d="M16 25.5 10.8 21.2M16 25.5 21.2 21.2" />
        <path d="M16 20.2 10.8 15.9M16 20.2 21.2 15.9" />
        <path d="M16 14.9 10.8 10.6M16 14.9 21.2 10.6" />
        {/* The needle. Its own group so `currentColor` resolves to the accent. */}
        <g className="text-primary">
          <path d="M16 9.6 11.6 6M16 9.6 20.4 6" />
        </g>
      </g>
    </svg>
  );
}

/**
 * Mark plus word. Sizes from the inherited font size, so one `text-*` class scales the
 * whole lock-up and the mark can never drift out of proportion with the word.
 */
export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex select-none items-center gap-[0.42em] ${className}`}>
      <HaystackMark className="size-[1.3em] flex-none" />
      <span
        className="font-display font-extrabold leading-none tracking-[-0.015em]"
        style={{ transform: 'skewX(-9deg)' }}
      >
        haystack
      </span>
    </span>
  );
}
