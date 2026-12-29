import { useState } from 'react';
import {
  BookOpen,
  Cpu,
  Lightbulb,
  Play,
  ShieldAlert,
  Sparkles,
  Square as StopIcon,
  Zap,
} from 'lucide-react';
import type {
  EngineLine,
  EngineSettings,
  EngineStatus,
  ExplorerMove,
  MoveExplanation,
  OpeningInfo,
} from '../types/chess';
import { formatEval } from '../engine/scoreUtils';

interface AnalysisPanelProps {
  engineStatus: EngineStatus;
  engineDepth: number;
  lines: EngineLine[];
  explanation: MoveExplanation | null;
  opening: OpeningInfo | null;
  explorerMoves: ExplorerMove[];
  settings: EngineSettings;
  isAnalyzing: boolean;
  onStartAnalyze: () => void;
  onStopAnalyze: () => void;
  onPlaySuggestedMove: (uci: string) => void;
  onHoverMove: (arrow: { from: string; to: string; color?: string } | null) => void;
  onExplorerMoveClick: (san: string) => void;
  onUpdateSettings: (partial: Partial<EngineSettings>) => void;
}

export function AnalysisPanel({
  engineStatus,
  engineDepth,
  lines,
  explanation,
  opening,
  explorerMoves,
  settings,
  isAnalyzing,
  onStartAnalyze,
  onStopAnalyze,
  onPlaySuggestedMove,
  onHoverMove,
  onExplorerMoveClick,
  onUpdateSettings,
}: AnalysisPanelProps) {
  const [subTab, setSubTab] = useState<'engine' | 'explain' | 'opening'>('engine');
  const topLine = lines[0];

  return (
    <div className="panel rounded-2xl flex flex-col h-full overflow-hidden shadow-xl">
      {/* Header Controls */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="truncate">
            <div className="text-xs font-semibold text-white">Stockfish 19 Engine</div>
            <div className="text-[10px] text-slate-400 font-mono">
              {engineStatus === 'loading'
                ? 'Initializing WASM…'
                : engineStatus === 'error'
                ? 'Engine error'
                : `Depth ${engineDepth}/${settings.depth} · ${
                    topLine ? `${(topLine.nodes / 1000).toFixed(0)}k nodes` : 'Idle'
                  }`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {isAnalyzing ? (
            <button
              onClick={onStopAnalyze}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs font-medium transition-colors cursor-pointer"
            >
              <StopIcon className="w-3 h-3 fill-current" />
              Stop
            </button>
          ) : (
            <button
              onClick={onStartAnalyze}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium transition-colors cursor-pointer"
            >
              <Play className="w-3 h-3 fill-current" />
              Analyze
            </button>
          )}
        </div>
      </div>

      {/* Quick Depth & MultiPV sliders */}
      <div className="px-4 py-2 border-b border-slate-800/60 bg-slate-900/40 flex items-center gap-4 text-[11px] text-slate-400">
        <label className="flex items-center gap-2 flex-1">
          <span className="shrink-0">Depth</span>
          <input
            type="range"
            min={6}
            max={20}
            value={settings.depth}
            onChange={(e) => onUpdateSettings({ depth: Number(e.target.value) })}
            className="w-full accent-emerald-500 cursor-pointer"
          />
          <span className="font-mono text-emerald-300 w-5 text-right">{settings.depth}</span>
        </label>
        <label className="flex items-center gap-2">
          <span className="shrink-0">Lines</span>
          <select
            value={settings.multiPv}
            onChange={(e) => onUpdateSettings({ multiPv: Number(e.target.value) })}
            className="bg-slate-800 border border-slate-700 rounded px-1.5 py-0.5 text-slate-200 font-mono text-[11px] cursor-pointer"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Sub Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-800/80 text-xs font-medium">
        <button
          onClick={() => setSubTab('engine')}
          className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
            subTab === 'engine'
              ? 'border-emerald-400 text-emerald-300 bg-emerald-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          Engine
        </button>
        <button
          onClick={() => setSubTab('explain')}
          className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
            subTab === 'explain'
              ? 'border-emerald-400 text-emerald-300 bg-emerald-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5" />
          AI Explain
        </button>
        <button
          onClick={() => setSubTab('opening')}
          className={`py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors cursor-pointer ${
            subTab === 'opening'
              ? 'border-emerald-400 text-emerald-300 bg-emerald-500/5'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          Opening
        </button>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {subTab === 'engine' && (
          <>
            {/* Best Move Highlight Card */}
            {topLine ? (
              <div className="rounded-xl bg-gradient-to-br from-emerald-500/15 via-slate-900/90 to-slate-900 border border-emerald-500/30 p-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-emerald-400">
                    Best Move
                  </div>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="text-xl font-bold font-mono text-white">
                      {topLine.bestMoveSan}
                    </span>
                    <span
                      className={`text-sm font-mono font-semibold ${
                        (topLine.score.mate ?? 0) > 0 || (topLine.score.cp ?? 0) > 30
                          ? 'text-emerald-300'
                          : (topLine.score.mate ?? 0) < 0 || (topLine.score.cp ?? 0) < -30
                          ? 'text-rose-300'
                          : 'text-slate-300'
                      }`}
                    >
                      {formatEval(topLine.score)}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => onPlaySuggestedMove(topLine.bestMoveUci)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer shrink-0"
                >
                  Play Move
                </button>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-700 p-4 text-center text-xs text-slate-400">
                {engineStatus === 'loading'
                  ? 'Loading Stockfish 19 WebAssembly engine…'
                  : 'Click Analyze or make a move to calculate candidate lines.'}
              </div>
            )}

            {/* MultiPV Candidate Lines */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-0.5">
                Candidate Lines (MultiPV)
              </div>
              {lines.map((line, idx) => {
                const from = line.bestMoveUci.slice(0, 2);
                const to = line.bestMoveUci.slice(2, 4);
                const isTop = idx === 0;
                const evalPos =
                  line.score.mate !== null
                    ? line.score.mate > 0
                    : (line.score.cp ?? 0) >= 0;

                return (
                  <button
                    key={line.multipv}
                    onMouseEnter={() =>
                      onHoverMove({
                        from,
                        to,
                        color: isTop ? 'rgba(16,185,129,0.95)' : 'rgba(56,189,248,0.9)',
                      })
                    }
                    onMouseLeave={() => onHoverMove(null)}
                    onClick={() => onPlaySuggestedMove(line.bestMoveUci)}
                    className={`w-full text-left rounded-lg p-2.5 border transition-all cursor-pointer ${
                      isTop
                        ? 'bg-emerald-500/8 border-emerald-500/25 hover:border-emerald-400/50'
                        : 'bg-slate-900/70 border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono text-xs font-bold px-1.5 py-0.5 rounded min-w-[52px] text-center ${
                          evalPos
                            ? 'bg-slate-100 text-slate-900'
                            : 'bg-slate-800 text-slate-100 border border-slate-700'
                        }`}
                      >
                        {formatEval(line.score)}
                      </span>
                      <span className="font-mono text-xs font-semibold text-white">
                        {line.bestMoveSan}
                      </span>
                      <span className="ml-auto text-[10px] font-mono text-slate-500">
                        d{line.depth}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                      {line.pvSan.slice(0, 8).join(' ')}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Tactical Motifs quick view */}
            {explanation && explanation.motifs.length > 0 && (
              <div className="pt-1">
                <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 px-0.5">
                  Detected Motifs
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {explanation.motifs.map((m, idx) => (
                    <span
                      key={`${m.type}-${idx}`}
                      title={m.description}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium border ${
                        m.severity === 'positive'
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                          : m.severity === 'warning'
                          ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                          : 'bg-sky-500/15 border-sky-500/30 text-sky-300'
                      }`}
                    >
                      {m.severity === 'warning' ? (
                        <ShieldAlert className="w-3 h-3" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      {m.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Opening pill if recognized */}
            {opening && (
              <button
                onClick={() => setSubTab('opening')}
                className="w-full text-left rounded-lg bg-amber-500/8 border border-amber-500/20 hover:border-amber-400/40 p-2.5 flex items-center gap-2 transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-mono text-amber-300/90">
                    {opening.eco} Opening
                  </div>
                  <div className="text-xs font-medium text-slate-200 truncate">
                    {opening.name}
                    {opening.variation ? ` — ${opening.variation}` : ''}
                  </div>
                </div>
              </button>
            )}
          </>
        )}

        {subTab === 'explain' && (
          <div className="space-y-3">
            {explanation ? (
              <>
                <div className="rounded-xl bg-slate-900/90 border border-emerald-500/30 p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-emerald-400">
                      AI Coach Summary
                    </span>
                    <span className="font-mono text-xs text-slate-300">
                      {explanation.moveSan} ({explanation.evalText})
                    </span>
                  </div>
                  <p className="text-xs font-medium text-white leading-relaxed">
                    {explanation.headline}
                  </p>
                </div>

                {[
                  { title: 'Why this move is strong', body: explanation.whyStrong, accent: 'border-emerald-500/40' },
                  { title: 'Threat created', body: explanation.threat, accent: 'border-rose-500/40' },
                  { title: 'Tactical / positional idea', body: explanation.tacticalIdea, accent: 'border-sky-500/40' },
                  { title: 'If opponent responds', body: explanation.opponentResponses, accent: 'border-amber-500/40' },
                  { title: 'Why alternatives are weaker', body: explanation.whyAlternativesWeaker, accent: 'border-purple-500/40' },
                ].map((section) => (
                  <div
                    key={section.title}
                    className={`rounded-lg bg-slate-900/60 border border-slate-800 border-l-2 ${section.accent} p-2.5`}
                  >
                    <div className="text-[11px] font-semibold text-slate-200 mb-1">
                      {section.title}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      {section.body}
                    </p>
                  </div>
                ))}

                <p className="text-[10px] text-slate-500 px-1">
                  All explanations are strictly grounded in Stockfish 19 MultiPV calculations and board legality.
                </p>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-700 p-5 text-center text-xs text-slate-400">
                Wait for Stockfish analysis to complete to generate detailed tactical & positional explanations.
              </div>
            )}
          </div>
        )}

        {subTab === 'opening' && (
          <div className="space-y-3">
            {opening ? (
              <div className="rounded-xl bg-amber-500/8 border border-amber-500/25 p-3 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold">
                    {opening.eco}
                  </span>
                  <h3 className="text-xs font-semibold text-white">
                    {opening.name}
                    {opening.variation ? ` — ${opening.variation}` : ''}
                  </h3>
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {opening.description}
                </p>
                <div className="grid grid-cols-1 gap-1.5 pt-1 text-[11px]">
                  <div className="bg-slate-900/70 rounded p-2 border border-slate-800">
                    <span className="font-semibold text-slate-200">White plan: </span>
                    <span className="text-slate-400">{opening.planWhite}</span>
                  </div>
                  <div className="bg-slate-900/70 rounded p-2 border border-slate-800">
                    <span className="font-semibold text-slate-200">Black plan: </span>
                    <span className="text-slate-400">{opening.planBlack}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-slate-900/70 border border-slate-800 p-3 text-xs text-slate-400">
                Position is outside our curated ECO opening book. Rely on Stockfish engine lines for middlegame/endgame guidance.
              </div>
            )}

            {/* Opening Explorer Table */}
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2 px-0.5">
                Opening Explorer
              </div>
              {explorerMoves.length > 0 ? (
                <div className="space-y-1.5">
                  {explorerMoves.map((m) => (
                    <button
                      key={m.uci}
                      onMouseEnter={() =>
                        onHoverMove({ from: m.from, to: m.to, color: 'rgba(251,191,36,0.9)' })
                      }
                      onMouseLeave={() => onHoverMove(null)}
                      onClick={() => onExplorerMoveClick(m.san)}
                      className="w-full text-left rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/35 p-2 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="font-mono font-bold text-white">{m.san}</span>
                        <span className="text-[10px] text-slate-400 truncate ml-2">
                          {m.name}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full overflow-hidden flex text-[9px]">
                        <div
                          className="bg-slate-200"
                          style={{ width: `${m.whiteWinRate}%` }}
                          title={`White wins: ${m.whiteWinRate}%`}
                        />
                        <div
                          className="bg-slate-500"
                          style={{ width: `${m.drawRate}%` }}
                          title={`Draw: ${m.drawRate}%`}
                        />
                        <div
                          className="bg-slate-950"
                          style={{ width: `${m.blackWinRate}%` }}
                          title={`Black wins: ${m.blackWinRate}%`}
                        />
                      </div>
                      <div className="flex justify-between text-[9px] text-slate-500 font-mono mt-0.5">
                        <span>W {m.whiteWinRate}%</span>
                        <span>D {m.drawRate}%</span>
                        <span>B {m.blackWinRate}%</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500 bg-slate-900/40 rounded-lg border border-slate-800/80 p-3 text-center">
                  No book continuations from this exact position.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
