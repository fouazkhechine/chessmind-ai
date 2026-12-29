import { useState } from 'react';
import { Chessboard } from 'react-chessboard';
import { ArrowRightLeft, Cpu, Loader2 } from 'lucide-react';
import type { EvalScore } from '../types/chess';
import { getSharedEngine } from '../engine/stockfishEngine';
import { evalToNumericCp, formatEval } from '../engine/scoreUtils';
import { getMaterialDiff } from '../chess/tactics';
import { validateFen } from '../chess/pgnUtils';

interface CompareViewProps {
  currentFen: string;
}

interface SideResult {
  score: EvalScore;
  bestMoveSan: string;
  pvSan: string[];
  material: number;
}

export function CompareView({ currentFen }: CompareViewProps) {
  const [fenA, setFenA] = useState(currentFen);
  const [fenB, setFenB] = useState(
    'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4'
  );
  const [resA, setResA] = useState<SideResult | null>(null);
  const [resB, setResB] = useState<SideResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function runComparison() {
    const vA = validateFen(fenA);
    const vB = validateFen(fenB);
    if (!vA.valid) {
      setError(`Position A: ${vA.error}`);
      return;
    }
    if (!vB.valid) {
      setError(`Position B: ${vB.error}`);
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const engine = getSharedEngine();
      const outA = await engine.evaluateOnce(fenA, 11, 1);
      const outB = await engine.evaluateOnce(fenB, 11, 1);

      const lineA = outA.lines[0];
      const lineB = outB.lines[0];

      setResA({
        score: lineA?.score ?? { cp: 0, mate: null },
        bestMoveSan: lineA?.bestMoveSan ?? '-',
        pvSan: lineA?.pvSan ?? [],
        material: getMaterialDiff(fenA),
      });
      setResB({
        score: lineB?.score ?? { cp: 0, mate: null },
        bestMoveSan: lineB?.bestMoveSan ?? '-',
        pvSan: lineB?.pvSan ?? [],
        material: getMaterialDiff(fenB),
      });
    } finally {
      setLoading(false);
    }
  }

  const deltaCp =
    resA && resB
      ? (evalToNumericCp(resB.score) - evalToNumericCp(resA.score)) / 100
      : null;

  return (
    <div className="max-w-[1400px] mx-auto p-4 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-white flex items-center gap-2">
            <ArrowRightLeft className="w-5 h-5 text-emerald-400" />
            Position Comparison
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Compare two positions side by side with real Stockfish evaluations and material balance.
          </p>
        </div>

        <button
          onClick={runComparison}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-semibold text-xs cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Cpu className="w-4 h-4" />
          )}
          {loading ? 'Comparing with Stockfish…' : 'Compare Positions'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-300">
          {error}
        </div>
      )}

      {deltaCp !== null && (
        <div className="panel rounded-xl px-4 py-3 flex items-center justify-center gap-3 text-sm">
          <span className="text-slate-400">Evaluation Delta (B − A):</span>
          <span
            className={`font-mono font-bold ${
              deltaCp > 0.1
                ? 'text-emerald-300'
                : deltaCp < -0.1
                ? 'text-rose-300'
                : 'text-slate-200'
            }`}
          >
            {deltaCp > 0 ? '+' : ''}
            {deltaCp.toFixed(2)} pawns
          </span>
          <span className="text-xs text-slate-400">
            ({Math.abs(deltaCp) < 0.1
              ? 'roughly equal'
              : deltaCp > 0
              ? 'Position B favors White more'
              : 'Position A favors White more'})
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {[
          { label: 'Position A', fen: fenA, setFen: setFenA, res: resA },
          { label: 'Position B', fen: fenB, setFen: setFenB, res: resB },
        ].map((item) => {
          const isValid = validateFen(item.fen).valid;
          return (
            <div key={item.label} className="panel rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-white">{item.label}</span>
                {item.res && (
                  <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                    Eval: {formatEval(item.res.score)}
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <input
                  value={item.fen}
                  onChange={(e) => item.setFen(e.target.value)}
                  className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-1.5 font-mono text-[11px] text-slate-200 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  onClick={() => item.setFen(currentFen)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-300 cursor-pointer shrink-0"
                >
                  Use Current
                </button>
              </div>

              <div className="max-w-[380px] mx-auto rounded-xl overflow-hidden shadow-lg ring-1 ring-slate-700/70">
                <Chessboard
                  options={{
                    position: isValid ? item.fen : 'start',
                    allowDragging: false,
                    lightSquareStyle: { backgroundColor: '#d6e3dc' },
                    darkSquareStyle: { backgroundColor: '#4f7a66' },
                  }}
                />
              </div>

              {item.res && (
                <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Best Move:</span>
                    <span className="font-mono font-bold text-white">
                      {item.res.bestMoveSan}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Material Balance:</span>
                    <span className="font-mono text-slate-200">
                      {item.res.material > 0 ? `+${item.res.material}` : item.res.material}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 pt-1 border-t border-slate-800 truncate">
                    PV: {item.res.pvSan.slice(0, 6).join(' ')}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
