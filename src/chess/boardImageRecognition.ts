/**
 * Client-side recognition of a chess position from an image the user
 * explicitly imports (a screenshot file or board picture they pick).
 *
 * This module never captures the screen and never reads other apps: it only
 * analyses pixel data handed to it by the import flow. Everything runs
 * locally — no image leaves the device.
 *
 * Pipeline:
 *  1. Locate the 8x8 board by searching for the square region whose cell
 *     colours best match an alternating light/dark checkerboard.
 *  2. For each square, estimate its background colour from the corners and
 *     build a foreground (piece silhouette) mask.
 *  3. Decide empty vs occupied, then piece colour from foreground luminance.
 *  4. Match the silhouette against piece templates (rendered from the same
 *     piece set the app board uses) by IoU after bounding-box normalisation.
 *  5. Convert the 64 squares to FEN, inferring orientation and castling
 *     rights, and report per-square confidence so the UI can flag squares
 *     the user should double-check.
 */

export interface RgbaImage {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface BoardRect {
  x: number;
  y: number;
  size: number;
}

export type PieceColor = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface PieceTemplate {
  color: PieceColor;
  type: PieceType;
  /** Square binary mask, row-major, length maskSize*maskSize. */
  mask: Uint8Array;
  maskSize: number;
}

export interface SquareRecognition {
  /** Image coordinates: row 0 = top row of the board in the image. */
  row: number;
  col: number;
  piece: { color: PieceColor; type: PieceType } | null;
  /** 0..1 — how much to trust this square. */
  confidence: number;
  /** Runner-up piece type, when occupied. */
  alternative: PieceType | null;
}

export interface BoardRecognitionResult {
  fen: string;
  /** Placement part only, e.g. "rnbqkbnr/pppppppp/8/...". */
  placement: string;
  board: BoardRect;
  /** True when White's pieces are at the bottom of the image. */
  whiteAtBottom: boolean;
  squares: SquareRecognition[];
  /** Mean confidence across all 64 squares, 0..1. */
  confidence: number;
  /** Algebraic squares (in FEN orientation) with low confidence. */
  uncertainSquares: string[];
  warnings: string[];
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

const FILES = 'abcdefgh';

function pixel(image: RgbaImage, x: number, y: number): Rgb {
  const cx = Math.max(0, Math.min(image.width - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(image.height - 1, Math.round(y)));
  const i = (cy * image.width + cx) * 4;
  return { r: image.data[i], g: image.data[i + 1], b: image.data[i + 2] };
}

function colorDistance(a: Rgb, b: Rgb): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(0.3 * dr * dr + 0.59 * dg * dg + 0.11 * db * db);
}

function luminance(c: Rgb): number {
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Median colour of a small patch around (x, y). */
function patchColor(image: RgbaImage, x: number, y: number, radius: number): Rgb {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let dy = -radius; dy <= radius; dy += Math.max(1, radius)) {
    for (let dx = -radius; dx <= radius; dx += Math.max(1, radius)) {
      const c = pixel(image, x + dx, y + dy);
      rs.push(c.r);
      gs.push(c.g);
      bs.push(c.b);
    }
  }
  return { r: median(rs), g: median(gs), b: median(bs) };
}

/**
 * Background colour of one board cell, sampled near its corners where the
 * piece rarely reaches. The per-channel median rejects a coordinate label
 * or piece edge sitting in one corner.
 */
function cellBackground(image: RgbaImage, rect: BoardRect, row: number, col: number): Rgb {
  const cell = rect.size / 8;
  const x0 = rect.x + col * cell;
  const y0 = rect.y + row * cell;
  const inset = cell * 0.13;
  const radius = Math.max(1, Math.round(cell * 0.035));
  // Corners plus edge midpoints: a corner cell can carry two coordinate
  // labels, which would outvote the square colour among corners alone.
  const corners = [
    patchColor(image, x0 + inset, y0 + inset, radius),
    patchColor(image, x0 + cell - inset, y0 + inset, radius),
    patchColor(image, x0 + inset, y0 + cell - inset, radius),
    patchColor(image, x0 + cell - inset, y0 + cell - inset, radius),
    patchColor(image, x0 + cell / 2, y0 + inset, radius),
    patchColor(image, x0 + cell / 2, y0 + cell - inset, radius),
    patchColor(image, x0 + inset, y0 + cell / 2, radius),
    patchColor(image, x0 + cell - inset, y0 + cell / 2, radius),
  ];
  return {
    r: median(corners.map((c) => c.r)),
    g: median(corners.map((c) => c.g)),
    b: median(corners.map((c) => c.b)),
  };
}

interface CandidateScore {
  score: number;
  light: Rgb;
  dark: Rgb;
}

function scoreCandidate(image: RgbaImage, rect: BoardRect): CandidateScore {
  const lights: Rgb[] = [];
  const darks: Rgb[] = [];
  const cell = rect.size / 8;
  const inset = cell * 0.14;
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const x0 = rect.x + col * cell;
      const y0 = rect.y + row * cell;
      // Edge midpoints avoid coordinate labels in the corners.
      const corners = [
        pixel(image, x0 + cell / 2, y0 + inset),
        pixel(image, x0 + cell / 2, y0 + cell - inset),
        pixel(image, x0 + inset, y0 + cell / 2),
        pixel(image, x0 + cell - inset, y0 + cell / 2),
      ];
      const bg: Rgb = {
        r: median(corners.map((c) => c.r)),
        g: median(corners.map((c) => c.g)),
        b: median(corners.map((c) => c.b)),
      };
      ((row + col) % 2 === 0 ? lights : darks).push(bg);
    }
  }
  const mean = (list: Rgb[]): Rgb => ({
    r: list.reduce((s, c) => s + c.r, 0) / list.length,
    g: list.reduce((s, c) => s + c.g, 0) / list.length,
    b: list.reduce((s, c) => s + c.b, 0) / list.length,
  });
  const light = mean(lights);
  const dark = mean(darks);
  const deviation =
    (lights.reduce((s, c) => s + colorDistance(c, light), 0) +
      darks.reduce((s, c) => s + colorDistance(c, dark), 0)) /
    64;
  const separation = colorDistance(light, dark);
  // The top-left square is light in both orientations, and light squares are
  // brighter than dark squares in essentially every board theme. Penalising
  // the opposite breaks the one-cell-shift alias of the checkerboard score.
  const brightnessGap = luminance(light) - luminance(dark);
  const score =
    separation - 1.6 * deviation + (brightnessGap > 12 ? Math.min(20, brightnessGap * 0.15) : -60);
  return { score, light, dark };
}


/** Box-downscale so board search runs on at most ~720px on the long side. */
function downscale(image: RgbaImage, maxDim: number): { image: RgbaImage; scale: number } {
  const longSide = Math.max(image.width, image.height);
  if (longSide <= maxDim) return { image, scale: 1 };
  const scale = maxDim / longSide;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const block = 1 / scale;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      const sx0 = Math.floor(x * block);
      const sy0 = Math.floor(y * block);
      for (let sy = sy0; sy < Math.min(image.height, sy0 + block); sy += Math.max(1, block / 2)) {
        for (let sx = sx0; sx < Math.min(image.width, sx0 + block); sx += Math.max(1, block / 2)) {
          const i = (Math.floor(sy) * image.width + Math.floor(sx)) * 4;
          r += image.data[i]; g += image.data[i + 1]; b += image.data[i + 2]; n++;
        }
      }
      const o = (y * width + x) * 4;
      data[o] = r / n; data[o + 1] = g / n; data[o + 2] = b / n; data[o + 3] = 255;
    }
  }
  return { image: { data, width, height }, scale };
}

/**
 * How strongly the image changes across the board's internal grid lines.
 * The checkerboard colour score has a plateau near the true board, but
 * grid-line gradient peaks sharply when x/y/size align with the real
 * squares, so this is what pins the rectangle down to the pixel.
 */
function gridGradientScore(image: RgbaImage, rect: BoardRect): number {
  const cell = rect.size / 8;
  const delta = Math.max(1.5, cell * 0.035);
  const samples = 56;
  let total = 0;
  let count = 0;
  for (let k = 1; k < 8; k++) {
    const gx = rect.x + k * cell;
    const gy = rect.y + k * cell;
    for (let i = 0; i < samples; i++) {
      const t = (i + 0.5) / samples;
      const along = rect.y + t * rect.size;
      const across = rect.x + t * rect.size;
      // Cap each sample so a piece crossing a line cannot dominate.
      total += Math.min(90, colorDistance(pixel(image, gx - delta, along), pixel(image, gx + delta, along)));
      total += Math.min(90, colorDistance(pixel(image, across, gy - delta), pixel(image, across, gy + delta)));
      count += 2;
    }
  }
  return total / count;
}

function refineByGridGradient(image: RgbaImage, start: BoardRect): BoardRect {
  // Combined objective: grid gradient peaks at exact alignment, while the
  // checkerboard colour score keeps the search on the board (gradient alone
  // has local maxima on piece edges a third of a cell away).
  const objective = (rect: BoardRect) =>
    gridGradientScore(image, rect) + scoreCandidate(image, rect).score * 0.6;
  let current = start;
  let best = objective(current);
  let step = Math.max(1.5, (start.size / 8) * 0.1);
  while (step >= 0.4) {
    let improved = false;
    for (const ds of [-step, 0, step]) {
      for (const dx of [-step, 0, step]) {
        for (const dy of [-step, 0, step]) {
          if (ds === 0 && dx === 0 && dy === 0) continue;
          const rect = { x: current.x + dx, y: current.y + dy, size: current.size + ds };
          if (rect.x < 0 || rect.y < 0) continue;
          if (rect.x + rect.size > image.width || rect.y + rect.size > image.height) continue;
          const score = objective(rect);
          if (score > best + 0.12) {
            best = score;
            current = rect;
            improved = true;
          }
        }
      }
    }
    if (!improved) step /= 2;
  }
  return current;
}

/**
 * Find the board in an imported image. Assumes an axis-aligned board (true
 * for screenshots and straight-on board pictures), anywhere in the frame.
 */
export function detectBoard(image: RgbaImage): { rect: BoardRect; score: number } | null {
  const minDim = Math.min(image.width, image.height);
  if (minDim < 96) return null;

  const { image: small, scale } = downscale(image, 720);
  const smallMin = Math.min(small.width, small.height);

  let best: BoardRect | null = null;
  let bestScore = -Infinity;
  const consider = (rect: BoardRect) => {
    const { score } = scoreCandidate(small, rect);
    if (score > bestScore) {
      bestScore = score;
      best = rect;
    }
  };

  for (let size = smallMin; size >= smallMin * 0.34; size -= Math.max(4, smallMin * 0.022)) {
    const step = Math.max(3, size / 22);
    for (let x = 0; x + size <= small.width + step; x += step) {
      for (let y = 0; y + size <= small.height + step; y += step) {
        consider({
          x: Math.min(x, small.width - size),
          y: Math.min(y, small.height - size),
          size,
        });
      }
    }
  }
  if (!best) return null;

  // A real board has strongly separated light/dark squares. Below this the
  // image probably contains no recognisable board at all.
  if (bestScore < 18) return null;

  const coarse: BoardRect = best;
  const refinedSmall = refineByGridGradient(small, coarse);
  const mapped: BoardRect = {
    x: refinedSmall.x / scale,
    y: refinedSmall.y / scale,
    size: refinedSmall.size / scale,
  };
  const rect = refineByGridGradient(image, mapped);
  return { rect, score: bestScore };
}

const MASK_SIZE = 48;

interface CellMask {
  mask: Uint8Array; // MASK_SIZE x MASK_SIZE
  foregroundFraction: number;
  /** Share of foreground samples that are bright / dark (piece colour). */
  brightFraction: number;
  darkFraction: number;
  row: number;
  col: number;
}

/**
 * Coordinate labels live in the top-left of the left column and the
 * bottom-right of the bottom row. Those zones are blanked in both the
 * observed mask and the templates so labels cannot pose as pieces.
 */
function blankCoordinateZones(mask: Uint8Array, size: number, row: number, col: number): void {
  if (col === 0) {
    const w = Math.floor(size * 0.3);
    const h = Math.floor(size * 0.34);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * size + x] = 0;
  }
  if (row === 7) {
    const x0 = Math.floor(size * 0.68);
    const y0 = Math.floor(size * 0.66);
    for (let y = y0; y < size; y++) for (let x = x0; x < size; x++) mask[y * size + x] = 0;
  }
}

function extractCellMask(
  image: RgbaImage,
  rect: BoardRect,
  row: number,
  col: number,
  separation: number
): CellMask {
  const cell = rect.size / 8;
  const x0 = rect.x + col * cell;
  const y0 = rect.y + row * cell;
  const bg = cellBackground(image, rect, row, col);
  // White pieces on light squares are only slightly brighter than the
  // square, so the threshold stays low; JPEG noise is handled by the
  // area downsampling below rather than by a high threshold.
  const threshold = Math.max(24, Math.min(42, separation * 0.32));

  // Sample the inner part of the cell (skipping borders/coordinate labels)
  // onto a fixed grid, keeping the fraction of foreground samples per cell
  // of the grid so anti-aliased edges become soft values.
  const inset = 0.055;
  const samplesPerCell = 2;
  const soft = new Float32Array(MASK_SIZE * MASK_SIZE);


  for (let gy = 0; gy < MASK_SIZE; gy++) {
    for (let gx = 0; gx < MASK_SIZE; gx++) {
      let hits = 0;
      for (let sy = 0; sy < samplesPerCell; sy++) {
        for (let sx = 0; sx < samplesPerCell; sx++) {
          const fx = inset + ((gx + (sx + 0.5) / samplesPerCell) / MASK_SIZE) * (1 - 2 * inset);
          const fy = inset + ((gy + (sy + 0.5) / samplesPerCell) / MASK_SIZE) * (1 - 2 * inset);
          const c = pixel(image, x0 + fx * cell, y0 + fy * cell);
          if (colorDistance(c, bg) > threshold) {
            hits++;
          }
        }
      }
      soft[gy * MASK_SIZE + gx] = hits / (samplesPerCell * samplesPerCell);
    }
  }

  const mask = new Uint8Array(MASK_SIZE * MASK_SIZE);
  let foreground = 0;
  for (let i = 0; i < soft.length; i++) {
    if (soft[i] >= 0.4) {
      mask[i] = 1;
      foreground++;
    }
  }
  removeSpeckles(mask, MASK_SIZE);
  fillHoles(mask, MASK_SIZE);
  blankCoordinateZones(mask, MASK_SIZE, row, col);
  foreground = mask.reduce((s, v) => s + v, 0);

  // Piece colour from the silhouette interior, not just foreground pixels:
  // a white piece on a light square differs from the square mainly by its
  // dark outline, so foreground-only sampling reads it as black, while its
  // interior fill is bright. Black pieces are dark inside.
  let bright = 0;
  let dark = 0;
  let interior = 0;
  for (let gy = 0; gy < MASK_SIZE; gy++) {
    for (let gx = 0; gx < MASK_SIZE; gx++) {
      if (!mask[gy * MASK_SIZE + gx]) continue;
      const fx = inset + ((gx + 0.5) / MASK_SIZE) * (1 - 2 * inset);
      const fy = inset + ((gy + 0.5) / MASK_SIZE) * (1 - 2 * inset);
      const lum = luminance(pixel(image, x0 + fx * cell, y0 + fy * cell));
      interior++;
      if (lum > 168) bright++;
      else if (lum < 82) dark++;
    }
  }

  return {
    mask,
    foregroundFraction: foreground / (MASK_SIZE * MASK_SIZE),
    brightFraction: interior ? bright / interior : 0,
    darkFraction: interior ? dark / interior : 0,
    row,
    col,
  };
}

/** Drop isolated foreground pixels (compression noise, coordinate labels). */
function removeSpeckles(mask: Uint8Array, size: number): void {
  const copy = new Uint8Array(mask);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!copy[y * size + x]) continue;
      let neighbours = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          if (copy[ny * size + nx]) neighbours++;
        }
      }
      if (neighbours <= 3) mask[y * size + x] = 0;
    }
  }
}

/** Fill background regions fully enclosed by foreground (piece interiors). */
function fillHoles(mask: Uint8Array, size: number): void {
  const reached = new Uint8Array(size * size);
  const stack: number[] = [];
  for (let i = 0; i < size; i++) {
    for (const idx of [i, (size - 1) * size + i, i * size, i * size + size - 1]) {
      if (!mask[idx] && !reached[idx]) {
        reached[idx] = 1;
        stack.push(idx);
      }
    }
  }
  while (stack.length) {
    const idx = stack.pop() as number;
    const x = idx % size;
    const y = Math.floor(idx / size);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const n = ny * size + nx;
      if (!mask[n] && !reached[n]) {
        reached[n] = 1;
        stack.push(n);
      }
    }
  }
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i] && !reached[i]) mask[i] = 1;
  }
}

interface MaskShape {
  /** Bounding-box-normalised mask, NORM_SIZE x NORM_SIZE. */
  normalized: Uint8Array;
  widthFraction: number;
  heightFraction: number;
  aspect: number; // bbox width / height
  /** Foreground share of the bounding box (bishops are sparse, rooks dense). */
  density: number;
}

const NORM_SIZE = 40;

function maskShape(mask: Uint8Array, size: number): MaskShape | null {
  let minX = size;
  let minY = size;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!mask[y * size + x]) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  const bw = maxX - minX + 1;
  const bh = maxY - minY + 1;
  const normalized = new Uint8Array(NORM_SIZE * NORM_SIZE);
  for (let y = 0; y < NORM_SIZE; y++) {
    for (let x = 0; x < NORM_SIZE; x++) {
      const sx = minX + Math.floor(((x + 0.5) / NORM_SIZE) * bw);
      const sy = minY + Math.floor(((y + 0.5) / NORM_SIZE) * bh);
      normalized[y * NORM_SIZE + x] = mask[sy * size + sx];
    }
  }
  let area = 0;
  for (let y = minY; y <= maxY; y++)
    for (let x = minX; x <= maxX; x++) if (mask[y * size + x]) area++;
  return {
    normalized,
    widthFraction: bw / size,
    heightFraction: bh / size,
    aspect: bw / bh,
    density: area / (bw * bh),
  };
}

function iou(a: Uint8Array, b: Uint8Array): number {
  let intersection = 0;
  let union = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] && b[i]) intersection++;
    if (a[i] || b[i]) union++;
  }
  return union === 0 ? 0 : intersection / union;
}

interface ScoredType {
  type: PieceType;
  score: number;
}

const templateShapeCache = new Map<string, MaskShape | null>();

function classifyCell(
  cell: CellMask,
  templates: PieceTemplate[]
): { piece: { color: PieceColor; type: PieceType } | null; confidence: number; alternative: PieceType | null; ranked: ScoredType[] } {
  // An empty square has at most a coordinate label or highlight edge.
  if (cell.foregroundFraction < 0.028) {
    return {
      piece: null,
      confidence: cell.foregroundFraction < 0.012 ? 0.97 : 0.8,
      alternative: null,
      ranked: [],
    };
  }

  const shape = maskShape(cell.mask, MASK_SIZE);
  if (!shape || shape.heightFraction < 0.22 || shape.widthFraction < 0.14) {
    return { piece: null, confidence: 0.45, alternative: null, ranked: [] };
  }

  // White pieces are mostly bright fill with a dark outline; black pieces
  // are mostly dark fill with light detail lines. Comparing the bright and
  // dark shares of the foreground separates them on every common theme,
  // and is robust to a strip of square colour leaking into the mask.
  const balance = cell.brightFraction - cell.darkFraction;
  const color: PieceColor = balance >= -0.32 ? 'w' : 'b';
  const colorConfidence = Math.min(1, Math.abs(balance + 0.32) * 1.4 + 0.55);

  const ranked: ScoredType[] = templates
    .filter((t) => t.color === color)
    .map((t) => {
      const cacheKey = `${t.color}${t.type}-${cell.row === 7 ? 1 : 0}${cell.col === 0 ? 1 : 0}`;
      let tShape = templateShapeCache.get(cacheKey);
      if (tShape === undefined) {
        const tMask = new Uint8Array(t.mask);
        blankCoordinateZones(tMask, t.maskSize, cell.row, cell.col);
        tShape = maskShape(tMask, t.maskSize);
        templateShapeCache.set(cacheKey, tShape);
      }
      if (!tShape) return { type: t.type, score: 0 };
      const shapeScore = iou(shape.normalized, tShape.normalized);
      const aspectPenalty = Math.min(0.18, Math.abs(Math.log(shape.aspect / tShape.aspect)) * 0.22);
      const heightPenalty = Math.min(
        0.12,
        Math.abs(shape.heightFraction - tShape.heightFraction) * 0.35
      );
      const densityPenalty = Math.min(0.2, Math.abs(shape.density - tShape.density) * 0.55);
      return {
        type: t.type,
        score: shapeScore - aspectPenalty - heightPenalty - densityPenalty,
      };
    })
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];
  const second = ranked[1];
  if (!best || best.score < 0.3) {
    // Something is there but it matches no piece well (arrow overlay,
    // hand, glare…). Report it as occupied-but-uncertain via low
    // confidence and fall back to the closest type so the FEN is usable.
    return {
      piece: best ? { color, type: best.type } : null,
      confidence: 0.35,
      alternative: second?.type ?? null,
      ranked,
    };
  }
  const margin = best.score - (second?.score ?? 0);
  const confidence = Math.max(
    0.3,
    Math.min(0.98, (0.35 + best.score * 0.75 + margin * 0.9) * colorConfidence)
  );
  return {
    piece: { color, type: best.type },
    confidence,
    alternative: second?.type ?? null,
    ranked,
  };
}

function placementFromGrid(grid: ({ color: PieceColor; type: PieceType } | null)[][]): string {
  return grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty) out += String(empty);
          empty = 0;
          out += cell.color === 'w' ? cell.type.toUpperCase() : cell.type;
        }
      }
      if (empty) out += String(empty);
      return out || '8';
    })
    .join('/');
}

function inferCastling(grid: ({ color: PieceColor; type: PieceType } | null)[][]): string {
  // grid is in FEN orientation: row 0 = rank 8, row 7 = rank 1.
  const at = (row: number, col: number) => grid[row][col];
  let rights = '';
  if (at(7, 4)?.type === 'k' && at(7, 4)?.color === 'w') {
    if (at(7, 7)?.type === 'r' && at(7, 7)?.color === 'w') rights += 'K';
    if (at(7, 0)?.type === 'r' && at(7, 0)?.color === 'w') rights += 'Q';
  }
  if (at(0, 4)?.type === 'k' && at(0, 4)?.color === 'b') {
    if (at(0, 7)?.type === 'r' && at(0, 7)?.color === 'b') rights += 'k';
    if (at(0, 0)?.type === 'r' && at(0, 0)?.color === 'b') rights += 'q';
  }
  return rights || '-';
}

/**
 * Recognise a position from imported image pixels.
 *
 * `sideToMove` cannot be seen in a picture, so the caller supplies it
 * (default White). En-passant is likewise unknowable and set to '-'.
 */
export function recognizeBoardImage(
  originalImage: RgbaImage,
  templates: PieceTemplate[],
  sideToMove: PieceColor = 'w'
): BoardRecognitionResult | null {
  // A board cell of ~80px is plenty for silhouette matching; working on a
  // downscaled copy keeps phone screenshots fast. The returned board
  // rectangle is mapped back to original image coordinates.
  const { image, scale } = downscale(originalImage, 1500);
  const detected = detectBoard(image);
  if (!detected) return null;
  const { rect } = detected;
  const { light, dark } = scoreCandidate(image, rect);
  const separation = colorDistance(light, dark);

  const squares: SquareRecognition[] = [];
  const rankedBySquare = new Map<string, ScoredType[]>();
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const cell = extractCellMask(image, rect, row, col, separation);
      const result = classifyCell(cell, templates);
      squares.push({
        row,
        col,
        piece: result.piece,
        confidence: result.confidence,
        alternative: result.alternative,
      });
      rankedBySquare.set(`${row},${col}`, result.ranked);
    }
  }

  const warnings: string[] = [];

  // A legal position has exactly one king per side. Fix the common
  // misreads (queen/king confusion) using the runner-up classifications.
  for (const color of ['w', 'b'] as const) {
    const kings = squares.filter((s) => s.piece?.color === color && s.piece.type === 'k');
    if (kings.length > 1) {
      const sorted = [...kings].sort((a, b) => b.confidence - a.confidence);
      for (const extra of sorted.slice(1)) {
        const ranked = rankedBySquare.get(`${extra.row},${extra.col}`) ?? [];
        const fallback = ranked.find((r) => r.type !== 'k');
        if (extra.piece && fallback) {
          extra.alternative = 'k';
          extra.piece = { color, type: fallback.type };
          extra.confidence = Math.min(extra.confidence, 0.55);
        }
      }
      warnings.push(
        `More than one ${color === 'w' ? 'white' : 'black'} king was detected — extras were re-read as their next-best piece.`
      );
    } else if (kings.length === 0) {
      const candidates = squares
        .filter((s) => s.piece?.color === color)
        .map((s) => ({
          square: s,
          kingScore:
            rankedBySquare.get(`${s.row},${s.col}`)?.find((r) => r.type === 'k')?.score ?? 0,
        }))
        .sort((a, b) => b.kingScore - a.kingScore);
      const best = candidates[0];
      if (best && best.square.piece) {
        best.square.alternative = best.square.piece.type;
        best.square.piece = { color, type: 'k' };
        best.square.confidence = Math.min(best.square.confidence, 0.5);
        warnings.push(
          `No ${color === 'w' ? 'white' : 'black'} king was detected — the closest match was used. Please verify.`
        );
      } else {
        warnings.push(
          `No ${color === 'w' ? 'white' : 'black'} pieces were detected. Please verify the image.`
        );
      }
    }
  }

  // Orientation: the side whose pieces sit lower in the image is at the
  // bottom. Pawns and kings weigh most, as they stray least.
  let orientationScore = 0;
  for (const s of squares) {
    if (!s.piece) continue;
    const weight = s.piece.type === 'p' || s.piece.type === 'k' ? 2 : 1;
    const centred = s.row - 3.5;
    orientationScore += (s.piece.color === 'w' ? centred : -centred) * weight;
  }
  const whiteAtBottom = orientationScore >= 0;

  // Build the FEN grid (row 0 = rank 8).
  const grid: ({ color: PieceColor; type: PieceType } | null)[][] = Array.from(
    { length: 8 },
    () => Array(8).fill(null)
  );
  const confidenceGrid: number[][] = Array.from({ length: 8 }, () => Array(8).fill(1));
  for (const s of squares) {
    const fenRow = whiteAtBottom ? s.row : 7 - s.row;
    const fenCol = whiteAtBottom ? s.col : 7 - s.col;
    grid[fenRow][fenCol] = s.piece;
    confidenceGrid[fenRow][fenCol] = s.confidence;
  }

  // Pawns cannot sit on the first/last rank — likely a misread piece.
  for (const fenRow of [0, 7]) {
    for (let col = 0; col < 8; col++) {
      const cell = grid[fenRow][col];
      if (cell?.type === 'p') {
        grid[fenRow][col] = { color: cell.color, type: 'q' };
        confidenceGrid[fenRow][col] = Math.min(confidenceGrid[fenRow][col], 0.5);
        warnings.push(
          `A pawn was detected on ${FILES[col]}${8 - fenRow}, which is impossible — read as a queen. Please verify.`
        );
      }
    }
  }

  const placement = placementFromGrid(grid);
  const castling = inferCastling(grid);
  const fen = `${placement} ${sideToMove} ${castling} - 0 1`;

  const uncertainSquares: string[] = [];
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      if (confidenceGrid[row][col] < 0.62) {
        uncertainSquares.push(`${FILES[col]}${8 - row}`);
      }
    }
  }

  const confidence =
    squares.reduce((sum, s) => sum + s.confidence, 0) / squares.length;

  return {
    fen,
    placement,
    board: { x: rect.x / scale, y: rect.y / scale, size: rect.size / scale },
    whiteAtBottom,
    squares,
    confidence,
    uncertainSquares,
    warnings,
  };
}

/** Rotate a FEN placement 180° (used when orientation was guessed wrong). */
export function rotatePlacement(placement: string): string {
  const rows = placement.split('/').map((row) => {
    const cells: (string | null)[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let i = 0; i < Number(ch); i++) cells.push(null);
      } else {
        cells.push(ch);
      }
    }
    return cells;
  });
  const rotated = rows
    .slice()
    .reverse()
    .map((row) => row.slice().reverse());
  return rotated
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) empty++;
        else {
          if (empty) out += String(empty);
          empty = 0;
          out += cell;
        }
      }
      if (empty) out += String(empty);
      return out || '8';
    })
    .join('/');
}

export function castlingForPlacement(placement: string): string {
  const grid = placement.split('/').map((row) => {
    const cells: ({ color: PieceColor; type: PieceType } | null)[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) {
        for (let i = 0; i < Number(ch); i++) cells.push(null);
      } else {
        cells.push({
          color: ch === ch.toUpperCase() ? 'w' : 'b',
          type: ch.toLowerCase() as PieceType,
        });
      }
    }
    return cells;
  });
  return inferCastling(grid);
}
