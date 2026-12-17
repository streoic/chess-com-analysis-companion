(function () {
  const FLAG = '__sca_bridge__';

  function postToContent(payload: Record<string, unknown>) {
    window.postMessage({ [FLAG]: true, dir: 'to-content', ...payload }, '*');
  }

  function findBoard(): HTMLElement | null {
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(
        'wc-chess-board, chess-board, #board-layout-chessboard, .board'
      )
    );

    let best: HTMLElement | null = null;
    let bestArea = 0;

    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width < 160 || r.height < 160) continue;
      const area = r.width * r.height;
      if (area > bestArea) {
        bestArea = area;
        best = el;
      }
    }

    return best;
  }

  function getState() {
    const board = findBoard();
    const game = board && (board as any).game;

    let fen: string | null = null;
    let orientation: 'white' | 'black' | null = null;
    let error: string | undefined;

    try {
      if (game && typeof game.getFEN === 'function') {
        const value = game.getFEN();
        if (typeof value === 'string' && value.trim().split(/\s+/).length >= 4) {
          fen = value.trim();
        }
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }

    try {
      if (game && typeof game.getOptions === 'function') {
        const opts = game.getOptions();
        if (opts && typeof opts.flipped === 'boolean') {
          orientation = opts.flipped ? 'black' : 'white';
        } else if (opts && typeof opts.isWhiteOnBottom === 'boolean') {
          orientation = opts.isWhiteOnBottom ? 'white' : 'black';
        }
      }
    } catch {
      // Content script falls back to DOM checks.
    }

    return { fen, orientation, error };
  }

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg[FLAG] !== true || msg.dir !== 'to-main') return;

    if (msg.type === 'get-state') {
      const state = getState();
      postToContent({ type: 'state', requestId: msg.requestId, ...state });
    }
  });

  postToContent({ type: 'ready' });
})();
