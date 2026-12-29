import { Loader2, Play, Sparkles, XCircle } from 'lucide-react';
import type { GameReviewSummary, MoveClassification } from '../types/chess';
import { CLASSIFICATION_META, formatEval } from '../engine/scoreUtils';

interface GameReviewPanelProps {
  review: GameReviewSummary | null;
  isReviewing: boolean;
  progress: { current: number; total: number };
  hasMoves: boolean;
  currentPly: number;
  onStartReview: () => void;
  onCancelReview: () => void;
  onSelectPly: (ply: number) => void;
}

const ORDER: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'inaccuracy',
  'mistake',
  'blunder',
];

export function GameReviewPanel({
  review,
  isReviewing,
  progress,
  hasMoves,
  currentPly,
  onStartReview,
  onCancelReview,
  onSelectPly,
}: GameReviewPanelProps) {
  const pct =
    progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  const keyMoments = review
    ? review.moves.filter((m) =>
        ['brilliant', 'great', 'mistake', 'blunder'].includes(m.classification)
      )
    : [];

  return (
    <div className="panel rounded-2xl flex flex-col h-full overflow-hidden shadow-xl">
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold text-white">Game Review</span>
        </div>

        {isReviewing ? (
          <button
            onClick={onCancelReview}
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-medium cursor-pointer"
          >
            <XCircle className="w-3.5 h-3.5" />
            Cancel
          </button>
        ) : (
          <button
            onClick={onStartReview}
            disabled={!hasMoves}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-semibold text-xs cursor-pointer disabled:cursor-not-allowed"
          >
            <Play className="w-3 h-3 fill-current" />
            {review ? 'Re-run Review' : 'Run Review'}
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {isReviewing && (
          <div className="rounded-xl bg-slate-900/90 border border-sky-500/30 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 text-sky-300 font-medium">
                <Loader2 className="w-4 h-4 animate-spin" />
                Evaluating positions with Stockfish…
              </span>
              <span className="font-mono text-slate-300">{pct}%</span>
            </div>
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-500 font-mono">
              Position {progress.current} of {progress.total}
            </div>
          </div>
        )}

        {!review && !isReviewing && (
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center space-y-2">
            <Sparkles className="w-7 h-7 text-emerald-400/70 mx-auto" />
            <p className="text-sm font-medium text-slate-200">
              Full Move-by-Move Stockfish Review
            </p>
            <p className="text-xs text-slate-400 leading-relaxed">
              {hasMoves
                ? 'Click Run Review to calculate White & Black accuracy, detect blunders, mistakes, inaccuracies, and brilliant moves, and build the evaluation graph.'
                : 'Play some moves or import a PGN game first to run a review.'}
            </p>
          </div>
        )}

        {review && (
          <>
            {/* Accuracy Cards */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-slate-100/95 text-slate-900 p-3 text-center">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  White Accuracy
                </div>
                <div className="text-2xl font-bold font-mono mt-0.5">
                  {review.whiteAccuracy}%
                </div>
              </div>
              <div className="rounded-xl bg-slate-900 border border-slate-700 text-white p-3 text-center">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Black Accuracy
                </div>
                <div className="text-2xl font-bold font-mono mt-0.5">
                  {review.blackAccuracy}%
                </div>
              </div>
            </div>

            {/* Classification Breakdown Table */}
            <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 space-y-1.5">
              <div className="grid grid-cols-[1fr_2.5rem_2.5rem] text-[10px] font-semibold uppercase tracking-wider text-slate-500 pb-1 border-b border-slate-800">
                <span>Classification</span>
                <span className="text-center">W</span>
                <span className="text-center">B</span>
              </div>
              {ORDER.map((cls) => {
                const meta = CLASSIFICATION_META[cls];
                const wCount = review.counts.w[cls];
                const bCount = review.counts.b[cls];
                if (wCount === 0 && bCount === 0) return null;
                return (
                  <div
                    key={cls}
                    className="grid grid-cols-[1fr_2.5rem_2.5rem] items-center text-xs py-0.5"
                  >
                    <span className={`flex items-center gap-1.5 font-medium ${meta.color}`}>
                      <span className="w-5 text-center font-mono text-[11px]">
                        {meta.symbol}
                      </span>
                      {meta.label}
                    </span>
                    <span className="text-center font-mono text-slate-200">{wCount}</span>
                    <span className="text-center font-mono text-slate-200">{bCount}</span>
                  </div>
                );
              })}
            </div>

            {/* Key Moments */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-0.5">
                Key Moments ({keyMoments.length})
              </div>
              {keyMoments.length === 0 ? (
                <div className="text-xs text-slate-500 bg-slate-900/50 rounded-lg p-3 border border-slate-800">
                  Clean game! No blunders or major mistakes detected.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {keyMoments.map((m) => {
                    const meta = CLASSIFICATION_META[m.classification];
                    const active = currentPly === m.ply;
                    return (
                      <button
                        key={m.ply}
                        onClick={() => onSelectPly(m.ply)}
                        className={`w-full text-left rounded-lg p-2.5 border transition-all cursor-pointer ${
                          active
                            ? `${meta.bg} ${meta.border}`
                            : 'bg-slate-900/70 border-slate-800 hover:border-slate-600'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-mono font-semibold text-white">
                            {m.moveNumber}
                            {m.side === 'w' ? '.' : '...'} {m.san}
                          </span>
                          <span className={`text-[10px] font-bold ${meta.color}`}>
                            {meta.symbol} {meta.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 leading-relaxed">
                          {m.explanation}
                        </p>
                        <div className="mt-1 text-[10px] font-mono text-slate-500">
                          Eval: {formatEval(m.evalBefore)} → {formatEval(m.evalAfter)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
