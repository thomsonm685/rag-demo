import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { Citations } from '@/components/Citations.tsx';
import type { Citation } from '@/lib/api.ts';

/**
 * The sources behind one answer, in a dialog.
 *
 * Ten citations rendered under every answer pushed the conversation off the screen — the
 * thing a reader came for ended up above the fold only when the sources were short. They
 * are still one click away. A single margin numeral does something different — it links
 * straight to that one passage in the filing viewer — so this is the "show me all of
 * them" half of the pair.
 *
 * A native <dialog> rather than a div: the browser handles the focus trap, the backdrop,
 * Escape, and returning focus to whatever opened it.
 */
export function ReferencesDialog({
  citations,
  open,
  onClose,
}: {
  citations: Citation[];
  open: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      // Escape fires `close`; a click on the backdrop lands on the dialog itself.
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
      className="m-auto w-[min(46rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-0 text-foreground backdrop:bg-black/60"
    >
      <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3">
        <h2 className="font-display text-base font-semibold">
          References
          <span className="ml-3 font-mono text-xs font-normal text-muted-foreground">
            {citations.length}
          </span>
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close references"
          className="hover-elevate rounded-md p-1.5 text-muted-foreground"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="max-h-[70vh] overflow-y-auto px-5 py-2">
        <Citations citations={citations} />
      </div>
    </dialog>
  );
}
