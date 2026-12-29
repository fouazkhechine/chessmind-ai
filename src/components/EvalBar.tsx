import type { EvalScore } from '../types/chess';
import { evalToWinProbWhite, formatEval } from '../engine/scoreUtils';

interface EvalBarProps {
  score: EvalScore | null;
  orientation: 'white' | 'black';
}

export function EvalBar({ score, orientation }: EvalBarProps) {
  const winProbWhite = score ? evalToWinProbWhite(score) : 50;
  const label = formatEval(score);
  const isWhiteWinning = winProbWhite >= 50;

  // Height of white section from bottom (normal) or top (flipped)
  const whiteHeightPct = Math.max(4, Math.min(96, winProbWhite));

  return (
    <div
      className="relative w-7 sm:w-8 shrink-0 rounded-lg overflow-hidden border border-slate-700/70 bg-slate-900 select-none shadow-lg"
      title={`Evaluation: ${label} (${Math.round(winProbWhite)}% White win probability)`}
    >
      {/* Black background */}
      <div className="absolute inset-0 bg-[#181f2c]" />

      {/* White bar */}
      <div
        className="absolute left-0 right-0 bg-[#e2e8f0] transition-all duration-500 ease-out"
        style={
          orientation === 'white'
            ? { bottom: 0, height: `${whiteHeightPct}%` }
            : { top: 0, height: `${whiteHeightPct}%` }
        }
      />

      {/* Midpoint marker */}
      <div className="absolute left-0 right-0 top-1/2 h-px bg-emerald-500/40" />

      {/* Score text */}
      <div
        className={`absolute left-0 right-0 text-center font-mono text-[9px] sm:text-[10px] font-bold tracking-tight px-0.5 ${
          isWhiteWinning
            ? orientation === 'white'
              ? 'bottom-1 text-slate-900'
              : 'top-1 text-slate-900'
            : orientation === 'white'
            ? 'top-1 text-slate-100'
            : 'bottom-1 text-slate-100'
        }`}
      >
        {label}
      </div>
    </div>
  );
}
