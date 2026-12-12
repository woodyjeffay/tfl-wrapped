import { CITIES } from '../fares/cities';
import { compareCity, type CityConfig } from '../fares/compare';
import { duration, esc, localMoney, longDate, monthName, num, plural, pounds, spanName } from '../format';
import type { CommuteInput } from '../stats/commute';
import type { ParseResult, Projection, Stats } from '../types';
import {
  CARD_SIZES,
  canShareFiles,
  cardAltText,
  cardBlob,
  cardFileName,
  drawCard,
  fontsReady,
  savingLine,
  type CardData,
  type CardKind,
} from './card';

export interface View {
  stats: Stats;
  report?: ParseResult;
  commute?: CommuteInput;
  sample?: boolean;
}

const tag = (stats: Stats) => (stats.estimated ? '<p class="estimate-tag">Estimate</p>' : '');

/** "your 3 full months" or "your one full month, November" */
const basis = (p: Projection) =>
  p.months.length === 1 ? `your one full month, ${monthName(p.months[0])}` : `your ${p.months.length} full months`;

/** A line scaling a measured figure up to a year, for histories shorter than a year. */
const projected = (stats: Stats, text: (p: Projection) => string) =>
  stats.projection ? `<p class="projection"><span class="estimate-tag">Estimate</span> ${text(stats.projection)}</p>` : '';

function reportHtml(view: View): string {
  const { stats, report, commute } = view;
  if (commute) {
    return `<div class="report"><p><strong>Everything below is an estimate.</strong> It’s worked out from ${esc(commute.from)} to ${esc(commute.to)} and back, ${plural(commute.daysPerWeek, 'day')} a week for ${plural(commute.weeksPerYear, 'week')}, at ${pounds(commute.fare, true)} each way.</p></div>`;
  }
  if (!report) return '';
  const lines: string[] = [];
  const files = report.files.filter((f) => f.format !== 'unknown').length;
  lines.push(
    view.sample
      ? `<p><strong>This is made-up sample data</strong>, not anyone’s real travel.</p>`
      : `<p><strong>Read ${plural(files, 'file')}</strong>: ${plural(stats.journeys, 'journey')}${stats.period ? `, ${longDate(stats.period.from)} to ${longDate(stats.period.to)}` : ''}.</p>`,
  );
  if (stats.projection && !view.sample) {
    lines.push(`<p>That’s less than a year, so figures marked Estimate are scaled up to a year from ${basis(stats.projection)}.</p>`);
  }
  if (report.duplicates > 0) lines.push(`<p>${plural(report.duplicates, 'repeated row')} counted once.</p>`);
  if (report.issues.length > 0) {
    lines.push(
      `<details><summary>${plural(report.issues.length, 'row')} we couldn’t fully read</summary><ul>${report.issues
        .slice(0, 50)
        .map((i) => `<li>${esc(i.file)}, line ${i.line}: ${esc(i.reason)}<br>${esc(i.text)}</li>`)
        .join('')}</ul>${report.issues.length > 50 ? `<p class="small">And ${num(report.issues.length - 50)} more.</p>` : ''}</details>`,
    );
  }
  return `<div class="report">${lines.join('')}</div>`;
}

function journeysHtml(stats: Stats): string {
  const perWeek = Math.max(1, Math.round(stats.perWeek));
  const when = stats.period ? `, between ${longDate(stats.period.from)} and ${longDate(stats.period.to)}` : ', averaged over the year';
  const split = stats.busJourneys > 0 ? ` ${num(stats.railJourneys)} by rail and ${num(stats.busJourneys)} by bus.` : '';

  let spurs = '';
  if (!stats.estimated && stats.months.length > 1) {
    const max = Math.max(...stats.months.map((m) => m.journeys), 1);
    const years = new Set(stats.months.map((m) => m.key.slice(0, 4))).size > 1;
    const items = stats.months.map((m, i) => {
      const peak = m === stats.busiestMonth;
      const year = years && (i === 0 || m.key.endsWith('-01')) ? ` ${m.key.slice(0, 4)}` : '';
      return `<li${peak ? ' class="peak"' : ''} style="--v:${((m.journeys / max) * 100).toFixed(1)};--i:${i}"><span class="spur${m.journeys === 0 ? ' none' : ''}"></span><span class="lab">${monthName(m.key, true)}${year} <b>${num(m.journeys)}</b>${peak ? ', your busiest' : ''}</span></li>`;
    });
    spurs = `<ul class="spurs grow" aria-label="Journeys by month">${items.join('')}</ul>`;
  }

  return `<section class="stop stat" aria-labelledby="s-journeys">
    <span class="tick" aria-hidden="true"></span>
    <h2 id="s-journeys" tabindex="-1">Journeys made</h2>
    <div class="reveal">${tag(stats)}
      <p class="figure">${num(stats.journeys)}</p>
      <p class="aside">About ${num(perWeek)} a week${when}.${split}</p>
      ${projected(stats, (p) => `About ${num(p.journeys)} a year at this rate, based on ${basis(p)}.`)}
      ${spurs}
    </div>
  </section>`;
}

function commonHtml(stats: Stats): string {
  const top = stats.topJourney;
  if (!top) return '';
  const times = stats.estimated ? `About ${plural(top.count, 'time')} each way.` : `${plural(top.count, 'time')}.`;
  const also = stats.topStation
    ? `<p class="also">Your most-used station was <b>${esc(stats.topStation.name)}</b>, at one end of ${plural(stats.topStation.count, 'journey')}.</p>`
    : '';
  return `<section class="stop stat" aria-labelledby="s-common">
    <span class="tick" aria-hidden="true"></span>
    <h2 id="s-common">Most common journey</h2>
    <div class="reveal">${tag(stats)}
      <p class="route">${esc(top.from)}<span class="arrow" aria-hidden="true">↓</span><span class="sr"> to </span>${esc(top.to)}</p>
      <p class="aside">${times}</p>
      ${also}
    </div>
  </section>`;
}

function longestHtml(stats: Stats): string {
  const l = stats.longest;
  if (!l) return '';
  return `<section class="stop stat" aria-labelledby="s-longest">
    <span class="tick" aria-hidden="true"></span>
    <h2 id="s-longest">Longest trip</h2>
    <div class="reveal">
      <p class="figure mid">${duration(l.minutes)}</p>
      <p class="aside">${esc(l.from)} to ${esc(l.to)}, on ${longDate(l.date)}, from touching in to touching out.</p>
    </div>
  </section>`;
}

function spentHtml(stats: Stats): string {
  const each = stats.journeys > 0 ? `About ${pounds(stats.spent / stats.journeys, true)} a journey.` : '';
  const free = stats.freeJourneys > 0 ? ` ${plural(stats.freeJourneys, 'journey')} cost nothing because you’d hit a daily cap.` : '';
  const incomplete =
    stats.incomplete > 0
      ? `<p class="aside">${plural(stats.incomplete, 'journey was', 'journeys were')} incomplete, so TfL may have charged a maximum fare.</p>`
      : '';
  const basis = stats.estimated ? 'At peak pay-as-you-go fares, before any caps.' : 'The charges and refunds in your file, added up as they are.';
  return `<section class="stop stat" aria-labelledby="s-spent">
    <span class="tick" aria-hidden="true"></span>
    <h2 id="s-spent">Total spent</h2>
    <div class="reveal">${tag(stats)}
      <p class="figure">${pounds(stats.spent)}</p>
      <p class="aside">${each}${free}</p>
      ${projected(stats, (p) => `About ${pounds(p.spent)} a year at this rate.`)}
      ${incomplete}
      <p class="small">${basis}</p>
    </div>
  </section>`;
}

function interchangeHtml(stats: Stats, cities: CityConfig[]): string {
  // The age toggle is offered when any city prices by age; its labels come from that city.
  const banded = cities.find((c) => c.ageBands.length > 1);
  const bands = banded
    ? `<div class="seg" role="group" aria-label="Your age">${banded.ageBands
        .map((b) => `<button type="button" data-band="${esc(b.id)}" aria-pressed="false">${esc(b.label)}</button>`)
        .join('')}</div>`
    : '';
  const rows = cities
    .map(
      (c) => `<li class="city" data-row="${esc(c.id)}" style="--c:${esc(c.lineColour)}">
          <button type="button" class="pick" data-city="${esc(c.id)}" aria-pressed="false">
            <span class="who">${esc(c.city)}</span>
            <span class="row"><span class="spur"></span><span class="amt"></span></span>
          </button>
        </li>`,
    )
    .join('');
  const many = cities.length > 1;
  return `<section class="stop stat interchange" aria-labelledby="s-city">
    <div class="city-line" aria-hidden="true">
      <svg class="in" viewBox="0 0 120 110"><path d="M120 25 H84 L39 70 V110"/></svg>
      <span class="far in"></span>
      <span class="run"></span>
      <span class="far out"></span>
      <svg class="out" viewBox="0 0 120 110"><path d="M39 0 V40 L84 85 H120"/></svg>
    </div>
    <span class="city-label" aria-hidden="true" data-out="network"></span>
    <span class="ring" aria-hidden="true"></span>
    <h2 id="s-city">Change here for<span data-out="city">…</span></h2>
    <div class="reveal">${stats.estimated || stats.projection ? '<p class="estimate-tag">Estimate</p>' : ''}
      <p>${stats.projection ? 'A year of travel at your rate' : `The same ${spanName(stats.months.length, stats.estimated)} of travel`}, at ${many ? 'other cities’' : `${esc(cities[0].city)}’s`} prices.</p>
      ${bands}
      ${many ? '<p class="small hint">Choose a city to see what you’d have saved and how its figure is worked out.</p>' : ''}
      <ul class="versus grow" aria-label="Cost of your travel: London against ${many ? 'other cities' : esc(cities[0].city)}">
        <li class="london" style="--i:0">
          <span class="who">London, ${stats.projection ? 'a year at your rate' : stats.estimated ? 'our estimate' : 'what you paid'}</span>
          <div class="row"><span class="spur" data-bar="london"></span><span class="amt">${stats.projection ? `~${pounds(stats.projection.spent)}` : pounds(stats.spent)}</span></div>
        </li>
        ${rows}
      </ul>
      <p class="saving" data-out="saving" aria-live="polite"></p>
      <p class="small" data-out="method"></p>
      <p class="small" data-out="rate"></p>
      <details data-out="more"><summary>More about <span data-out="city2"></span>’s fares</summary><p class="small" data-out="checked"></p><p class="small" data-out="notes"></p></details>
    </div>
  </section>`;
}

function terminusHtml(): string {
  const share = canShareFiles();
  const card = (kind: CardKind) => `<div class="card ${kind}">
      <canvas data-card="${kind}" role="img" aria-label=""></canvas>
      <div class="actions">
        <button class="btn" type="button" data-download="${kind}" aria-label="Download the ${CARD_SIZES[kind].label} image">Download PNG</button>
        ${share ? `<button class="btn second" type="button" data-share="${kind}" aria-label="Share the ${CARD_SIZES[kind].label} image">Share</button>` : ''}
      </div>
    </div>`;
  return `<section class="stop stat end" aria-labelledby="s-end">
    <span class="terminus-end" aria-hidden="true"></span>
    <h2 id="s-end">Terminus</h2>
    <div class="reveal">
      <p>Share your results.</p>
      <p class="error" data-out="share-error" role="alert" hidden></p>
      <div class="cards">${card('story')}${card('link')}</div>
      <p class="again"><button class="btn second" type="button" data-again>Start again</button></p>
    </div>
  </section>`;
}

/** Render every station for this data into root, and wire up the controls. */
export function renderResults(root: HTMLElement, view: View, onAgain: () => void) {
  const { stats } = view;
  const cities = CITIES;

  root.innerHTML = `<section class="stop note" aria-label="About this data">${reportHtml(view)}</section>
    ${journeysHtml(stats)}${commonHtml(stats)}${longestHtml(stats)}${spentHtml(stats)}
    ${cities.length ? interchangeHtml(stats, cities) : ''}${cities.length ? terminusHtml() : ''}`;

  root.querySelector('[data-again]')?.addEventListener('click', onAgain);
  if (cities.length === 0) return;

  const out = (name: string) => root.querySelector<HTMLElement>(`[data-out="${name}"]`)!;
  const section = root.querySelector<HTMLElement>('.interchange')!;
  const list = root.querySelector<HTMLElement>('.versus')!;
  // A short history is priced on its full months, then every total is scaled up to a year.
  const proj = stats.projection;
  const monthly = proj ? proj.monthJourneys : stats.months.map((m) => m.journeys);
  const scale = proj ? proj.scale : 1;
  const londonTotal = proj ? proj.spent : stats.spent;
  const approx = stats.estimated || proj !== undefined;
  // No city is chosen until the reader picks a bar. The share cards use the default city until then.
  let cityId: string | undefined;
  let bandId: string | undefined;
  let cardData: CardData;

  function show() {
    const results = cities.map((city) => {
      const r = compareCity(monthly, city, bandId);
      return { ...r, yearGbp: Math.round(r.totalGbp * scale), yearLocal: Math.round(r.totalLocal * scale) };
    });
    const max = Math.max(londonTotal, ...results.map((r) => r.yearGbp), 1);
    root.querySelector<HTMLElement>('[data-bar="london"]')!.style.setProperty('--v', ((Math.max(londonTotal, 0) / max) * 100).toFixed(1));

    const activeBand = bandId ?? cities.find((c) => c.ageBands.length > 1)?.ageBands.find((b) => b.default)?.id;
    for (const b of root.querySelectorAll<HTMLElement>('[data-band]')) b.setAttribute('aria-pressed', String(b.dataset.band === activeBand));

    // Dearest first, so the bars step down from London.
    [...results]
      .sort((a, b) => b.yearGbp - a.yearGbp)
      .forEach((r, i) => {
        const row = list.querySelector<HTMLElement>(`[data-row="${r.city.id}"]`)!;
        list.append(row);
        row.style.setProperty('--i', String(i + 2));
        const bar = row.querySelector<HTMLElement>('.spur')!;
        bar.style.setProperty('--v', ((r.yearGbp / max) * 100).toFixed(1));
        bar.classList.toggle('none', r.yearGbp === 0);
        row.querySelector('.amt')!.textContent = `${approx ? '~' : ''}${pounds(r.yearGbp)}`;
        row.querySelector('.pick')!.setAttribute('aria-pressed', String(r.city.id === cityId));
      });

    const picked = cityId !== undefined;
    list.classList.toggle('unpicked', !picked);
    for (const name of ['saving', 'method', 'rate', 'more']) out(name).hidden = !picked;
    const c = results.find((r) => r.city.id === (cityId ?? cities[0].id))!;
    const city = c.city;
    const band = city.ageBands.find((b) => b.id === c.bandId)!;
    const money = (amount: number) => localMoney(Math.round(amount * 100), city.currencySymbol);
    cardData = {
      estimated: approx,
      span: proj ? 'year' : spanName(stats.months.length, stats.estimated),
      journeys: proj ? proj.journeys : stats.journeys,
      spent: londonTotal,
      city: city.city,
      cityColour: city.lineColour,
      cityCost: c.yearGbp,
      saving: londonTotal - c.yearGbp,
    };

    section.style.setProperty('--city', picked ? city.lineColour : '#7d8296');
    out('network').textContent = picked ? city.network : '';
    out('city').textContent = picked ? ` ${city.city}` : '…';
    out('city2').textContent = city.city;
    out('notes').textContent = city.notes;
    out('saving').textContent = savingLine(cardData);

    const parts: string[] = [];
    if (c.passMonths > 0) parts.push(plural(c.passMonths, 'monthly pass', 'monthly passes'));
    if (c.ticketMonths > 0) parts.push(`${plural(c.ticketMonths, 'month')} on tickets`);
    const tickets =
      c.multiTicket.journeys > 1
        ? `enough ${c.multiTicket.name}s at ${money(c.multiTicket.price)} each to cover that month’s journeys`
        : `the ${c.multiTicket.name} of ${money(c.multiTicket.price)} for every journey`;
    const fallback = c.bandMatched ? '' : ` We found no comparable under-26 pass for ${city.city}, so this is the adult price.`;
    out('method').textContent =
      band.pass.price === 0
        ? `${city.city}: ${band.pass.name}. Nothing to pay.`
        : `${city.city}: ${proj ? (proj.months.length === 1 ? `for ${basis(proj)}` : `for each of ${basis(proj)}`) : 'for each month you travelled'}, ` +
          `we take whichever is cheaper: one ${band.pass.name} at ${money(band.pass.price)}, or ${tickets}. ` +
          `That comes to ${localMoney(c.totalLocal, city.currencySymbol)}, from ${parts.join(' and ')}` +
          `${proj ? `, or about ${localMoney(c.yearLocal, city.currencySymbol)} over a year` : ''}.${fallback}`;

    out('rate').textContent = `${city.currencySymbol}1 = £${city.exchange.gbpPerUnit.toFixed(3)}, the ${city.exchange.source} on ${longDate(city.exchange.date)}.`;

    const host = new URL(city.sources[0].url).host.replace(/^www\./, '');
    const checked = out('checked');
    checked.textContent = `Fares last checked on ${longDate(city.lastChecked)} at `;
    const link = document.createElement('a');
    link.href = city.sources[0].url;
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    link.textContent = host;
    checked.append(link, '.');

    void fontsReady().then(() => {
      for (const canvas of root.querySelectorAll<HTMLCanvasElement>('[data-card]')) {
        drawCard(canvas, canvas.dataset.card as CardKind, cardData);
        canvas.setAttribute('aria-label', `Share card. ${cardAltText(cardData)}`);
      }
    });
  }

  for (const b of root.querySelectorAll<HTMLElement>('[data-band]')) {
    b.addEventListener('click', () => {
      bandId = b.dataset.band;
      show();
    });
  }
  for (const b of root.querySelectorAll<HTMLElement>('[data-city]')) {
    b.addEventListener('click', () => {
      cityId = b.dataset.city!;
      show();
    });
  }
  show();

  const canvasFor = (kind: string) => root.querySelector<HTMLCanvasElement>(`[data-card="${kind}"]`)!;
  const shareError = out('share-error');
  const fail = (message: string) => {
    shareError.textContent = message;
    shareError.hidden = false;
  };

  for (const button of root.querySelectorAll<HTMLElement>('[data-download]')) {
    button.addEventListener('click', async () => {
      const kind = button.dataset.download as CardKind;
      try {
        const url = URL.createObjectURL(await cardBlob(canvasFor(kind)));
        const a = document.createElement('a');
        a.href = url;
        a.download = cardFileName(kind);
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        shareError.hidden = true;
      } catch {
        fail('We couldn’t make the image. Try again, or take a screenshot of the card.');
      }
    });
  }
  for (const button of root.querySelectorAll<HTMLElement>('[data-share]')) {
    button.addEventListener('click', async () => {
      const kind = button.dataset.share as CardKind;
      try {
        const file = new File([await cardBlob(canvasFor(kind))], cardFileName(kind), { type: 'image/png' });
        await navigator.share({ files: [file], text: cardAltText(cardData) });
        shareError.hidden = true;
      } catch (err) {
        // Closing the share sheet is not an error.
        if ((err as DOMException)?.name !== 'AbortError') fail('Sharing didn’t work here. Download the PNG instead.');
      }
    });
  }
}
