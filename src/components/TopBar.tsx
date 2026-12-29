import {
  Activity,
  BrainCircuit,
  FileDown,
  GitCompareArrows,
  Play,
  RotateCcw,
  Settings2,
  Sparkles,
  Swords,
} from 'lucide-react';
import type { AppMode, EngineStatus } from '../types/chess';

interface TopBarProps {
  mode: AppMode;
  onModeChange: (mode: AppMode) => void;
  engineStatus: EngineStatus;
  engineError: string | null;
  engineDepth: number;
  onOpenImportExport: () => void;
  onNewGame: () => void;
  onToggleSettings: () => void;
  showSettings: boolean;
}

export function TopBar({
  mode,
  onModeChange,
  engineStatus,
  engineError,
  engineDepth,
  onOpenImportExport,
  onNewGame,
  onToggleSettings,
  showSettings,
}: TopBarProps) {
  const navItems: { id: AppMode; label: string; icon: React.ReactNode }[] = [
    { id: 'analyze', label: 'Analyze', icon: <BrainCircuit className="w-4 h-4" /> },
    { id: 'play', label: 'Play AI', icon: <Swords className="w-4 h-4" /> },
    { id: 'review', label: 'Review', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'compare', label: 'Compare', icon: <GitCompareArrows className="w-4 h-4" /> },
  ];

  const statusBadge = {
    loading: {
      text: 'Loading Stockfish…',
      cls: 'text-amber-300 bg-amber-500/10 border-amber-500/30',
      dot: 'bg-amber-400 animate-pulse',
    },
    ready: {
      text: `Stockfish Ready`,
      cls: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30',
      dot: 'bg-emerald-400',
    },
    analyzing: {
      text: `Analyzing d${engineDepth}`,
      cls: 'text-sky-300 bg-sky-500/10 border-sky-500/30',
      dot: 'bg-sky-400 animate-pulse',
    },
    error: {
      text: engineError ? 'Engine Error' : 'Error',
      cls: 'text-rose-300 bg-rose-500/10 border-rose-500/30',
      dot: 'bg-rose-400',
    },
  }[engineStatus];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0b0f19]/90 backdrop-blur-md">
      <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-3">
        {/* Brand */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 flex items-center justify-center shadow-lg shadow-emerald-950/50 text-white text-xl leading-none">
            ♞
          </div>
          <div className="hidden sm:block leading-tight">
            <div className="text-sm font-bold tracking-tight text-white flex items-center gap-1.5">
              ChessMind <span className="text-emerald-400">AI</span>
            </div>
            <div className="text-[10px] text-slate-400 font-medium">
              Stockfish 19 WASM Assistant
            </div>
          </div>
        </div>

        {/* Mode Tabs */}
        <nav className="flex items-center bg-slate-900/90 p-1 rounded-xl border border-slate-800 overflow-x-auto">
          {navItems.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onModeChange(item.id)}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium ${statusBadge.cls}`}
            title={engineError ?? 'Real Stockfish 19 WebAssembly engine running in a Web Worker'}
          >
            <span className={`w-2 h-2 rounded-full ${statusBadge.dot}`} />
            {engineStatus === 'analyzing' && <Activity className="w-3 h-3" />}
            <span>{statusBadge.text}</span>
          </div>

          <button
            onClick={onOpenImportExport}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            title="Import / Export PGN & FEN"
          >
            <FileDown className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden lg:inline">PGN / FEN</span>
          </button>

          <button
            onClick={onNewGame}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Reset board / New game"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden lg:inline">New</span>
          </button>

          <button
            onClick={onToggleSettings}
            className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
              showSettings
                ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-300'
            }`}
            title="Engine & Board Settings"
          >
            <Settings2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}

export { Play };
