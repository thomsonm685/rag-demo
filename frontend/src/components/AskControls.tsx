import { DEPTHS, MAX_REFERENCES, MIN_REFERENCES, type Depth } from '@/lib/api.ts';

/**
 * The two knobs that change how an answer is produced, sitting under the composer.
 *
 * Native range inputs rather than a slider primitive: only six shadcn components are in
 * this project and two Radix packages, so a slider would be a new dependency for two
 * controls. These are styled with the same tokens as everything else.
 *
 * Both are disabled mid-answer. Changing them while one is in flight would show a setting
 * the running request is not using, which reads as the control being broken.
 */

const DEPTH_HINT: Record<Depth, string> = {
  brief: 'One search, a short answer',
  standard: 'A couple of searches, a working answer',
  deep: 'Searches repeatedly, writes at length',
};

export function AskControls({
  depth,
  references,
  onDepth,
  onReferences,
  disabled,
}: {
  depth: Depth;
  references: number;
  onDepth: (value: Depth) => void;
  onReferences: (value: number) => void;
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

      <label className="flex items-center gap-3">
        <span className="label shrink-0">References</span>
        <input
          type="range"
          min={MIN_REFERENCES}
          max={MAX_REFERENCES}
          step={1}
          value={references}
          disabled={disabled}
          onChange={(event) => onReferences(Number(event.target.value))}
          aria-label="How many passages each search returns"
          className="h-1 w-28 cursor-pointer appearance-none rounded-full bg-muted accent-primary disabled:opacity-40"
        />
        {/* Typeable as well as draggable. A slider is good for "a bit more" and bad for
            "exactly 30", and the second is a reasonable thing to want. */}
        <input
          type="number"
          min={MIN_REFERENCES}
          max={MAX_REFERENCES}
          step={1}
          value={references}
          disabled={disabled}
          aria-label="Number of passages per search"
          onChange={(event) => {
            // Clamped on change rather than on blur: typing 500 should visibly become 50
            // as you type, not silently differ from what was sent.
            const typed = Number(event.target.value);
            if (!Number.isFinite(typed)) return;
            onReferences(Math.max(MIN_REFERENCES, Math.min(MAX_REFERENCES, Math.round(typed))));
          }}
          className="h-6 w-14 shrink-0 rounded-md border border-input bg-transparent px-1.5 text-center font-mono text-xs tabular-nums focus:border-primary focus:outline-none disabled:opacity-40"
        />
      </label>

      <p className="label ml-auto hidden sm:block">{DEPTH_HINT[depth]}</p>
    </div>
  );
}
