import { Chess } from 'chess.js';
import type {
  AnalyzedMove,
  EvalScore,
  GameReviewSummary,
  MoveClassification,
} from '../types/chess';
import { StockfishEngine } from '../engine/stockfishEngine';
import {
  calculateAccuracy,
  classifyMove,
  evalToWinProbWhite,
  formatEval,
} from '../engine/scoreUtils';
import { isInOpeningBook } from './openings';
import { detectTacticalMotifs, isLikelySacrifice } from './tactics';

function emptyCounts(): Record<MoveClassification, number> {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

/**
 * Runs a real Stockfish move-by-move review over the entire game.
 * Reports progress after every position evaluated.
 */
export async function runGameReview(params: {
  engine: StockfishEngine;
  startFen: string;
  sanMoves: string[];
  depth?: number;
  signal?: { cancelled: boolean };
  onProgress?: (current: number, total: number) => void;
}): Promise<GameReviewSummary | null> {
  const { engine, startFen, sanMoves, depth = 10, signal, onProgress } = params;
  if (sanMoves.length === 0) return null;

  const chess = new Chess(startFen);
  const fens: string[] = [chess.fen()];
  const moveObjects: { san: string; uci: string; from: string; to: string; side: 'w' | 'b'; moveNumber: number }[] = [];

  for (let i = 0; i < sanMoves.length; i++) {
    const moveNumber = chess.moveNumber();
    const side = chess.turn();
    const m = chess.move(sanMoves[i]);
    if (!m) break;
    moveObjects.push({
      san: m.san,
      uci: `${m.from}${m.to}${m.promotion ?? ''}`,
      from: m.from,
      to: m.to,
      side,
      moveNumber,
    });
    fens.push(chess.fen());
  }

  const totalPositions = fens.length;
  const evals: EvalScore[] = [];
  const bestMovesUci: string[] = [];
  const bestMovesSan: string[] = [];

  for (let i = 0; i < totalPositions; i++) {
    if (signal?.cancelled) return null;
    onProgress?.(i + 1, totalPositions);

    const res = await engine.evaluateOnce(fens[i], depth, 1);
    const topLine = res.lines[0];
    evals.push(topLine?.score ?? { cp: 0, mate: null });
    bestMovesUci.push(topLine?.bestMoveUci ?? res.bestMoveUci ?? '');
    bestMovesSan.push(topLine?.bestMoveSan ?? '');
  }

  const analyzedMoves: AnalyzedMove[] = [];
  const wpDropsWhite: number[] = [];
  const wpDropsBlack: number[] = [];
  const counts = { w: emptyCounts(), b: emptyCounts() };

  for (let i = 0; i < moveObjects.length; i++) {
    const m = moveObjects[i];
    const fenBefore = fens[i];
    const fenAfter = fens[i + 1];
    const evalBefore = evals[i];
    const evalAfter = evals[i + 1];
    const bestUci = bestMovesUci[i];
    const bestSan = bestMovesSan[i] || m.san;
    const isBestMove = Boolean(bestUci) && bestUci === m.uci;
    const book = isInOpeningBook(sanMoves.slice(0, i + 1));
    const sac = isLikelySacrifice(fenBefore, m.uci);

    const { classification, cpLoss } = classifyMove({
      evalBeforeWhite: evalBefore,
      evalAfterWhite: evalAfter,
      side: m.side,
      isBestMove,
      isBook: book,
      isSacrifice: sac,
      playedUci: m.uci,
    });

    const wpBeforeW = evalToWinProbWhite(evalBefore);
    const wpAfterW = evalToWinProbWhite(evalAfter);
    const drop = m.side === 'w' ? Math.max(0, wpBeforeW - wpAfterW) : Math.max(0, wpAfterW - wpBeforeW);
    if (m.side === 'w') wpDropsWhite.push(drop);
    else wpDropsBlack.push(drop);

    counts[m.side][classification] += 1;

    const motifs = detectTacticalMotifs(fenBefore, m.uci);
    let explanation = '';
    if (classification === 'book') {
      explanation = `${m.san} follows established opening theory.`;
    } else if (classification === 'brilliant') {
      explanation = `Brilliant sacrifice! ${m.san} maintains a strong advantage (${formatEval(evalAfter)}).`;
    } else if (classification === 'best' || classification === 'great') {
      explanation = `${m.san} matches Stockfish's top choice (${formatEval(evalAfter)}).`;
    } else if (classification === 'blunder') {
      explanation = `${m.san} is a blunder (${(cpLoss / 100).toFixed(2)} pawn drop). Better was ${bestSan}.`;
    } else if (classification === 'mistake') {
      explanation = `${m.san} is a mistake (${(cpLoss / 100).toFixed(2)} pawn drop). Stockfish preferred ${bestSan}.`;
    } else if (classification === 'inaccuracy') {
      explanation = `${m.san} is slightly inaccurate (${(cpLoss / 100).toFixed(2)} pawn loss). ${bestSan} was sharper.`;
    } else {
      explanation = `${m.san} is a solid move keeping the position on track (${formatEval(evalAfter)}).`;
    }

    analyzedMoves.push({
      ply: i + 1,
      moveNumber: m.moveNumber,
      side: m.side,
      san: m.san,
      uci: m.uci,
      from: m.from,
      to: m.to,
      fenBefore,
      fenAfter,
      evalBefore,
      evalAfter,
      bestMoveBeforeUci: bestUci,
      bestMoveBeforeSan: bestSan,
      cpLoss,
      classification,
      motifs,
      explanation,
    });
  }

  return {
    whiteAccuracy: calculateAccuracy(wpDropsWhite),
    blackAccuracy: calculateAccuracy(wpDropsBlack),
    counts,
    moves: analyzedMoves,
    completedAt: Date.now(),
  };
}
