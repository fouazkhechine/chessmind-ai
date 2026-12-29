import { Chess } from 'chess.js';

export interface SampleGame {
  id: string;
  title: string;
  event: string;
  pgn: string;
}

export const SAMPLE_GAMES: SampleGame[] = [
  {
    id: 'opera-game',
    title: 'Paul Morphy — The Opera Game (1858)',
    event: 'Paris Opera House',
    pgn: `[Event "Paris Opera"]
[Site "Paris FRA"]
[Date "1858.??.??"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`,
  },
  {
    id: 'immortal-game',
    title: 'Anderssen — Immortal Game (1851)',
    event: 'London',
    pgn: `[Event "London"]
[Site "London ENG"]
[Date "1851.06.21"]
[White "Adolf Anderssen"]
[Black "Lionel Kieseritzky"]
[Result "1-0"]

1. e4 e5 2. f4 exf4 3. Bc4 Qh4+ 4. Kf1 b5 5. Bxb5 Nf6 6. Nf3 Qh6 7. d3 Nh5 8. Nh4 Qg5 9. Nf5 c6 10. g4 Nf6 11. Rg1 cxb5 12. h4 Qg6 13. h5 Qg5 14. Qf3 Ng8 15. Bxf4 Qf6 16. Nc3 Bc5 17. Nd5 Qxb2 18. Bd6 Bxg1 19. e5 Qxa1+ 20. Ke2 Na6 21. Nxg7+ Kd8 22. Qf6+ Nxf6 23. Be7# 1-0`,
  },
  {
    id: 'italian-tactic',
    title: 'Beginner Tactical Blunder Demo',
    event: 'Training Example',
    pgn: `[Event "Opening Mistakes Demo"]
[White "Student"]
[Black "Opponent"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Nxc3 9. bxc3 Bxc3 10. Qb3 Bxa1 11. Bxf7+ Kf8 12. Bg5 Ne7 13. Re1 1-0`,
  },
];

export function validateFen(fen: string): { valid: boolean; error?: string } {
  try {
    const trimmed = fen.trim();
    if (!trimmed) return { valid: false, error: 'FEN cannot be empty.' };
    new Chess(trimmed);
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid FEN string.',
    };
  }
}

export function parsePgnMoves(
  pgn: string
): {
  valid: boolean;
  error?: string;
  startFen: string;
  sanMoves: string[];
  headers: Record<string, string>;
} {
  try {
    const trimmed = pgn.trim();
    if (!trimmed) {
      return {
        valid: false,
        error: 'PGN cannot be empty.',
        startFen: new Chess().fen(),
        sanMoves: [],
        headers: {},
      };
    }

    const chess = new Chess();
    chess.loadPgn(trimmed);
    const headers = chess.header() as Record<string, string>;
    const startFen = headers.FEN && validateFen(headers.FEN).valid ? headers.FEN : new Chess().fen();
    const sanMoves = chess.history();

    return { valid: true, startFen, sanMoves, headers };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Could not parse PGN.',
      startFen: new Chess().fen(),
      sanMoves: [],
      headers: {},
    };
  }
}

export function buildPgn(
  startFen: string,
  sanMoves: string[],
  headers: Record<string, string> = {}
): string {
  const chess = new Chess(startFen);
  for (const san of sanMoves) {
    const m = chess.move(san);
    if (!m) break;
  }

  const defaultHeaders: Record<string, string> = {
    Event: headers.Event || 'ChessMind AI Analysis',
    Site: headers.Site || 'Local Browser',
    Date: headers.Date || new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    White: headers.White || 'White',
    Black: headers.Black || 'Black',
    Result: chess.isCheckmate()
      ? chess.turn() === 'w'
        ? '0-1'
        : '1-0'
      : chess.isDraw()
      ? '1/2-1/2'
      : headers.Result || '*',
  };

  if (startFen !== new Chess().fen()) {
    defaultHeaders.FEN = startFen;
    defaultHeaders.SetUp = '1';
  }

  for (const [k, v] of Object.entries(defaultHeaders)) {
    chess.setHeader(k, v);
  }

  return chess.pgn();
}

export function computeFensFromMoves(startFen: string, sanMoves: string[]): string[] {
  const chess = new Chess(startFen);
  const fens = [chess.fen()];
  for (const san of sanMoves) {
    const move = chess.move(san);
    if (!move) break;
    fens.push(chess.fen());
  }
  return fens;
}
