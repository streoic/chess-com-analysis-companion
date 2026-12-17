import { DEFAULT_SETTINGS, Settings, BridgeState, EngineResult } from './types';
import { isAllowedChessComUrl } from './guards';

const BRIDGE_FLAG = '__sca_bridge__';
const OVERLAY_CLASS = 'sca-overlay';

let settings: Settings = { ...DEFAULT_SETTINGS };
let lastStateKey = '';
let lastFen = '';
let lastOrientation: 'white' | 'black' = 'white';
let lastBoard: HTMLElement | null = null;
let currentArrow: { from: string; to: string } | null = null;
let requestSeq = 0;
let pendingId = 0;
let ticking = false;
let lastTickAt = 0;
const warned = new Set<string>();

function warnOnce(key: string, ...args: unknown[]) {
  if (warned.has(key)) return;
  warned.add(key);
  console.warn('[SCA]', ...args);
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
    if (area > bestArea) { bestArea = area; best = el; }
  }
  return best;
}

function readOrientationFromDom(board: HTMLElement): 'white' | 'black' {
  if (board.classList.contains('flipped')) return 'black';
  const coords = board.querySelectorAll<HTMLElement>('.coordinate, .coords, [class*="coordinate"]');
  for (const el of coords) {
    if (el.textContent?.trim() !== '1') continue;
    const r = el.getBoundingClientRect();
    const br = board.getBoundingClientRect();
    return r.bottom > br.top + br.height * 0.75 ? 'white' : 'black';
  }
  return 'white';
}

function createSvgEl<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS('http://www.w3.org/2000/svg', tag);
}

function ensureOverlay(board: HTMLElement): HTMLElement {
  const existing = board.querySelector<HTMLElement>(`:scope > .${OVERLAY_CLASS}`);
  if (existing) return existing;
  if (getComputedStyle(board).position === 'static') board.style.position = 'relative';
  const overlay = document.createElement('div');
  overlay.className = OVERLAY_CLASS;
  overlay.style.cssText = [
    'position:absolute', 'inset:0', 'width:100%', 'height:100%',
    'pointer-events:none', 'overflow:hidden', 'z-index:2147483000',
  ].join(';');
  const svg = createSvgEl('svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible';
  overlay.appendChild(svg);
  board.appendChild(overlay);
  return overlay;
}

function squareCenter(sq: string, orientation: 'white' | 'black') {
  const file = sq.charCodeAt(0) - 97;
  const rank = Number(sq[1]) - 1;
  let x: number, y: number;
  if (orientation === 'white') {
    x = (file + 0.5) * 12.5;
    y = (7 - rank + 0.5) * 12.5;
  } else {
    x = (7 - file + 0.5) * 12.5;
    y = (rank + 0.5) * 12.5;
  }
  return { x, y };
}

function drawArrow(from: string, to: string, orientation: 'white' | 'black') {
  const board = findBoard();
  if (!board) return;
  const svg = ensureOverlay(board).querySelector<SVGSVGElement>('svg');
  if (!svg) return;
  svg.replaceChildren();

  const p1 = squareCenter(from, orientation);
  const p2 = squareCenter(to, orientation);
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return;
  const ux = dx / len;
  const uy = dy / len;
  const x1 = p1.x + ux * 1.2;
  const y1 = p1.y + uy * 1.2;
  const x2 = p2.x - ux * 2.2;
  const y2 = p2.y - uy * 2.2;
  const color = '#f0b429';

  const defs = createSvgEl('defs');
  const marker = createSvgEl('marker');
  marker.setAttribute('id', 'sca-arrowhead');
  marker.setAttribute('markerWidth', '6');
  marker.setAttribute('markerHeight', '6');
  marker.setAttribute('refX', '5');
  marker.setAttribute('refY', '3');
  marker.setAttribute('orient', 'auto');
  marker.setAttribute('markerUnits', 'strokeWidth');
  const head = createSvgEl('path');
  head.setAttribute('d', 'M0,0 L6,3 L0,6 Z');
  head.setAttribute('fill', color);
  marker.appendChild(head);
  defs.appendChild(marker);
  svg.appendChild(defs);

  const line = createSvgEl('line');
  line.setAttribute('x1', String(x1));
  line.setAttribute('y1', String(y1));
  line.setAttribute('x2', String(x2));
  line.setAttribute('y2', String(y2));
  line.setAttribute('stroke', color);
  line.setAttribute('stroke-width', '2.2');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('opacity', '0.92');
  line.setAttribute('marker-end', 'url(#sca-arrowhead)');
  svg.appendChild(line);
}

function clearArrow() {
  currentArrow = null;
  const board = findBoard();
  if (!board) return;
  const svg = board.querySelector<SVGSVGElement>(`.${OVERLAY_CLASS} svg`);
  if (svg) svg.replaceChildren();
}

const pendingState = new Map<number, (state: BridgeState | null) => void>();
let bridgeRequestId = 0;

function requestState(): Promise<BridgeState | null> {
  return new Promise((resolve) => {
    const id = ++bridgeRequestId;
    const timer = window.setTimeout(() => {
      pendingState.delete(id);
      resolve(null);
    }, 500);
    pendingState.set(id, (state) => {
      window.clearTimeout(timer);
      resolve(state);
    });
    window.postMessage(
      { [BRIDGE_FLAG]: true, dir: 'to-main', type: 'get-state', requestId: id },
      '*'
    );
  });
}

window.addEventListener('message', (event: MessageEvent) => {
  if (event.source !== window) return;
  const msg = event.data;
  if (!msg || msg[BRIDGE_FLAG] !== true || msg.dir !== 'to-content') return;
  if (msg.type === 'ready') { scheduleTick(); return; }
  if (msg.type === 'state' && typeof msg.requestId === 'number') {
    const resolve = pendingState.get(msg.requestId);
    if (!resolve) return;
    pendingState.delete(msg.requestId);
    resolve({
      fen: typeof msg.fen === 'string' ? msg.fen : null,
      orientation: msg.orientation === 'white' || msg.orientation === 'black' ? msg.orientation : null,
      error: typeof msg.error === 'string' ? msg.error : undefined,
    });
  }
});

function applyState(state: BridgeState) {
  const board = findBoard();
  if (!board) { clearArrow(); return; }

  if (!state.fen) {
    warnOnce(
      'no-fen',
      'Chess.com did not expose game.getFEN() on this board. ' +
        'The extension will not guess side-to-move or castling rights.'
    );
    clearArrow();
    return;
  }

  const orientation = state.orientation ?? readOrientationFromDom(board);
  const key = `${state.fen}|${orientation}`;
  const boardChanged = board !== lastBoard;
  lastBoard = board;

  if (!boardChanged && key === lastStateKey) {
    if (currentArrow && settings.showArrows) {
      const svg = board.querySelector(`.${OVERLAY_CLASS} svg`);
      if (!svg || svg.childElementCount === 0) {
        drawArrow(currentArrow.from, currentArrow.to, orientation);
      }
    }
    return;
  }

  const fenChanged = state.fen !== lastFen;
  lastStateKey = key;
  lastFen = state.fen;
  lastOrientation = orientation;

  if (!fenChanged) {
    if (currentArrow && settings.showArrows) {
      drawArrow(currentArrow.from, currentArrow.to, orientation);
    }
    return;
  }

  clearArrow();
  if (!settings.showArrows) return;

  const id = ++requestSeq;
  pendingId = id;
  chrome.runtime
    .sendMessage({ type: 'analyze', id, fen: state.fen, depth: settings.depth, elo: settings.elo })
    .catch((err) => warnOnce('send-failed', 'Could not reach the extension background.', err));
}

async function tick() {
  if (ticking) return;
  const now = Date.now();
  if (now - lastTickAt < 250) return;
  lastTickAt = now;
  ticking = true;
  try {
    if (!settings.enabled || !isAllowedChessComUrl(location.href)) {
      clearArrow(); lastStateKey = ''; lastBoard = null; return;
    }
    const board = findBoard();
    if (!board) { clearArrow(); lastStateKey = ''; lastBoard = null; return; }
    const state = await requestState();
    if (!state) {
      warnOnce('no-bridge', 'The MAIN-world board bridge did not respond.');
      return;
    }
    applyState(state);
  } finally {
    ticking = false;
  }
}

let scheduled = false;
function scheduleTick() {
  if (scheduled) return;
  scheduled = true;
  window.setTimeout(() => { scheduled = false; void tick(); }, 60);
}

chrome.runtime.onMessage.addListener((msg: any) => {
  const result = msg as EngineResult;
  if (result?.type !== 'result' || result.id !== pendingId) return;
  if (!settings.enabled || !settings.showArrows) return;
  if (!result.bestmove || result.bestmove === '(none)' || result.bestmove === '0000') {
    clearArrow(); return;
  }
  const from = result.bestmove.slice(0, 2);
  const to = result.bestmove.slice(2, 4);
  if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) return;
  currentArrow = { from, to };
  drawArrow(from, to, lastOrientation);
});

async function loadSettings() {
  const stored = (await chrome.storage.local.get(DEFAULT_SETTINGS)) as Settings;
  settings = { ...DEFAULT_SETTINGS, ...stored };
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  for (const [key, change] of Object.entries(changes)) {
    if (key in settings) (settings as unknown as Record<string, unknown>)[key] = change.newValue;
  }
  if (changes.enabled || changes.showArrows || changes.elo || changes.depth) {
    lastStateKey = '';
    if (!settings.enabled || !settings.showArrows) clearArrow();
    scheduleTick();
  }
});

const observer = new MutationObserver(() => scheduleTick());
observer.observe(document.documentElement, {
  childList: true, subtree: true, attributes: true,
  attributeFilter: ['class', 'style'],
});
window.addEventListener('resize', scheduleTick);
window.setInterval(() => void tick(), 600);
void loadSettings().then(scheduleTick);
