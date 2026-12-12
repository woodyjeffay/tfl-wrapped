# TfL Wrapped

A year of London travel, drawn as one Tube line. Drop in your TfL journey history and scroll from the first stop to the terminus: journeys made, your most common journey, what you spent, and what the same travel would have cost in Madrid, Barcelona, Lisbon, Berlin, Paris, and Dublin.

“TfL Wrapped” is a working title that borrows TfL’s and Spotify’s marks. The site is not affiliated with Transport for London.

## Privacy

Everything happens in the browser. Files are read with `File.text()`, parsed in memory, and never uploaded, stored, or sent anywhere. There is no backend, no analytics, and no cookies. Fonts are bundled, so the page makes no third-party requests. The built site also carries a content security policy with `connect-src 'none'`, so the browser itself refuses to send anything anywhere.

## Ways in

1. **Upload a CSV** from [contactless.tfl.gov.uk](https://contactless.tfl.gov.uk) (Journey & payment history). Several files at once is fine; repeated rows are counted once.
2. **Enter a commute.** For Oyster users, whose history only goes back about eight weeks. The year is estimated from a typical week and labelled as an estimate throughout.

For demos, add `#sample` to the page address to load made-up sample data.

## Run it

```bash
npm install
npm run dev      # local server
npm test         # parser, stats, and fare tests
npm run build    # type-check and build to dist/
```

## How it fits together

| Path | What it does |
| --- | --- |
| `src/parse/` | CSV reader, contactless and Oyster row parsers, station-name normalising, de-duplication |
| `src/stats/` | Stats from parsed rows, and the commute estimate |
| `src/fares/` | Pass-based city comparison; loads every city config in `fares/` |
| `fares/<city>.json` | One file per comparison city: fares, sources, and last-checked date |
| `fares/exchange.json` | The one fixed exchange rate per currency, with its source and date, shared by every city |
| `fares/london.json` | Peak pay-as-you-go singles by zone, used only for the commute estimate |
| `src/ui/` | Landing page, the scrolling line, the stations, and the share card |
| `tests/fixtures/` | Real contactless exports with stations swapped and times shifted |

### The comparison

For each month with any travel, the city’s cost is the cheaper of one monthly pass or enough 10-journey tickets to cover that month’s journeys. Journeys are not repriced one by one. The total is converted at the fixed rate in `fares/exchange.json`.

### Adding a city

Add `fares/<city>.json` in the same shape as `fares/madrid.json`, with `"kind": "comparison"`. It is picked up automatically and appears as another bar at the interchange. The city marked `"default": true` is shown first.

### Keeping fares current

Madrid’s and Barcelona’s discounts are renewed year by year, Paris rises to €93.40 on 1 January 2027, Dublin’s fares rise in January 2027 (monthly ticket to €110), and Berlin’s Deutschlandticket is due to be index-linked. Before each release, check each city’s prices at the source in its config, then update the prices and `lastChecked`, and the rate and its date in `fares/exchange.json`.

## Known limits

- The Oyster parser follows the historical statement layout and has not been tested against a real export.
- Top-ups and refunds do not appear in the contactless samples, so that handling is tested with made-up rows only.
- Journeys after midnight are filed by TfL under the previous day, and are counted in that day’s month.
- Histories shorter than 11 months are scaled up to a year from their full months, and those figures are marked as estimates. A first or last month counts as full only if the data reaches within four days of its edge.
- The commute estimate assumes peak fares both ways and ignores caps.

## Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. In the repository settings, set Pages to deploy from GitHub Actions.

## Credits

Station names, zones, and London fares come from the TfL Unified API (Powered by TfL Open Data). Typefaces are Hammersmith One and Cabin, both under the SIL Open Font License.
