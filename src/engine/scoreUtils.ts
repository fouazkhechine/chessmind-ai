import type { EvalScore, MoveClassification, Side } from '../types/chess';

/** Convert EvalScore to a numeric centipawn equivalent for comparison/charting. */
export function evalToNumericCp(score: EvalScore): number {
  if (score.mate !== null) {
    const sign = score.mate > 0 ? 1 : -1;
    // Clamp mate scores near +-10000 while keeping shorter mates strictly stronger
    return sign * (10000 - Math.min(Math.abs(score.mate), 99) * 10);
  }
  return score.cp ?? 0;
}

/** Convert EvalScore to chart-friendly clamped pawns (-10..+10). */
export function evalToChartPawns(score: EvalScore): number {
  if (score.mate !== null) {
    return score.mate > 0 ? 10 : -10;
  }
  const pawns = (score.cp ?? 0) / 100;
  return Math.max(-10, Math.min(10, Number(pawns.toFixed(2))));
}

/** Convert centipawn score (White perspective) to White win probability (0..100) using Lichess sigmoid. */
export function evalToWinProbWhite(score: EvalScore): number {
  if (score.mate !== null) {
    return score.mate > 0 ? 100 : 0;
  }
  const cp = score.cp ?? 0;
  const prob = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
  return Math.max(0, Math.min(100, prob));
}

/** Format EvalScore cleanly for UI display (e.g. "+1.42", "-0.35", "M4", "-M2"). */
export function formatEval(score: EvalScore | null | undefined): string {
  if (!score) return '0.00';
  if (score.mate !== null) {
    if (score.mate === 0) return 'M0';
    return score.mate > 0 ? `M${score.mate}` : `-M${Math.abs(score.mate)}`;
  }
  const pawns = (score.cp ?? 0) / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

/** Normalize UCI score (side-to-move perspective) to White's perspective. */
export function normalizeScoreToWhite(
  rawScore: EvalScore,
  turn: Side
): EvalScore {
  if (turn === 'w') return rawScore;
  return {
    cp: rawScore.cp !== null ? -rawScore.cp : null,
    mate: rawScore.mate !== null ? -rawScore.mate : null,
  };
}

/** Compute centipawn loss from the mover's perspective (>= 0). */
export function computeCpLoss(
  evalBeforeWhite: EvalScore,
  evalAfterWhite: EvalScore,
  side: Side
): number {
  const before = evalToWinProbWhite(evalBeforeWhite);
  const after = evalToWinProbWhite(evalAfterWhite);
  // Also track raw cp delta for standard thresholds
  const rawBefore = side === 'w' ? evalToNumericCp(evalBeforeWhite) : -evalToNumericCp(evalBeforeWhite);
  const rawAfter = side === 'w' ? evalToNumericCp(evalAfterWhite) : -evalToNumericCp(evalAfterWhite);
  const cpDelta = rawBefore - rawAfter;
  const wpDelta = side === 'w' ? before - after : after - before;

  if (evalBeforeWhite.mate !== null && evalAfterWhite.mate !== null) {
    return Math.max(0, Math.round(cpDelta));
  }
  // Prefer cp delta when position isn't already completely decided
  if (Math.abs(rawBefore) < 900 && Math.abs(rawAfter) < 900) {
    return Math.max(0, Math.round(cpDelta));
  }
  // Map win-prob loss softly when already winning/losing
  return Math.max(0, Math.round(wpDelta * 12));
}

/** Classify a move based on engine evaluation loss, best move match, and sacrifice heuristic. */
export function classifyMove(params: {
  evalBeforeWhite: EvalScore;
  evalAfterWhite: EvalScore;
  side: Side;
  isBestMove: boolean;
  isBook: boolean;
  isSacrifice: boolean;
  playedUci: string;
}): { classification: MoveClassification; cpLoss: number } {
  const { evalBeforeWhite, evalAfterWhite, side, isBestMove, isBook, isSacrifice } = params;
  const cpLoss = computeCpLoss(evalBeforeWhite, evalAfterWhite, side);

  const wpBefore = side === 'w' ? evalToWinProbWhite(evalBeforeWhite) : 100 - evalToWinProbWhite(evalBeforeWhite);
  const wpAfter = side === 'w' ? evalToWinProbWhite(evalAfterWhite) : 100 - evalToWinProbWhite(evalAfterWhite);
  const wpDrop = wpBefore - wpAfter;

  if (isBook) {
    return { classification: 'book', cpLoss: 0 };
  }

  // Brilliant: played best move (or near best) involving a sacrifice that stays winning/equal
  if ((isBestMove || cpLoss <= 15) && isSacrifice && wpAfter >= 52 && wpBefore <= 92) {
    return { classification: 'brilliant', cpLoss };
  }

  // Great: best move that flips or secures a decisive advantage when position is sharp
  if (isBestMove && wpBefore >= 30 && wpBefore <= 75 && cpLoss <= 10) {
    const evalSwing = evalToNumericCp(evalAfterWhite) * (side === 'w' ? 1 : -1);
    if (evalSwing >= 150) {
      return { classification: 'great', cpLoss };
    }
  }

  if (isBestMove || cpLoss <= 12) {
    return { classification: 'best', cpLoss };
  }

  // Missed mate or allowed mate is always a blunder
  const moverHadMate =
    evalBeforeWhite.mate !== null &&
    ((side === 'w' && evalBeforeWhite.mate > 0) || (side === 'b' && evalBeforeWhite.mate < 0));
  const oppHasMate =
    evalAfterWhite.mate !== null &&
    ((side === 'w' && evalAfterWhite.mate < 0) || (side === 'b' && evalAfterWhite.mate > 0));
  if (oppHasMate && !moverHadMate) {
    return { classification: 'blunder', cpLoss: Math.max(cpLoss, 500) };
  }

  if (cpLoss <= 30 && wpDrop <= 3) return { classification: 'excellent', cpLoss };
  if (cpLoss <= 65 && wpDrop <= 6) return { classification: 'good', cpLoss };
  if (cpLoss <= 120 || wpDrop <= 11) return { classification: 'inaccuracy', cpLoss };
  if (cpLoss <= 250 || wpDrop <= 20) return { classification: 'mistake', cpLoss };
  return { classification: 'blunder', cpLoss };
}

/** Calculate accuracy percentage (0..100) from average win probability loss using Lichess formula. */
export function calculateAccuracy(winProbDrops: number[]): number {
  if (winProbDrops.length === 0) return 100;
  const moveAccuracies = winProbDrops.map((drop) => {
    const d = Math.max(0, drop);
    const acc = 103.1668 * Math.exp(-0.04354 * d) - 3.1669;
    return Math.max(0, Math.min(100, acc));
  });
  const avg = moveAccuracies.reduce((a, b) => a + b, 0) / moveAccuracies.length;
  return Number(Math.max(0, Math.min(100, avg)).toFixed(1));
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  { label: string; symbol: string; color: string; bg: string; border: string }
> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    color: 'text-cyan-300',
    bg: 'bg-cyan-500/20',
    border: 'border-cyan-400/40',
  },
  great: {
    label: 'Great',
    symbol: '!',
    color: 'text-sky-300',
    bg: 'bg-sky-500/20',
    border: 'border-sky-400/40',
  },
  best: {
    label: 'Best',
    symbol: '★',
    color: 'text-emerald-300',
    bg: 'bg-emerald-500/20',
    border: 'border-emerald-400/40',
  },
  excellent: {
    label: 'Excellent',
    symbol: '✓',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
    border: 'border-emerald-500/30',
  },
  good: {
    label: 'Good',
    symbol: '•',
    color: 'text-lime-300',
    bg: 'bg-lime-500/10',
    border: 'border-lime-500/25',
  },
  book: {
    label: 'Book',
    symbol: '📖',
    color: 'text-amber-300',
    bg: 'bg-amber-500/15',
    border: 'border-amber-500/30',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    color: 'text-yellow-300',
    bg: 'bg-yellow-500/20',
    border: 'border-yellow-400/40',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    color: 'text-orange-300',
    bg: 'bg-orange-500/20',
    border: 'border-orange-400/40',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    color: 'text-rose-300',
    bg: 'bg-rose-500/20',
    border: 'border-rose-400/40',
  },
};

export function uciLineToSan(fen: string, uciMoves: string[]): string[] {
  // Imported lazily inside callers or passed in via chess.js to keep scoreUtils pure
  void fen;
  return uciMoves;
}
