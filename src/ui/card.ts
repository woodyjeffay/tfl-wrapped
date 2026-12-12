import { num, pounds } from '../format';

export const APP_NAME = 'Tapped';

/** What goes on a share card. Totals only: no stations, dates, or card details. */
export interface CardData {
  estimated: boolean;
  /** "year", "month", or "3 months". */
  span: string;
  journeys: number;
  spent: number;
  city: string;
  cityColour: string;
  cityCost: number;
  saving: number;
}

export const CARD_SIZES = {
  story: { width: 1080, height: 1920, label: 'Story, 1080 × 1920' },
  link: { width: 1200, height: 630, label: 'Link preview, 1200 × 630' },
} as const;
export type CardKind = keyof typeof CARD_SIZES;

const INK = '#0b1f8f';
const BODY = '#1d2233';
const MUTED = '#5a6072';
const LONDON = '#dc241f';
const DISPLAY = '"Hammersmith One", "Gill Sans", sans-serif';
const TEXT = 'Cabin, "Gill Sans", sans-serif';

export function savingLine(data: CardData, firstPerson = false): string {
  const who = firstPerson ? 'I’d' : 'You’d';
  const about = data.estimated ? 'about ' : '';
  if (data.saving > 0) return `${who} have saved ${about}${pounds(data.saving)}.`;
  if (data.saving < 0) return `London was cheaper by ${about}${pounds(-data.saving)}.`;
  return 'It comes out the same.';
}

export function cardAltText(data: CardData): string {
  const est = data.estimated ? 'Estimated: ' : '';
  return `${est}${num(data.journeys)} journeys in London, ${pounds(data.spent)} spent. The same ${data.span} in ${data.city}: ${pounds(data.cityCost)}. ${savingLine(data, true)}`;
}

/** Canvas text only uses a web font once it has loaded, so wait for the ones we draw with. */
export async function fontsReady(): Promise<void> {
  if (!('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load(`400 80px ${DISPLAY}`),
      document.fonts.load(`500 40px ${TEXT}`),
      document.fonts.load(`700 40px ${TEXT}`),
    ]);
  } catch {
    // Fall back to system fonts.
  }
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, stroke: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.lineWidth = stroke;
  ctx.strokeStyle = '#111528';
  ctx.stroke();
}

function drawStory(ctx: CanvasRenderingContext2D, d: CardData) {
  const lineX = 112;
  const lw = 36;
  const textX = 260;
  const stations = { title: 230, journeys: 540, spent: 850, city: 1290, end: 1740 };
  const rise = 150;

  // The second city's line joins from the right at 45° and ends at the interchange.
  ctx.strokeStyle = d.cityColour;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(1080, stations.city - rise);
  ctx.lineTo(lineX + lw * 1.5 + 4 + rise, stations.city - rise);
  ctx.lineTo(lineX + lw * 1.5 + 4, stations.city);
  ctx.lineTo(lineX + lw * 1.5 + 4, stations.city + 6);
  ctx.stroke();

  ctx.fillStyle = LONDON;
  ctx.fillRect(lineX, stations.title, lw, stations.end - stations.title);
  ctx.fillRect(lineX - 36, stations.title - 14, lw + 72, 28);
  ctx.fillRect(lineX - 36, stations.end - 14, lw + 72, 28);
  for (const y of [stations.journeys, stations.spent]) ctx.fillRect(lineX + lw, y - lw / 2, 40, lw);
  pill(ctx, lineX - 22, stations.city - 42, lw * 2 + 48, 84, 14);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = `400 120px ${DISPLAY}`;
  ctx.fillText(APP_NAME, textX, stations.title + 40);
  ctx.fillStyle = BODY;
  ctx.font = `500 44px ${TEXT}`;
  ctx.fillText(d.estimated ? 'My year of London travel, estimated' : `My ${d.span} of London travel`, textX, stations.title + 110);

  const stat = (y: number, name: string, figure: string) => {
    ctx.fillStyle = INK;
    ctx.font = `400 56px ${DISPLAY}`;
    ctx.fillText(name, textX, y + 18);
    ctx.font = `700 190px ${TEXT}`;
    ctx.fillText(figure, textX - 6, y + 200, 760);
  };
  stat(stations.journeys, 'Journeys made', num(d.journeys));
  stat(stations.spent, 'Total spent', pounds(d.spent));

  ctx.fillStyle = INK;
  ctx.font = `400 56px ${DISPLAY}`;
  ctx.fillText(`Change here for ${d.city}`, textX, stations.city + 18);
  ctx.fillStyle = BODY;
  ctx.font = `500 44px ${TEXT}`;
  ctx.fillText(`The same ${d.span} on ${d.city}’s passes`, textX, stations.city + 90);
  ctx.fillStyle = d.cityColour;
  ctx.font = `700 150px ${TEXT}`;
  ctx.fillText(pounds(d.cityCost), textX - 4, stations.city + 235, 760);
  ctx.fillStyle = INK;
  ctx.font = `700 62px ${TEXT}`;
  ctx.fillText(savingLine(d, true), textX, stations.city + 335, 780);

  ctx.fillStyle = MUTED;
  ctx.font = `500 38px ${TEXT}`;
  ctx.fillText('Made in the browser from my TfL journey history', textX, stations.end + 12);
}

function drawLink(ctx: CanvasRenderingContext2D, d: CardData) {
  const y = 300;
  const lw = 24;
  const xs = { start: 70, journeys: 110, spent: 430, city: 830, end: 1130 };

  ctx.strokeStyle = d.cityColour;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(1200, y - lw - 3 - 150);
  ctx.lineTo(xs.city + 150, y - lw - 3 - 150);
  ctx.lineTo(xs.city, y - lw - 3);
  ctx.lineTo(xs.city - 4, y - lw - 3);
  ctx.stroke();

  ctx.fillStyle = LONDON;
  ctx.fillRect(xs.start, y - lw / 2, xs.end - xs.start, lw);
  ctx.fillRect(xs.start - 9, y - 34, 18, 68);
  ctx.fillRect(xs.end - 9, y - 34, 18, 68);
  for (const x of [xs.journeys, xs.spent]) ctx.fillRect(x + 20, y + lw / 2, lw, 26);
  pill(ctx, xs.city - 28, y - lw * 1.5 - 17, 56, lw * 2 + 34, 9);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = `400 76px ${DISPLAY}`;
  ctx.fillText(APP_NAME, 70, 110);
  ctx.fillStyle = BODY;
  ctx.font = `500 30px ${TEXT}`;
  ctx.fillText(d.estimated ? 'A year of London travel, estimated' : d.span.includes(' ') ? `${d.span} of London travel` : `A ${d.span} of London travel`, 70, 158);

  const stat = (x: number, name: string, figure: string, colour = INK) => {
    ctx.fillStyle = INK;
    ctx.font = `400 34px ${DISPLAY}`;
    ctx.fillText(name, x + 20, y + 84);
    ctx.fillStyle = colour;
    ctx.font = `700 92px ${TEXT}`;
    ctx.fillText(figure, x + 18, y + 178, 330);
  };
  stat(xs.journeys, 'Journeys made', num(d.journeys));
  stat(xs.spent, 'Total spent', pounds(d.spent));
  stat(xs.city - 40, `In ${d.city}`, pounds(d.cityCost), d.cityColour);

  ctx.fillStyle = INK;
  ctx.font = `700 44px ${TEXT}`;
  ctx.fillText(savingLine(d), 130, y + 270);
}

export function drawCard(canvas: HTMLCanvasElement, kind: CardKind, data: CardData) {
  const { width, height } = CARD_SIZES[kind];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  if (kind === 'story') drawStory(ctx, data);
  else drawLink(ctx, data);
}

export function cardBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not make the image.'))), 'image/png'),
  );
}

export const cardFileName = (kind: CardKind) => `${APP_NAME.toLowerCase()}-${kind}-${CARD_SIZES[kind].width}x${CARD_SIZES[kind].height}.png`;

/** True when this browser can hand a PNG to the system share sheet. */
export function canShareFiles(): boolean {
  if (!navigator.canShare || !navigator.share) return false;
  try {
    return navigator.canShare({ files: [new File([''], 'card.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}
