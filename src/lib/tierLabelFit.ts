import type { Tier } from '@/types';

export type LabelFitTarget = 'board' | 'full-export' | 'wrapped-c5';

export interface FittedLabel {
  fontSize: number;
  lines: string[];
}

export interface BoardLabelLayout {
  colWidth: number;
  getFit: (label: string) => FittedLabel;
  getSubtitleFontSize: (subtitle?: string) => number;
}

const FONT_DISPLAY = '"Bricolage Grotesque", "Geist Variable", "Geist", system-ui, sans-serif';
const FONT_SANS = '"Geist Variable", "Geist", system-ui, sans-serif';

interface TargetSpec {
  shortColWidth: number;
  minCustomColWidth: number;
  maxCustomColWidth: number;
  innerPadding: number;
  measureWidthFontSize: number;
  phraseClamp: number;
  wordPadding: number;
  phrasePadding: number;
  shortFontSize: number;
  mediumFontSize: number;
  longFontSize: number;
  minFontSize: number;
  includeSubtitlesInLayout: boolean;
  subtitleMaxFontSize: number;
  subtitleMinFontSize: number;
  subtitleClamp: number;
}

const TARGET_SPECS: Record<LabelFitTarget, TargetSpec> = {
  board: {
    shortColWidth: 120,
    minCustomColWidth: 152,
    maxCustomColWidth: 204,
    innerPadding: 22,
    measureWidthFontSize: 23,
    phraseClamp: 176,
    wordPadding: 28,
    phrasePadding: 28,
    shortFontSize: 34,
    mediumFontSize: 28,
    longFontSize: 23,
    minFontSize: 18,
    includeSubtitlesInLayout: true,
    subtitleMaxFontSize: 14.5,
    subtitleMinFontSize: 12.5,
    subtitleClamp: 144,
  },
  'full-export': {
    shortColWidth: 160,
    minCustomColWidth: 195,
    maxCustomColWidth: 256,
    innerPadding: 28,
    measureWidthFontSize: 34,
    phraseClamp: 220,
    wordPadding: 34,
    phrasePadding: 32,
    shortFontSize: 54,
    mediumFontSize: 42,
    longFontSize: 34,
    minFontSize: 26,
    includeSubtitlesInLayout: true,
    subtitleMaxFontSize: 18,
    subtitleMinFontSize: 14,
    subtitleClamp: 190,
  },
  'wrapped-c5': {
    shortColWidth: 128,
    minCustomColWidth: 155,
    maxCustomColWidth: 198,
    innerPadding: 20,
    measureWidthFontSize: 30,
    phraseClamp: 170,
    wordPadding: 28,
    phrasePadding: 26,
    shortFontSize: 64,
    mediumFontSize: 44,
    longFontSize: 36,
    minFontSize: 26,
    includeSubtitlesInLayout: false,
    subtitleMaxFontSize: 14,
    subtitleMinFontSize: 12,
    subtitleClamp: 140,
  },
};

type TextMeasurer = (
  text: string,
  fontSize: number,
  weight?: number,
  fontFamily?: string
) => number;

let cachedCtx: CanvasRenderingContext2D | null | undefined;

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (cachedCtx !== undefined) return cachedCtx;
  if (typeof document === 'undefined') {
    cachedCtx = null;
    return null;
  }
  try {
    const canvas = document.createElement('canvas');
    cachedCtx = canvas.getContext('2d');
  } catch {
    cachedCtx = null;
  }
  return cachedCtx;
}

/**
 * Deterministic fallback width estimator when Canvas 2D is unavailable (SSR / Node tests).
 */
export function estimateTextWidth(text: string, fontSize: number, weight = 800): number {
  const weightScale = weight >= 700 ? 1 : 0.92;
  let units = 0;
  for (const ch of text) {
    if (ch === ' ') {
      units += 0.28;
    } else if ('iIljtfr1.,\'!|/:;()-'.includes(ch)) {
      units += 0.34;
    } else if ('mwMW@#%&'.includes(ch)) {
      units += 0.86;
    } else if (ch >= 'A' && ch <= 'Z') {
      units += 0.7;
    } else {
      units += 0.57;
    }
  }
  return units * fontSize * weightScale;
}

function createTextMeasurer(ctxOverride?: CanvasRenderingContext2D): TextMeasurer {
  const ctx = ctxOverride ?? getMeasureContext();
  if (!ctx) {
    return (text, fontSize, weight = 800) => estimateTextWidth(text, fontSize, weight);
  }
  return (text: string, fontSize: number, weight = 800, fontFamily = FONT_DISPLAY) => {
    ctx.save?.();
    ctx.font = `${weight} ${fontSize}px ${fontFamily}`;
    const width = ctx.measureText(text).width;
    ctx.restore?.();
    return Number.isFinite(width) && width > 0
      ? width
      : estimateTextWidth(text, fontSize, weight);
  };
}

function findBalancedTwoLineSplit(
  words: string[],
  fontSize: number,
  innerW: number,
  measure: TextMeasurer,
  weight = 800,
  fontFamily = FONT_DISPLAY
): string[] | null {
  if (words.length < 2) return null;
  let bestLines: string[] | null = null;
  let bestDiff = Number.POSITIVE_INFINITY;

  for (let split = 1; split < words.length; split += 1) {
    const l1 = words.slice(0, split).join(' ');
    const l2 = words.slice(split).join(' ');
    const w1 = measure(l1, fontSize, weight, fontFamily);
    const w2 = measure(l2, fontSize, weight, fontFamily);
    if (w1 <= innerW && w2 <= innerW) {
      const diff = Math.abs(w1 - w2);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestLines = [l1, l2];
      }
    }
  }
  return bestLines;
}

function fitLabelText(
  rawLabel: string,
  innerW: number,
  spec: TargetSpec,
  measure: TextMeasurer
): FittedLabel {
  const label = rawLabel.trim() || rawLabel;
  if (!label) {
    return { fontSize: spec.shortFontSize, lines: [''] };
  }

  const maxFontSize =
    label.length <= 2
      ? spec.shortFontSize
      : label.length <= 5
        ? spec.mediumFontSize
        : spec.longFontSize;

  const words = label.split(/\s+/).filter(Boolean);

  for (let fs = maxFontSize; fs >= spec.minFontSize; fs -= 1) {
    if (measure(label, fs, 800, FONT_DISPLAY) <= innerW) {
      return { fontSize: fs, lines: [label] };
    }
    const twoLines = findBalancedTwoLineSplit(words, fs, innerW, measure, 800, FONT_DISPLAY);
    if (twoLines) {
      return { fontSize: fs, lines: twoLines };
    }
  }

  // At minFontSize, prefer a balanced 2-line word split for multi-word labels even if tight
  if (words.length >= 2) {
    let bestLines = [words[0], words.slice(1).join(' ')];
    let bestMax = Number.POSITIVE_INFINITY;
    for (let split = 1; split < words.length; split += 1) {
      const l1 = words.slice(0, split).join(' ');
      const l2 = words.slice(split).join(' ');
      const maxW = Math.max(
        measure(l1, spec.minFontSize, 800, FONT_DISPLAY),
        measure(l2, spec.minFontSize, 800, FONT_DISPLAY)
      );
      if (maxW < bestMax) {
        bestMax = maxW;
        bestLines = [l1, l2];
      }
    }
    return { fontSize: spec.minFontSize, lines: bestLines };
  }

  return { fontSize: spec.minFontSize, lines: [label] };
}

function fitSubtitleFontSize(
  rawSubtitle: string | undefined,
  innerW: number,
  spec: TargetSpec,
  measure: TextMeasurer
): number {
  const subtitle = rawSubtitle?.trim();
  if (!subtitle) return spec.subtitleMaxFontSize;

  const words = subtitle.split(/\s+/).filter(Boolean);
  for (let fs = spec.subtitleMaxFontSize; fs >= spec.subtitleMinFontSize; fs -= 0.5) {
    if (measure(subtitle, fs, 600, FONT_SANS) <= innerW) {
      return fs;
    }
    if (findBalancedTwoLineSplit(words, fs, innerW, measure, 600, FONT_SANS)) {
      return fs;
    }
  }
  return spec.subtitleMinFontSize;
}

/**
 * Computes a board-wide uniform tier label column width and per-label/subtitle font fits.
 */
export function computeBoardLabelLayout(
  tiers: ReadonlyArray<Pick<Tier, 'label' | 'subtitle'>>,
  target: LabelFitTarget,
  ctxOverride?: CanvasRenderingContext2D
): BoardLabelLayout {
  const spec = TARGET_SPECS[target];
  const measure = createTextMeasurer(ctxOverride);
  const labels = tiers.map((t) => t.label.trim()).filter(Boolean);
  const subtitles = spec.includeSubtitlesInLayout
    ? tiers.map((t) => t.subtitle?.trim() ?? '').filter(Boolean)
    : [];

  const allShortCodes = labels.length === 0 || labels.every((l) => l.length <= 2);
  const hasSubtitles = subtitles.length > 0;

  if (allShortCodes && !hasSubtitles) {
    return {
      colWidth: spec.shortColWidth,
      getFit: (label: string) => ({
        fontSize: spec.shortFontSize,
        lines: [label.trim() || label],
      }),
      getSubtitleFontSize: () => spec.subtitleMaxFontSize,
    };
  }

  let maxWordW = 0;
  let maxPhraseW = 0;
  for (const label of labels) {
    maxPhraseW = Math.max(maxPhraseW, measure(label, spec.measureWidthFontSize, 800, FONT_DISPLAY));
    for (const word of label.split(/\s+/).filter(Boolean)) {
      maxWordW = Math.max(maxWordW, measure(word, spec.measureWidthFontSize, 800, FONT_DISPLAY));
    }
  }

  let maxSubW = 0;
  for (const sub of subtitles) {
    maxSubW = Math.max(
      maxSubW,
      Math.min(
        spec.subtitleClamp,
        measure(sub, spec.subtitleMaxFontSize, 600, FONT_SANS)
      )
    );
  }

  const neededFromWord = Math.ceil(maxWordW) + spec.wordPadding;
  const neededFromPhrase = Math.ceil(Math.min(maxPhraseW, spec.phraseClamp)) + spec.phrasePadding;
  const neededFromSub = hasSubtitles ? Math.ceil(maxSubW) + spec.innerPadding + 4 : 0;

  const colWidth = Math.max(
    spec.minCustomColWidth,
    Math.min(spec.maxCustomColWidth, Math.max(neededFromWord, neededFromPhrase, neededFromSub))
  );
  const innerW = colWidth - spec.innerPadding;

  return {
    colWidth,
    getFit: (label: string) => fitLabelText(label, innerW, spec, measure),
    getSubtitleFontSize: (subtitle?: string) => fitSubtitleFontSize(subtitle, innerW, spec, measure),
  };
}
