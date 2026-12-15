import type { InputFile } from '../parse';
import { STATIONS, findStation } from '../parse/stations';
import { peakFare, type CommuteInput } from '../stats/commute';

/** Joined below ground, and counted by TfL as a single station. */
const ONE_STATION = ['Bank', 'Monument'];
const MAX_FILES = 40;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

interface Handlers {
  /** Called once the reader starts on either way in, so anything slow can begin loading. */
  onStart(): void;
  onFiles(files: InputFile[]): void;
  onCommute(input: CommuteInput): void;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export function showUploadError(message: string) {
  const el = $('upload-error');
  el.textContent = message;
  el.hidden = message === '';
}

export function initLanding(handlers: Handlers) {
  // ---- upload ----
  const input = $<HTMLInputElement>('files');
  const drop = $('drop');

  async function take(list: FileList | File[] | null | undefined) {
    const files = [...(list ?? [])];
    if (files.length === 0) return;
    showUploadError('');
    // A month of journeys is a few kilobytes. These limits stop a wrong or huge file freezing the page.
    if (files.length > MAX_FILES) return showUploadError(`That’s ${files.length} files. Choose up to ${MAX_FILES} at a time.`);
    const tooBig = files.find((f) => f.size > MAX_FILE_BYTES);
    if (tooBig) return showUploadError('One of those files is over 5 MB, which is too big to be a journey history.');
    try {
      // file.text() reads from disk into memory. Nothing leaves the browser.
      const read = await Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() })));
      handlers.onFiles(read);
    } catch {
      showUploadError('We couldn’t open that file. Try downloading it again.');
    }
    input.value = '';
  }

  input.addEventListener('change', () => void take(input.files));
  const start = () => handlers.onStart();
  drop.addEventListener('pointerenter', start, { once: true });
  drop.addEventListener('dragenter', start, { once: true });
  input.addEventListener('focus', start, { once: true });
  $('commute').addEventListener('focusin', start, { once: true });
  for (const type of ['dragenter', 'dragover'] as const) {
    drop.addEventListener(type, (e) => {
      e.preventDefault();
      drop.classList.add('over');
    });
  }
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    void take(e.dataTransfer?.files);
  });

  // ---- commute ----
  const list = $('station-list');
  list.append(
    ...STATIONS.map((s) => {
      const option = document.createElement('option');
      option.value = s.n;
      return option;
    }),
  );

  const from = $<HTMLInputElement>('c-from');
  const to = $<HTMLInputElement>('c-to');
  const days = $<HTMLInputElement>('c-days');
  const weeks = $<HTMLInputElement>('c-weeks');
  const fare = $<HTMLInputElement>('c-fare');
  const hint = $('c-fare-hint');
  const error = $('commute-error');
  let fareEdited = false;
  fare.addEventListener('input', () => (fareEdited = fare.value !== ''));

  /** A fare belongs to a pair of stations, so choosing different stations replaces even a typed one. */
  function suggestFare(stationsChanged = false) {
    const a = findStation(from.value);
    const b = findStation(to.value);
    if (stationsChanged) fareEdited = false;
    if (!a || !b || fareEdited) return;
    const pence = peakFare(a, b);
    if (pence === undefined) {
      fare.value = '';
      hint.textContent = 'We don’t hold fares for stations outside Zones 1 to 6. Enter your usual single fare.';
    } else {
      fare.value = (pence / 100).toFixed(2);
      const viaOne = a.z.includes(1) || b.z.includes(1);
      hint.textContent = `Peak pay-as-you-go fare for your zones${viaOne ? '' : ', on a route that avoids Zone 1'}. Change it if yours is different.`;
    }
  }
  from.addEventListener('change', () => suggestFare(true));
  to.addEventListener('change', () => suggestFare(true));

  $<HTMLFormElement>('commute').addEventListener('submit', (e) => {
    e.preventDefault();
    suggestFare();
    const a = findStation(from.value);
    const b = findStation(to.value);
    const d = Number(days.value);
    const w = Number(weeks.value);
    const f = Number(fare.value);

    let problem = '';
    if (!a) problem = 'Choose a start station from the list.';
    else if (!b) problem = 'Choose an end station from the list.';
    else if (a === b) problem = 'Start and end are the same station.';
    else if (ONE_STATION.includes(a.n) && ONE_STATION.includes(b.n)) problem = 'Bank and Monument are one station. Choose a different start or end.';
    else if (!Number.isInteger(d) || d < 1 || d > 7) problem = 'Days a week should be between 1 and 7.';
    else if (!Number.isInteger(w) || w < 1 || w > 52) problem = 'Weeks a year should be between 1 and 52.';
    else if (fare.value === '' || !(f > 0) || f > 50) problem = 'Enter your single fare in pounds, for example 3.60.';

    error.textContent = problem;
    error.hidden = problem === '';
    if (problem) return;
    handlers.onCommute({ from: a!.n, to: b!.n, daysPerWeek: d, weeksPerYear: w, fare: Math.round(f * 100) });
  });
}
