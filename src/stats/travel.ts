/**
 * TfL's published passenger figures, boiled down by scripts/build-travel-data.py:
 * journeys between each pair of stations on a typical midweek day, yearly entries and exits,
 * where each station is, and which stations each line links.
 */
export interface TravelData {
  odYear: number;
  countsYear: number;
  /** name, label where TfL's differs, latitude, longitude, yearly entries and exits, yearly entries alone */
  stations: [string, string, number, number, number, number][];
  /** Stations that share another's figures, because TfL counts them as one. */
  alias: Record<string, string>;
  lines: string[];
  /** line, station, station */
  links: number[][];
  /** For each station in turn: destination, journeys a day, of which in the morning peak, repeated. */
  flows: number[][];
}

export interface Flow {
  /** Journeys on a typical Tuesday to Thursday. 0 when TfL's estimate rounds below one. */
  day: number;
  /** Of those, the ones starting in the morning peak, 07:00 to 10:00. */
  am: number;
}

export interface Route {
  /** Stations called at after the first, by the route with the fewest stops and changes. */
  stops: number;
  /** Lines in the order they are taken, named as a reader would say them. */
  lines: string[];
}

/** A change of line costs this many stops when choosing a route. */
const CHANGE_COST = 5;

export function lineName(raw: string): string {
  if (raw === 'DLR') return 'DLR';
  if (raw === 'Elizabeth Line') return 'Elizabeth line';
  if (raw === 'H&C and Circle') return 'Circle or Hammersmith & City line';
  return `${raw.replace(/^LO /, '')} line`;
}

export function milesBetween(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(a));
}

export class Travel {
  private readonly index = new Map<string, number>();
  private readonly ranks: number[];
  private readonly counted: number;
  private readonly next: [number, number][][];
  private readonly routes = new Map<string, Route | undefined>();

  constructor(readonly data: TravelData) {
    data.stations.forEach((s, i) => this.index.set(s[0], i));
    for (const [name, target] of Object.entries(data.alias)) {
      const i = this.index.get(target);
      if (i !== undefined) this.index.set(name, i);
    }

    const busiest = data.stations.map((s, i) => ({ i, year: s[4] })).filter((s) => s.year > 0).sort((a, b) => b.year - a.year);
    this.counted = busiest.length;
    this.ranks = [];
    busiest.forEach((s, place) => (this.ranks[s.i] = place + 1));

    this.next = data.stations.map(() => []);
    for (const [line, a, b] of data.links) {
      this.next[a].push([b, line]);
      this.next[b].push([a, line]);
    }
  }

  private at(name: string): number | undefined {
    return this.index.get(name);
  }

  /** The name TfL's figures use, where one entry covers two stations ("Bank and Monument"). */
  label(name: string): string {
    const i = this.at(name);
    return i === undefined ? name : this.data.stations[i][1] || name;
  }

  /** Undefined when either station is missing from TfL's figures, or they are the same place. */
  flow(from: string, to: string): Flow | undefined {
    const a = this.at(from);
    const b = this.at(to);
    if (a === undefined || b === undefined || a === b) return undefined;
    const row = this.data.flows[a];
    for (let i = 0; i < row.length; i += 3) if (row[i] === b) return { day: row[i + 1], am: row[i + 2] };
    return { day: 0, am: 0 };
  }

  /** Everywhere people travel to from this station, busiest first. */
  destinations(from: string): { name: string; day: number }[] {
    const a = this.at(from);
    if (a === undefined) return [];
    const row = this.data.flows[a];
    const out: { name: string; day: number }[] = [];
    for (let i = 0; i < row.length; i += 3) {
      const s = this.data.stations[row[i]];
      out.push({ name: s[1] || s[0], day: row[i + 1] });
    }
    return out.sort((x, y) => y.day - x.day);
  }

  /** Yearly entries and exits, and where that puts the station among all those counted. */
  station(name: string): { name: string; year: number; entries: number; exits: number; rank: number; of: number } | undefined {
    const i = this.at(name);
    if (i === undefined || !this.ranks[i]) return undefined;
    const [, , , , year, entries] = this.data.stations[i];
    return { name: this.label(name), year, entries, exits: year - entries, rank: this.ranks[i], of: this.counted };
  }

  /** Straight-line miles between two stations. */
  miles(from: string, to: string): number | undefined {
    const a = this.at(from);
    const b = this.at(to);
    if (a === undefined || b === undefined) return undefined;
    const [, , lat1, lon1] = this.data.stations[a];
    const [, , lat2, lon2] = this.data.stations[b];
    if ((lat1 === 0 && lon1 === 0) || (lat2 === 0 && lon2 === 0)) return undefined;
    return milesBetween(lat1, lon1, lat2, lon2);
  }

  /**
   * The route with the fewest stops, counting each change of line as a few stops more. It is a
   * guess at the obvious way to go, not a journey planner: it knows nothing of walking
   * interchanges, fast trains, or which way is quicker.
   */
  route(from: string, to: string): Route | undefined {
    const a = this.at(from);
    const b = this.at(to);
    if (a === undefined || b === undefined || a === b) return undefined;
    const cacheKey = `${a}>${b}`;
    if (this.routes.has(cacheKey)) return this.routes.get(cacheKey);

    const lineCount = this.data.lines.length;
    const id = (station: number, line: number) => station * lineCount + line;
    const cost = new Map<number, number>();
    const prev = new Map<number, number>();
    // The network is a few hundred stations, so a plain scan for the nearest state is quick enough.
    const open = new Set<number>();
    for (const [, line] of this.next[a]) {
      cost.set(id(a, line), 0);
      open.add(id(a, line));
    }
    let found: number | undefined;
    while (open.size > 0) {
      let current = -1;
      let best = Infinity;
      for (const state of open) {
        const c = cost.get(state)!;
        if (c < best) {
          best = c;
          current = state;
        }
      }
      open.delete(current);
      const station = Math.floor(current / lineCount);
      const line = current % lineCount;
      if (station === b) {
        found = current;
        break;
      }
      for (const [other, otherLine] of this.next[station]) {
        const state = id(other, otherLine);
        const c = best + 1 + (otherLine === line ? 0 : CHANGE_COST);
        if (c < (cost.get(state) ?? Infinity)) {
          cost.set(state, c);
          prev.set(state, current);
          open.add(state);
        }
      }
    }

    let result: Route | undefined;
    if (found !== undefined) {
      const lines: string[] = [];
      let stops = 0;
      for (let state: number | undefined = found; state !== undefined && prev.has(state); state = prev.get(state)) {
        stops++;
        const name = lineName(this.data.lines[state % lineCount]);
        if (lines[0] !== name) lines.unshift(name);
      }
      result = { stops, lines };
    }
    this.routes.set(cacheKey, result);
    return result;
  }
}

let loading: Promise<Travel | undefined> | undefined;

/**
 * The figures are large, so they load on demand, as a script from this site like any other.
 * Resolves to undefined if that fails, and the stations that need them are left out.
 */
export function loadTravel(): Promise<Travel | undefined> {
  loading ??= import('../data/travel.json').then(
    (m) => new Travel(m.default as unknown as TravelData),
    () => {
      loading = undefined;
      return undefined;
    },
  );
  return loading;
}
