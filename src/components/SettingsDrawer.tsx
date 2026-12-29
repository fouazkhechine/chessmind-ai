import { X } from 'lucide-react';
import type { EngineSettings } from '../types/chess';

interface SettingsDrawerProps {
  open: boolean;
  settings: EngineSettings;
  onUpdate: (partial: Partial<EngineSettings>) => void;
  onClose: () => void;
}

export function SettingsDrawer({
  open,
  settings,
  onUpdate,
  onClose,
}: SettingsDrawerProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/50 backdrop-blur-[2px]">
      <div className="panel-elevated w-full max-w-xs h-full shadow-2xl border-l border-slate-800 flex flex-col">
        <div className="px-4 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Settings</h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-5 overflow-y-auto text-xs">
          {/* Engine Depth */}
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-300 font-medium">Search Depth</span>
              <span className="font-mono text-emerald-400">{settings.depth}</span>
            </div>
            <input
              type="range"
              min={6}
              max={20}
              value={settings.depth}
              onChange={(e) => onUpdate({ depth: Number(e.target.value) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          {/* MultiPV */}
          <div className="space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-300 font-medium">Candidate Lines (MultiPV)</span>
              <span className="font-mono text-emerald-400">{settings.multiPv}</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={settings.multiPv}
              onChange={(e) => onUpdate({ multiPv: Number(e.target.value) })}
              className="w-full accent-emerald-500 cursor-pointer"
            />
          </div>

          {/* Toggles */}
          <div className="space-y-2.5 pt-2 border-t border-slate-800">
            {(
              [
                { key: 'autoAnalyze', label: 'Auto-analyze positions' },
                { key: 'showArrows', label: 'Show best move arrows' },
                { key: 'showThreatArrow', label: 'Show opponent reply arrow' },
                { key: 'showCoordinates', label: 'Show board coordinates' },
              ] as const
            ).map((item) => (
              <label
                key={item.key}
                className="flex items-center justify-between cursor-pointer py-1"
              >
                <span className="text-slate-300">{item.label}</span>
                <input
                  type="checkbox"
                  checked={settings[item.key]}
                  onChange={(e) => onUpdate({ [item.key]: e.target.checked })}
                  className="w-4 h-4 accent-emerald-500 cursor-pointer"
                />
              </label>
            ))}
          </div>

          {/* Board Theme */}
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <span className="text-slate-300 font-medium block">Board Theme</span>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'emerald', label: 'Emerald', swatch: 'bg-[#4f7a66]' },
                  { id: 'slate', label: 'Slate', swatch: 'bg-[#475569]' },
                  { id: 'wood', label: 'Wood', swatch: 'bg-[#9c6e49]' },
                ] as const
              ).map((theme) => (
                <button
                  key={theme.id}
                  onClick={() => onUpdate({ boardTheme: theme.id })}
                  className={`p-2 rounded-lg border flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
                    settings.boardTheme === theme.id
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <span className={`w-6 h-6 rounded ${theme.swatch} border border-white/20`} />
                  <span className="text-[10px] font-medium">{theme.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
