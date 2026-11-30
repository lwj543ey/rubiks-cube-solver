// Entry point: reads every <id>/cube.txt under $MAKEFUN_INPUT_DIR, solves each cube with the
// multi-decomposition two-phase solver (solver.ts), and writes <id>/solution.txt under
// $MAKEFUN_OUTPUT_DIR. No arguments, no stdin, no network; the search counts nodes, never the
// clock, so the same input always produces the same bytes.
//
// Local run on the practice set:
//   mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { applyMoves, cloneCube, fromFacelets, isSolved, moveName } from './cube.ts';
import { initTables, solveCube, solveFrame } from './solver.ts';

/** Search nodes one cube may spend across all six decompositions (calibrated for the time limit). */
const NODE_BUDGET_PER_CUBE = 15_000_000;

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

initTables();

for (const id of readdirSync(I).sort()) {
  let solution = '';
  try {
    const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    let moves = solveCube(cube, NODE_BUDGET_PER_CUBE).moves;
    // Verify before writing: a written solution that does not solve scores the same as an empty
    // one, but a wrong answer must never displace the fallback search.
    if (moves === null || !isSolved(applyMoves(cloneCube(cube), moves))) {
      const fallback = solveFrame(cube, 24, 20_000_000);
      moves = fallback.moves !== null && isSolved(applyMoves(cloneCube(cube), fallback.moves)) ? fallback.moves : null;
    }
    if (moves !== null) solution = moves.map(moveName).join(' ');
  } catch {
    solution = '';
  }
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), solution + '\n');
}
