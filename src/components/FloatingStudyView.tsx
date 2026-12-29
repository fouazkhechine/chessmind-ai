import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { ClipboardPaste, FlipVertical2, RotateCcw, Undo2 } from 'lucide-react';
import type { EngineLine, EngineSettings, EngineStatus } from '../types/chess';
import { getSharedEngine } from '../engine/stockfishEngine';
import { formatEval } from '../engine/scoreUtils';
import { explainBestMove } from '../chess/explanations';
import { recognizeOpening } from '../chess/openings';
import { validateFen } from '../chess/pgnUtils';
import { loadSettings } from '../storage/persistence';
import { BoardPanel } from './BoardPanel';

const INITIAL_FEN = new Chess().fen();

function getInitialFenFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fenParam = params.get('fen');
    if (fenParam && validateFen(fenParam).valid) return fenParam;
  } catch {
    // Ignore malformed query string
  }
  return INITIAL_FEN;
}

/**
 * Compact standalone study assistant view rendered inside the Android
 * floating study bubble WebView (?floating=study). Reuses the existing
 * Stockfish 19 WASM engine, BoardPanel, opening recognition, and explanations.
 */
export function FloatingStudyView() {
  const engineRef = useRef(getSharedEngine());
  const [settings] = useState<EngineSettings>(() => ({
    ...loadSettings(),
    depth: Math.min(loadSettings().depth, 12),
    multiPv: 3,
    showArrows: true,
    showThreatArrow: true,
  }));

  const [startFen, setStartFen] = useState<string>(() => getInitialFenFromUrl());
  const [fenInput, setFenInput] = useState<string>(() => getInitialFenFromUrl());
  const [fenError, setFenError] = useState<string | null>(null);
  const [sanMoves, setSanMoves] = useState<string[]>([]);
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');

  const [engineStatus, setEngineStatus] = useState<EngineStatus>('loading');
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineLinesFen, setEngineLinesFen] = useState('');
  const [engineDepth, setEngineDepth] = useState(0);

  const currentState = useMemo(() => {
    const chess = new Chess(startFen);
    let lastMove: { from: string; to: string } | null = null;
    for (const san of sanMoves) {
      const m = chess.move(san);
      if (!m) break;
      lastMove = { from: m.from, to: m.to };
    }
    return { fen: chess.fen(), lastMove, chess };
  }, [startFen, sanMoves]);

  const currentFenRef = useRef(currentState.fen);
  currentFenRef.current = currentState.fen;

  const freshLines = useMemo(
    () => (engineLinesFen === currentState.fen ? engineLines : []),
    [engineLinesFen, engineLines, currentState.fen]
  );

  const opening = useMemo(() => recognizeOpening(sanMoves), [sanMoves]);
  const explanation = useMemo(
    () => explainBestMove(currentState.fen, freshLines),
    [currentState.fen, freshLines]
  );

  useEffect(() => {
    const engine = engineRef.current;
    const unsubStatus = engine.onStatusChange((status) => setEngineStatus(status));
    const unsubUpdate = engine.onAnalysisUpdate((update) => {
      if (update.fen !== currentFenRef.current) return;
      setEngineDepth(update.depth);
      setEngineLines(update.lines);
      setEngineLinesFen(update.fen);
    });
    return () => {
      unsubStatus();
      unsubUpdate();
    };
  }, []);

  useEffect(() => {
    if (currentState.chess.isGameOver()) {
      setEngineLines([]);
      setEngineDepth(0);
      return;
    }
    engineRef.current.analyzePosition(
      currentState.fen,
      settings.depth,
      settings.multiPv
    );
  }, [currentState.fen, currentState.chess, settings.depth, settings.multiPv]);

  const handleMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      try {
        const chess = new Chess(currentState.fen);
        const m = chess.move({ from, to, promotion });
        if (!m) return false;
        setSanMoves((prev) => [...prev, m.san]);
        setFenInput(chess.fen());
        setFenError(null);
        return true;
      } catch {
        return false;
      }
    },
    [currentState.fen]
  );

  function loadFen(raw: string) {
    const trimmed = raw.trim();
    const check = validateFen(trimmed);
    if (!check.valid) {
      setFenError(check.error || 'Invalid FEN.');
      return;
    }
    setFenError(null);
    setStartFen(trimmed);
    setFenInput(trimmed);
    setSanMoves([]);
  }

  async function pasteFen() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) loadFen(text);
    } catch {
      setFenError('Clipboard blocked — paste FEN manually.');
    }
  }

  const topLine = freshLines[0];

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 p-2.5 flex flex-col gap-2.5 select-none">
      {/* Manual FEN Input Bar */}
      <div className="flex gap-1.5 items-center">
        <input
          value={fenInput}
          onChange={(e) => setFenInput(e.target.value)}
          placeholder="Paste or enter FEN…"
          className="flex-1 min-w-0 rounded-lg bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:outline-none px-2 py-1.5 font-mono text-[10px] text-slate-200"
        />
        <button
          onClick={() => loadFen(fenInput)}
          className="px-2 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[10px] cursor-pointer shrink-0"
        >
          Load
        </button>
        <button
          onClick={pasteFen}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
          title="Paste FEN from clipboard"
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
        </button>
      </div>

      {fenError && (
        <div className="rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1 text-[10px] text-rose-300">
          {fenError}
        </div>
      )}

      {/* Study Board */}
      <div className="w-full max-w-[310px] mx-auto">
        <BoardPanel
          fen={currentState.fen}
          orientation={orientation}
          lastMove={currentState.lastMove}
          engineLines={freshLines}
          settings={settings}
          interactive
          onMove={handleMove}
        />
      </div>

      {/* Quick Board Controls */}
      <div className="flex items-center justify-between text-[10px] px-0.5">
        <div className="flex items-center gap-1.5 font-mono text-slate-400">
          <span
            className={`w-2 h-2 rounded-full ${
              engineStatus === 'analyzing'
                ? 'bg-sky-400 animate-pulse'
                : engineStatus === 'ready'
                ? 'bg-emerald-400'
                : 'bg-amber-400 animate-pulse'
            }`}
          />
          <span>d{engineDepth}</span>
          {opening && (
            <span className="text-amber-300 truncate max-w-[120px]">
              {opening.eco}: {opening.name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setSanMoves((prev) => prev.slice(0, -1))}
            disabled={sanMoves.length === 0}
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 cursor-pointer"
            title="Undo move"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Flip board"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => loadFen(INITIAL_FEN)}
            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Reset position"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Candidate Lines (Best + Alternatives) */}
      <div className="space-y-1">
        {freshLines.map((line, idx) => (
          <button
            key={line.multipv}
            onClick={() =>
              handleMove(
                line.bestMoveUci.slice(0, 2),
                line.bestMoveUci.slice(2, 4),
                line.bestMoveUci[4]
              )
            }
            className={`w-full text-left rounded-lg px-2 py-1.5 border flex items-center gap-2 text-[11px] font-mono cursor-pointer transition-colors ${
              idx === 0
                ? 'bg-emerald-500/15 border-emerald-500/35 text-white'
                : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-600'
            }`}
          >
            <span className="font-bold min-w-[44px]">{formatEval(line.score)}</span>
            <span className="font-semibold text-emerald-300">{line.bestMoveSan}</span>
            <span className="text-slate-400 truncate text-[10px]">
              {line.pvSan.slice(1, 5).join(' ')}
            </span>
          </button>
        ))}
        {!topLine && (
          <div className="rounded-lg border border-dashed border-slate-700 py-2 text-center text-[10px] text-slate-400">
            {engineStatus === 'loading'
              ? 'Loading Stockfish 19…'
              : 'Analyzing position…'}
          </div>
        )}
      </div>

      {/* Concise AI Explanation */}
      {explanation && (
        <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-2 text-[10px] leading-relaxed text-slate-300 space-y-1">
          <div className="font-semibold text-emerald-300">{explanation.headline}</div>
          <div className="text-slate-400">{explanation.threat}</div>
        </div>
      )}
    </div>
  );
}
