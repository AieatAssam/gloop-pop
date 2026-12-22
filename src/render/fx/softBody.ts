// SG §9.13: one spring lattice per gloop, so jelly dents, bulges and wobbles as a single soft body.
// spec-note: replaces the column strips and per-gloop scale of SG §9.13.e–f. Every squash, push and poke now goes through this lattice.

/** Lattice nodes per cell edge. */
const NODES = 2;
const SUBSTEP = 1 / 240;
const MAX_STEPS = 12;
/** Largest displacement of a node, in cells. */
const LIMIT = 0.62;
const SLEEP_OFFSET = 0.006;
const SLEEP_SPEED = 0.06;
const PINCH_WIDTH = 0.66; const HOLD_WIDTH = 0.72;

export interface Hold { x: number; y: number; pullX: number; pullY: number; strength: number }
export interface Offset { x: number; y: number }

export interface SoftBody {
  readonly row: number;
  readonly col: number;
  readonly width: number;
  readonly height: number;
  /** False when the body is at rest and can be drawn from the sprite cache. */
  readonly awake: boolean;
  readonly hold: Hold | undefined;
  /** The mark of a finger: the hold itself, or what is left of it just after release. */
  readonly dent: Hold | undefined;
  step(dtSeconds: number): void;
  /** Displacement at a point, in cells. The point uses the same cell coordinates as the gloop. */
  sample(x: number, y: number, out: Offset): Offset;
  /** Squashed flat by a landing: the top keeps falling and the sides bulge out. */
  land(amount: number, towardX?: number): void;
  /** A shove that enters at one point and travels through the body. */
  push(x: number, y: number, vx: number, vy: number): void;
  /** Pushes everything away from a point. `reach` is how fast the push fades with distance, in square cells. */
  swell(x: number, y: number, amount: number, reach: number): void;
  /** A small, uneven shiver. The seed picks its shape. */
  shiver(amount: number, seed: number): void;
  /** Acceleration of the hand that carries the body, in cells per second squared. */
  drag(ax: number, ay: number): void;
  press(x: number, y: number): void;
  pull(x: number, y: number): void;
  release(): void;
  /** Moves one lattice node, as a neighbour does when it leans on this body. */
  nudge(node: number, dx: number, dy: number, speed: number): void;
  /** Copies the motion of another body wherever both share lattice nodes. */
  inherit(other: SoftBody): void;
  readonly state: { readonly ux: Float32Array; readonly uy: Float32Array; readonly vx: Float32Array; readonly vy: Float32Array; readonly live: Uint8Array; readonly cols: number; readonly rows: number };
}

/** Wobbles per second: small gloops quiver fast, big ones roll. */
export function wobbleFrequency(cellCount: number): number { return 5.6 / Math.max(1, cellCount) ** 0.17; }

export function createSoftBody(cells: readonly number[]): SoftBody {
  let minRow = 8; let minCol = 8; let maxRow = 0; let maxCol = 0;
  for (const cell of cells) { const row = Math.floor(cell / 8); const col = cell % 8; minRow = Math.min(minRow, row); minCol = Math.min(minCol, col); maxRow = Math.max(maxRow, row); maxCol = Math.max(maxCol, col); }
  const width = maxCol - minCol + 1; const height = maxRow - minRow + 1; const cols = width * NODES + 1; const rows = height * NODES + 1; const total = cols * rows;
  const ux = new Float32Array(total); const uy = new Float32Array(total); const vx = new Float32Array(total); const vy = new Float32Array(total); const live = new Uint8Array(total);
  for (const cell of cells) { const row = (Math.floor(cell / 8) - minRow) * NODES; const col = (cell % 8 - minCol) * NODES; for (let r = 0; r <= NODES; r += 1) for (let c = 0; c <= NODES; c += 1) live[(row + r) * cols + col + c] = 1; }
  const fx = new Float32Array(total); const fy = new Float32Array(total);
  const omega = 2 * Math.PI * wobbleFrequency(cells.length); const home = omega * omega; const link = 620; const damp = 2 * 0.1 * omega; const linkDamp = 3.2; const volume = home * 0.9;
  const midX = width / 2; const midY = height / 2;
  let spreadX = 0; let spreadY = 0;
  for (let i = 0; i < total; i += 1) if (live[i]) { spreadX += ((i % cols) / NODES - midX) ** 2; spreadY += (Math.floor(i / cols) / NODES - midY) ** 2; }
  let awake = false; let carry = 0; let accelX = 0; let accelY = 0;
  const held: Hold = { x: 0, y: 0, pullX: 0, pullY: 0, strength: 0 }; let holding = false;

  const substep = (dt: number): void => {
    // Jelly keeps its volume: squashing one way makes it bulge the other way.
    let strainX = 0; let strainY = 0;
    for (let i = 0; i < total; i += 1) if (live[i]) { strainX += ux[i]! * ((i % cols) / NODES - midX); strainY += uy[i]! * (Math.floor(i / cols) / NODES - midY); }
    const swell = strainX / spreadX + strainY / spreadY - (holding ? 0.17 * held.strength : 0);
    if (holding) held.strength += (1 - held.strength) * Math.min(1, dt * 26); else if (held.strength > 0) { const ease = Math.exp(-dt * 15); held.strength *= ease; held.pullX *= ease; held.pullY *= ease; }
    for (let i = 0; i < total; i += 1) {
      if (!live[i]) continue;
      const c = i % cols; const r = Math.floor(i / cols); const x = c / NODES; const y = r / NODES;
      let sumX = 0; let sumY = 0; let slowX = 0; let slowY = 0;
      if (c > 0 && live[i - 1]) { sumX += ux[i - 1]! - ux[i]!; sumY += uy[i - 1]! - uy[i]!; slowX += vx[i - 1]! - vx[i]!; slowY += vy[i - 1]! - vy[i]!; }
      if (c < cols - 1 && live[i + 1]) { sumX += ux[i + 1]! - ux[i]!; sumY += uy[i + 1]! - uy[i]!; slowX += vx[i + 1]! - vx[i]!; slowY += vy[i + 1]! - vy[i]!; }
      if (r > 0 && live[i - cols]) { sumX += ux[i - cols]! - ux[i]!; sumY += uy[i - cols]! - uy[i]!; slowX += vx[i - cols]! - vx[i]!; slowY += vy[i - cols]! - vy[i]!; }
      if (r < rows - 1 && live[i + cols]) { sumX += ux[i + cols]! - ux[i]!; sumY += uy[i + cols]! - uy[i]!; slowX += vx[i + cols]! - vx[i]!; slowY += vy[i + cols]! - vy[i]!; }
      // The foot grips the tray and the top swings free.
      let grip = home * (0.72 + 0.75 * y / height); let near = 0; let dx = 0; let dy = 0;
      // While a finger holds one spot, the rest of the body sticks to the tray, so a pull stretches it instead of sliding it.
      if (holding) { dx = minCol + x - held.x; dy = minRow + y - held.y; near = Math.exp(-(dx * dx + dy * dy) / (2 * HOLD_WIDTH * HOLD_WIDTH)); grip *= 1 + 1.6 * (1 - near); }
      let ax = -grip * ux[i]! + link * sumX - damp * vx[i]! + linkDamp * slowX - volume * swell * (x - midX) - accelX * (0.55 + 0.45 * Math.abs(y - midY) / Math.max(0.5, midY));
      let ay = -grip * uy[i]! + link * sumY - damp * vy[i]! + linkDamp * slowY - volume * swell * (y - midY) - accelY * (0.55 + 0.45 * Math.abs(x - midX) / Math.max(0.5, midX));
      if (holding) {
        const wide = 1 / PINCH_WIDTH; const pinch = 0.34 * wide * Math.exp(0.5 - (dx * dx + dy * dy) * wide * wide / 2) * held.strength;
        const stiff = 5200 * near; const soak = 70 * near;
        ax += stiff * (dx * pinch + held.pullX - ux[i]!) - soak * vx[i]!; ay += stiff * (dy * pinch + held.pullY - uy[i]!) - soak * vy[i]!;
      }
      fx[i] = ax; fy[i] = ay;
    }
    for (let i = 0; i < total; i += 1) if (live[i]) {
      vx[i] = vx[i]! + fx[i]! * dt; vy[i] = vy[i]! + fy[i]! * dt; ux[i] = ux[i]! + vx[i]! * dt; uy[i] = uy[i]! + vy[i]! * dt;
      const reach = Math.hypot(ux[i]!, uy[i]!); if (reach > LIMIT) { const cut = LIMIT / reach; ux[i] = ux[i]! * cut; uy[i] = uy[i]! * cut; vx[i] = vx[i]! * 0.6; vy[i] = vy[i]! * 0.6; }
    }
  };

  const at = (field: Float32Array, c: number, r: number): number => { const cc = c < 0 ? 0 : c >= cols ? cols - 1 : c; const rr = r < 0 ? 0 : r >= rows ? rows - 1 : r; return field[rr * cols + cc]!; };
  const body: SoftBody = {
    row: minRow, col: minCol, width, height,
    get awake() { return awake; },
    get hold() { return holding ? held : undefined; },
    get dent() { return held.strength > 0.02 ? held : undefined; },
    state: { ux, uy, vx, vy, live, cols, rows },
    step(dtSeconds) {
      if (!awake) return;
      carry = Math.min(SUBSTEP * MAX_STEPS, carry + Math.max(0, dtSeconds));
      while (carry >= SUBSTEP) { substep(SUBSTEP); carry -= SUBSTEP; }
      if (holding || accelX || accelY) return;
      let offset = 0; let speed = 0; for (let i = 0; i < total; i += 1) { offset = Math.max(offset, Math.abs(ux[i]!), Math.abs(uy[i]!)); speed = Math.max(speed, Math.abs(vx[i]!), Math.abs(vy[i]!)); }
      if (offset < SLEEP_OFFSET && speed < SLEEP_SPEED) { ux.fill(0); uy.fill(0); vx.fill(0); vy.fill(0); held.strength = 0; awake = false; carry = 0; }
    },
    sample(x, y, out) {
      // A cubic B-spline over the lattice keeps the outline smooth between nodes.
      const gx = (x - minCol) * NODES; const gy = (y - minRow) * NODES; const c = Math.floor(gx); const r = Math.floor(gy); const s = gx - c; const t = gy - r;
      const s2 = s * s; const s3 = s2 * s; const t2 = t * t; const t3 = t2 * t;
      const a0 = (1 - 3 * s + 3 * s2 - s3) / 6; const a1 = (4 - 6 * s2 + 3 * s3) / 6; const a2 = (1 + 3 * s + 3 * s2 - 3 * s3) / 6; const a3 = s3 / 6;
      const b0 = (1 - 3 * t + 3 * t2 - t3) / 6; const b1 = (4 - 6 * t2 + 3 * t3) / 6; const b2 = (1 + 3 * t + 3 * t2 - 3 * t3) / 6; const b3 = t3 / 6;
      let outX = 0; let outY = 0;
      for (let j = 0; j < 4; j += 1) { const b = j === 0 ? b0 : j === 1 ? b1 : j === 2 ? b2 : b3; const rr = r + j - 1;
        outX += b * (a0 * at(ux, c - 1, rr) + a1 * at(ux, c, rr) + a2 * at(ux, c + 1, rr) + a3 * at(ux, c + 2, rr));
        outY += b * (a0 * at(uy, c - 1, rr) + a1 * at(uy, c, rr) + a2 * at(uy, c + 1, rr) + a3 * at(uy, c + 2, rr)); }
      out.x = outX; out.y = outY; return out;
    },
    land(amount, towardX = 0) {
      awake = true;
      for (let i = 0; i < total; i += 1) if (live[i]) {
        const x = (i % cols) / NODES - midX; const lift = 1 - Math.floor(i / cols) / (rows - 1); const side = x / Math.max(0.5, midX);
        uy[i] = uy[i]! + amount * 0.1 * lift * height ** 0.5; ux[i] = ux[i]! + amount * 0.06 * side * (1 - 0.6 * lift);
        vy[i] = vy[i]! + amount * 5 * lift * (1 + 0.3 * side * towardX); vx[i] = vx[i]! + amount * (3 * side * (1 - 0.5 * lift) + 1.6 * towardX * lift);
      }
    },
    push(x, y, pushX, pushY) {
      awake = true;
      for (let i = 0; i < total; i += 1) if (live[i]) { const dx = minCol + (i % cols) / NODES - x; const dy = minRow + Math.floor(i / cols) / NODES - y; const near = Math.exp(-(dx * dx + dy * dy) / 1.1); vx[i] = vx[i]! + pushX * near; vy[i] = vy[i]! + pushY * near; }
    },
    swell(x, y, amount, reach) {
      awake = true;
      for (let i = 0; i < total; i += 1) if (live[i]) { const dx = minCol + (i % cols) / NODES - x; const dy = minRow + Math.floor(i / cols) / NODES - y; const far = Math.hypot(dx, dy); if (far < 1e-4) continue; const speed = amount * Math.min(1, far * 2) * Math.exp(-far * far / reach) / far; vx[i] = vx[i]! + dx * speed; vy[i] = vy[i]! + dy * speed; }
    },
    shiver(amount, seed) {
      awake = true; const phase = seed * 2.399; const lean = Math.sin(seed * 1.7) < 0 ? -1 : 1;
      for (let i = 0; i < total; i += 1) if (live[i]) { const y = Math.floor(i / cols) / NODES; const x = (i % cols) / NODES; const free = 0.35 + 0.65 * (1 - y / height); vx[i] = vx[i]! + amount * lean * free * Math.cos(y * 1.9 + phase * 0.2); vy[i] = vy[i]! + amount * 0.6 * free * Math.sin(x * 2.1 + phase); }
    },
    drag(ax, ay) { accelX = ax; accelY = ay; if (ax || ay) awake = true; },
    press(x, y) { awake = true; holding = true; held.x = x; held.y = y; held.pullX = 0; held.pullY = 0; held.strength = 0.35; },
    pull(x, y) {
      if (!holding) return; const reach = Math.hypot(x, y);
      // The further it is pulled, the harder it resists, as real jelly does.
      const give = reach < 1e-4 ? 0 : 0.6 * Math.tanh(reach * 0.8 / 0.6) / reach; held.pullX = x * give; held.pullY = y * give;
    },
    release() { holding = false; },
    nudge(node, dx, dy, speed) { if (!live[node]) return; awake = true; const reach = Math.hypot(dx, dy); if (reach < 1e-6) return; ux[node] = ux[node]! + dx; uy[node] = uy[node]! + dy; vx[node] = vx[node]! + dx / reach * speed; vy[node] = vy[node]! + dy / reach * speed; },
    inherit(other) {
      const from = other.state; if (!other.awake) return;
      for (let i = 0; i < total; i += 1) {
        const c = i % cols + (minCol - other.col) * NODES; const r = Math.floor(i / cols) + (minRow - other.row) * NODES; if (!live[i] || c < 0 || r < 0 || c >= from.cols || r >= from.rows) continue;
        const j = r * from.cols + c; if (!from.live[j]) continue; ux[i] = from.ux[j]!; uy[i] = from.uy[j]!; vx[i] = from.vx[j]!; vy[i] = from.vy[j]!; awake = true;
      }
    },
  };
  return body;
}
