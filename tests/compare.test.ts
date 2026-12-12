import { describe, expect, it } from 'vitest';
import { compareCity, type CityConfig } from '../src/fares/compare';
import { CITIES } from '../src/fares/cities';

const madrid = CITIES.find((c) => c.id === 'madrid')!;

describe('Madrid config', () => {
  it('holds the fares, sources, and a dated exchange rate', () => {
    expect(madrid.ageBands.find((b) => b.id === 'adult')?.pass.price).toBe(32.7);
    expect(madrid.ageBands.find((b) => b.id === 'young')?.pass.price).toBe(10);
    expect(madrid.multiTicket).toMatchObject({ journeys: 10, price: 7.3 });
    expect(madrid.lastChecked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(madrid.exchange.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(madrid.sources[0].url).toContain('crtm.es');
  });
});

describe('compareCity', () => {
  it('takes the cheaper of a pass or 10-journey tickets, month by month', () => {
    const result = compareCity([58, 16, 2, 0, 44, 45, 40], madrid);
    expect(result.months.map((m) => [m.choice, m.cost])).toEqual([
      ['pass', 3270],
      ['tickets', 1460], // two tickets
      ['tickets', 730],
      ['none', 0], // no travel, no cost
      ['pass', 3270], // five tickets would be 36.50
      ['pass', 3270],
      ['tickets', 2920], // four tickets, 29.20
    ]);
    expect(result.passMonths).toBe(3);
    expect(result.ticketMonths).toBe(3);
    expect(result.totalLocal).toBe(3270 * 3 + 1460 + 730 + 2920);
  });

  it('converts at the fixed rate in the config', () => {
    const result = compareCity(Array(12).fill(50), madrid);
    expect(result.totalLocal).toBe(39240);
    expect(result.totalGbp).toBe(Math.round(39240 * 0.83505));
  });

  it('uses the Abono Joven for under-26s, or tickets when those are cheaper still', () => {
    const result = compareCity([50, 8, 11], madrid, 'young');
    expect(result.months.map((m) => [m.choice, m.cost])).toEqual([
      ['pass', 1000],
      ['tickets', 730],
      ['pass', 1000],
    ]);
  });

  it('falls back to the default age band', () => {
    expect(compareCity([50], madrid, 'nonsense').bandId).toBe('adult');
  });

  it('works for another city from config alone', () => {
    const paris: CityConfig = {
      ...madrid,
      id: 'paris',
      city: 'Paris',
      exchange: { ...madrid.exchange, gbpPerUnit: 0.5 },
      ageBands: [{ id: 'adult', label: 'Adult', default: true, pass: { name: 'Navigo', price: 90.8, url: '' } }],
      multiTicket: { name: 'Ticket', journeys: 1, price: 2.55, url: '' },
    };
    const result = compareCity([10, 60], paris);
    expect(result.months.map((m) => m.cost)).toEqual([2550, 9080]);
    expect(result.totalGbp).toBe(5815);
  });
});

describe('every city config', () => {
  const configs = CITIES;

  it('has several cities and exactly one default', () => {
    expect(configs.length).toBeGreaterThanOrEqual(6);
    expect(configs[0].id).toBe('madrid');
    // One shared conversion for every euro city.
    expect(new Set(configs.map((c) => JSON.stringify(c.exchange))).size).toBe(1);
    expect(configs.filter((c) => c.default).map((c) => c.id)).toEqual(['madrid']);
    expect(new Set(configs.map((c) => c.id)).size).toBe(configs.length);
  });

  it.each(configs.map((c) => [c.id, c] as const))('%s has prices, sources, and dates', (_id, c) => {
    expect(c.ageBands.filter((b) => b.default)).toHaveLength(1);
    for (const band of c.ageBands) expect(band.pass.price).toBeGreaterThanOrEqual(0);
    expect(c.multiTicket.journeys).toBeGreaterThanOrEqual(1);
    expect(c.lineColour).toMatch(/^#[0-9a-f]{6}$/);
    expect(c.sources[0].url).toMatch(/^https:\/\//);
    expect(c.lastChecked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(c.exchange.gbpPerUnit).toBeGreaterThan(0);
    expect(c.exchange.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(compareCity([50, 5, 0], c).totalGbp).toBeGreaterThanOrEqual(0);
  });

  it('prices a busy year as expected in each city', () => {
    const year = Array(12).fill(50);
    const cost = (id: string) => compareCity(year, configs.find((c) => c.id === id)!).totalLocal;
    expect(cost('barcelona')).toBe(2280 * 12);
    expect(cost('lisbon')).toBe(3000 * 12);
    expect(cost('berlin')).toBe(6300 * 12);
    expect(cost('paris')).toBe(9080 * 12);
    expect(cost('dublin')).toBe(9600 * 12);
  });

  it('uses an age band’s own per-journey fare where it has one', () => {
    const dublin = configs.find((c) => c.id === 'dublin')!;
    // 30 journeys: adults pay 30 × €2.00, young adults 30 × €1.00; both beat the monthly ticket.
    expect(compareCity([30], dublin).months[0]).toMatchObject({ choice: 'tickets', cost: 6000 });
    expect(compareCity([30], dublin, 'young').months[0]).toMatchObject({ choice: 'tickets', cost: 3000 });
    expect(compareCity([60], dublin, 'young').months[0]).toMatchObject({ choice: 'pass', cost: 4800 });
  });

  it('says when a city has no pass for the age band asked for', () => {
    const paris = configs.find((c) => c.id === 'paris')!;
    expect(compareCity([50], paris, 'young')).toMatchObject({ bandId: 'adult', bandMatched: false });
    expect(compareCity([50], madrid, 'young').bandMatched).toBe(true);
  });
});
