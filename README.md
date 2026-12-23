# Elemental Chess

A two-player 3D chess game for one device. Pieces evolve into elemental versions by capturing, and every capture is a blaster shot.

**Play at https://natguy121.github.io/chess/**, or open `index.html` in a browser. It is one self-contained file: no server, no downloads. The game, score and settings are saved in the browser.

## Develop

```bash
npm install
npm run build      # bundles src/ into index.html
npm test           # rules: perft counts, every power, random games
npm run test:e2e   # browser: full games by keyboard only and touch only, layouts, saving (needs Playwright)
```

| File | What it holds |
|---|---|
| `src/engine.js` | All rules and powers. Pure logic. |
| `src/main.js` | Game flow, views, input, clocks, menus, saving |
| `src/world.js` | Renderer, arena, board, quality levels |
| `src/fx.js`, `src/models.js`, `src/icons.js` | Effects, 3D models and guns, 2D art |
| `src/audio.js` | Synthesized sounds |

## Rule details the brief left open

- A Stone Pawn's armor is up as soon as it evolves. Powers used by moving wait for that piece's next move.
- Fire and frost last for the opponent's next turn only. A discovered check through a burning square is real, because the fire is out by the time the checking side moves again.
- A bounced shot is not a capture and triggers no power.
- The Wind King cannot use his push when nothing would move, so it is never a free pass.
- A pushed piece counts as moved: no double step for pawns, no castling for rooks.
- Threefold repetition and fifty moves without progress are automatic draws.

The font is Chakra Petch (SIL Open Font License), embedded in the page. Three.js is MIT licensed.
