# Chess.com Analysis Companion

A minimal Manifest V3 Chrome extension that adds local Stockfish
recommendations as SVG arrows to the existing Chess.com analysis board.
It does not create a board, replace Chess.com UI, or automate moves.

## Fair play

Engine assistance is only enabled on `/analysis`, `/study`, `/practice`,
`/lessons`, and `/play/computer`. Rated live games, online play, and
tournaments are not in the allowlist.

## Build

Requires Node 20+ and Chrome 116+.

```bash
npm install
npm run build
