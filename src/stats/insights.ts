import type { Stats } from '../types';
import type { Travel } from './travel';
import { milesBetween } from './travel';

export interface JourneyInsight {
  from: string;
  to: string;
  /** People making the trip on a typical midweek day. */
  day: number;
  /** Of those, in the morning peak. */
  am: number;
  /** People making the reverse trip in the morning peak. */
  amBack: number;
  /** Where this destination ranks among everywhere people go from the start station. */
  rank?: { place: number; of: number; top: { name: string; day: number } };
  /** Journeys a year that start at the first station, where TfL counts them. */
  starts?: number;
  /** Journeys a year that end at the second station. */
  ends?: number;
}

/** What TfL's figures say about one journey. Undefined when either station is missing from them. */
export function journeyInsight(travel: Travel, from: string, to: string): JourneyInsight | undefined {
  const flow = travel.flow(from, to);
  if (!flow) return undefined;
  const toLabel = travel.label(to);
  const all = travel.destinations(from);
  const place = all.findIndex((d) => d.name === toLabel) + 1;
  return {
    from: travel.label(from),
    to: toLabel,
    day: flow.day,
    am: flow.am,
    amBack: travel.flow(to, from)?.am ?? 0,
    rank: place > 0 && all.length > 1 ? { place, of: all.length, top: all[0] } : undefined,
    starts: travel.station(from)?.entries,
    ends: travel.station(to)?.exits,
  };
}

export interface Distance {
  /** Straight-line miles, station to station, over every counted journey. */
  miles: number;
  /** Stations called at, by the most direct route each time. */
  stops: number;
  /** Journeys that could be measured. */
  counted: number;
}

export function distanceTravelled(travel: Travel, pairs: Stats['pairs']): Distance {
  const out = { miles: 0, stops: 0, counted: 0 };
  for (const p of pairs) {
    const miles = travel.miles(p.from, p.to);
    if (miles === undefined) continue;
    out.miles += miles * p.count;
    out.stops += (travel.route(p.from, p.to)?.stops ?? 0) * p.count;
    out.counted += p.count;
  }
  return out;
}

const LONDON = [51.5074, -0.1278] as const;
const PLACES: [string, number, number][] = [
  ['Brighton', 50.8225, -0.1372],
  ['Birmingham', 52.4862, -1.8904],
  ['Paris', 48.8566, 2.3522],
  ['Edinburgh', 55.9533, -3.1883],
  ['Berlin', 52.52, 13.405],
  ['Madrid', 40.4168, -3.7038],
  ['Rome', 41.9028, 12.4964],
  ['Athens', 37.9838, 23.7275],
  ['Cairo', 30.0444, 31.2357],
  ['New York', 40.7128, -74.006],
  ['Delhi', 28.6139, 77.209],
  ['Tokyo', 35.6762, 139.6503],
  ['Sydney', -33.8688, 151.2093],
];

/** Great-circle distances from London, nearest first. */
export const LANDMARKS = PLACES.map(([place, lat, lon]) => ({ place, miles: milesBetween(LONDON[0], LONDON[1], lat, lon) })).sort(
  (a, b) => a.miles - b.miles,
);

/** The furthest of those places that the distance would reach, and how many times over. */
export function farAs(miles: number): { place: string; miles: number; times: number } | undefined {
  let best: (typeof LANDMARKS)[number] | undefined;
  for (const mark of LANDMARKS) if (mark.miles <= miles) best = mark;
  return best && { ...best, times: miles / best.miles };
}
