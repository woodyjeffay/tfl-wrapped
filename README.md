# TfL Wrapped

A year of London travel, drawn as one Tube line. Drop in your TfL journey history, or just type in your commute, and scroll from the first stop to the terminus: journeys made, how many other people make the same trip, how far you went, how long you spent on the move, what you spent, and what the same travel would have cost in Madrid, Barcelona, Lisbon, Berlin, Paris, and Dublin.

“TfL Wrapped” is a working title that borrows TfL’s and Spotify’s marks. The site is not affiliated with Transport for London.

## Privacy

Everything happens in the browser. Files are read with `File.text()`, parsed in memory, and never uploaded, stored, or sent anywhere. There is no backend and there are no cookies. Fonts are bundled, so the page makes no third-party requests. The built site also carries a content security policy, which allows no inline scripts or styles.

On Vercel, the site counts visits with [Vercel Web Analytics](https://vercel.com/docs/analytics). It records page views with details such as the referring site, country, browser, and device type. It is never given journey files or anything typed into the page. The script and its reports use the site’s own address, so the policy there has `connect-src 'self'`, which blocks every other destination. That policy also goes out as a response header (`vercel.json`), with the usual hardening headers beside it; a test keeps the two copies identical.

The GitHub Pages build has no analytics. Its policy keeps `connect-src 'none'`, so the browser itself refuses to send anything anywhere.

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
| `src/stats/` | Stats from parsed rows, the commute estimate, and what TfL’s figures say about a journey (`travel.ts`, `insights.ts`) |
| `src/data/travel.json` | TfL’s passenger figures, boiled down. Built by `scripts/build-travel-data.py`; loaded only when results are shown |
| `src/fares/` | Pass-based city comparison; loads every city config in `fares/` |
| `fares/<city>.json` | One file per comparison city: fares, sources, and last-checked date |
| `fares/exchange.json` | The one fixed exchange rate per currency, with its source and date, shared by every city |
| `fares/london.json` | Peak pay-as-you-go singles by zone, used only for the commute estimate |
| `src/ui/` | Landing page, the scrolling line, the stations, and the share card |
| `tests/fixtures/` | Real contactless exports with stations swapped and times shifted |

### Fellow travellers, distance, and stops

These come from TfL open data, bundled with the site so nothing is fetched at run time:

- **People making the same trip**: NUMBAT 2024 origin-destination estimates for a typical Tuesday to Thursday, with the morning peak (07:00 to 10:00) kept separately. Pairs TfL puts below one journey a day are left out and shown as “almost no one”.
- **Station busyness**: annualised entries and exits from the 2025 station counts.
- **Distance**: a straight line between station coordinates from the Unified API, so it understates the track distance and says so.
- **Stops and lines**: the fewest-stops route over NUMBAT’s line links, with each change of line counted as five extra stops. It is a guess at the obvious route, not a journey planner.

To rebuild `src/data/travel.json` when TfL publishes a new year, download into one folder:

| Save as | From |
| --- | --- |
| `od.csv` | `NUMBAT/NUMBAT <year>/OD Data/NBT<yy>TWT5d_od_network_tb_lf_o.csv` at [crowding.data.tfl.gov.uk](https://crowding.data.tfl.gov.uk) |
| `outputs.xlsx` | `NUMBAT/NUMBAT <year>/NBT<yy>TWT_Outputs.xlsx`, same site |
| `counts.xlsx` | `Annual Station Counts/<year>/AC<year>_AnnualisedEntryExit_public.xlsx`, same site |
| `sp-tube.json`, `sp-dlr.json`, `sp-overground.json`, `sp-elizabeth-line.json` | `https://api.tfl.gov.uk/StopPoint/Mode/<mode>` |

Then run `python3 -I scripts/build-travel-data.py path/to/folder` (standard library only), update `odYear` and `countsYear` in the script, and check the lists it prints of stations it could not match.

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
- TfL’s journey figures are modelled estimates for a midweek day, not counts, so they are shown to two significant figures and anything under ten is not quoted. Summed over each station they match TfL’s own entry counts (median within 1%), except at some stations shared with National Rail (Euston, Liverpool Street, Twyford), where the two differ by a third or more and the figures deserve less trust. They cover the Tube, DLR, Overground, and Elizabeth line only. Stations that share a name across modes (Canary Wharf, West Hampstead) are added together, and Bank and Monument are one station.
- Cutty Sark was closed for most of 2025, so it has no yearly count.

## Deploying

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages on every push to `main`. In the repository settings, set Pages to deploy from GitHub Actions.

`vercel.json` lets the same build run on Vercel, where it also gets real security headers, long-lived caching for the hashed assets, and Web Analytics (switched on in the Vercel project; the script is added only when Vercel does the build). `vercel` makes a preview deployment; `vercel --prod` publishes.

## Credits

Station names, zones, coordinates, London fares, journey estimates (NUMBAT), and station counts come from Transport for London (Powered by TfL Open Data). Contains OS data © Crown copyright and database rights 2016, and Geomni UK Map data © and database rights 2019. Typefaces are Hammersmith One and Cabin, both under the SIL Open Font License.
