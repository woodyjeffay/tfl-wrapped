export interface MultiTicket {
  name: string;
  journeys: number;
  price: number;
  url: string;
}

export interface CityConfig {
  kind: 'comparison';
  id: string;
  /** The city shown first. */
  default?: boolean;
  city: string;
  network: string;
  lineColour: string;
  currency: string;
  currencySymbol: string;
  lastChecked: string;
  exchange: { gbpPerUnit: number; date: string; source: string; url: string };
  ageBands: {
    id: string;
    label: string;
    default?: boolean;
    pass: { name: string; price: number; url: string };
    /** Set when this age band pays a different per-journey fare from the city's usual one. */
    multiTicket?: MultiTicket;
  }[];
  multiTicket: MultiTicket;
  sources: { label: string; url: string }[];
  notes: string;
}

export interface MonthCost {
  journeys: number;
  /** Local currency, in cents. */
  cost: number;
  choice: 'pass' | 'tickets' | 'none';
}

export interface Comparison {
  city: CityConfig;
  bandId: string;
  /** False when the city has no pass for the age band asked for, so the default was used. */
  bandMatched: boolean;
  /** The per-journey ticket used for this age band. */
  multiTicket: MultiTicket;
  months: MonthCost[];
  passMonths: number;
  ticketMonths: number;
  /** Local currency, in cents. */
  totalLocal: number;
  /** Pence. */
  totalGbp: number;
}

const cents = (amount: number) => Math.round(amount * 100);

/**
 * Pass-based comparison. For each month with any travel, the city's cost is the cheaper of one
 * monthly pass or enough multi-journey tickets to cover that month's journeys. Journeys are not
 * repriced one by one.
 */
export function compareCity(monthlyJourneys: number[], city: CityConfig, bandId?: string): Comparison {
  const band = city.ageBands.find((b) => b.id === bandId) ?? city.ageBands.find((b) => b.default) ?? city.ageBands[0];
  const pass = cents(band.pass.price);
  const multi = band.multiTicket ?? city.multiTicket;
  const ticket = cents(multi.price);

  const months: MonthCost[] = monthlyJourneys.map((journeys) => {
    if (journeys <= 0) return { journeys: 0, cost: 0, choice: 'none' };
    const tickets = Math.ceil(journeys / multi.journeys) * ticket;
    return tickets < pass ? { journeys, cost: tickets, choice: 'tickets' } : { journeys, cost: pass, choice: 'pass' };
  });

  const totalLocal = months.reduce((sum, m) => sum + m.cost, 0);
  return {
    city,
    bandId: band.id,
    bandMatched: bandId === undefined || band.id === bandId,
    multiTicket: multi,
    months,
    passMonths: months.filter((m) => m.choice === 'pass').length,
    ticketMonths: months.filter((m) => m.choice === 'tickets').length,
    totalLocal,
    totalGbp: Math.round(totalLocal * city.exchange.gbpPerUnit),
  };
}
