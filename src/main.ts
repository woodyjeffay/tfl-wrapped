import '@fontsource/hammersmith-one/latin-400.css';
import '@fontsource/cabin/latin-400.css';
import '@fontsource/cabin/latin-500.css';
import '@fontsource/cabin/latin-600.css';
import '@fontsource/cabin/latin-700.css';
import './style.css';

import { parseFiles, type InputFile } from './parse';
import { sampleFiles } from './sample';
import { estimateFromCommute } from './stats/commute';
import { computeStats } from './stats/stats';
import { initLanding, showUploadError } from './ui/landing';
import { initLine } from './ui/line';
import { renderResults, type View } from './ui/results';

document.documentElement.classList.add('js');

const main = document.getElementById('line')!;
const results = document.getElementById('results')!;
const remeasure = initLine(main);

function startAgain() {
  results.innerHTML = '';
  remeasure();
  window.scrollTo({ top: 0 });
  document.getElementById('title')?.focus?.();
}

function show(view: View) {
  renderResults(results, view, startAgain);
  remeasure();
  const heading = document.getElementById('s-journeys');
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  results.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  heading?.focus({ preventScroll: true });
}

function fromFiles(files: InputFile[], sample = false) {
  let report, stats;
  try {
    report = parseFiles(files);
    stats = computeStats(report.rows);
  } catch {
    // The parser is meant to report bad rows, not throw. If it ever does, say so plainly.
    showUploadError('Something in that file tripped us up, and we couldn’t read it.');
    return;
  }
  if (stats.journeys === 0) {
    const why = report.issues[0]?.reason ?? 'There were no journeys in it.';
    showUploadError(`We couldn’t find any journeys in ${files.length === 1 ? 'that file' : 'those files'}. ${why}`);
    return;
  }
  show({ stats, report, sample });
}

initLanding({
  onFiles: (files) => fromFiles(files),
  onCommute: (commute) => show({ stats: estimateFromCommute(commute), commute }),
});

// Made-up sample data for demos and screenshots, at the page address followed by #sample.
if (location.hash === '#sample') fromFiles(sampleFiles(), true);
