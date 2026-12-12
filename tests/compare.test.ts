import { describe, expect, it } from 'vitest';
import { compareCity, type CityConfig } from '../src/fares/compare';
import madridJson from '../fares/madrid.json';

const madrid = madridJson as CityConfig;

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
