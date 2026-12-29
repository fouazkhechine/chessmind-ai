import { Chess, type Square, type PieceSymbol } from 'chess.js';
import type { Side, TacticalMotif } from '../types/chess';

const PIECE_VALUES: Record<PieceSymbol, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const CENTER_SQUARES: Square[] = ['d4', 'e4', 'd5', 'e5'];

/** Compute material balance from White's perspective (in pawns). */
export function getMaterialDiff(fen: string): number {
  const chess = new Chess(fen);
  let diff = 0;
  for (const row of chess.board()) {
    for (const sq of row) {
      if (!sq) continue;
      const val = PIECE_VALUES[sq.type];
      diff += sq.color === 'w' ? val : -val;
    }
  }
  return diff;
}

/** Detect if a move sacrifices material (gives up a higher-value piece onto an attacked square). */
export function isLikelySacrifice(fenBefore: string, uci: string): boolean {
  try {
    const before = new Chess(fenBefore);
    const from = uci.slice(0, 2) as Square;
    const to = uci.slice(2, 4) as Square;
    const promotion = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
    const mover = before.get(from);
    if (!mover || mover.type === 'p' || mover.type === 'k') return false;

    const captured = before.get(to);
    const moverVal = PIECE_VALUES[mover.type];
    const capVal = captured ? PIECE_VALUES[captured.type] : 0;

    before.move({ from, to, promotion });
    const oppColor: Side = mover.color === 'w' ? 'b' : 'w';
    const isAttackedByOpp = before.isAttacked(to, oppColor);
    return isAttackedByOpp && moverVal > capVal + 1;
  } catch {
    return false;
  }
}

/** Detect tactical motifs created by playing `uci` from `fenBefore`. */
export function detectTacticalMotifs(fenBefore: string, uci: string): TacticalMotif[] {
  const motifs: TacticalMotif[] = [];
  if (!uci || uci.length < 4) return motifs;

  let before: Chess;
  let after: Chess;
  try {
    before = new Chess(fenBefore);
    after = new Chess(fenBefore);
  } catch {
    return motifs;
  }

  const from = uci.slice(0, 2) as Square;
  const to = uci.slice(2, 4) as Square;
  const promotion = uci.length > 4 ? (uci[4] as PieceSymbol) : undefined;
  let move;
  try {
    move = after.move({ from, to, promotion });
  } catch {
    return motifs;
  }
  if (!move) return motifs;

  const moverColor = move.color;
  const oppColor: Side = moverColor === 'w' ? 'b' : 'w';

  // 1. Checkmate / Check
  if (after.isCheckmate()) {
    motifs.push({
      type: 'mate_threat',
      label: 'Checkmate',
      severity: 'positive',
      description: `${move.san} delivers immediate checkmate!`,
      squares: [to],
    });
    return motifs;
  }

  if (after.isCheck()) {
    motifs.push({
      type: 'check',
      label: 'Check',
      severity: 'positive',
      description: `Forces the opponent's king to respond immediately, seizing tempo.`,
      squares: [to],
    });
  }

  // 2. Promotion
  if (move.promotion) {
    motifs.push({
      type: 'promotion',
      label: 'Promotion',
      severity: 'positive',
      description: `Promotes a pawn to a ${PIECE_NAMES[move.promotion]}, gaining decisive material.`,
      squares: [to],
    });
  }

  // 3. Castling
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    motifs.push({
      type: 'castling',
      label: move.isKingsideCastle() ? 'Kingside Castling' : 'Queenside Castling',
      severity: 'positive',
      description: 'Tucks the king into safety while connecting and activating the rook.',
      squares: [from, to],
    });
  }

  // 4. Capture
  if (move.captured) {
    const capVal = PIECE_VALUES[move.captured];
    const movVal = PIECE_VALUES[move.piece];
    const isGoodTrade = capVal > movVal;
    motifs.push({
      type: 'capture',
      label: isGoodTrade ? `Wins ${PIECE_NAMES[move.captured]}` : `Captures ${PIECE_NAMES[move.captured]}`,
      severity: isGoodTrade ? 'positive' : 'neutral',
      description: isGoodTrade
        ? `Removes a higher-value enemy ${PIECE_NAMES[move.captured]} (${capVal} pts) with a ${PIECE_NAMES[move.piece]} (${movVal} pts).`
        : `Captures the enemy ${PIECE_NAMES[move.captured]} on ${to}.`,
      squares: [to],
    });
  }

  // 5. Fork Detection: count valuable enemy pieces attacked from `to`
  const boardAfter = after.board();
  const attackedValuable: { sq: Square; type: PieceSymbol }[] = [];
  const tempForMoves = new Chess(after.fen());
  // Check squares attacked by the moved piece
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const targetPiece = boardAfter[r][f];
      if (!targetPiece || targetPiece.color !== oppColor) continue;
      if (PIECE_VALUES[targetPiece.type] < 3 && targetPiece.type !== 'k') continue;
      const sq = `${files[f]}${8 - r}` as Square;

      // Test if the piece at `to` specifically attacks `sq`
      if (doesPieceAttackSquare(after, to, sq, move.piece, moverColor)) {
        attackedValuable.push({ sq, type: targetPiece.type });
      }
    }
  }
  void tempForMoves;

  if (attackedValuable.length >= 2) {
    const targets = attackedValuable
      .map((a) => `${PIECE_NAMES[a.type]} on ${a.sq}`)
      .join(' and ');
    motifs.push({
      type: 'fork',
      label: 'Fork',
      severity: 'positive',
      description: `Double attack! The ${PIECE_NAMES[move.piece]} on ${to} simultaneously targets the ${targets}.`,
      squares: [to, ...attackedValuable.map((a) => a.sq)],
    });
  }

  // 6. Hanging piece detection (leaves moved piece undefended & attacked)
  if (
    move.piece !== 'p' &&
    move.piece !== 'k' &&
    after.isAttacked(to, oppColor) &&
    !after.isAttacked(to, moverColor)
  ) {
    motifs.push({
      type: 'hanging_piece',
      label: 'Undefended Piece',
      severity: 'warning',
      description: `The ${PIECE_NAMES[move.piece]} on ${to} is attacked and undefended—make sure it is a calculated tactic or sacrifice.`,
      squares: [to],
    });
  } else if (isLikelySacrifice(fenBefore, uci)) {
    motifs.push({
      type: 'sacrifice',
      label: 'Tactical Sacrifice',
      severity: 'positive',
      description: `Offers material on ${to} to open lines, deflect a defender, or create an overwhelming threat.`,
      squares: [to],
    });
  }

  // 7. Pin / Skewer detection along sliding rays
  if (move.piece === 'b' || move.piece === 'r' || move.piece === 'q') {
    const pinInfo = detectRayPinOrSkewer(after, to, move.piece, moverColor, oppColor);
    if (pinInfo) {
      motifs.push(pinInfo);
    }
  }

  // 8. Center control & opening development
  if (CENTER_SQUARES.includes(to)) {
    motifs.push({
      type: 'center_control',
      label: 'Center Control',
      severity: 'neutral',
      description: `Directly claims the central ${to} square, restricting opponent mobility.`,
      squares: [to],
    });
  }

  if (
    before.moveNumber() <= 10 &&
    (move.piece === 'n' || move.piece === 'b') &&
    ((moverColor === 'w' && from[1] === '1') || (moverColor === 'b' && from[1] === '8'))
  ) {
    motifs.push({
      type: 'development',
      label: 'Piece Development',
      severity: 'neutral',
      description: `Develops the ${PIECE_NAMES[move.piece]} from its starting square into active play.`,
      squares: [from, to],
    });
  }

  return motifs.slice(0, 5);
}

/** Check whether a piece of given type & color at `from` attacks `target`. */
function doesPieceAttackSquare(
  chess: Chess,
  from: Square,
  target: Square,
  piece: PieceSymbol,
  color: Side
): boolean {
  const f1 = from.charCodeAt(0) - 97;
  const r1 = Number(from[1]) - 1;
  const f2 = target.charCodeAt(0) - 97;
  const r2 = Number(target[1]) - 1;
  const df = f2 - f1;
  const dr = r2 - r1;
  const adf = Math.abs(df);
  const adr = Math.abs(dr);

  if (df === 0 && dr === 0) return false;

  if (piece === 'n') {
    return (adf === 1 && adr === 2) || (adf === 2 && adr === 1);
  }
  if (piece === 'p') {
    const dir = color === 'w' ? 1 : -1;
    return adf === 1 && dr === dir;
  }
  if (piece === 'k') {
    return adf <= 1 && adr <= 1;
  }

  const isDiag = adf === adr;
  const isStraight = df === 0 || dr === 0;
  if (piece === 'b' && !isDiag) return false;
  if (piece === 'r' && !isStraight) return false;
  if (piece === 'q' && !isDiag && !isStraight) return false;

  // Check path is clear between `from` and `target`
  const stepF = df === 0 ? 0 : df > 0 ? 1 : -1;
  const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
  let cf = f1 + stepF;
  let cr = r1 + stepR;
  while (cf !== f2 || cr !== r2) {
    const sq = `${String.fromCharCode(97 + cf)}${cr + 1}` as Square;
    if (chess.get(sq)) return false;
    cf += stepF;
    cr += stepR;
  }
  return true;
}

/** Detect simple pin or skewer created by a bishop, rook, or queen placed on `to`. */
function detectRayPinOrSkewer(
  chess: Chess,
  to: Square,
  piece: PieceSymbol,
  moverColor: Side,
  oppColor: Side
): TacticalMotif | null {
  const dirs =
    piece === 'b'
      ? [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ]
      : piece === 'r'
      ? [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]
      : [
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];

  const f0 = to.charCodeAt(0) - 97;
  const r0 = Number(to[1]) - 1;

  for (const [df, dr] of dirs) {
    let cf = f0 + df;
    let cr = r0 + dr;
    const found: { sq: Square; type: PieceSymbol; color: Side }[] = [];

    while (cf >= 0 && cf < 8 && cr >= 0 && cr < 8) {
      const sq = `${String.fromCharCode(97 + cf)}${cr + 1}` as Square;
      const p = chess.get(sq);
      if (p) {
        if (p.color === moverColor) break;
        found.push({ sq, type: p.type, color: p.color });
        if (found.length === 2) break;
      }
      cf += df;
      cr += dr;
    }

    if (found.length === 2 && found[0].color === oppColor && found[1].color === oppColor) {
      const firstVal = found[0].type === 'k' ? 100 : PIECE_VALUES[found[0].type];
      const secondVal = found[1].type === 'k' ? 100 : PIECE_VALUES[found[1].type];

      if (secondVal > firstVal && secondVal >= 5) {
        return {
          type: 'pin',
          label: 'Pin',
          severity: 'positive',
          description: `Pins the enemy ${PIECE_NAMES[found[0].type]} on ${found[0].sq} against the ${PIECE_NAMES[found[1].type]} on ${found[1].sq}.`,
          squares: [to, found[0].sq, found[1].sq],
        };
      }
      if (firstVal > secondVal && firstVal >= 5) {
        return {
          type: 'skewer',
          label: 'Skewer',
          severity: 'positive',
          description: `Skewers the enemy ${PIECE_NAMES[found[0].type]} on ${found[0].sq}, exposing the ${PIECE_NAMES[found[1].type]} behind it on ${found[1].sq}.`,
          squares: [to, found[0].sq, found[1].sq],
        };
      }
    }
  }
  return null;
}
