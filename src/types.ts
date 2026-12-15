/** Money is always held in whole pence (or cents) to avoid float drift. */

export type RowKind = 'rail' | 'bus' | 'topup' | 'refund' | 'other';

export interface Row {
  kind: RowKind;
  /** ISO date (YYYY-MM-DD) as TfL files it. Journeys after midnight are filed under the day before. */
  date: string;
  start?: string;
  end?: string;
  /** Normalised station names. Undefined where TfL has no record of the touch. */
  from?: string;
  to?: string;
  /** Bus route, for bus journeys. */
  route?: string;
  /** Pence. Positive is money you paid; negative is money back. Top-ups are always 0 here. */
  amount: number;
  capped: boolean;
  incomplete: boolean;
  note: string;
  source: 'contactless' | 'oyster';
}

export interface ParseIssue {
  file: string;
  line: number;
  text: string;
  reason: string;
}

export interface FileSummary {
  name: string;
  format: 'contactless' | 'oyster' | 'unknown';
  rows: number;
}

export interface ParseResult {
  rows: Row[];
  issues: ParseIssue[];
  /** Rows dropped because another file already had them. */
  duplicates: number;
  files: FileSummary[];
}

export interface MonthStat {
  /** YYYY-MM */
  key: string;
  journeys: number;
  spent: number;
}

export interface Stats {
  estimated: boolean;
  /** ISO dates of the first and last row. Absent for estimates. */
  period?: { from: string; to: string };
  journeys: number;
  railJourneys: number;
  busJourneys: number;
  perWeek: number;
  /** Every month from first to last, including empty ones. */
  months: MonthStat[];
  busiestMonth?: MonthStat;
  topJourney?: { from: string; to: string; count: number };
  topStation?: { name: string; count: number };
  longest?: { from: string; to: string; minutes: number; date: string };
  /** Every station-to-station rail journey and how often it was made, for distance. */
  pairs: { from: string; to: string; count: number }[];
  /** Minutes from touching in to touching out, over the rail journeys that have both times. */
  minutes?: number;
  /** How many journeys those minutes cover. */
  timedJourneys?: number;
  /** Different stations touched in or out at. */
  stationCount?: number;
  spent: number;
  freeJourneys: number;
  incomplete: number;
  /** A year projected from the full months, when the history covers less than a year. */
  projection?: Projection;
}

export interface Projection {
  /** YYYY-MM keys of the months the projection is based on. */
  months: string[];
  /** Journeys in each of those months, for pricing other cities month by month. */
  monthJourneys: number[];
  /** Multiply a total over those months by this to get a year. */
  scale: number;
  journeys: number;
  /** Pence. */
  spent: number;
}
