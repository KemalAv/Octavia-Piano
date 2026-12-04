// Fingered notes -> continuous hand motion, planned once for the whole piece.
//
// Method after csimpkins22/mechanical-pianist (MotionPlanner / HandPoser), rewritten for
// Octavia's human hand (lateral motion and finger heights; the 3D rig turns them into a
// pose). Everything is a pure function of time, so scrubbing, pausing and seeking always
// show the same hand.
//
//   1. Every note pulls the palm toward the place that puts its finger on its key, starting
//      as early as the music allows (a rest is a chance to travel, a fast run is not).
//   2. The pull is blurred with a zero-phase filter, so the hand starts moving before it has
//      to: anticipation falls out of non-causal smoothing.
//   3. While fingers hold keys the palm is kept inside the window that lets every one of
//      them stay on its key (projected and re-smoothed a few times). Where no key is held,
//      the hand travels on a minimum-jerk path timed by the distance; keys the hand cannot
//      keep are let go early enough for that trip (the onset never moves).
//   4. Corners where a window starts or ends are eased with quintics, so the hand never
//      stops dead or leaps off the instant a finger lets go.
//   5. Fingers are not sampled: each fingertip is evaluated from that finger's own note
//      list at any t (prepare, strike, hold, release, travel).

import type { MidiNotePlaybackItem } from './types';
import { WHITE_WIDTH, isBlack, keyX } from './keyGeometry';

export const RATE = 60; // samples per second
const KEY_RETURN = 0.085; // seconds for a released key to rise
/** world units per metre (a white key is 2.36 units, 23.5 mm) */
const PER_M = WHITE_WIDTH / 0.0235;
/** how far the palm may drift sideways from a finger's ideal while it holds a key (thumb..little) */
const LATERAL_TOL = [0.046, 0.022, 0.016, 0.018, 0.034].map((m) => m * PER_M);
/** the thumb reaches much further under the palm than away from it */
const THUMB_UNDER_TOL = 0.065 * PER_M;
/** shoulders either side of the keyboard's centre, and how far back the elbow is */
const SHOULDER_X = 0.19 * PER_M;
const ELBOW_Z = 0.36 * PER_M;

type Side = 'left' | 'right';

export interface PlannedNote {
  midi: number;
  finger: number; // 1..5
  x: number; // key centre (world)
  black: boolean;
  velocity: number;
  start: number; // s
  /** fingertip lands on the key (a little before the onset) */
  contact: number;
  /** finger lets go of the key (the written end, unless the finger or the hand is needed elsewhere) */
  keyEnd: number;
  /** fingertip leaves the key after riding it up */
  leave: number;
  /** passing over (finger) or under (thumb) another finger on its way in */
  transit: 'over' | 'under' | null;
}

export interface HandTrack {
  side: Side;
  dir: 1 | -1;
  t0: number;
  /** palm (hand centre) x, world units, sampled at RATE */
  x: Float32Array;
  /** extra height of the whole hand (world units): idle rest, arcs over leaps, giving way to the other hand */
  lift: Float32Array;
  /** how far the hand turns (radians, + = fingers lean toward the little finger): the forearm
   *  points back toward its shoulder, and the hand turns a little for thumb passages */
  turn: Float32Array;
  /** 0..1: how far a free thumb tucks in under the palm, out of the other hand's way */
  tuck: Float32Array;
  /** per finger 1..5 (index 0 unused), sorted by contact */
  fingers: PlannedNote[][];
  /** natural fingertip offsets from the palm (canonical, world), thumb..little */
  natural: number[];
}

export interface MotionPlan {
  left: HandTrack;
  right: HandTrack;
}

export interface HandSample {
  palm: number;
  lift: number;
  turn: number;
  tuck: number;
  /** fingertip x (world), thumb..little */
  tipX: number[];
  /** fingertip height above the key top (world units) when free; while on its key, minus how far it is pressed (0..1) */
  height: number[];
  /** the key is down under this finger */
  down: boolean[];
  /** 0..1: how close the finger is to striking its next key */
  near: number[];
  /** 0..1: how much the fingertip is over a key (on it, leaving it or arriving) rather than resting */
  onKey: number[];
  /** the key the fingertip is over or heading to (-1 when resting) */
  midi: number[];
}

// ---------------------------------------------------------------- small maths
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const minJerk = (u: number) => u * u * u * (10 - 15 * u + 6 * u * u);
/** a quick rise that carries on a little past its end and settles back */
const easeOutGive = (u: number) => {
  const v = clamp(u, 0, 1) - 1;
  return 1 + 2.2 * v * v * v + 1.2 * v * v;
};

/** quintic with given end positions and velocities (per unit u) and no acceleration at either end */
function hermite5(p0: number, v0: number, p1: number, v1: number, u: number): number {
  const u3 = u * u * u;
  const u4 = u3 * u;
  const u5 = u4 * u;
  return p0 * (1 - 10 * u3 + 15 * u4 - 6 * u5) + v0 * (u - 6 * u3 + 8 * u4 - 3 * u5) + v1 * (-4 * u3 + 7 * u4 - 3 * u5) + p1 * (10 * u3 - 15 * u4 + 6 * u5);
}

/** zero-phase Gaussian blur, sigma in samples */
function blur(src: Float32Array, sigma: number): Float32Array {
  const out = new Float32Array(src.length);
  if (sigma < 0.5) {
    out.set(src);
    return out;
  }
  const r = Math.ceil(sigma * 3);
  const w = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += w[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < w.length; i++) w[i] /= sum;
  const n = src.length;
  for (let i = 0; i < n; i++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) {
      const j = i + k < 0 ? 0 : i + k >= n ? n - 1 : i + k;
      acc += src[j] * w[k + r];
    }
    out[i] = acc;
  }
  return out;
}

function sampleAt(arr: Float32Array, t0: number, t: number): number {
  const x = (t - t0) * RATE;
  if (x <= 0) return arr[0];
  const n = arr.length - 1;
  if (x >= n) return arr[n];
  const i = Math.floor(x);
  return arr[i] + (arr[i + 1] - arr[i]) * (x - i);
}

/** Time for the hand to travel d world units sideways (about 0.15 s for a few cm, 0.25 s for 25 cm). */
export function travelTime(d: number): number {
  return 0.08 + (0.7 * d) / PER_M;
}

const keyTravel = (velocity: number) => 0.046 - 0.03 * clamp(velocity, 0, 1);

// ---------------------------------------------------------------- planning
function window(n: PlannedNote, dir: number, natural: number[]): [number, number] {
  const u = n.x - dir * natural[n.finger - 1];
  let lo = LATERAL_TOL[n.finger - 1];
  let hi = lo;
  if (n.finger === 1) {
    if (dir > 0) lo = THUMB_UNDER_TOL;
    else hi = THUMB_UNDER_TOL;
  }
  return [u - lo, u + hi];
}

/** replace the corners projection leaves where a held key's window starts or ends with quintics */
function easeCorners(x: Float32Array, lo: Float32Array, hi: Float32Array) {
  const n = x.length;
  const LIM = (0.0035 * PER_M * 14400) / (RATE * RATE); // ~50 m/s² in units per sample²
  const E = 1e-5;
  const held = (k: number) => lo[k] > -Infinity || hi[k] < Infinity;
  const letGo = (j: number) => (hi[j] < Infinity && x[j] >= hi[j] - E && hi[j + 1] > hi[j] + E) || (lo[j] > -Infinity && x[j] <= lo[j] + E && lo[j + 1] < lo[j] - E);
  const caught = (j: number) => (lo[j + 1] > -Infinity && x[j + 1] <= lo[j + 1] + E && lo[j + 1] > lo[j] + E) || (hi[j + 1] < Infinity && x[j + 1] >= hi[j + 1] - E && hi[j + 1] < hi[j] - E);
  for (let k = 2; k < n - 2; k++) {
    if (!held(k - 1) && !held(k) && !held(k + 1)) continue;
    const dd = x[k + 1] - 2 * x[k] + x[k - 1];
    if (Math.abs(dd) < LIM) continue;
    const jump = (Math.abs(x[k + 1] - x[k]) + Math.abs(x[k] - x[k - 1])) / PER_M;
    const L = Math.round(RATE * clamp(0.05 + 2.5 * jump, 0.05, 0.2));
    let a: number;
    let b: number;
    if (letGo(k) || letGo(k - 1)) {
      a = letGo(k) ? k : k - 1;
      b = a + L;
    } else if (caught(k) || caught(k - 1)) {
      b = caught(k) ? k + 1 : k;
      a = b - L;
    } else {
      a = k - (L >> 1);
      b = k + (L >> 1);
    }
    if (a < 1 || b > n - 2 || b - a < 2) continue;
    const T = b - a;
    const v0 = (x[a] - x[a - 1]) * T;
    const v1 = (x[b + 1] - x[b]) * T;
    for (let j = a + 1; j < b; j++) x[j] = hermite5(x[a], v0, x[b], v1, (j - a) / T);
    k = b;
  }
}

function planHand(all: MidiNotePlaybackItem[], side: Side, t0: number, n: number, naturalW: number[]): HandTrack {
  const dir: 1 | -1 = side === 'right' ? 1 : -1;
  const natural = naturalW.map((v) => v * WHITE_WIDTH);
  const notes: PlannedNote[] = all
    .filter((m) => m.hand === side && m.finger && m.finger >= 1 && m.finger <= 5)
    .map((m) => {
      const start = m.timeMs / 1000;
      const v = m.velocity ?? 0.7;
      return {
        midi: m.midi,
        finger: m.finger!,
        x: keyX(m.midi),
        black: isBlack(m.midi),
        velocity: v,
        start,
        contact: start - keyTravel(v),
        keyEnd: start + Math.max(0.06, m.durationMs / 1000),
        leave: 0,
        transit: null,
      } as PlannedNote;
    })
    .sort((a, b) => a.start - b.start || a.midi - b.midi);

  const fingers: PlannedNote[][] = [[], [], [], [], [], []];
  for (const p of notes) fingers[p.finger].push(p);

  // A finger that is needed again lets go in time; a key struck again lets go in time for the
  // finger to lift (up to 120 ms before the re-strike, never shorter than a 35 ms hold).
  for (const list of fingers)
    for (let i = 0; i + 1 < list.length; i++) {
      const a = list[i];
      const b = list[i + 1];
      if (b.contact < a.keyEnd + 0.02) a.keyEnd = Math.max(a.start + 0.035, b.contact - 0.03);
    }
  {
    const lastOn = new Map<number, PlannedNote>();
    for (const p of notes) {
      const q = lastOn.get(p.midi);
      if (q && q.keyEnd > p.contact - 0.03) {
        const gap = p.contact - q.start;
        q.keyEnd = Math.max(q.start + 0.035, p.contact - Math.min(0.12, gap * 0.4));
      }
      lastOn.set(p.midi, p);
    }
  }
  const win = notes.map((p) => window(p, dir, natural));
  // Leaps: a key the hand cannot keep while it is at its next notes is let go early enough for
  // the hand to get there unhurried.
  for (let i = 0; i < notes.length; i++) {
    const p = notes[i];
    for (let j = i - 1; j >= 0 && p.start - notes[j].start < 8; j--) {
      const h = notes[j];
      if (h.start >= p.start - 0.02 || h.midi === p.midi || h.keyEnd <= p.contact - 1.2) continue;
      const [alo, ahi] = win[j];
      const [blo, bhi] = win[i];
      if (alo <= bhi && blo <= ahi) continue; // one hand position holds one and reaches the other
      const d = Math.abs((alo + ahi) / 2 - (blo + bhi) / 2);
      const latest = p.contact - (travelTime(d) + 0.08);
      if (h.keyEnd <= latest) continue;
      h.keyEnd = Math.max(h.start + 0.045, Math.min(h.keyEnd, latest));
    }
  }
  // After release the fingertip rides its key up, for less time when the finger is needed again
  // soon, or when the hand has to go somewhere the key cannot come along to.
  const posInFinger = new Map<PlannedNote, number>();
  for (const list of fingers) list.forEach((p, k) => posInFinger.set(p, k));
  for (let i = 0; i < notes.length; i++) {
    const p = notes[i];
    const nextSame = fingers[p.finger][posInFinger.get(p)! + 1];
    let room = nextSame ? nextSame.contact - p.keyEnd : 1;
    for (let j = i + 1; j < notes.length && notes[j].start - p.start < 3; j++) {
      const q = notes[j];
      if (q.contact < p.keyEnd) continue;
      if (win[j][0] > win[i][1] || win[i][0] > win[j][1]) {
        const d = Math.abs((win[j][0] + win[j][1]) / 2 - (win[i][0] + win[i][1]) / 2);
        room = Math.min(room, q.contact - p.keyEnd - travelTime(d));
        break;
      }
    }
    p.leave = p.keyEnd + Math.min(KEY_RETURN * 0.75, Math.max(0.012, room * 0.35));
  }

  // anticipation window per note: the time since this hand's previous onset
  const lead = new Float32Array(notes.length);
  {
    let prevOnset = -10;
    let groupStart = -10;
    notes.forEach((p, i) => {
      if (p.start - groupStart > 0.04) {
        prevOnset = groupStart;
        groupStart = p.start;
      }
      lead[i] = clamp(p.start - prevOnset, 0.08, 0.65);
    });
  }
  const engagement = (p: PlannedNote, t: number, ld: number) => {
    const e = Math.max(p.keyEnd, p.start + 0.05);
    if (t < p.start) return smoothstep(p.start - ld, p.start - 0.02, t);
    if (t <= e) return 1;
    return 1 - smoothstep(e, e + 0.16, t);
  };
  const home = notes.length ? notes[0].x - dir * natural[2] : keyX(side === 'right' ? 67 : 52);

  // ---- 1. the pull of every note
  const num = new Float32Array(n);
  const den = new Float32Array(n);
  const busy = new Float32Array(n);
  notes.forEach((p, i) => {
    const u = p.x - dir * natural[p.finger - 1];
    const a = Math.max(0, Math.floor((p.start - lead[i] - t0) * RATE));
    const b = Math.min(n - 1, Math.ceil((Math.max(p.keyEnd, p.start + 0.05) + 0.16 - t0) * RATE));
    for (let k = a; k <= b; k++) {
      const w = engagement(p, t0 + k / RATE, lead[i]);
      num[k] += u * w;
      den[k] += w;
      if (w > busy[k]) busy[k] = w;
    }
  });
  // weighted average, carried forward and back where nothing pulls
  let x = new Float32Array(n);
  {
    const carried = new Float32Array(n);
    let last = NaN;
    for (let i = 0; i < n; i++) {
      if (den[i] > 1e-4) last = num[i] / den[i];
      carried[i] = last;
    }
    let next = NaN;
    for (let i = n - 1; i >= 0; i--) {
      if (!Number.isNaN(carried[i])) next = carried[i];
      else carried[i] = Number.isNaN(next) ? home : next;
    }
    for (let i = 0; i < n; i++) {
      const w = Math.min(1, den[i]);
      x[i] = den[i] > 1e-4 ? (num[i] / den[i]) * w + carried[i] * (1 - w) : carried[i];
    }
  }
  x = blur(x, 0.05 * RATE);

  // ---- 2. reachability while keys are held: project, re-smooth, repeat
  const lo = new Float32Array(n).fill(-Infinity);
  const hi = new Float32Array(n).fill(Infinity);
  notes.forEach((p, i) => {
    const a = Math.max(0, Math.floor((p.contact - t0) * RATE));
    const b = Math.min(n - 1, Math.ceil((p.leave - t0) * RATE));
    for (let k = a; k <= b; k++) {
      if (win[i][0] > lo[k]) lo[k] = win[i][0];
      if (win[i][1] < hi[k]) hi[k] = win[i][1];
    }
  });
  const project = () => {
    for (let k = 0; k < n; k++) {
      if (lo[k] > hi[k]) x[k] = (lo[k] + hi[k]) / 2;
      else if (x[k] < lo[k]) x[k] = lo[k];
      else if (x[k] > hi[k]) x[k] = hi[k];
    }
  };
  for (let it = 0; it < 4; it++) {
    project();
    if (it < 3) x = blur(x, 0.02 * RATE);
  }

  // ---- 3. travel where no key is held: minimum-jerk, timed by the distance
  const held = (k: number) => lo[k] > -Infinity || hi[k] < Infinity;
  const fits = (a: number, b: number, from: number, to: number) => {
    for (let j = from; j <= to; j++) {
      const v = x[a] + (x[b] - x[a]) * minJerk((j - a) / (b - a));
      if (v < lo[j] - 1e-6 || v > hi[j] + 1e-6) return false;
    }
    return true;
  };
  for (let k = 0; k < n; ) {
    if (held(k)) {
      k++;
      continue;
    }
    let e = k;
    while (e < n && !held(e)) e++;
    if (k > 0 && e < n) {
      let a = k - 1;
      let b = e;
      const d = Math.abs(x[b] - x[a]);
      if (d > 0.004 * PER_M) {
        const want = travelTime(d) * RATE;
        if (b - a < want) {
          // a short gap: set off while a finger is still letting go, settle as the next lands
          const ext = Math.round(0.15 * RATE);
          for (let c = a - 1; c >= Math.max(1, k - 1 - ext) && b - c <= want; c--) {
            if (!fits(c, b, c, k - 1)) break;
            a = c;
          }
          for (let c = b + 1; c <= Math.min(n - 2, e + ext) && c - a <= want; c++) {
            if (!fits(a, c, e, c)) break;
            b = c;
          }
        }
        const xa = x[a];
        const xb = x[b];
        const span = b - a;
        const T = Math.min(span, travelTime(Math.abs(xb - xa)) * RATE);
        const s0 = a + Math.min(0.35 * (span - T), 0.3 * RATE);
        for (let j = a + 1; j < b; j++) x[j] = xa + (xb - xa) * minJerk(clamp((j - s0) / T, 0, 1));
      }
    }
    k = e;
  }
  for (let it = 0; it < 2; it++) {
    easeCorners(x, lo, hi);
    project();
  }

  // ---- 4. height of the whole hand: resting when idle, arcs over leaps
  const holding = new Float32Array(n);
  for (const p of notes) {
    const a = Math.max(0, Math.floor((p.contact - 0.03 - t0) * RATE));
    const b = Math.min(n - 1, Math.ceil((p.keyEnd + 0.03 - t0) * RATE));
    for (let k = a; k <= b; k++) holding[k] = 1;
  }
  const holdingS = blur(holding, 0.02 * RATE);
  const busyS = blur(busy, 0.35 * RATE);
  const speed = new Float32Array(n);
  for (let k = 1; k < n - 1; k++) speed[k] = (Math.abs(x[k + 1] - x[k - 1]) * RATE) / 2 / PER_M; // m/s
  const speedS = blur(speed, 0.06 * RATE);
  // attack: the wrist gives a little under each strike, then recovers (more for loud chords)
  const dips = new Float32Array(n);
  {
    let g0 = 0;
    let g1 = 0;
    notes.forEach((p, i) => {
      while (notes[g0].start < p.start - 0.04) g0++;
      if (g1 < i) g1 = i;
      while (g1 + 1 < notes.length && notes[g1 + 1].start < p.start + 0.04) g1++;
      const group = g1 - g0 + 1;
      const depth = ((0.0012 + 0.0042 * p.velocity) * (group >= 3 ? 1.4 : 1)) / Math.sqrt(group);
      const s = p.start;
      const ka = Math.max(0, Math.floor((s - 0.05 - t0) * RATE));
      const kb = Math.min(n - 1, Math.ceil((s + 0.45 - t0) * RATE));
      for (let k = ka; k <= kb; k++) {
        const t = t0 + k / RATE;
        dips[k] -= depth * (t < s ? smoothstep(s - 0.05, s + 0.01, t) : 1 - smoothstep(s + 0.02, s + 0.45, t));
      }
    });
  }
  const liftRaw = new Float32Array(n);
  for (let k = 0; k < n; k++)
    liftRaw[k] = (0.012 * (1 - busyS[k]) + 0.035 * Math.tanh(speedS[k] / 1.1) * (1 - holdingS[k]) + Math.max(-0.009, dips[k])) * PER_M;
  const lift = blur(liftRaw, 0.03 * RATE);

  // turn: the forearm points back toward its shoulder (a hand far up the keyboard leans out),
  // and the hand turns a little toward the little finger while the thumb passes under
  const under = new Float32Array(n);
  notes.forEach((p, i) => {
    if (p.finger !== 1) return;
    const disp = dir * (p.x - (sampleAt(x, t0, p.start) + dir * natural[0])); // + = further under the palm
    const amount = clamp(disp / (0.04 * PER_M), 0, 1);
    if (amount <= 0) return;
    const a = Math.max(0, Math.floor((p.start - lead[i] - t0) * RATE));
    const b = Math.min(n - 1, Math.ceil((p.keyEnd + 0.16 - t0) * RATE));
    for (let k = a; k <= b; k++) under[k] = Math.max(under[k], amount * engagement(p, t0 + k / RATE, lead[i]));
  });
  const underS = blur(under, 0.07 * RATE);
  const shoulder = (keyX(21) + keyX(108)) / 2 + dir * SHOULDER_X;
  const turnRaw = new Float32Array(n);
  for (let k = 0; k < n; k++) turnRaw[k] = 0.5 * Math.atan2(0.5 * dir * (x[k] - shoulder), ELBOW_Z);
  const turnS = blur(turnRaw, 0.25 * RATE);
  for (let k = 0; k < n; k++) turnS[k] += 0.2 * underS[k];
  const turn = blur(turnS, 0.06 * RATE);

  // ---- 5. crossings: does a finger pass over (or the thumb under) a finger that holds a key?
  for (const list of fingers)
    for (let i = 1; i < list.length; i++) {
      const p = list[i];
      const q0 = list[i - 1];
      if (Math.abs(p.x - q0.x) < 0.012 * PER_M) continue;
      const ta = q0.keyEnd;
      const tb = p.contact;
      if (tb - ta > 1.5) continue;
      // notes struck within the few seconds before (a key held longer is let go by then anyway)
      let j0 = 0;
      for (let lo2 = 0, hi2 = notes.length; lo2 < hi2; ) {
        const mid = (lo2 + hi2) >> 1;
        if (notes[mid].start < ta - 4) lo2 = j0 = mid + 1;
        else hi2 = mid;
      }
      for (let j = j0; j < notes.length; j++) {
        const q = notes[j];
        if (q.start > tb) break;
        if (q.finger === p.finger || q.keyEnd <= ta || q.contact >= tb) continue;
        if ((q.x - q0.x) * (q.x - p.x) >= 0) continue;
        if (p.finger === 1 || q.finger === 1 || Math.sign(dir * (p.x - q0.x)) !== Math.sign(p.finger - q.finger)) {
          p.transit = p.finger === 1 ? 'under' : 'over';
          break;
        }
      }
    }

  return { side, dir, t0, x, lift, turn, tuck: new Float32Array(n), fingers, natural };
}

/**
 * Plans both hands. `naturalW`: the relaxed fingertip offsets from the palm centre in white
 * keys (thumb..little, right-hand frame), matching the hand that will be drawn.
 */
export function planMotion(notes: MidiNotePlaybackItem[], naturalW: number[]): MotionPlan {
  let a = Infinity;
  let b = -Infinity;
  for (const m of notes) {
    a = Math.min(a, m.timeMs / 1000);
    b = Math.max(b, (m.timeMs + m.durationMs) / 1000);
  }
  if (!Number.isFinite(a)) {
    a = 0;
    b = 1;
  }
  const t0 = a - 1;
  const n = Math.ceil((b + 1 - t0) * RATE) + 1;
  const left = planHand(notes, 'left', t0, n, naturalW);
  const right = planHand(notes, 'right', t0, n, naturalW);
  // When the hands play close together their thumbs reach toward each other; a pianist tucks
  // a free thumb in under the palm. How near each thumb comes to the other thumb or the other
  // palm, taken a little ahead of time and eased, is how far a free thumb tucks.
  const nat0 = naturalW[0] * WHITE_WIDTH;
  const nearL = new Float32Array(n);
  const nearR = new Float32Array(n);
  const M = (v: number) => v * PER_M;
  for (let k = 0; k < n; k++) {
    const thumbL = left.x[k] - nat0; // left hand: thumb on the right of the palm
    const thumbR = right.x[k] + nat0;
    const thumbs = thumbR - thumbL - M(0.03);
    nearL[k] = 1 - smoothstep(0, M(0.035), Math.min(thumbs, right.x[k] - thumbL - M(0.045)));
    nearR[k] = 1 - smoothstep(0, M(0.035), Math.min(thumbs, thumbR - left.x[k] - M(0.045)));
  }
  const hold = Math.round(0.15 * RATE);
  for (const [track, near] of [
    [left, nearL],
    [right, nearR],
  ] as [HandTrack, Float32Array][]) {
    const held = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      let m = 0;
      for (let j = Math.max(0, k - hold); j <= Math.min(n - 1, k + hold); j++) if (near[j] > m) m = near[j];
      held[k] = m;
    }
    track.tuck = blur(held, 0.05 * RATE);
  }
  return { left, right };
}

/** Last index with contact <= t, or -1. */
function lastContact(list: PlannedNote[], t: number): number {
  let lo = 0;
  let hi = list.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid].contact <= t) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** The hand at time t (seconds, same clock as the notes' timeMs / 1000). */
export function sampleHand(track: HandTrack, t: number): HandSample {
  const palm = sampleAt(track.x, track.t0, t);
  const out: HandSample = {
    palm,
    lift: sampleAt(track.lift, track.t0, t),
    turn: sampleAt(track.turn, track.t0, t),
    tuck: sampleAt(track.tuck, track.t0, t),
    tipX: [0, 0, 0, 0, 0],
    height: [0, 0, 0, 0, 0],
    down: [false, false, false, false, false],
    near: [0, 0, 0, 0, 0],
    onKey: [0, 0, 0, 0, 0],
    midi: [-1, -1, -1, -1, -1],
  };
  const HOVER = 0.0035 * PER_M; // a resting fingertip floats just above the keys
  for (let f = 1; f <= 5; f++) {
    const i = f - 1;
    const list = track.fingers[f];
    const ci = lastContact(list, t);
    const cur = ci >= 0 ? list[ci] : null;
    const nxt = list[ci + 1] ?? null;

    if (cur && t <= cur.leave) {
      // in contact: the fingertip rides the key exactly
      let press: number;
      if (t < cur.start) press = clamp((t - cur.contact) / Math.max(0.005, cur.start - cur.contact), 0, 1);
      else if (t <= cur.keyEnd) press = 1;
      else press = 1 - clamp((t - cur.keyEnd) / KEY_RETURN, 0, 1);
      out.tipX[i] = cur.x;
      out.height[i] = -press;
      out.down[i] = t <= cur.keyEnd;
      out.near[i] = 1;
      out.onKey[i] = 1;
      out.midi[i] = cur.midi;
      continue;
    }

    // free: between notes, preparing, or resting
    // (a free thumb tucks in under the palm when the other hand is close)
    const rest = palm + track.dir * (track.natural[i] + (f === 1 ? 0.033 * PER_M * out.tuck : 0));
    const tr = cur ? cur.leave : -Infinity;
    const tc = nxt ? nxt.contact : Infinity;
    const avail = Math.min(4, tc - tr);
    const wPrev = cur ? 1 - smoothstep(tr, tr + 0.22, t) : 0;
    const prepT = clamp(avail * 0.85, 0.05, 0.55);
    const leadT = clamp(avail * 0.18, 0.008, 0.05);
    const wNext = nxt ? smoothstep(tc - prepT, tc - leadT, t) : 0;
    // The fingertip keeps its shape relative to the palm: it blends toward where it will stand
    // *relative to the palm*, not toward the key's absolute position. (Blending to the absolute
    // position pulled a free finger several keys away from a palm that had not travelled yet, a
    // stretched, detached finger when the next notes are far away and fast.)
    const restAtTime = (tt: number) =>
      sampleAt(track.x, track.t0, tt) +
      track.dir * (track.natural[i] + (f === 1 ? 0.033 * PER_M * sampleAt(track.tuck, track.t0, tt) : 0));
    const offPrev = cur ? cur.x - restAtTime(cur.leave) : 0;
    const offNext = nxt ? nxt.x - restAtTime(nxt.contact) : 0;
    let lx = rest + offPrev * wPrev * (1 - wNext) + offNext * wNext;
    let lift = 0;
    if (nxt) {
      lift = clamp(0.0035 + 0.015 * nxt.velocity, 0.004, 0.02) * PER_M * Math.min(1, avail / 0.3);
      if (nxt.transit === 'over') lift += 0.012 * PER_M * Math.min(1, avail / 0.2);
      if (nxt.transit === 'under') lift = Math.min(lift, 0.002 * PER_M);
    }
    const plateau = HOVER + (nxt ? lift * smoothstep(tc - prepT, tc - prepT * 0.4, t) : 0);
    let y = plateau;
    // rising off the previous key
    if (cur) {
      const rho = clamp(avail * 0.35, 0.02, 0.09);
      if (t < tr + rho) y = Math.min(y, plateau * easeOutGive((t - tr) / rho));
    }
    // the strike: accelerating down onto the next key
    if (nxt) {
      const delta = clamp(avail * 0.45, 0.028, 0.11) * (1.15 - 0.35 * nxt.velocity);
      if (t > tc - delta) {
        const u = (t - (tc - delta)) / delta;
        y = Math.min(y, plateau * (1 - u * u));
      }
    }
    out.tipX[i] = lx;
    out.height[i] = y;
    out.near[i] = wNext;
    out.onKey[i] = Math.max(wPrev, wNext);
    out.midi[i] = wNext >= wPrev ? (nxt ? nxt.midi : -1) : cur ? cur.midi : -1;
  }
  return out;
}
