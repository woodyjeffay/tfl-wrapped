import { describe, expect, it } from 'vitest';
import data from '../src/data/travel.json';
import stations from '../src/data/stations.json';
import { bigCount, longDuration, milesText, ordinal } from '../src/format';
import { findStation, normaliseStation } from '../src/parse/stations';
import { estimateFromCommute } from '../src/stats/commute';
import { LANDMARKS, distanceTravelled, farAs, journeyInsight } from '../src/stats/insights';
import { Travel, lineName, milesBetween, type TravelData } from '../src/stats/travel';

const travel = new Travel(data as unknown as TravelData);

describe('the bundled TfL figures', () => {
  it('cover every station on our list', () => {
    const missing = stations.filter((s) => travel.miles(s.n, 'Oxford Circus') === undefined).map((s) => s.n);
    expect(missing).toEqual([]);
  });

  it('hold only whole, positive journey counts in threes', () => {
    for (const row of data.flows) {
      expect(row.length % 3).toBe(0);
      for (let i = 0; i < row.length; i += 3) {
        expect(row[i + 1]).toBeGreaterThanOrEqual(1);
        expect(row[i + 2]).toBeLessThanOrEqual(row[i + 1]);
      }
    }
  });

  it('know a busy commute in both directions', () => {
    const out = travel.flow('Walthamstow Central', 'Oxford Circus')!;
    const back = travel.flow('Oxford Circus', 'Walthamstow Central')!;
    expect(out.day).toBeGreaterThan(500);
    // Mornings run into town, not out of it.
    expect(out.am).toBeGreaterThan(back.am * 3);
  });

  it('treat Bank and Monument as one place', () => {
    expect(travel.flow('Waterloo', 'Monument')).toEqual(travel.flow('Waterloo', 'Bank'));
    expect(travel.label('Monument')).toBe('Bank and Monument');
    expect(travel.flow('Bank', 'Monument')).toBeUndefined();
  });

  it('give nothing for a station it has never heard of', () => {
    expect(travel.flow('Hogwarts', 'Bank')).toBeUndefined();
    expect(travel.miles('Hogwarts', 'Bank')).toBeUndefined();
    expect(travel.route('Hogwarts', 'Bank')).toBeUndefined();
    expect(travel.station('Hogwarts')).toBeUndefined();
    expect(travel.destinations('Hogwarts')).toEqual([]);
  });

  it('rank stations by yearly entries and exits', () => {
    const big = travel.station('King’s Cross St Pancras')!;
    const small = travel.station('Roding Valley')!;
    expect(big.rank).toBeLessThan(10);
    expect(small.rank).toBeGreaterThan(big.rank);
    expect(big.of).toBe(small.of);
    expect(big.year).toBeGreaterThan(50_000_000);
    expect(big.entries + big.exits).toBe(big.year);
    expect(big.entries / big.year).toBeGreaterThan(0.4);
    expect(big.entries / big.year).toBeLessThan(0.6);
  });
});

describe('routes', () => {
  it('stays on one line where one line does it', () => {
    expect(travel.route('Walthamstow Central', 'Oxford Circus')).toEqual({ stops: 9, lines: ['Victoria line'] });
    expect(travel.route('Brixton', 'Walthamstow Central')).toEqual({ stops: 15, lines: ['Victoria line'] });
  });

  it('changes where it has to', () => {
    const r = travel.route('Brixton', 'Canary Wharf')!;
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.lines).toContain('Jubilee line');
    expect(r.lines.length).toBe(2);
    expect(r.stops).toBeLessThan(15);
  });

  it('is the same length both ways', () => {
    for (const [a, b] of [['Morden', 'High Barnet'], ['Richmond', 'Stratford'], ['Heathrow Terminal 5', 'Abbey Wood']]) {
      expect(travel.route(a, b)!.stops).toBe(travel.route(b, a)!.stops);
    }
  });

  it('reaches every station from the middle of town', () => {
    const lost = stations.filter((s) => s.n !== 'Oxford Circus' && !travel.route('Oxford Circus', s.n)).map((s) => s.n);
    expect(lost).toEqual([]);
  });

  it('names lines the way people say them', () => {
    expect(lineName('Victoria')).toBe('Victoria line');
    expect(lineName('LO Windrush')).toBe('Windrush line');
    expect(lineName('DLR')).toBe('DLR');
    expect(lineName('Elizabeth Line')).toBe('Elizabeth line');
  });
});

describe('distance', () => {
  it('measures a straight line in miles', () => {
    // Walthamstow Central to Oxford Circus is about seven miles as the crow flies.
    expect(travel.miles('Walthamstow Central', 'Oxford Circus')).toBeGreaterThan(6.5);
    expect(travel.miles('Walthamstow Central', 'Oxford Circus')).toBeLessThan(7.8);
    expect(milesBetween(51.5074, -0.1278, 48.8566, 2.3522)).toBeCloseTo(213, -1);
  });

  it('adds up a commute and compares it with somewhere', () => {
    const stats = estimateFromCommute({ from: 'Walthamstow Central', to: 'Oxford Circus', daysPerWeek: 5, weeksPerYear: 46, fare: 360 });
    const d = distanceTravelled(travel, stats.pairs);
    expect(d.counted).toBe(460);
    expect(d.stops).toBe(460 * 9);
    expect(d.miles).toBeGreaterThan(3000);
    expect(farAs(d.miles)!.place).toBe('Cairo');
    expect(stats.minutes).toBeUndefined();
  });

  it('skips journeys it cannot place', () => {
    expect(distanceTravelled(travel, [{ from: 'Hogwarts', to: 'Bank', count: 3 }])).toEqual({ miles: 0, stops: 0, counted: 0 });
  });

  it('has no comparison for a very short distance', () => {
    expect(farAs(10)).toBeUndefined();
    expect(LANDMARKS[0].place).toBe('Brighton');
    expect(farAs(25_000)!.place).toBe('Sydney');
  });
});

describe('journey insight', () => {
  it('describes a commute', () => {
    const i = journeyInsight(travel, 'Walthamstow Central', 'Oxford Circus')!;
    expect(i.day).toBeGreaterThan(i.am);
    expect(i.rank!.place).toBeGreaterThanOrEqual(1);
    expect(i.rank!.place).toBeLessThan(10);
    expect(i.rank!.top.day).toBeGreaterThanOrEqual(i.day);
    // Millions start at one end and finish at the other; only some of them do both.
    expect(i.starts).toBeGreaterThan(5_000_000);
    expect(i.ends).toBeGreaterThan(20_000_000);
    expect(i.starts! / 250).toBeGreaterThan(i.day);
  });

  it('is undefined off the map', () => {
    expect(journeyInsight(travel, 'Hogwarts', 'Bank')).toBeUndefined();
  });
});

describe('station list', () => {
  it('has no two names that read the same', () => {
    const names = stations.map((s) => s.n);
    expect(new Set(names.map((n) => findStation(n)?.n)).size).toBe(names.length);
  });

  it('still recognises the names it used to list', () => {
    expect(normaliseStation('Shepherds Bush')).toBe('Shepherd’s Bush');
    expect(normaliseStation("Shepherd's Bush (Central)")).toBe('Shepherd’s Bush');
    expect(normaliseStation('London Euston')).toBe('Euston');
    expect(normaliseStation('London Liverpool Street')).toBe('Liverpool Street');
    expect(normaliseStation('London Paddington')).toBe('Paddington');
    expect(normaliseStation('Paddington (H&C Line)-Underground')).toBe('Paddington');
    expect(normaliseStation('Custom House (for ExCel)')).toBe('Custom House');
    expect(normaliseStation('Battersea Power Station')).toBe('Battersea Power Station');
    expect(normaliseStation('Queens Park')).toBe('Queen’s Park');
    expect(normaliseStation('Hammersmith (Dist&Picc Line)')).toBe('Hammersmith (District & Piccadilly)');
    expect(normaliseStation('Hammersmith (H&C Line)')).toBe('Hammersmith (Hammersmith & City)');
    expect(normaliseStation('Cutty Sark (for Maritime Greenwich)')).toBe('Cutty Sark');
  });
});

describe('formatting', () => {
  it('writes ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']);
  });

  it('writes big counts', () => {
    expect(bigCount(98_432_100)).toBe('98 million');
    expect(bigCount(4_613_379)).toBe('4.6 million');
    expect(bigCount(999_600)).toBe('1 million');
    expect(bigCount(641_200)).toBe('641,000');
    expect(bigCount(9_420)).toBe('9,420');
  });

  it('writes long durations', () => {
    expect(longDuration(45)).toBe('45 min');
    expect(longDuration(125)).toBe('2 hr 5 min');
    expect(longDuration(460 * 28)).toBe('8 days 23 hr');
    expect(longDuration(72 * 60)).toBe('3 days');
  });

  it('writes miles', () => {
    expect(milesText(7.04)).toBe('7 miles');
    expect(milesText(7.26)).toBe('7.3 miles');
    expect(milesText(1.02)).toBe('1 mile');
    expect(milesText(23.4)).toBe('23 miles');
  });
});

describe('security headers', () => {
  it('sends the same policy from Vercel as the page declares', async () => {
    const { CSP_HEADER, cspMeta } = await import('../vite.config');
    const vercel = (await import('../vercel.json')).default;
    const sent = vercel.headers[0].headers.find((h) => h.key === 'Content-Security-Policy')!.value;
    expect(sent).toBe(CSP_HEADER);
    expect(sent).toBe(`${cspMeta(true)}; frame-ancestors 'none'`);
    expect(sent).toContain("connect-src 'self';");
    expect(sent).not.toContain('unsafe');
  });

  it('lets nothing be sent from anywhere but Vercel', async () => {
    const { cspMeta } = await import('../vite.config');
    expect(cspMeta(false)).toContain("connect-src 'none'");
  });
});
