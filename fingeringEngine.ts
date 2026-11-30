import type { MidiNotePlaybackItem } from './types';
import { OCTAVE_WIDTH, WHITE_WIDTH, isBlack, keyX } from './keyGeometry';
import { groupOnsets, motifPriors, patternPriors, type Finger, type PNote, type Prior, type Priors } from './fingerPatterns';

// ==================================================================================
// PIANO FINGERING ENGINE
//
// Method after csimpkins22/mechanical-pianist (Fingering.ts), rewritten for Octavia:
//
//   * A beam search per hand over onset groups. A search state remembers the key each
//     finger last played and whether it is still holding it, the hand's position and
//     the previous group, so a choice can depend on what comes several notes later.
//   * Transition costs follow Parncutt et al. (1997), "An ergonomic model of keyboard
//     fingering for melodic fragments": comfortable and practical spans per finger pair,
//     thumb passing, weak fingers, thumb and little finger on black keys. They are
//     extended to chords, held notes and timing (legato vs. detached, fast vs. slow,
//     chord-to-chord shifts).
//   * Distances are physical (key centres, see keyGeometry.ts): E-F is as wide as C-D.
//   * A hand spread near its limit between its outer fingers leaves the inner pairs less
//     room.
//   * Repeated notes keep their finger.
//   * Recognised figures (scales, chromatic runs, arpeggios, repeated motifs; see
//     fingerPatterns.ts) are soft priors: departing from them costs a little, they never
//     force a fingering.
//
// The left hand is solved as the mirror image of the right hand (x -> -x), so finger 1
// is always on the low side.
// ==================================================================================

type Hand = 'left' | 'right';
export type HandSize = 'XXS' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL';

export interface FingeringOptions {
  /** Changes how far the hand may stretch. Default 'M'. */
  handSize?: HandSize;
  /** Notes that already carry a finger keep it and act as fixed anchors. Default true. */
  keepExisting?: boolean;
}

// Semitone span "higher finger minus lower finger" for the right hand (Parncutt et al.):
// [minPractical, minComfortable, minRelaxed, maxRelaxed, maxComfortable, maxPractical].
// Still used by the lesson generator's arpeggio fingering (fingering.ts).
export const SPAN: Record<number, number[]> = {
  12: [-5, -3, 1, 5, 8, 10],
  13: [-4, -2, 3, 7, 10, 12],
  14: [-3, -1, 5, 9, 12, 14],
  15: [-1, 1, 7, 10, 13, 15],
  23: [1, 1, 1, 3, 3, 5],
  24: [1, 1, 3, 4, 5, 7],
  25: [2, 2, 5, 6, 8, 10],
  34: [1, 1, 1, 2, 2, 4],
  35: [1, 1, 3, 4, 5, 7],
  45: [1, 1, 1, 2, 3, 5],
};

const HAND_SIZE_REACH: Record<HandSize, number> = { XXS: -3, XS: -2, S: -1, M: 0, L: 1, XL: 2, XXL: 3 };

/** one "semitone equivalent" of physical distance: an octave is 12 of them */
const SE = OCTAVE_WIDTH / 12;
const W = WHITE_WIDTH;
/** a key may still be held this long after its finger is needed elsewhere (ordinary legato) */
const HELD_SLACK = 0.1;
const BEAM = 48;
/** a leap of the whole hand (see transition) costs this, whatever the fingers */
const LEAP_CAP = 6;
/** with every key let go this long before the next note, the hand can be placed afresh, at this cost */
const REST_GAP = 0.15;
const REPLACE_COST = 1.5;

// The same table in physical semitone equivalents, with the inner pairs allowed to sit
// on neighbouring keys (a black key is only half a white key away).
const TABLE: Record<string, number[]> = {
  '1-2': [-6, -4, 1, 5, 8, 10.5],
  '1-3': [-7, -3.5, 3, 7, 10, 12.5],
  '1-4': [-6.5, -2.5, 5, 9, 11, 13.5],
  '1-5': [-2, 0, 7, 10, 12.4, 15],
  '2-3': [0.6, 1, 1, 2.6, 3.7, 5.6],
  '2-4': [1, 1.5, 3, 4.6, 6, 8],
  '2-5': [2, 2.5, 5, 7, 8.6, 10.5],
  '3-4': [0.6, 1, 1, 2.2, 3.1, 4.7],
  '3-5': [1, 1.5, 3, 4.6, 6, 8],
  '4-5': [0.6, 1, 1, 2.4, 3.7, 5.5],
};

/** relaxed fingertip offsets from the middle finger (thumb .. little), index 1..5 */
const NATURAL = [0, -2.1 * W, -1.0 * W, 0, 1.0 * W, 1.95 * W];

class Model {
  /** the span table for this hand size, flat: (a * 6 + b) * 6 + column, distances already in physical units */
  private readonly t = new Float64Array(36 * 6);
  constructor(size: HandSize) {
    // a bigger hand reaches further both ways (only the thumb reaches back under)
    const k = 1 + 0.07 * HAND_SIZE_REACH[size];
    for (const key of Object.keys(TABLE)) {
      const [a, b] = key.split('-').map(Number);
      const row = TABLE[key];
      const o = (a * 6 + b) * 6;
      for (let c = 0; c < 6; c++) this.t[o + c] = (row[c] < 0 || c >= 3 ? row[c] * k : row[c]) * SE;
    }
  }

  /** cost of fingers a < b being `d` apart (canonical frame, b minus a) */
  pair(a: number, b: number, d: number): number {
    const t = this.t;
    const o = (a * 6 + b) * 6;
    const relW = (a === 1 ? 1 : 1.3) / SE;
    let cost = 0;
    if (d < t[o]) cost += 10 + (6 * (t[o] - d)) / SE;
    else if (d < t[o + 1]) cost += (2 * (t[o + 1] - d)) / SE;
    if (d < t[o + 2]) cost += relW * (t[o + 2] - d) * 0.6;
    if (d > t[o + 5]) cost += 10 + (6 * (d - t[o + 5])) / SE;
    else if (d > t[o + 4]) cost += (2 * (d - t[o + 4])) / SE;
    if (d > t[o + 3]) cost += relW * (d - t[o + 3]);
    return cost;
  }

  /** maximum comfortable / relaxed span (physical units) */
  maxComf(a: number, b: number) {
    return this.t[(a * 6 + b) * 6 + 4];
  }
  maxRel(a: number, b: number) {
    return this.t[(a * 6 + b) * 6 + 3];
  }
  /** the widest the hand reaches, thumb to little finger */
  handReach() {
    return this.t[(1 * 6 + 5) * 6 + 5];
  }
}

// every ordered finger combination for k notes (low note gets the lowest finger)
const COMBOS: number[][][] = [[], [], [], [], [], []];
(function build(k: number, from: number, acc: number[]) {
  if (acc.length) COMBOS[acc.length].push(acc.slice());
  if (acc.length === k) return;
  for (let f = from; f <= 5; f++) {
    acc.push(f);
    build(k, f + 1, acc);
    acc.pop();
  }
})(5, 1, []);

interface FNote {
  note: PNote;
  X: number; // canonical position
  black: boolean;
}
interface FGroup {
  time: number;
  notes: FNote[];
}
interface Slot {
  X: number;
  end: number;
}
interface Prev {
  f: number;
  X: number;
  black: boolean;
  end: number;
}
interface State {
  slots: (Slot | null)[]; // index 1..5
  hand: number;
  handT: number;
  prev: Prev[];
  prevT: number;
  cost: number;
  parent: State | null;
  assign: number[] | null;
  /** this state's finger combination (k * 32 + index), for merging identical futures */
  sig: number;
}

function handRef(notes: FNote[], fingers: number[]): number {
  let s = 0;
  for (let i = 0; i < notes.length; i++) s += notes[i].X - NATURAL[fingers[i]];
  return s / notes.length;
}

/** the hand shape of the fingers in `mask` at positions CX: pair spans, and a hand spread near its
 *  limit between its outer fingers leaving little room inside */
function shapeCost(m: Model, mask: number): number {
  let count = 0;
  for (let f = 1; f <= 5; f++) if (mask & (1 << f)) CF[count++] = f;
  const many = count > 2 ? 0.7 : 1;
  let c = 0;
  for (let i = 0; i < count; i++) for (let j = i + 1; j < count; j++) c += m.pair(CF[i], CF[j], CX[CF[j]] - CX[CF[i]]) * many;
  if (count >= 3) {
    const lo = CF[0];
    const hi = CF[count - 1];
    const u = (CX[hi] - CX[lo]) / m.maxComf(lo, hi);
    if (u > 0.8)
      for (let i = 1; i < count; i++) {
        const a = CF[i - 1];
        const b = CF[i];
        c += (2.5 * Math.min(1, (u - 0.8) / 0.2) * Math.max(0, CX[b] - CX[a] - m.maxRel(a, b))) / SE;
      }
  }
  return c;
}

/** finger substitution chosen by the last transition(): from * 8 + to, or 0 */
let SUBST = 0;
const SUBST_COST = 1.5;
/** only a key held at least this much longer is worth changing fingers on */
const SUBST_MIN_HOLD = 0.25;

/** scratch: position per finger, and the fingers in contact in order */
const CX = new Float64Array(6);
const CF = new Int32Array(6);

function transition(m: Model, st: State, g: FGroup, fingers: number[], forced: (number | undefined)[], prior: (Prior | undefined)[]): number {
  const t = g.time;
  let c = 0;
  for (let i = 0; i < fingers.length; i++) if (forced[i] && forced[i] !== fingers[i]) return Infinity;
  for (let i = 0; i < fingers.length; i++) {
    const p = prior[i];
    if (p && !p.fingers.includes(fingers[i] as Finger)) c += p.weight;
  }

  // ---- fingers still holding keys, and the hand shape they make with the new notes
  // (each finger is either holding an old key or playing a new one, so index by finger)
  let used = 0;
  for (let i = 0; i < fingers.length; i++) {
    used |= 1 << fingers[i];
    CX[fingers[i]] = g.notes[i].X;
  }
  // keys still held from before (not struck again: a key struck again was let up)
  let heldCount = 0;
  let heldF = 0;
  for (let f = 1; f <= 5; f++) {
    const s = st.slots[f];
    if (!s || s.end <= t + HELD_SLACK) continue;
    let again = false;
    for (let i = 0; i < g.notes.length && !again; i++) again = Math.abs(g.notes[i].X - s.X) < 1e-4;
    if (again) continue;
    heldCount++;
    heldF = f;
  }
  SUBST = 0;
  if (heldCount === 1 && st.slots[heldF]!.end - t >= SUBST_MIN_HOLD) {
    // One long held key: its finger may be changed silently while it stays down (finger
    // substitution), when that lets the new notes sit better under the hand.
    const s = st.slots[heldF]!;
    let best = Infinity;
    let bestG = heldF;
    for (let gF = 1; gF <= 5; gF++) {
      if (used & (1 << gF)) continue;
      CX[gF] = s.X;
      const v = shapeCost(m, used | (1 << gF)) + (gF === heldF ? 0 : SUBST_COST);
      if (v < best) {
        best = v;
        bestG = gF;
      }
    }
    if (used & (1 << heldF)) {
      // or let go of it
      const v = 6 + 40 * Math.min(1, (s.end - t - HELD_SLACK) / 0.3) + shapeCost(m, used);
      if (v < best) {
        best = v;
        bestG = 0;
      }
    }
    c += best;
    if (bestG && bestG !== heldF) SUBST = heldF * 8 + bestG;
  } else {
    let present = used;
    for (let f = 1; f <= 5; f++) {
      const s = st.slots[f];
      if (!s || s.end <= t + HELD_SLACK) continue;
      let again = false;
      for (let i = 0; i < g.notes.length && !again; i++) again = Math.abs(g.notes[i].X - s.X) < 1e-4;
      if (again) continue;
      if (used & (1 << f)) c += 6 + 40 * Math.min(1, (s.end - t - HELD_SLACK) / 0.3); // abandons a held key
      else {
        present |= 1 << f;
        CX[f] = s.X;
      }
    }
    c += shapeCost(m, present);
  }

  // ---- the move from the previous group
  const ioi = t - st.prevT;
  let prevEnd = -1e9;
  for (const p of st.prev) prevEnd = Math.max(prevEnd, p.end);
  const gap = t - prevEnd;
  const legato = gap <= 0.01 ? 1 : Math.max(0.15, 1 - gap / 0.35);
  const speed = ioi < 0.22 ? 1 : Math.max(0.15, 1 - (ioi - 0.22) / 0.5);
  const w = Math.max(legato, speed);
  // between chords the whole hand moves: melodic span rules hardly apply
  const chordShift = st.prev.length > 1 && fingers.length > 1 ? 0.25 : 1;
  const share = Math.max(1, st.prev.length * 0.6);
  // A leap: the hand jumps whatever the fingers, so the landing is chosen by the hand shape and the hand's travel
  // (a bass note after a leap takes 5, not whichever finger happened to play last).
  // That is when the keys just played and the new ones together span more than the hand can
  // reach from thumb to little finger (a broken octave is no leap: 1-5 reaches it).
  let farthest = 0;
  for (const p of st.prev) for (const n of g.notes) farthest = Math.max(farthest, Math.abs(n.X - p.X));
  const leap = farthest > m.handReach();
  // the hand has let go of everything for a moment: a rest, not a legato line
  const detached = gap > REST_GAP;
  if (leap) c += chordShift * w * LEAP_CAP;
  if (!leap) for (const p of st.prev) {
    for (let i = 0; i < fingers.length; i++) {
      const f = fingers[i];
      const n = g.notes[i];
      const sameKey = Math.abs(p.X - n.X) < 1e-4;
      if (p.f === f) {
        if (sameKey) {
          // same finger on a repeated key: a repeated note keeps its finger
          c += 0.15;
        } else {
          // one finger to a new key cannot connect, and needs time to get there
          const wasLegato = p.end >= t - Math.max(0.06, 0.15 * ioi); // (a small gap in the file is still a legato line)
          c += chordShift * ((ioi < 0.2 ? 11 : ioi < 0.3 ? 9 : wasLegato ? 6.5 : 1.2) + (0.4 * Math.abs(p.X - n.X)) / W);
        }
        continue;
      }
      if (sameKey) {
        // a fresh finger on a repeated key: down the hand when fast (4-3-2-1), a needless
        // shift when slow
        // a fresh finger on a repeated key: avoided, a repeated note keeps its finger
        c += 5;
        continue;
      }
      const a = Math.min(p.f, f);
      const b = Math.max(p.f, f);
      const d = p.f < f ? n.X - p.X : p.X - n.X;
      // (a previous note that is still held is already in the hand shape above: not twice)
      const stillHeld = p.end > t + HELD_SLACK;
      if (!stillHeld) {
        let v = m.pair(a, b, d);
        // after a real rest the hand is lifted and simply placed again: no stretch, no crossing
        if (detached) v = Math.min(v, REPLACE_COST + (0.2 * Math.abs(n.X - p.X)) / W);
        c += (chordShift * w * v) / share;
      }
      // thumb passing under / a finger crossing over the thumb
      if (a === 1 && d < 0 && !detached) {
        const thumbBlack = p.f === 1 ? p.black : n.black;
        const otherBlack = p.f === 1 ? n.black : p.black;
        c += thumbBlack === otherBlack ? 2.6 : !thumbBlack && otherBlack ? 3.4 : 4.5;
      }
      // Parncutt: 3 -> 4, 4 on a black key after 3 on a white one, 4 -> 5
      if (p.f === 3 && f === 4) c += 0.6 * w;
      if (p.f === 3 && f === 4 && !p.black && n.black) c += 1 * w;
      if (p.f === 4 && f === 5) c += 0.3 * w;
    }
  }

  // ---- finger and key colour
  for (let i = 0; i < fingers.length; i++) {
    const f = fingers[i];
    const n = g.notes[i];
    if (f === 4) c += 0.3;
    if (f === 5 && fingers.length === 1) c += 0.25;
    if (n.black && f === 1) {
      c += 1.6;
      if (st.prev.length === 1 && !st.prev[0].black) c += 0.8;
    }
    if (n.black && f === 5 && fingers.length === 1 && !leap) c += 0.8; // (landing a leap, 5 on a black bass note is fine)
    if (!n.black && !leap) for (const p of st.prev) if ((p.f === 1 || p.f === 5) && p.black && st.prev.length === 1) c += 0.6;
  }

  // ---- hand travel: steady for a scale, extra for fast long jumps
  if (st.handT > -1e8) {
    const dh = Math.abs(handRef(g.notes, fingers) - st.hand) / W;
    const dt = Math.max(0.05, t - st.handT);
    c += 0.2 * dh + 0.05 * Math.max(0, dh - 3) * Math.min(3, 0.3 / dt);
  }
  return c;
}

interface Result {
  fingers: Map<number, Finger>;
}

function search(m: Model, notes: PNote[], hand: Hand, forcedFingers: Map<number, Finger>, priors: Priors): Result {
  const sign = hand === 'right' ? 1 : -1;
  const overflow = new Set<number>();
  const groups: FGroup[] = groupOnsets(notes).map((g) => {
    let fn: FNote[] = g.notes.map((note) => ({ note, X: sign * keyX(note.midi), black: isBlack(note.midi) }));
    fn.sort((a, b) => a.X - b.X);
    if (fn.length > 5) {
      // keep the outer notes and an even spread between them
      const L = fn.length - 1;
      const keep = new Set([0, Math.round(L * 0.25), Math.round(L * 0.5), Math.round(L * 0.75), L]);
      fn.forEach((n, i) => {
        if (!keep.has(i)) overflow.add(n.note.id);
      });
      fn = fn.filter((_, i) => keep.has(i));
    }
    return { time: g.time, notes: fn };
  });

  const start: State = { slots: [null, null, null, null, null, null], hand: 0, handT: -1e9, prev: [], prevT: -1e9, cost: 0, parent: null, assign: null, sig: 0 };
  let beam: State[] = [start];
  interface Cand {
    st: State;
    ci: number;
    cost: number;
    sig: number;
    subst: number;
  }
  for (const g of groups) {
    const k = g.notes.length;
    const combos = COMBOS[k];
    const forced = g.notes.map((n) => forcedFingers.get(n.note.id));
    const prior = g.notes.map((n) => priors.get(n.note.id));
    const heldAfter = g.time + HELD_SLACK;
    let cands: Cand[] = [];
    const expand = (ignoreForced: boolean) => {
      for (const st of beam) {
        // keys this state still holds after the group (fingers not used by it)
        let heldMask = 0;
        for (let f = 1; f <= 5; f++) {
          const sl = st.slots[f];
          if (sl && sl.end > heldAfter) heldMask |= 1 << f;
        }
        for (let ci = 0; ci < combos.length; ci++) {
          const fingers = combos[ci];
          let tc = transition(m, st, g, fingers, ignoreForced ? [] : forced, prior);
          if (tc === Infinity) continue;
          if (ignoreForced) tc += 50;
          const subst = SUBST;
          let mask = heldMask;
          if (subst) mask = (mask & ~(1 << (subst >> 3))) | (1 << (subst & 7));
          for (let i = 0; i < k; i++) {
            const f = fingers[i];
            if (g.notes[i].note.end > heldAfter) mask |= 1 << f;
            else mask &= ~(1 << f);
          }
          // identical futures: same fingers now, same fingers before, same keys held
          const sig = ((k * 32 + ci) * 1024 + st.sig % 1024) * 64 + mask;
          cands.push({ st, ci, cost: st.cost + tc, sig, subst });
        }
      }
    };
    expand(false);
    if (!cands.length) expand(true); // every option broke a fixed finger: ignore them here
    cands.sort((a, b) => a.cost - b.cost);
    const seen = new Set<number>();
    const nextBeam: State[] = [];
    for (const c of cands) {
      if (seen.has(c.sig)) continue;
      seen.add(c.sig);
      const fingers = combos[c.ci];
      const slots = c.st.slots.slice();
      if (c.subst) {
        // the held key changes finger silently
        slots[c.subst & 7] = slots[c.subst >> 3];
        slots[c.subst >> 3] = null;
      }
      const prev: Prev[] = new Array(k);
      for (let i = 0; i < k; i++) {
        const n = g.notes[i];
        slots[fingers[i]] = { X: n.X, end: n.note.end };
        prev[i] = { f: fingers[i], X: n.X, black: n.black, end: n.note.end };
      }
      nextBeam.push({
        slots,
        hand: handRef(g.notes, fingers),
        handT: g.time,
        prev,
        prevT: g.time,
        cost: c.cost,
        parent: c.st,
        assign: fingers,
        sig: k * 32 + c.ci,
      });
      if (nextBeam.length >= BEAM) break;
    }
    beam = nextBeam;
    cands = [];
  }

  const fingers = new Map<number, Finger>();
  const path: State[] = [];
  for (let s: State | null = beam[0]; s && s.assign; s = s.parent) path.push(s);
  path.reverse();
  path.forEach((st, gi) => st.assign!.forEach((f, i) => fingers.set(groups[gi].notes[i].note.id, f as Finger)));
  // notes beyond five at once: the finger of the nearest note struck with them (display only)
  for (const id of overflow) {
    const n = notes[id];
    let best: Finger = 3;
    let bd = Infinity;
    for (const o of notes) {
      const f = fingers.get(o.id);
      if (!f || Math.abs(o.start - n.start) > 0.1) continue;
      const d = Math.abs(o.midi - n.midi);
      if (d < bd) {
        bd = d;
        best = f;
      }
    }
    fingers.set(id, best);
  }
  return { fingers };
}

/**
 * One hand: recognised figures become priors, then the search; if an exact repeat of a
 * motif came out fingered differently from its first appearance, search again nudged
 * toward the first fingering.
 */
function fingerHand(m: Model, notes: PNote[], hand: Hand, forced: Map<number, Finger>): Map<number, Finger> {
  const priors = patternPriors(notes, hand);
  let res = search(m, notes, hand, forced, priors);
  const motifs = motifPriors(notes, res.fingers);
  let differs = false;
  for (const [id, p] of motifs) {
    if (priors.has(id)) continue;
    priors.set(id, p);
    if (!p.fingers.includes(res.fingers.get(id)!)) differs = true;
  }
  if (differs) res = search(m, notes, hand, forced, priors);
  return res.fingers;
}

/**
 * Assigns a finger (1-5) to every note. Notes must already carry `hand`.
 * Mutates the notes it is given.
 */
export function runFingeringEngine(leftHand: MidiNotePlaybackItem[], rightHand: MidiNotePlaybackItem[], options: FingeringOptions = {}) {
  const model = new Model(options.handSize ?? 'M');
  const keep = options.keepExisting !== false;
  for (const [list, hand] of [
    [rightHand, 'right'],
    [leftHand, 'left'],
  ] as [MidiNotePlaybackItem[], Hand][]) {
    if (!list.length) continue;
    const pn: PNote[] = list.map((n, id) => ({
      id,
      midi: n.midi,
      start: n.timeMs / 1000,
      end: (n.timeMs + Math.max(30, n.durationMs)) / 1000,
      velocity: n.velocity ?? 0.7,
    }));
    const forced = new Map<number, Finger>();
    if (keep) list.forEach((n, id) => n.finger && forced.set(id, n.finger));
    const fingers = fingerHand(model, pn, hand, forced);
    list.forEach((n, id) => {
      const f = fingers.get(id);
      if (f) n.finger = f;
    });
  }
}
