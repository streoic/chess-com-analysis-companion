import { DEFAULT_SETTINGS, Settings } from './types';
import { isAllowedChessComUrl } from './guards';

const enabled = document.getElementById('enabled') as HTMLInputElement;
const elo = document.getElementById('elo') as HTMLInputElement;
const eloValue = document.getElementById('eloValue') as HTMLSpanElement;
const depth = document.getElementById('depth') as HTMLInputElement;
const showArrows = document.getElementById('showArrows') as HTMLInputElement;
const status = document.getElementById('status') as HTMLParagraphElement;

function clamp(n: number, min: number, max: number) { return Math.max(min, Math.min(max, n)); }
function updateEloLabel() { eloValue.textContent = elo.value; }

async function save() {
  const next: Settings = {
    enabled: enabled.checked,
    elo: clamp(Number(elo.value), 100, 3000),
    depth: clamp(Number(depth.value), 1, 30),
    showArrows: showArrows.checked,
  };
  await chrome.storage.local.set(next);
}

async function init() {
  const stored = (await chrome.storage.local.get(DEFAULT_SETTINGS)) as Settings;
  enabled.checked = stored.enabled;
  elo.value = String(clamp(stored.elo, 100, 3000));
  depth.value = String(clamp(stored.depth, 1, 30));
  showArrows.checked = stored.showArrows;
  updateEloLabel();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  status.textContent = isAllowedChessComUrl(tab?.url)
    ? 'Active on this analysis page.'
    : 'Open a Chess.com analysis, study, or practice page.';
}

for (const input of [enabled, elo, depth, showArrows]) {
  input.addEventListener('input', () => { updateEloLabel(); void save(); });
  input.addEventListener('change', () => { updateEloLabel(); void save(); });
}
void init();
