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

/** Minutes as days and hours once they pass two days: "8 days 5 hr". */
export function longDuration(minutes: number): string {
  const hours = Math.round(minutes / 60);
  if (hours < 48) return duration(Math.round(minutes));
  const d = Math.floor(hours / 24);
  const h = hours % 24;
  return h === 0 ? `${num(d)} days` : `${num(d)} days ${h} hr`;
}

/** A modelled estimate, to the two figures it can bear: 1,198 → "1,200". */
export const roughly = (n: number) => {
  if (n < 100) return num(n);
  const unit = 10 ** (Math.floor(Math.log10(n)) - 1);
  return num(Math.round(n / unit) * unit);
};

/** 1 → "1st", 22 → "22nd", 113 → "113th" */
export function ordinal(n: number): string {
  const tens = n % 100;
  const suffix = tens >= 11 && tens <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${num(n)}${suffix}`;
}

/** A large count in words a reader can hold: "98.4 million", "640,000". */
export function bigCount(n: number): string {
  if (n >= 999_500) return `${(n / 1_000_000).toLocaleString('en-GB', { maximumFractionDigits: n >= 9_950_000 ? 0 : 1 })} million`;
  return num(n >= 10_000 ? Math.round(n / 1000) * 1000 : n);
}

/** Miles with a decimal place while they are small. */
export const milesText = (miles: number) =>
  `${miles.toLocaleString('en-GB', { maximumFractionDigits: miles < 10 ? 1 : 0 })} ${miles.toFixed(1) === '1.0' ? 'mile' : 'miles'}`;

export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** How to describe the stretch of time the data covers: "year", "month", or "3 months". */
export function spanName(monthCount: number, estimated: boolean): string {
  if (estimated || monthCount >= 11) return 'year';
  return monthCount <= 1 ? 'month' : `${monthCount} months`;
}
