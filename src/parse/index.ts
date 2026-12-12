import type { FileSummary, ParseIssue, ParseResult, Row } from '../types';
import { readCsv } from './csv';
import { normaliseStation } from './stations';

export interface InputFile {
  name: string;
  text: string;
}

type Format = 'contactless' | 'oyster';

interface Layout {
  format: Format;
  headerIndex: number;
  col: Record<string, number>;
}

const clean = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** Find the header row and work out which export this is from its column names. */
function findLayout(table: string[][]): Layout | undefined {
  for (let i = 0; i < Math.min(table.length, 10); i++) {
    const names = table[i].map((h) => clean(h).toLowerCase());
    // No prototype, so a column headed "constructor" or "__proto__" is just another column.
    const col: Record<string, number> = Object.create(null);
    names.forEach((n, idx) => {
      if (n && !(n in col)) col[n] = idx;
    });
    if ('journey/action' in col && 'date' in col && 'charge' in col) {
      return { format: 'oyster', headerIndex: i, col };
    }
    const charge = names.findIndex((n) => n.startsWith('charge'));
    if ('journey' in col && 'date' in col && charge >= 0) {
      col.charge = charge;
      return { format: 'contactless', headerIndex: i, col };
    }
  }
  return undefined;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** Accepts 03/11/2026, 03-11-2026, 03-Nov-2026, 3 November 2026, and 2026-11-03. */
export function parseDate(raw: string): string | undefined {
  const s = clean(raw);
  let y: number, m: number, d: number;
  let hit = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (hit) {
    [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  } else if ((hit = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(s))) {
    [d, m, y] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  } else if ((hit = /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-](\d{4})$/.exec(s))) {
    d = Number(hit[1]);
    m = MONTHS.indexOf(hit[2].slice(0, 3).toLowerCase()) + 1;
    y = Number(hit[3]);
  } else {
    return undefined;
  }
  // TfL history can't be older than contactless or in the far future; anything else is a typo or junk.
  if (y < 2000 || y > 2100) return undefined;
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCMonth() !== m - 1) return undefined;
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function parseTime(raw: string): string | undefined {
  const hit = /^(\d{1,2}):(\d{2})/.exec(clean(raw));
  if (!hit) return undefined;
  const h = Number(hit[1]);
  const m = Number(hit[2]);
  if (h > 23 || m > 59) return undefined;
  return `${String(h).padStart(2, '0')}:${hit[2]}`;
}

/** "-3.60", "£3.60", "3.6" → pence. Empty is 0. Returns undefined for anything else. */
export function parseMoney(raw: string): number | undefined {
  const s = clean(raw).replace(/[£,\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  if (s === '') return 0;
  if (!/^[-+]?\d*\.?\d+$/.test(s)) return undefined;
  return Math.round(Number(s) * 100);
}

const UNKNOWN_END = /^(unknown|\[?\s*no touch[- ]?(in|out)\s*\]?)$/i;

interface Described {
  kind: Row['kind'];
  from?: string;
  to?: string;
  route?: string;
  incomplete: boolean;
  /** Set when the text was kept but not understood. */
  unrecognised?: boolean;
}

/** Read the free-text journey column, which both exports share in spirit. */
export function describeJourney(raw: string): Described {
  const text = clean(raw);
  const bus = /^bus journey,?\s*route\s+(.+)$/i.exec(text);
  if (bus) return { kind: 'bus', route: bus[1].trim(), incomplete: false };
  if (/top[- ]?up|topped up/i.test(text)) return { kind: 'topup', incomplete: false };
  if (/refund/i.test(text)) return { kind: 'refund', incomplete: false };

  const same = /^entered and exited\s+(.+)$/i.exec(text);
  if (same) {
    const name = normaliseStation(same[1]);
    return { kind: 'other', from: name, to: name, incomplete: false };
  }

  const split = text.split(/\s+to\s+/i);
  if (split.length === 2 && split[0] && split[1]) {
    const [a, b] = split.map((p) => p.trim());
    const from = UNKNOWN_END.test(a) ? undefined : normaliseStation(a);
    const to = UNKNOWN_END.test(b) ? undefined : normaliseStation(b);
    return { kind: 'rail', from, to, incomplete: !from || !to };
  }
  return { kind: 'other', incomplete: false, unrecognised: true };
}

interface Parsed {
  row?: Row;
  problem?: string;
  /** A row we kept for its charge but could not read as a journey. */
  warning?: string;
}

function parseContactless(cells: string[], col: Record<string, number>): Parsed {
  const date = parseDate(cells[col.date] ?? '');
  if (!date) return { problem: 'The date isn’t one we recognise.' };
  const charge = parseMoney(cells[col.charge] ?? '');
  if (charge === undefined) return { problem: 'The charge isn’t a number.' };

  const timeText = clean(cells[col.time]);
  const [startText, endText] = timeText.split(/\s+-\s+/);
  const start = parseTime(startText ?? '');
  const end = parseTime(endText ?? '');

  const journeyText = clean(cells[col.journey]);
  if (!journeyText) return { problem: 'The journey is blank.' };
  const what = describeJourney(journeyText);
  const note = clean(cells[col.notes]);
  const incomplete = what.incomplete || timeText.includes('--:--') || /maximum fare/i.test(note);
  // Contactless exports show money out as a negative charge.
  const amount = what.kind === 'topup' ? 0 : -charge || 0;

  const row: Row = {
    kind: what.kind,
    date,
    start,
    end,
    from: what.from,
    to: what.to,
    route: what.route,
    amount,
    capped: /^y/i.test(clean(cells[col.capped])),
    incomplete,
    note,
    source: 'contactless',
  };
  return what.unrecognised
    ? { row, warning: 'Not a journey we recognise. Its charge is counted, but it isn’t counted as a journey.' }
    : { row };
}

function parseOyster(cells: string[], col: Record<string, number>): Parsed {
  const date = parseDate(cells[col.date] ?? '');
  if (!date) return { problem: 'The date isn’t one we recognise.' };
  const charge = parseMoney(cells[col.charge] ?? '');
  const credit = parseMoney(cells[col.credit] ?? '');
  if (charge === undefined || credit === undefined) return { problem: 'The charge or credit isn’t a number.' };

  const actionText = clean(cells[col['journey/action']]);
  if (!actionText) return { problem: 'The journey is blank.' };
  const what = describeJourney(actionText);
  const note = clean(cells[col.note]);

  const row: Row = {
    kind: what.kind,
    date,
    start: parseTime(cells[col['start time']] ?? ''),
    end: parseTime(cells[col['end time']] ?? ''),
    from: what.from,
    to: what.to,
    route: what.route,
    // Top-ups move money onto the card; they aren't spending.
    amount: what.kind === 'topup' ? 0 : Math.abs(charge) - Math.abs(credit),
    capped: /cap/i.test(note),
    incomplete: what.incomplete || /incomplete|maximum fare/i.test(note),
    note,
    source: 'oyster',
  };
  return what.unrecognised
    ? { row, warning: 'Not a journey we recognise. Its charge is counted, but it isn’t counted as a journey.' }
    : { row };
}

const rowKey = (r: Row) =>
  [r.source, r.date, r.start ?? '', r.end ?? '', r.kind, r.from ?? '', r.to ?? '', r.route ?? '', r.amount].join('|');

/**
 * Parse one or more exports and merge them.
 *
 * De-duplication: exports can overlap (two downloads covering the same week), but one file can
 * also hold two honestly identical rows (tapping a friend through). So for each distinct row we
 * keep the largest number of copies seen in any single file, not the sum across files.
 */
/** Far more than 13 months of travel could hold. Past this, a file is not a journey history. */
export const MAX_ROWS = 50_000;
/** Enough to show what went wrong without holding a huge list for a junk file. */
const MAX_ISSUES = 200;

export function parseFiles(files: InputFile[]): ParseResult {
  const issues: ParseIssue[] = [];
  const summaries: FileSummary[] = [];
  const kept = new Map<string, { row: Row; count: number }>();
  let total = 0;

  for (const file of files) {
    const table = readCsv(file.text);
    const layout = findLayout(table);
    if (!layout) {
      summaries.push({ name: file.name, format: 'unknown', rows: 0 });
      issues.push({
        file: file.name,
        line: 1,
        text: clean((table[0] ?? []).join(',')).slice(0, 120),
        reason: 'This doesn’t look like a TfL journey history file. We couldn’t find the column headings.',
      });
      continue;
    }

    const inFile = new Map<string, { row: Row; count: number }>();
    let rows = 0;
    for (let i = layout.headerIndex + 1; i < table.length; i++) {
      if (total + rows >= MAX_ROWS) {
        issues.push({ file: file.name, line: i + 1, text: '', reason: `We stopped reading after ${MAX_ROWS.toLocaleString('en-GB')} rows.` });
        break;
      }
      const cells = table[i];
      if (cells.every((c) => clean(c) === '')) continue;
      const parsed = layout.format === 'oyster' ? parseOyster(cells, layout.col) : parseContactless(cells, layout.col);
      const text = cells.join(',').slice(0, 160);
      if (!parsed.row) {
        issues.push({ file: file.name, line: i + 1, text, reason: parsed.problem ?? 'We couldn’t read this row.' });
        continue;
      }
      if (parsed.warning) issues.push({ file: file.name, line: i + 1, text, reason: parsed.warning });
      rows++;
      const key = rowKey(parsed.row);
      const seen = inFile.get(key);
      if (seen) seen.count++;
      else inFile.set(key, { row: parsed.row, count: 1 });
    }
    total += rows;
    summaries.push({ name: file.name, format: layout.format, rows });

    for (const [key, entry] of inFile) {
      const existing = kept.get(key);
      if (!existing) kept.set(key, entry);
      else existing.count = Math.max(existing.count, entry.count);
    }
  }

  const rows: Row[] = [];
  for (const { row, count } of kept.values()) for (let i = 0; i < count; i++) rows.push(row);
  rows.sort((a, b) => a.date.localeCompare(b.date));

  // An unreadable row that appears in two overlapping files is one problem, not two.
  const seenIssues = new Set<string>();
  const uniqueIssues = issues.filter((i) => {
    const key = `${i.reason}|${i.text}`;
    if (seenIssues.has(key)) return false;
    seenIssues.add(key);
    return true;
  });

  return { rows, issues: uniqueIssues.slice(0, MAX_ISSUES), duplicates: total - rows.length, files: summaries };
}
