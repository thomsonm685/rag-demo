/**
 * The rule that decides whether the chat keeps following a streaming answer.
 *
 * The case that matters is the third one: a smooth scroll to the bottom passes through
 * many frames that are nowhere near the bottom, and a naive "am I at the bottom?" test
 * turns following off during the page's own animation — the exact bug this rule exists
 * to avoid.
 */
import { describe, expect, it } from 'vitest';
import { nextPinned, type ScrollFrame } from './follow.ts';

/** A 600px viewport looking at 4000px of content; `y` is scrollTop. */
const frame = (y: number, lastY: number): ScrollFrame => ({
  y,
  lastY,
  scrollHeight: 4000,
  clientHeight: 600,
});

// Bottom is y = 3400. Anything past 3320 counts as the bottom.
describe('nextPinned', () => {
  it('stays pinned while sitting at the bottom', () => {
    expect(nextPinned(true, frame(3400, 3400))).toBe(true);
  });

  it('releases when the reader scrolls up', () => {
    expect(nextPinned(true, frame(2600, 3400))).toBe(false);
  });

  it('does NOT release during a smooth scroll down to the bottom', () => {
    // The animation walks through frames far from the bottom, moving downward.
    let pinned = true;
    for (const [y, lastY] of [
      [1200, 1000],
      [1900, 1200],
      [2600, 1900],
      [3100, 2600],
      [3400, 3100],
    ] as const) {
      pinned = nextPinned(pinned, frame(y, lastY));
    }
    expect(pinned).toBe(true);
  });

  it('stays released while the reader keeps reading further up', () => {
    let pinned = nextPinned(true, frame(2600, 3400));
    pinned = nextPinned(pinned, frame(2000, 2600));
    // New tokens grow the document; that is not a scroll and must not re-pin.
    pinned = nextPinned(pinned, frame(2000, 2000));
    expect(pinned).toBe(false);
  });

  it('re-pins when the reader scrolls back down to the bottom', () => {
    let pinned = nextPinned(true, frame(2000, 3400));
    expect(pinned).toBe(false);
    pinned = nextPinned(pinned, frame(3400, 2000));
    expect(pinned).toBe(true);
  });

  it('treats "nearly the bottom" as the bottom', () => {
    // 3340 is 60px from the end — inside the 80px slack.
    expect(nextPinned(false, frame(3340, 3400))).toBe(true);
  });

  it('ignores a sub-pixel jitter upward', () => {
    // Elastic overscroll and rounding produce tiny negative deltas mid-stream.
    expect(nextPinned(true, frame(2698.5, 2700))).toBe(true);
  });
});
