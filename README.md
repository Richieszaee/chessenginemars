# Bossfrommars Analysis — Arrows & Move Labels

A Chrome extension for **chess.com** that shows live Stockfish analysis *and* chess.com-style
move labels while you play: **Brilliant**, **Great move**, **Tricky**, **Best**, **Excellent**,
**Book**, **Inaccuracy**, **Mistake**, **Blunder** and **Miss**.

## Icons — chess.com's own badges

The move labels use **chess.com's own "Move Classification" badge artwork** — the exact PNGs
from their published icon set (the same ones their Game Review shows), at 72×72 and embedded in
`icons.js` as inline data URIs, so nothing can block them: no network requests, no page-CSP issues,
and every badge stays sharp from the 13px move strip up to the 30px board corner.

The badge is drawn in four places: the pop-up, the last-move card, the recent-moves strip, and
directly on the board — chess.com's coloured **square tint** on the squares of the graded move plus
the badge in the destination square's corner.

| Icon | Label | Disc colour |
|---|---|---|
| bright cyan `!!` | **Brilliant** | `#19beef` |
| steel-blue `!` | **Great move** | `#6990b5` |
| purple `?!` | **Tricky move** | `#7a66f4` |
| green ★ | **Best move** | `#80b54b` |
| green 👍 | **Excellent** | `#81b64c` |
| sage ✓ | **Good** | `#77915f` |
| tan book | **Book** | `#d29e75` |
| yellow `?!` | **Inaccuracy** | `#f7c631` |
| orange `?` | **Mistake** | `#ffa459` |
| red `??` | **Blunder** | `#fa412d` |
| salmon ✗ | **Miss** | `#fe7668` |
| green ➡ | **Forced** | `#95af8c` |

`great` and `tricky` are drawn by `tools/gen-badges.js` (flat disc, bold glyph, chess.com's fills)
so they sit at the same weight and size as the rest: the old Great badge was a dull slate gradient
with a thin `!`, which is what made it look out of place. Run `tools/embed-icons.js` afterwards to
re-embed every badge into `icons.js`.

> Badge artwork © Chess.com, from their public icon set, used here for personal, non-commercial
> analysis. Credit them if you republish this.

## What it does

| Feature | Details |
|---|---|
| **Best-move arrows** | Top 1–4 engine moves drawn straight on the board, numbered, with a continuation preview. Hover a move in the panel to isolate its arrow. |
| **Session summary** | Live tally of every label plus accuracy for both sides, computed from the win probability each move gave up. |
| **Evaluation only** | Hide everything on the board and keep just the score and bar — one switch (Alt+E). |
| **Live move labels** | Every move you (or your opponent) play is graded the moment the engine has the new position. A chess.com-style pop-up announces it, the last move is kept in a card, and a badge appears on the destination square. |
| **Eval bar** | Smooth win-probability bar, left or right of the board, with mate and result aware labelling. |
| **Opening book** | Moves inside known theory are tagged **Book** instead of being graded. |
| **Recent moves strip** | Colour-coded chips of the last moves with their symbols (`!!`, `!`, `★`, `?!`, `?`, `??`). |
| **Panel** | Draggable, minimisable, custom background image, dark glass design that matches chess.com's own analysis UI. |

### How a move gets its label

The engine searches the position **before** your move (MultiPV) and then the position **after** it.
Labels are derived from the *win-probability* those evaluations imply, which is what keeps them
sensible when one side is already winning:

* **Best** – you played the engine's first choice.
* **Brilliant** – the best move, *and* it offers material for less than it is worth (a real
  sacrifice) while the evaluation still holds up.
* **Great** – the best move, and it was the only move that works, or it punishes an
  undefended piece.
* **Tricky** – a Good or Inaccuracy move that leaves the opponent in a hard spot: the piece you
  moved now forks two or more real targets, or you threaten mate in one. Retreats and simple
  recaptures never count, and neither does a position where the engine's own best move creates the
  same threat — otherwise the trouble was already there and your move did not create it.
* **Excellent / Good** – tiny or small win-probability drop.
* **Book** – still in known opening theory.
* **Inaccuracy / Mistake / Blunder** – increasing loss of winning chances.
* **Miss** – a winning position was let go in a single move.
* **Forced** – there was only one legal move.

Thresholds live in `review.js` (`classify()`), so they are easy to tune.

---

## Install (unpacked)

1. Download `bossfrommars-analysis-2.8.0.zip` and unzip it (or use this repository folder).
2. Open `chrome://extensions`, enable **Developer mode**.
3. **Load unpacked** → pick the unzipped folder (the one containing `manifest.json`).
4. Open any chess.com analysis board, bot game, or finished game.

Reload the chess.com tab after installing or updating.

## Shortcuts

| Key | Action |
|---|---|
| `Alt` + `A` | Analysis on / off |
| `Alt` + `M` | Minimise / expand the panel |
| `Alt` + `S` | Open the settings |

## Settings

* **Move labels / Label pop-up / Badge on board / Opening book** – toggle each piece of the labelling.
* **Eval bar** – off, left of the board, or right of the board.
* **Arrows shown** – 1 to 4 engine lines.
* **Engine depth** – 14 (fast) → ∞ (keep thinking).
* **Panel background** – your own image, processed and stored locally (never uploaded).

---

## Where it runs

`/analysis`, `/play`, `/game`, `/play/computer`, `/game/computer`, bot games, and finished games —
including the event/tournament archive pages such as
`/events/2026-fide-chess-world-championship/08/Gukesh_D-Sindarov_Javokhir`.

On an archive page, step through the move list: every position you land on is analysed, so you can
walk a whole game and see the best move, the eval and the move labels at each point. The footer says
`review` there.

If you want it on any other chess.com page, turn on **Show on every page** in settings.

> The extension stays off rated human games by default — it is built for analysis boards and
> games against bots. Using engine assistance in rated games breaks chess.com's fair-play rules.

## Development

```
manifest.json      MV3 manifest
background.js      service worker: routes tab ⇄ offscreen engine messages
offscreen.html/js  runs Stockfish 19 Lite in a Web Worker
page.js            MAIN-world script: reads chess.com's board object (FEN, flip)
content.js         panel, arrows, eval bar, toast, label pipeline
draw.js            arrow geometry (filled shapes, rounded joins, numbered discs)
review.js          move classification (labels, book, sacrifice tests)
icons.js           chess.com badge artwork (inline data URIs) + sampled colours
img/classifications  the same badges as source PNGs (for reference / re-embedding)
content.css        all UI styling
chess.js           chess.js (move generation / SAN / PGN)
stockfish-*.js/.wasm  Stockfish 19 Lite (single file, no threads)
preview/           static preview with a scripted engine (open preview/index.html)
build.sh           builds dist/*.zip
```

Preview locally:

```bash
python3 -m http.server 8080
# then open http://localhost:8080/preview/
```

The preview stubs `chrome.*` and the engine, but runs the real `content.js`, `review.js` and
`content.css`, so you can see every label without touching chess.com.

## What's new in 2.8.0

* **Session summary with accuracy.** Once three moves have been graded the panel shows a compact card:
  the running tally of every label (Brilliant ×1, Great ×2, Best ×9 …) and an accuracy figure for
  White and Black. Accuracy uses chess.com's own curve — a move scores `103.1668·e^(−0.04354·lost
  win-probability) − 3.1669` — so a 2-point slip still reads as ~91%, and book/forced moves are
  excluded because they say nothing about how well anyone played. Click the card to reset the tally.
* **Tidy by default.** The card stays out of the way until there is something to show, and it is
  hidden in *Evaluation only* mode.

## What's new in 2.7.0

* **Evaluation only mode** (settings → *Evaluation only*, or **Alt+E**). The score, the verdict line and
  the eval bar stay; arrows, move numbers, square tints, board badges, the label pop-up, the last-move
  card and the move list all go away. The panel shrinks to just the evaluation. Flip it back and
  everything returns — it is a display mode, so the engine keeps running and labels are still recorded.
* **Panel boot hardened.** The panel is now built from a task instead of inline in the storage callback.
  A storage implementation that answers synchronously could previously build the panel *before* the
  module's state existed, leaving a half-built panel with dead switches.

## What's new in 2.6.1

* **No more double badges.** chess.com re-renders the board and can clone our overlay `<svg>` with
  its own children. The clone kept the default `inset:0` box while the live overlay is pinned to the
  measured squares, so every badge (and arrow) was drawn twice, a coordinate gutter apart. Rendering
  now keeps exactly one overlay and deletes any stale copies.
* **Steps aside when chess.com draws its own.** On Game Review pages the site paints its own
  classification badge in the same corner; our badge is now skipped there so the two never stack.
  Tints and arrows are unaffected.

## What's new in 2.6.0

* **Tricky move.** chess.com's newest label: a Good or Inaccuracy move that puts the opponent in a
  hard spot — a fork on two real targets, or a mate-in-one threat — while the engine's own first
  choice did *not* create the same problem. Retreats and simple recaptures are excluded. It gets its
  own purple `?!` badge everywhere the others appear.
* **Great badge redrawn.** chess.com paints Great as a flat steel blue disc with a chunky `!`; ours
  was a dull slate gradient with a thin glyph, so it looked wrong next to Brilliant and Best. It is
  now flat `#6990b5` at the same weight as the rest of the set.
* **Arrows rebuilt.** Each arrow is a single filled outline now — rounded tail, one clean run into the
  head, and the knight's move bends through a real quarter-circle fillet instead of two rectangles
  overlapping at a corner. No seams, no notch where the head meets the shaft.
* **Endgame boards are detected again.** The board lookup added in 2.5.2 wanted at least 8 pieces,
  which ignored sparse endgames and made the panel go quiet; it now accepts any square board that
  actually holds pieces.

## What's new in 2.5.3

* **Move labels keep up in bullet and blitz.** A label used to wait for depth 11 on the new
  position; at one second per move that search never finished, so you could play on with no label,
  which made it look like the moves were being played for you. When moves arrive less than a second
  apart the engine now returns at a shallower depth, so each move still gets its grade. Slower games
  are unaffected.

## What's new in 2.5.2

* **Eval bar is back beside the board.** It was measuring the whole board element, which on some
  layouts is a page-wide container, so the bar ended up pinned to the far edge of the window. The bar
  now measures the playing area, prefers the requested side, and falls back to the other side (then
  just inside the board edge) rather than ever going off-screen.
* **Arrows can no longer leave the board.** A bad square measurement used to re-pin the arrow layer
  to a wrong rectangle, which drew arrows outside the board entirely. The layer now stays on its CSS
  default unless the measured squares genuinely differ from the board element.
* **The board lookup can't grab a layout wrapper.** A loose `[class*="board"]` match could resolve to
  a page-sized element; candidates must now be roughly square with at least 8 pieces, and chess.com's
  own board element is always preferred.

## What's new in 2.5.1

* **Arrows are no longer mirrored.** Orientation was taken from chess.com's option object, which on
  archive pages reports the default while the board is actually drawn from White's view — so every
  arrow was drawn flipped, and an `e7e5` push appeared as an arrow heading off the wrong way. The
  board's own squares now decide the orientation (a-file left and rank 1 at the bottom, or the
  reverse), with the old sources only as a fallback.
* **The overlay is measured, not assumed.** `inset:0` stretched the arrow layer to the board
  element, which includes coordinate gutters, so arrows drifted off the grid. The layer is now
  pinned to the measured 8x8 area. Pieces are excluded from that measurement — they carry the same
  `square-NN` class, and computing the union of occupied squares would shrink the overlay.
* **Panel no longer lands on chess.com's sidebar.** It is placed into the free gap beside the board
  on first render (and retried if the board appears later), moves to the left if that gap is on the
  left, and only falls back to the lower-left corner when neither side has room. A position you
  drag it to is still respected. The eval bar is likewise kept inside the board column.

## What's new in 2.5

* **Works on finished-game / event pages.** The extension was hard-disabled on `/events/...`, so it
  did nothing on game pages like the World Championship archive. Those paths are now supported, and
  the same applies to `/live`, `/tournaments` and `/games` links.
* **Turn detection is no longer fooled by hover.** chess.com reuses `.highlight` for the hovered
  square as well as the last move, which could flip "White/Black to move". The specific last-move
  hint class is preferred, and a marker is only trusted if that square really holds a piece.
* **Board detection is more forgiving**, so it finds the board on archive layouts that wrap it.

## What's new in 2.4.1

* **Fixed the coloured "glitch" while a move is highlighted.** The last-move square tint was drawn
  from the square's *centre* (the coordinate system arrows use) instead of its top-left corner, so
  both highlights landed half a square right and half a square down — two translucent patches
  straddling four squares. They now sit exactly on the from/to squares, at a slightly softer
  opacity so the piece stays readable.

## What's new in 2.4

* **Redrawn arrows** — filled, rounded shapes instead of a stroked line with a glued-on triangle,
  so there are no kinks or segment steps, and knight moves get a proper elbow. The best move is
  green (`#81b64c`), alternates are a dimmer blue (`#4a90d9`), numbered only when several arrows
  are shown.
* **Badges re-cut from the originals** at 72px, with the palette re-sampled from the artwork
  (brilliant is the real bright cyan `#19beef`).
* **Panel fixed up** — the header glyphs are now inline SVG (no more stray `+` / `⚙` boxes), the
  saved panel position is clamped to the viewport so nothing is cut off, the last-move text wraps
  to two lines instead of clipping, and the move strip never overflows.
* **Smarter wording** — a bad move now says what was better (`better was Nf3`), and the
  percentage pill only appears on the moves that lost something.

## Credits

* [Stockfish](https://stockfishchess.org/) — GPLv3, see `STOCKFISH-LICENSE.txt`.
* [chess.js](https://github.com/jhlywa/chess.js) — BSD.
* Move-classification badge artwork: chess.com's public icon set (kept from `img/classifications/`).
