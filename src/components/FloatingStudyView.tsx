import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Camera, ClipboardPaste, FlipVertical2, ImagePlus, RotateCcw, Undo2 } from 'lucide-react';
import type { EngineLine, EngineSettings, EngineStatus } from '../types/chess';
import { getSharedEngine } from '../engine/stockfishEngine';
import { formatEval } from '../engine/scoreUtils';
import { explainBestMove } from '../chess/explanations';
import { recognizeOpening } from '../chess/openings';
import { validateFen } from '../chess/pgnUtils';
import { loadSettings } from '../storage/persistence';
import { BoardPanel } from './BoardPanel';
import { EvalBar } from './EvalBar';
import {
  castlingForPlacement,
  recognizeBoardImage,
  rotatePlacement,
  type BoardRecognitionResult,
  type PieceColor,
} from '../chess/boardImageRecognition';
import { getPieceTemplates } from '../chess/pieceTemplates';

/**
 * Bridge injected by the Android floating-bubble WebView, where a plain
 * <input type="file"> cannot open a picker. It only launches the system
 * image picker for a file the user chooses — it never captures the screen.
 */
interface ChessMindImportBridge {
  openImagePicker(): void;
  openTrainingCapture(): void;
}

declare global {
  interface Window {
    ChessMindImport?: ChessMindImportBridge;
    __chessmindImportedImage?: (dataUrl: string) => void;
    __chessmindImportCancelled?: () => void;
  }
}

interface ImportedBoard {
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  result: BoardRecognitionResult;
  whiteAtBottom: boolean;
}

const CORRECTION_PIECES = ['K', 'Q', 'R', 'B', 'N', 'P', 'k', 'q', 'r', 'b', 'n', 'p'] as const;
const PIECE_GLYPHS: Record<string, string> = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};

function placementGrid(placement: string): (string | null)[][] {
  return placement.split('/').map((row) => {
    const cells: (string | null)[] = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) cells.push(null);
      else cells.push(ch);
    }
    return cells;
  });
}

function gridPlacement(grid: (string | null)[][]): string {
  return grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) empty++;
        else {
          if (empty) out += String(empty);
          empty = 0;
          out += cell;
        }
      }
      if (empty) out += String(empty);
      return out || '8';
    })
    .join('/');
}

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

  // Imported board image (screenshot/photo the user picks; never captured)
  const [sideToMove, setSideToMove] = useState<PieceColor>('w');
  const [imported, setImported] = useState<ImportedBoard | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [correctingSquare, setCorrectingSquare] = useState<string | null>(null);
  const [trainingAttested, setTrainingAttested] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const sideToMoveRef = useRef(sideToMove);
  useEffect(() => {
    sideToMoveRef.current = sideToMove;
  }, [sideToMove]);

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
    setImported(null);
    setImportStatus(null);
    setCorrectingSquare(null);
  }

  async function pasteFen() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) loadFen(text);
    } catch {
      setFenError('Clipboard blocked — paste FEN manually.');
    }
  }

  const applyRecognized = useCallback(
    (placement: string, turn: PieceColor, note?: string): boolean => {
      const fen = `${placement} ${turn} ${castlingForPlacement(placement)} - 0 1`;
      const check = validateFen(fen);
      if (!check.valid) {
        // The side not to move cannot be in check; if the chosen turn makes
        // the position illegal, the other side is almost certainly to move.
        const other: PieceColor = turn === 'w' ? 'b' : 'w';
        const retry = `${placement} ${other} ${castlingForPlacement(placement)} - 0 1`;
        if (validateFen(retry).valid) {
          setSideToMove(other);
          setFenError(null);
          setStartFen(retry);
          setFenInput(retry);
          setSanMoves([]);
          setImportStatus(
            `${note ? `${note} ` : ''}Side to move switched to ${other === 'w' ? 'White' : 'Black'} (the other turn is illegal here).`
          );
          return true;
        }
        setFenError(
          `Detected position is not legal (${check.error || 'invalid FEN'}). Correct the flagged squares or edit the FEN.`
        );
        return false;
      }
      setFenError(null);
      setStartFen(fen);
      setFenInput(fen);
      setSanMoves([]);
      if (note) setImportStatus(note);
      return true;
    },
    []
  );

  const recognizeImageUrl = useCallback(
    async (imageUrl: string) => {
      setImportStatus('Detecting board…');
      setCorrectingSquare(null);
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Could not read that image.'));
          img.src = imageUrl;
        });
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas is not available.');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const templates = await getPieceTemplates();
        // Let the status paint before the synchronous recognition runs.
        await new Promise((resolve) => setTimeout(resolve, 30));
        const result = recognizeBoardImage(
          { data: pixels.data, width: pixels.width, height: pixels.height },
          templates,
          sideToMoveRef.current
        );
        if (!result) {
          setImported(null);
          setImportStatus(
            'No chessboard found in that image. Try a straight-on screenshot where the whole board is visible.'
          );
          return;
        }
        // Board rectangle is in canvas coordinates; map to natural pixels
        // so the preview overlay aligns with the imported image.
        const mapped: BoardRecognitionResult = {
          ...result,
          board: {
            x: result.board.x / scale,
            y: result.board.y / scale,
            size: result.board.size / scale,
          },
        };
        setImported({
          imageUrl,
          imageWidth: img.naturalWidth,
          imageHeight: img.naturalHeight,
          result: mapped,
          whiteAtBottom: result.whiteAtBottom,
        });
        setOrientation(result.whiteAtBottom ? 'white' : 'black');
        const pct = Math.round(result.confidence * 100);
        applyRecognized(
          result.placement,
          sideToMoveRef.current,
          `Board detected · ${pct}% confidence${
            result.uncertainSquares.length
              ? ` · check ${result.uncertainSquares.join(', ')}`
              : ''
          }`
        );
      } catch (err) {
        setImportStatus(err instanceof Error ? err.message : 'Image import failed.');
      }
    },
    [applyRecognized]
  );

  // Android floating bubble: the native side delivers the picked image here.
  useEffect(() => {
    window.__chessmindImportedImage = (dataUrl: string) => {
      setTrainingAttested(false);
      void recognizeImageUrl(dataUrl);
    };
    window.__chessmindImportCancelled = () => {
      setTrainingAttested(false);
      setImportStatus(null);
    };
    return () => {
      delete window.__chessmindImportedImage;
      delete window.__chessmindImportCancelled;
    };
  }, [recognizeImageUrl]);

  function importBoardImage() {
    if (window.ChessMindImport) {
      setImportStatus('Choose a board screenshot or photo…');
      window.ChessMindImport.openImagePicker();
    } else {
      fileInputRef.current?.click();
    }
  }

  function captureTrainingBoard() {
    if (!trainingAttested || !window.ChessMindImport?.openTrainingCapture) return;
    setImportStatus('Capturing one training frame…');
    window.ChessMindImport.openTrainingCapture();
  }

  function handleImageFile(file: File | undefined | null) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setImportStatus('That file is not an image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') void recognizeImageUrl(reader.result);
    };
    reader.onerror = () => setImportStatus('Could not read that image.');
    reader.readAsDataURL(file);
  }

  function changeSideToMove(turn: PieceColor) {
    setSideToMove(turn);
    if (imported && sanMoves.length === 0) {
      applyRecognized(startFen.split(' ')[0], turn);
    }
  }

  function flipImportedPosition() {
    if (!imported || sanMoves.length > 0) return;
    const placement = rotatePlacement(startFen.split(' ')[0]);
    setImported({ ...imported, whiteAtBottom: !imported.whiteAtBottom });
    setOrientation((o) => (o === 'white' ? 'black' : 'white'));
    applyRecognized(placement, sideToMove, 'Position flipped 180°.');
  }

  function correctSquare(square: string, piece: string | null) {
    if (sanMoves.length > 0) return;
    const grid = placementGrid(startFen.split(' ')[0]);
    const col = 'abcdefgh'.indexOf(square[0]);
    const row = 8 - Number(square[1]);
    grid[row][col] = piece;
    setCorrectingSquare(null);
    if (imported) {
      setImported({
        ...imported,
        result: {
          ...imported.result,
          uncertainSquares: imported.result.uncertainSquares.filter((sq) => sq !== square),
        },
      });
    }
    applyRecognized(gridPlacement(grid), sideToMove, `Corrected ${square}.`);
  }

  const topLine = freshLines[0];

  // Best-move arrow coordinates on the imported image itself.
  const importedArrow = (() => {
    if (!imported || !topLine?.bestMoveUci || topLine.bestMoveUci.length < 4) return null;
    const { board } = imported.result;
    const cell = board.size / 8;
    const centre = (square: string) => {
      const file = 'abcdefgh'.indexOf(square[0]);
      const rank = Number(square[1]);
      const col = imported.whiteAtBottom ? file : 7 - file;
      const row = imported.whiteAtBottom ? 8 - rank : rank - 1;
      return { x: board.x + (col + 0.5) * cell, y: board.y + (row + 0.5) * cell };
    };
    return {
      from: centre(topLine.bestMoveUci.slice(0, 2)),
      to: centre(topLine.bestMoveUci.slice(2, 4)),
      cell,
    };
  })();

  return (
    <div
      className="min-h-screen bg-[#0b0f19] text-slate-100 p-2.5 flex flex-col gap-2.5 select-none"
      onPaste={(e) => {
        const file = Array.from(e.clipboardData.files).find((f) =>
          f.type.startsWith('image/')
        );
        if (file) handleImageFile(file);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        handleImageFile(e.dataTransfer.files[0]);
      }}
    >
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

      {/* Import a board screenshot/photo the user chooses (no screen capture) */}
      <div className="flex gap-1.5 items-center">
        <button
          onClick={importBoardImage}
          className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-[10px] cursor-pointer"
        >
          <ImagePlus className="w-3.5 h-3.5" />
          Import board image
        </button>
        <div className="flex rounded-lg overflow-hidden border border-slate-700 shrink-0">
          {(['w', 'b'] as const).map((turn) => (
            <button
              key={turn}
              onClick={() => changeSideToMove(turn)}
              className={`px-2 py-1.5 text-[10px] font-semibold cursor-pointer ${
                sideToMove === turn
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-slate-900 text-slate-400'
              }`}
              title={`${turn === 'w' ? 'White' : 'Black'} to move`}
            >
              {turn === 'w' ? 'White' : 'Black'} to move
            </button>
          ))}
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            handleImageFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      {/* Live training snapshot: one deliberate frame, analysed and drawn
          in this study view. No continuous capture or tracking. */}
      <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-2.5 py-1.5 space-y-1.5">
        <label className="flex items-start gap-1.5 text-[10px] text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={trainingAttested}
            onChange={(e) => setTrainingAttested(e.target.checked)}
            className="mt-0.5 accent-emerald-500"
          />
          <span>
            This is an authorized training/analysis session — not a live game.
            Capture grabs one frame; the position, best-move arrow and eval are
            drawn here in the study view.
          </span>
        </label>
        <button
          onClick={captureTrainingBoard}
          disabled={!trainingAttested}
          className="w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-[10px] cursor-pointer disabled:cursor-not-allowed"
        >
          <Camera className="w-3.5 h-3.5" />
          Capture training board
        </button>
      </div>

      {importStatus && (
        <div className="rounded-lg bg-slate-900/80 border border-slate-800 px-2.5 py-1.5 text-[10px] text-slate-300 space-y-1">
          <div>{importStatus}</div>
          {imported?.result.warnings.map((warning) => (
            <div key={warning} className="text-amber-300">
              {warning}
            </div>
          ))}
          {imported && sanMoves.length === 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {imported.result.uncertainSquares.map((square) => (
                <button
                  key={square}
                  onClick={() =>
                    setCorrectingSquare(correctingSquare === square ? null : square)
                  }
                  className={`px-1.5 py-0.5 rounded font-mono cursor-pointer ${
                    correctingSquare === square
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-amber-500/20 text-amber-200 hover:bg-amber-500/35'
                  }`}
                  title={`Correct the piece on ${square}`}
                >
                  {square}?
                </button>
              ))}
              <button
                onClick={flipImportedPosition}
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                title="Rotate the detected position 180 degrees"
              >
                Flip position
              </button>
            </div>
          )}
          {correctingSquare && sanMoves.length === 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-slate-400">{correctingSquare} is:</span>
              {CORRECTION_PIECES.map((piece) => (
                <button
                  key={piece}
                  onClick={() => correctSquare(correctingSquare, piece)}
                  className="w-6 h-6 rounded bg-slate-800 hover:bg-emerald-600/40 text-sm leading-none cursor-pointer"
                  title={piece}
                >
                  {PIECE_GLYPHS[piece]}
                </button>
              ))}
              <button
                onClick={() => correctSquare(correctingSquare, null)}
                className="px-1.5 h-6 rounded bg-slate-800 hover:bg-rose-600/40 text-[10px] cursor-pointer"
              >
                Empty
              </button>
            </div>
          )}
        </div>
      )}

      {/* Imported image with the best-move arrow and evaluation drawn on it */}
      {imported && (
        <div className="relative w-full max-w-[310px] mx-auto rounded-xl overflow-hidden ring-1 ring-slate-700/70">
          <img
            src={imported.imageUrl}
            alt="Imported chessboard"
            className="w-full h-auto max-h-[220px] object-contain bg-slate-950"
          />
          <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox={`0 0 ${imported.imageWidth} ${imported.imageHeight}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <rect
              x={imported.result.board.x}
              y={imported.result.board.y}
              width={imported.result.board.size}
              height={imported.result.board.size}
              fill="none"
              stroke="rgba(52,211,153,0.85)"
              strokeWidth={Math.max(2, imported.result.board.size / 160)}
            />
            {importedArrow && (
              <>
                <defs>
                  <marker
                    id="imported-best-move"
                    markerWidth="4"
                    markerHeight="4"
                    refX="2.6"
                    refY="2"
                    orient="auto"
                  >
                    <path d="M0,0 L4,2 L0,4 z" fill="rgba(16,185,129,0.95)" />
                  </marker>
                </defs>
                <line
                  x1={importedArrow.from.x}
                  y1={importedArrow.from.y}
                  x2={importedArrow.to.x}
                  y2={importedArrow.to.y}
                  stroke="rgba(16,185,129,0.9)"
                  strokeWidth={importedArrow.cell * 0.16}
                  strokeLinecap="round"
                  markerEnd="url(#imported-best-move)"
                />
              </>
            )}
          </svg>
          {topLine && (
            <div className="absolute top-1.5 right-1.5 rounded-md bg-slate-950/85 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              {formatEval(topLine.score)} · {topLine.bestMoveSan}
            </div>
          )}
        </div>
      )}

      {/* Study Board */}
      <div className="w-full max-w-[340px] mx-auto flex gap-1.5 items-stretch">
        <EvalBar score={topLine?.score ?? null} orientation={orientation} />
        <div className="flex-1 min-w-0">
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
