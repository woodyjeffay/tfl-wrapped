import type { MonthStat, Projection, Row, Stats } from '../types';

const isJourney = (r: Row) => r.kind === 'rail' || r.kind === 'bus';

/** Minutes between two HH:MM times, allowing for a journey that runs past midnight. */
export function minutesBetween(start: string, end: string): number {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const diff = toMin(end) - toMin(start);
  return diff < 0 ? diff + 1440 : diff;
}

/** Every YYYY-MM from first to last inclusive. */
export function monthRange(first: string, last: string): string[] {
  const out: string[] = [];
  let y = Number(first.slice(0, 4));
  let m = Number(first.slice(5, 7));
  const endY = Number(last.slice(0, 4));
  const endM = Number(last.slice(5, 7));
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    if (++m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

/** A first or last month counts as full if the data reaches within this many days of its edge. */
export const EDGE_DAYS = 4;
/** Histories spanning this many months or more are treated as a year, so nothing is projected. */
export const YEAR_MONTHS = 11;

const daysInMonth = (key: string) => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)), 0)).getUTCDate();

/**
 * Months the history fully covers. Months in the middle always count. The first and last count
 * only if the data starts or ends within a few days of the month's edge, so a history that starts
 * on the 20th doesn't drag the monthly average down.
 */
export function fullMonths(months: MonthStat[], period: { from: string; to: string }): MonthStat[] {
  const startGap = Number(period.from.slice(8, 10)) - 1;
  return months.filter((m, i) => {
    if (i === 0 && startGap > EDGE_DAYS) return false;
    if (i === months.length - 1 && daysInMonth(m.key) - Number(period.to.slice(8, 10)) > EDGE_DAYS) return false;
    return true;
  });
}

/** Scale a short history up to a year, from its full months. Undefined for a year or more, or no full month. */
export function project(months: MonthStat[], period: { from: string; to: string }): Projection | undefined {
  if (months.length >= YEAR_MONTHS) return undefined;
  const full = fullMonths(months, period);
  if (full.length === 0) return undefined;
  const scale = 12 / full.length;
  return {
    months: full.map((m) => m.key),
    monthJourneys: full.map((m) => m.journeys),
    scale,
    journeys: Math.round(full.reduce((sum, m) => sum + m.journeys, 0) * scale),
    spent: Math.round(full.reduce((sum, m) => sum + m.spent, 0) * scale),
  };
}

function top<T>(counts: Map<string, { item: T; count: number }>): { item: T; count: number } | undefined {
  let best: { item: T; count: number } | undefined;
  for (const entry of counts.values()) if (!best || entry.count > best.count) best = entry;
  return best;
}

export function computeStats(rows: Row[]): Stats {
  const journeys = rows.filter(isJourney);
  const spent = rows.reduce((sum, r) => sum + r.amount, 0);

  const empty: Stats = {
    estimated: false,
    journeys: 0,
    railJourneys: 0,
    busJourneys: 0,
    perWeek: 0,
    months: [],
    pairs: [],
    spent,
    freeJourneys: 0,
    incomplete: 0,
  };
  if (rows.length === 0) return empty;

  const dates = rows.map((r) => r.date).sort();
  const period = { from: dates[0], to: dates[dates.length - 1] };

  const monthMap = new Map<string, MonthStat>();
  for (const key of monthRange(period.from, period.to)) monthMap.set(key, { key, journeys: 0, spent: 0 });
  for (const r of rows) {
    const m = monthMap.get(r.date.slice(0, 7))!;
    m.spent += r.amount;
    if (isJourney(r)) m.journeys++;
  }
  const months = [...monthMap.values()];
  const busiestMonth = months.reduce<MonthStat | undefined>(
    (best, m) => (m.journeys > 0 && (!best || m.journeys > best.journeys) ? m : best),
    undefined,
  );

  const pairs = new Map<string, { item: { from: string; to: string }; count: number }>();
  const stations = new Map<string, { item: string; count: number }>();
  let longest: Stats['longest'];
  let minutesTotal = 0;
  let timed = 0;
  for (const r of journeys) {
    if (r.kind !== 'rail') continue;
    for (const name of [r.from, r.to]) {
      if (!name) continue;
      const s = stations.get(name);
      if (s) s.count++;
      else stations.set(name, { item: name, count: 1 });
    }
    if (!r.from || !r.to) continue;
    const key = `${r.from}→${r.to}`;
    const p = pairs.get(key);
    if (p) p.count++;
    else pairs.set(key, { item: { from: r.from, to: r.to }, count: 1 });

    if (r.start && r.end && !r.incomplete) {
      const minutes = minutesBetween(r.start, r.end);
      minutesTotal += minutes;
      timed++;
      if (!longest || minutes > longest.minutes) longest = { from: r.from, to: r.to, minutes, date: r.date };
    }
  }
  const topPair = top(pairs);
  const topStation = top(stations);

  const days = (Date.parse(period.to) - Date.parse(period.from)) / 86_400_000 + 1;
  const weeks = Math.max(1, days / 7);

  return {
    estimated: false,
    period,
    journeys: journeys.length,
    railJourneys: journeys.filter((r) => r.kind === 'rail').length,
    busJourneys: journeys.filter((r) => r.kind === 'bus').length,
    perWeek: journeys.length / weeks,
    months,
    busiestMonth,
    topJourney: topPair ? { ...topPair.item, count: topPair.count } : undefined,
    topStation: stations.size > 2 && topStation ? { name: topStation.item, count: topStation.count } : undefined,
    longest,
    pairs: [...pairs.values()].map((p) => ({ ...p.item, count: p.count })),
    minutes: timed > 0 ? minutesTotal : undefined,
    timedJourneys: timed > 0 ? timed : undefined,
    stationCount: stations.size,
    spent,
    freeJourneys: journeys.filter((r) => r.amount === 0 && r.capped).length,
    incomplete: journeys.filter((r) => r.incomplete).length,
    projection: project(months, period),
  };
}
