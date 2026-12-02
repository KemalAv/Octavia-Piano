import { MidiNotePlaybackItem, AnalysisResult, ExtendedResult, AnalysisConfig } from './types';
import { DRUM_PRIMARY_MIDI_MAP } from './constants';

export interface FineTunedWeights {
  piano_stretch_mult: number;
  piano_internal_stretch: number;
  piano_leap_strain: number;
  piano_double_stop: number;
  piano_jackhammer: number;
  piano_finger_flow: number;
  piano_hand_jump: number;
  piano_black_key_awkward: number;
  piano_finger_independence: number;
  piano_hand_collision: number;
  piano_stamina_fatigue: number;
  piano_arpeggio_sweep: number;
  piano_octave_staccato: number;
  piano_unison_discount: number;
  piano_chord_buff: number;

  drum_foot_kick: number;
  drum_stick_jackhammer: number;
  drum_stick_move: number;
  drum_crossed_arms: number;
  drum_polyrhythm: number;
  drum_roll_fatigue: number;
  drum_stamina_fatigue: number;

  piano_global_factor: number;
  drum_global_factor: number;
}

export const DEFAULT_FINE_TUNED_WEIGHTS: FineTunedWeights = {
  piano_stretch_mult: 1,
  piano_internal_stretch: 1,
  piano_leap_strain: 1,
  piano_double_stop: 1,
  piano_jackhammer: 1,
  piano_finger_flow: 1,
  piano_hand_jump: 1,
  piano_black_key_awkward: 1,
  piano_finger_independence: 1,
  piano_hand_collision: 1,
  piano_stamina_fatigue: 1,
  piano_arpeggio_sweep: 1,
  piano_octave_staccato: 1,
  piano_unison_discount: 0.6,
  piano_chord_buff: 1,
  drum_foot_kick: 1,
  drum_stick_jackhammer: 1,
  drum_stick_move: 1,
  drum_crossed_arms: 1,
  drum_polyrhythm: 1,
  drum_roll_fatigue: 1,
  drum_stamina_fatigue: 1,
  piano_global_factor: 1,
  drum_global_factor: 1,
};

export const DEFAULT_ANALYSIS_CONFIG: AnalysisConfig = {
  densityWindowMs: 1000,
  densityStepMs: 250,
  densityMinNorm: 0.1,
  densityMaxNorm: 80,
  awkwardIntervalMin: 3,
  awkwardIntervalMax: 4,
  awkwardGapMin: 0.02,
  awkwardGapMax: 0.09,
  awkwardWeightMax: 0.36,
  zigzagGapMin: 0.05,
  zigzagGapMax: 0.03,
  zigzagWeightMax: 0.95,
  repetitionWindow: 250,
  repetitionWeightMin: 0,
  repetitionWeightMax: 0.75,
  abstractnessWeightMax: 33,
  timingVarianceMax: 1000,
  complexityAwkwardWeight: 0.4,
  complexityZigzagWeight: 0.25,
  complexityAbstractWeight: 0.06,
  complexityTimingWeight: 0.34,
  complexityFinalMin: 0.064,
  complexityFinalMax: 0.35,
  tightIntervalMax: 6.2,
  tightIntervalDtMax: 202,
  tightIntervalMinNorm: 0.08,
  tightIntervalMaxNorm: 0.7,
  chordMobilityMinInterval: 6.3,
  chordMobilityMinNorm: 22,
  chordMobilityMaxNorm: 220,
  effortWindow: 500,
  effortStep: 250,
  effortNormMin: 0.4,
  effortNormMax: 88,
  effortConsistencyDiscount: 0.08,
  rangeWindow: 2000,
  rangeStep: 500,
  rangeNormMin: 20,
  rangeNormMax: 118,
  arpNpsMin: 0.6,
  arpNpsMax: 123,
  arpRangeMin: 5.9,
  arpRangeMax: 39,
  arpJumpSmall: 5,
  arpJumpSmallWeight: 0,
  arpJumpLarge: 9.5,
  arpJumpLargeWeight: 0,
  arpJumpWeight: 0.16,
  arpZigzagWeight: 0.12,
  arpSpeedWeight: 0.3,
  arpRangeWeight: 0.4,
  arpJumpZigzagWeight: 0.2,
  arpConsistencyWeight: 0.05,
  trillRatio: 1,
  trillMaxInterval: 3.2,
  trillMaxGap: 275,
  trillNormMin: 0.08,
  trillNormMax: 0.28,
  npsNormMin: 0.2,
  npsNormMax: 192,
  weightSpeedNps: 0.2,
  weightSpeedDensity: 0.4,
  weightSpeedEffort: 0.4,
  polyphonyNormMin: 0,
  polyphonyNormMax: 6,
  weightCompPolyphony: 0.08,
  weightCompAbstract: 0.32,
  weightCompInterval: 0.12,
  weightCompChordMobility: 0.03,
  weightCompRange: 0.36,
  durationNormMin: 20,
  durationNormMax: 275,
  finalWeightSpeed: 3,
  finalWeightComplexity: 5,
  finalWeightArpeggio: 2.5,
  penaltyRepetition: 0.25,
  penaltyTrill: 0.25,
  bonusStamina: 0.25,
  expFactor: 2.6,
  scale: 0.5,
  base: 0.25,
};

// ============================================================
// CORE UTILITIES
// ============================================================
const norm = (v: number, min: number, max: number): number => {
  if (!isFinite(v) || !isFinite(min) || !isFinite(max)) return 0;
  if (max === min) return 0;
  const x = (v - min) / (max - min);
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const curved = Math.log1p(x * 9) / Math.log1p(9); // soften scaling
  return Math.max(0, Math.min(1, curved));
};

const avg = (arr: number[]): number =>
  arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

function calculateDifficultyLevels(performanceScore: number): { difficultyLevel: number; starLevel: number } {
  let difficultyLevel = 1;
  if (performanceScore < 100)
    difficultyLevel = 1 + norm(performanceScore, 1, 100) * 2; // Range 1-3 (Novice)
  else if (performanceScore < 225)
    difficultyLevel = 3 + norm(performanceScore, 100, 225) * 1; // Range 3-4 (Beginner)
  else if (performanceScore < 550)
    difficultyLevel = 4 + norm(performanceScore, 225, 550) * 2; // Range 4-6 (Intermediate)
  else if (performanceScore < 900)
    difficultyLevel = 6 + norm(performanceScore, 550, 900) * 2; // Range 6-8 (Advanced)
  else if (performanceScore < 1400)
    difficultyLevel = 8 + norm(performanceScore, 900, 1400) * 2; // Range 8-10 (Virtuoso)
  else if (performanceScore < 10000)
    difficultyLevel = 10 + norm(performanceScore, 1400, 10000) * 10; // Range 10-20 (Legendary)
  else
    difficultyLevel = 20 + Math.log10(performanceScore / 10000) * 10;

  const starLevel = Math.max(1, difficultyLevel);
  return {
    difficultyLevel: +difficultyLevel.toFixed(2),
    starLevel: +starLevel.toFixed(1),
  };
}

/** Inverse of calculateDifficultyLevels: the performance score that maps to `level`. */
function levelToPerformanceScore(level: number): number {
  const bands: [number, number, number, number][] = [
    [1, 3, 1, 100],
    [3, 4, 100, 225],
    [4, 6, 225, 550],
    [6, 8, 550, 900],
    [8, 10, 900, 1400],
    [10, 20, 1400, 10000],
  ];
  if (level <= 1) return 1;
  for (const [a, b, lo, hi] of bands) {
    if (level < b) {
      const y = (level - a) / (b - a);
      const x = (Math.pow(10, y) - 1) / 9; // inverse of norm()'s log curve
      return lo + x * (hi - lo);
    }
  }
  return 10000 * Math.pow(10, (level - 20) / 10);
}

// Map MIDI pitches to structured columns
function getColumn(midi: number, mode: 'piano' | 'drum'): number {
  if (mode === 'drum') {
    if (midi === 36) return 0; // Bass / Kick (Foot pedal)
    if (midi === 38) return 1; // Snare
    if (midi === 44) return 0; // Hi-hat pedal (second foot)
    if (midi === 42 || midi === 46) return 2; // Hi-Hats
    if (midi === 41 || midi === 45 || midi === 48) return 3; // Toms
    if (midi === 49 || midi === 51) return 4; // Cymbals (Crash / Ride)
    return 1; // Snare fallback
  } else {
    // Piano: Map standard 88 keys to index 0-87
    return Math.max(0, Math.min(87, midi - 21));
  }
}

interface NoteWithCol {
  id: string;
  midi: number;
  timeMs: number;
  durationMs: number;
  column: number;
  hand: 'left' | 'right';
}

interface ChordEvent {
  timeMs: number;
  notes: NoteWithCol[];
}

/** Shape of the physical model (tuned on real songs; see analyzeMidi). */
export const DIFF_TUNE = {
  tau: 2800, // ms: how quickly a limb's strain drains
  refDt: 67, // ms: an onset this soon after the last one costs its plain effort
  speedExp: 1.21,
  chord: 2.2, // per extra key in a chord
  fastChord: 0.38, // double notes / chords repeated fast (thirds, octaves, chord runs)
  shift: 0.76, // hand position shift, per white key
  jump: 0.074, // extra for big leaps
  coordPiano: 0.62,
  minPaceChord: 112, // ms: no hand repeats double notes faster; faster means the hands alternate
  foot: 1.59,
  doublePedalDt: 150, // ms: kicks closer than this move to the second foot when it is free
  doublePedal: 1.66, // the extra coordination of playing the kick with both feet
  stick: 0.57,
  coordDrum: 0.36,
  pianoCurve: [1.401, 0.43, 0.2] as [number, number, number],
  drumCurve: [2.37, 0.36, 0.75] as [number, number, number],
};

// ============================================================
// PURE PHYSIOLOGICAL PHYSICAL-LIMITS DIFFICULTY ENGINE
// ============================================================
export function analyzeMidi(
  notes: MidiNotePlaybackItem[],
  totalDurationMs: number,
  config: AnalysisConfig = DEFAULT_ANALYSIS_CONFIG,
  _unusedOriginalDurationMs?: number,
  instrumentMode?: 'piano' | 'drum',
  customWeights?: FineTunedWeights
): ExtendedResult | null {
  if (!notes.length || totalDurationMs <= 0) return null;

  const weights = customWeights || DEFAULT_FINE_TUNED_WEIGHTS;
  const mode = instrumentMode || 'piano';

  // Pre-process drum notes to keep primary drum mapping
  let processedNotes = notes;
  if (mode === 'drum') {
    processedNotes = notes
      .filter(n => DRUM_PRIMARY_MIDI_MAP[n.midi] !== undefined)
      .map(n => ({
        ...n,
        midi: DRUM_PRIMARY_MIDI_MAP[n.midi],
      }));
  }

  if (processedNotes.length === 0) return null;

  // 1. Sort notes and map them. Only what the player must strike counts: onset and key.
  // How long a note is held is ignored, and a key doubled at the same moment (two tracks
  // playing the same note, overlapping copies) is one stroke.
  const lastOnset = new Map<number, number>();
  const sorted: NoteWithCol[] = [...processedNotes]
    .sort((a, b) => (a.timeMs !== b.timeMs ? a.timeMs - b.timeMs : a.midi - b.midi))
    .map(n => ({
      id: n.noteId,
      midi: n.midi,
      timeMs: n.timeMs,
      durationMs: n.durationMs,
      column: getColumn(n.midi, mode),
      hand: n.hand === 'left' || n.hand === 'right' ? n.hand : n.midi < 60 ? 'left' : 'right',
    }))
    .filter(n => {
      const prev = lastOnset.get(n.midi);
      if (prev !== undefined && n.timeMs - prev < 15) return false;
      lastOnset.set(n.midi, n.timeMs);
      return true;
    });
  if (!sorted.length) return null;

  const songStart = sorted[0].timeMs;
  const songEnd = sorted[sorted.length - 1].timeMs;
  const effectiveDurationMs = Math.max(totalDurationMs, songEnd - songStart, 1);
  const durationSec = effectiveDurationMs / 1000;

  // 2. Group into discrete Chord Events
  const avgMsPerNote = (songEnd - songStart) / Math.max(1, sorted.length);
  const chordWindowMs = Math.min(35, Math.max(2, avgMsPerNote * 0.25));
  const chordEvents: ChordEvent[] = [];
  for (const note of sorted) {
    if (chordEvents.length === 0) {
      chordEvents.push({ timeMs: note.timeMs, notes: [note] });
    } else {
      const lastEvent = chordEvents[chordEvents.length - 1];
      const isSameKey = lastEvent.notes.some(
        n => n.midi === note.midi || (mode === 'drum' && n.column === note.column)
      );
      if (!isSameKey && note.timeMs - lastEvent.timeMs <= chordWindowMs) {
        lastEvent.notes.push(note);
      } else {
        chordEvents.push({ timeMs: note.timeMs, notes: [note] });
      }
    }
  }

  // 3. Strain simulation.
  //
  // Every playing limb (piano: each hand; drums: both sticks and both feet) is followed on
  // its own. Each of its onsets costs some effort (how many keys, how far the limb travels,
  // how wide it stretches, ...), and that effort weighs more the less time the limb had since
  // its previous onset. A limb's strain is a leaky sum of those efforts: a fast passage piles
  // up, a pause lets it drain. The limbs' strains are then combined (two busy hands are harder
  // than one), the hardest stretches of the song are found, and their weighted sum gives the
  // rating. Speed, reach, leaps, chords and coordination thereby all count, while a long song
  // of easy notes stays easy.
  const STRAIN_TAU = DIFF_TUNE.tau;
  const REF_DT = DIFF_TUNE.refDt;
  const SPEED_EXP = DIFF_TUNE.speedExp;
  const MIN_DT = 30;

  type Limb = { strain: number; last: number; x: number; prevX: number[]; pitches: number[]; pace: number; boxLo: number; boxHi: number };
  const newLimb = (x: number): Limb => ({ strain: 0, last: -1e9, x, prevX: [], pitches: [], pace: 400, boxLo: x, boxHi: x });
  const pushStrain = (limb: Limb, t: number, effort: number, minPace = MIN_DT): number => {
    const dt = Math.max(MIN_DT, t - limb.last);
    const decay = limb.last < -1e8 ? 0 : Math.exp(-dt / STRAIN_TAU);
    // The limb's pace: a lone grace note, turn or rolled chord in a slow piece barely moves
    // it, a sustained run brings it down to the run's own speed.
    if (limb.last > -1e8) {
      const c = Math.min(1500, dt);
      limb.pace = c < limb.pace ? 0.3 * c + 0.7 * limb.pace : 0.6 * c + 0.4 * limb.pace;
    }
    const speed = Math.pow(REF_DT / Math.max(limb.pace, minPace), SPEED_EXP);
    limb.strain = limb.strain * decay + effort * Math.min(speed, 12);
    limb.last = t;
    return limb.strain;
  };
  const strainAt = (limb: Limb, t: number): number =>
    limb.last < -1e8 ? 0 : limb.strain * Math.exp(-Math.max(0, t - limb.last) / STRAIN_TAU);

  const noteStrains = new Map<string, number>();
  const flowStrains: number[] = [];
  const chordSizes: number[] = [];
  const eventStrain: { t: number; s: number }[] = [];
  let trillCount = 0;
  let staircaseCount = 0;
  const colHistory: number[] = [];

  const trackPatterns = (ev: ChordEvent) => {
    for (const note of ev.notes) {
      colHistory.push(note.column);
      if (colHistory.length > 4) colHistory.shift();
      if (colHistory.length === 4) {
        const [c0, c1, c2, c3] = colHistory;
        if (c0 === c2 && c1 === c3 && c0 !== c1) trillCount++;
        if ((c0 < c1 && c1 < c2 && c2 < c3) || (c0 > c1 && c1 > c2 && c2 > c3)) staircaseCount++;
      }
    }
  };

  if (mode === 'piano') {
    // Position of a key in white-key widths: the hand feels E-F as wide as C-D.
    const POS = [0.5, 1, 1.5, 2, 2.5, 3.5, 4, 4.5, 5, 5.5, 6, 6.5];
    const kx = (m: number) => 7 * Math.floor(m / 12) + POS[((m % 12) + 12) % 12];
    const isBlack = (m: number) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);

    // Each hand's onsets (notes the file gives that hand, struck within 35 ms, are one chord).
    const hands: Record<'left' | 'right', ChordEvent[]> = { left: [], right: [] };
    for (const ev of chordEvents) {
      chordSizes.push(ev.notes.length);
      trackPatterns(ev);
    }
    // A rolled chord (notes chained within 55 ms, one way, under one hand position) is
    // placed as one chord, not played as a run.
    for (const side of ['left', 'right'] as const) {
      const list = sorted.filter(n => n.hand === side);
      let prevT = -1e9;
      for (const n of list) {
        const last = hands[side][hands[side].length - 1];
        let join = false;
        if (last && !last.notes.some(o => o.midi === n.midi)) {
          if (n.timeMs - last.timeMs <= 35) join = true;
          else if (n.timeMs - prevT <= 55 && last.notes.length < 5) {
            const ms = last.notes.map(o => o.midi).concat(n.midi);
            const dir = ms.slice(1).map((m, i) => Math.sign(m - ms[i]));
            const oneWay = dir.every(d => d === dir[0]);
            if (oneWay && kx(Math.max(...ms)) - kx(Math.min(...ms)) <= 7.5) join = true;
          }
        }
        if (join) last.notes.push(n);
        else hands[side].push({ timeMs: n.timeMs, notes: [n] });
        prevT = n.timeMs;
      }
    }
    const L = newLimb(kx(53));
    const R = newLimb(kx(72));
    type HEv = { t: number; side: 'left' | 'right'; ev: ChordEvent };
    const all: HEv[] = [
      ...hands.left.map(ev => ({ t: ev.timeMs, side: 'left' as const, ev })),
      ...hands.right.map(ev => ({ t: ev.timeMs, side: 'right' as const, ev })),
    ].sort((a, b) => a.t - b.t);

    for (const { t, side, ev } of all) {
      const limb = side === 'left' ? L : R;
      const other = side === 'left' ? R : L;
      const notes = ev.notes.slice().sort((a, b) => a.midi - b.midi);
      const xs = notes.map(n => kx(n.midi));
      const lo = xs[0];
      const hi = xs[xs.length - 1];
      const centre = (lo + hi) / 2;
      const k = notes.length;
      const dt = t - limb.last;

      let effort = 1 * weights.piano_finger_flow;
      // chords: every extra key is another finger placed at once
      effort += DIFF_TUNE.chord * (k - 1) * weights.piano_double_stop;
      // double notes / chords struck again fast: every finger of the chord must move at once
      if (k >= 2 && limb.last > -1e8 && limb.pace < 220)
        effort += DIFF_TUNE.fastChord * (k - 1) * (220 / Math.max(limb.pace, DIFF_TUNE.minPaceChord) - 1) * weights.piano_finger_independence;
      if (k > 5) effort += 3 * (k - 5);
      // stretch: wider than an octave (7 white keys) strains the hand
      const span = hi - lo;
      if (span > 7) effort += 0.5 * Math.pow(span - 7, 1.3) * weights.piano_stretch_mult;
      for (let i = 1; i < xs.length; i++) {
        const g = xs[i] - xs[i - 1];
        if (g > 4) effort += 0.15 * (g - 4) * weights.piano_internal_stretch;
      }
      // fast octaves / big chords struck again quickly
      if (k >= 2 && span >= 6 && dt < 220 && limb.pitches.length >= 2)
        effort += 0.6 * (220 / Math.max(dt, MIN_DT) - 1) * weights.piano_octave_staccato;

      // travel: the hand covers about an octave (thumb to little finger) without moving;
      // only notes outside that position make it shift, and big shifts are leaps
      const HAND = 7.5;
      let shift = 0;
      if (limb.last > -1e8) {
        const nLo = Math.min(limb.boxLo, lo);
        const nHi = Math.max(limb.boxHi, hi);
        if (lo >= limb.boxLo && hi <= limb.boxHi) {
          // already under the hand
        } else if (nHi - nLo <= HAND) {
          limb.boxLo = nLo;
          limb.boxHi = nHi;
        } else if (hi - lo >= HAND) {
          shift = Math.max(0, Math.abs(centre - (limb.boxLo + limb.boxHi) / 2) - (HAND - (hi - lo)) / 2);
          limb.boxLo = lo;
          limb.boxHi = hi;
        } else if (lo < limb.boxLo) {
          shift = Math.max(0, nHi - nLo - HAND);
          limb.boxLo = lo;
          limb.boxHi = Math.min(nHi, lo + HAND);
        } else {
          shift = Math.max(0, nHi - nLo - HAND);
          limb.boxHi = hi;
          limb.boxLo = Math.max(nLo, hi - HAND);
        }
      } else {
        limb.boxLo = lo;
        limb.boxHi = hi;
      }
      if (limb.last > -1e8) {
        const move = Math.abs(centre - limb.x);
        let travel = 0.03 * move + DIFF_TUNE.shift * shift * weights.piano_leap_strain;
        if (shift > 3) travel += DIFF_TUNE.jump * Math.pow(shift - 3, 1.15) * weights.piano_hand_jump;
        effort += travel;
        flowStrains.push(travel);
        // long one-way runs (scales, arpeggios) keep passing the thumb under
        const longer = limb.prevX.slice(-6).concat([lo, hi]);
        const lSpan = Math.max(...longer) - Math.min(...longer);
        if (lSpan > 8) effort += 0.05 * (lSpan - 8) * weights.piano_arpeggio_sweep;
        // the same key struck again: the finger must rebound
        if (dt < 200 && notes.some(n => limb.pitches.includes(n.midi)))
          effort += 0.25 * weights.piano_jackhammer;
        // black / white key alternation
        const lastBlack = limb.pitches.length ? isBlack(limb.pitches[limb.pitches.length - 1]) : false;
        if (k === 1 && isBlack(notes[0].midi) !== lastBlack) effort += 0.08 * weights.piano_black_key_awkward;
      }
      // slow but full chords still take reading and placement
      if (k >= 3 && dt > 500) effort += 0.3 * (k - 2) * weights.piano_chord_buff;

      const s = pushStrain(limb, t, effort, k >= 2 ? DIFF_TUNE.minPaceChord : MIN_DT);
      limb.x = centre;
      limb.prevX.push(lo, hi);
      if (limb.prevX.length > 16) limb.prevX.splice(0, limb.prevX.length - 16);
      limb.pitches = notes.map(n => n.midi);

      // two hands together: the second hand adds less than its own strain, more when the hands
      // play different things than when they double each other in octaves
      const o = strainAt(other, t);
      let coord = DIFF_TUNE.coordPiano * weights.piano_hand_collision;
      const otherEv = other.last > -1e8 && Math.abs(t - other.last) < 35;
      if (otherEv && other.pitches.length === k && other.pitches.every((p, i) => Math.abs(notes[i].midi - p) % 12 === 0))
        coord *= weights.piano_unison_discount;
      const total = Math.max(s, o) + coord * Math.min(s, o);
      eventStrain.push({ t, s: total });
      for (const n of notes) noteStrains.set(n.id, total);
    }
  } else {
    // Drum kit seen from the throne (right-handed): hi-hat and crash left, ride and floor tom right.
    const PADX: Record<number, number> = { 42: -1.2, 46: -1.2, 49: -0.6, 38: 0, 48: 0.7, 45: 1.3, 41: 2.1, 51: 2.4 };
    const padX = (m: number) => PADX[m] ?? 0;
    const isCymbal = (m: number) => m === 42 || m === 46 || m === 51 || m === 49;
    const RH = newLimb(padX(42));
    const LH = newLimb(padX(38));
    const RF = newLimb(0);
    const LF = newLimb(0);
    const limbs = [RH, LH, RF, LF];
    const sticks = weights.drum_roll_fatigue;

    for (const ev of chordEvents) {
      const t = ev.timeMs;
      chordSizes.push(ev.notes.length);
      trackPatterns(ev);
      const feet = ev.notes.filter(n => n.midi === 36 || n.midi === 44);
      const hits = ev.notes.filter(n => n.midi !== 36 && n.midi !== 44).sort((a, b) => padX(a.midi) - padX(b.midi));
      const touched = new Set<Limb>();

      const feetSorted = feet.slice().sort((a, b) => b.midi - a.midi); // hi-hat pedal first: it owns the left foot
      for (const f of feetSorted) {
        // Kicks go to the right foot; fast kicks with the left foot free alternate onto it
        // (double pedal), just as fast single strokes alternate between the sticks.
        let limb = f.midi === 44 ? LF : RF;
        let doublePedal = false;
        if (f.midi === 36 && !touched.has(LF)) {
          const dR = t - RF.last;
          const dL = t - LF.last;
          if (touched.has(RF) || (dR < DIFF_TUNE.doublePedalDt && dL > dR)) {
            limb = LF;
            doublePedal = true;
          }
        }
        let effort = DIFF_TUNE.foot * weights.drum_foot_kick;
        if (doublePedal) effort += DIFF_TUNE.doublePedal;
        // a double stroke with one foot (heel-toe / slide)
        const dt = t - limb.last;
        if (dt < 180) effort += 0.35 * (180 / Math.max(dt, MIN_DT) - 1) * weights.drum_foot_kick;
        pushStrain(limb, t, effort);
        noteStrains.set(f.id, effort);
        touched.add(limb);
      }

      // stick assignment
      let lh: NoteWithCol[] = [];
      let rh: NoteWithCol[] = [];
      if (hits.length === 1) {
        const n = hits[0];
        const x = padX(n.midi);
        const cost = (limb: Limb, isRight: boolean) => {
          const dt = Math.max(MIN_DT, t - limb.last);
          let c = 140 / dt + 0.25 * Math.abs(x - limb.x);
          if (isCymbal(n.midi) && n.midi !== 49 && !isRight) c += 0.35; // hats / ride: right hand by habit
          if (!isCymbal(n.midi) && isRight && x < 0.3) c += 0.1; // snare: left hand by habit
          return c;
        };
        if (cost(RH, true) <= cost(LH, false)) rh = [n];
        else lh = [n];
      } else if (hits.length === 2) {
        const [a, b] = hits;
        // hi-hat with snare: crossed sticks, the normal groove posture
        if ((a.midi === 42 || a.midi === 46) && b.midi === 38) {
          rh = [a];
          lh = [b];
        } else {
          lh = [a];
          rh = [b];
        }
      } else if (hits.length > 2) {
        lh = hits.slice(0, Math.floor(hits.length / 2));
        rh = hits.slice(Math.floor(hits.length / 2));
      }
      for (const [limb, list] of [[LH, lh], [RH, rh]] as [Limb, NoteWithCol[]][]) {
        if (!list.length) continue;
        const x = list.reduce((s, n) => s + padX(n.midi), 0) / list.length;
        let effort = DIFF_TUNE.stick * sticks;
        if (list.length > 1) effort += 2.5 * (list.length - 1); // more pads than one stick can hit
        if (limb.last > -1e8) {
          const move = Math.abs(x - limb.x);
          const mv = 0.35 * move * weights.drum_stick_move;
          effort += mv;
          if (mv > 0) flowStrains.push(mv);
          const dt = t - limb.last;
          // fast single-hand repeats on one surface (no alternation possible)
          if (move === 0 && dt < 160) effort += 0.2 * (160 / Math.max(dt, MIN_DT) - 1) * weights.drum_stick_jackhammer;
        }
        // arms crossed the other way round (left hand right of the right hand)
        const otherHand = limb === LH ? RH : LH;
        const lx = limb === LH ? x : otherHand.x;
        const rx = limb === LH ? otherHand.x : x;
        if (lx > rx + 0.5 && !(limb === LH && list[0].midi === 38) && otherHand.last > t - 300)
          effort += 0.4 * weights.drum_crossed_arms;
        pushStrain(limb, t, effort);
        for (const n of list) noteStrains.set(n.id, effort);
        limb.x = x;
        touched.add(limb);
      }

      // limbs together: each extra busy limb adds part of its strain (independence)
      const ss = limbs.map(l => strainAt(l, t)).sort((a, b) => b - a);
      const coord = DIFF_TUNE.coordDrum * weights.drum_polyrhythm;
      const total = ss[0] + coord * (0.5 * ss[1] + 0.3 * ss[2] + 0.15 * ss[3]);
      eventStrain.push({ t, s: total });
      for (const n of ev.notes) noteStrains.set(n.id, total);
    }
  }

  // 4. Section peaks (400 ms) and local densities
  const segmentDuration = 400;
  const segmentStrains: number[] = [];
  const localDensities: number[] = [];
  {
    let ni = 0;
    let ei = 0;
    for (let tSeg = songStart; tSeg <= songEnd; tSeg += segmentDuration) {
      const segEnd = tSeg + segmentDuration;
      let count = 0;
      while (ni < sorted.length && sorted[ni].timeMs < segEnd) {
        count++;
        ni++;
      }
      let peak = 0;
      while (ei < eventStrain.length && eventStrain[ei].t < segEnd) {
        if (eventStrain[ei].s > peak) peak = eventStrain[ei].s;
        ei++;
      }
      segmentStrains.push(peak);
      localDensities.push(count / (segmentDuration / 1000));
    }
  }

  // 5. Pattern repetition
  let patternRepPenalty = 0;
  if (sorted.length >= 8) {
    const window = 4;
    const patterns = new Map<string, number>();
    for (let i = 0; i <= sorted.length - window; i++) {
      const pattern = sorted
        .slice(i, i + window)
        .map(n => n.column)
        .join(',');
      patterns.set(pattern, (patterns.get(pattern) || 0) + 1);
    }
    const repeats = [...patterns.values()].reduce((sum, c) => sum + (c > 1 ? c - 1 : 0), 0);
    patternRepPenalty = repeats / (sorted.length - window);
  }

  // The hardest sections weigh most; how long the song stays hard adds stamina.
  const sortedStrains = [...segmentStrains].sort((a, b) => b - a);
  const DECAY = 0.96;
  let decayedSum = 0;
  for (let r = 0; r < sortedStrains.length; r++) decayedSum += sortedStrains[r] * Math.pow(DECAY, r);
  let rating = decayedSum * (1 - DECAY); // ~ average of the hardest ~10 s
  const top = sortedStrains[0] || 0;
  const sustained = sortedStrains.filter(s => s >= top * 0.6).length * (segmentDuration / 1000);
  const stamina = mode === 'drum' ? weights.drum_stamina_fatigue : weights.piano_stamina_fatigue;
  rating *= 1 + 0.06 * stamina * Math.log2(1 + sustained / 30);

  const calibrationFactor = mode === 'drum' ? weights.drum_global_factor : weights.piano_global_factor;
  rating *= calibrationFactor;
  const totalNotes = sorted.length;
  if (totalNotes < 30) rating *= totalNotes / 30;

  // rating -> level (1 easy ... 10 virtuoso, above is legendary), stored as performance score
  const [ca, cp, cr] = mode === 'drum' ? DIFF_TUNE.drumCurve : DIFF_TUNE.pianoCurve;
  const level = 1 + ca * Math.pow(Math.max(0, rating - cr), cp);
  const performanceScore = Math.max(1, Math.round(levelToPerformanceScore(level)));

  // 6. Calculate level & stars from the final score
  const { difficultyLevel, starLevel } = calculateDifficultyLevels(performanceScore);

  // 7. Calculate standard metrics parameters
  const peakDensity = Math.max(...localDensities, 0.1);
  const avgDensity = avg(localDensities);
  const density = norm(peakDensity * 0.6 + avgDensity * 0.4, 0.1, 40);

  const topStrains = sortedStrains.slice(0, Math.max(1, Math.floor(sortedStrains.length * 0.2)));
  const physicalEffort = norm(avg(topStrains), 0, 30);

  const pitches = sorted.map(n => n.midi);
  const highestNote = pitches.length ? Math.max(...pitches) : 0;
  const lowestNote = pitches.length ? Math.min(...pitches) : 0;
  const rangeIntensity =
    mode === 'piano'
      ? highestNote && lowestNote
        ? (highestNote - lowestNote) / 88
        : 0
      : new Set(sorted.map(n => n.column)).size / 5;

  const chordMobility = norm(avg(flowStrains), 0, 2);
  const avgSpeed = totalNotes / (durationSec || 1);
  const arpeggioVirtuosity = norm((staircaseCount / totalNotes) * (avgSpeed / 10), 0, 0.4);
  const trillRatio = trillCount / totalNotes;
  const arpeggioRepetition = 1 - patternRepPenalty;
  const polyphony = avg(chordSizes);

  const analysis: AnalysisResult = {
    difficultyLevel,
    performanceScore,
    parameters: {
      density: +density.toFixed(2),
      physicalEffort: +physicalEffort.toFixed(2),
      rangeIntensity: +rangeIntensity.toFixed(2),
      chordMobility: +chordMobility.toFixed(2),
      arpeggioRepetition: +arpeggioRepetition.toFixed(2),
      arpeggioVirtuosity: +arpeggioVirtuosity.toFixed(2),
      totalNps: +avgSpeed.toFixed(2),
      polyphony: +polyphony.toFixed(2),
      chordNps: +(density * polyphony).toFixed(2),
      patternRepPenalty: +patternRepPenalty.toFixed(2),
      trillRatio: +trillRatio.toFixed(2),
      starLevel,
    },
  };

  // 8. Metadata calculations
  const gaps = sorted.slice(1).map((n, i) => n.timeMs - sorted[i].timeMs);
  const gapAvg = avg(gaps);
  const gapVar = gaps.length ? Math.sqrt(avg(gaps.map(g => (g - gapAvg) ** 2))) : 0;

  const burstThreshold = avgDensity * 1.8 + 2;
  let burstSections = 0;
  let inBurst = false;
  for (const ld of localDensities) {
    if (ld > burstThreshold && !inBurst) {
      burstSections++;
      inBurst = true;
    } else if (ld <= burstThreshold) {
      inBurst = false;
    }
  }

  const meta = {
    durationSec: +durationSec.toFixed(2),
    totalNotes,
    highestNote,
    lowestNote,
    avgGapMs: +gapAvg.toFixed(2),
    gapVariance: +gapVar.toFixed(2),
    irregularityIndex: +patternRepPenalty.toFixed(2),
    burstSections,
    peakSpeedNps: +peakDensity.toFixed(2),
    avgVirtuosityIndex: +arpeggioVirtuosity.toFixed(2),
    tempoDeviation: undefined,
    arpeggioRate: undefined,
  };

  return {
    ...analysis,
    meta,
  };
}