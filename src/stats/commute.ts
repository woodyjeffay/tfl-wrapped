import type { Stats } from '../types';
import type { Station } from '../parse/stations';
import london from '../../fares/london.json';

export interface CommuteInput {
  from: string;
  to: string;
  daysPerWeek: number;
  weeksPerYear: number;
  /** Single fare in pence, each way. */
  fare: number;
}

/**
 * The peak pay-as-you-go single between two stations, from their zones alone.
 * A boundary station counts as whichever of its zones is cheaper. Returns undefined when either
 * station is outside the zones we hold fares for, so the form can ask for the fare instead.
 */
export function peakFare(a: Station, b: Station): number | undefined {
  const table = london.peakSingles as Record<string, number>;
  let best: number | undefined;
  for (const za of a.z) {
    for (const zb of b.z) {
      const fare = table[`${Math.min(za, zb)}-${Math.max(za, zb)}`];
      if (fare !== undefined && (best === undefined || fare < best)) best = fare;
    }
  }
  return best === undefined ? undefined : Math.round(best * 100);
}

/** Spread a total over n slots as evenly as whole numbers allow. */
export function spread(total: number, n: number): number[] {
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
}

/** Build a year of stats from a typical week. Everything this returns is an estimate. */
export function estimateFromCommute(input: CommuteInput): Stats {
  const trips = input.daysPerWeek * input.weeksPerYear;
  const journeys = trips * 2;
  const spent = journeys * input.fare;
  const perMonth = spread(journeys, 12);

  return {
    estimated: true,
    journeys,
    railJourneys: journeys,
    busJourneys: 0,
    perWeek: journeys / 52,
    months: perMonth.map((count, i) => ({
      key: `est-${String(i + 1).padStart(2, '0')}`,
      journeys: count,
      spent: count * input.fare,
    })),
    topJourney: { from: input.from, to: input.to, count: trips },
    pairs: [
      { from: input.from, to: input.to, count: trips },
      { from: input.to, to: input.from, count: trips },
    ],
    spent,
    freeJourneys: 0,
    incomplete: 0,
  };
}
