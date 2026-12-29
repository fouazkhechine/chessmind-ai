import { useMemo, useState } from 'react';
import { Chess, type Square } from 'chess.js';
import { Chessboard } from 'react-chessboard';
import type { Arrow, PieceDropHandlerArgs, SquareHandlerArgs } from 'react-chessboard';
import type { EngineLine, EngineSettings } from '../types/chess';

interface BoardPanelProps {
  fen: string;
  orientation: 'white' | 'black';
  lastMove: { from: string; to: string } | null;
  engineLines: EngineLine[];
  settings: EngineSettings;
  interactive: boolean;
  onMove: (from: string, to: string, promotion?: string) => boolean;
  previewArrow?: { from: string; to: string; color?: string } | null;
}

const BOARD_THEMES = {
  emerald: { light: '#d6e3dc', dark: '#4f7a66' },
  slate: { light: '#cbd5e1', dark: '#475569' },
  wood: { light: '#e8d5b5', dark: '#9c6e49' },
};

export function BoardPanel({
  fen,
  orientation,
  lastMove,
  engineLines,
  settings,
  interactive,
  onMove,
  previewArrow,
}: BoardPanelProps) {
  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: string;
    to: string;
  } | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  // Compute legal target squares for selected piece
  const legalTargets = useMemo(() => {
    if (!selectedSquare || !interactive) return [];
    try {
      return chess.moves({
        square: selectedSquare as Square,
        verbose: true,
      });
    } catch {
      return [];
    }
  }, [chess, selectedSquare, interactive]);

  // Check if king is in check for red highlight
  const kingInCheckSquare = useMemo(() => {
    if (!chess.isCheck()) return null;
    const turn = chess.turn();
    const board = chess.board();
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const piece = board[r][f];
        if (piece && piece.type === 'k' && piece.color === turn) {
          return `${files[f]}${8 - r}`;
        }
      }
    }
    return null;
  }, [chess]);

  const squareStyles = useMemo(() => {
    const styles: Record<string, React.CSSProperties> = {};

    if (lastMove) {
      styles[lastMove.from] = {
        backgroundColor: 'rgba(16, 185, 129, 0.30)',
      };
      styles[lastMove.to] = {
        backgroundColor: 'rgba(16, 185, 129, 0.42)',
      };
    }

    if (selectedSquare) {
      styles[selectedSquare] = {
        backgroundColor: 'rgba(56, 189, 248, 0.45)',
      };
    }

    for (const move of legalTargets) {
      const hasCapture = Boolean(move.captured);
      styles[move.to] = {
        ...(styles[move.to] || {}),
        background: hasCapture
          ? 'radial-gradient(circle, transparent 58%, rgba(15, 23, 42, 0.55) 60%)'
          : 'radial-gradient(circle, rgba(15, 23, 42, 0.45) 22%, transparent 25%)',
      };
    }

    if (kingInCheckSquare) {
      styles[kingInCheckSquare] = {
        background:
          'radial-gradient(circle, rgba(244, 63, 94, 0.9) 0%, rgba(225, 29, 72, 0.55) 55%, transparent 80%)',
      };
    }

    return styles;
  }, [lastMove, selectedSquare, legalTargets, kingInCheckSquare]);

  // Engine & threat arrows
  const arrows = useMemo<Arrow[]>(() => {
    const list: Arrow[] = [];

    if (previewArrow) {
      list.push({
        startSquare: previewArrow.from,
        endSquare: previewArrow.to,
        color: previewArrow.color ?? 'rgba(56, 189, 248, 0.9)',
      });
      return list;
    }

    if (!settings.showArrows) return list;

    const top = engineLines[0];
    if (top && top.bestMoveUci && top.bestMoveUci.length >= 4) {
      list.push({
        startSquare: top.bestMoveUci.slice(0, 2),
        endSquare: top.bestMoveUci.slice(2, 4),
        color: 'rgba(16, 185, 129, 0.92)',
      });
      // Expected opponent reply / threat arrow
      if (settings.showThreatArrow && top.pvUci[1] && top.pvUci[1].length >= 4) {
        list.push({
          startSquare: top.pvUci[1].slice(0, 2),
          endSquare: top.pvUci[1].slice(2, 4),
          color: 'rgba(244, 63, 94, 0.55)',
        });
      }
    }

    const second = engineLines[1];
    if (second && second.bestMoveUci && second.bestMoveUci.length >= 4) {
      list.push({
        startSquare: second.bestMoveUci.slice(0, 2),
        endSquare: second.bestMoveUci.slice(2, 4),
        color: 'rgba(56, 189, 248, 0.65)',
      });
    }

    return list;
  }, [engineLines, settings.showArrows, settings.showThreatArrow, previewArrow]);

  function isPromotionMove(from: string, to: string): boolean {
    const piece = chess.get(from as Square);
    if (!piece || piece.type !== 'p') return false;
    return (piece.color === 'w' && to[1] === '8') || (piece.color === 'b' && to[1] === '1');
  }

  function attemptMove(from: string, to: string): boolean {
    if (!interactive) return false;
    // Validate move legality before asking for promotion
    const matching = chess
      .moves({ square: from as Square, verbose: true })
      .filter((m) => m.to === to);
    if (matching.length === 0) return false;

    if (isPromotionMove(from, to)) {
      setPendingPromotion({ from, to });
      setSelectedSquare(null);
      return true;
    }

    setSelectedSquare(null);
    return onMove(from, to);
  }

  function handlePieceDrop({ sourceSquare, targetSquare }: PieceDropHandlerArgs): boolean {
    if (!targetSquare || sourceSquare === targetSquare) return false;
    return attemptMove(sourceSquare, targetSquare);
  }

  function handleSquareClick({ square, piece }: SquareHandlerArgs): void {
    if (!interactive) return;
    if (selectedSquare) {
      if (selectedSquare === square) {
        setSelectedSquare(null);
        return;
      }
      const moved = attemptMove(selectedSquare, square);
      if (moved) return;
    }

    if (piece) {
      const pieceColor = piece.pieceType[0];
      if (pieceColor === chess.turn()) {
        setSelectedSquare(square);
        return;
      }
    }
    setSelectedSquare(null);
  }

  function handleChoosePromotion(piece: 'q' | 'r' | 'b' | 'n') {
    if (!pendingPromotion) return;
    onMove(pendingPromotion.from, pendingPromotion.to, piece);
    setPendingPromotion(null);
  }

  const theme = BOARD_THEMES[settings.boardTheme];

  return (
    <div className="relative w-full aspect-square rounded-xl overflow-hidden shadow-2xl ring-1 ring-slate-700/70">
      <Chessboard
        options={{
          position: fen,
          boardOrientation: orientation,
          allowDragging: interactive,
          showNotation: settings.showCoordinates,
          animationDurationInMs: settings.animationMs,
          arrows,
          squareStyles,
          lightSquareStyle: { backgroundColor: theme.light },
          darkSquareStyle: { backgroundColor: theme.dark },
          boardStyle: {
            borderRadius: '0.75rem',
          },
          onPieceDrop: handlePieceDrop,
          onSquareClick: handleSquareClick,
        }}
      />

      {/* Promotion Picker Modal */}
      {pendingPromotion && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm">
          <div className="panel-elevated rounded-xl p-4 shadow-2xl flex flex-col items-center gap-3">
            <span className="text-sm font-semibold text-slate-200">
              Promote pawn to:
            </span>
            <div className="flex gap-2">
              {(
                [
                  { id: 'q', label: 'Queen', icon: chess.turn() === 'w' ? '♕' : '♛' },
                  { id: 'r', label: 'Rook', icon: chess.turn() === 'w' ? '♖' : '♜' },
                  { id: 'b', label: 'Bishop', icon: chess.turn() === 'w' ? '♗' : '♝' },
                  { id: 'n', label: 'Knight', icon: chess.turn() === 'w' ? '♘' : '♞' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  onClick={() => handleChoosePromotion(p.id)}
                  className="w-14 h-14 rounded-lg bg-slate-800 hover:bg-emerald-600/30 border border-slate-600 hover:border-emerald-400 flex flex-col items-center justify-center transition-colors cursor-pointer"
                >
                  <span className="text-2xl leading-none">{p.icon}</span>
                  <span className="text-[10px] text-slate-300 mt-1">{p.label}</span>
                </button>
              ))}
            </div>
            <button
              onClick={() => setPendingPromotion(null)}
              className="text-xs text-slate-400 hover:text-slate-200 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
