import { Loader2, Play, RotateCcw, Swords } from 'lucide-react';
import type { PlayConfig, Side } from '../types/chess';

interface PlayPanelProps {
  config: PlayConfig;
  isPlaying: boolean;
  isEngineThinking: boolean;
  turn: Side;
  gameOverText: string | null;
  onChangeConfig: (partial: Partial<PlayConfig>) => void;
  onStartPlay: () => void;
  onResetPlay: () => void;
}

const LEVEL_PRESETS = [
  { label: 'Beginner', skill: 2, elo: 800 },
  { label: 'Casual', skill: 6, elo: 1200 },
  { label: 'Club', skill: 11, elo: 1650 },
  { label: 'Strong', skill: 15, elo: 2100 },
  { label: 'Master', skill: 20, elo: 2800 },
];

export function PlayPanel({
  config,
  isPlaying,
  isEngineThinking,
  turn,
  gameOverText,
  onChangeConfig,
  onStartPlay,
  onResetPlay,
}: PlayPanelProps) {
  return (
    <div className="panel rounded-2xl flex flex-col h-full overflow-hidden shadow-xl">
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center gap-2">
        <Swords className="w-4 h-4 text-emerald-400" />
        <span className="text-xs font-semibold text-white">Play vs Stockfish 19</span>
      </div>

      <div className="p-4 space-y-5 flex-1 overflow-y-auto">
        {/* Side Selection */}
        <div className="space-y-2">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Your Side
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { id: 'w', label: 'White', icon: '♔' },
                { id: 'b', label: 'Black', icon: '♚' },
              ] as const
            ).map((side) => (
              <button
                key={side.id}
                onClick={() => onChangeConfig({ userSide: side.id })}
                className={`py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  config.userSide === side.id
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                    : 'bg-slate-900/70 border-slate-800 text-slate-400 hover:border-slate-600'
                }`}
              >
                <span className="text-lg leading-none">{side.icon}</span>
                {side.label}
              </button>
            ))}
          </div>
        </div>

        {/* Strength Slider */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Engine Strength
            </label>
            <span className="font-mono text-xs text-emerald-300 font-semibold">
              Skill {config.skillLevel}/20 (~{config.eloEstimate} Elo)
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={20}
            value={config.skillLevel}
            onChange={(e) => {
              const skill = Number(e.target.value);
              const elo = Math.round(600 + skill * 115);
              onChangeConfig({ skillLevel: skill, eloEstimate: elo });
            }}
            className="w-full accent-emerald-500 cursor-pointer"
          />
          <div className="flex flex-wrap gap-1.5 pt-1">
            {LEVEL_PRESETS.map((preset) => (
              <button
                key={preset.label}
                onClick={() =>
                  onChangeConfig({ skillLevel: preset.skill, eloEstimate: preset.elo })
                }
                className={`px-2 py-1 rounded-md text-[10px] font-medium border cursor-pointer transition-colors ${
                  config.skillLevel === preset.skill
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                    : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Status Card */}
        <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5 text-center space-y-2">
          {gameOverText ? (
            <>
              <div className="text-sm font-bold text-amber-300">{gameOverText}</div>
              <p className="text-xs text-slate-400">
                Switch to Review mode to analyze your game with Stockfish.
              </p>
            </>
          ) : isPlaying ? (
            isEngineThinking ? (
              <div className="flex items-center justify-center gap-2 text-xs text-sky-300 font-medium">
                <Loader2 className="w-4 h-4 animate-spin" />
                Stockfish is thinking…
              </div>
            ) : (
              <div className="text-xs text-emerald-300 font-medium">
                {turn === config.userSide
                  ? 'Your turn! Make a move on the board.'
                  : 'Waiting for Stockfish…'}
              </div>
            )
          ) : (
            <div className="text-xs text-slate-400">
              Ready to play a real game against Stockfish 19 WASM locally.
            </div>
          )}
        </div>

        {/* Buttons */}
        <div className="flex gap-2">
          {!isPlaying ? (
            <button
              onClick={onStartPlay}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              Start Game
            </button>
          ) : (
            <button
              onClick={onResetPlay}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-semibold text-xs cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              New Match
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
