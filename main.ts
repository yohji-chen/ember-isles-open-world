// Ember Isles hand-in program (Node 22, standard library only).
// Copies game/ and screenshots/ beside this file into the output
// directory and writes dossier.json with the kit's vendored library,
// exactly as the make.fun grader expects. Deterministic: the same
// repository always produces the same bytes.
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('Ember Isles dossier written to', join(out, 'dossier.json'));
} catch (err) {
  if (err instanceof DossierError) {
    console.error('Dossier refused:', err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
