import type { CityConfig } from './compare';
import exchange from '../../fares/exchange.json';

/**
 * Every JSON file in /fares with "kind": "comparison" becomes a city. To add another, add
 * fares/<city>.json in the same shape as madrid.json. No code changes are needed.
 */
const files = import.meta.glob<{ default: { kind?: string } }>('../../fares/*.json', { eager: true });

export const CITIES: CityConfig[] = Object.values(files)
  .map((f) => f.default)
  .filter((c): c is CityConfig => c.kind === 'comparison')
  // Every city converts at the one shared rate for its currency, from fares/exchange.json.
  .map((c) => ({ ...c, exchange: (exchange.rates as Record<string, CityConfig['exchange']>)[c.currency] }))
  .filter((c) => c.exchange !== undefined)
  .sort((a, b) => Number(b.default ?? false) - Number(a.default ?? false) || a.city.localeCompare(b.city));
