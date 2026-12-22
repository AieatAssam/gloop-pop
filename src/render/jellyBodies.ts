// SG §9.13: the soft bodies of every gloop on the board: who is moving, who leans on whom, and which one a finger holds.
import type { Gloop } from '../core/types';
import { createSoftBody, type SoftBody } from './fx/softBody';

const NODES = 2;
/** Fastest share of an overlap that two touching gloops give back, per second. */
const CONTACT_RATE = 110;

interface Entry { gloop: Gloop; anchor: number; body: SoftBody }
interface Contact { a: SoftBody; b: SoftBody; ia: number; ib: number; nx: number; ny: number }
interface Pending { at: number; run: () => void }

export interface JellyBodies {
  readonly entries: readonly Entry[];
  /** Follows a new set of gloops. Bodies that share cells with an old gloop of the same flavour keep its motion. */
  sync(gloops: readonly Gloop[]): void;
  step(boardNow: number, dtSeconds: number, holdDtSeconds: number): void;
  /** Runs an impulse at a board time, on the bodies that exist then. */
  schedule(at: number, run: () => void): void;
  at(cell: number): Entry | undefined;
  press(id: number, x: number, y: number): Entry | undefined;
  move(id: number, x: number, y: number): boolean;
  release(id?: number): Entry | undefined;
  readonly holding: boolean;
  clear(): void;
}

export function createJellyBodies(): JellyBodies {
  let entries: Entry[] = []; let contacts: Contact[] = []; let source: readonly Gloop[] | undefined; const owner: (Entry | undefined)[] = Array.from({ length: 64 }, () => undefined);
  const pending: Pending[] = []; const fingers = new Map<number, { entry: Entry; x: number; y: number }>();
  const node = (body: SoftBody, row: number, col: number): number => (row - body.row * NODES) * body.state.cols + col - body.col * NODES;
  const linkContacts = (): void => {
    contacts = []; const seen = new Set<string>();
    const link = (first: Entry, second: Entry, row: number, col: number, nx: number, ny: number): void => {
      const key = `${first.anchor}:${second.anchor}:${row}:${col}:${nx}`; if (seen.has(key)) return; seen.add(key);
      contacts.push({ a: first.body, b: second.body, ia: node(first.body, row, col), ib: node(second.body, row, col), nx, ny });
    };
    for (let cell = 0; cell < 64; cell += 1) {
      const here = owner[cell]; if (!here) continue; const row = Math.floor(cell / 8); const col = cell % 8; const right = col < 7 ? owner[cell + 1] : undefined; const under = row < 7 ? owner[cell + 8] : undefined;
      for (let i = 0; i <= NODES; i += 1) { if (right && right !== here) link(here, right, row * NODES + i, (col + 1) * NODES, 1, 0); if (under && under !== here) link(here, under, (row + 1) * NODES, col * NODES + i, 0, 1); }
    }
  };
  return {
    get entries() { return entries; },
    get holding() { return fingers.size > 0; },
    sync(gloops) {
      if (source === gloops) return; source = gloops; const old = entries;
      entries = gloops.map((gloop) => {
        const same = old.find((entry) => entry.gloop.flavour === gloop.flavour && entry.gloop.cells.length === gloop.cells.length && entry.gloop.cells.every((cell, i) => cell === gloop.cells[i]));
        if (same) return same;
        const entry: Entry = { gloop, anchor: gloop.cells[0] ?? 0, body: createSoftBody(gloop.cells) };
        for (const before of old) if (before.gloop.flavour === gloop.flavour && before.body.awake && before.gloop.cells.some((cell) => gloop.cells.includes(cell))) entry.body.inherit(before.body);
        return entry;
      });
      owner.fill(undefined); for (const entry of entries) for (const cell of entry.gloop.cells) owner[cell] = entry;
      for (const [id, finger] of fingers) if (!entries.includes(finger.entry)) fingers.delete(id);
      linkContacts();
    },
    schedule(at, run) { if (pending.length < 128) pending.push({ at, run }); },
    step(boardNow, dtSeconds, holdDtSeconds) {
      for (let i = 0; i < pending.length; i += 1) if (boardNow >= pending[i]!.at) { const item = pending[i]!; pending.splice(i, 1); i -= 1; item.run(); }
      const dt = fingers.size ? holdDtSeconds : dtSeconds; if (dt <= 0) return;
      for (const entry of entries) entry.body.step(dt);
      // Touching gloops push each other: a squeezed one shoves its neighbours aside instead of sliding over them.
      const share = 1 - Math.exp(-CONTACT_RATE * dt);
      for (const contact of contacts) {
        const { a, b } = contact; if (!a.awake && !b.awake) continue; const from = a.state; const to = b.state;
        const overlap = (from.ux[contact.ia]! - to.ux[contact.ib]!) * contact.nx + (from.uy[contact.ia]! - to.uy[contact.ib]!) * contact.ny; if (overlap <= -0.02) continue;
        const heavy = a.hold ? 0.05 : b.hold ? 0.95 : 0.5; const give = (overlap + 0.02) * share; const speed = give * 9;
        a.nudge(contact.ia, -give * heavy * contact.nx, -give * heavy * contact.ny, speed * heavy); b.nudge(contact.ib, give * (1 - heavy) * contact.nx, give * (1 - heavy) * contact.ny, speed * (1 - heavy));
      }
    },
    at(cell) { return owner[cell]; },
    press(id, x, y) {
      const row = Math.floor(y); const col = Math.floor(x); if (row < 0 || row > 7 || col < 0 || col > 7) return undefined; const entry = owner[row * 8 + col]; if (!entry || entry.body.hold) return undefined;
      fingers.set(id, { entry, x, y }); entry.body.press(x, y); return entry;
    },
    move(id, x, y) { const finger = fingers.get(id); if (!finger) return false; finger.entry.body.pull(x - finger.x, y - finger.y); return true; },
    release(id) {
      let last: Entry | undefined; for (const [key, finger] of fingers) if (id === undefined || key === id) { finger.entry.body.release(); fingers.delete(key); last = finger.entry; }
      return last;
    },
    clear() { pending.length = 0; for (const finger of fingers.values()) finger.entry.body.release(); fingers.clear(); source = undefined; entries = []; contacts = []; owner.fill(undefined); },
  };
}
