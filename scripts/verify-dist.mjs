import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const dist = path.resolve('dist');
const manifest = JSON.parse(await readFile(path.join(dist, 'manifest.json'), 'utf8'));

const files = new Set([
  'manifest.json', 'background.js', 'content.js', 'bridge-main.js',
  'popup.html', 'popup.js', 'popup.css', 'offscreen.html', 'offscreen.js',
]);

for (const cs of manifest.content_scripts ?? []) {
  for (const js of cs.js ?? []) files.add(js);
}

for (const file of files) {
  await access(path.join(dist, file));
}

const engineFiles = await readdir(path.join(dist, 'engine'));
if (!engineFiles.some((f) => f.endsWith('.js'))) {
  throw new Error('dist/engine has no Stockfish JS file');
}
if (!engineFiles.some((f) => f.endsWith('.wasm'))) {
  throw new Error('dist/engine has no Stockfish WASM file');
}

console.log('dist verification passed');
