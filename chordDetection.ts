import type { MidiNotePlaybackItem } from './types';

/**
 * Chord detection for the piano readout (falling notes + sheet music).
 *
 * How it works (a "segment and label" harmonic analysis, in the spirit of Pardo & Birmingham's HarmAn):
 *  1. Every beat gets a pitch-class profile: how long each pitch class sounds in it (sustain pedal included),
 *     with notes on weak positions that are short (passing / neighbour notes) counting less and the low
 *     register counting a little more.
 *  2. The local key is estimated bar by bar (Krumhansl-Kessler profiles over a few bars, smoothed).
 *  3. The music is cut into segments of whole beats; each segment gets the chord that explains its notes
 *     best (chord tones present, non-chord tones and missing chord tones penalised, a bonus when the bass is
 *     the root and when the chord belongs to the key). A dynamic programme picks the cuts: changing chord
 *     costs a little at a barline, more in the middle of a bar, so the chord only changes when the notes
 *     really ask for it, and arpeggios / broken chords are read as one chord.
 *  4. Names are spelled from the key (C♯m / G♯/B♯ in C♯ minor, not D♭m / A♭/C).
 */

// ---------------------------------------------------------------------------------------------------------
// Chord qualities

interface Quality {
  name: string;
  /** chord tones (semitones above the root) */
  iv: number[];
  /** tones that must really be there (the fifth of most chords may be left out) */
  req: number[];
  /** prior, as a share of the segment's weight (triads are the default reading) */
  prior: number;
  /** letter steps above the root letter for each chord tone (for spelling) */
  steps: Record<number, number>;
}

const QUALITIES: Quality[] = [
  { name: '', iv: [0, 4, 7], req: [0, 4], prior: 0, steps: { 0: 0, 4: 2, 7: 4 } },
  { name: 'm', iv: [0, 3, 7], req: [0, 3], prior: 0, steps: { 0: 0, 3: 2, 7: 4 } },
  { name: '7', iv: [0, 4, 7, 10], req: [0, 4, 10], prior: -0.07, steps: { 0: 0, 4: 2, 7: 4, 10: 6 } },
  { name: 'maj7', iv: [0, 4, 7, 11], req: [0, 4, 11], prior: -0.11, steps: { 0: 0, 4: 2, 7: 4, 11: 6 } },
  { name: 'm7', iv: [0, 3, 7, 10], req: [0, 3, 10], prior: -0.1, steps: { 0: 0, 3: 2, 7: 4, 10: 6 } },
  { name: 'dim', iv: [0, 3, 6], req: [0, 3, 6], prior: -0.04, steps: { 0: 0, 3: 2, 6: 4 } },
  { name: 'm7♭5', iv: [0, 3, 6, 10], req: [0, 3, 6, 10], prior: -0.06, steps: { 0: 0, 3: 2, 6: 4, 10: 6 } },
  { name: 'dim7', iv: [0, 3, 6, 9], req: [0, 3, 6, 9], prior: -0.04, steps: { 0: 0, 3: 2, 6: 4, 9: 6 } },
  { name: 'sus4', iv: [0, 5, 7], req: [0, 5, 7], prior: -0.1, steps: { 0: 0, 5: 3, 7: 4 } },
  { name: 'aug', iv: [0, 4, 8], req: [0, 4, 8], prior: -0.18, steps: { 0: 0, 4: 2, 8: 4 } },
  { name: '5', iv: [0, 7], req: [0, 7], prior: -0.12, steps: { 0: 0, 7: 4 } },
];

// ---------------------------------------------------------------------------------------------------------
// Spelling

const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const DEFAULT_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const GENERIC_STEPS = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]; // interval -> letter steps for a non-chord bass

function accidental(diff: number): string | null {
  switch (((diff % 12) + 12) % 12) {
    case 0: return '';
    case 1: return '♯';
    case 2: return '♯♯';
    case 11: return '♭';
    case 10: return '♭♭';
    default: return null;
  }
}

function noteName(letter: number, pc: number): string {
  const l = ((letter % 7) + 7) % 7;
  const acc = accidental(pc - LETTER_PC[l]);
  if (acc === null) return DEFAULT_NAMES[pc];
  if (acc.length > 1) {
    // a double sharp / flat reads badly in a chord symbol: the plain name of the same key instead
    const nat = LETTER_PC.indexOf(pc);
    if (nat >= 0) return LETTERS[nat];
    return acc[0] === '♯' ? LETTERS[LETTER_PC.indexOf((pc + 11) % 12)] + '♯' : LETTERS[LETTER_PC.indexOf((pc + 1) % 12)] + '♭';
  }
  return LETTERS[l] + acc;
}

interface Key {
  tonic: number; // pitch class
  minor: boolean;
  /** accidentals of the piece's key signature: > 0 sharps, < 0 flats (decides C♯ vs D♭ for black-key tonics) */
  dir?: number;
}

/** Major-key pitch class and accidental count of a key signature name like "E", "Bb", "C#m", "Ebm". */
export function parseKeySignature(sig: string | null | undefined): { majorPc: number; acc: number } | null {
  if (!sig) return null;
  const m = /^\s*([A-Ga-g])([#♯b♭]?)/.exec(sig);
  if (!m) return null;
  let pc = LETTER_PC[LETTERS.indexOf(m[1].toUpperCase())];
  let sign = 0;
  if (m[2] === '#' || m[2] === '♯') { pc = (pc + 1) % 12; sign = 1; }
  if (m[2] === 'b' || m[2] === '♭') { pc = (pc + 11) % 12; sign = -1; }
  const rest = sig.trim().slice(1).replace(/^[#♯b♭]/, '').trim();
  const minor = /^m(?!aj)/i.test(rest);
  const majorPc = minor ? (pc + 3) % 12 : pc;
  // accidentals of that major key: fifths from C
  const FIFTHS: Record<number, number> = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 5: -1, 10: -2, 3: -3, 8: -4 };
  let acc = FIFTHS[majorPc];
  if (majorPc === 1 && sign > 0 && !minor) acc = 7; // C♯ major
  if (majorPc === 6 && sign < 0 && !minor) acc = -6; // G♭ major
  if (minor && pc === 3 && sign < 0) acc = -6; // E♭ minor
  if (minor && pc === 10 && sign > 0) acc = 7; // A♯ minor
  return { majorPc, acc };
}

// tonic spelling with the fewest accidentals (letter index, accidental) for each pitch class
const MAJOR_TONIC: Array<[number, number]> = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
const MINOR_TONIC: Array<[number, number]> = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [6, -1], [6, 0]];
const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [0, 2, 3, 5, 7, 8, 10];

interface Speller {
  /** letter index of each pitch class as a chord root in this key */
  letterOf: number[];
}

const spellerCache = new Map<string, Speller>();

function spellerFor(key: Key | null): Speller {
  const id = key ? `${key.tonic}${key.minor ? 'm' : ''}${key.dir ?? 0}` : '-';
  const hit = spellerCache.get(id);
  if (hit) return hit;
  const letterOf: number[] = new Array(12).fill(-1);
  let sharpKey = 0;
  if (key) {
    let [tl] = (key.minor ? MINOR_TONIC : MAJOR_TONIC)[key.tonic];
    if (LETTER_PC.indexOf(key.tonic) < 0 && key.dir) {
      // a black-key tonic: spelled the way the key signature goes (G♯ minor under sharps, A♭ under flats)
      tl = key.dir > 0 ? LETTER_PC.indexOf((key.tonic + 11) % 12) : LETTER_PC.indexOf((key.tonic + 1) % 12);
    }
    const steps = key.minor ? MINOR_STEPS : MAJOR_STEPS;
    for (let d = 0; d < 7; d++) {
      const pc = (key.tonic + steps[d]) % 12;
      letterOf[pc] = (tl + d) % 7;
      const acc = pc - LETTER_PC[(tl + d) % 7];
      const a = ((acc % 12) + 12) % 12;
      if (a === 1) sharpKey++;
      if (a === 11) sharpKey--;
    }
    if (key.minor) {
      // the raised 6th and 7th of the minor scale keep their letters (F♯ and G♯ in A minor, B♯ in C♯ minor)
      const lt = (key.tonic + 11) % 12;
      if (letterOf[lt] < 0) letterOf[lt] = (tl + 6) % 7;
      const r6 = (key.tonic + 9) % 12;
      if (letterOf[r6] < 0) letterOf[r6] = (tl + 5) % 7;
    }
  }
  for (let pc = 0; pc < 12; pc++) {
    if (letterOf[pc] >= 0) continue;
    const nat = LETTER_PC.indexOf(pc);
    if (nat >= 0) { letterOf[pc] = nat; continue; }
    if (sharpKey > 0) letterOf[pc] = LETTER_PC.indexOf((pc + 11) % 12); // sharp of the letter below
    else if (sharpKey < 0) letterOf[pc] = LETTER_PC.indexOf((pc + 1) % 12); // flat of the letter above
    else letterOf[pc] = DEFAULT_NAMES[pc].length > 1 && DEFAULT_NAMES[pc].endsWith('♯')
      ? LETTER_PC.indexOf((pc + 11) % 12)
      : LETTER_PC.indexOf((pc + 1) % 12);
  }
  const sp = { letterOf };
  spellerCache.set(id, sp);
  return sp;
}

function chordLabel(root: number, q: Quality, bass: number, key: Key | null): string {
  const sp = spellerFor(key);
  const rl = sp.letterOf[root];
  let label = noteName(rl, root) + q.name;
  if (bass >= 0 && bass !== root) {
    const iv = (bass - root + 12) % 12;
    const step = q.steps[iv] ?? GENERIC_STEPS[iv];
    label += '/' + noteName(rl + step, bass);
  }
  return label;
}

// ---------------------------------------------------------------------------------------------------------
// Key estimation (Krumhansl-Kessler)

const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function correlate(v: number[], profile: number[], tonic: number): number {
  let mv = 0, mp = 0;
  for (let i = 0; i < 12; i++) { mv += v[i]; mp += profile[i]; }
  mv /= 12; mp /= 12;
  let num = 0, dv = 0, dp = 0;
  for (let i = 0; i < 12; i++) {
    const a = v[(i + tonic) % 12] - mv;
    const b = profile[i] - mp;
    num += a * b; dv += a * a; dp += b * b;
  }
  return dv > 0 && dp > 0 ? num / Math.sqrt(dv * dp) : 0;
}

/** one key per bar: windowed key profile, smoothed so the key only changes for a real modulation */
export function estimateKeys(barVectors: number[][], sigMajorPc: Array<number | null> = []): Key[] {
  const n = barVectors.length;
  if (n === 0) return [];
  const R = 4;
  const emis: number[][] = [];
  for (let b = 0; b < n; b++) {
    const v = new Array(12).fill(0);
    for (let k = Math.max(0, b - R); k <= Math.min(n - 1, b + R); k++) {
      const wgt = k === b ? 1.5 : 1;
      for (let i = 0; i < 12; i++) v[i] += barVectors[k][i] * wgt;
    }
    const row: number[] = [];
    for (let s = 0; s < 24; s++) row.push(correlate(v, s < 12 ? KK_MAJOR : KK_MINOR, s % 12));
    // the written key signature: its major key or its relative minor are the likely keys
    const sp = sigMajorPc[b];
    if (sp !== null && sp !== undefined) { row[sp] += 0.2; row[12 + ((sp + 9) % 12)] += 0.2; }
    emis.push(row);
  }
  // Viterbi, change penalty
  const PEN = 0.5;
  let score = emis[0].slice();
  const back: number[][] = [];
  for (let b = 1; b < n; b++) {
    let bestPrev = 0;
    for (let s = 1; s < 24; s++) if (score[s] > score[bestPrev]) bestPrev = s;
    const ns: number[] = new Array(24);
    const bk: number[] = new Array(24);
    for (let s = 0; s < 24; s++) {
      const stay = score[s];
      const move = score[bestPrev] - PEN;
      if (stay >= move) { ns[s] = stay + emis[b][s]; bk[s] = s; } else { ns[s] = move + emis[b][s]; bk[s] = bestPrev; }
    }
    back.push(bk);
    score = ns;
  }
  let s = 0;
  for (let k = 1; k < 24; k++) if (score[k] > score[s]) s = k;
  const states: number[] = new Array(n);
  states[n - 1] = s;
  for (let b = n - 1; b > 0; b--) { s = back[b - 1][s]; states[b - 1] = s; }
  return states.map((st) => ({ tonic: st % 12, minor: st >= 12 }));
}

// chords that belong to the key (diatonic), and the usual chromatic ones (secondary dominants, Neapolitan)
const keyChordCache = new Map<string, { diatonic: Set<string>; chromatic: Set<string> }>();

function keyChords(key: Key) {
  const id = `${key.tonic}${key.minor ? 'm' : ''}`;
  const hit = keyChordCache.get(id);
  if (hit) return hit;
  const t = key.tonic;
  const d = new Set<string>();
  const add = (deg: number, ...q: string[]) => q.forEach((x) => d.add(`${(t + deg) % 12}:${x}`));
  if (!key.minor) {
    add(0, '', 'maj7', '5', 'sus4'); add(2, 'm', 'm7'); add(4, 'm', 'm7'); add(5, '', 'maj7', 'sus4');
    add(7, '', '7', '5', 'sus4'); add(9, 'm', 'm7'); add(11, 'dim', 'm7♭5');
  } else {
    add(0, 'm', 'm7', '5'); add(2, 'dim', 'm7♭5'); add(3, '', 'maj7'); add(5, 'm', 'm7');
    add(7, '', '7', 'm', 'sus4', '5'); add(8, '', 'maj7'); add(10, '', '7'); add(11, 'dim', 'dim7');
  }
  const c = new Set<string>();
  // secondary dominants: a major / dominant 7th chord a fifth above a diatonic major or minor chord
  for (const deg of [2, 4, 5, 7, 9, 3, 8, 10]) {
    const r = (t + deg + 7) % 12;
    c.add(`${r}:`); c.add(`${r}:7`);
    c.add(`${(t + deg + 11) % 12}:dim7`); // leading-tone diminished 7ths
  }
  if (key.minor) c.add(`${(t + 1) % 12}:`); // Neapolitan
  else { c.add(`${(t + 5) % 12}:m`); c.add(`${(t + 8) % 12}:`); c.add(`${(t + 10) % 12}:`); } // borrowed iv, ♭VI, ♭VII
  const out = { diatonic: d, chromatic: c };
  keyChordCache.set(id, out);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Scoring one segment

interface Reading {
  root: number;
  q: Quality;
  score: number;
}

function bestReading(v: ArrayLike<number>, bass: number, key: Key | null): Reading | null {
  let total = 0;
  let max = 0;
  for (let i = 0; i < 12; i++) { total += v[i]; if (v[i] > max) max = v[i]; }
  if (total <= 1e-9) return null;
  const kc = key ? keyChords(key) : null;
  let best: Reading | null = null;
  for (let root = 0; root < 12; root++) {
    if (v[root] < 0.04 * total) continue; // the root has to sound
    for (const q of QUALITIES) {
      let P = 0;
      let miss = 0;
      for (const iv of q.iv) P += v[(root + iv) % 12];
      for (const iv of q.req) miss += Math.max(0, 0.1 * total - v[(root + iv) % 12]);
      const N = total - P;
      let s = P - N - 1.6 * miss + q.prior * total;
      if (bass >= 0) {
        if (bass === root) s += 0.08 * total;
        else if (!q.iv.includes((bass - root + 12) % 12)) s -= 0.04 * total;
      }
      if (kc) {
        const id = `${root}:${q.name}`;
        if (kc.diatonic.has(id)) s += 0.06 * total;
        else if (kc.chromatic.has(id)) s += 0.025 * total;
      }
      if (!best || s > best.score) best = { root, q, score: s };
    }
  }
  return best;
}

/**
 * Name the chord made by pitch classes (no context).
 * @param weights  how much each pitch class sounds (index = pitch class, any positive scale)
 * @param bass     pitch class of the lowest sounding note (-1 if unknown)
 */
export function nameChord(weights: number[], bass: number): { label: string; root: number } | null {
  const r = bestReading(weights, bass, null);
  if (!r) return null;
  let total = 0;
  for (const w of weights) total += w;
  if (r.score < 0.2 * total) return null;
  const b = bass >= 0 && weights[bass] > 0 ? bass : -1;
  return { label: chordLabel(r.root, r.q, b, null), root: r.root };
}

// ---------------------------------------------------------------------------------------------------------
// Timeline

export interface ChordSpan {
  startMs: number;
  endMs: number;
  /** null before the first note */
  label: string | null;
  /** how well the chord explains the notes (score per unit of sound, about -1..1.2) */
  confidence?: number;
}

interface PedalLike {
  timeMs: number;
  down: boolean;
}

/**
 * One label per beat (consecutive beats in the same segment share it).
 * @param beatTimesMs  beat start times (musical time), ascending
 * @param barStartsMs  bar start times (for where chord changes are cheap, and for the key)
 * @param pedalEvents  sustain pedal: notes keep ringing while it is down
 */
export function buildChordTimeline(
  notes: MidiNotePlaybackItem[],
  beatTimesMs: number[],
  barStartsMs: number[] = [],
  pedalEvents: PedalLike[] = [],
  keySignatureAt?: (timeMs: number) => string | null | undefined,
): ChordSpan[] {
  const beats = beatTimesMs.filter((t, i) => i === 0 || t > beatTimesMs[i - 1]);
  const nB = beats.length - 1;
  if (nB < 1 || notes.length === 0) return [];

  // pedal: ranges where it is down
  const pedal: Array<[number, number]> = [];
  {
    let open: number | null = null;
    for (const e of [...pedalEvents].sort((a, b) => a.timeMs - b.timeMs)) {
      if (e.down && open === null) open = e.timeMs;
      else if (!e.down && open !== null) { pedal.push([open, e.timeMs]); open = null; }
    }
    if (open !== null) pedal.push([open, Infinity]);
  }
  const pedalRelease = (t: number): number => {
    let lo = 0, hi = pedal.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (pedal[m][0] <= t) { if (t < pedal[m][1]) return pedal[m][1]; lo = m + 1; } else hi = m - 1;
    }
    return t;
  };

  const sorted = notes
    .filter((n) => n.midi >= 0 && n.durationMs > 0)
    .map((n) => {
      const end = n.timeMs + n.durationMs;
      const ring = Math.min(pedalRelease(end), end + 3000);
      return { midi: n.midi, on: n.timeMs, dur: n.durationMs, end: Math.max(end, ring), vel: n.velocity || 80 };
    })
    .sort((a, b) => a.on - b.on || a.midi - b.midi);
  // the top voice (melody) carries most of the non-chord tones: a note that is the highest one sounding
  // while something else sounds under it counts for less
  const melody: boolean[] = new Array(sorted.length).fill(false);
  {
    const active: number[] = [];
    for (let k = 0; k < sorted.length; k++) {
      const n = sorted[k];
      for (let a = active.length - 1; a >= 0; a--) if (sorted[active[a]].end <= n.on + 1) active.splice(a, 1);
      // notes struck together with it count as sounding
      let higher = false, under = false;
      for (const a of active) { if (sorted[a].midi > n.midi) higher = true; else if (sorted[a].midi < n.midi) under = true; }
      for (let q = k + 1; q < sorted.length && sorted[q].on - n.on < 30; q++) { if (sorted[q].midi > n.midi) higher = true; }
      melody[k] = !higher && under && n.midi >= 60;
      active.push(k);
      if (active.length > 40) active.shift();
    }
  }
  let maxSpan = 0;
  for (const n of sorted) maxSpan = Math.max(maxSpan, n.end - n.on);

  // 1. per-beat profiles and bass
  const V = new Float64Array(nB * 12);
  const bassMidi: number[] = new Array(nB).fill(Infinity);
  const beatTotal: number[] = new Array(nB).fill(0);
  let k0 = 0;
  for (let i = 0; i < nB; i++) {
    const a = beats[i], b = beats[i + 1], len = b - a;
    while (k0 < sorted.length && sorted[k0].on + maxSpan < a) k0++;
    for (let k = k0; k < sorted.length; k++) {
      const n = sorted[k];
      if (n.on >= b) break;
      const ov = Math.min(b, n.end) - Math.max(a, n.on);
      if (ov <= 0) continue;
      let w = ov / len;
      const struckHere = n.on >= a;
      // short notes off the beat are mostly passing / neighbour notes
      if (struckHere && n.on - a > 0.12 * len && n.dur < 0.5 * len) w *= 0.55;
      if (n.midi < 55) w *= 1.2;
      else if (melody[k]) w *= 0.7;
      w *= 0.7 + 0.3 * Math.min(1, n.vel / 100);
      V[i * 12 + (n.midi % 12)] += w;
      beatTotal[i] += w;
      // bass: the lowest note at the start of the beat, or held through a good part of it
      if ((n.on <= a + 0.12 * len || ov >= 0.4 * len) && n.midi < bassMidi[i]) bassMidi[i] = n.midi;
    }
    if (bassMidi[i] === Infinity) {
      for (let k = k0; k < sorted.length; k++) {
        const n = sorted[k];
        if (n.on >= b) break;
        if (Math.min(b, n.end) > Math.max(a, n.on) && n.midi < bassMidi[i]) bassMidi[i] = n.midi;
      }
    }
  }

  // 2. bars: beat position in the bar, and the key of each bar
  const bars = barStartsMs.length > 0 ? [...barStartsMs].sort((x, y) => x - y) : [];
  const barOf: number[] = new Array(nB).fill(0);
  const posInBar: number[] = new Array(nB).fill(0);
  if (bars.length > 0) {
    let bi = 0;
    for (let i = 0; i < nB; i++) {
      while (bi + 1 < bars.length && bars[bi + 1] <= beats[i] + 1) bi++;
      barOf[i] = beats[i] + 1 < bars[0] ? -1 : bi;
    }
  } else {
    for (let i = 0; i < nB; i++) barOf[i] = Math.floor(i / 4);
  }
  const barLen = new Map<number, number>();
  for (let i = 0; i < nB; i++) {
    posInBar[i] = i > 0 && barOf[i - 1] === barOf[i] ? posInBar[i - 1] + 1 : 0;
    barLen.set(barOf[i], (barLen.get(barOf[i]) ?? 0) + 1);
  }
  const nBars = Math.max(0, ...barOf) + 1;
  const barVec: number[][] = Array.from({ length: nBars }, () => new Array(12).fill(0));
  for (let i = 0; i < nB; i++) {
    if (barOf[i] < 0) continue;
    for (let p = 0; p < 12; p++) barVec[barOf[i]][p] += V[i * 12 + p];
  }
  const barTime: number[] = new Array(nBars).fill(Infinity);
  for (let i = 0; i < nB; i++) if (barOf[i] >= 0 && barTime[barOf[i]] === Infinity) barTime[barOf[i]] = beats[i];
  const sigs = barTime.map((t) => (keySignatureAt && t !== Infinity ? parseKeySignature(keySignatureAt(t)) : null));
  const keys = estimateKeys(barVec, sigs.map((x) => (x ? x.majorPc : null)));
  keys.forEach((k, b) => { const sg = sigs[b]; if (sg) k.dir = sg.acc; });
  const keyAt = (i: number): Key | null => (keys.length ? keys[Math.max(0, barOf[i])] ?? null : null);

  // 3. segmentation by dynamic programming
  const nonzero = beatTotal.filter((x) => x > 0).sort((x, y) => x - y);
  const refW = nonzero.length ? nonzero[Math.floor(nonzero.length / 2)] : 1;
  let maxBarLen = 4;
  for (const l of barLen.values()) maxBarLen = Math.max(maxBarLen, l);
  const L = Math.min(16, maxBarLen * 2);
  const changeCost = (i: number): number => {
    const len = barLen.get(barOf[i]) ?? 4;
    const pos = posInBar[i];
    const f = pos === 0 ? 0.3 : len % 2 === 0 && pos === len / 2 ? 0.75 : len % 3 === 0 && pos % 3 === 0 ? 0.75 : 1.4;
    return f * refW;
  };
  const best = new Float64Array(nB + 1).fill(-Infinity);
  const from = new Int32Array(nB + 1).fill(-1);
  const segChord: Array<Array<Reading | null>> = Array.from({ length: nB + 1 }, () => []);
  best[0] = 0;
  const acc = new Float64Array(12);
  for (let i = 0; i < nB; i++) {
    if (best[i] === -Infinity) continue;
    acc.fill(0);
    const key = keyAt(i);
    let segBass = Infinity;
    for (let j = i + 1; j <= Math.min(nB, i + L); j++) {
      const beat = j - 1;
      for (let p = 0; p < 12; p++) acc[p] += V[beat * 12 + p];
      // bass of the segment: its first beat's bass when there is one
      if (segBass === Infinity && bassMidi[beat] !== Infinity) segBass = bassMidi[beat];
      const r = bestReading(acc, segBass === Infinity ? -1 : segBass % 12, key);
      const sc = (r ? r.score : 0) - (i > 0 ? changeCost(i) : 0);
      const v = best[i] + sc;
      if (v > best[j]) { best[j] = v; from[j] = i; segChord[j][0] = r; }
    }
  }

  // 4. read back, one label per beat
  const labels: Array<string | null> = new Array(nB).fill(null);
  const conf: number[] = new Array(nB).fill(0);
  {
    let j = nB;
    while (j > 0) {
      const i = from[j];
      const r = segChord[j][0];
      if (r) {
        // the bass the label shows: the segment's first-beat bass, if it sounds enough
        let total = 0;
        const v = new Array(12).fill(0);
        for (let b = i; b < j; b++) for (let p = 0; p < 12; p++) { v[p] += V[b * 12 + p]; total += V[b * 12 + p]; }
        let bm = Infinity;
        for (let b = i; b < j && bm === Infinity; b++) bm = bassMidi[b];
        let bass = bm === Infinity ? -1 : bm % 12;
        if (bass >= 0 && v[bass] < 0.06 * total) bass = -1;
        const label = chordLabel(r.root, r.q, bass, keyAt(i));
        const c = total > 0 ? r.score / total : 0;
        // a poor fit (a bare melodic line, a run of passing notes) gets no chord rather than a guess
        if (c >= 0.4) for (let b = i; b < j; b++) { labels[b] = label; conf[b] = c; }
      }
      j = i;
    }
  }
  // beats with nothing sounding keep the chord before them (nothing before the first note)
  for (let i = 1; i < nB; i++) if (labels[i] === null && beatTotal[i] === 0) labels[i] = labels[i - 1];

  const out: ChordSpan[] = [];
  for (let i = 0; i < nB; i++) out.push({ startMs: beats[i], endMs: beats[i + 1], label: labels[i], confidence: conf[i] });
  return out;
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
