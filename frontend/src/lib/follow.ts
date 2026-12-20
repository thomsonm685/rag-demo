/**
 * Should the stream keep riding the bottom?
 *
 * Reading back through an answer while it is still being written must not be fought by
 * the page, and the obvious rule — "follow while the view is near the bottom" — does not
 * work. A smooth programmatic scroll spends its entire animation far from the bottom, so
 * every frame of the page's own scrolling would read as the reader having left, and
 * following would switch itself off the moment it started.
 *
 * Direction is unambiguous instead. Nothing in the chat ever scrolls the view *up*, so an
 * upward movement can only have come from the reader. Arriving back at the bottom re-pins,
 * which is what makes the behaviour feel automatic rather than modal: scroll up to read,
 * scroll back down to resume.
 */

/** How close to the bottom still counts as the bottom, in pixels. */
export const BOTTOM_SLACK = 80;

export interface ScrollFrame {
  /** Current scrollTop. */
  y: number;
  /** scrollTop at the previous event. */
  lastY: number;
  scrollHeight: number;
  clientHeight: number;
}

export function nextPinned(pinned: boolean, frame: ScrollFrame): boolean {
  const { y, lastY, scrollHeight, clientHeight } = frame;
  // A two-pixel deadband: sub-pixel rounding and elastic overscroll both produce tiny
  // negative deltas that are not a reader scrolling up.
  const movedUp = y < lastY - 2;
  const atBottom = scrollHeight - y - clientHeight < BOTTOM_SLACK;
  if (atBottom) return true;
  if (movedUp) return false;
  return pinned;
}
