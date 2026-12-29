import { useState } from 'react';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  FlipVertical2,
  LineChart,
  ListOrdered,
} from 'lucide-react';
import type { AnalyzedMove } from '../types/chess';
import { CLASSIFICATION_META } from '../engine/scoreUtils';
import { EvalGraph } from './EvalGraph';

interface BottomBarProps {
  sanMoves: string[];
  currentPly: number;
  analyzedMoves: AnalyzedMove[];
  onGoToPly: (ply: number) => void;
  onFlipBoard: () => void;
  onCopyPgn: () => void;
  onCopyFen: () => void;
}

export function BottomBar({
  sanMoves,
  currentPly,
  analyzedMoves,
  onGoToPly,
  onFlipBoard,
  onCopyPgn,
  onCopyFen,
}: BottomBarProps) {
  const [tab, setTab] = useState<'moves' | 'graph'>('moves');
  const [copied, setCopied] = useState<'pgn' | 'fen' | null>(null);

  // Pair moves into rows: [moveNumber, whiteSan, whitePly, blackSan?, blackPly?]
  const rows: {
    moveNumber: number;
    white?: { san: string; ply: number; analyzed?: AnalyzedMove };
    black?: { san: string; ply: number; analyzed?: AnalyzedMove };
  }[] = [];

  for (let i = 0; i < sanMoves.length; i += 2) {
    rows.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: {
        san: sanMoves[i],
        ply: i + 1,
        analyzed: analyzedMoves[i],
      },
      black:
        i + 1 < sanMoves.length
          ? {
              san: sanMoves[i + 1],
              ply: i + 2,
              analyzed: analyzedMoves[i + 1],
            }
          : undefined,
    });
  }

  function handleCopy(type: 'pgn' | 'fen') {
    if (type === 'pgn') onCopyPgn();
    else onCopyFen();
    setCopied(type);
    setTimeout(() => setCopied(null), 1600);
  }

  return (
    <div className="panel rounded-2xl overflow-hidden shadow-lg">
      {/* Toolbar */}
      <div className="px-3 py-2 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
        {/* Tabs */}
        <div className="flex items-center gap-1 bg-slate-900/90 p-0.5 rounded-lg border border-slate-800">
          <button
            onClick={() => setTab('moves')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              tab === 'moves'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <ListOrdered className="w-3.5 h-3.5" />
            Moves ({sanMoves.length})
          </button>
          <button
            onClick={() => setTab('graph')}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
              tab === 'graph'
                ? 'bg-slate-800 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <LineChart className="w-3.5 h-3.5" />
            Eval Graph
          </button>
        </div>

        {/* Nav Buttons */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => onGoToPly(0)}
            disabled={currentPly === 0}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="Start position"
          >
            <ChevronFirst className="w-4 h-4" />
          </button>
          <button
            onClick={() => onGoToPly(Math.max(0, currentPly - 1))}
            disabled={currentPly === 0}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="Previous move (←)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={() => onGoToPly(Math.min(sanMoves.length, currentPly + 1))}
            disabled={currentPly >= sanMoves.length}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="Next move (→)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => onGoToPly(sanMoves.length)}
            disabled={currentPly >= sanMoves.length}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 disabled:opacity-35 text-slate-200 cursor-pointer disabled:cursor-not-allowed"
            title="End position"
          >
            <ChevronLast className="w-4 h-4" />
          </button>
        </div>

        {/* Utility Buttons */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={onFlipBoard}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Flip board (F)"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleCopy('fen')}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-[11px] font-medium text-slate-300 cursor-pointer"
          >
            {copied === 'fen' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            FEN
          </button>
          <button
            onClick={() => handleCopy('pgn')}
            className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-[11px] font-medium text-slate-300 cursor-pointer"
          >
            {copied === 'pgn' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            PGN
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-3">
        {tab === 'moves' ? (
          rows.length === 0 ? (
            <div className="h-24 flex items-center justify-center text-xs text-slate-500">
              Make a move on the board or import a PGN to begin.
            </div>
          ) : (
            <div className="max-h-36 overflow-y-auto pr-1 space-y-1">
              {rows.map((row) => (
                <div
                  key={row.moveNumber}
                  className="grid grid-cols-[2.2rem_1fr_1fr] items-center gap-1 text-xs font-mono"
                >
                  <span className="text-slate-500 text-right pr-1.5">
                    {row.moveNumber}.
                  </span>
                  {row.white && (
                    <MoveChip
                      san={row.white.san}
                      active={currentPly === row.white.ply}
                      analyzed={row.white.analyzed}
                      onClick={() => onGoToPly(row.white!.ply)}
                    />
                  )}
                  {row.black ? (
                    <MoveChip
                      san={row.black.san}
                      active={currentPly === row.black.ply}
                      analyzed={row.black.analyzed}
                      onClick={() => onGoToPly(row.black!.ply)}
                    />
                  ) : (
                    <div />
                  )}
                </div>
              ))}
            </div>
          )
        ) : (
          <EvalGraph
            moves={analyzedMoves}
            currentPly={currentPly}
            onSelectPly={onGoToPly}
          />
        )}
      </div>
    </div>
  );
}

function MoveChip({
  san,
  active,
  analyzed,
  onClick,
}: {
  san: string;
  active: boolean;
  analyzed?: AnalyzedMove;
  onClick: () => void;
}) {
  const meta = analyzed ? CLASSIFICATION_META[analyzed.classification] : null;
  const showBadge =
    analyzed &&
    ['brilliant', 'great', 'inaccuracy', 'mistake', 'blunder'].includes(
      analyzed.classification
    );

  return (
    <button
      onClick={onClick}
      className={`flex items-center justify-between px-2 py-1 rounded-md transition-colors cursor-pointer ${
        active
          ? 'bg-emerald-500/25 text-white ring-1 ring-emerald-400/50 font-semibold'
          : 'hover:bg-slate-800/80 text-slate-300'
      }`}
    >
      <span>{san}</span>
      {showBadge && meta && (
        <span className={`text-[10px] font-bold ml-1 ${meta.color}`}>
          {meta.symbol}
        </span>
      )}
    </button>
  );
}
