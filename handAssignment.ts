import { keyW } from './keyGeometry';

// ==================================================================================
// Hand assignment for two-staff piano files (two MIDI tracks / two MusicXML parts).
//
// Legacy helper preserved for compatibility.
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
// Hand assignment ported verbatim from csimpkins22/mechanical-pianist
// (src/interpretation/HandAssignment.ts).
//
// A beam search over onset groups. Each search state carries where both hands
// are, which notes each is still holding and when each last moved; a group is
// split between the hands at every possible point and scored for reach, span,
// travel speed, hand collision, register and (when the file has them) the
// MIDI track a note came from. The cheapest path through the piece wins, so a
// split decision can depend on what comes several groups later.
//
// A hand holding a key is not tied to it: it may let go to play elsewhere (a
// bass note caught by the pedal goes on sounding while the hand moves up to
// play a chord in the middle of the keyboard). Letting go costs a little,
// more when no pedal holds the sound, so a hand keeps what it can comfortably
// hold and gives up only what would stretch it beyond reach.
// ==================================================================================

export interface AssignOptions<T> {
  /** the hand each note already has is the file's own split (two tracks / parts): a strong preference */
  useTracks?: boolean;
  /** notes that must keep their hand */
  isLocked?: (n: T) => boolean;
  /** sustain pedal changes (timeMs, down) */
  pedal?: { timeMs: number; down: boolean }[];
  /** optional map from note.originalTrackSourceInfo -> MIDI track name for trackHands() */
  trackNames?: Map<string, string>;
  /** beam width (default 40, matching mechanical-pianist) */
  beamWidth?: number;
}

interface AssignNote {
  midi: number;
  timeMs: number;
  durationMs: number;
  hand: Hand;
  originalTrackSourceInfo?: string;
}

interface OnsetGroup<T extends AssignNote> {
  time: number; // seconds
  notes: T[];   // sorted by pitch
}

const WHITE_PITCH = 0.0235; // metres per white key (matches mechanical-pianist WHITE_PITCH)
const W = WHITE_PITCH;
const keyXMeters = (midi: number): number => keyW(midi) * WHITE_PITCH;

const COMFORT_SPAN = 0.17; // just over an octave of white keys
const MAX_SPAN = 0.215; // a ninth/tenth: the modelled hand's limit
const MIDDLE_X = keyXMeters(62); // D4: soft boundary between the hands' registers

/** what it costs to let go of a sounding key to play elsewhere: little under the pedal, more without it */
const RELEASE_PEDALLED = 0.6;
const RELEASE_DRY = 3;

interface HState {
  pos: number; // centre of the hand's current position (x, metres)
  last: number; // time of last onset (seconds)
  held: { x: number; end: number }[];
}

interface BeamState {
  L: HState;
  R: HState;
  cost: number;
  parent: BeamState | null;
  assign: Hand[] | null; // per note of this group
}

/** Notes whose onsets chain within `gap` seconds (and span < maxSpan) form one group. */
function groupOnsets<T extends AssignNote>(notes: T[], gap = 0.035, maxSpan = 0.1): OnsetGroup<T>[] {
  const sorted = notes.slice().sort((a, b) => a.timeMs - b.timeMs || a.midi - b.midi);
  const groups: OnsetGroup<T>[] = [];
  let cur: T[] = [];
  let first = 0;
  let last = 0;
  for (const n of sorted) {
    const start = n.timeMs / 1000;
    if (cur.length && (start - last > gap || start - first > maxSpan)) {
      groups.push({ time: first, notes: cur.sort((a, b) => a.midi - b.midi) });
      cur = [];
    }
    if (!cur.length) first = start;
    cur.push(n);
    last = start;
  }
  if (cur.length) groups.push({ time: first, notes: cur.sort((a, b) => a.midi - b.midi) });
  return groups;
}

/** Track -> hand mapping when the file separates the hands into tracks (matches mechanical-pianist trackHands). */
function resolveTrackHands<T extends AssignNote>(
  notes: T[],
  trackNames?: Map<string, string>,
): Map<string, Hand> | null {
  const trackKeyOf = (n: T) => (trackNames && n.originalTrackSourceInfo ? n.originalTrackSourceInfo : n.hand);
  const used = Array.from(new Set(notes.map(trackKeyOf)));
  if (used.length !== 2) return null;

  if (trackNames) {
    const named = new Map<string, Hand>();
    for (const tk of used) {
      const nm = (trackNames.get(tk) ?? '').toLowerCase();
      if (/\b(left|lh|bass|links|gauche|sinistra)\b|left hand/.test(nm)) named.set(tk, 'left');
      else if (/\b(right|rh|treble|melody|rechts|droite|destra)\b|right hand/.test(nm)) named.set(tk, 'right');
    }
    if (named.size === 2 && new Set(named.values()).size === 2) return named;
  }

  const mean = (tk: string) => {
    const ns = notes.filter((n) => trackKeyOf(n) === tk);
    return ns.reduce((s, n) => s + n.midi, 0) / ns.length;
  };
  const [a, b] = used;
  const ma = mean(a);
  const mb = mean(b);
  if (Math.abs(ma - mb) < 5) return null;
  return new Map<string, Hand>([
    [a, ma < mb ? 'left' : 'right'],
    [b, ma < mb ? 'right' : 'left'],
  ]);
}

/** the cost of a hand shape: more than five keys, and spans beyond comfort and beyond reach */
function shapeCost(xs: number[]): number {
  let cost = 0;
  if (xs.length > 5) cost += 400 * (xs.length - 5);
  const s = Math.max(...xs) - Math.min(...xs);
  if (s > COMFORT_SPAN) cost += (12 * (s - COMFORT_SPAN)) / W;
  if (s > MAX_SPAN) cost += (150 * (s - MAX_SPAN)) / W;
  return cost;
}

function handCost(h: HState, xs: number[], t: number, hand: Hand, pedalled: boolean): { cost: number; next: HState } {
  let held = h.held.filter((n) => n.end > t + 0.01);
  if (!xs.length) return { cost: 0, next: { ...h, held } };
  // keep holding everything, or let go of what lies furthest from the new
  // notes, one key at a time, whichever costs least
  let cost = shapeCost(xs.concat(held.map((n) => n.x)));
  if (held.length && cost > 0) {
    const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
    const byDistance = held.slice().sort((a, b) => Math.abs(b.x - mid) - Math.abs(a.x - mid));
    const each = pedalled ? RELEASE_PEDALLED : RELEASE_DRY;
    for (let k = 1; k <= byDistance.length; k++) {
      const kept = byDistance.slice(k);
      const c = each * k + shapeCost(xs.concat(kept.map((n) => n.x)));
      if (c < cost) {
        cost = c;
        held = kept;
      }
    }
  }
  const all = xs.concat(held.map((n) => n.x));
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const centre = (lo + hi) / 2;
  const d = Math.abs(centre - h.pos);
  const dt = Math.max(0.04, t - h.last);
  // travel: distance, plus a penalty for moving fast
  const speed = d / dt;
  cost += (0.35 * d) / W + 0.9 * Math.max(0, speed - 0.5) * Math.min(1, d / (3 * W));
  // register preference: left hand low, right hand high (soft)
  for (const x of xs) {
    if (hand === 'left' && x > MIDDLE_X) cost += (0.25 * (x - MIDDLE_X)) / W;
    if (hand === 'right' && x < MIDDLE_X) cost += (0.25 * (MIDDLE_X - x)) / W;
  }
  const newHeld = held.slice();
  return { cost, next: { pos: centre, last: t, held: newHeld } };
}

let autoHands = true;
/** Settings switch: off keeps the file's own split (tracks / staves, or middle C for one track). */
export function setAutoHands(on: boolean) {
  autoHands = on;
}

/** Assigns `hand` to every note (mutates them) using mechanical-pianist's HandAssignment beam search. */
export function assignHands<T extends AssignNote>(notes: T[], opts: AssignOptions<T> = {}): T[] {
  if (!notes.length || !autoHands) return notes;
  const locked = opts.isLocked ?? (() => false);
  const beamWidth = opts.beamWidth ?? 40;
  const pedal = (opts.pedal ?? []).slice().sort((a, b) => a.timeMs - b.timeMs);
  const pedalDownAt = (timeSec: number) => {
    const ms = timeSec * 1000;
    let down = false;
    for (const e of pedal) {
      if (e.timeMs > ms) break;
      down = e.down;
    }
    return down;
  };

  const trackKeyOf = (n: T) => (opts.trackNames && n.originalTrackSourceInfo ? n.originalTrackSourceInfo : n.hand);
  const tracks = opts.useTracks ? resolveTrackHands(notes, opts.trackNames) : null;

  const groups = groupOnsets(notes);
  const startL: HState = { pos: keyXMeters(48), last: -10, held: [] };
  const startR: HState = { pos: keyXMeters(72), last: -10, held: [] };
  // start the hands near the first notes so the opening is not penalised
  if (groups.length) {
    const xs = groups.slice(0, 8).flatMap((g) => g.notes.map((n) => keyXMeters(n.midi)));
    const lo = Math.min(...xs);
    const hi = Math.max(...xs);
    startL.pos = Math.min(startL.pos, lo + 0.04);
    startR.pos = Math.max(startR.pos, hi - 0.04);
  }
  let beam: BeamState[] = [{ L: startL, R: startR, cost: 0, parent: null, assign: null }];

  for (const g of groups) {
    const k = g.notes.length;
    const xs = g.notes.map((n) => keyXMeters(n.midi));
    const pedalled = pedalDownAt(g.time);
    const forced = g.notes.map((n) => (locked(n) ? n.hand : undefined));
    const candidates: Hand[][] = [];
    for (let s = 0; s <= k; s++) {
      const a: Hand[] = g.notes.map((_, i) => forced[i] ?? (i < s ? 'left' : 'right'));
      if (!candidates.some((c) => c.every((h, i) => h === a[i]))) candidates.push(a);
    }
    const next: BeamState[] = [];
    for (const st of beam) {
      for (const a of candidates) {
        // notes forced by the user are never moved
        if (a.some((h, i) => forced[i] && forced[i] !== h)) continue;
        const lx = xs.filter((_, i) => a[i] === 'left');
        const rx = xs.filter((_, i) => a[i] === 'right');
        const l = handCost(st.L, lx, g.time, 'left', pedalled);
        const r = handCost(st.R, rx, g.time, 'right', pedalled);
        let cost = st.cost + l.cost + r.cost;
        // the hands must not collide: left stays left of right
        const lPos = lx.length ? l.next.pos : st.L.pos;
        const rPos = rx.length ? r.next.pos : st.R.pos;
        // (when the file says which hand plays what, interlocking hands are the
        // composer's intent and cost much less)
        const sep = rPos - lPos;
        const crowd = tracks ? 0.35 : 1;
        if (sep < 0.07) cost += crowd * Math.min(8, (4 * (0.07 - sep)) / W);
        if (lx.length && rx.length && Math.max(...lx) >= Math.min(...rx)) cost += 30 * crowd;
        if (tracks) {
          g.notes.forEach((n, i) => {
            const th = tracks.get(trackKeyOf(n));
            if (th && th !== a[i]) cost += 12;
          });
        }
        const L: HState = lx.length ? l.next : { ...st.L, held: l.next.held };
        const R: HState = rx.length ? r.next : { ...st.R, held: r.next.held };
        L.held = L.held.slice();
        R.held = R.held.slice();
        g.notes.forEach((n, i) => {
          const target = a[i] === 'left' ? L : R;
          target.held = target.held.concat([{ x: xs[i], end: (n.timeMs + n.durationMs) / 1000 }]);
        });
        next.push({ L, R, cost, parent: st, assign: a });
      }
    }
    // keep the best state per (rounded positions) signature, then the cheapest few
    next.sort((p, q) => p.cost - q.cost);
    const seen = new Set<string>();
    beam = [];
    for (const s of next) {
      const sig = `${Math.round(s.L.pos / (W * 0.5))}:${Math.round(s.R.pos / (W * 0.5))}:${s.L.held.length}:${s.R.held.length}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      beam.push(s);
      if (beam.length >= beamWidth) break;
    }
  }

  let s: BeamState | null = beam[0] ?? null;
  const path: BeamState[] = [];
  while (s && s.assign) {
    path.push(s);
    s = s.parent;
  }
  path.reverse();
  path.forEach((st, gi) => {
    groups[gi].notes.forEach((n, i) => {
      n.hand = st.assign![i];
    });
  });
  return notes;
}

/**
 * Streaming / real-time hand splitter for Free Play using the exact same
 * mechanical-pianist HandAssignment cost model (reach, span, travel speed,
 * hand separation/collision, D4 register boundary, and sustain pedal).
 */
export class RealtimeHandSplitter {
  private L: HState = { pos: keyXMeters(48), last: -10, held: [] };
  private R: HState = { pos: keyXMeters(72), last: -10, held: [] };
  private active = new Map<number, { hand: Hand; x: number }>();

  reset() {
    this.L = { pos: keyXMeters(48), last: -10, held: [] };
    this.R = { pos: keyXMeters(72), last: -10, held: [] };
    this.active.clear();
  }

  getHand(midi: number): Hand | undefined {
    return this.active.get(midi)?.hand;
  }

  noteOn(midi: number, timeMs: number, pedalled = false, fallbackSplitMidi = 60): Hand {
    const x = keyXMeters(midi);
    if (!autoHands) {
      const h: Hand = midi < fallbackSplitMidi ? 'left' : 'right';
      this.active.set(midi, { hand: h, x });
      return h;
    }

    const t = timeMs / 1000;
    const activeL: { x: number; end: number }[] = [];
    const activeR: { x: number; end: number }[] = [];
    this.active.forEach((info, m) => {
      if (m === midi) return;
      if (info.hand === 'left') activeL.push({ x: info.x, end: t + 10 });
      else activeR.push({ x: info.x, end: t + 10 });
    });

    const curL: HState = { pos: this.L.pos, last: this.L.last, held: activeL };
    const curR: HState = { pos: this.R.pos, last: this.R.last, held: activeR };

    // Evaluate assigning this note to Left vs Right using mechanical-pianist's handCost
    const evalChoice = (choice: Hand): { cost: number; nextL: HState; nextR: HState } => {
      const lx = choice === 'left' ? [x] : [];
      const rx = choice === 'right' ? [x] : [];
      const l = handCost(curL, lx, t, 'left', pedalled);
      const r = handCost(curR, rx, t, 'right', pedalled);
      let cost = l.cost + r.cost;

      const lPos = lx.length ? l.next.pos : curL.pos;
      const rPos = rx.length ? r.next.pos : curR.pos;
      const sep = rPos - lPos;
      if (sep < 0.07) cost += Math.min(8, (4 * (0.07 - sep)) / W);

      // Collision against currently held keys in the other hand
      if (choice === 'left' && activeR.length && x >= Math.min(...activeR.map((n) => n.x))) {
        cost += 30;
      } else if (choice === 'right' && activeL.length && x <= Math.max(...activeL.map((n) => n.x))) {
        cost += 30;
      }

      const nextL: HState = lx.length ? l.next : { ...curL, held: l.next.held };
      const nextR: HState = rx.length ? r.next : { ...curR, held: r.next.held };
      return { cost, nextL, nextR };
    };

    const optL = evalChoice('left');
    const optR = evalChoice('right');
    const chosen: Hand = optL.cost <= optR.cost ? 'left' : 'right';
    const win = chosen === 'left' ? optL : optR;
    this.L = win.nextL;
    this.R = win.nextR;
    this.active.set(midi, { hand: chosen, x });
    return chosen;
  }

  noteOff(midi: number) {
    this.active.delete(midi);
  }
}
