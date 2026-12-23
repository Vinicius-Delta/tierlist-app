import { describe, expect, it } from 'vitest';
import { computeBoardLabelLayout } from '@/lib/tierLabelFit';

describe('computeBoardLabelLayout', () => {
  const shortTiersNoSub = [
    { label: 'S' },
    { label: 'A' },
    { label: 'B' },
    { label: 'C' },
    { label: 'D' },
    { label: 'F' },
  ];

  const shortTiersWithSub = [
    { label: 'S', subtitle: 'Masterpiece' },
    { label: 'A', subtitle: 'Essential' },
    { label: 'B', subtitle: 'Worth rewatching' },
    { label: 'C', subtitle: 'Mixed feelings' },
    { label: 'D', subtitle: 'Forgettable' },
    { label: 'F', subtitle: 'Not for me' },
  ];

  const customTiers = [
    { label: 'Masterpiece', subtitle: 'All-time favorites' },
    { label: 'Must Watch', subtitle: 'Essential' },
    { label: 'Solid Pick' },
    { label: 'Guilty Pleasure' },
    { label: 'Forgettable' },
    { label: 'Not For Me' },
  ];

  it('keeps compact column widths for <= 2 char tiers without subtitles and enlarges short codes', () => {
    const board = computeBoardLabelLayout(shortTiersNoSub, 'board');
    const full = computeBoardLabelLayout(shortTiersNoSub, 'full-export');
    const c5 = computeBoardLabelLayout(shortTiersNoSub, 'wrapped-c5');

    expect(board.colWidth).toBe(120);
    expect(board.getFit('S')).toEqual({ fontSize: 34, lines: ['S'] });

    expect(full.colWidth).toBe(160);
    expect(full.getFit('S')).toEqual({ fontSize: 54, lines: ['S'] });

    expect(c5.colWidth).toBe(128);
    expect(c5.getFit('S')).toEqual({ fontSize: 64, lines: ['S'] });
  });

  it('widens column and enlarges both short codes and subtitles when subtitles are present', () => {
    const board = computeBoardLabelLayout(shortTiersWithSub, 'board');
    expect(board.colWidth).toBeGreaterThanOrEqual(152);
    expect(board.colWidth).toBeLessThanOrEqual(204);
    expect(board.getFit('D')).toEqual({ fontSize: 34, lines: ['D'] });
    expect(board.getSubtitleFontSize('Forgettable')).toBe(14.5);
    expect(board.getSubtitleFontSize('Not for me')).toBe(14.5);

    const full = computeBoardLabelLayout(shortTiersWithSub, 'full-export');
    expect(full.colWidth).toBeGreaterThanOrEqual(195);
    expect(full.getFit('D')).toEqual({ fontSize: 54, lines: ['D'] });
    expect(full.getSubtitleFontSize('Forgettable')).toBe(18);
  });

  it('widens column within bounds for custom names and preserves >= 18px board floor', () => {
    const board = computeBoardLabelLayout(customTiers, 'board');
    expect(board.colWidth).toBeGreaterThanOrEqual(152);
    expect(board.colWidth).toBeLessThanOrEqual(204);

    const masterpiece = board.getFit('Masterpiece');
    expect(masterpiece.fontSize).toBeGreaterThanOrEqual(18);
    expect(masterpiece.lines).toEqual(['Masterpiece']);

    const guilty = board.getFit('Guilty Pleasure');
    expect(guilty.fontSize).toBeGreaterThanOrEqual(18);
    expect(guilty.lines.length).toBeLessThanOrEqual(2);
    expect(guilty.lines.join(' ')).toBe('Guilty Pleasure');
    expect(guilty.lines.every((l) => l === 'Guilty' || l === 'Pleasure' || l === 'Guilty Pleasure')).toBe(
      true
    );
  });

  it('handles 16-character edge cases across board, full-export, and wrapped-c5 targets', () => {
    const edgeTiers = [{ label: 'Cinematography16' }, { label: 'Top Tier Forever' }];

    const board = computeBoardLabelLayout(edgeTiers, 'board');
    expect(board.colWidth).toBeLessThanOrEqual(204);
    expect(board.getFit('Cinematography16').fontSize).toBeGreaterThanOrEqual(18);
    expect(board.getFit('Top Tier Forever').lines.length).toBeLessThanOrEqual(2);

    const full = computeBoardLabelLayout(edgeTiers, 'full-export');
    expect(full.colWidth).toBeGreaterThanOrEqual(195);
    expect(full.colWidth).toBeLessThanOrEqual(256);
    expect(full.getFit('Cinematography16').fontSize).toBeGreaterThanOrEqual(26);
    expect(full.getFit('Top Tier Forever').fontSize).toBeGreaterThanOrEqual(26);

    const c5 = computeBoardLabelLayout(edgeTiers, 'wrapped-c5');
    expect(c5.colWidth).toBeGreaterThanOrEqual(155);
    expect(c5.colWidth).toBeLessThanOrEqual(198);
    expect(c5.getFit('Cinematography16').fontSize).toBeGreaterThanOrEqual(26);
    expect(c5.getFit('Top Tier Forever').fontSize).toBeGreaterThanOrEqual(26);
  });

  it('uses an injected CanvasRenderingContext2D measureText when provided', () => {
    const mockCtx = {
      font: '',
      save: () => {},
      restore: () => {},
      measureText: (text: string) => ({ width: text.length * 10 }),
    } as unknown as CanvasRenderingContext2D;

    const layout = computeBoardLabelLayout([{ label: 'Masterpiece' }, { label: 'S' }], 'board', mockCtx);
    expect(layout.colWidth).toBe(152);
    expect(layout.getFit('Masterpiece')).toEqual({ fontSize: 23, lines: ['Masterpiece'] });
    expect(layout.getFit('S')).toEqual({ fontSize: 34, lines: ['S'] });
  });
});
