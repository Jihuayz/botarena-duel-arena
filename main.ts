// BotArena entry program (Node 22, standard library only).
//
// The app itself is the static site under game/ (index.html plus ES
// modules, no build step, no network request). This program hands it
// in: it copies game/ and screenshots/ from beside this file into the
// output directory and writes dossier.json there with the vendored
// make.fun library, under the scorer's caps.
//
// Locally:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Play it:  node serve.ts   then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Fail loudly here, not in the grader, if a deliverable went missing.
for (const required of ['game/index.html', 'game/src/engine.js', 'game/src/bots.js',
  'game/src/app.js', 'screenshots/1-arena.png', 'screenshots/2-replay.png',
  'screenshots/3-leaderboard.png', 'screenshots/4-compare.png']) {
  if (!existsSync(join(here, required))) throw new Error(`missing deliverable: ${required}`);
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps: four screenshots at most, each at most 256 KiB;
// the game tree and its paths stay far below their limits.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('BotArena handed in: game/, screenshots/ and dossier.json written.');
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
