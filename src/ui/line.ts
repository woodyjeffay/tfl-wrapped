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

  function update() {
    queued = false;
    const top = trunk.offsetTop;
    const endMark = main.querySelector('.terminus-end');
    const limit = endMark ? yIn(endMark) + 4 : main.scrollHeight;
    const target = reduce.matches ? limit : window.innerHeight * 0.7 - main.getBoundingClientRect().top;
    drawn = Math.min(limit, Math.max(drawn, target));
    trunk.style.height = `${Math.max(0, drawn - top)}px`;

    for (const stop of main.querySelectorAll<HTMLElement>('.stop')) {
      const mark = stop.querySelector(':scope > .tick, :scope > .ring, :scope > .terminus-end, :scope > .terminus');
      if (yIn(stop) <= drawn) stop.classList.add('near');
      if (mark && yIn(mark) <= drawn) stop.classList.add('reached');
    }
  }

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
  update();

  /** Call after the stations change, so the line is measured again from where the reader is. */
  return () => {
    drawn = Math.min(drawn, window.innerHeight * 0.7 - main.getBoundingClientRect().top);
    schedule();
  };
}
