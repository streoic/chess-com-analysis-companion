import { build } from 'esbuild';
import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const dist = path.join(root, 'dist');
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const sfRoot = path.join(root, 'node_modules', 'stockfish');
if (!existsSync(sfRoot)) {
  throw new Error('stockfish package is not installed. Run npm install first.');
}

function scoreName(name) {
  let score = 0;
  if (/lite/i.test(name)) score += 10;
  if (/single/i.test(name)) score += 5;
  if (/nnue/i.test(name)) score += 1;
  return score;
}

const candidates = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full);
    } else if (entry.name.endsWith('.js')) {
      const wasm = full.replace(/\.js$/, '.wasm');
      if (existsSync(wasm)) {
        candidates.push({ js: full, wasm, score: scoreName(entry.name) });
      }
    }
  }
}
await walk(sfRoot);

if (candidates.length === 0) {
  throw new Error(
    'No Stockfish JS+WASM pair found in node_modules/stockfish. ' +
      'Check that the stockfish package layout is as expected.'
  );
}

candidates.sort((a, b) => b.score - a.score);
const chosen = candidates[0];
const engineFile = path.basename(chosen.js);

await build({
  entryPoints: [
    'src/content.ts',
    'src/bridge-main.ts',
    'src/background.ts',
    'src/offscreen.ts',
    'src/popup.ts',
  ],
  bundle: true,
  format: 'iife',
  target: 'chrome116',
  outdir: dist,
  logLevel: 'info',
  define: { __ENGINE_FILE__: JSON.stringify(engineFile) },
});

for (const file of ['manifest.json', 'popup.html', 'popup.css', 'offscreen.html']) {
  await copyFile(path.join(root, file), path.join(dist, file));
}

await mkdir(path.join(dist, 'engine'), { recursive: true });
await copyFile(chosen.js, path.join(dist, 'engine', engineFile));
await copyFile(chosen.wasm, path.join(dist, 'engine', path.basename(chosen.wasm)));

console.log(`Stockfish engine copied: ${engineFile}`);
