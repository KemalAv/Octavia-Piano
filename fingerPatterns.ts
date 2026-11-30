// Familiar figures in one hand's notes, and the fingerings pianists learn for them.
//
// The method follows csimpkins22/mechanical-pianist (Patterns / Conventions): recognised
// figures only become soft priors (a finger the search is nudged toward, with a weight).
// The search still weighs them against reach, held keys and timing, so a scale fragment
// that fits under five fingers, or a run that collides with a held note, is still
// fingered sensibly.
//
//   scale runs      stepwise runs longer than a hand position, fitted to a major key or a
//                   white-key minor: the conventional scale fingering
//   chromatic runs  thumb on white keys, 3 on black keys, 2 where two white keys meet
//   arpeggios       broken root-position triads on white roots over more than an octave
//   motifs          an exact repeat of an earlier figure is nudged toward the fingering the
//                   first one got

export type Finger = 1 | 2 | 3 | 4 | 5;
export type HandSide = 'left' | 'right';

/** One note as the engine sees it (seconds). */
export interface PNote {
  id: number;
  midi: number;
  start: number;
  end: number;
  velocity: number;
}

export interface Prior {
  fingers: Finger[];
  weight: number;
  source: 'scale' | 'chromatic' | 'arpeggio' | 'motif';
}
export type Priors = Map<number, Prior>;

export interface Group {
  time: number;
  notes: PNote[]; // sorted by pitch
}

const isBlackPc = (pc: number) => pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;

/** Notes whose onsets chain within `gap` seconds (and span < maxSpan) are struck together. */
export function groupOnsets(notes: PNote[], gap = 0.035, maxSpan = 0.1): Group[] {
  const sorted = notes.slice().sort((a, b) => a.start - b.start || a.midi - b.midi);
  const groups: Group[] = [];
  let cur: PNote[] = [];
  let first = 0;
  let last = 0;
  for (const n of sorted) {
    if (cur.length && (n.start - last > gap || n.start - first > maxSpan)) {
      groups.push({ time: first, notes: cur.sort((a, b) => a.midi - b.midi) });
      cur = [];
    }
    if (!cur.length) first = n.start;
    cur.push(n);
    last = n.start;
  }
  if (cur.length) groups.push({ time: first, notes: cur.sort((a, b) => a.midi - b.midi) });
  return groups;
}

// ---------------------------------------------------------------- conventions
// Major scales, ascending. `start`: finger on the tonic where a run begins; `cyc`: fingers
// on degrees 1..7 in the middle of a run; `top`: finger on the tonic where an ascending run
// ends. Descending runs use the same finger on each note.
interface ScaleFingering {
  start: Finger;
  cyc: Finger[];
  top: Finger;
}
const R_C: ScaleFingering = { start: 1, cyc: [1, 2, 3, 1, 2, 3, 4], top: 5 };
const L_C: ScaleFingering = { start: 5, cyc: [1, 4, 3, 2, 1, 3, 2], top: 1 };
const L_FLAT: ScaleFingering = { start: 3, cyc: [3, 2, 1, 4, 3, 2, 1], top: 3 };

const MAJOR: Record<HandSide, Record<number, ScaleFingering>> = {
  right: {
    0: R_C, 7: R_C, 2: R_C, 9: R_C, 4: R_C, 11: R_C,
    5: { start: 1, cyc: [1, 2, 3, 4, 1, 2, 3], top: 4 },
    10: { start: 2, cyc: [4, 1, 2, 3, 1, 2, 3], top: 4 },
    3: { start: 3, cyc: [3, 1, 2, 3, 4, 1, 2], top: 3 },
    8: { start: 3, cyc: [3, 4, 1, 2, 3, 1, 2], top: 3 },
    1: { start: 2, cyc: [2, 3, 1, 2, 3, 4, 1], top: 2 },
    6: { start: 2, cyc: [2, 3, 4, 1, 2, 3, 1], top: 2 },
  },
  left: {
    0: L_C, 7: L_C, 2: L_C, 9: L_C, 4: L_C, 5: L_C,
    11: { start: 4, cyc: [1, 3, 2, 1, 4, 3, 2], top: 1 },
    10: L_FLAT, 3: L_FLAT, 8: L_FLAT, 1: L_FLAT,
    6: { start: 4, cyc: [4, 3, 2, 1, 3, 2, 1], top: 4 },
  },
};

const MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_STEPS = [
  [0, 2, 3, 5, 7, 8, 10],
  [0, 2, 3, 5, 7, 8, 11],
  [0, 2, 3, 5, 7, 9, 11],
];

/** Conventional finger for each note of a scale run (minors on white tonics as their parallel major). */
function scaleFingers(tonic: number, hand: HandSide, midis: number[], steps: number[]): (Finger | null)[] {
  const sf = MAJOR[hand][tonic];
  const up = midis[midis.length - 1] > midis[0];
  const lo = up ? 0 : midis.length - 1;
  const hi = up ? midis.length - 1 : 0;
  return midis.map((m, i) => {
    const deg = steps.indexOf((((m - tonic) % 12) + 12) % 12);
    if (deg < 0) return null;
    if (deg === 0 && i === lo) return sf.start;
    if (deg === 0 && i === hi) return sf.top;
    return sf.cyc[deg];
  });
}

// ---------------------------------------------------------------- recognition
const MAX_IOI = 0.45; // slower than this, a stepwise line is a melody rather than a run
const SCALE_W = 1.4;
const ARP_W = 1.2;
const CHROM_W = 4; // the conventional 1-3 chromatic fingering costs the most thumb passing, so it needs a firmer nudge

function singles(notes: PNote[]) {
  return groupOnsets(notes).map((g) => (g.notes.length === 1 ? g.notes[0] : null));
}

/** maximal one-direction runs whose steps pass `ok` (a turn shares its turning note) */
function runs(ev: (PNote | null)[], ok: (d: number) => boolean): PNote[][] {
  const out: PNote[][] = [];
  let cur: PNote[] = [];
  let dir = 0;
  const flush = () => {
    if (cur.length) out.push(cur);
    cur = [];
    dir = 0;
  };
  for (const n of ev) {
    if (!n) {
      flush();
      continue;
    }
    if (!cur.length) {
      cur = [n];
      continue;
    }
    const p = cur[cur.length - 1];
    const d = n.midi - p.midi;
    const fits = n.start - p.start <= MAX_IOI && ok(Math.abs(d));
    if (fits && (dir === 0 || Math.sign(d) === dir)) {
      cur.push(n);
      dir = Math.sign(d);
    } else {
      flush();
      if (fits) {
        cur = [p, n];
        dir = Math.sign(d);
      } else cur = [n];
    }
  }
  flush();
  return out;
}

interface Key {
  tonic: number;
  steps: number[];
  minor: boolean;
}
const KEYS: Key[] = [];
for (let k = 0; k < 12; k++) {
  KEYS.push({ tonic: k, steps: MAJOR_STEPS, minor: false });
  if (!isBlackPc(k)) for (const steps of MINOR_STEPS) KEYS.push({ tonic: k, steps, minor: true });
}

function fitKey(run: PNote[]): Key | null {
  const pcs = [...new Set(run.map((n) => n.midi % 12))];
  const fits = KEYS.filter((k) => pcs.every((pc) => k.steps.includes((pc - k.tonic + 12) % 12)));
  if (!fits.length) return null;
  const ends = new Set([run[0].midi % 12, run[run.length - 1].midi % 12]);
  const fifths = (k: number) => Math.min((k * 7) % 12, 12 - ((k * 7) % 12));
  fits.sort((a, b) => Number(ends.has(b.tonic)) - Number(ends.has(a.tonic)) || Number(a.minor) - Number(b.minor) || fifths(a.tonic) - fifths(b.tonic));
  return fits[0];
}

export function patternPriors(notes: PNote[], hand: HandSide): Priors {
  const priors: Priors = new Map();
  const ev = singles(notes);

  // scales and chromatic runs (steps up to the harmonic minor's augmented second)
  for (const run of runs(ev, (d) => d >= 1 && d <= 3)) {
    const distinct = new Set(run.map((n) => n.midi)).size;
    const span = Math.abs(run[run.length - 1].midi - run[0].midi);
    if (distinct < 6 || span < 8) continue;
    const wide = run.filter((n, i) => i > 0 && Math.abs(n.midi - run[i - 1].midi) === 3).length;
    if (wide > Math.ceil(span / 12)) continue; // more than one augmented second per octave: a broken chord
    const chromatic = run.every((n, i) => i === 0 || Math.abs(n.midi - run[i - 1].midi) === 1);
    if (chromatic) {
      for (const n of run) {
        const pc = n.midi % 12;
        const f: Finger = isBlackPc(pc) ? 3 : (hand === 'right' ? pc === 5 || pc === 0 : pc === 4 || pc === 11) ? 2 : 1;
        priors.set(n.id, { fingers: [f], weight: CHROM_W, source: 'chromatic' });
      }
      continue;
    }
    const key = fitKey(run);
    if (!key) continue;
    const fs = scaleFingers(key.tonic, hand, run.map((n) => n.midi), key.steps);
    run.forEach((n, i) => {
      const f = fs[i];
      // a run's ends stay free unless they are the tonic: runs start and stop anywhere
      const end = i === 0 || i === run.length - 1;
      if (f && (!end || (n.midi - key.tonic) % 12 === 0)) priors.set(n.id, { fingers: [f], weight: SCALE_W, source: 'scale' });
    });
  }

  // arpeggios: thirds and fourths in one direction over more than an octave
  for (const run of runs(ev, (d) => d >= 3 && d <= 5)) {
    const span = Math.abs(run[run.length - 1].midi - run[0].midi);
    if (run.length < 5 || span <= 12) continue;
    const pcs = new Set(run.map((n) => n.midi % 12));
    if (pcs.size !== 3) continue;
    let root = -1;
    let third = 4;
    for (const r of pcs)
      for (const t of [3, 4])
        if (pcs.has((r + t) % 12) && pcs.has((r + 7) % 12)) {
          root = r;
          third = t;
        }
    if (root < 0 || isBlackPc(root)) continue;
    const up = run[run.length - 1].midi > run[0].midi;
    const lo = up ? 0 : run.length - 1;
    const hi = up ? run.length - 1 : 0;
    run.forEach((n, i) => {
      const iv = (n.midi % 12 - root + 12) % 12;
      const f: Finger[] =
        hand === 'right'
          ? [i === hi ? 5 : iv === 0 ? 1 : iv === third ? 2 : 3]
          : i === lo && iv === 0
            ? [5]
            : iv === 0
              ? [1]
              : iv === third
                ? [4, 3]
                : [2];
      priors.set(n.id, { fingers: f, weight: ARP_W, source: 'arpeggio' });
    });
  }
  return priors;
}

/** Exact repeats (pitches and rhythm) of an earlier figure of `len` onsets: the earlier fingers. */
export function motifPriors(notes: PNote[], fingers: Map<number, Finger>, len = 4, weight = 1.2): Priors {
  const priors: Priors = new Map();
  const groups = groupOnsets(notes);
  const sig = groups.map((g) => g.notes.map((n) => n.midi).join('.'));
  const seen = new Map<string, number>();
  for (let i = 0; i + len <= groups.length; i++) {
    const ioi = (k: number) => (groups[k + 1] ? groups[k + 1].time - groups[k].time : 0);
    let key = sig.slice(i, i + len).join('|') + '#';
    for (let k = 0; k < len - 1; k++) key += Math.round(ioi(i + k) * 20) + ',';
    const j = seen.get(key);
    if (j === undefined) {
      seen.set(key, i);
      continue;
    }
    if (j + len > i) continue; // overlaps itself (a trill or repeated note)
    for (let k = 0; k < len; k++) {
      const a = groups[j + k].notes;
      const b = groups[i + k].notes;
      a.forEach((n, x) => {
        const f = fingers.get(n.id);
        if (f && b[x] && !priors.has(b[x].id)) priors.set(b[x].id, { fingers: [f], weight, source: 'motif' });
      });
    }
  }
  return priors;
}
