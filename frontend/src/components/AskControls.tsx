import { DEPTHS, type Depth } from '@/lib/api.ts';

/**
 * The controls under the composer.
 *
 * Native inputs rather than a slider or checkbox primitive: only six shadcn components
 * are in this project and two Radix packages, so either would be a new dependency for
 * two controls. These are styled with the same tokens as everything else.
 *
 * Depth is disabled mid-answer — changing it while a request is in flight would show a
 * setting that request is not using, which reads as the control being broken. Following
 * is not: it governs this page's scrolling, not the run, so it stays usable exactly when
 * it is most wanted.
 *
 * The references control used to live here. It is hidden rather than removed: the value
 * is still held and still sent, it simply cannot be changed from the UI while its
 * ceiling is unreliable. Depth is the honest knob until then. Restoring it is a matter
 * of putting the input back and passing the props through again.
 */

const DEPTH_HINT: Record<Depth, string> = {
  brief: 'One search, a short answer',
  standard: 'A couple of searches, a working answer',
  deep: 'Searches repeatedly, writes at length',
};

export function AskControls({
  depth,
  onDepth,
  follow,
  onFollow,
  disabled,
}: {
  depth: Depth;
  onDepth: (value: Depth) => void;
  follow: boolean;
  onFollow: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-3">
      <label className="flex items-center gap-3">
        <span className="label shrink-0">Depth</span>
        <input
          type="range"
          min={0}
          max={DEPTHS.length - 1}
          step={1}
          value={DEPTHS.indexOf(depth)}
          disabled={disabled}
          // The index comes from the input's own min/max, so it is always in range — but
          // noUncheckedIndexedAccess does not know that, and a silent undefined here
          // would send no depth at all.
          onChange={(event) => onDepth(DEPTHS[Number(event.target.value)] ?? depth)}
          aria-label="How deeply to research the answer"
          // The accessible value is the word, not the index — "2 of 3" tells a screen
          // reader nothing about what it selected.
          aria-valuetext={depth}
          className="h-1 w-28 cursor-pointer appearance-none rounded-full bg-muted accent-primary disabled:opacity-40"
        />
        <span className="w-16 shrink-0 font-mono text-xs capitalize">{depth}</span>
      </label>

      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={follow}
          onChange={(event) => onFollow(event.target.checked)}
          className="size-3.5 cursor-pointer accent-primary"
        />
        <span className="label">Follow the answer</span>
      </label>

      <p className="label ml-auto hidden sm:block">{DEPTH_HINT[depth]}</p>
    </div>
  );
}
