import { describe, expect, it } from 'vitest';
import {
  computeLuminanceSsim,
  computePixelDiffBuffer,
  computeRegionMismatchPercent,
  detectMismatchClusters,
} from '../src/engine/pixelDiff';
import { generateMarkdownRubricReport } from '../src/utils/reportGenerator';

describe('Canvas RGBA ImageData Pixel Diff Engine', () => {
  it('reports 0% mismatch for identical RGBA buffers', () => {
    const bufA = new Uint8ClampedArray([
      24, 24, 27, 255,
      99, 102, 241, 255,
      16, 185, 129, 255,
      244, 63, 94, 255,
    ]);
    const bufB = new Uint8ClampedArray(bufA);

    const { metrics } = computePixelDiffBuffer(bufA, bufB, 2, 2, 16);
    expect(metrics.mismatchedPixels).toBe(0);
    expect(metrics.mismatchPercentage).toBe(0);
    expect(metrics.passedThreshold).toBe(true);
  });

  it('flags mismatched pixels exceeding Euclidean RGB tolerance and paints rose heatmap pixels', () => {
    const baseline = new Uint8ClampedArray([
      20, 20, 20, 255,
      56, 189, 248, 255, // sky-400
    ]);
    const candidate = new Uint8ClampedArray([
      22, 21, 20, 255,   // within tolerance
      244, 63, 94, 255,  // rose-500 (large delta)
    ]);

    const { metrics, diffBuffer } = computePixelDiffBuffer(baseline, candidate, 2, 1, 15, 10);
    expect(metrics.mismatchedPixels).toBe(1);
    expect(metrics.mismatchPercentage).toBe(50);
    expect(metrics.passedThreshold).toBe(false);

    // Second pixel in diffBuffer should be highlighted in magenta/rose (244, 63, 94)
    expect(diffBuffer[4]).toBe(244);
    expect(diffBuffer[5]).toBe(63);
    expect(diffBuffer[6]).toBe(94);
  });

  it('computes localized region mismatch percentage inside a bounding box', () => {
    // 4x2 image (8 pixels)
    const base = new Uint8ClampedArray(8 * 4).fill(30);
    const cand = new Uint8ClampedArray(base);

    // Corrupt pixel at (x=2, y=1)
    const targetIdx = (1 * 4 + 2) * 4;
    cand[targetIdx] = 250;

    const mismatchInside = computeRegionMismatchPercent(
      base,
      cand,
      4,
      { x: 2, y: 1, width: 2, height: 1 },
      20
    );
    const mismatchOutside = computeRegionMismatchPercent(
      base,
      cand,
      4,
      { x: 0, y: 0, width: 2, height: 1 },
      20
    );

    expect(mismatchInside).toBe(50);
    expect(mismatchOutside).toBe(0);
  });

  it('escapes Markdown table pipe delimiters inside assertion rules', () => {
    const md = generateMarkdownRubricReport(null, [
      {
        id: 'rubric-pipe',
        label: 'Status || Fallback Badge',
        category: 'missing-element',
        severity: 'critical',
        bounds: { x: 10, y: 20, width: 100, height: 32 },
        assertionRule: 'expect(a || b).toBeTruthy()',
      },
    ]);

    expect(md).toContain('Status \\|\\| Fallback Badge');
    expect(md).toContain('expect(a \\|\\| b).toBeTruthy()');
  });

  it('auto-detects disjoint bounding-box clusters around mismatched pixel regions', () => {
    const width = 64;
    const height = 64;
    const base = new Uint8ClampedArray(width * height * 4).fill(20);
    const cand = new Uint8ClampedArray(base);

    // Paint cluster 1 near top-left (x=4, y=4)
    const idx1 = (4 * width + 4) * 4;
    cand[idx1] = 240;

    // Paint cluster 2 near bottom-right (x=52, y=52)
    const idx2 = (52 * width + 52) * 4;
    cand[idx2] = 240;

    const clusters = detectMismatchClusters(base, cand, width, height, 24, 16);
    expect(clusters.length).toBe(2);
    expect(clusters[0]).toEqual({ x: 0, y: 0, width: 16, height: 16 });
    expect(clusters[1]).toEqual({ x: 48, y: 48, width: 16, height: 16 });
  });

  it('computes luminance SSIM score of 1.0 for identical buffers and < 1.0 for altered buffers', () => {
    const base = new Uint8ClampedArray(16 * 4).fill(120);
    const identical = new Uint8ClampedArray(base);
    const altered = new Uint8ClampedArray(16 * 4).fill(25);

    expect(computeLuminanceSsim(base, identical)).toBe(1);
    expect(computeLuminanceSsim(base, altered)).toBeLessThan(0.5);
  });
});
