import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseFiles } from '../src/parse';
import { findStation } from '../src/parse/stations';
import { estimateFromCommute, peakFare, spread } from '../src/stats/commute';
import { computeStats, fullMonths, minutesBetween, monthRange, project } from '../src/stats/stats';
import type { MonthStat } from '../src/types';

const fixture = (name: string) => ({
  name,
  text: readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8'),
});
const all = parseFiles(['09', '10', '11'].map((m) => fixture(`contactless-2026-${m}.csv`)));

describe('helpers', () => {
  it('measures journeys that run past midnight', () => {
    expect(minutesBetween('08:15', '08:31')).toBe(16);
    expect(minutesBetween('23:58', '00:29')).toBe(31);
  });
  it('lists months across a year end', () => {
    expect(monthRange('2025-11-20', '2026-02-01')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
  });
});

describe('computeStats on the sample exports', () => {
  const stats = computeStats(all.rows);

  it('counts journeys by month', () => {
    expect(stats.journeys).toBe(76);
    expect(stats.busJourneys).toBe(1);
    expect(stats.months.map((m) => [m.key, m.journeys])).toEqual([
      ['2026-09', 2],
      ['2026-10', 16],
      ['2026-11', 58],
    ]);
    expect(stats.busiestMonth?.key).toBe('2026-11');
  });

  it('adds up what was charged, without recomputing fares', () => {
    expect(stats.spent).toBe(820 + 5225 + 17680);
    expect(stats.months.map((m) => m.spent)).toEqual([820, 5225, 17680]);
  });

  it('finds the most common journey, by direction', () => {
    expect(stats.topJourney).toEqual({ from: 'Devons Road', to: 'Oval', count: 16 });
    expect(stats.topStation?.name).toBe('Devons Road');
  });

  it('finds the longest complete journey and ignores incomplete ones', () => {
    expect(stats.longest?.minutes).toBeGreaterThan(40);
    expect(stats.longest?.from).toBeDefined();
    expect(stats.incomplete).toBe(1);
    expect(stats.freeJourneys).toBe(3);
  });

  it('covers the period from first row to last', () => {
    expect(stats.period).toEqual({ from: '2026-09-01', to: '2026-11-29' });
    expect(stats.perWeek).toBeCloseTo(76 / (90 / 7), 5);
  });

  it('copes with nothing', () => {
    expect(computeStats([])).toMatchObject({ journeys: 0, spent: 0, months: [] });
  });

  it('includes months with no travel between the first and last', () => {
    const gap = all.rows.filter((r) => !r.date.startsWith('2026-10'));
    expect(computeStats(gap).months.map((m) => m.journeys)).toEqual([2, 0, 58]);
  });
});

describe('commute estimate', () => {
  it('prices a commute from zones, choosing the cheaper zone at a boundary', () => {
    const stratford = findStation('Stratford')!; // Zones 2 and 3
    const londonBridge = findStation('London Bridge')!; // Zone 1
    expect(peakFare(stratford, londonBridge)).toBe(360);
    expect(peakFare(findStation('Bank')!, findStation('Angel')!)).toBe(310);
  });

  it('gives no fare when a station is outside the zones we hold', () => {
    expect(peakFare(findStation('Reading')!, findStation('Bank')!)).toBeUndefined();
  });

  it('spreads journeys evenly and keeps the total', () => {
    expect(spread(368, 12).reduce((a, b) => a + b)).toBe(368);
    expect(Math.max(...spread(368, 12)) - Math.min(...spread(368, 12))).toBeLessThanOrEqual(1);
  });

  it('builds a year from a typical week', () => {
    const stats = estimateFromCommute({ from: 'Stratford', to: 'London Bridge', daysPerWeek: 4, weeksPerYear: 46, fare: 360 });
    expect(stats.estimated).toBe(true);
    expect(stats.journeys).toBe(368);
    expect(stats.spent).toBe(368 * 360);
    expect(stats.topJourney).toEqual({ from: 'Stratford', to: 'London Bridge', count: 184 });
    expect(stats.months).toHaveLength(12);
    // Stats that need real history are left out.
    expect(stats.longest).toBeUndefined();
    expect(stats.topStation).toBeUndefined();
    expect(stats.busiestMonth).toBeUndefined();
  });
});

describe('projecting a short history to a year', () => {
  const month = (key: string, journeys: number, spent = journeys * 300): MonthStat => ({ key, journeys, spent });

  it('counts a first or last month as full only when the data reaches near its edge', () => {
    const months = [month('2026-10', 10), month('2026-11', 40), month('2026-12', 12)];
    expect(fullMonths(months, { from: '2026-10-15', to: '2026-12-09' }).map((m) => m.key)).toEqual(['2026-11']);
    expect(fullMonths(months, { from: '2026-10-05', to: '2026-12-27' }).map((m) => m.key)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(fullMonths(months, { from: '2026-10-06', to: '2026-12-26' }).map((m) => m.key)).toEqual(['2026-11']);
  });

  it('scales the full months up to a year', () => {
    const months = [month('2026-10', 10), month('2026-11', 40, 13000), month('2026-12', 12)];
    expect(project(months, { from: '2026-10-15', to: '2026-12-09' })).toEqual({
      months: ['2026-11'],
      monthJourneys: [40],
      scale: 12,
      journeys: 480,
      spent: 156000,
    });
  });

  it('projects nothing without a full month', () => {
    expect(project([month('2026-11', 20)], { from: '2026-11-03', to: '2026-11-20' })).toBeUndefined();
  });

  it('projects nothing for a year of history', () => {
    const year = monthRange('2025-12-01', '2026-10-31').map((k) => month(k, 50));
    expect(year).toHaveLength(11);
    expect(project(year, { from: '2025-12-01', to: '2026-10-31' })).toBeUndefined();
  });

  it('projects the sample exports from their three full months', () => {
    expect(computeStats(all.rows).projection).toMatchObject({
      months: ['2026-09', '2026-10', '2026-11'],
      scale: 4,
      journeys: 304,
      spent: (820 + 5225 + 17680) * 4,
    });
  });

  it('leaves commute estimates alone', () => {
    expect(estimateFromCommute({ from: 'A', to: 'B', daysPerWeek: 5, weeksPerYear: 46, fare: 300 }).projection).toBeUndefined();
  });
});
