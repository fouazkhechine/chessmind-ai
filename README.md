# ChessMind AI — Advanced Chess Assistant

A standalone, client-side chess analysis and training application powered by **Stockfish 19 WebAssembly** (`stockfish-19-lite-single`), **React 19**, **TypeScript**, **Vite**, **Tailwind CSS**, **chess.js**, and **react-chessboard**.

## Features

- **Real Stockfish 19 WASM Engine**: Runs locally in a Web Worker (no backend or COOP/COEP headers required) with adjustable depth (`6–20`), MultiPV (`1–5`), centipawn & mate scores, and Start/Stop controls.
- **Interactive Chessboard**: Drag-and-drop and click-to-move with legal move dots, check/last-move highlights, promotion picker, best-move & opponent-reply arrows, 3 board themes, and keyboard shortcuts (`←`, `→`, `F`).
- **AI Explanation Layer**: Strictly grounded in Stockfish MultiPV output—explains why a move is strong, the threat created, tactical/positional ideas, expected opponent responses, and why alternatives are weaker.
- **Tactical Motif Detection**: Forks, pins, skewers, undefended pieces, tactical sacrifices, checks, checkmates, promotions, castling, center control, and piece development.
- **Opening Recognition & Explorer**: Curated ECO opening recognition with plans and book continuations.
- **Full Game Review**: Move-by-move Stockfish evaluation, White/Black accuracy %, classification breakdown (`!!`, `!`, `★`, `✓`, `•`, `📖`, `?!`, `?`, `??`), and clickable key moments.
- **Evaluation Graph**: Interactive chart across all moves (click any point to jump to that ply).
- **Play vs Stockfish**: Play as White or Black against Stockfish Skill Level `0–20` (~600–2900 Elo).
- **Position Comparison**: Side-by-side FEN comparison with Stockfish eval, best move, PV, material balance, and delta.
- **Board Image Import (Floating Study Assistant)**: Import a chessboard screenshot or photo you choose (system image picker, paste, or drag-and-drop); the board is detected and pieces are recognised into FEN entirely on-device, with a confidence score, flagged squares you can correct by tapping, side-to-move selection, and the best-move arrow + evaluation drawn on both the imported image and the study board. An optional **live training snapshot** captures a single frame only after you attest an authorized training/analysis session and tap capture (Android shows its own consent dialog; the projection stops immediately, and the best-move arrow + evaluation are drawn on the captured position inside the study view). There is no continuous capture, recording, or tracking of other apps.
- **PGN & FEN Import/Export + Library**: Import/export with validation, curated classic games, and `localStorage` persistence.

## Development

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # Type-check and build production bundle to dist/
npm run preview  # Preview the production build locally
```

## Releases

GitHub Actions automatically builds and attaches `ChessMind-AI.apk` and `chessmind-ai-web.zip` to a GitHub Release whenever a `v*` tag is pushed or the **Build & Release** workflow is run manually.
