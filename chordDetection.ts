import type { MidiNotePlaybackItem } from './types';

/** Chord naming from the notes that sound together; used for the per-beat chord readout in piano mode. */

interface Template {
  name: string; // suffix after the root name
  intervals: number[]; // from the root
  /** intervals that may be left out (the fifth, usually) */
  optional: number[];
  /** small penalty: of two matching templates the simpler one wins */
  cost: number;
}

const TEMPLATES: Template[] = [
  { name: '', intervals: [0, 4, 7], optional: [7], cost: 0 },
  { name: 'm', intervals: [0, 3, 7], optional: [7], cost: 0 },
  { name: 'dim', intervals: [0, 3, 6], optional: [], cost: 0.06 },
  { name: 'aug', intervals: [0, 4, 8], optional: [], cost: 0.18 },
  { name: 'sus4', intervals: [0, 5, 7], optional: [], cost: 0.1 },
  { name: 'sus2', intervals: [0, 2, 7], optional: [], cost: 0.12 },
  { name: '7', intervals: [0, 4, 7, 10], optional: [7], cost: 0.05 },
  { name: 'maj7', intervals: [0, 4, 7, 11], optional: [7], cost: 0.05 },
  { name: 'm7', intervals: [0, 3, 7, 10], optional: [7], cost: 0.05 },
  { name: 'm(maj7)', intervals: [0, 3, 7, 11], optional: [7], cost: 0.2 },
  { name: 'dim7', intervals: [0, 3, 6, 9], optional: [], cost: 0.08 },
  { name: 'm7♭5', intervals: [0, 3, 6, 10], optional: [], cost: 0.08 },
  { name: '7sus4', intervals: [0, 5, 7, 10], optional: [7], cost: 0.16 },
  { name: '6', intervals: [0, 4, 7, 9], optional: [7], cost: 0.16 },
  { name: 'm6', intervals: [0, 3, 7, 9], optional: [7], cost: 0.18 },
  { name: 'add9', intervals: [0, 2, 4, 7], optional: [7], cost: 0.18 },
  { name: 'm(add9)', intervals: [0, 2, 3, 7], optional: [7], cost: 0.22 },
  { name: '9', intervals: [0, 2, 4, 7, 10], optional: [7], cost: 0.14 },
  { name: 'maj9', intervals: [0, 2, 4, 7, 11], optional: [7], cost: 0.2 },
  { name: 'm9', intervals: [0, 2, 3, 7, 10], optional: [7], cost: 0.2 },
  { name: '7♯5', intervals: [0, 4, 8, 10], optional: [], cost: 0.25 },
];

const NOTE_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export interface ChordResult {
  label: string;
  root: number; // pitch class
}

/**
 * Name the chord made by pitch classes.
 * @param weights  how much each pitch class sounds (index = pitch class, any positive scale)
 * @param bass     pitch class of the lowest sounding note (-1 if unknown)
 */
export interface RankedChord extends ChordResult {
  score: number;
}

/** The best few readings of the sounding pitch classes, best first. */
export function rankChords(weights: number[], bass: number, limit = 5): RankedChord[] {
  let max = 0;
  for (const w of weights) if (w > max) max = w;
  if (max <= 0) return [];
  // passing notes (a small share of the sound) are not part of the chord; the bass always is
  const present: number[] = [];
  const w: number[] = new Array(12).fill(0);
  let total = 0;
  for (let pc = 0; pc < 12; pc++) {
    if (weights[pc] >= max * 0.14 || (pc === bass && weights[pc] > 0)) {
      present.push(pc);
      w[pc] = weights[pc];
      total += weights[pc];
    }
  }
  if (present.length < 2) return [];

  if (present.length === 2) {
    // two notes: a fifth is a power chord, nothing else is called a chord
    const [a, b] = present;
    const d = (b - a + 12) % 12;
    if (d === 7) return [{ label: `${NOTE_NAMES[a]}5`, root: a, score: 0.5 }];
    if (d === 5) return [{ label: `${NOTE_NAMES[b]}5`, root: b, score: 0.5 }];
    return [];
  }

  const byLabel = new Map<string, RankedChord>();
  for (const root of present) {
    for (const t of TEMPLATES) {
      let covered = 0;
      let ok = true;
      for (const iv of t.intervals) {
        const pc = (root + iv) % 12;
        if (w[pc] > 0) covered += w[pc];
        else if (!t.optional.includes(iv)) { ok = false; break; }
      }
      if (!ok) continue;
      const extra = total - covered;
      let score = covered / total - 1.1 * (extra / total) - t.cost;
      if (root === bass) score += 0.12; // a chord is usually built on its lowest note
      if (w[root] > 0) score += 0.05 * (w[root] / max);
      if (score < 0.3) continue;
      let label = NOTE_NAMES[root] + t.name;
      if (bass >= 0 && bass !== root && t.intervals.some(iv => (root + iv) % 12 === bass)) label += `/${NOTE_NAMES[bass]}`;
      const prev = byLabel.get(label);
      if (!prev || score > prev.score) byLabel.set(label, { label, root, score });
    }
  }
  return [...byLabel.values()].sort((x, y) => y.score - x.score).slice(0, limit);
}

/**
 * Name the chord made by pitch classes.
 * @param weights  how much each pitch class sounds (index = pitch class, any positive scale)
 * @param bass     pitch class of the lowest sounding note (-1 if unknown)
 */
export function nameChord(weights: number[], bass: number): ChordResult | null {
  const r = rankChords(weights, bass, 1);
  return r.length ? { label: r[0].label, root: r[0].root } : null;
}

export interface ChordSpan {
  startMs: number;
  endMs: number;
  /** null when nothing recognisable sounds on this beat */
  label: string | null;
}

/**
 * One chord per beat: what sounds across each beat (overlap time of every note with the beat, the
 * lowest note counted as the bass). Beats with no recognisable chord stay `null`.
 */
export function buildChordTimeline(notes: MidiNotePlaybackItem[], beatTimesMs: number[]): ChordSpan[] {
  const out: ChordSpan[] = [];
  if (beatTimesMs.length < 2) return out;
  const sorted = [...notes].sort((a, b) => a.timeMs - b.timeMs);
  let startIdx = 0;
  let maxDur = 0;
  for (const n of sorted) if (n.durationMs > maxDur) maxDur = n.durationMs;
  const W: number[][] = [];
  const BASS: number[] = [];
  const bounds: Array<[number, number]> = [];
  for (let i = 0; i < beatTimesMs.length - 1; i++) {
    const a = beatTimesMs[i], b = beatTimesMs[i + 1];
    if (!(b > a)) continue;
    // notes that can still reach this beat start no earlier than a - maxDur
    while (startIdx < sorted.length && sorted[startIdx].timeMs + maxDur < a) startIdx++;
    const weights: number[] = new Array(12).fill(0);
    let lowest = Infinity;
    for (let k = startIdx; k < sorted.length; k++) {
      const n = sorted[k];
      if (n.timeMs >= b) break;
      const s = Math.max(a, n.timeMs), e = Math.min(b, n.timeMs + Math.max(n.durationMs, 60));
      const ov = e - s;
      if (ov <= 0) continue;
      const vel = 0.6 + 0.4 * Math.min(1, (n.velocity || 80) / 100);
      weights[n.midi % 12] += ov * vel;
      // a note struck inside this beat counts even when it is short (arpeggios, fast runs)
      if (n.timeMs >= a) weights[n.midi % 12] += 0.4 * (b - a) * vel;
      // the bass is the lowest note that sounds for a fair part of the beat (or is struck in it)
      if ((ov >= 0.35 * (b - a) || n.timeMs >= a) && n.midi < lowest) lowest = n.midi;
    }
    W.push(weights);
    BASS.push(lowest === Infinity ? -1 : lowest % 12);
    bounds.push([a, b]);
  }
  // Candidate readings per beat, from the beat itself plus a little of its neighbours (arpeggios, passing notes)
  const cands: RankedChord[][] = W.map((w, i) => {
    const mix = w.slice();
    for (const d of [-1, 1]) {
      const o = W[i + d];
      if (o) for (let k = 0; k < 12; k++) mix[k] += 0.3 * o[k];
    }
    let c = rankChords(mix, BASS[i], 5);
    if (c.length === 0) {
      // too thin even with neighbours: take the whole window of three beats
      const sum = w.slice();
      let bass = BASS[i];
      for (const d of [-1, 1]) {
        const o = W[i + d];
        if (!o) continue;
        for (let k = 0; k < 12; k++) sum[k] += o[k];
        if (bass < 0) bass = BASS[i + d];
      }
      c = rankChords(sum, bass, 5).map((x) => ({ ...x, score: x.score * 0.6 }));
    }
    return c;
  });
  // Best path over the beats: a good fit per beat, a price for every change of chord, so the name only
  // changes when the harmony really does (Viterbi).
  const labels: Array<string | null> = new Array(cands.length).fill(null);
  const trans = (x: RankedChord, y: RankedChord) => (x.label === y.label ? 0 : x.root === y.root ? 0.12 : 0.3);
  let prevScores: number[] = [];
  let prevCands: RankedChord[] = [];
  const back: number[][] = [];
  const pool: RankedChord[][] = [];
  for (let i = 0; i < cands.length; i++) {
    const cur = cands[i];
    if (cur.length === 0) { back.push([]); pool.push([]); continue; }
    const sc: number[] = [];
    const bk: number[] = [];
    for (const c of cur) {
      let best = 0, bi = -1;
      if (prevCands.length) {
        best = -Infinity;
        for (let k = 0; k < prevCands.length; k++) {
          const v = prevScores[k] - trans(prevCands[k], c);
          if (v > best) { best = v; bi = k; }
        }
      }
      sc.push(best + c.score);
      bk.push(bi);
    }
    back.push(bk); pool.push(cur);
    prevScores = sc; prevCands = cur;
  }
  // trace back through the beats that have candidates
  {
    let idx = -1, bestV = -Infinity;
    for (let k = 0; k < prevScores.length; k++) if (prevScores[k] > bestV) { bestV = prevScores[k]; idx = k; }
    for (let i = cands.length - 1; i >= 0 && idx >= 0; i--) {
      if (pool[i].length === 0) continue;
      labels[i] = pool[i][idx].label;
      idx = back[i][idx];
      // a beat with candidates whose predecessor skipped empty beats continues from the earlier non-empty beat
    }
  }
  for (let i = 0; i < labels.length; i++) out.push({ startMs: bounds[i][0], endMs: bounds[i][1], label: labels[i] });
  return stabilise(out);
}

/**
 * Calms the readout: beats with no chord carry the previous one, and a chord that lasts a single beat
 * (a passing / ornament chord) is absorbed into the chord before it, so the name only changes when a
 * new harmony really settles in.
 */
function stabilise(spans: ChordSpan[]): ChordSpan[] {
  const labels = spans.map((s) => s.label);
  // 1. short gaps (<= 2 beats) between the same chord, or after a chord, keep that chord
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] !== null) continue;
    let j = i;
    while (j < labels.length && labels[j] === null) j++;
    const prev = i > 0 ? labels[i - 1] : null;
    const fill = prev; // before the first chord (nothing played yet) stays empty
    if (fill) for (let k = i; k < j; k++) labels[k] = fill;
    i = j;
  }
  // 2. one-beat chords fold into the previous chord (repeat while it changes, alternations collapse)
  for (let pass = 0; pass < 2; pass++) {
    let i = 0;
    while (i < labels.length) {
      let j = i;
      while (j < labels.length && labels[j] === labels[i]) j++;
      if (j - i === 1 && i > 0 && labels[i] !== null && labels[i - 1] !== null) labels[i] = labels[i - 1];
      i = j;
    }
  }
  return spans.map((s, i) => ({ startMs: s.startMs, endMs: s.endMs, label: labels[i] }));
}

/** Index of the span that contains t (or the last one before it), -1 before the first. */
export function chordIndexAt(spans: ChordSpan[], t: number): number {
  let lo = 0, hi = spans.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (spans[mid].startMs <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
