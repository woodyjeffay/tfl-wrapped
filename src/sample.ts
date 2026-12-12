import type { InputFile } from './parse';

/**
 * Made-up journey history in the same layout as a contactless export, one file per month.
 * It goes through the real parser, so the demo exercises the same path as an upload.
 * The numbers come from a fixed seed, so the demo is the same every time.
 */
export function sampleFiles(): InputFile[] {
  let seed = 20261212;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];
  const pad = (n: number) => String(n).padStart(2, '0');
  const clock = (mins: number) => `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;
  const span = (start: number, length: number) => `${clock(start)} - ${clock(start + length)}`;

  const home = 'Walthamstow Central';
  const work = 'Oxford Circus';
  const evenings = ['Brixton', 'Angel', 'Camden Town', 'Kings Cross St Pancras (Underground)', 'London Bridge (London Underground)', 'Highbury & Islington'];
  const weekends = ['Greenwich', 'Richmond', 'Hampstead', 'Canary Wharf (London Underground)', 'Stratford', 'Notting Hill Gate', 'Crystal Palace'];
  const header = 'Date,Time,Journey,Charge (GBP),Capped,Notes';
  const byMonth = new Map<string, string[]>();

  const day = new Date(Date.UTC(2025, 11, 1));
  const end = Date.UTC(2026, 10, 30);
  let incompleteLeft = 3;

  for (; day.getTime() <= end; day.setUTCDate(day.getUTCDate() + 1)) {
    const y = day.getUTCFullYear();
    const m = day.getUTCMonth() + 1;
    const d = day.getUTCDate();
    const date = `${pad(d)}/${pad(m)}/${y}`;
    const key = `${y}-${pad(m)}`;
    const rows = byMonth.get(key) ?? [];
    byMonth.set(key, rows);
    const add = (time: string, journey: string, charge: number, capped = false, note = '') =>
      rows.push([date, time, journey.includes(',') ? `"${journey}"` : journey, (-charge).toFixed(2), capped ? 'Y' : 'N', note].join(','));

    const weekday = day.getUTCDay() >= 1 && day.getUTCDay() <= 5;
    const holiday = (m === 12 && d > 22) || (m === 1 && d < 3) || (m === 8 && d > 7 && d < 24);
    const inOffice = weekday && !holiday && rand() < (m === 8 ? 0.6 : 0.82);

    if (inOffice) {
      add(span(8 * 60 + 5 + Math.floor(rand() * 35), 27 + Math.floor(rand() * 6)), `${home} to ${work}`, 3.6);
      const out = rand() < 0.28;
      if (out) {
        const place = pick(evenings);
        add(span(18 * 60 + Math.floor(rand() * 40), 12 + Math.floor(rand() * 14)), `${work} to ${place}`, 3.1);
        if (incompleteLeft > 0 && rand() < 0.03) {
          incompleteLeft--;
          add(`${clock(22 * 60 + 40)} - --:--`, `${place} to Unknown`, 9.4, false, 'You may have been charged a maximum fare for this journey because we have no record of where you touched in/out.');
        } else {
          add(span(22 * 60 + Math.floor(rand() * 80), 30 + Math.floor(rand() * 15)), `${place} to ${home}`, rand() < 0.3 ? 0 : 3.1, true);
        }
      } else {
        add(span(17 * 60 + 20 + Math.floor(rand() * 70), 27 + Math.floor(rand() * 8)), `${work} to ${home}`, 3.6);
      }
      if (rand() < 0.1) add(clock(13 * 60 + Math.floor(rand() * 50)), `Bus Journey, Route ${pick(['73', '55', '98', '390'])}`, 1.75);
    } else if (!weekday && rand() < (holiday ? 0.25 : 0.5)) {
      const place = pick(weekends);
      const leave = 10 * 60 + Math.floor(rand() * 180);
      add(span(leave, 35 + Math.floor(rand() * 25)), `${home} to ${place}`, 3.1);
      add(span(leave + 240 + Math.floor(rand() * 200), 35 + Math.floor(rand() * 25)), `${place} to ${home}`, 3.1);
      if (rand() < 0.2) add(clock(leave + 150), `Bus Journey, Route ${pick(['188', '129', '65', '46'])}`, 1.75);
    } else if (rand() < 0.07) {
      add(clock(11 * 60 + Math.floor(rand() * 400)), `Bus Journey, Route ${pick(['W15', '34', '123'])}`, 1.75);
    }
  }

  return [...byMonth].map(([key, rows]) => ({
    name: `sample-${key}.csv`,
    text: [header, ...rows, ''].join('\r\n'),
  }));
}
