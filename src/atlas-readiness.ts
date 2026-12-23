/** Read-only compatibility adapter for the pinned Atlas 1.4.0 DOM signal.
 * Never interprets coordinates, changes physics, or equates elapsed time with readiness.
 * A missing signal remains pending; the host shows a non-blocking long-wait hint.
 */
export function watchAtlasReady(
  element: HTMLElement,
  signal: AbortSignal,
  ready: () => void,
): () => void {
  const ownerWindow = element.ownerDocument.defaultView ?? window;
  let timer: number | undefined;
  let frame: number | undefined;
  let stopped = false;
  let observer: MutationObserver | undefined;
  const isReady = () => Boolean(element.querySelector(
    '[data-physics-ready="true"] canvas',
  ));
  const stop = () => {
    stopped = true;
    observer?.disconnect();
    ownerWindow.clearTimeout(timer);
    if (frame !== undefined) ownerWindow.cancelAnimationFrame(frame);
    signal.removeEventListener("abort", stop);
  };
  const check = () => {
    if (stopped) return;
    if (!isReady()) {
      if (!observer) timer = ownerWindow.setTimeout(check, 500);
      return;
    }
    observer?.disconnect();
    // Let the initialized renderer paint before removing the host message.
    frame = ownerWindow.requestAnimationFrame(() => {
      frame = ownerWindow.requestAnimationFrame(() => {
        if (stopped) return;
        if (!isReady()) { observe(); return; }
        stop();
        ready();
      });
    });
  };
  if (signal.aborted) { stop(); return stop; }
  signal.addEventListener("abort", stop, { once: true });
  const observe = () => {
    if (!ownerWindow.MutationObserver) {
      timer = ownerWindow.setTimeout(check, 0);
      return;
    }
    observer ??= new ownerWindow.MutationObserver(check);
    observer.observe(element, {
      childList: true, subtree: true, attributes: true, attributeFilter: ["data-physics-ready"],
    });
    check();
  };
  observe();
  return stop;
}

/** Give the loading message a paint opportunity before synchronous component work. */
export function afterLoadingPaint(element: HTMLElement, signal: AbortSignal): Promise<void> {
  const ownerWindow = element.ownerDocument.defaultView ?? window;
  return new Promise((resolve, reject) => {
    let frame: number | undefined;
    const abort = () => {
      if (frame !== undefined) ownerWindow.cancelAnimationFrame(frame);
      signal.removeEventListener("abort", abort);
      reject(new DOMException("Cancelled", "AbortError"));
    };
    if (signal.aborted) { abort(); return; }
    signal.addEventListener("abort", abort, { once: true });
    frame = ownerWindow.requestAnimationFrame(() => {
      frame = ownerWindow.requestAnimationFrame(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      });
    });
  });
}
