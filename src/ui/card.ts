import { num, pounds } from '../format';

export const APP_NAME = 'TfL Wrapped';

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
  story: { width: 1080, height: 1920, label: 'story (1080 × 1920)' },
} as const;
export type CardKind = keyof typeof CARD_SIZES;

const INK = '#0b1f8f';
const BODY = '#1d2233';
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

/** An interchange as the Tube map draws it: a white circle with a dark outline, centred on the line. */
function interchange(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, stroke: number) {
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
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

  // The second city's line joins from the right at 45° and meets the London line at the interchange.
  ctx.strokeStyle = d.cityColour;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(1080, stations.city - rise);
  ctx.lineTo(lineX + lw / 2 + rise, stations.city - rise);
  ctx.lineTo(lineX + lw / 2, stations.city);
  ctx.stroke();

  ctx.fillStyle = LONDON;
  ctx.fillRect(lineX, stations.title, lw, stations.end - stations.title);
  ctx.fillRect(lineX - 36, stations.title - 14, lw + 72, 28);
  ctx.fillRect(lineX - 36, stations.end - 14, lw + 72, 28);
  for (const y of [stations.journeys, stations.spent]) ctx.fillRect(lineX - 26, y - lw / 2, lw + 52, lw);
  interchange(ctx, lineX + lw / 2, stations.city, 30, 12);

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
}

export function drawCard(canvas: HTMLCanvasElement, kind: CardKind, data: CardData) {
  const { width, height } = CARD_SIZES[kind];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  drawStory(ctx, data);
}

export function cardBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not make the image.'))), 'image/png'),
  );
}

export const cardFileName = (kind: CardKind) => `tfl-wrapped-${kind}-${CARD_SIZES[kind].width}x${CARD_SIZES[kind].height}.png`;

/** True when this browser can hand a PNG to the system share sheet. */
export function canShareFiles(): boolean {
  if (!navigator.canShare || !navigator.share) return false;
  try {
    return navigator.canShare({ files: [new File([''], 'card.png', { type: 'image/png' })] });
  } catch {
    return false;
  }
}
