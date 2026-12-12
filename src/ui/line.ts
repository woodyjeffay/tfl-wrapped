/**
 * Draws the trunk line as the page scrolls. The line only ever grows: scrolling back up leaves it
 * drawn. A station is "reached" when the line passes its marker, which lets CSS reveal its stat.
 * With reduced motion the whole line is drawn at once and everything is visible from the start.
 */
export function initLine(main: HTMLElement): () => void {
  const trunk = main.querySelector<HTMLElement>('.trunk')!;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  let drawn = 0;
  let queued = false;

  const yIn = (el: Element) => el.getBoundingClientRect().top - main.getBoundingClientRect().top;

  let pending: HTMLElement[] = [];

  function update() {
    queued = false;
    const top = trunk.offsetTop;
    const endMark = main.querySelector('.terminus-end');
    const limit = endMark ? yIn(endMark) + 4 : main.scrollHeight;
    const target = reduce.matches ? limit : window.innerHeight * 0.7 - main.getBoundingClientRect().top;
    drawn = Math.min(limit, Math.max(drawn, target));

    // The trunk is laid out at full length once, then revealed by scaling, which the browser can
    // do without recalculating layout on every scroll frame.
    const full = Math.max(1, limit - top);
    const height = `${full}px`;
    if (trunk.style.height !== height) trunk.style.height = height;
    trunk.style.transform = `scaleY(${Math.min(1, Math.max(0, drawn - top) / full).toFixed(4)})`;

    // Only stations the line hasn't reached yet need checking.
    pending = pending.filter((stop) => {
      if (!stop.isConnected) return false;
      const mark = stop.querySelector(':scope > .tick, :scope > .ring, :scope > .terminus-end, :scope > .terminus');
      if (yIn(stop) <= drawn) stop.classList.add('near');
      const reached = !mark || yIn(mark) <= drawn;
      if (reached) stop.classList.add('reached');
      return !reached;
    });
  }

  const collect = () => {
    pending = [...main.querySelectorAll<HTMLElement>('.stop:not(.reached)')];
  };

  const schedule = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  reduce.addEventListener('change', schedule);
  new ResizeObserver(schedule).observe(main);
  collect();
  update();

  /** Call after the stations change, so the line is measured again from where the reader is. */
  return () => {
    drawn = Math.min(drawn, window.innerHeight * 0.7 - main.getBoundingClientRect().top);
    collect();
    schedule();
  };
}
