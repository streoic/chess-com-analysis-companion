import { AnalyzeRequest } from './types';

const OFFSCREEN_URL = chrome.runtime.getURL('offscreen.html');
let creating: Promise<void> | null = null;

async function hasOffscreen(): Promise<boolean> {
  try {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'] as any,
      documentUrls: [OFFSCREEN_URL],
    });
    return contexts.length > 0;
  } catch {
    return false;
  }
}

async function ensureOffscreen(): Promise<void> {
  if (await hasOffscreen()) return;
  if (creating) { await creating; return; }
  creating = chrome.offscreen
    .createDocument({
      url: 'offscreen.html',
      reasons: ['WORKERS'] as any,
      justification: 'Runs the local Stockfish WebAssembly engine in a Web Worker.',
    })
    .then(() => undefined)
    .finally(() => { creating = null; });
  await creating;
}

async function deliver(job: AnalyzeRequest & { tabId: number }): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await chrome.runtime.sendMessage({ target: 'offscreen', ...job });
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 120 * (attempt + 1)));
    }
  }
  console.warn('[SCA] Could not deliver analysis job to offscreen document.');
}

chrome.runtime.onMessage.addListener((msg: any, sender) => {
  if (msg?.type === 'analyze' && typeof sender.tab?.id === 'number') {
    const job = { ...msg, tabId: sender.tab.id } as AnalyzeRequest & { tabId: number };
    void (async () => {
      try {
        await ensureOffscreen();
        await deliver(job);
      } catch (err) {
        console.error('[SCA] offscreen setup failed', err);
      }
    })();
    return;
  }
  if (msg?.target === 'background' && msg.type === 'result') {
    if (typeof msg.tabId === 'number') {
      chrome.tabs
        .sendMessage(msg.tabId, { type: 'result', id: msg.id, bestmove: msg.bestmove })
        .catch(() => {});
    }
  }
});
