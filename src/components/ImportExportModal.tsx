import { useState } from 'react';
import { Bookmark, Check, Copy, FileText, Trash2, Upload, X } from 'lucide-react';
import type { SavedGame } from '../types/chess';
import { SAMPLE_GAMES, parsePgnMoves, validateFen } from '../chess/pgnUtils';

interface ImportExportModalProps {
  open: boolean;
  currentFen: string;
  currentPgn: string;
  savedGames: SavedGame[];
  onClose: () => void;
  onImportFen: (fen: string) => void;
  onImportPgn: (pgn: string) => void;
  onSaveCurrentGame: (title: string) => void;
  onLoadSavedGame: (game: SavedGame) => void;
  onDeleteSavedGame: (id: string) => void;
}

export function ImportExportModal({
  open,
  currentFen,
  currentPgn,
  savedGames,
  onClose,
  onImportFen,
  onImportPgn,
  onSaveCurrentGame,
  onLoadSavedGame,
  onDeleteSavedGame,
}: ImportExportModalProps) {
  const [tab, setTab] = useState<'pgn' | 'fen' | 'samples' | 'saved'>('pgn');
  const [pgnInput, setPgnInput] = useState('');
  const [fenInput, setFenInput] = useState('');
  const [saveTitle, setSaveTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  if (!open) return null;

  function handleLoadPgn() {
    const res = parsePgnMoves(pgnInput);
    if (!res.valid) {
      setError(res.error || 'Invalid PGN.');
      return;
    }
    setError(null);
    onImportPgn(pgnInput);
    onClose();
  }

  function handleLoadFen() {
    const res = validateFen(fenInput);
    if (!res.valid) {
      setError(res.error || 'Invalid FEN.');
      return;
    }
    setError(null);
    onImportFen(fenInput.trim());
    onClose();
  }

  function handleCopy(text: string, key: string) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1500);
  }

  function handleSave() {
    const title = saveTitle.trim() || `Game ${new Date().toLocaleString()}`;
    onSaveCurrentGame(title);
    setSaveTitle('');
    setTab('saved');
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm">
      <div className="panel-elevated rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-white">Import / Export & Library</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-800 px-3 pt-2 gap-1 text-xs font-medium">
          {(
            [
              { id: 'pgn', label: 'PGN Import / Export' },
              { id: 'fen', label: 'FEN Import / Export' },
              { id: 'samples', label: 'Classic Games' },
              { id: 'saved', label: `Saved (${savedGames.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                setError(null);
              }}
              className={`px-3 py-2 rounded-t-lg border-b-2 transition-colors cursor-pointer ${
                tab === t.id
                  ? 'border-emerald-400 text-emerald-300 bg-emerald-500/5'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          {tab === 'pgn' && (
            <>
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 block">
                  Import PGN
                </label>
                <textarea
                  value={pgnInput}
                  onChange={(e) => setPgnInput(e.target.value)}
                  placeholder="Paste PGN moves here, e.g. 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6..."
                  rows={5}
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none p-3 font-mono text-xs text-slate-200 resize-none"
                />
                <button
                  onClick={handleLoadPgn}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Load PGN
                </button>
              </div>

              <div className="border-t border-slate-800 pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    Current Game PGN (Export)
                  </label>
                  <button
                    onClick={() => handleCopy(currentPgn, 'pgn')}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    {copied === 'pgn' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied === 'pgn' ? 'Copied' : 'Copy PGN'}
                  </button>
                </div>
                <pre className="rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-[11px] text-slate-400 overflow-x-auto max-h-32 whitespace-pre-wrap">
                  {currentPgn}
                </pre>
              </div>
            </>
          )}

          {tab === 'fen' && (
            <>
              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 block">
                  Import Position (FEN)
                </label>
                <input
                  type="text"
                  value={fenInput}
                  onChange={(e) => setFenInput(e.target.value)}
                  placeholder="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none px-3 py-2.5 font-mono text-xs text-slate-200"
                />
                <button
                  onClick={handleLoadFen}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Load FEN
                </button>
              </div>

              <div className="border-t border-slate-800 pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-300">
                    Current Position FEN (Export)
                  </label>
                  <button
                    onClick={() => handleCopy(currentFen, 'fen')}
                    className="flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                  >
                    {copied === 'fen' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied === 'fen' ? 'Copied' : 'Copy FEN'}
                  </button>
                </div>
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-3 font-mono text-xs text-slate-300 break-all">
                  {currentFen}
                </div>
              </div>
            </>
          )}

          {tab === 'samples' && (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-400">
                Load a classic game or tactical blunder demo to test Stockfish analysis and Game Review immediately:
              </p>
              {SAMPLE_GAMES.map((g) => (
                <button
                  key={g.id}
                  onClick={() => {
                    onImportPgn(g.pgn);
                    onClose();
                  }}
                  className="w-full text-left rounded-xl bg-slate-900/80 hover:bg-slate-800 border border-slate-700 hover:border-emerald-500/40 p-3.5 transition-all cursor-pointer"
                >
                  <div className="text-sm font-semibold text-white">{g.title}</div>
                  <div className="text-xs text-slate-400 mt-0.5">{g.event}</div>
                </button>
              ))}
            </div>
          )}

          {tab === 'saved' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  placeholder="Title for current game…"
                  className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-200 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  onClick={handleSave}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs cursor-pointer shrink-0"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  Save Current
                </button>
              </div>

              {savedGames.length === 0 ? (
                <div className="text-center text-xs text-slate-500 py-6 border border-dashed border-slate-800 rounded-xl">
                  No saved games yet. Save the current game to keep it in localStorage.
                </div>
              ) : (
                <div className="space-y-2">
                  {savedGames.map((game) => (
                    <div
                      key={game.id}
                      className="rounded-xl bg-slate-900/80 border border-slate-800 p-3 flex items-center justify-between gap-2"
                    >
                      <button
                        onClick={() => {
                          onLoadSavedGame(game);
                          onClose();
                        }}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-white truncate">
                          {game.title}
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {game.openingName || 'Custom Position'} ·{' '}
                          {new Date(game.updatedAt).toLocaleDateString()}
                        </div>
                      </button>
                      <button
                        onClick={() => onDeleteSavedGame(game.id)}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 cursor-pointer"
                        title="Delete saved game"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
