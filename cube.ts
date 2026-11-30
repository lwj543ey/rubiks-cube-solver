// Cubie model of the 3x3x3 cube, facelet conversion, whole-cube rotations and cube inversion.
//
// The cubie definitions (corner/edge numbering, facelet tables, the six basic turns) are the standard
// ones of the Kociemba/cubejs family (cubejs 1.3.2, MIT, Petri Lehtinen / Ludovic Fernandez); the
// facelet order is U1..9 R1..9 F1..9 D1..9 L1..9 B1..9, each face read row by row as seen from outside.
//
// Moves are numbered 0..17: face * 3 + power, faces in the order U R F D L B, power 0 a clockwise
// quarter turn, 1 a half turn, 2 a counter-clockwise quarter turn (half-turn metric).

export const FACES = 'URFDLB';

const [URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB] = [0, 1, 2, 3, 4, 5, 6, 7];
const [UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export interface Cubie {
  cp: number[]; co: number[]; ep: number[]; eo: number[];
}

/** The six face turns as cubie permutations and orientation changes. */
export const BASIC: Cubie[] = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export function solvedCube(): Cubie {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function cloneCube(c: Cubie): Cubie {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

/** c := c * m on the corners (the composition the basic turns use). */
export function cornerMultiply(c: Cubie, m: Cubie): void {
  const cp = new Array<number>(8);
  const co = new Array<number>(8);
  for (let to = 0; to < 8; to++) {
    const from = m.cp[to];
    cp[to] = c.cp[from];
    co[to] = (c.co[from] + m.co[to]) % 3;
  }
  c.cp = cp;
  c.co = co;
}

/** c := c * m on the edges. */
export function edgeMultiply(c: Cubie, m: Cubie): void {
  const ep = new Array<number>(12);
  const eo = new Array<number>(12);
  for (let to = 0; to < 12; to++) {
    const from = m.ep[to];
    ep[to] = c.ep[from];
    eo[to] = (c.eo[from] + m.eo[to]) % 2;
  }
  c.ep = ep;
  c.eo = eo;
}

/** Applies move number m (face * 3 + power) to c, in place. */
export function turn(c: Cubie, m: number): void {
  const face = BASIC[(m / 3) | 0];
  for (let k = 0; k <= m % 3; k++) {
    cornerMultiply(c, face);
    edgeMultiply(c, face);
  }
}

export function applyMoves(c: Cubie, moves: number[]): Cubie {
  for (const m of moves) turn(c, m);
  return c;
}

export function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

/** The inverse cube state: applying it after c (or c after it) gives the solved cube. */
export function inverseCube(c: Cubie): Cubie {
  const inv: Cubie = {
    cp: new Array<number>(8), co: new Array<number>(8),
    ep: new Array<number>(12), eo: new Array<number>(12),
  };
  for (let i = 0; i < 8; i++) {
    inv.cp[c.cp[i]] = i;
    inv.co[c.cp[i]] = (3 - c.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    inv.ep[c.ep[i]] = i;
    inv.eo[c.ep[i]] = c.eo[i];
  }
  return inv;
}

/** The move sequence that undoes `moves`: reversed, each power inverted (quarter <-> counter-quarter). */
export function invertMoves(moves: number[]): number[] {
  const out = new Array<number>(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const m = moves[moves.length - 1 - i];
    const power = m % 3;
    out[i] = m - power + (power === 1 ? 1 : power === 0 ? 2 : 0);
  }
  return out;
}

export function toFacelets(c: Cubie): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  }
  return out.join('');
}

/** The cube a facelet string names, or null when it names none. */
export function fromFacelets(s: string): Cubie | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

export const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------- whole-cube rotations
//
// Each facelet is given a 3D position and an outward normal (+x = R, +y = U, +z = F), matching the
// net in the header of the model above. A rotation is a signed permutation matrix M of determinant
// +1 applied to positions and normals alike; the rotated cube's facelet at (p, n) is the original
// cube's facelet at (M^-1 p, M^-1 n), and a move of the rotated cube on the face with normal n'
// is the original cube's move on the face with normal M^-1 n' (proper rotations keep clockwise
// clockwise). The three rotations move each pair of opposite faces onto the U/D positions, which
// is what gives the two-phase search its three different decompositions of the same cube.

type Vec = [number, number, number];
type Mat = [Vec, Vec, Vec];

const matVec = (m: Mat, v: Vec): Vec => [
  m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
  m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
  m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
];

/** Facelet position and normal per face, rows r and columns c as read in the net. */
function faceletGeom(face: number, r: number, c: number): { pos: Vec; normal: Vec } {
  switch (face) {
    case 0: return { pos: [c - 1, 1, r - 1], normal: [0, 1, 0] };        // U: rows run B -> F
    case 1: return { pos: [1, 1 - r, 1 - c], normal: [1, 0, 0] };        // R: columns run F -> B
    case 2: return { pos: [c - 1, 1 - r, 1], normal: [0, 0, 1] };        // F
    case 3: return { pos: [c - 1, -1, 1 - r], normal: [0, -1, 0] };      // D: rows run F -> B
    case 4: return { pos: [-1, 1 - r, c - 1], normal: [-1, 0, 0] };      // L: columns run B -> F
    default: return { pos: [1 - c, 1 - r, -1], normal: [0, 0, -1] };     // B: columns run R -> L
  }
}

const FACE_NORMALS: Vec[] = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const normalKey = (n: Vec): string => n.join(',');
const faceOfNormal = new Map<string, number>(FACE_NORMALS.map((n, i) => [normalKey(n), i]));

/** The three axis rotations: 0 keeps U/D on the axis, 1 brings F/B there, 2 brings R/L there. */
const ROTATIONS: { m: Mat; minv: Mat }[] = [
  { m: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], minv: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] },
  { m: [[1, 0, 0], [0, 0, -1], [0, 1, 0]], minv: [[1, 0, 0], [0, 0, 1], [0, -1, 0]] },
  { m: [[0, -1, 0], [1, 0, 0], [0, 0, 1]], minv: [[0, 1, 0], [-1, 0, 0], [0, 0, 1]] },
];

export interface Rotation {
  /** perm[i] = the original facelet index that lands at rotated facelet index i. */
  perm: number[];
  /** faceMap[f'] = the original face index a move on rotated face f' corresponds to. */
  faceMap: number[];
}

function buildRotation(minv: Mat): Rotation {
  const byKey = new Map<string, number>();
  for (let face = 0; face < 6; face++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const g = faceletGeom(face, r, c);
        byKey.set(g.pos.join(',') + '|' + g.normal.join(','), face * 9 + r * 3 + c);
      }
    }
  }
  const perm = new Array<number>(54);
  for (let face = 0; face < 6; face++) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const g = faceletGeom(face, r, c);
        const p = matVec(minv, g.pos);
        const n = matVec(minv, g.normal);
        const src = byKey.get(p.join(',') + '|' + n.join(','));
        if (src === undefined) throw new Error('rotation geometry is inconsistent');
        perm[face * 9 + r * 3 + c] = src;
      }
    }
  }
  const faceMap = new Array<number>(6);
  for (let fp = 0; fp < 6; fp++) {
    const orig = faceOfNormal.get(normalKey(matVec(minv, FACE_NORMALS[fp])));
    if (orig === undefined) throw new Error('rotation face map is inconsistent');
    faceMap[fp] = orig;
  }
  return { perm, faceMap };
}

export const ROTATION_LIST: Rotation[] = ROTATIONS.map((r) => buildRotation(r.minv));

/**
 * The cube seen after rotating `cube` by rotation `rot`: the facelets move with the rotation, then
 * the colours are renamed by where the centres landed (the colour now on U is called U, and so on),
 * which puts the centres back at their home faces. The result is the same physical cube described
 * in the rotated frame; its moves are the rotated frame's face turns.
 */
export function rotateCube(cube: Cubie, rot: Rotation): Cubie {
  const s = toFacelets(cube);
  const moved = new Array<string>(54);
  for (let i = 0; i < 54; i++) moved[i] = s[rot.perm[i]];
  const rename = new Map<string, string>();
  for (let fp = 0; fp < 6; fp++) rename.set(moved[9 * fp + 4], FACES[fp]);
  const renamed = moved.map((ch) => rename.get(ch)!).join('');
  const rotated = fromFacelets(renamed);
  if (rotated === null) throw new Error('a rotated cube names no cube');
  return rotated;
}

/** Maps moves made on the rotated cube back to moves of the original cube. */
export function unrotateMoves(moves: number[], rot: Rotation): number[] {
  return moves.map((m) => rot.faceMap[(m / 3) | 0] * 3 + (m % 3));
}
