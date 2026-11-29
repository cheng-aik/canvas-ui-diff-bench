import { BoundingBox, DiffMetrics } from '../types/diff';

export interface PixelDiffResult {
  metrics: DiffMetrics;
  diffBuffer: Uint8ClampedArray;
}

/**
 * Computes the local pixel mismatch percentage within a specific BoundingBox region
 * so individual UI rubric assertions can be verified independently.
 */
export function computeRegionMismatchPercent(
  baseline: Uint8ClampedArray,
  candidate: Uint8ClampedArray,
  canvasWidth: number,
  bounds: BoundingBox,
  colorTolerance = 24
): number {
  let mismatches = 0;
  let count = 0;

  const totalHeight = Math.floor(baseline.length / (4 * Math.max(1, canvasWidth)));
  const startX = Math.max(0, Math.min(canvasWidth, Math.floor(bounds.x)));
  const startY = Math.max(0, Math.min(totalHeight, Math.floor(bounds.y)));
  const endX = Math.min(canvasWidth, startX + Math.max(1, Math.floor(bounds.width)));
  const endY = Math.min(totalHeight, startY + Math.max(1, Math.floor(bounds.height)));

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      const idx = (y * canvasWidth + x) * 4;
      if (idx + 2 >= baseline.length) continue;

      const dr = baseline[idx] - candidate[idx];
      const dg = baseline[idx + 1] - candidate[idx + 1];
      const db = baseline[idx + 2] - candidate[idx + 2];

      if (Math.sqrt(dr * dr + dg * dg + db * db) > colorTolerance) {
        mismatches++;
      }
      count++;
    }
  }

  return count === 0 ? 0 : Number(((mismatches / count) * 100).toFixed(2));
}

/**
 * Scans two RGBA buffers using a coarse spatial grid and merges adjacent active
 * discrepancy cells into bounding boxes so visual regressions can be auto-annotated.
 */
export function detectMismatchClusters(
  baseline: Uint8ClampedArray,
  candidate: Uint8ClampedArray,
  width: number,
  height: number,
  colorTolerance = 24,
  cellSize = 16
): BoundingBox[] {
  const cols = Math.ceil(width / cellSize);
  const rows = Math.ceil(height / cellSize);
  const activeGrid = new Uint8Array(cols * rows);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      const dr = baseline[idx] - candidate[idx];
      const dg = baseline[idx + 1] - candidate[idx + 1];
      const db = baseline[idx + 2] - candidate[idx + 2];
      if (Math.sqrt(dr * dr + dg * dg + db * db) > colorTolerance) {
        const cx = Math.floor(x / cellSize);
        const cy = Math.floor(y / cellSize);
        activeGrid[cy * cols + cx] = 1;
      }
    }
  }

  const visited = new Uint8Array(cols * rows);
  const boxes: BoundingBox[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const startIdx = r * cols + c;
      if (!activeGrid[startIdx] || visited[startIdx]) continue;

      let minC = c;
      let maxC = c;
      let minR = r;
      let maxR = r;
      const queue: [number, number][] = [[c, r]];
      visited[startIdx] = 1;

      while (queue.length > 0) {
        const [cc, rr] = queue.shift()!;
        minC = Math.min(minC, cc);
        maxC = Math.max(maxC, cc);
        minR = Math.min(minR, rr);
        maxR = Math.max(maxR, rr);

        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nc = cc + dc;
            const nr = rr + dr;
            if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
            const nIdx = nr * cols + nc;
            if (activeGrid[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue.push([nc, nr]);
            }
          }
        }
      }

      const x = minC * cellSize;
      const y = minR * cellSize;
      const w = Math.min(width - x, (maxC - minC + 1) * cellSize);
      const h = Math.min(height - y, (maxR - minR + 1) * cellSize);
      if (w >= cellSize && h >= cellSize) {
        boxes.push({ x, y, width: w, height: h });
      }
    }
  }

  return boxes;
}

/**
 * Computes an luminance-based Structural Similarity Index (SSIM) approximation
 * in the range [0, 1] across two RGBA pixel buffers.
 */
export function computeLuminanceSsim(
  baseline: Uint8ClampedArray,
  candidate: Uint8ClampedArray
): number {
  const n = Math.floor(baseline.length / 4);
  if (n === 0) return 1;

  let sumX = 0;
  let sumY = 0;
  const lumaX = new Float32Array(n);
  const lumaY = new Float32Array(n);

  for (let i = 0, p = 0; i < baseline.length; i += 4, p++) {
    const lx = 0.299 * baseline[i] + 0.587 * baseline[i + 1] + 0.114 * baseline[i + 2];
    const ly = 0.299 * candidate[i] + 0.587 * candidate[i + 1] + 0.114 * candidate[i + 2];
    lumaX[p] = lx;
    lumaY[p] = ly;
    sumX += lx;
    sumY += ly;
  }

  const meanX = sumX / n;
  const meanY = sumY / n;

  let varX = 0;
  let varY = 0;
  let covXY = 0;

  for (let p = 0; p < n; p++) {
    const dx = lumaX[p] - meanX;
    const dy = lumaY[p] - meanY;
    varX += dx * dx;
    varY += dy * dy;
    covXY += dx * dy;
  }

  varX /= n;
  varY /= n;
  covXY /= n;

  const c1 = (0.01 * 255) ** 2;
  const c2 = (0.03 * 255) ** 2;

  const numerator = (2 * meanX * meanY + c1) * (2 * covXY + c2);
  const denominator = (meanX * meanX + meanY * meanY + c1) * (varX + varY + c2);

  return Number(Math.max(0, Math.min(1, numerator / denominator)).toFixed(4));
}



/**
 * Compares two RGBA pixel buffers (Uint8ClampedArray) pixel-by-pixel using a
 * perceptual YIQ / Euclidean RGB distance threshold, producing a high-contrast
 * heatmap buffer and objective verification metrics.
 */
export function computePixelDiffBuffer(
  baseline: Uint8ClampedArray,
  candidate: Uint8ClampedArray,
  width: number,
  height: number,
  colorTolerance = 24,
  maxMismatchPercent = 2.0
): PixelDiffResult {
  const totalPixels = width * height;
  const diffBuffer = new Uint8ClampedArray(baseline.length);

  let mismatchedPixels = 0;
  let cumulativeDelta = 0;

  for (let i = 0; i < baseline.length; i += 4) {
    const r1 = baseline[i];
    const g1 = baseline[i + 1];
    const b1 = baseline[i + 2];

    const r2 = candidate[i];
    const g2 = candidate[i + 1];
    const b2 = candidate[i + 2];

    const dr = Math.abs(r1 - r2);
    const dg = Math.abs(g1 - g2);
    const db = Math.abs(b1 - b2);

    const delta = Math.sqrt(dr * dr + dg * dg + db * db);
    cumulativeDelta += delta;

    if (delta > colorTolerance) {
      mismatchedPixels++;
      // Highlight mismatched pixel in high-visibility magenta/rose
      diffBuffer[i] = 244;
      diffBuffer[i + 1] = 63;
      diffBuffer[i + 2] = 94;
      diffBuffer[i + 3] = 255;
    } else {
      // Dimmed grayscale background of baseline for spatial context
      const luma = Math.round(0.299 * r1 + 0.587 * g1 + 0.114 * b1);
      const dimmed = Math.round(luma * 0.35);
      diffBuffer[i] = dimmed;
      diffBuffer[i + 1] = dimmed;
      diffBuffer[i + 2] = dimmed;
      diffBuffer[i + 3] = 255;
    }
  }

  const mismatchPercentage = Number(((mismatchedPixels / totalPixels) * 100).toFixed(2));
  const meanColorDelta = Number((cumulativeDelta / totalPixels).toFixed(2));

  return {
    metrics: {
      width,
      height,
      totalPixels,
      mismatchedPixels,
      mismatchPercentage,
      meanColorDelta,
      passedThreshold: mismatchPercentage <= maxMismatchPercent,
    },
    diffBuffer,
  };
}
