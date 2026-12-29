import { Chess } from 'chess.js';
import type { EngineLine, EngineStatus, EvalScore, Side } from '../types/chess';
import { evalToWinProbWhite, normalizeScoreToWhite } from './scoreUtils';

const STOCKFISH_WORKER_PATH = '/stockfish/stockfish-19-lite-single.js';

export interface AnalysisUpdate {
  fen: string;
  depth: number;
  lines: EngineLine[];
  bestMoveUci: string | null;
  done: boolean;
}

type StatusListener = (status: EngineStatus, error?: string) => void;
type UpdateListener = (update: AnalysisUpdate) => void;

function convertPvUciToSan(fen: string, pvUci: string[]): string[] {
  try {
    const chess = new Chess(fen);
    const sanList: string[] = [];
    for (const uci of pvUci) {
      if (uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length > 4 ? uci[4] : undefined;
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sanList.push(move.san);
    }
    return sanList;
  } catch {
    return pvUci;
  }
}

function parseInfoLine(
  raw: string,
  fen: string,
  turn: Side
): EngineLine | null {
  if (!raw.startsWith('info ')) return null;
  if (!raw.includes(' pv ')) return null;
  if (raw.includes('upperbound') || raw.includes('lowerbound')) return null;

  const depthMatch = raw.match(/\bdepth\s+(\d+)/);
  const multipvMatch = raw.match(/\bmultipv\s+(\d+)/);
  const nodesMatch = raw.match(/\bnodes\s+(\d+)/);
  const npsMatch = raw.match(/\bnps\s+(\d+)/);
  const timeMatch = raw.match(/\btime\s+(\d+)/);
  const cpMatch = raw.match(/\bscore\s+cp\s+(-?\d+)/);
  const mateMatch = raw.match(/\bscore\s+mate\s+(-?\d+)/);
  const pvMatch = raw.match(/\bpv\s+(.+)$/);

  if (!depthMatch || !pvMatch || (!cpMatch && !mateMatch)) return null;

  const depth = Number(depthMatch[1]);
  const multipv = multipvMatch ? Number(multipvMatch[1]) : 1;
  const nodes = nodesMatch ? Number(nodesMatch[1]) : 0;
  const nps = npsMatch ? Number(npsMatch[1]) : 0;
  const time = timeMatch ? Number(timeMatch[1]) : 0;

  const rawScore: EvalScore = {
    cp: cpMatch ? Number(cpMatch[1]) : null,
    mate: mateMatch ? Number(mateMatch[1]) : null,
  };
  const score = normalizeScoreToWhite(rawScore, turn);
  const pvUci = pvMatch[1].trim().split(/\s+/).filter(Boolean);
  if (pvUci.length === 0) return null;

  const pvSan = convertPvUciToSan(fen, pvUci);

  return {
    multipv,
    depth,
    nodes,
    nps,
    time,
    score,
    pvUci,
    pvSan,
    bestMoveUci: pvUci[0],
    bestMoveSan: pvSan[0] ?? pvUci[0],
    winProbWhite: evalToWinProbWhite(score),
  };
}

/**
 * Decoupled Stockfish 19 WebAssembly engine running in a dedicated Web Worker.
 * Works completely client-side with zero backend or special COOP/COEP headers.
 */
export class StockfishEngine {
  private worker: Worker | null = null;
  private status: EngineStatus = 'loading';
  private isReady = false;
  private readyPromise: Promise<void> | null = null;
  private resolveReady: (() => void) | null = null;

  private activeFen = '';
  private activeTurn: Side = 'w';
  private activeMultiPv = 3;
  private activeLines: Map<number, EngineLine> = new Map();
  private activeMaxDepth = 0;

  private statusListeners: Set<StatusListener> = new Set();
  private updateListeners: Set<UpdateListener> = new Set();

  // For sequential one-shot requests (game review / play vs AI / compare)
  private pendingBestMoveResolver: ((res: {
    bestMoveUci: string | null;
    lines: EngineLine[];
  }) => void) | null = null;
  private isOneShotActive = false;

  // Throttle live UI updates to avoid excessive re-renders
  private lastEmitTime = 0;

  constructor() {
    this.init();
  }

  public init(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    this.setStatus('loading');

    this.readyPromise = new Promise<void>((resolve, reject) => {
      this.resolveReady = resolve;
      try {
        const worker = new Worker(STOCKFISH_WORKER_PATH);
        this.worker = worker;

        worker.onmessage = (event: MessageEvent<string>) => {
          const line = typeof event.data === 'string' ? event.data.trim() : '';
          if (line) this.handleMessage(line);
        };

        worker.onerror = (err) => {
          const msg = err.message || 'Failed to load Stockfish WebAssembly worker.';
          this.setStatus('error', msg);
          reject(new Error(msg));
        };

        this.send('uci');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Web Worker initialization failed.';
        this.setStatus('error', msg);
        reject(new Error(msg));
      }
    });

    return this.readyPromise;
  }

  private setStatus(status: EngineStatus, error?: string): void {
    this.status = status;
    for (const listener of this.statusListeners) {
      listener(status, error);
    }
  }

  public getStatus(): EngineStatus {
    return this.status;
  }

  public onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  public onAnalysisUpdate(listener: UpdateListener): () => void {
    this.updateListeners.add(listener);
    return () => this.updateListeners.delete(listener);
  }

  private send(command: string): void {
    this.worker?.postMessage(command);
  }

  private handleMessage(message: string): void {
    if (message === 'uciok') {
      this.send('setoption name Threads value 1');
      this.send('setoption name Hash value 32');
      this.send('setoption name MultiPV value 3');
      this.send('isready');
      return;
    }

    if (message === 'readyok') {
      if (!this.isReady) {
        this.isReady = true;
        this.setStatus('ready');
        this.resolveReady?.();
      }
      return;
    }

    if (message.startsWith('info ')) {
      if (!this.activeFen) return;
      const parsed = parseInfoLine(message, this.activeFen, this.activeTurn);
      if (!parsed) return;

      const prev = this.activeLines.get(parsed.multipv);
      if (!prev || parsed.depth >= prev.depth) {
        this.activeLines.set(parsed.multipv, parsed);
      }
      if (parsed.depth > this.activeMaxDepth) {
        this.activeMaxDepth = parsed.depth;
      }

      if (!this.isOneShotActive) {
        const now = performance.now();
        if (now - this.lastEmitTime >= 80) {
          this.lastEmitTime = now;
          this.emitUpdate(null, false);
        }
      }
      return;
    }

    if (message.startsWith('bestmove ')) {
      const parts = message.split(/\s+/);
      const bestMoveUci = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
      const sortedLines = this.getSortedLines();

      if (this.isOneShotActive && this.pendingBestMoveResolver) {
        const resolver = this.pendingBestMoveResolver;
        this.pendingBestMoveResolver = null;
        this.isOneShotActive = false;
        this.setStatus('ready');
        resolver({ bestMoveUci, lines: sortedLines });
      } else {
        this.emitUpdate(bestMoveUci, true);
        this.setStatus('ready');
      }
    }
  }

  private getSortedLines(): EngineLine[] {
    return Array.from(this.activeLines.values())
      .sort((a, b) => a.multipv - b.multipv)
      .slice(0, this.activeMultiPv);
  }

  private emitUpdate(bestMoveUci: string | null, done: boolean): void {
    const lines = this.getSortedLines();
    const update: AnalysisUpdate = {
      fen: this.activeFen,
      depth: this.activeMaxDepth,
      lines,
      bestMoveUci: bestMoveUci ?? lines[0]?.bestMoveUci ?? null,
      done,
    };
    for (const listener of this.updateListeners) {
      listener(update);
    }
  }

  /** Start continuous MultiPV analysis on the given FEN. */
  public async analyzePosition(
    fen: string,
    depth = 14,
    multiPv = 3
  ): Promise<void> {
    await this.init();
    this.stop();

    let turn: Side = 'w';
    try {
      const chess = new Chess(fen);
      turn = chess.turn();
      if (chess.isGameOver()) {
        this.activeFen = fen;
        this.activeLines.clear();
        this.activeMaxDepth = 0;
        this.emitUpdate(null, true);
        return;
      }
    } catch {
      return;
    }

    this.activeFen = fen;
    this.activeTurn = turn;
    this.activeMultiPv = Math.max(1, Math.min(5, multiPv));
    this.activeLines.clear();
    this.activeMaxDepth = 0;
    this.isOneShotActive = false;
    this.lastEmitTime = 0;

    this.send(`setoption name Skill Level value 20`);
    this.send(`setoption name MultiPV value ${this.activeMultiPv}`);
    this.send(`position fen ${fen}`);
    this.send(`go depth ${Math.max(4, Math.min(22, depth))}`);
    this.setStatus('analyzing');
  }

  /** One-shot evaluation (used for Game Review & Position Comparison). */
  public async evaluateOnce(
    fen: string,
    depth = 10,
    multiPv = 1
  ): Promise<{ bestMoveUci: string | null; lines: EngineLine[] }> {
    await this.init();
    this.stop();

    let turn: Side = 'w';
    try {
      const chess = new Chess(fen);
      turn = chess.turn();
      if (chess.isGameOver()) {
        if (chess.isCheckmate()) {
          const mateScore: EvalScore = {
            cp: null,
            mate: turn === 'w' ? -0 : 0,
          };
          // Store numeric sign: side to move is checkmated
          const adjusted: EvalScore = { cp: turn === 'w' ? -10000 : 10000, mate: null };
          void mateScore;
          return {
            bestMoveUci: null,
            lines: [
              {
                multipv: 1,
                depth: 0,
                nodes: 0,
                nps: 0,
                time: 0,
                score: adjusted,
                pvUci: [],
                pvSan: [],
                bestMoveUci: '',
                bestMoveSan: '',
                winProbWhite: turn === 'w' ? 0 : 100,
              },
            ],
          };
        }
        return {
          bestMoveUci: null,
          lines: [
            {
              multipv: 1,
              depth: 0,
              nodes: 0,
              nps: 0,
              time: 0,
              score: { cp: 0, mate: null },
              pvUci: [],
              pvSan: [],
              bestMoveUci: '',
              bestMoveSan: '',
              winProbWhite: 50,
            },
          ],
        };
      }
    } catch {
      return { bestMoveUci: null, lines: [] };
    }

    return new Promise((resolve) => {
      this.activeFen = fen;
      this.activeTurn = turn;
      this.activeMultiPv = Math.max(1, Math.min(5, multiPv));
      this.activeLines.clear();
      this.activeMaxDepth = 0;
      this.isOneShotActive = true;
      this.pendingBestMoveResolver = resolve;

      this.send(`setoption name Skill Level value 20`);
      this.send(`setoption name MultiPV value ${this.activeMultiPv}`);
      this.send(`position fen ${fen}`);
      this.send(`go depth ${Math.max(4, Math.min(18, depth))}`);
      this.setStatus('analyzing');
    });
  }

  /** Ask Stockfish for a single move at a configurable Skill Level (0..20). */
  public async getBestMoveForPlay(
    fen: string,
    skillLevel: number,
    moveTimeMs = 600
  ): Promise<string | null> {
    await this.init();
    this.stop();

    let turn: Side = 'w';
    try {
      const chess = new Chess(fen);
      turn = chess.turn();
      if (chess.isGameOver()) return null;
    } catch {
      return null;
    }

    return new Promise((resolve) => {
      this.activeFen = fen;
      this.activeTurn = turn;
      this.activeMultiPv = 1;
      this.activeLines.clear();
      this.activeMaxDepth = 0;
      this.isOneShotActive = true;
      this.pendingBestMoveResolver = (res) => resolve(res.bestMoveUci);

      const clampedSkill = Math.max(0, Math.min(20, skillLevel));
      this.send(`setoption name MultiPV value 1`);
      this.send(`setoption name Skill Level value ${clampedSkill}`);
      this.send(`position fen ${fen}`);
      this.send(`go movetime ${Math.max(150, Math.min(3000, moveTimeMs))}`);
      this.setStatus('analyzing');
    });
  }

  public stop(): void {
    if (this.pendingBestMoveResolver) {
      const resolver = this.pendingBestMoveResolver;
      this.pendingBestMoveResolver = null;
      this.isOneShotActive = false;
      resolver({ bestMoveUci: null, lines: this.getSortedLines() });
    }
    if (this.worker && this.isReady) {
      this.send('stop');
    }
    if (this.isReady) {
      this.setStatus('ready');
    }
  }

  public terminate(): void {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
    this.isReady = false;
    this.readyPromise = null;
  }
}

/** Shared singleton engine instance for live analysis & play. */
let sharedEngine: StockfishEngine | null = null;

export function getSharedEngine(): StockfishEngine {
  if (!sharedEngine) {
    sharedEngine = new StockfishEngine();
  }
  return sharedEngine;
}
