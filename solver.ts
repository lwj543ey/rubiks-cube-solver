// Kociemba two-phase search, strengthened into a multi-decomposition solver.
//
// The coordinate system, move tables and pruning tables are Herbert Kociemba's two-phase machinery
// in the form cubejs 1.3.2 gives it (MIT; see LICENSE): phase 1 drives (flip, twist, slice) to the
// subgroup <U, D, R2, F2, L2, B2>, phase 2 finishes inside it with (URtoDF, URFtoDLF, slice, parity).
//
// What is different from a plain two-phase solver (and from the house baseline, which takes the
// first solution of a single decomposition):
//   * the cube is solved under six decompositions - the three axis rotations of cube.ts, each on
//     the cube and on its inverse - because a scramble that decomposes badly on one axis often
//     decomposes well on another;
//   * every decomposition keeps searching after its first solution: phase-1 prefixes are enumerated
//     by increasing length and each is finished with an optimal phase 2, all against one shared
//     incumbent length, so any solution found anywhere tightens the search everywhere;
//   * the search is driven by a deterministic node budget, never by the clock, so two runs of the
//     program on the same input write byte-identical output.

import {
  BASIC, ROTATION_LIST, inverseCube, invertMoves, rotateCube, unrotateMoves,
} from './cube.ts';
import type { Cubie } from './cube.ts';

// ---------------------------------------------------------------- coordinates

const Cnk = (n: number, k: number): number => {
  if (n < k) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) {
    s *= i;
    s /= j;
  }
  return s;
};
const factorial = (n: number): number => {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
};
const rotateLeft = (a: number[], l: number, r: number): void => {
  const t = a[l];
  for (let i = l; i < r; i++) a[i] = a[i + 1];
  a[r] = t;
};
const rotateRight = (a: number[], l: number, r: number): void => {
  const t = a[r];
  for (let i = r; i > l; i--) a[i] = a[i - 1];
  a[l] = t;
};

interface PermIndex {
  get(cube: Cubie): number;
  set(cube: Cubie, index: number): void;
}

/** Permutation index of the cubies start..end of the corners or the edges (Lehmer code + combination). */
function permutationIndex(corners: boolean, start: number, end: number, fromEnd = false): PermIndex {
  const maxOur = end - start;
  const maxB = factorial(maxOur + 1);
  const maxAll = corners ? 7 : 11;
  const our = new Array<number>(maxOur + 1).fill(0);
  return {
    set(cube: Cubie, index: number) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB;
      let a = (index / maxB) | 0;
      const perm = corners ? cube.cp : cube.ep;
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) {
        let k = b % (j + 1);
        b = (b / (j + 1)) | 0;
        while (k > 0) {
          rotateRight(our, 0, j);
          k--;
        }
      }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) {
          const c = Cnk(maxAll - j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[maxOur - x];
            a -= c;
            x--;
          }
        }
      } else {
        for (let j = maxAll; j >= 0; j--) {
          const c = Cnk(j, x + 1);
          if (a - c >= 0) {
            perm[j] = our[x];
            a -= c;
            x--;
          }
        }
      }
    },
    get(cube: Cubie) {
      const perm = corners ? cube.cp : cube.ep;
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0;
      let b = 0;
      let x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(maxAll - j, x + 1);
            our[maxOur - x] = perm[j];
            x++;
          }
        }
      } else {
        for (let j = 0; j <= maxAll; j++) {
          if (start <= perm[j] && perm[j] <= end) {
            a += Cnk(j, x + 1);
            our[x] = perm[j];
            x++;
          }
        }
      }
      for (let j = maxOur; j >= 0; j--) {
        let k = 0;
        while (our[j] !== start + j) {
          rotateLeft(our, 0, j);
          k++;
        }
        b = (j + 1) * b + k;
      }
      return a * maxB + b;
    },
  };
}

interface Coord {
  get(cube: Cubie): number;
  set(cube: Cubie, index: number): void;
}

const COORD: Record<'twist' | 'flip' | 'URFtoDLF' | 'URtoUL' | 'UBtoDF' | 'URtoDF' | 'FRtoBR', Coord> = {
  twist: {
    set(cube: Cubie, twist: number) {
      let parity = 0;
      for (let i = 6; i >= 0; i--) {
        const ori = twist % 3;
        twist = (twist / 3) | 0;
        cube.co[i] = ori;
        parity += ori;
      }
      cube.co[7] = (3 - (parity % 3)) % 3;
    },
    get(cube: Cubie) {
      let v = 0;
      for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i];
      return v;
    },
  },
  flip: {
    set(cube: Cubie, flip: number) {
      let parity = 0;
      for (let i = 10; i >= 0; i--) {
        const ori = flip % 2;
        flip = (flip / 2) | 0;
        cube.eo[i] = ori;
        parity += ori;
      }
      cube.eo[11] = (2 - (parity % 2)) % 2;
    },
    get(cube: Cubie) {
      let v = 0;
      for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i];
      return v;
    },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const cornerParity = (cube: Cubie): number => {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
};

// ---------------------------------------------------------------- tables

const N_TWIST = 2187;
const N_FLIP = 2048;
const N_SLICE1 = 495;
const N_SLICE2 = 24;
const N_URFtoDLF = 20160;
const N_URtoDF = 20160;
const N_URtoUL = 1320;
const N_UBtoDF = 1320;

const PARITY_MOVE: number[][] = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2. */
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

/** Moves allowed after a move of face `last` (6 = none yet): no face twice running, and opposite
 *  faces only in the order U before D, R before L, F before B, which removes commutative duplicates. */
const NEXT1: Int8Array[] = Array.from({ length: 7 }, (_, last) => {
  const out: number[] = [];
  for (let face = 0; face < 6; face++) {
    if (last === 6 || (face !== last && face !== last - 3)) for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  }
  return Int8Array.from(out);
});
const NEXT2: Int8Array[] = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

interface Tables {
  ready: boolean;
  twist: Int32Array; flip: Int32Array; FRtoBR: Int32Array;
  URFtoDLF: Int32Array; URtoDF: Int32Array; URtoUL: Int32Array; UBtoDF: Int32Array;
  merge: Int32Array;
  sliceTwist: Uint8Array; sliceFlip: Uint8Array;
  sliceURFtoDLFParity: Uint8Array; sliceURtoDFParity: Uint8Array;
  flipTwist: Uint8Array;
}

const T = { ready: false } as Tables;

function blankCube(): Cubie {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

function moveTable(corners: boolean, coord: keyof typeof COORD, size: number): Int32Array {
  const table = new Int32Array(size * 18);
  const cube = blankCube();
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        if (corners) {
          const cp = new Array<number>(8);
          const co = new Array<number>(8);
          const mv = BASIC[j];
          for (let to = 0; to < 8; to++) {
            const from = mv.cp[to];
            cp[to] = cube.cp[from];
            co[to] = (cube.co[from] + mv.co[to]) % 3;
          }
          cube.cp = cp;
          cube.co = co;
        } else {
          const ep = new Array<number>(12);
          const eo = new Array<number>(12);
          const mv = BASIC[j];
          for (let to = 0; to < 12; to++) {
            const from = mv.ep[to];
            ep[to] = cube.ep[from];
            eo[to] = (cube.eo[from] + mv.eo[to]) % 2;
          }
          cube.ep = ep;
          cube.eo = eo;
        }
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      // one more quarter turn restores the coordinate for the next face
      if (corners) {
        const mv = BASIC[j];
        const cp = new Array<number>(8);
        const co = new Array<number>(8);
        for (let to = 0; to < 8; to++) {
          const from = mv.cp[to];
          cp[to] = cube.cp[from];
          co[to] = (cube.co[from] + mv.co[to]) % 3;
        }
        cube.cp = cp;
        cube.co = co;
      } else {
        const mv = BASIC[j];
        const ep = new Array<number>(12);
        const eo = new Array<number>(12);
        for (let to = 0; to < 12; to++) {
          const from = mv.ep[to];
          ep[to] = cube.ep[from];
          eo[to] = (cube.eo[from] + mv.eo[to]) % 2;
        }
        cube.ep = ep;
        cube.eo = eo;
      }
    }
  }
  return table;
}

/** Exact distance-to-zero for every state, by breadth-first search from state 0 over `next`. */
function pruningTable(size: number, moves: number[], next: (i: number, m: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = table[cur] + 1;
    for (const m of moves) {
      const j = next(cur, m);
      if (table[j] === 255) {
        table[j] = d;
        queue[tail++] = j;
      }
    }
  }
  return table;
}

/** Builds every move and pruning table once (about a second). */
export function initTables(): void {
  if (T.ready) return;
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', 11880);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  T.merge = new Int32Array(336 * 336);
  const a = blankCube();
  const b = blankCube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x);
      COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) {
        if (a.ep[i] !== -1) {
          if (b.ep[i] !== -1) {
            v = -1;
            break;
          }
          b.ep[i] = a.ep[i];
        }
      }
      T.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  const all = Array.from({ length: 18 }, (_, m) => m);
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, all, (i, m) => {
    const slice = i % N_SLICE1;
    const twist = (i / N_SLICE1) | 0;
    return T.twist[twist * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, all, (i, m) => {
    const slice = i % N_SLICE1;
    const flip = (i / N_SLICE1) | 0;
    return T.flip[flip * 18 + m] * N_SLICE1 + ((T.FRtoBR[slice * 24 * 18 + m] / 24) | 0);
  });
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const parity = i % 2;
    const slice = ((i / 2) | 0) % N_SLICE2;
    const c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[slice * 18 + m]) * 2 + PARITY_MOVE[parity][m];
  });
  // The joint orientation table: the exact distance to orient every cubie (flip and twist together,
  // slice ignored), by breadth-first search over the combined coordinate. It binds phase 1 harder
  // than either slice table alone whenever the two orientations interact.
  {
    const size = N_FLIP * N_TWIST;
    const table = new Uint8Array(size).fill(255);
    table[0] = 0;
    const queue = new Int32Array(size);
    let head = 0;
    let tail = 0;
    queue[tail++] = 0;
    while (head < tail) {
      const cur = queue[head++];
      const d = table[cur] + 1;
      const flip = (cur / N_TWIST) | 0;
      const twist = cur % N_TWIST;
      const fb = flip * 18;
      const tb = twist * 18;
      for (let m = 0; m < 18; m++) {
        const j = T.flip[fb + m] * N_TWIST + T.twist[tb + m];
        if (table[j] === 255) {
          table[j] = d;
          queue[tail++] = j;
        }
      }
    }
    T.flipTwist = table;
  }
  T.ready = true;
}

// ---------------------------------------------------------------- one decomposition's search

export interface SearchResult {
  moves: number[] | null;
  nodes: number;
}

/**
 * The shortest solution of `cube` (in this frame) the search finds with total length at most
 * maxLength, spending at most nodeBudget search nodes. Phase 1 is enumerated by increasing length;
 * each phase-1 prefix is finished by an optimal phase 2 within the room the incumbent leaves.
 */
export function solveFrame(cube: Cubie, maxLength: number, nodeBudget: number): SearchResult {
  initTables();
  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip: number, twist: number, slice: number): number =>
    Math.max(
      T.sliceFlip[N_SLICE1 * flip + slice],
      T.sliceTwist[N_SLICE1 * twist + slice],
      T.flipTwist[flip * N_TWIST + twist],
    );
  const dist2 = (urtodf: number, urftodlf: number, frtobr: number, parity: number): number =>
    Math.max(
      T.sliceURtoDFParity[(N_SLICE2 * urtodf + frtobr) * 2 + parity],
      T.sliceURFtoDLFParity[(N_SLICE2 * urftodlf + frtobr) * 2 + parity],
    );

  function phase2(depth: number, togo: number, urtodf: number, urftodlf: number, frtobr: number, parity: number, last: number): boolean {
    if (++spent > nodeBudget) {
      stop = true;
      return false;
    }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    let urftodlf = urftodlf0;
    let frtobr = frtobr0;
    let parity = parity0;
    let urtoul = urtoul0;
    let ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m];
      frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = T.URtoUL[urtoul * 18 + m];
      ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, slice: number, last: number): void {
    if (++spent > nodeBudget) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.flip[flip * 18 + m], T.twist[twist * 18 + m], (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0, (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodeBudget) };
}

// ---------------------------------------------------------------- the multi-decomposition driver

/** The six frames a cube is solved under, in the order they are tried: axis 0, 1, 2, then inverses. */
const FRAMES: { axis: number; inverted: boolean }[] = [
  { axis: 0, inverted: false },
  { axis: 1, inverted: false },
  { axis: 2, inverted: false },
  { axis: 0, inverted: true },
  { axis: 1, inverted: true },
  { axis: 2, inverted: true },
];

/** Solves one frame's cube and maps the moves back to the original cube's frame. */
function solveVariant(cube: Cubie, axis: number, inverted: boolean, maxLength: number, nodeBudget: number): SearchResult {
  const rot = ROTATION_LIST[axis];
  const framed = rotateCube(cube, rot);
  const target = inverted ? inverseCube(framed) : framed;
  const r = solveFrame(target, maxLength, nodeBudget);
  if (r.moves === null) return r;
  const unframed = inverted ? invertMoves(r.moves) : r.moves;
  return { moves: unrotateMoves(unframed, rot), nodes: r.nodes };
}

export interface SolveOutcome {
  moves: number[] | null;
  nodes: number;
}

/**
 * Solves `cube` under all six decompositions against one shared node budget. Rounds alternate
 * between finding an incumbent quickly (small slices, up to 22 moves) and improving it (growing
 * slices, capped one under the incumbent). A solution of 14 or fewer moves scores the maximum
 * against any par in this competition, so the search stops there.
 */
export function solveCube(cube: Cubie, totalNodeBudget: number): SolveOutcome {
  initTables();
  let best: number[] | null = null;
  let bestLen = 23; // one past the longest solution worth accepting while no incumbent exists
  let spent = 0;

  const runPass = (slice: number, cap: number): void => {
    for (const frame of FRAMES) {
      if (spent >= totalNodeBudget || bestLen <= 14) return;
      const budget = Math.min(slice, totalNodeBudget - spent);
      if (budget <= 0) return;
      const r = solveVariant(cube, frame.axis, frame.inverted, Math.min(cap, bestLen - 1), budget);
      spent += r.nodes;
      if (r.moves !== null && r.moves.length < bestLen) {
        best = r.moves;
        bestLen = r.moves.length;
      }
    }
  };

  // Round 1: a cheap incumbent from every frame (cap 22, the baseline's length).
  runPass(Math.max(20_000, (totalNodeBudget * 0.06) | 0), 22);
  // Later rounds: growing slices, always hunting one move under the shared incumbent. A frame
  // whose tree under the cap is exhausted returns its unused nodes to the pool.
  let slice = Math.max(50_000, (totalNodeBudget * 0.11) | 0);
  while (spent < totalNodeBudget && bestLen > 14) {
    const before = spent;
    runPass(slice, bestLen - 1);
    if (spent === before) break;
    slice *= 2;
  }
  // No frame produced anything (a budget far too small, or a pathological cube): one plain,
  // generous single-frame search as the safety net.
  if (best === null) {
    const r = solveVariant(cube, 0, false, 24, Math.max(totalNodeBudget, 5_000_000));
    spent += r.nodes;
    best = r.moves;
  }
  return { moves: best === null ? null : best.slice(), nodes: spent };
}
