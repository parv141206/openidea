/**
 * Wheel latching, as in browsers and IDEA: a wheel gesture that starts over the notebook keeps
 * scrolling the notebook even when a scrollable code cell or output passes under the pointer;
 * one that starts inside a block that can scroll that way scrolls that block. A pause ends the
 * gesture. We route every vertical wheel event ourselves: WebKitGTK's own latching sticks to
 * blocks that cannot scroll vertically (e.g. a CodeMirror scroller that only scrolls sideways)
 * and stalls at a block's end, which made the notebook hang mid-scroll.
 */
const GESTURE_GAP_MS = 220;
const LINE_PX = 40;

function scrollableY(el: HTMLElement): boolean {
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  return /(auto|scroll)/.test(getComputedStyle(el).overflowY);
}

function canScroll(el: HTMLElement, dy: number): boolean {
  if (!scrollableY(el)) return false;
  return dy < 0 ? el.scrollTop > 0.5 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
}

/** The innermost element between `target` and `outer` (exclusive) that can scroll by `dy`. */
function innerScroller(target: EventTarget | null, outer: HTMLElement, dy: number): HTMLElement | null {
  for (let el = target instanceof HTMLElement ? target : null; el && el !== outer; el = el.parentElement) {
    if (canScroll(el, dy)) return el;
  }
  return null;
}

/** Eases large (mouse wheel) steps over a few frames; small (touchpad) deltas apply directly. */
class Smoother {
  private pending = new Map<HTMLElement, number>();
  private frame = 0;

  push(el: HTMLElement, dy: number) {
    if (Math.abs(dy) < 24 && !this.pending.has(el)) {
      el.scrollTop += dy;
      return;
    }
    this.pending.set(el, (this.pending.get(el) ?? 0) + dy);
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    for (const [el, left] of this.pending) {
      const step = Math.abs(left) <= 1.5 ? left : left * 0.32;
      const before = el.scrollTop;
      el.scrollTop = before + step;
      const rest = left - step;
      // Stop at an edge (nothing moved) or when done.
      if (Math.abs(rest) < 0.5 || el.scrollTop === before) this.pending.delete(el);
      else this.pending.set(el, rest);
    }
    if (this.pending.size) this.frame = requestAnimationFrame(this.tick);
  };

  stop() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.pending.clear();
  }
}

export function installScrollLatch(host: HTMLElement, outer: () => HTMLElement | null): () => void {
  let last = 0;
  let latched: HTMLElement | null = null;
  const smoother = new Smoother();
  const onWheel = (event: WheelEvent) => {
    const scroller = outer();
    if (!scroller || event.ctrlKey || event.deltaY === 0) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return; // sideways: leave it native
    if (!scroller.contains(event.target as Node)) return;
    const now = performance.now();
    if (now - last > GESTURE_GAP_MS || !latched || !latched.isConnected) {
      latched = innerScroller(event.target, scroller, event.deltaY) ?? scroller;
    }
    last = now;
    event.preventDefault();
    const scale = event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? latched.clientHeight : 1;
    smoother.push(latched, event.deltaY * scale);
  };
  host.addEventListener("wheel", onWheel, { capture: true, passive: false });
  return () => {
    smoother.stop();
    host.removeEventListener("wheel", onWheel, { capture: true });
  };
}
