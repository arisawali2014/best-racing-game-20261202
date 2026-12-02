/**
 * Packages game/ and screenshots/ into the output directory and generates dossier.json
 * using vendor/makefun-game.ts. Prints a full refusal report and exits 1 on DossierError.
 */

import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIG = [0xff, 0xd8, 0xff];

function hasSignature(buf: Uint8Array, sig: readonly number[]): boolean {
  return buf.length >= sig.length && sig.every((b, i) => buf[i] === b);
}

/** Scans the target directory to surface every structural or cap violation alongside the DossierError. */
function collectProblems(outDir: string, primaryErr: DossierError): string[] {
  const problems: string[] = [
    primaryErr.limit
      ? `${primaryErr.message} [limit: ${primaryErr.limit}]`
      : primaryErr.message,
  ];
  const seen = new Set<string>(problems);
  const add = (msg: string): void => {
    if (!seen.has(msg)) {
      seen.add(msg);
      problems.push(msg);
    }
  };

  const gameDir = join(outDir, 'game');
  if (!existsSync(gameDir) || !lstatSync(gameDir).isDirectory()) {
    add('game/: missing directory or not a directory');
  } else {
    const indexFile = join(gameDir, 'index.html');
    if (!existsSync(indexFile) || !lstatSync(indexFile).isFile()) {
      add('game/index.html: missing required entry page');
    } else if (lstatSync(indexFile).size > 1024 * 1024) {
      add(`game/index.html: exceeds 1048576 byte page limit (${lstatSync(indexFile).size} bytes)`);
    }

    let entries = 0;
    let totalBytes = 0;
    const stack: string[] = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      const abs = rel === '' ? gameDir : join(gameDir, rel);
      for (const entry of readdirSync(abs, { withFileTypes: true })) {
        const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
        const full = join(gameDir, path);
        const st = lstatSync(full);
        entries++;
        if (Buffer.byteLength(path, 'utf8') > (CAPS.game_path_max_bytes ?? 1000)) {
          add(`game/${path}: path exceeds ${CAPS.game_path_max_bytes} UTF-8 bytes`);
        }
        if (st.isDirectory()) {
          stack.push(path);
        } else if (st.isFile()) {
          totalBytes += st.size;
        } else {
          add(`game/${path}: symbolic link or special file is not allowed`);
        }
      }
    }
    if (CAPS.game_max_files !== undefined && entries > CAPS.game_max_files) {
      add(`game/: ${entries} entries exceeds game_max_files (${CAPS.game_max_files})`);
    }
    if (CAPS.game_max_bytes !== undefined && totalBytes > CAPS.game_max_bytes) {
      add(`game/: ${totalBytes} bytes exceeds game_max_bytes (${CAPS.game_max_bytes})`);
    }
  }

  const shotsDir = join(outDir, 'screenshots');
  if (!existsSync(shotsDir) || !lstatSync(shotsDir).isDirectory()) {
    add('screenshots/: missing directory or not a directory');
  } else {
    const names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (names.length === 0) {
      add('screenshots/: contains no image files');
    }
    if (CAPS.screenshots && names.length > CAPS.screenshots.max) {
      add(`screenshots/: ${names.length} files exceeds screenshots.max (${CAPS.screenshots.max})`);
    }
    for (const name of names) {
      const bytes = new Uint8Array(readFileSync(join(shotsDir, name)));
      if (CAPS.screenshots && bytes.length > CAPS.screenshots.max_bytes) {
        add(`screenshots/${name}: ${bytes.length} bytes exceeds screenshots.max_bytes (${CAPS.screenshots.max_bytes})`);
      }
      if (!hasSignature(bytes, PNG_SIG) && !hasSignature(bytes, JPEG_SIG)) {
        add(`screenshots/${name}: file is neither valid PNG nor JPEG`);
      }
    }
  }

  return problems;
}

function main(): void {
  const rootDir = dirname(fileURLToPath(import.meta.url));
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

  mkdirSync(outDir, { recursive: true });

  for (const folder of ['game', 'screenshots'] as const) {
    const src = join(rootDir, folder);
    const dest = join(outDir, folder);
    rmSync(dest, { recursive: true, force: true });
    if (existsSync(src)) {
      cpSync(src, dest, { recursive: true, dereference: false });
    }
  }

  try {
    const dossierBytes = buildDossier(outDir, CAPS);
    writeFileSync(join(outDir, 'dossier.json'), dossierBytes);
    console.log(`Wrote ${join(outDir, 'dossier.json')} (${dossierBytes.length} bytes)`);
  } catch (err) {
    if (err instanceof DossierError) {
      const problems = collectProblems(outDir, err);
      console.error('Dossier refused:');
      for (const issue of problems) {
        console.error(`  - ${issue}`);
      }
      process.exit(1);
    }
    throw err;
  }
}

main();
