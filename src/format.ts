/** Text formatting. British English throughout. */

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export const num = (n: number) => Math.round(n).toLocaleString('en-GB');

/** Pence to pounds. Whole pounds by default; pence where the amount is small or precision matters. */
export function pounds(pence: number, exact = false): string {
  const sign = pence < 0 ? '−' : '';
  const abs = Math.abs(pence) / 100;
  const digits = exact ? 2 : 0;
  return `${sign}£${abs.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function localMoney(cents: number, symbol: string): string {
  return `${symbol}${(cents / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "2026-11-03" → "3 November 2026" */
export function longDate(iso: string, withYear = true): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}${withYear ? ` ${y}` : ''}`;
}

/** "2026-11" → "November" or "Nov" */
export function monthName(key: string, short = false): string {
  const name = MONTHS[Number(key.slice(5, 7)) - 1] ?? '';
  return short ? name.slice(0, 3) : name;
}

export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** How to describe the stretch of time the data covers: "year", "month", or "3 months". */
export function spanName(monthCount: number, estimated: boolean): string {
  if (estimated || monthCount >= 11) return 'year';
  return monthCount <= 1 ? 'month' : `${monthCount} months`;
}
