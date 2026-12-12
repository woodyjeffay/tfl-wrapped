import stationData from '../data/stations.json';

export interface Station {
  /** Display name. */
  n: string;
  /** Fare zones. A boundary station has two. Empty when outside the zones. */
  z: number[];
}

export const STATIONS: Station[] = stationData as Station[];

/** A loose key so "Kings Cross St Pancras" and "King’s Cross St. Pancras" meet. */
export function stationKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const byKey = new Map<string, Station>();
for (const s of STATIONS) byKey.set(stationKey(s.n), s);

/** Names TfL's exports use that differ from the station list by more than punctuation. */
const ALIASES: Record<string, string> = {
  'heathrow terminals 123': 'Heathrow Terminals 2 & 3',
  'heathrow terminals 2 3': 'Heathrow Terminals 2 & 3',
  'shepherds bush': 'Shepherd’s Bush (Central)',
  'edgware road': 'Edgware Road (Circle Line)',
  'hammersmith': 'Hammersmith (Dist&Picc Line)',
  'paddington': 'Paddington',
  'kensington olympia': 'Kensington (Olympia)',
  'custom house': 'Custom House',
  'cutty sark': 'Cutty Sark (for Maritime Greenwich)',
  'battersea power station': 'Battersea Power Station',
};
for (const [alias, target] of Object.entries(ALIASES)) {
  const s = byKey.get(stationKey(target));
  if (s && !byKey.has(alias)) byKey.set(alias, s);
}

/** Suffixes TfL adds to say which operator's gates were used. They are not part of the name. */
const MODE_SUFFIX =
  /\s*[[(]\s*(?:london\s+)?(?:underground|overground|national rail|nr|lu|dlr|elizabeth line|tfl rail|tram|tramlink|crossrail|rail)\s*[\])]\s*$/i;

/** Tidy a station name from an export: drop operator suffixes, match it to the station list. */
export function normaliseStation(raw: string): string {
  let name = raw.replace(/\s+/g, ' ').trim();
  while (MODE_SUFFIX.test(name)) name = name.replace(MODE_SUFFIX, '').trim();
  const known = byKey.get(stationKey(name));
  if (known) return known.n;
  return name.replace(/'/g, '’');
}

export function findStation(name: string): Station | undefined {
  return byKey.get(stationKey(name));
}
