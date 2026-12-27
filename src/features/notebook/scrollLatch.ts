/**
 * Wheel latching, as in browsers and IDEA: a wheel gesture that starts over the notebook keeps
 * scrolling the notebook even when a scrollable code cell or output passes under the pointer;
 * one that starts inside such a block scrolls that block. A pause ends the gesture.
 */
const GESTURE_GAP_MS = 260;
const LINE_PX = 40;

function canScroll(el: HTMLElement, dy: number): boolean {
  if (el.scrollHeight <= el.clientHeight + 1) return false;
  const style = getComputedStyle(el);
  if (!/(auto|scroll)/.test(style.overflowY)) return false;
  return dy < 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1;
}

/** The innermost element between `target` and `outer` (exclusive) that can scroll by `dy`. */
function innerScroller(target: EventTarget | null, outer: HTMLElement, dy: number): HTMLElement | null {
  for (let el = target instanceof HTMLElement ? target : null; el && el !== outer; el = el.parentElement) {
    if (canScroll(el, dy)) return el;
  }
  return null;
}

export function installScrollLatch(host: HTMLElement, outer: () => HTMLElement | null): () => void {
  let last = 0;
  let latched: "outer" | "inner" | null = null;
  const onWheel = (event: WheelEvent) => {
    const scroller = outer();
    if (!scroller || event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const now = performance.now();
    if (now - last > GESTURE_GAP_MS) {
      latched = innerScroller(event.target, scroller, event.deltaY) ? "inner" : "outer";
    }
    last = now;
    if (latched !== "outer" || !scroller.contains(event.target as Node)) return;
    if (!innerScroller(event.target, scroller, event.deltaY)) return; // nothing inner to steal it
    event.preventDefault();
    const scale = event.deltaMode === 1 ? LINE_PX : event.deltaMode === 2 ? scroller.clientHeight : 1;
    scroller.scrollTop += event.deltaY * scale;
  };
  host.addEventListener("wheel", onWheel, { capture: true, passive: false });
  return () => host.removeEventListener("wheel", onWheel, { capture: true });
}
