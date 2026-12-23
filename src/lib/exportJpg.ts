import { loadPosterBlobForExport } from './posterCache';
import { pickContrastInk, relativeLuminance, resolveWrappedTheme } from './palettes';
import { computeBoardLabelLayout, type FittedLabel } from './tierLabelFit';
import type { WrappedStats } from './wrappedStats';
import type { Item, JpgFilePayload, Tier, TierList } from '@/types';

/** Printed in the footer of exported images. */
export const PROJECT_LINK = 'github.com/Vinicius-Delta/tierlist-app';

const FONT_DISPLAY = '"Bricolage Grotesque", "Geist Variable", "Geist", system-ui, sans-serif';
const FONT_SANS = '"Geist Variable", "Geist", system-ui, sans-serif';
const FONT_MONO = '"Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export interface FullBoardExportOptions {
  includeSubtitles: boolean;
  includeCaptions: boolean;
  includePool: boolean;
  includeFooter: boolean;
}

export type WrappedCardId = 'c1' | 'c2' | 'c3' | 'c4' | 'c5';

export interface WrappedCardConfig {
  id: WrappedCardId;
  title: string;
  enabled: boolean;
  eligible: boolean;
  ineligibleReason?: string;
  headline: string;
  subcopy: string;
}

export function posterHue(imdbId: string): number {
  let hash = 2166136261;
  for (let i = 0; i < imdbId.length; i += 1) {
    hash ^= imdbId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  return (hash >>> 0) % 360;
}

function drawSwatchBar(
  ctx: CanvasRenderingContext2D,
  colors: readonly string[],
  x: number,
  y: number,
  w: number,
  h: number,
  gap: number,
  radius: number
): void {
  colors.forEach((c, i) => {
    ctx.fillStyle = c;
    roundRectPath(ctx, x + i * (w + gap), y, w, h, radius);
    ctx.fill();
  });
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        // Append remainder to last line and ellipsis if needed
        const rest = words.slice(i + 1).join(' ');
        if (rest) {
          current = `${current} ${rest}`;
        }
        break;
      }
    }
  }
  lines.push(current);

  if (lines.length > maxLines) {
    lines.length = maxLines;
  }
  const lastIdx = lines.length - 1;
  while (ctx.measureText(lines[lastIdx]).width > maxWidth && lines[lastIdx].length > 3) {
    lines[lastIdx] = `${lines[lastIdx].slice(0, -4).trimEnd()}…`;
  }
  return lines;
}

function formatExportDate(ts = Date.now()): string {
  const d = new Date(ts);
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const day = String(d.getDate()).padStart(2, '0');
  const mon = months[d.getMonth()] ?? 'JAN';
  return `${day} ${mon} ${d.getFullYear()}`;
}

function formatWrappedDate(ts = Date.now()): string {
  const d = new Date(ts);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${months[d.getMonth()] ?? 'Jan'} ${d.getFullYear()}`;
}

async function loadBitmapsForIds(ids: string[]): Promise<Map<string, ImageBitmap>> {
  const map = new Map<string, ImageBitmap>();
  const unique = [...new Set(ids)];
  await Promise.all(
    unique.map(async (id) => {
      try {
        const blob = await loadPosterBlobForExport(id);
        if (blob) {
          const bmp = await createImageBitmap(blob);
          map.set(id, bmp);
        }
      } catch {
        // Fallback card will be drawn
      }
    })
  );
  return map;
}

function releaseBitmaps(map: Map<string, ImageBitmap>): void {
  for (const bmp of map.values()) {
    bmp.close();
  }
}

function drawPosterTile(
  ctx: CanvasRenderingContext2D,
  item: Item,
  bitmap: ImageBitmap | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
  showFallbackTitle = true
): void {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();

  if (bitmap) {
    const scale = Math.max(w / bitmap.width, h / bitmap.height);
    const dw = bitmap.width * scale;
    const dh = bitmap.height * scale;
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) / 2;
    ctx.drawImage(bitmap, dx, dy, dw, dh);
  } else {
    const hue = posterHue(item.imdbId);
    const grad = ctx.createLinearGradient(x, y, x + w * 0.4, y + h);
    grad.addColorStop(0, `hsl(${hue}, 52%, 42%)`);
    grad.addColorStop(1, `hsl(${(hue + 38) % 360}, 58%, 14%)`);
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h);

    if (showFallbackTitle) {
      const shade = ctx.createLinearGradient(x, y + h * 0.45, x, y + h);
      shade.addColorStop(0, 'rgba(0,0,0,0)');
      shade.addColorStop(1, 'rgba(0,0,0,0.68)');
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, w, h);

      const fontSize = Math.max(10, Math.round(w * 0.11));
      ctx.font = `700 ${fontSize}px ${FONT_SANS}`;
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'bottom';
      const pad = Math.max(6, Math.round(w * 0.08));
      const lines = wrapText(ctx, item.title, w - pad * 2, 3);
      const lineH = Math.round(fontSize * 1.15);
      lines.forEach((line, idx) => {
        const ly = y + h - pad - (lines.length - 1 - idx) * lineH;
        ctx.fillText(line, x + pad, ly);
      });
    }
  }

  ctx.restore();

  // Crisp subtle 1px border
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.strokeStyle = 'rgba(17, 17, 17, 0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export async function canvasToJpgBytes(canvas: HTMLCanvasElement, quality = 0.92): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode JPG'))),
      'image/jpeg',
      quality
    );
  });
  return new Uint8Array(await blob.arrayBuffer());
}

function drawTierLabelCell(
  ctx: CanvasRenderingContext2D,
  tier: Tier,
  fit: FittedLabel,
  x: number,
  y: number,
  w: number,
  h: number,
  subtitleText?: string,
  subtitleFontSize = 18
): void {
  const ink = pickContrastInk(tier.color);
  ctx.fillStyle = tier.color;
  ctx.fillRect(x, y, w, h);

  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const labelFontSize = fit.fontSize;
  const labelLines = fit.lines;
  const labelLineH = labelFontSize * 1.06;
  const maxTextW = Math.max(20, w - 20);

  if (subtitleText) {
    const subLineH = Math.round(subtitleFontSize * 1.2);
    ctx.font = `600 ${subtitleFontSize}px ${FONT_SANS}`;
    const subLines = wrapText(ctx, subtitleText, Math.max(20, w - 22), 3);
    const totalBlockH = labelLines.length * labelLineH + subLines.length * subLineH + 10;
    let textY = y + h / 2 - totalBlockH / 2 + labelLineH / 2;

    ctx.font = `800 ${labelFontSize}px ${FONT_DISPLAY}`;
    for (const l of labelLines) {
      ctx.fillText(l, x + w / 2, textY, maxTextW);
      textY += labelLineH;
    }
    textY += 6;
    ctx.font = `600 ${subtitleFontSize}px ${FONT_SANS}`;
    ctx.globalAlpha = 0.92;
    for (const sl of subLines) {
      ctx.fillText(sl, x + w / 2, textY, maxTextW);
      textY += subLineH;
    }
    ctx.globalAlpha = 1;
  } else {
    let textY = y + h / 2 - ((labelLines.length - 1) * labelLineH) / 2;
    ctx.font = `800 ${labelFontSize}px ${FONT_DISPLAY}`;
    for (const l of labelLines) {
      ctx.fillText(l, x + w / 2, textY, maxTextW);
      textY += labelLineH;
    }
  }
  ctx.textAlign = 'left';
}

/**
 * Renders the Full Board JPG onto a pixel-deterministic canvas (1600px base @2x, auto-scaled if tall).
 */
export async function renderFullBoardCanvas(
  list: TierList,
  options: FullBoardExportOptions
): Promise<HTMLCanvasElement> {
  const width = 1600;
  const headerH = 126;
  const outerPadX = 36;
  const outerPadY = 28;
  const labelLayout = computeBoardLabelLayout(list.tiers, 'full-export');
  const labelColW = labelLayout.colWidth;
  const stripPadX = 16;
  const stripPadY = 14;
  const tileW = 120;
  const tileH = 180;
  const gap = 8;
  const captionH = options.includeCaptions ? 24 : 0;
  const cellH = tileH + captionH;

  const stripContentW = width - outerPadX * 2 - labelColW - stripPadX * 2;
  const cols = Math.max(1, Math.floor((stripContentW + gap) / (tileW + gap)));

  const rowLayouts = list.tiers.map((tier) => {
    const count = tier.itemIds.length;
    const rows = Math.max(1, Math.ceil(count / cols));
    const contentH = stripPadY * 2 + rows * cellH + Math.max(0, rows - 1) * gap;
    return {
      tier,
      rows,
      height: Math.max(tileH + stripPadY * 2, contentH),
    };
  });

  const boardH = rowLayouts.reduce((sum, r) => sum + r.height, 0);
  const poolRows = options.includePool && list.pool.length > 0 ? Math.ceil(list.pool.length / cols) : 0;
  const poolSectionH =
    poolRows > 0
      ? 48 + stripPadY * 2 + poolRows * cellH + Math.max(0, poolRows - 1) * gap + 20
      : 0;
  const footerH = options.includeFooter ? 48 : 20;

  const totalH = headerH + outerPadY + boardH + poolSectionH + outerPadY + footerH;

  // Browser canvas max dimension safety (typically 16384px)
  const maxDim = 15000;
  let scale = 2;
  if (totalH * scale > maxDim) {
    scale = Math.max(0.75, maxDim / totalH);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(totalH * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.scale(scale, scale);

  const allIds = [
    ...list.tiers.flatMap((t) => t.itemIds),
    ...(options.includePool ? list.pool : []),
  ];
  const bitmaps = await loadBitmapsForIds(allIds);

  try {
    // Background
    ctx.fillStyle = '#f6f4ee';
    ctx.fillRect(0, 0, width, totalH);

    // Header
    ctx.fillStyle = '#0e0e0e';
    ctx.fillRect(0, 0, width, headerH);

    // Swatches
    const swatchColors = list.tiers.slice(0, 6).map((t) => t.color);
    drawSwatchBar(ctx, swatchColors, outerPadX, 22, 16, 7, 4, 1.5);

    ctx.fillStyle = '#f6f4ee';
    ctx.font = `800 42px ${FONT_DISPLAY}`;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(list.name, outerPadX, 82);

    const totalItems = Object.keys(list.items).length;
    const firstLabel = list.tiers[0]?.label ?? 'S';
    const lastLabel = list.tiers[list.tiers.length - 1]?.label ?? 'F';
    const rankedCount = list.tiers.reduce((sum, t) => sum + t.itemIds.length, 0);
    const subText = `${rankedCount} ranked (${totalItems} total) · Ranked ${firstLabel} to ${lastLabel}`;
    ctx.fillStyle = '#a8a49b';
    ctx.font = `500 15px ${FONT_MONO}`;
    ctx.fillText(subText, outerPadX, 108);

    const accent = list.tiers[0]?.color ?? '#ff5c1a';
    ctx.fillStyle = accent;
    ctx.font = `600 15px ${FONT_MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(formatExportDate(list.updatedAt), width - outerPadX, 106);
    ctx.textAlign = 'left';

    // Board frame
    const boardX = outerPadX;
    const boardY = headerH + outerPadY;
    const boardW = width - outerPadX * 2;

    ctx.save();
    roundRectPath(ctx, boardX, boardY, boardW, boardH, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();

    let curY = boardY;
    rowLayouts.forEach((row, rIdx) => {
      const { tier, height } = row;
      const fit = labelLayout.getFit(tier.label);
      const subtitleText = options.includeSubtitles && tier.subtitle ? tier.subtitle : undefined;
      const subtitleFontSize = subtitleText
        ? labelLayout.getSubtitleFontSize(subtitleText)
        : undefined;
      drawTierLabelCell(
        ctx,
        tier,
        fit,
        boardX,
        curY,
        labelColW,
        height,
        subtitleText,
        subtitleFontSize
      );

      // Label/strip vertical divider
      ctx.fillStyle = 'rgba(17, 17, 17, 0.14)';
      ctx.fillRect(boardX + labelColW, curY, 1, height);

      // Posters
      tier.itemIds.forEach((id, idx) => {
        const item = list.items[id];
        if (!item) return;
        const col = idx % cols;
        const rowIdx = Math.floor(idx / cols);
        const px = boardX + labelColW + stripPadX + col * (tileW + gap);
        const py = curY + stripPadY + rowIdx * (cellH + gap);

        drawPosterTile(ctx, item, bitmaps.get(id), px, py, tileW, tileH, 6, !options.includeCaptions);

        if (options.includeCaptions) {
          ctx.fillStyle = '#2c2a26';
          ctx.font = `600 11px ${FONT_SANS}`;
          ctx.textBaseline = 'top';
          const capLines = wrapText(ctx, item.title, tileW, 1);
          if (capLines[0]) {
            ctx.fillText(capLines[0], px, py + tileH + 5);
          }
        }
      });

      // Row divider
      if (rIdx < rowLayouts.length - 1) {
        ctx.fillStyle = '#e4e0d6';
        ctx.fillRect(boardX, curY + height - 1, boardW, 1);
      }
      curY += height;
    });

    ctx.restore();

    // Board outer border
    roundRectPath(ctx, boardX, boardY, boardW, boardH, 8);
    ctx.strokeStyle = '#d5d0c5';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Optional unranked pool
    if (poolRows > 0) {
      const poolY = boardY + boardH + 20;
      const poolBoxH = poolSectionH - 20;
      roundRectPath(ctx, boardX, poolY, boardW, poolBoxH, 8);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#d5d0c5';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#5b5850';
      ctx.font = `700 14px ${FONT_SANS}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(`Unranked pool · ${list.pool.length}`, boardX + stripPadX, poolY + 24);

      list.pool.forEach((id, idx) => {
        const item = list.items[id];
        if (!item) return;
        const col = idx % cols;
        const rowIdx = Math.floor(idx / cols);
        const px = boardX + stripPadX + col * (tileW + gap);
        const py = poolY + 48 + rowIdx * (cellH + gap);
        drawPosterTile(ctx, item, bitmaps.get(id), px, py, tileW, tileH, 6, !options.includeCaptions);
        if (options.includeCaptions) {
          ctx.fillStyle = '#2c2a26';
          ctx.font = `600 11px ${FONT_SANS}`;
          ctx.textBaseline = 'top';
          const capLines = wrapText(ctx, item.title, tileW, 1);
          if (capLines[0]) {
            ctx.fillText(capLines[0], px, py + tileH + 5);
          }
        }
      });
    }

    // Footer
    if (options.includeFooter) {
      const fy = totalH - 22;
      ctx.fillStyle = '#6b6860';
      ctx.font = `500 13px ${FONT_MONO}`;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('IMDb export · Tierlist', outerPadX, fy);
      ctx.textAlign = 'right';
      ctx.fillText(PROJECT_LINK, width - outerPadX, fy);
      ctx.textAlign = 'left';
    }

    return canvas;
  } finally {
    releaseBitmaps(bitmaps);
  }
}

export function buildDefaultWrappedConfigs(list: TierList, stats: WrappedStats): WrappedCardConfig[] {
  const hasAnyItems = stats.rankedCount > 0;
  const hasTopTier = stats.topTierCount > 0;
  const hasHotTake = Boolean(stats.hotTake);
  const hasTaste = Boolean(stats.taste);

  return [
    {
      id: 'c1',
      title: 'Cover',
      enabled: true,
      eligible: hasAnyItems,
      ineligibleReason: hasAnyItems ? undefined : 'Rank at least 1 title to generate Cover.',
      headline: `${stats.bucketLabel}.\nRanked.`,
      subcopy: PROJECT_LINK,
    },
    {
      id: 'c2',
      title: `Your ${stats.topTierLabel} Tier`,
      enabled: hasTopTier,
      eligible: hasTopTier,
      ineligibleReason: hasTopTier
        ? undefined
        : `Add at least 1 title to your top tier (${stats.topTierLabel}).`,
      headline: 'The ones\nthat\nstayed.',
      subcopy: 'Rated by you, not the crowd',
    },
    {
      id: 'c3',
      title: 'Hot Take',
      enabled: hasHotTake,
      eligible: hasHotTake,
      ineligibleReason:
        stats.rankedCount < 8
          ? 'Requires at least 8 ranked titles with IMDb ratings.'
          : 'Not enough IMDb rating divergence for a hot take.',
      headline: stats.hotTake?.headline ?? 'Hot take.',
      subcopy: stats.hotTake?.subcopy ?? '',
    },
    {
      id: 'c4',
      title: 'Your Taste',
      enabled: hasTaste,
      eligible: hasTaste,
      ineligibleReason:
        stats.rankedCount < 8
          ? 'Requires at least 8 ranked titles with Genres metadata.'
          : 'Missing Genres metadata.',
      headline: stats.taste?.headline ?? 'Taste\nprofile.',
      subcopy: 'Top genre of the list',
    },
    {
      id: 'c5',
      title: 'The Full List',
      enabled: hasAnyItems,
      eligible: hasAnyItems,
      ineligibleReason: hasAnyItems ? undefined : 'Rank at least 1 title to export Full List.',
      headline: 'The full list',
      subcopy: `${stats.rankedCount} titles · ranked ${list.tiers[0]?.label ?? 'S'} to ${
        list.tiers[list.tiers.length - 1]?.label ?? 'F'
      }`,
    },
  ];
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  fg: string,
  borderColor?: string
): void {
  ctx.save();
  ctx.font = `700 28px ${FONT_SANS}`;
  const metrics = ctx.measureText(text.toUpperCase());
  const w = metrics.width + 60;
  const h = 58;
  roundRectPath(ctx, x, y, w, h, 29);
  ctx.fillStyle = bg;
  ctx.fill();
  const autoBorder =
    borderColor ?? (relativeLuminance(bg) > 0.78 ? 'rgba(17, 17, 17, 0.14)' : undefined);
  if (autoBorder) {
    ctx.strokeStyle = autoBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = fg;
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), x + 30, y + h / 2 + 1);
  ctx.restore();
}

function drawRotatedPoster(
  ctx: CanvasRenderingContext2D,
  item: Item,
  bitmap: ImageBitmap | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
  angleDeg: number,
  radius = 18
): void {
  ctx.save();
  const cx = x + w / 2;
  const cy = y + h / 2;
  ctx.translate(cx, cy);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 20;

  // Solid base for shadow
  roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
  ctx.fillStyle = '#111111';
  ctx.fill();

  ctx.shadowColor = 'transparent';
  drawPosterTile(ctx, item, bitmap, -w / 2, -h / 2, w, h, radius, true);
  ctx.restore();
}

function drawStickerCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  bg: string,
  fg: string,
  lines: string[],
  angleDeg: number,
  bigFirstLine = false
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fillStyle = bg;
  ctx.fill();
  if (relativeLuminance(bg) > 0.78) {
    ctx.strokeStyle = 'rgba(17, 17, 17, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (bigFirstLine && lines.length >= 2) {
    ctx.font = `800 ${Math.round(radius * 0.85)}px ${FONT_DISPLAY}`;
    ctx.fillText(lines[0], 0, -18);
    ctx.font = `800 ${Math.round(radius * 0.21)}px ${FONT_DISPLAY}`;
    ctx.fillText(lines[1].toUpperCase(), 0, radius * 0.44);
  } else {
    const fontSize = Math.round(radius * 0.32);
    ctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
    const lh = fontSize * 1.05;
    const startY = -((lines.length - 1) * lh) / 2;
    lines.forEach((l, i) => {
      ctx.fillText(l.toUpperCase(), 0, startY + i * lh);
    });
  }
  ctx.restore();
}

function drawWrappedFooter(
  ctx: CanvasRenderingContext2D,
  left: string,
  right: string,
  color: string
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `600 28px ${FONT_SANS}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(left, 72, 1920 - 72);
  ctx.textAlign = 'right';
  ctx.fillText(right, 1080 - 72, 1920 - 72);
  ctx.restore();
}

function drawMultilineDisplay(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  fontSize: number,
  color: string,
  maxLines = 4
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
  ctx.textBaseline = 'top';
  const rawParagraphs = text.split('\n');
  const lines: string[] = [];
  for (const para of rawParagraphs) {
    lines.push(...wrapText(ctx, para.toUpperCase(), maxWidth, maxLines - lines.length));
    if (lines.length >= maxLines) break;
  }
  const lineH = fontSize * 0.9;
  lines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineH);
  });
  ctx.restore();
}

export async function renderWrappedCardCanvas(
  list: TierList,
  stats: WrappedStats,
  config: WrappedCardConfig,
  cardPosition: number,
  totalEnabled: number
): Promise<HTMLCanvasElement> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const rankedItems = list.tiers.flatMap((t) =>
    t.itemIds.map((id) => list.items[id]).filter((x): x is Item => Boolean(x))
  );

  const neededIds = [
    ...stats.topTierItems.slice(0, 4).map((i) => i.imdbId),
    ...rankedItems.slice(0, 6).map((i) => i.imdbId),
    ...(stats.hotTake ? [stats.hotTake.item.imdbId] : []),
    ...(config.id === 'c5' ? list.tiers.flatMap((t) => t.itemIds) : []),
  ];
  const bitmaps = await loadBitmapsForIds(neededIds);

  const theme = resolveWrappedTheme(list, stats.hotTake?.tierIndex);

  try {
    if (config.id === 'c1') {
      ctx.fillStyle = '#f6f4ee';
      ctx.fillRect(0, 0, W, H);

      // #0e0e0e editorial header band matching Full Board
      const headerH = 264;
      ctx.fillStyle = '#0e0e0e';
      ctx.fillRect(0, 0, W, headerH);
      drawSwatchBar(ctx, theme.swatches, 72, 42, 22, 9, 6, 2);

      const pillBorder =
        relativeLuminance(theme.top.bg) < 0.06 ? 'rgba(246, 244, 238, 0.28)' : undefined;
      drawPill(ctx, 'Tierlist Wrapped', 72, 84, theme.top.bg, theme.top.fg, pillBorder);

      ctx.fillStyle = '#f6f4ee';
      ctx.font = `800 46px ${FONT_DISPLAY}`;
      ctx.textBaseline = 'alphabetic';
      const coverTitle = wrapText(ctx, list.name, W - 144, 1)[0] ?? list.name;
      ctx.fillText(coverTitle, 72, 222);

      ctx.fillStyle = '#111111';
      const countSize = stats.rankedCount >= 1000 ? 280 : stats.rankedCount >= 100 ? 330 : 370;
      ctx.font = `800 ${countSize}px ${FONT_DISPLAY}`;
      ctx.textBaseline = 'top';
      ctx.fillText(String(stats.rankedCount), 60, 282);

      drawMultilineDisplay(ctx, config.headline, 72, 656, W - 144, 162, '#111111', 2);

      // Top-tier color backdrop circle + top 3 posters
      ctx.beginPath();
      ctx.arc(530, 1460, 365, 0, Math.PI * 2);
      ctx.fillStyle = theme.topColor;
      ctx.fill();
      if (relativeLuminance(theme.topColor) > 0.78) {
        ctx.strokeStyle = 'rgba(17, 17, 17, 0.1)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      const heroItems = (stats.topTierItems.length > 0 ? stats.topTierItems : rankedItems).slice(0, 3);
      const slots = [
        { x: 60, y: 1210, angle: -8 },
        { x: 300, y: 1120, angle: 3 },
        { x: 560, y: 1210, angle: 9 },
      ];
      heroItems.forEach((item, idx) => {
        const s = slots[idx];
        drawRotatedPoster(ctx, item, bitmaps.get(item.imdbId), s.x, s.y, 340, 510, s.angle);
      });

      drawStickerCircle(
        ctx,
        W - 171,
        1195,
        115,
        theme.accents[1].bg,
        theme.accents[1].fg,
        [`${stats.topTierCount} ${stats.topTierLabel}`, 'tier'],
        12
      );

      drawWrappedFooter(ctx, config.subcopy || PROJECT_LINK, formatWrappedDate(list.updatedAt), '#5b5850');
    } else if (config.id === 'c2') {
      ctx.fillStyle = '#f6f4ee';
      ctx.fillRect(0, 0, W, H);
      drawPill(ctx, `Your ${stats.topTierLabel} tier`, 72, 84, theme.top.bg, theme.top.fg);
      drawMultilineDisplay(ctx, config.headline, 72, 186, W - 144, 156, '#111111', 3);

      // Bordered white editorial frame around top-tier posters
      const frameX = 72;
      const frameY = 660;
      const frameW = W - 144;
      const frameH = 1100;
      roundRectPath(ctx, frameX, frameY, frameW, frameH, 24);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#d5d0c5';
      ctx.lineWidth = 2;
      ctx.stroke();

      const items = stats.topTierItems.slice(0, 4);
      const slots = [
        { x: 112, y: 720, w: 390, h: 585, angle: -4 },
        { x: 572, y: 700, w: 390, h: 585, angle: 3 },
        { x: 156, y: 1230, w: 290, h: 435, angle: 4 },
        { x: 520, y: 1280, w: 290, h: 435, angle: -5 },
      ];
      items.forEach((item, idx) => {
        const s = slots[idx];
        drawRotatedPoster(ctx, item, bitmaps.get(item.imdbId), s.x, s.y, s.w, s.h, s.angle);
      });

      const stickerLines =
        stats.topTierAvgRating !== null
          ? [stats.topTierAvgRating.toFixed(1), 'avg', 'IMDb']
          : [String(stats.topTierCount), 'top', 'picks'];
      drawStickerCircle(
        ctx,
        W - 180,
        1530,
        125,
        theme.accents[1].bg,
        theme.accents[1].fg,
        stickerLines,
        -10
      );

      drawWrappedFooter(ctx, config.subcopy, `${cardPosition} / ${totalEnabled}`, '#5b5850');
    } else if (config.id === 'c3') {
      ctx.fillStyle = '#f6f4ee';
      ctx.fillRect(0, 0, W, H);
      drawPill(ctx, 'Hot take', 72, 84, '#0e0e0e', '#f6f4ee');

      const headlineSize = config.headline.length > 20 ? 150 : 210;
      drawMultilineDisplay(ctx, config.headline, 72, 196, W - 144, headlineSize, '#111111', 4);

      if (stats.hotTake) {
        drawRotatedPoster(
          ctx,
          stats.hotTake.item,
          bitmaps.get(stats.hotTake.item.imdbId),
          560,
          980,
          380,
          570,
          7
        );
        drawStickerCircle(
          ctx,
          242,
          1220,
          165,
          theme.hotTake.bg,
          theme.hotTake.fg,
          [(stats.hotTake.item.rating ?? 0).toFixed(1), 'on IMDb'],
          -8,
          true
        );
      }

      ctx.fillStyle = '#111111';
      ctx.font = `600 38px ${FONT_SANS}`;
      ctx.textBaseline = 'top';
      const subLines = wrapText(ctx, config.subcopy, 480, 4);
      subLines.forEach((l, i) => ctx.fillText(l, 72, 1580 + i * 48));

      drawWrappedFooter(ctx, 'Biggest gap in your list', `${cardPosition} / ${totalEnabled}`, '#5b5850');
    } else if (config.id === 'c4') {
      ctx.fillStyle = '#f6f4ee';
      ctx.fillRect(0, 0, W, H);
      drawPill(ctx, 'Your taste', 72, 84, '#0e0e0e', '#f6f4ee');
      drawMultilineDisplay(ctx, config.headline, 72, 186, W - 144, 196, '#111111', 2);

      const taste = stats.taste;
      if (taste) {
        const maxGenreCount = Math.max(1, taste.topGenres[0]?.count ?? 1);
        taste.topGenres.forEach((g, idx) => {
          const gy = 810 + idx * 145;
          ctx.fillStyle = '#111111';
          ctx.font = `700 36px ${FONT_SANS}`;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(g.genre, 72, gy);
          ctx.fillStyle = '#5b5850';
          ctx.textAlign = 'right';
          ctx.fillText(`${g.count} ${g.count === 1 ? 'title' : 'titles'}`, W - 72, gy);
          ctx.textAlign = 'left';

          const barY = gy + 20;
          const barW = W - 144;
          roundRectPath(ctx, 72, barY, barW, 60, 30);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.strokeStyle = '#d5d0c5';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          const fillW = Math.max(60, (g.count / maxGenreCount) * barW);
          const barColor = theme.accentColors[idx % theme.accentColors.length];
          roundRectPath(ctx, 72, barY, fillW, 60, 30);
          ctx.fillStyle = barColor;
          ctx.fill();
          if (relativeLuminance(barColor) > 0.78) {
            ctx.strokeStyle = 'rgba(17, 17, 17, 0.14)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        });

        // Two bottom stat boxes
        const boxY = 1430;
        const boxW = (W - 144 - 30) / 2;
        const boxH = 320;

        // Left box: #ffffff bordered editorial card
        roundRectPath(ctx, 72, boxY, boxW, boxH, 36);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
        ctx.strokeStyle = '#d5d0c5';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#111111';
        ctx.font = `800 132px ${FONT_DISPLAY}`;
        ctx.textBaseline = 'top';
        const bigNum = String(taste.topGenreTopTiersCount);
        ctx.fillText(bigNum, 106, boxY + 28);
        const bigNumW = ctx.measureText(bigNum).width;
        ctx.fillStyle = '#5b5850';
        ctx.font = `800 54px ${FONT_DISPLAY}`;
        ctx.fillText(`/${taste.topGenreCount}`, 106 + bigNumW + 4, boxY + 94);

        ctx.fillStyle = '#2c2a26';
        ctx.font = `600 30px ${FONT_SANS}`;
        const hitLines = wrapText(
          ctx,
          `${taste.topGenre} titles you put in ${taste.topTiersDescription}`,
          boxW - 68,
          2
        );
        hitLines.forEach((l, i) => ctx.fillText(l, 106, boxY + 190 + i * 38));

        // Right box: #0e0e0e obsidian card with dark-surface-safe accent
        const rBoxX = 72 + boxW + 30;
        roundRectPath(ctx, rBoxX, boxY, boxW, boxH, 36);
        ctx.fillStyle = '#0e0e0e';
        ctx.fill();

        ctx.fillStyle = theme.darkSurfaceAccent;
        ctx.font = `800 132px ${FONT_DISPLAY}`;
        ctx.fillText(taste.mostRankedYear ? String(taste.mostRankedYear) : '—', rBoxX + 34, boxY + 28);

        ctx.fillStyle = '#f6f4ee';
        ctx.font = `600 30px ${FONT_SANS}`;
        ctx.fillText('your most-ranked year', rBoxX + 34, boxY + 190);
      }

      drawWrappedFooter(ctx, config.subcopy, `${cardPosition} / ${totalEnabled}`, '#5b5850');
    } else {
      // Card 5: The full list — mirrors renderFullBoardCanvas editorial framing
      ctx.fillStyle = '#f6f4ee';
      ctx.fillRect(0, 0, W, H);

      const headerH = 228;
      ctx.fillStyle = '#0e0e0e';
      ctx.fillRect(0, 0, W, headerH);

      drawSwatchBar(ctx, theme.swatches, 72, 42, 22, 9, 6, 2);

      ctx.fillStyle = theme.darkSurfaceAccent;
      ctx.font = `600 20px ${FONT_MONO}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText((config.headline || 'The full list').toUpperCase(), W - 72, 46);
      ctx.textAlign = 'left';

      ctx.fillStyle = '#f6f4ee';
      ctx.font = `800 50px ${FONT_DISPLAY}`;
      ctx.textBaseline = 'alphabetic';
      const titleLine = wrapText(ctx, list.name, W - 144, 1)[0] ?? list.name;
      ctx.fillText(titleLine, 72, 128);

      ctx.fillStyle = '#a8a49b';
      ctx.font = `500 23px ${FONT_MONO}`;
      const subLine = wrapText(ctx, config.subcopy, W - 144, 1)[0] ?? config.subcopy;
      ctx.fillText(subLine, 72, 176);

      const nonEmptyTiers = list.tiers.filter((t) => t.itemIds.length > 0);
      const tiersToShow = nonEmptyTiers.length > 0 ? nonEmptyTiers : list.tiers;
      const boardX = 72;
      const boardY = 264;
      const boardW = W - 144;
      const availBottom = 1800;
      const availH = availBottom - boardY;
      const labelLayout = computeBoardLabelLayout(tiersToShow, 'wrapped-c5', ctx);
      const labelW = labelLayout.colWidth;
      const stripW = boardW - labelW;

      let cols = 6;
      let tileW = 112;
      let tileH = 168;
      let pad = 16;
      let gap = 8;

      const calcNeededH = (tw: number, th: number, c: number, p: number, g: number) =>
        tiersToShow.reduce((sum, t) => {
          const rows = Math.max(1, Math.ceil(t.itemIds.length / c));
          const rowH = Math.max(th + p * 2, p * 2 + rows * th + Math.max(0, rows - 1) * g);
          return sum + rowH;
        }, 0);

      let neededH = calcNeededH(tileW, tileH, cols, pad, gap);
      if (neededH > availH) {
        const ratio = Math.max(0.45, Math.sqrt(availH / neededH));
        tileW = Math.floor(tileW * ratio);
        tileH = Math.floor(tileW * 1.5);
        pad = Math.max(8, Math.floor(pad * ratio));
        gap = Math.max(4, Math.floor(gap * ratio));
        cols = Math.max(6, Math.floor((stripW - pad * 2 + gap) / (tileW + gap)));
        neededH = calcNeededH(tileW, tileH, cols, pad, gap);
        if (neededH > availH) {
          const shrink = availH / neededH;
          tileW = Math.max(36, Math.floor(tileW * shrink));
          tileH = Math.floor(tileW * 1.5);
          cols = Math.max(6, Math.floor((stripW - pad * 2 + gap) / (tileW + gap)));
        }
      }

      const rowLayouts = tiersToShow.map((tier) => {
        const rows = Math.max(1, Math.ceil(tier.itemIds.length / cols));
        const height = Math.max(
          tileH + pad * 2,
          pad * 2 + rows * tileH + Math.max(0, rows - 1) * gap
        );
        return { tier, height };
      });
      const boardH = rowLayouts.reduce((sum, r) => sum + r.height, 0);

      ctx.save();
      roundRectPath(ctx, boardX, boardY, boardW, boardH, 12);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.clip();

      let curY = boardY;
      rowLayouts.forEach((row, rIdx) => {
        const { tier, height } = row;
        if (curY + height > availBottom + 40) return;

        const fit = labelLayout.getFit(tier.label);
        drawTierLabelCell(ctx, tier, fit, boardX, curY, labelW, height);

        // Vertical divider between tier cell and poster strip
        ctx.fillStyle = 'rgba(17, 17, 17, 0.14)';
        ctx.fillRect(boardX + labelW, curY, 1, height);

        tier.itemIds.forEach((id, idx) => {
          const item = list.items[id];
          if (!item) return;
          const col = idx % cols;
          const r = Math.floor(idx / cols);
          const px = boardX + labelW + pad + col * (tileW + gap);
          const py = curY + pad + r * (tileH + gap);
          drawPosterTile(ctx, item, bitmaps.get(id), px, py, tileW, tileH, 6, false);
        });

        if (rIdx < rowLayouts.length - 1) {
          ctx.fillStyle = '#e4e0d6';
          ctx.fillRect(boardX, curY + height - 1, boardW, 1);
        }
        curY += height;
      });

      ctx.restore();

      // Board outer border
      roundRectPath(ctx, boardX, boardY, boardW, boardH, 12);
      ctx.strokeStyle = '#d5d0c5';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      drawWrappedFooter(ctx, PROJECT_LINK, `${cardPosition} / ${totalEnabled}`, '#5b5850');
    }

    return canvas;
  } finally {
    releaseBitmaps(bitmaps);
  }
}

export async function buildWrappedJpgSet(
  list: TierList,
  stats: WrappedStats,
  configs: WrappedCardConfig[]
): Promise<JpgFilePayload[]> {
  const active = configs.filter((c) => c.enabled && c.eligible);
  const files: JpgFilePayload[] = [];
  for (let i = 0; i < active.length; i += 1) {
    const cfg = active[i];
    const canvas = await renderWrappedCardCanvas(list, stats, cfg, i + 1, active.length);
    const bytes = await canvasToJpgBytes(canvas, 0.92);
    const slug = cfg.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    files.push({
      filename: `${String(i + 1).padStart(2, '0')}-${slug || cfg.id}.jpg`,
      bytes,
    });
  }
  return files;
}
