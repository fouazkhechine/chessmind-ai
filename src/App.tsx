import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type {
  AppMode,
  EngineLine,
  EngineSettings,
  EngineStatus,
  GameReviewSummary,
  PlayConfig,
  SavedGame,
} from './types/chess';
import { getSharedEngine } from './engine/stockfishEngine';
import { recognizeOpening, getExplorerMoves } from './chess/openings';
import { explainBestMove } from './chess/explanations';
import { getMaterialDiff } from './chess/tactics';
import {
  buildPgn,
  computeFensFromMoves,
  parsePgnMoves,
} from './chess/pgnUtils';
import { runGameReview } from './chess/gameReviewer';
import {
  deleteSavedGame,
  loadSavedGames,
  loadSettings,
  saveGameToStorage,
  saveSettings,
} from './storage/persistence';
import { TopBar } from './components/TopBar';
import { EvalBar } from './components/EvalBar';
import { BoardPanel } from './components/BoardPanel';
import { AnalysisPanel } from './components/AnalysisPanel';
import { BottomBar } from './components/BottomBar';
import { GameReviewPanel } from './components/GameReviewPanel';
import { PlayPanel } from './components/PlayPanel';
import { CompareView } from './components/CompareView';
import { ImportExportModal } from './components/ImportExportModal';
import { SettingsDrawer } from './components/SettingsDrawer';

const INITIAL_FEN = new Chess().fen();

export default function App() {
  const engineRef = useRef(getSharedEngine());
  const reviewCancelRef = useRef<{ cancelled: boolean }>({ cancelled: false });

  // Mode & UI State
  const [mode, setMode] = useState<AppMode>('analyze');
  const [settings, setSettings] = useState<EngineSettings>(() => loadSettings());
  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [showImportExport, setShowImportExport] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [savedGames, setSavedGames] = useState<SavedGame[]>(() => loadSavedGames());
  const [previewArrow, setPreviewArrow] = useState<{
    from: string;
    to: string;
    color?: string;
  } | null>(null);

  // Game State
  const [startFen, setStartFen] = useState(INITIAL_FEN);
  const [sanMoves, setSanMoves] = useState<string[]>([]);
  const [headers, setHeaders] = useState<Record<string, string>>({});
  const [currentPly, setCurrentPly] = useState(0);

  // Engine Live Analysis State
  const [engineStatus, setEngineStatus] = useState<EngineStatus>('loading');
  const [engineError, setEngineError] = useState<string | null>(null);
  const [engineLines, setEngineLines] = useState<EngineLine[]>([]);
  const [engineLinesFen, setEngineLinesFen] = useState<string>('');
  const [engineDepth, setEngineDepth] = useState(0);

  // Play vs Stockfish State
  const [playConfig, setPlayConfig] = useState<PlayConfig>({
    userSide: 'w',
    skillLevel: 8,
    eloEstimate: 1520,
    moveTimeMs: 550,
  });
  const [isPlayingAi, setIsPlayingAi] = useState(false);
  const [isAiThinking, setIsAiThinking] = useState(false);

  // Game Review State
  const [review, setReview] = useState<GameReviewSummary | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState({ current: 0, total: 0 });

  // Derived FEN list & active position
  const fens = useMemo(
    () => computeFensFromMoves(startFen, sanMoves),
    [startFen, sanMoves]
  );
  const currentFen = fens[currentPly] ?? startFen;
  const activeSanHistory = useMemo(
    () => sanMoves.slice(0, currentPly),
    [sanMoves, currentPly]
  );

  // Only expose engineLines that strictly match currentFen (zero stale-frame mismatch)
  const freshEngineLines = useMemo(
    () => (engineLinesFen === currentFen ? engineLines : []),
    [engineLinesFen, engineLines, currentFen]
  );

  const currentChess = useMemo(() => {
    try {
      return new Chess(currentFen);
    } catch {
      return new Chess();
    }
  }, [currentFen]);

  // Last move highlight squares
  const lastMove = useMemo(() => {
    if (currentPly === 0 || currentPly > fens.length - 1) return null;
    try {
      const prev = new Chess(fens[currentPly - 1]);
      const m = prev.move(sanMoves[currentPly - 1]);
      return m ? { from: m.from, to: m.to } : null;
    } catch {
      return null;
    }
  }, [fens, sanMoves, currentPly]);

  // Opening Recognition & Explorer
  const opening = useMemo(
    () => recognizeOpening(activeSanHistory),
    [activeSanHistory]
  );
  const explorerMoves = useMemo(
    () => getExplorerMoves(currentFen, activeSanHistory),
    [currentFen, activeSanHistory]
  );

  // AI Explanation strictly grounded in Stockfish output for the current position
  const explanation = useMemo(
    () => explainBestMove(currentFen, freshEngineLines),
    [currentFen, freshEngineLines]
  );

  // Material balance
  const materialDiff = useMemo(() => getMaterialDiff(currentFen), [currentFen]);

  // Game over text
  const gameOverText = useMemo(() => {
    if (currentChess.isCheckmate()) {
      return currentChess.turn() === 'w'
        ? 'Checkmate — Black wins!'
        : 'Checkmate — White wins!';
    }
    if (currentChess.isStalemate()) return 'Draw by stalemate.';
    if (currentChess.isThreefoldRepetition()) return 'Draw by threefold repetition.';
    if (currentChess.isInsufficientMaterial()) return 'Draw by insufficient material.';
    if (currentChess.isDraw()) return 'Draw.';
    return null;
  }, [currentChess]);

  // Current PGN export string
  const currentPgn = useMemo(
    () => buildPgn(startFen, sanMoves, headers),
    [startFen, sanMoves, headers]
  );

  // Active evaluation score (prefer live engine, fall back to review eval)
  const activeEvalScore = useMemo(() => {
    if (freshEngineLines[0]?.score) return freshEngineLines[0].score;
    if (review) {
      if (currentPly === 0 && review.moves[0]) return review.moves[0].evalBefore;
      if (currentPly > 0 && review.moves[currentPly - 1]) {
        return review.moves[currentPly - 1].evalAfter;
      }
    }
    return null;
  }, [freshEngineLines, review, currentPly]);

  // Subscribe to Stockfish status & analysis updates
  useEffect(() => {
    const engine = engineRef.current;
    const unsubStatus = engine.onStatusChange((status, error) => {
      setEngineStatus(status);
      if (error) setEngineError(error);
      else if (status === 'ready') setEngineError(null);
    });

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

  // Keep a ref to currentFen so async engine messages ignore stale positions
  const currentFenRef = useRef(currentFen);
  currentFenRef.current = currentFen;

  // Trigger live Stockfish analysis when position/settings/mode change
  useEffect(() => {
    if (mode !== 'analyze' || !settings.autoAnalyze || isReviewing) return;
    if (currentChess.isGameOver()) {
      setEngineLines([]);
      setEngineDepth(0);
      return;
    }
    setEngineLines([]);
    setEngineDepth(0);
    engineRef.current.analyzePosition(currentFen, settings.depth, settings.multiPv);
  }, [currentFen, settings.depth, settings.multiPv, settings.autoAnalyze, mode, isReviewing, currentChess]);

  // Stop background analysis when switching away from Analyze mode
  useEffect(() => {
    if (mode !== 'analyze' && !isReviewing && !isAiThinking) {
      engineRef.current.stop();
    }
  }, [mode, isReviewing, isAiThinking]);

  // Save settings changes
  const updateSettings = useCallback((partial: Partial<EngineSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      saveSettings(next);
      return next;
    });
  }, []);

  // Apply a legal move at currentPly (branching off future moves if stepping back)
  const applyMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      try {
        const chess = new Chess(currentFen);
        const move = chess.move({ from, to, promotion });
        if (!move) return false;

        setSanMoves((prev) => [...prev.slice(0, currentPly), move.san]);
        setCurrentPly((prev) => prev + 1);
        setReview(null); // Reset stale review since line changed
        setPreviewArrow(null);
        return true;
      } catch {
        return false;
      }
    },
    [currentFen, currentPly]
  );

  // Trigger Stockfish AI move when playing vs AI
  useEffect(() => {
    if (mode !== 'play' || !isPlayingAi || gameOverText) return;
    if (currentChess.turn() === playConfig.userSide) return;

    let cancelled = false;
    setIsAiThinking(true);
    const timeout = setTimeout(async () => {
      const bestUci = await engineRef.current.getBestMoveForPlay(
        currentFen,
        playConfig.skillLevel,
        playConfig.moveTimeMs
      );
      if (cancelled) return;
      setIsAiThinking(false);
      if (bestUci && bestUci.length >= 4) {
        const from = bestUci.slice(0, 2);
        const to = bestUci.slice(2, 4);
        const promo = bestUci.length > 4 ? bestUci[4] : undefined;
        applyMove(from, to, promo);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [
    mode,
    isPlayingAi,
    currentFen,
    currentChess,
    playConfig.userSide,
    playConfig.skillLevel,
    playConfig.moveTimeMs,
    gameOverText,
    applyMove,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === 'ArrowLeft') {
        setCurrentPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        setCurrentPly((p) => Math.min(sanMoves.length, p + 1));
      } else if (e.key.toLowerCase() === 'f') {
        setOrientation((o) => (o === 'white' ? 'black' : 'white'));
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [sanMoves.length]);

  // Handlers
  function handlePlaySuggestedMove(uci: string) {
    if (!uci || uci.length < 4) return;
    applyMove(uci.slice(0, 2), uci.slice(2, 4), uci[4]);
  }

  function handleExplorerMoveClick(san: string) {
    try {
      const chess = new Chess(currentFen);
      const m = chess.move(san);
      if (m) applyMove(m.from, m.to, m.promotion);
    } catch {
      // Ignore invalid move
    }
  }

  function handleNewGame() {
    reviewCancelRef.current.cancelled = true;
    engineRef.current.stop();
    setIsReviewing(false);
    setIsPlayingAi(false);
    setIsAiThinking(false);
    setStartFen(INITIAL_FEN);
    setSanMoves([]);
    setHeaders({});
    setCurrentPly(0);
    setReview(null);
    setEngineLines([]);
    setEngineDepth(0);
  }

  function handleStartPlay() {
    handleNewGame();
    setOrientation(playConfig.userSide === 'w' ? 'white' : 'black');
    setIsPlayingAi(true);
    setMode('play');
  }

  function handleImportFen(fen: string) {
    reviewCancelRef.current.cancelled = true;
    setIsReviewing(false);
    setIsPlayingAi(false);
    setStartFen(fen);
    setSanMoves([]);
    setHeaders({});
    setCurrentPly(0);
    setReview(null);
    setEngineLines([]);
    setMode('analyze');
  }

  function handleImportPgn(pgn: string) {
    const res = parsePgnMoves(pgn);
    if (!res.valid) return;
    reviewCancelRef.current.cancelled = true;
    setIsReviewing(false);
    setIsPlayingAi(false);
    setStartFen(res.startFen);
    setSanMoves(res.sanMoves);
    setHeaders(res.headers);
    setCurrentPly(0);
    setReview(null);
    setEngineLines([]);
    setMode('analyze');
  }

  function handleSaveCurrentGame(title: string) {
    const game: SavedGame = {
      id: `${Date.now()}`,
      title,
      pgn: currentPgn,
      fen: currentFen,
      updatedAt: Date.now(),
      openingName: opening?.name,
    };
    setSavedGames(saveGameToStorage(game));
  }

  function handleLoadSavedGame(game: SavedGame) {
    if (game.pgn.trim()) {
      handleImportPgn(game.pgn);
    } else {
      handleImportFen(game.fen);
    }
  }

  function handleDeleteSavedGame(id: string) {
    setSavedGames(deleteSavedGame(id));
  }

  async function handleStartReview() {
    if (sanMoves.length === 0) return;
    reviewCancelRef.current = { cancelled: false };
    setIsReviewing(true);
    setReviewProgress({ current: 0, total: sanMoves.length + 1 });

    const summary = await runGameReview({
      engine: engineRef.current,
      startFen,
      sanMoves,
      depth: 9,
      signal: reviewCancelRef.current,
      onProgress: (current, total) => setReviewProgress({ current, total }),
    });

    setIsReviewing(false);
    if (summary) {
      setReview(summary);
    }
  }

  function handleCancelReview() {
    reviewCancelRef.current.cancelled = true;
    engineRef.current.stop();
    setIsReviewing(false);
  }

  const boardInteractive =
    mode === 'play'
      ? isPlayingAi && !isAiThinking && !gameOverText && currentChess.turn() === playConfig.userSide
      : !isReviewing;

  const isAnalyzing = engineStatus === 'analyzing' && mode === 'analyze';

  return (
    <div className="min-h-screen flex flex-col bg-[#0b0f19] text-slate-100">
      <TopBar
        mode={mode}
        onModeChange={(next) => {
          setMode(next);
          if (next !== 'play') setIsPlayingAi(false);
        }}
        engineStatus={engineStatus}
        engineError={engineError}
        engineDepth={engineDepth}
        onOpenImportExport={() => setShowImportExport(true)}
        onNewGame={handleNewGame}
        onToggleSettings={() => setShowSettings((s) => !s)}
        showSettings={showSettings}
      />

      {/* Engine Error Banner */}
      {engineError && (
        <div className="max-w-[1600px] w-full mx-auto px-4 pt-3">
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 px-4 py-2.5 text-xs text-rose-200">
            <strong>Stockfish Engine Error:</strong> {engineError}. Check that{' '}
            <code className="font-mono">/stockfish/stockfish-19-lite-single.js</code> and{' '}
            <code className="font-mono">.wasm</code> are served properly.
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {mode === 'compare' ? (
          <CompareView currentFen={currentFen} />
        ) : (
          <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start">
            {/* Left / Center Column: Board + Bottom History */}
            <div className="space-y-3 min-w-0">
              {/* Player / Turn Status Strip */}
              <div className="flex items-center justify-between px-1 text-xs">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2.5 h-2.5 rounded-full border ${
                      currentChess.turn() === 'w'
                        ? 'bg-slate-100 border-slate-400'
                        : 'bg-slate-900 border-slate-500'
                    }`}
                  />
                  <span className="font-medium text-slate-200">
                    {gameOverText
                      ? gameOverText
                      : `${currentChess.turn() === 'w' ? 'White' : 'Black'} to move`}
                  </span>
                  {opening && (
                    <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/25 text-amber-300 text-[10px] font-medium truncate max-w-[260px]">
                      {opening.eco}: {opening.name}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
                  <span>
                    Mat:{' '}
                    <strong
                      className={
                        materialDiff > 0
                          ? 'text-slate-100'
                          : materialDiff < 0
                          ? 'text-rose-300'
                          : 'text-slate-400'
                      }
                    >
                      {materialDiff > 0 ? `+${materialDiff}` : materialDiff}
                    </strong>
                  </span>
                  <span>Move {currentChess.moveNumber()}</span>
                </div>
              </div>

              {/* Eval Bar + Chessboard */}
              <div className="flex gap-2.5 items-stretch max-w-[540px] mx-auto w-full">
                <EvalBar score={activeEvalScore} orientation={orientation} />
                <div className="flex-1 min-w-0">
                  <BoardPanel
                    fen={currentFen}
                    orientation={orientation}
                    lastMove={lastMove}
                    engineLines={mode === 'play' ? [] : freshEngineLines}
                    settings={settings}
                    interactive={boardInteractive}
                    onMove={applyMove}
                    previewArrow={previewArrow}
                  />
                </div>
              </div>

              {/* Bottom Move History & Eval Graph */}
              <div className="max-w-[540px] mx-auto w-full">
                <BottomBar
                  sanMoves={sanMoves}
                  currentPly={currentPly}
                  analyzedMoves={review?.moves ?? []}
                  onGoToPly={(ply) => {
                    setCurrentPly(ply);
                    setPreviewArrow(null);
                  }}
                  onFlipBoard={() =>
                    setOrientation((o) => (o === 'white' ? 'black' : 'white'))
                  }
                  onCopyPgn={() => navigator.clipboard.writeText(currentPgn)}
                  onCopyFen={() => navigator.clipboard.writeText(currentFen)}
                />
              </div>
            </div>

            {/* Right Panel: Mode-specific sidebar */}
            <aside className="lg:sticky lg:top-[72px] lg:h-[calc(100vh-92px)] min-h-[480px]">
              {mode === 'analyze' && (
                <AnalysisPanel
                  engineStatus={engineStatus}
                  engineDepth={engineDepth}
                  lines={freshEngineLines}
                  explanation={explanation}
                  opening={opening}
                  explorerMoves={explorerMoves}
                  settings={settings}
                  isAnalyzing={isAnalyzing}
                  onStartAnalyze={() =>
                    engineRef.current.analyzePosition(
                      currentFen,
                      settings.depth,
                      settings.multiPv
                    )
                  }
                  onStopAnalyze={() => engineRef.current.stop()}
                  onPlaySuggestedMove={handlePlaySuggestedMove}
                  onHoverMove={setPreviewArrow}
                  onExplorerMoveClick={handleExplorerMoveClick}
                  onUpdateSettings={updateSettings}
                />
              )}

              {mode === 'review' && (
                <GameReviewPanel
                  review={review}
                  isReviewing={isReviewing}
                  progress={reviewProgress}
                  hasMoves={sanMoves.length > 0}
                  currentPly={currentPly}
                  onStartReview={handleStartReview}
                  onCancelReview={handleCancelReview}
                  onSelectPly={(ply) => setCurrentPly(ply)}
                />
              )}

              {mode === 'play' && (
                <PlayPanel
                  config={playConfig}
                  isPlaying={isPlayingAi}
                  isEngineThinking={isAiThinking}
                  turn={currentChess.turn()}
                  gameOverText={gameOverText}
                  onChangeConfig={(partial) =>
                    setPlayConfig((prev) => ({ ...prev, ...partial }))
                  }
                  onStartPlay={handleStartPlay}
                  onResetPlay={handleStartPlay}
                />
              )}
            </aside>
          </div>
        )}
      </main>

      <ImportExportModal
        open={showImportExport}
        currentFen={currentFen}
        currentPgn={currentPgn}
        savedGames={savedGames}
        onClose={() => setShowImportExport(false)}
        onImportFen={handleImportFen}
        onImportPgn={handleImportPgn}
        onSaveCurrentGame={handleSaveCurrentGame}
        onLoadSavedGame={handleLoadSavedGame}
        onDeleteSavedGame={handleDeleteSavedGame}
      />

      <SettingsDrawer
        open={showSettings}
        currentFen={currentFen}
        settings={settings}
        onUpdate={updateSettings}
        onClose={() => setShowSettings(false)}
      />
    </div>
  );
}
