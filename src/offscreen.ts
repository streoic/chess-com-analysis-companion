declare const __ENGINE_FILE__: string;

interface Job {
  id: number;
  fen: string;
  depth: number;
  elo: number;
  tabId: number;
}

let ready = false;
let active: (Job & { cancelled?: boolean }) | null = null;
let queued: Job | null = null;
const preReady: Job[] = [];

function post(command: string) { worker.postMessage(command); }
function clamp(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)); }

function normalizeFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  while (parts.length < 6) {
    if (parts.length === 4) parts.push('0');
    else if (parts.length === 5) parts.push('1');
  }
  return parts.slice(0, 6).join(' ');
}

function configure(job: Job) {
  const elo = clamp(job.elo, 100, 3000);
  if (elo >= 1320) {
    post('setoption name UCI_LimitStrength value true');
    post(`setoption name UCI_Elo value ${clamp(elo, 1320, 3190)}`);
    post('setoption name Skill Level value 20');
  } else {
    post('setoption name UCI_LimitStrength value false');
    const skill = Math.round(((elo - 100) / 1219) * 5);
    post(`setoption name Skill Level value ${clamp(skill, 0, 5)}`);
  }
  post('setoption name Hash value 16');
  post('setoption name Threads value 1');
  post(`position fen ${normalizeFen(job.fen)}`);
  post(`go depth ${clamp(job.depth, 1, 30)}`);
}

function begin(job: Job) {
  active = { ...job };
  configure(job);
}

function enqueue(job: Job) {
  if (!ready) {
    preReady.push(job);
    if (preReady.length > 1) preReady.shift();
    return;
  }
  if (active) {
    active.cancelled = true;
    queued = job;
    post('stop');
    return;
  }
  begin(job);
}

function onLine(event: MessageEvent) {
  const line = typeof event.data === 'string' ? event.data.trim() : '';
  if (!line) return;
  if (line === 'uciok') {
    ready = true;
    const pending = preReady.splice(0);
    if (pending.length > 0) enqueue(pending[pending.length - 1]);
    return;
  }
  if (line.startsWith('bestmove')) {
    const bestmove = line.split(/\s+/)[1] ?? '';
    const finished = active;
    active = null;
    if (finished && !finished.cancelled && bestmove) {
      chrome.runtime
        .sendMessage({
          target: 'background',
          type: 'result',
          id: finished.id,
          tabId: finished.tabId,
          bestmove,
        })
        .catch(() => {});
    }
    if (queued) {
      const next = queued;
      queued = null;
      begin(next);
    }
  }
}

const worker = new Worker(chrome.runtime.getURL(`engine/${__ENGINE_FILE__}`));
worker.onmessage = onLine;
worker.onerror = (event) => console.error('[SCA] Stockfish worker error', event);
worker.postMessage('uci');

chrome.runtime.onMessage.addListener((msg: any, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen' || msg.type !== 'analyze') return;
  enqueue({ id: msg.id, fen: msg.fen, depth: msg.depth, elo: msg.elo, tabId: msg.tabId });
  sendResponse({ ok: true });
});
