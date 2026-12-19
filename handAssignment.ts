import { keyW } from './keyGeometry';

// ==================================================================================
// Hand assignment for two-staff piano files (two MIDI tracks / two MusicXML parts).
//
// The first track is the right hand and the other is the left hand: that is how piano
// files are written, and a line that dips low or climbs high is still played by its own
// hand. A note only changes hands when its own hand physically cannot play it: when the
// notes struck together on that hand span more than a hand can reach. Then the outer
// notes go to the other hand, but only if that hand has room for them at that moment.
// ==================================================================================

type Hand = 'left' | 'right';

interface HandNote {
  midi: number;
  timeMs: number;
  hand: Hand;
}

/** Notes starting this close together are struck as one chord. */
const CHORD_MS = 35;
/** Widest span (semitones) one hand can strike at once. */
const MAX_REACH = 14;

/** Groups note indices into chords (onsets within CHORD_MS of the first note). */
const chordGroups = (notes: HandNote[]): number[][] => {
  const order = notes.map((_, i) => i).sort((a, b) => notes[a].timeMs - notes[b].timeMs);
  const groups: number[][] = [];
  let start = -Infinity;
  for (const i of order) {
    if (notes[i].timeMs - start > CHORD_MS) {
      groups.push([]);
      start = notes[i].timeMs;
    }
    groups[groups.length - 1].push(i);
  }
  return groups;
};

const span = (notes: HandNote[], idx: number[]) => {
  if (!idx.length) return 0;
  let lo = Infinity;
  let hi = -Infinity;
  for (const i of idx) { lo = Math.min(lo, notes[i].midi); hi = Math.max(hi, notes[i].midi); }
  return hi - lo;
};

/**
 * Moves the outer notes of chords that one hand cannot reach to the other hand, when the
 * other hand can take them. Mutates `hand` on the notes it is given.
 */
export function refineTrackHands<T extends HandNote>(notes: T[], isLocked: (n: T) => boolean = () => false): T[] {
  for (const group of chordGroups(notes)) {
    const right = group.filter((i) => notes[i].hand === 'right').sort((a, b) => notes[a].midi - notes[b].midi);
    const left = group.filter((i) => notes[i].hand === 'left').sort((a, b) => notes[a].midi - notes[b].midi);
    if (group.some((i) => isLocked(notes[i]))) continue; // a hand-edited chord stays as written

    // Right hand too wide: hand its lowest notes to the left hand.
    while (right.length > 1 && span(notes, right) > MAX_REACH) {
      const low = right[0];
      const next = [...left, low];
      if (next.length > 5 || span(notes, next) > MAX_REACH) break;
      if (left.length && notes[low].midi > Math.max(...left.map((i) => notes[i].midi)) + MAX_REACH) break;
      notes[low].hand = 'left';
      left.push(right.shift()!);
    }
    // Left hand too wide: hand its highest notes to the right hand.
    left.sort((a, b) => notes[a].midi - notes[b].midi);
    while (left.length > 1 && span(notes, left) > MAX_REACH) {
      const high = left[left.length - 1];
      const next = [...right, high];
      if (next.length > 5 || span(notes, next) > MAX_REACH) break;
      notes[high].hand = 'right';
      right.unshift(left.pop()!);
    }
  }
  return notes;
}

// ==================================================================================
// Hand assignment for any piano file, after csimpkins22/mechanical-pianist (HandAssignment).
//
// A beam search over onset groups. Each search state knows where both hands are, what each
// is still holding and when each last moved. Every split of a chord between the hands is
// scored for count (at most five fingers), span, travel speed, collisions, register and,
// when the file separates the hands into tracks, the track. The cheapest path through the
// piece wins, so a split can depend on what comes several chords later.
//
// A hand holding a key is not tied to it: it may let go to play elsewhere, cheaply while the
// pedal keeps the sound and at a higher cost without it, so a low octave caught by the pedal
// does not pin the left hand to the bass while the right hand is handed a two-octave chord.
// Locked notes (hand-edited) are never moved.
// ==================================================================================


export interface AssignOptions<T> {
  /** the hand each note already has is the file's own split (two tracks / parts): a strong preference */
  useTracks?: boolean;
  /** notes that must keep their hand */
  isLocked?: (n: T) => boolean;
  /** sustain pedal changes (timeMs, down) */
  pedal?: { timeMs: number; down: boolean }[];
}

interface AssignNote {
  midi: number;
  timeMs: number;
  durationMs: number;
  hand: Hand;
}

const COMFORT_SPAN = 7.2; // white keys: just over an octave
const MAX_SPAN = 9.2; // a ninth / tenth: the hand's limit
const MIDDLE = keyW(60); // C4 (Middle C): natural boundary between the hands' registers
const RELEASE_PEDALLED = 0.6;
const RELEASE_DRY = 3;
const BEAM_WIDTH = 48;

interface HState {
  pos: number; // centre of the hand (white keys)
  last: number; // time of its last onset (s)
  held: { x: number; end: number }[];
}
interface BState {
  L: HState;
  R: HState;
  cost: number;
  parent: BState | null;
  assign: Hand[] | null;
}

function shapeCost(xs: number[]): number {
  let cost = 0;
  if (xs.length > 5) cost += 400 * (xs.length - 5);
  let lo = Infinity;
  let hi = -Infinity;
  for (const x of xs) {
    if (x < lo) lo = x;
    if (x > hi) hi = x;
  }
  const span = hi - lo;
  if (span > COMFORT_SPAN) cost += 12 * (span - COMFORT_SPAN);
  if (span > MAX_SPAN) cost += 150 * (span - MAX_SPAN);
  return cost;
}

function handStep(h: HState, xs: number[], t: number, hand: Hand, pedalled: boolean): { cost: number; next: HState } {
  let held = h.held.filter((n) => n.end > t + 0.01);
  if (!xs.length) return { cost: 0, next: { ...h, held } };
  // keep holding everything, or let go of what lies furthest from the new notes
  let cost = shapeCost(xs.concat(held.map((n) => n.x)));
  if (held.length && cost > 0) {
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const far = held.slice().sort((a, b) => Math.abs(b.x - mid) - Math.abs(a.x - mid));
    const each = pedalled ? RELEASE_PEDALLED : RELEASE_DRY;
    for (let k = 1; k <= far.length; k++) {
      const kept = far.slice(k);
      const c = each * k + shapeCost(xs.concat(kept.map((n) => n.x)));
      if (c < cost) {
        cost = c;
        held = kept;
      }
    }
  }
  const all = xs.concat(held.map((n) => n.x));
  const centre = (Math.min(...all) + Math.max(...all)) / 2;
  const d = Math.abs(centre - h.pos);
  const dt = Math.max(0.04, t - h.last);
  // Decay distance penalty when a hand has rested so an idle hand can naturally reposition
  const restDecay = 1 / (1 + Math.max(0, dt - 0.5) * 1.2);
  // travel: distance, plus a penalty for moving fast (speed in metres per second)
  const speed = (d * 0.0235) / dt;
  cost += 0.32 * d * restDecay + 0.95 * Math.max(0, speed - 0.55) * Math.min(1, d / 3);
  // register: gentle near Middle C, steeper past ~5 white keys so hands stay in musical registers
  for (const x of xs) {
    const over = hand === 'left' ? x - MIDDLE : MIDDLE - x;
    if (over > 0) {
      cost += 0.35 * over + 0.85 * Math.max(0, over - 5);
    }
  }
  return { cost, next: { pos: centre, last: t, held } };
}

let autoHands = true;
/** Settings switch: off keeps the file's own split (tracks / staves, or middle C for one track). */
export function setAutoHands(on: boolean) {
  autoHands = on;
}

/** Assigns `hand` to every note (mutates them). Notes are grouped by onset (35 ms). */
export function assignHands<T extends AssignNote>(notes: T[], opts: AssignOptions<T> = {}): T[] {
  if (!notes.length || !autoHands) return notes;
  const locked = opts.isLocked ?? (() => false);
  const pedal = (opts.pedal ?? []).slice().sort((a, b) => a.timeMs - b.timeMs);
  const pedalAt = (ms: number) => {
    let down = false;
    for (const e of pedal) {
      if (e.timeMs > ms) break;
      down = e.down;
    }
    return down;
  };

  // the file's own split, if any: which track is the upper part is checked by register
  const track = new Map<T, Hand>();
  if (opts.useTracks) {
    const mean = (h: Hand) => {
      const ns = notes.filter((n) => n.hand === h);
      return ns.length ? ns.reduce((s, n) => s + n.midi, 0) / ns.length : NaN;
    };
    const swap = mean('right') < mean('left') - 5;
    for (const n of notes) track.set(n, swap ? (n.hand === 'right' ? 'left' : 'right') : n.hand);
  }

  const order = notes.slice().sort((a, b) => a.timeMs - b.timeMs || a.midi - b.midi);
  const groups: T[][] = [];
  let first = -Infinity;
  let last = -Infinity;
  for (const n of order) {
    if (!groups.length || n.timeMs - last > CHORD_MS || n.timeMs - first > 100) {
      groups.push([]);
      first = n.timeMs;
    }
    groups[groups.length - 1].push(n);
    last = n.timeMs;
  }
  for (const g of groups) g.sort((a, b) => a.midi - b.midi);

  // start the hands near the first notes so the opening is not penalised
  const startL: HState = { pos: keyW(48), last: -10, held: [] };
  const startR: HState = { pos: keyW(72), last: -10, held: [] };
  {
    const xs = groups.slice(0, 8).flatMap((g) => g.map((n) => keyW(n.midi)));
    startL.pos = Math.min(startL.pos, Math.min(...xs) + 1.7);
    startR.pos = Math.max(startR.pos, Math.max(...xs) - 1.7);
  }
  let beam: BState[] = [{ L: startL, R: startR, cost: 0, parent: null, assign: null }];

  for (const g of groups) {
    const k = g.length;
    const t = g[0].timeMs / 1000;
    const xs = g.map((n) => keyW(n.midi));
    const pedalled = pedalAt(g[0].timeMs);
    const forced = g.map((n) => (locked(n) ? n.hand : undefined));
    const options: Hand[][] = [];
    for (let s = 0; s <= k; s++) {
      const a = g.map((_, i) => forced[i] ?? (i < s ? 'left' : 'right'));
      if (!options.some((o) => o.every((h, i) => h === a[i]))) options.push(a);
    }
    const crowd = opts.useTracks ? 0.35 : 1;
    const next: BState[] = [];
    for (const st of beam) {
      for (const a of options) {
        const lx = xs.filter((_, i) => a[i] === 'left');
        const rx = xs.filter((_, i) => a[i] === 'right');
        const l = handStep(st.L, lx, t, 'left', pedalled);
        const r = handStep(st.R, rx, t, 'right', pedalled);
        let cost = st.cost + l.cost + r.cost;
        // the hands must not collide: left stays left of right.
        // Only apply proximity penalty when the other hand is active, holding a key, or just played.
        const lEngaged = lx.length > 0 || l.next.held.length > 0 || (t - st.L.last < 0.35);
        const rEngaged = rx.length > 0 || r.next.held.length > 0 || (t - st.R.last < 0.35);
        const lPos = lx.length ? l.next.pos : st.L.pos;
        const rPos = rx.length ? r.next.pos : st.R.pos;
        const sep = rPos - lPos;
        if (lEngaged && rEngaged && sep < 2.8) {
          cost += crowd * Math.min(8, 3.5 * (2.8 - sep));
        }
        if (lx.length && rx.length && Math.max(...lx) >= Math.min(...rx)) cost += 32 * crowd;
        // Discourage rapid hand-ping-ponging on stepwise single-note passages
        if (!opts.useTracks && k === 1) {
          if (lx.length && t - st.R.last < 0.32 && Math.abs(xs[0] - st.R.pos) <= 2.2 && Math.abs(xs[0] - st.L.pos) > 3.5) {
            cost += 1.4;
          } else if (rx.length && t - st.L.last < 0.32 && Math.abs(xs[0] - st.L.pos) <= 2.2 && Math.abs(xs[0] - st.R.pos) > 3.5) {
            cost += 1.4;
          }
        }
        if (opts.useTracks) g.forEach((n, i) => track.get(n) !== a[i] && (cost += 14));
        const L: HState = lx.length ? l.next : { ...st.L, held: l.next.held };
        const R: HState = rx.length ? r.next : { ...st.R, held: r.next.held };
        L.held = L.held.slice();
        R.held = R.held.slice();
        g.forEach((n, i) => (a[i] === 'left' ? L : R).held.push({ x: xs[i], end: (n.timeMs + n.durationMs) / 1000 }));
        next.push({ L, R, cost, parent: st, assign: a });
      }
    }
    next.sort((p, q) => p.cost - q.cost);
    const seen = new Set<string>();
    beam = [];
    for (const s of next) {
      const sig = `${Math.round(s.L.pos * 2)}:${Math.round(s.R.pos * 2)}:${s.L.held.length}:${s.R.held.length}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      beam.push(s);
      if (beam.length >= BEAM_WIDTH) break;
    }
  }

  const path: BState[] = [];
  for (let s: BState | null = beam[0] ?? null; s && s.assign; s = s.parent) path.push(s);
  path.reverse();
  path.forEach((st, gi) => groups[gi].forEach((n, i) => (n.hand = st.assign![i])));
  return notes;
}
