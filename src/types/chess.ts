export type Side = 'w' | 'b';

export interface EvalScore {
  /** Centipawn score from White's perspective (null if mate). */
  cp: number | null;
  /** Mate in N moves from White's perspective (positive = White mates, negative = Black mates). */
  mate: number | null;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  nodes: number;
  nps: number;
  time: number;
  score: EvalScore;
  pvUci: string[];
  pvSan: string[];
  bestMoveUci: string;
  bestMoveSan: string;
  winProbWhite: number; // 0..100
}

export type EngineStatus = 'loading' | 'ready' | 'analyzing' | 'error';

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'excellent'
  | 'good'
  | 'book'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface AnalyzedMove {
  ply: number; // 1-indexed half-move number
  moveNumber: number;
  side: Side;
  san: string;
  uci: string;
  from: string;
  to: string;
  fenBefore: string;
  fenAfter: string;
  evalBefore: EvalScore;
  evalAfter: EvalScore;
  bestMoveBeforeUci: string;
  bestMoveBeforeSan: string;
  cpLoss: number;
  classification: MoveClassification;
  motifs: TacticalMotif[];
  explanation?: string;
}

export interface TacticalMotif {
  type:
    | 'fork'
    | 'pin'
    | 'skewer'
    | 'discovered_attack'
    | 'hanging_piece'
    | 'mate_threat'
    | 'check'
    | 'capture'
    | 'promotion'
    | 'castling'
    | 'sacrifice'
    | 'development'
    | 'center_control'
    | 'king_safety';
  label: string;
  severity: 'positive' | 'warning' | 'neutral';
  description: string;
  squares?: string[];
}

export interface OpeningInfo {
  eco: string;
  name: string;
  variation?: string;
  description: string;
  moves: string[];
  planWhite: string;
  planBlack: string;
}

export interface ExplorerMove {
  san: string;
  uci: string;
  from: string;
  to: string;
  name?: string;
  frequency: number; // relative weight
  whiteWinRate: number;
  drawRate: number;
  blackWinRate: number;
}

export interface MoveExplanation {
  moveSan: string;
  moveUci: string;
  evalText: string;
  headline: string;
  whyStrong: string;
  threat: string;
  tacticalIdea: string;
  opponentResponses: string;
  whyAlternativesWeaker: string;
  motifs: TacticalMotif[];
}

export interface GameReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
  moves: AnalyzedMove[];
  completedAt: number;
}

export interface EngineSettings {
  depth: number;
  multiPv: number;
  autoAnalyze: boolean;
  showArrows: boolean;
  showThreatArrow: boolean;
  showCoordinates: boolean;
  animationMs: number;
  boardTheme: 'emerald' | 'slate' | 'wood';
}

export type AppMode = 'analyze' | 'play' | 'review' | 'compare';

export interface PlayConfig {
  userSide: Side;
  skillLevel: number; // Stockfish Skill Level 0..20
  eloEstimate: number;
  moveTimeMs: number;
}

export interface SavedGame {
  id: string;
  title: string;
  pgn: string;
  fen: string;
  updatedAt: number;
  openingName?: string;
}

export interface PositionSnapshot {
  label: string;
  fen: string;
  evalScore: EvalScore | null;
  bestMoveSan: string | null;
  pvSan: string[];
  materialDiff: number;
  opening: OpeningInfo | null;
}
