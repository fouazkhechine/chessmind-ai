import { Chess } from 'chess.js';
import type { EngineLine, MoveExplanation, Side } from '../types/chess';
import { evalToNumericCp, formatEval } from '../engine/scoreUtils';
import { detectTacticalMotifs } from './tactics';

/**
 * Generates a structured explanation for Stockfish's top recommended move.
 * Strictly grounded in actual Stockfish MultiPV lines and board legality—never contradicts the engine.
 */
export function explainBestMove(
  fen: string,
  lines: EngineLine[]
): MoveExplanation | null {
  if (!lines || lines.length === 0) return null;
  const top = lines[0];
  if (!top.bestMoveUci || top.bestMoveUci.length < 4) return null;

  let turn: Side = 'w';
  try {
    const chess = new Chess(fen);
    turn = chess.turn();
  } catch {
    return null;
  }

  const sideName = turn === 'w' ? 'White' : 'Black';
  const oppName = turn === 'w' ? 'Black' : 'White';
  const evalText = formatEval(top.score);
  const topCpForMover = turn === 'w' ? evalToNumericCp(top.score) : -evalToNumericCp(top.score);

  const motifs = detectTacticalMotifs(fen, top.bestMoveUci);

  // Headline based on Stockfish evaluation
  let headline = '';
  if (top.score.mate !== null) {
    const m = Math.abs(top.score.mate);
    const moverMating =
      (turn === 'w' && top.score.mate > 0) || (turn === 'b' && top.score.mate < 0);
    headline = moverMating
      ? `${top.bestMoveSan} forces checkmate in ${m} move${m === 1 ? '' : 's'}.`
      : `${top.bestMoveSan} is the toughest defense against a forced mate.`;
  } else if (topCpForMover >= 300) {
    headline = `${top.bestMoveSan} maintains a winning advantage (${evalText}).`;
  } else if (topCpForMover >= 100) {
    headline = `${top.bestMoveSan} secures a clear positional or tactical edge (${evalText}).`;
  } else if (topCpForMover >= -40) {
    headline = `${top.bestMoveSan} keeps the position dynamically balanced (${evalText}).`;
  } else {
    headline = `${top.bestMoveSan} minimizes damage and fights for counterplay (${evalText}).`;
  }

  // Why strong
  const second = lines[1];
  const gapToSecond = second
    ? Math.abs(evalToNumericCp(top.score) - evalToNumericCp(second.score))
    : 0;
  let whyStrong = `At depth ${top.depth}, Stockfish ranks ${top.bestMoveSan} as #1`;
  if (second) {
    if (gapToSecond >= 150) {
      whyStrong += ` by a decisive margin (${(gapToSecond / 100).toFixed(2)} pawns ahead of ${second.bestMoveSan})—it is practically the only strong move here.`;
    } else if (gapToSecond >= 50) {
      whyStrong += `, clearly outperforming ${second.bestMoveSan} by ${(gapToSecond / 100).toFixed(2)} pawns.`;
    } else {
      whyStrong += `, narrowly edging out ${second.bestMoveSan} by ${(gapToSecond / 100).toFixed(2)} pawns in a flexible position.`;
    }
  } else {
    whyStrong += ` with an evaluation of ${evalText}.`;
  }

  // Threat description grounded in PV continuation
  const oppReply = top.pvSan[1];
  const followUp = top.pvSan[2];
  let threat = '';
  if (motifs.some((m) => m.type === 'mate_threat')) {
    threat = `Immediate checkmate! The game ends on the spot.`;
  } else if (motifs.some((m) => m.type === 'fork')) {
    const forkMotif = motifs.find((m) => m.type === 'fork')!;
    threat = forkMotif.description;
  } else if (motifs.some((m) => m.type === 'pin' || m.type === 'skewer')) {
    const m = motifs.find((x) => x.type === 'pin' || x.type === 'skewer')!;
    threat = m.description;
  } else if (followUp && oppReply) {
    threat = `After ${top.bestMoveSan}, ${sideName} prepares active continuation ${followUp} against ${oppName}'s expected ${oppReply}.`;
  } else if (motifs.some((m) => m.type === 'check')) {
    threat = `Puts the ${oppName} king in check, forcing a defensive response and taking the initiative.`;
  } else {
    threat = `Improves piece coordination and puts steady pressure on ${oppName}'s position along the main line: ${top.pvSan.slice(0, 4).join(' ')}.`;
  }

  // Tactical idea
  const positiveMotifs = motifs.filter((m) => m.severity === 'positive');
  let tacticalIdea = '';
  if (positiveMotifs.length > 0) {
    tacticalIdea = positiveMotifs.map((m) => `${m.label}: ${m.description}`).join(' ');
  } else if (motifs.length > 0) {
    tacticalIdea = motifs.map((m) => `${m.label}: ${m.description}`).join(' ');
  } else {
    tacticalIdea = `Prophylactic / positional move strengthening ${sideName}'s structure and optimizing piece activity without creating weaknesses.`;
  }

  // Opponent responses
  let opponentResponses = '';
  if (oppReply && top.pvSan.length >= 3) {
    opponentResponses = `Best defense for ${oppName} is ${oppReply}, continuing ${top.pvSan.slice(1, 5).join(' ')}. Deviating from this allows ${sideName} an even larger evaluation swing.`;
  } else if (oppReply) {
    opponentResponses = `${oppName}'s most resilient reply calculated by Stockfish is ${oppReply}.`;
  } else {
    opponentResponses = `${oppName} has no legal counterplay remaining after this move.`;
  }

  // Why alternatives are weaker
  let whyAlternativesWeaker = '';
  if (lines.length >= 2) {
    const altNotes = lines.slice(1, 3).map((alt) => {
      const diff =
        (turn === 'w'
          ? evalToNumericCp(top.score) - evalToNumericCp(alt.score)
          : evalToNumericCp(alt.score) - evalToNumericCp(top.score)) / 100;
      const altEval = formatEval(alt.score);
      if (alt.score.mate !== null && top.score.mate === null) {
        return `${alt.bestMoveSan} (${altEval}) walks into a forced mate sequence.`;
      }
      if (diff >= 1.5) {
        return `${alt.bestMoveSan} (${altEval}) drops ${diff.toFixed(2)} pawns compared to ${top.bestMoveSan}, giving ${oppName} serious counterplay.`;
      }
      if (diff >= 0.4) {
        return `${alt.bestMoveSan} (${altEval}) is ${diff.toFixed(2)} pawns less accurate, easing pressure on ${oppName}.`;
      }
      return `${alt.bestMoveSan} (${altEval}) is nearly as strong (${Math.max(0, diff).toFixed(2)} pawns behind), offering a viable alternative style.`;
    });
    whyAlternativesWeaker = altNotes.join(' ');
  } else {
    whyAlternativesWeaker = `Increase MultiPV in settings to compare multiple candidate lines side by side.`;
  }

  return {
    moveSan: top.bestMoveSan,
    moveUci: top.bestMoveUci,
    evalText,
    headline,
    whyStrong,
    threat,
    tacticalIdea,
    opponentResponses,
    whyAlternativesWeaker,
    motifs,
  };
}
