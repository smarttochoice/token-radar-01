// Token radar: one snapshot of the protocol universe in, one ranked board out.
//
// Reads the sealed snapshot from /input/snapshot.json, scores every protocol with the model in
// lib/model.ts, and writes the board, the dashboard data, the dashboard, the screenshots and the
// dossier to /output/. It runs no network, touches nothing outside /input and /output, and is
// deterministic: the same snapshot always builds the same board, byte for byte.
//
//   /output/board.json      the ranked board (the gate's board_file row)
//   /output/data.js         window.RADAR: the dashboard's dataset
//   /output/dashboard/     the page (index.html, app.css, app.js)
//   /output/screenshots/   three renders of the page
//   /output/dossier.json   buildDossier's bytes, written byte for byte (the gate's dossier_matches row)

import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildDossier } from './vendor/makefun-board.ts';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';

/** The sealed snapshot, as the harness mounts it. */
const INPUT = '/input/snapshot.json';
/** The output directory, as the harness mounts it. */
const OUTPUT = '/output';
/** The dossier's text cap, as the gate sets it: the judge reads at most this much source. */
const TEXT_MAX_BYTES = 65_536;

/** The repository's own directory: main.ts runs from the repo root, so dashboard/ and screenshots/ sit beside it. */
const REPO = import.meta.dirname;

/** Write the board, the dashboard data, the dashboard, the screenshots and the dossier. */
function main(): void {
  const snapshot = parseSnapshot(readFileSync(INPUT, 'utf8'));
  const { board, radar } = buildRadar(snapshot);
  const issue = boardIssue(board, snapshot);
  if (issue !== null) throw new Error(`board is not one the gate will take: ${issue}`);

  mkdirSync(OUTPUT, { recursive: true });
  writeFileSync(join(OUTPUT, 'board.json'), `${JSON.stringify(board)}\n`, 'utf8');
  writeFileSync(join(OUTPUT, 'data.js'), dataScript(radar), 'utf8');
  cpSync(join(REPO, 'dashboard'), join(OUTPUT, 'dashboard'), { recursive: true });
  cpSync(join(REPO, 'screenshots'), join(OUTPUT, 'screenshots'), { recursive: true });
  writeFileSync(join(OUTPUT, 'dossier.json'), buildDossier(OUTPUT, { text_max_bytes: TEXT_MAX_BYTES }));

  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  console.log(
    [
      `board: ${board.length} rows (watchlist ${snapshot.watchlist.length}, early ${early})`,
      `top: ${board[0]!.name} at $${board[0]!.implied_value_usd.toLocaleString('en-US')}`,
      `floor: ${board[board.length - 1]!.name} at $${board[board.length - 1]!.implied_value_usd.toLocaleString('en-US')}`,
      `live: ${radar.live.length} protocols already trade`,
      `dossier: ${TEXT_MAX_BYTES} text bytes`,
    ].join('\n'),
  );
}

main();
