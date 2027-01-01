import { t } from "./i18n";
import type { NoteHighlight } from "./share";
import { STATIC_EXPORT_PALETTES, type ExportPalette } from "./themes";

export interface SocialCard {
  portrait: boolean;
  name: string;
  topics: string;
  contact: string;
  credit: boolean;
  logo?: ImageBitmap;
  avatar?: ImageBitmap;
  zoom: number;
  x: number;
  y: number;
  highlights: NoteHighlight[];
}

// Enlarge compact constellations only when the outer padding is empty.
// Keep all points and their glow inside the fixed 10:7 photo area.
export function cardScale(
  surface: HTMLCanvasElement,
  groundRgb?: readonly [number, number, number],
) {
  const { width, height } = surface;
  const pixels = surface.getContext("2d")!.getImageData(0, 0, width, height).data;
  let extent = 0;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (groundRgb) {
        if (
          Math.abs(pixels[i]! - groundRgb[0]) < 16 &&
          Math.abs(pixels[i + 1]! - groundRgb[1]) < 16 &&
          Math.abs(pixels[i + 2]! - groundRgb[2]) < 16
        ) continue;
      } else if (pixels[i]! < 25 && pixels[i+1]! < 29 && pixels[i+2]! < 34) {
        continue;
      }
      extent = Math.max(extent, Math.abs(2 * x / width - 1), Math.abs(2 * y / height - 1));
    }
  }
  return Math.max(1, Math.min(1.3, .91 / extent));
}

export function avatarCrop(width: number, height: number, card: Pick<SocialCard, "zoom" | "x" | "y">) {
  const size = Math.min(width, height) / card.zoom;
  return { x: (width - size) * card.x, y: (height - size) * card.y, size };
}

export function topicLabels(input: string) {
  return input.split(/[,，、\n]/).map(t => t.trim()).filter(Boolean).slice(0, 3);
}

const font = '"Segoe UI", "Microsoft YaHei", "PingFang SC", sans-serif';

function drawAvatar(
  ctx: CanvasRenderingContext2D,
  card: SocialCard,
  cx: number,
  cy: number,
  radius: number,
  palette: ExportPalette,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 9, 0, Math.PI * 2);
  ctx.lineWidth = 4;
  ctx.strokeStyle = palette.cardAccent;
  ctx.shadowBlur = 30;
  ctx.shadowColor = palette.cardAccentGlow;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  const bg = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  bg.addColorStop(0, palette.avatarStart);
  bg.addColorStop(1, palette.avatarEnd);
  ctx.fillStyle = bg;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  if (card.avatar) {
    const { x, y, size } = avatarCrop(card.avatar.width, card.avatar.height, card);
    ctx.drawImage(card.avatar, x, y, size, size, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    const initial = Array.from(card.name.trim())[0] ?? "✦";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "600 " + radius + "px " + font;
    ctx.fillStyle = palette.cardAccent;
    ctx.fillText(initial, cx, cy, radius * 1.45);
  }
  ctx.restore();
}

function drawTopics(
  ctx: CanvasRenderingContext2D,
  topics: string,
  x: number,
  y: number,
  available: number,
  palette: ExportPalette,
) {
  const labels = topicLabels(topics);
  if (!labels.length) return;
  ctx.font = "500 30px " + font;
  const widths = labels.map(t => Math.ceil(ctx.measureText(t).width) + 44);
  const total = widths.reduce((a, b) => a + b, 0);
  const padding = labels.length * 44;
  const scale = Math.min(1, (available - (labels.length - 1) * 14 - padding) / (total - padding));
  for (const [index, label] of labels.entries()) {
    const width = 44 + (widths[index]! - 44) * scale;
    ctx.beginPath();
    ctx.roundRect(x, y, width, 58, 29);
    ctx.fillStyle = palette.pillBg;
    ctx.fill();
    ctx.strokeStyle = palette.pillBorder;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = palette.pillInk;
    ctx.fillText(label, x + 18, y + 39, width - 36);
    x += width + 14;
  }
}

// The export stage and the Atlas world both have a 10:7 aspect ratio.
function drawHighlights(
  ctx: CanvasRenderingContext2D,
  labels: NoteHighlight[],
  left: number,
  top: number,
  width: number,
  scale: number,
  palette: ExportPalette,
) {
  const anchors = labels.filter(p => p.title.trim()).map(p => ({
    x: left + (.5 + (p.x - 500) * scale / 1000) * width,
    y: top + (.35 + (p.y - 350) * scale / 1000) * width, title: p.title.trim(),
  }));
  const used: { x: number; y: number; w: number }[] = [];
  ctx.font = "600 30px " + font;
  for (const anchor of anchors) {
    const chars = Array.from(anchor.title);
    let text = chars.slice(0, 18).join("");
    let length = Math.min(chars.length, 18);
    while (ctx.measureText(text).width > 308 && length > 1) text = chars.slice(0, --length).join("");
    if (length < chars.length) text += "…";
    const w = Math.ceil(ctx.measureText(text).width) + 32;
    const centered = Math.max(left + 6, Math.min(anchor.x - w / 2, left + width - w - 6));
    const placement = [
      {x: centered, y: anchor.y + 22}, {x: centered, y: anchor.y - 78},
      {x: anchor.x + 22, y: anchor.y - 28}, {x: anchor.x - w - 22, y: anchor.y - 28},
      {x: centered, y: anchor.y + 49}, {x: centered, y: anchor.y - 105},
    ].find(({x, y}) =>
      x > left && x + w < left + width && y > top && y + 56 < top + width * .7 &&
      !used.some(r => x < r.x + r.w + 8 && x + w + 8 > r.x && Math.abs(y - r.y) < 65) &&
      !anchors.some(p => p.x > x - 14 && p.x < x + w + 14 && p.y > y - 14 && p.y < y + 70));
    if (!placement) continue;
    const { x, y } = placement;
    ctx.strokeStyle = palette.cardAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, 13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = palette.tagBg;
    ctx.beginPath();
    ctx.roundRect(x, y, w, 56, 12);
    ctx.fill();
    ctx.strokeStyle = palette.tagBorder;
    ctx.stroke();
    ctx.fillStyle = palette.cardInk;
    ctx.fillText(text, x + 16, y + 39);
    used.push({ x, y, w });
  }
  return used.length;
}

// Keep the mark below the graph, separate from the owner's gold contact line.
function drawCredit(
  ctx: CanvasRenderingContext2D,
  card: SocialCard,
  right: number,
  center: number,
  palette: ExportPalette,
) {
  const name = "See the Forest Atlas";
  const source = t("Obsidian → Community plugins");
  const titleFont = "600 28px " + font;
  const sourceFont = "24px " + font;
  ctx.font = titleFont;
  const nameWidth = ctx.measureText(name).width;
  ctx.font = sourceFont;
  const width = Math.min(400, Math.ceil(Math.max(nameWidth, ctx.measureText(source).width)));
  const x = right - width;
  if (card.logo) {
    if (palette.scheme === "light") {
      ctx.save();
      ctx.filter = "brightness(0.58) saturate(1.25) contrast(1.12)";
      ctx.drawImage(card.logo, x - 108, center - 54, 108, 108);
      ctx.restore();
    } else {
      ctx.drawImage(card.logo, x - 108, center - 54, 108, 108);
    }
  }
  ctx.fillStyle = palette.creditMuted;
  ctx.fillText(source, x, center + 27, width);
  ctx.font = titleFont;
  ctx.fillStyle = palette.creditTitle;
  ctx.fillText(name, x, center - 6, width);
}

// Composite only the captured star layer and the details visible in the editor.
export function paintSocialCard(
  image: HTMLCanvasElement,
  surface: HTMLCanvasElement,
  card: SocialCard,
  detail: string,
  scale: number,
  palette: ExportPalette = STATIC_EXPORT_PALETTES.obsidian,
) {
  const tall = card.portrait;
  const w = tall ? 1500 : 1920;
  const h = tall ? 2000 : 1080;
  if (image.width !== w) image.width = w;
  if (image.height !== h) image.height = h;
  const ctx = image.getContext("2d")!;
  ctx.save();
  ctx.fillStyle = palette.ground;
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingQuality = "high";
  const graphWidth = tall ? 1410 : 1120;
  const left = tall ? 45 : 750, top = tall ? 599 : 148;
  const sw = surface.width / scale, sh = surface.height / scale;
  ctx.drawImage(surface, (surface.width - sw) / 2, (surface.height - sh) / 2, sw, sh,
    left, top, graphWidth, graphWidth * 0.7);
  const visible = drawHighlights(ctx, card.highlights, left, top, graphWidth, scale, palette);
  ctx.strokeStyle = palette.cardBorder;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(38, 38, w - 76, h - 76, 30);
  ctx.stroke();
  ctx.fillStyle = palette.cardRule;
  if (tall) ctx.fillRect(108, 532, w - 216, 2);
  else ctx.fillRect(741, 104, 2, h - 208);
  const x = tall ? 575 : 110;
  const max = tall ? 818 : 565;
  const heading = tall ? 144 : 111;
  ctx.fillStyle = palette.cardAccent;
  ctx.fillRect(x, heading - 10, 54, 3);
  ctx.font = "600 21px " + font;
  ctx.fillText(t("PERSONAL KNOWLEDGE CARD"), x + 74, heading);
  drawAvatar(ctx, card, tall ? 314 : 343, tall ? 286 : 371, tall ? 201 : 219, palette);
  ctx.fillStyle = palette.cardInk;
  ctx.font = "700 " + (tall ? 75 : 66) + "px " + font;
  ctx.fillText(card.name.trim() || t("My knowledge card"), x, tall ? 250 : 685, max);
  drawTopics(ctx, card.topics, x, tall ? 300 : 722, max, palette);
  ctx.fillStyle = palette.muted;
  ctx.font = "30px " + font;
  if (detail) ctx.fillText(detail, x, tall ? 428 : 843, max);
  const bottom = tall ? 1744 : 886;
  ctx.fillStyle = palette.cardRule;
  ctx.fillRect(110, bottom, tall ? w - 220 : max, 2);
  ctx.fillStyle = palette.cardAccent;
  ctx.fillRect(110, bottom, 68, 3);
  ctx.font = "500 " + (tall ? 42 : 32) + "px " + font;
  const contact = card.contact.trim();
  // Long contacts retain the full original width, with the credit on a separate row.
  const stacked = tall && card.credit && ctx.measureText(contact).width > 740;
  if (contact) ctx.fillText(contact, 110, bottom + (stacked ? 69 : tall ? 105 : 83), tall ? 1280 : max);
  if (card.credit) drawCredit(ctx, card, w - 110, stacked ? 1890 : tall ? 1833 : 980, palette);
  ctx.restore();
  return visible;
}
