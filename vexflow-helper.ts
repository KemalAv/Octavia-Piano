
import { MidiNotePlaybackItem, TimeSignatureInfo, VexFlowMeasureData, VexFlowNoteInfo, VexFlowRenderData, OctaveLineInfo, NoteFragment, TempoEvent, TempoMarkingInfo, VexFlowTupletGroup } from './types';
import { getNoteZoom, getLayoutZoom, SHARP_KEYS, FLAT_KEYS, NEUTRAL_KEYS, ENHARMONIC_MAP_TO_SHARP, ENHARMONIC_MAP_TO_FLAT, SignatureEvent } from './utils';
import { StaveNote, Beam, Stave, Accidental, Dot, Barline, StaveConnector, Renderer, Voice, Formatter } from 'vexflow';
import { BASE_PIXELS_PER_MILLISECOND } from './constants';

// --- Universal Scaling ---
const UNIVERSAL_SCALE = 0.40; 

// --- Constants ---
const BASE_GRAND_STAFF_VERTICAL_SPACING = 125; // Normal spacing at 100%
const ROLL_VIEW_SCALE_MULTIPLIER = 1.00; // Roll view default is 125%
const SHEET_VIEW_SCALE_MULTIPLIER = 2.00; // 100% zoom in regular sheet music acts like 200%

const HORIZONTAL_PADDING = 15 * UNIVERSAL_SCALE;
const MIDDLE_C_MIDI = 60; // C4
const CLEF_CHANGE_THRESHOLD_RATIO = 0.75;
const CLEF_CHANGE_MIN_NOTES = 1;

// Octave thresholds (Extreme cases only: 4+ ledger lines or extreme leap >= 19 semitones)
// Standardized strictly to 8va / 8vb (1 octave shift) so players never deal with 15ma/15mb confusion
const OCTAVA_8VA_THRESHOLD_MIDI = 93;  // A6+ (4+ ledger lines above treble staff, truly extreme)
const OCTAVA_8VB_THRESHOLD_MIDI = 28;  // E1 or lower (4+ ledger lines below bass staff, truly extreme)
const OCTAVA_THRESHOLD_RATIO = 0.75;

// Musical clef thresholds with hysteresis (avoids excessive ledger lines without flickering around Middle C)
const CLEF_CHANGE_DEEP_BASS_MIDI = 52;   // E3 or lower (3+ ledger lines below treble staff)
const CLEF_CHANGE_HIGH_TREBLE_MIDI = 65; // F4 or higher (2.5-3+ ledger lines above bass staff)
const EXTREME_LEAP_SEMITONES = 15;       // Wide leap threshold for bar-start clef switching

// Stricter mid-bar clef change thresholds (only inside 1 measure when leap, boundary, and distance from other notes are extreme)
const MID_BAR_DEEP_BASS_MIDI = 45;        // A2 or lower (5+ ledger lines below treble staff)
const MID_BAR_HIGH_TREBLE_MIDI = 71;      // B4 or higher (4.5+ ledger lines above bass staff)
const MID_BAR_EXTREME_LEAP_SEMITONES = 22; // Almost 2 octaves leap from previous note in the same hand
const MID_BAR_OTHER_NOTES_GAP_SEMITONES = 16; // Distinctly far from the rest of the notes in the measure

const DURATION_MATCH_TOLERANCE = 0.01; // Reduced from 0.0625 to support up to 128th notes
const SNAP_TOLERANCE = 0.1; // Wider tolerance for identifying potential VexFlow durations (e.g., dotted notes)
const MIN_NOTE_DURATION_TO_RENDER = 0.015; // If a note's duration is less than this (e.g. < 128th note), convert to rest.
const ROLL_VIEW_BASE_PPM = BASE_PIXELS_PER_MILLISECOND * 1.5;
const ROLL_VIEW_PIXELS_PER_SECOND = (ROLL_VIEW_BASE_PPM * 1000) / UNIVERSAL_SCALE;

// --- Mappings ---
const DURATION_TO_VEXFLOW: { [key: number]: { type: string, dots: number, isTriplet?: boolean } } = {
    4: { type: 'w', dots: 0 }, 3: { type: 'h', dots: 1 }, 2: { type: 'h', dots: 0 },
    1.5: { type: 'q', dots: 1 }, 1: { type: 'q', dots: 0 }, 0.75: { type: '8', dots: 1 },
    0.5: { type: '8', dots: 0 }, 0.375: { type: '16', dots: 1 }, 0.25: { type: '16', dots: 0 },
    0.1875: { type: '32', dots: 1 }, 0.125: { type: '32', dots: 0 }, 
    0.09375: { type: '64', dots: 1 }, 0.0625: { type: '64', dots: 0 },
    0.046875: { type: '128', dots: 1 }, 0.03125: { type: '128', dots: 0 },
    // double-dotted (a dotted note followed by a short note: 1.75 + 0.25, 0.875 + 0.125, ...)
    3.5: { type: 'h', dots: 2 }, 1.75: { type: 'q', dots: 2 }, 0.875: { type: '8', dots: 2 }, 0.4375: { type: '16', dots: 2 },
    // Legit triplets (3 in time of 2)
    [8/3]: { type: '1', dots: 0, isTriplet: true },   // Whole note triplet (1/1)
    [4/3]: { type: '2', dots: 0, isTriplet: true },   // Half note triplet (1/2)
    [2/3]: { type: '4', dots: 0, isTriplet: true },   // Quarter note triplet (1/4)
    [1/3]: { type: '8', dots: 0, isTriplet: true },   // 8th note triplet
    [1/6]: { type: '16', dots: 0, isTriplet: true },  // 16th note triplet
    [1/12]: { type: '32', dots: 0, isTriplet: true }, // 32nd note triplet
    [1/24]: { type: '64', dots: 0, isTriplet: true }, // 64th note triplet
};

const DRUM_MIDI_MAPPING: { [key: number]: { key: string, noteHead?: string } } = {
    // 1. Kick/Bass Drum: Space below line 1 (d/4)
    35: { key: 'd/4' }, // Acoustic Bass Drum
    36: { key: 'd/4' }, // Bass Drum 1
    // 2. Floor Tom: Space 1 (between line 1 and 2, f/4)
    41: { key: 'f/4' }, // Low Floor Tom
    43: { key: 'f/4' }, // High Floor Tom
    // 3. Tom Drum (Low-Mid / Tom 1): Space 3 (between line 3 and 4, c/5)
    45: { key: 'c/5' }, // Low Tom
    47: { key: 'c/5' }, // Low-Mid Tom
    61: { key: 'c/5' },
    64: { key: 'c/5' },
    66: { key: 'c/5' },
    68: { key: 'c/5' },
    // 4. Tom Drum 2 (High Tom): Space 4 (between line 4 and 5, e/5)
    48: { key: 'e/5' }, // Hi-Mid Tom
    50: { key: 'e/5' }, // High Tom
    60: { key: 'e/5' },
    62: { key: 'e/5' },
    63: { key: 'e/5' },
    65: { key: 'e/5' },
    67: { key: 'e/5' },
    // 5. Snare Drum: Space 2 (between line 2 and 3, a/4)
    38: { key: 'a/4' }, // Acoustic Snare
    40: { key: 'a/4' }, // Electric Snare
    37: { key: 'a/4', noteHead: 'X2' }, // Side Stick / Rimshot
    39: { key: 'a/4', noteHead: 'X2' }, // Hand Clap
    // 6. Ride Cymbal: Line 5 (top line, f/5) with 'X2' notehead
    51: { key: 'f/5', noteHead: 'X2' }, // Ride Cymbal 1
    59: { key: 'f/5', noteHead: 'X2' }, // Ride Cymbal 2
    53: { key: 'f/5', noteHead: 'X2' }, // Ride Bell
    // 7. Closed Hi-Hat: Space above line 5 (g/5) with 'X2' notehead
    42: { key: 'g/5', noteHead: 'X2' },  // Closed Hi-Hat
    54: { key: 'g/5', noteHead: 'X2' },  // Tambourine
    56: { key: 'g/5', noteHead: 'X2' },  // Cowbell
    58: { key: 'g/5', noteHead: 'X2' },  // Vibraslap
    // 8. Open Hi-Hat: Space above line 5 (g/5) with circle-x notehead (X3)
    46: { key: 'g/5', noteHead: 'X3' }, // Open Hi-Hat (circle-x)
    // 9. Hi-Hat Pedal: Space below line 1 (d/4) with 'X2' notehead (stem down)
    44: { key: 'd/4', noteHead: 'X2' },  // Pedal Hi-Hat
    // 10. Open Cymbal / Crash Cymbal: Ledger line above staff (a/5) with 'X2' notehead
    49: { key: 'a/5', noteHead: 'X2' },  // Crash Cymbal 1
    57: { key: 'a/5', noteHead: 'X2' },  // Crash Cymbal 2
    55: { key: 'a/5', noteHead: 'X2' },  // Splash Cymbal
    52: { key: 'a/5', noteHead: 'X2' },  // Chinese Cymbal
};

const COMMON_VEXFLOW_DURATIONS_SET = new Set(Object.keys(DURATION_TO_VEXFLOW).map(Number));

const KEY_SIGNATURE_SPEC: { [key: string]: { [note: string]: string } } = {
    // Major keys
    'C': {},
    'G': { 'F': '#' },
    'D': { 'F': '#', 'C': '#' },
    'A': { 'F': '#', 'C': '#', 'G': '#' },
    'E': { 'F': '#', 'C': '#', 'G': '#', 'D': '#' },
    'B': { 'F': '#', 'C': '#', 'G': '#', 'D': '#', 'A': '#' },
    'F#': { 'F': '#', 'C': '#', 'G': '#', 'D': '#', 'A': '#', 'E': '#' },
    'C#': { 'F': '#', 'C': '#', 'G': '#', 'D': '#', 'A': '#', 'E': '#', 'B': '#' },
    'F': { 'B': 'b' },
    'Bb': { 'B': 'b', 'E': 'b' },
    'Eb': { 'B': 'b', 'E': 'b', 'A': 'b' },
    'Ab': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b' },
    'Db': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b', 'G': 'b' },
    'Gb': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b', 'G': 'b', 'C': 'b' },
    'Cb': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b', 'G': 'b', 'C': 'b', 'F': 'b' },
    // Minor keys (same accidentals as their relative major)
    'Am': {},                                                                          // = C major
    'Em': { 'F': '#' },                                                                // = G major
    'Bm': { 'F': '#', 'C': '#' },                                                     // = D major
    'F#m': { 'F': '#', 'C': '#', 'G': '#' },                                          // = A major
    'C#m': { 'F': '#', 'C': '#', 'G': '#', 'D': '#' },                                // = E major
    'G#m': { 'F': '#', 'C': '#', 'G': '#', 'D': '#', 'A': '#' },                      // = B major
    'D#m': { 'F': '#', 'C': '#', 'G': '#', 'D': '#', 'A': '#', 'E': '#' },            // = F# major
    'A#m': { 'F': '#', 'C': '#', 'G': '#', 'D': '#', 'A': '#', 'E': '#', 'B': '#' },  // = C# major
    'Dm': { 'B': 'b' },                                                               // = F major
    'Gm': { 'B': 'b', 'E': 'b' },                                                     // = Bb major
    'Cm': { 'B': 'b', 'E': 'b', 'A': 'b' },                                           // = Eb major
    'Fm': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b' },                                // = Ab major
    'Bbm': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b', 'G': 'b' },                     // = Db major
    'Ebm': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b', 'G': 'b', 'C': 'b' },           // = Gb major
    'Abm': { 'B': 'b', 'E': 'b', 'A': 'b', 'D': 'b', 'G': 'b', 'C': 'b', 'F': 'b' } // = Cb major
};

interface TimelineNoteEvent {
    type: 'note';
    timeMs: number;
    durationMs: number;
    notesAtTime: NoteFragment[];
    vexNoteId: string;
    originalNoteId: string;
    fragmentMapping: { fragmentId: string; keyIndex: number }[];
    midiValue: number;
    primaryVexFlowDuration?: { type: string, dots: number, isTriplet?: boolean };
    /** played clearly shorter than its written value: written at full value with a staccato dot */
    staccato?: boolean;
}

// Notes played noticeably louder than the notes around them (same hand): written with an accent.
// Filled per render by getVexFlowRenderData.
let ACCENTED_NOTE_IDS: Set<string> = new Set();

interface TimelineRestEvent {
    type: 'rest';
    timeMs: number;
    durationMs: number;
}

type TimelineEvent = TimelineNoteEvent | TimelineRestEvent;

const SORTED_COMMON_DURATIONS: number[] = Object.keys(DURATION_TO_VEXFLOW)
    .map(Number)
    .sort((a, b) => b - a);

const SORTED_ALL_DURATIONS: number[] = Object.keys(DURATION_TO_VEXFLOW)
    .map(Number)
    .sort((a, b) => {
        const aIsTriplet = DURATION_TO_VEXFLOW[a]?.isTriplet;
        const bIsTriplet = DURATION_TO_VEXFLOW[b]?.isTriplet;
        if (aIsTriplet !== bIsTriplet) return aIsTriplet ? 1 : -1;
        return b - a;
    });

const DURATION_ENTRY_TO_VALUE = new Map<string, number>();
Object.entries(DURATION_TO_VEXFLOW).forEach(([k, v]) => {
    const key = `${v.type}-${v.dots}-${!!v.isTriplet}`;
    if (!DURATION_ENTRY_TO_VALUE.has(key)) {
        DURATION_ENTRY_TO_VALUE.set(key, Number(k));
    }
});

function getDurationValue(vexDuration: { type: string, dots: number, isTriplet?: boolean }): number {
    const key = `${vexDuration.type}-${vexDuration.dots}-${!!vexDuration.isTriplet}`;
    return DURATION_ENTRY_TO_VALUE.get(key) ?? 0;
}

function quantizeMusicalDuration(q: number): number {
    // 1. Triplets (preserve triplets with exact mathematical fractions)
    if (Math.abs(q - 1/3) < 0.032) return 1/3;       // 8th note triplet (0.3333)
    if (Math.abs(q - 1/6) < 0.017) return 1/6;       // 16th note triplet (0.1667)
    if (Math.abs(q - 2/3) < 0.04) return 2/3;       // Quarter note triplet (0.6667)
    if (Math.abs(q - 4/3) < 0.06) return 4/3;       // Half note triplet (1.3333)
    if (Math.abs(q - 8/3) < 0.085) return 8/3;       // Whole note triplet (2.6667)
    if (Math.abs(q - 1/12) < 0.020) return 1/12;     // 32nd note triplet (0.0833)

    // 2. Standard note durations (clean snapping for long notes and regular notes)
    if (q >= 3.56 && q <= 4.45) return 4;           // Whole note (w)
    if (q >= 3.40 && q < 3.56) return 3.5;          // Double-dotted half note (h..)
    if (q >= 2.88 && q <= 3.35) return 3;           // Dotted half note (h.)
    if (q >= 1.81 && q <= 2.30) return 2;           // Half note (h)
    if (q >= 1.69 && q < 1.81) return 1.75;         // Double-dotted quarter note (q..)
    if (q >= 1.42 && q <= 1.62) return 1.5;         // Dotted quarter note (q.)
    if (q >= 0.90 && q <= 1.20) return 1;           // Quarter note (q)
    if (q >= 0.855 && q < 0.90) return 0.875;       // Double-dotted 8th note (8..)
    if (q >= 0.82 && q < 0.855) return 1;           // Quarter note (q)
    if (q >= 0.72 && q <= 0.80) return 0.75;        // Dotted 8th note (8.)
    if (q >= 0.44 && q <= 0.58) return 0.5;         // 8th note (8)
    if (q >= 0.22 && q <= 0.28) return 0.25;        // 16th note (16)
    if (q >= 0.11 && q <= 0.14) return 0.125;       // 32nd note (32)

    return q;
}

// A distance between two onsets that is a dotted length (3, 1.5, 0.75, 0.375 beats, or double-dotted):
// a note played a little short of it is still written as that dotted note, not as a shorter note + rest.
function isTripletLike(q: number): boolean {
    return [1/6, 1/3, 2/3, 4/3, 8/3].some(v => Math.abs(q - v) < 0.06);
}

function isDottedInterval(q: number): boolean {
    for (const v of [3.5, 3, 1.75, 1.5, 0.875, 0.75, 0.375]) if (Math.abs(q - v) <= 0.1 * v + 0.02) return true;
    return false;
}

function getClosestCommonDuration(q: number): number | null {
    let closestCommonQ: number | null = null;
    let minDiff = Infinity;
    for (const commonQ of SORTED_COMMON_DURATIONS) {
        const diff = Math.abs(q - commonQ);
        if (diff < minDiff) {
            minDiff = diff;
            closestCommonQ = commonQ;
        }
    }
    return closestCommonQ;
}

const STANDARD_NON_TRIPLET_DURATIONS: number[] = [
    4, 3.5, 3, 2, 1.75, 1.5, 1, 0.875, 0.75, 0.5, 0.4375, 0.375, 0.25, 0.1875, 0.125, 0.09375, 0.0625, 0.046875, 0.03125
];

function getSingleDurationFromBeats(durationInQuarterNotes: number): { type: string, dots: number, isTriplet?: boolean } {
    if (durationInQuarterNotes <= 0) return { type: '16', dots: 0 };
    const quantized = quantizeMusicalDuration(durationInQuarterNotes);
    if (DURATION_TO_VEXFLOW[quantized]) return DURATION_TO_VEXFLOW[quantized];

    // Pick the single closest standard non-triplet duration (tie-breaking toward the smaller/cleaner value)
    let bestDur = 0.25;
    let minDiff = Infinity;
    for (const d of STANDARD_NON_TRIPLET_DURATIONS) {
        const diff = Math.abs(durationInQuarterNotes - d);
        if (diff < minDiff || (Math.abs(diff - minDiff) < 1e-6 && d < bestDur)) {
            minDiff = diff;
            bestDur = d;
        }
    }
    return DURATION_TO_VEXFLOW[bestDur] || { type: '16', dots: 0 };
}

function getVexFlowDuration(durationInQuarterNotes: number): { type: string, dots: number, isTriplet?: boolean } {
    if (durationInQuarterNotes <= 0) return { type: '16', dots: 0 };
    const quantized = quantizeMusicalDuration(durationInQuarterNotes);
    if (DURATION_TO_VEXFLOW[quantized]) return DURATION_TO_VEXFLOW[quantized];

    const snappedDuration = getClosestCommonDuration(durationInQuarterNotes);
    if (snappedDuration !== null && Math.abs(snappedDuration - durationInQuarterNotes) < SNAP_TOLERANCE && DURATION_TO_VEXFLOW[snappedDuration]) {
      return DURATION_TO_VEXFLOW[snappedDuration];
    }
    return { type: '16', dots: 0 };
}

function decomposeDuration(durationInQuarters: number, exact = false): { type: string, dots: number, isTriplet?: boolean }[] {
    if (durationInQuarters <= 0) return [{ type: '16', dots: 0 }];

    // A length in a bar snapped to a rhythm grid is written exactly: rounding 0.875 to a quarter
    // would make the bar longer than the other hand's.
    const onGrid = exact;
    if (onGrid) {
        for (const v of SORTED_ALL_DURATIONS) if (Math.abs(v - durationInQuarters) < 0.005 && DURATION_TO_VEXFLOW[v]) return [DURATION_TO_VEXFLOW[v]];
    }

    // 1. Quantize directly to standard musical duration or triplet
    const quantized = quantizeMusicalDuration(durationInQuarters);
    if (!onGrid && DURATION_TO_VEXFLOW[quantized]) {
        return [DURATION_TO_VEXFLOW[quantized]];
    }

    // Check near-match in common durations
    let closestMatch: number | null = null;
    let minDiff = Infinity;
    for (const commonQ of SORTED_COMMON_DURATIONS) {
        const diff = Math.abs(durationInQuarters - commonQ);
        if (diff < minDiff) {
            minDiff = diff;
            closestMatch = commonQ;
        }
    }

    if (!onGrid && closestMatch !== null && minDiff < 0.05) {
        const entry = DURATION_TO_VEXFLOW[closestMatch];
        if (entry) return [entry];
    }

    // 2. Greedy decomposition with pre-sorted lookup
    const results: { type: string, dots: number, isTriplet?: boolean }[] = [];
    let remaining = durationInQuarters;

    let loopCount = 0;
    const MAX_LOOPS = 16;

    while (remaining > DURATION_MATCH_TOLERANCE && loopCount < MAX_LOOPS) {
        // If remaining can be quantized cleanly to a standard duration, take it and finish
        const remQuantized = quantizeMusicalDuration(remaining);
        if ((!onGrid || Math.abs(remQuantized - remaining) < 0.005) && remQuantized <= remaining + 0.05 && DURATION_TO_VEXFLOW[remQuantized]) {
            results.push(DURATION_TO_VEXFLOW[remQuantized]);
            break;
        }

        let found = false;
        for (const dur of SORTED_ALL_DURATIONS) {
            if (remaining >= dur - DURATION_MATCH_TOLERANCE) {
                const entry = DURATION_TO_VEXFLOW[dur];
                if (entry) {
                    results.push(entry);
                    remaining -= dur;
                    found = true;
                    break;
                }
            }
        }
        if (!found) break;
        loopCount++;
    }
    
    if (results.length === 0) return [{ type: '16', dots: 0 }];
    return results;
}

// ----------------------------------------------------------------------------------
// TUPLETS (4 .. 10 notes) - detected from the rhythm itself
//
// Triplets are handled by the duration table above. Every other tuplet is found here, per
// group: a stretch of the measure (one beat, two beats, half a beat) is a tuplet when the
// note starts inside it sit on an n-part grid that a normal (binary) grid cannot explain.
//   5 in the time of 4, 6 in 4, 7 in 4, 9 in 8, 10 in 8  (one beat of 16ths / 32nds ...)
//   4 in the time of 3, 8 in 6                          (a dotted quarter, equal notes only)
// ----------------------------------------------------------------------------------
interface TupletAssign {
    groupId: string;
    n: number;          // notes played
    m: number;          // in the time of m notated notes
    notatedQuarters: number; // how this event is written (in quarter notes)
}

const TUPLET_TIME_OCCUPIED: { [n: number]: number } = { 4: 3, 5: 4, 6: 4, 7: 4, 8: 6, 9: 8, 10: 8 };
const TUPLET_POSITION_TOLERANCE = 0.022; // quarter notes (~10 ticks): exact grids only, so loose playing is not mistaken for a tuplet

function gcd(a: number, b: number): number { return b === 0 ? a : gcd(b, a % b); }

function planTuplets(
    events: TimelineEvent[],
    measureStartTime: number,
    getBpmAtTime: (timeMs: number) => number
): Map<number, TupletAssign> {
    const plan = new Map<number, TupletAssign>();
    const count = events.length;
    if (count < 3) return plan;

    const pos: number[] = [];
    const end: number[] = [];
    for (const ev of events) {
        const msPerQuarter = 60000 / getBpmAtTime(ev.timeMs);
        pos.push((ev.timeMs - measureStartTime) / msPerQuarter);
        end.push((ev.timeMs + ev.durationMs - measureStartTime) / msPerQuarter);
    }
    const near = (a: number, b: number, tol = TUPLET_POSITION_TOLERANCE) => Math.abs(a - b) <= tol;
    const aligned = (p: number, step: number) => near(p, Math.round(p / step) * step);

    // Every onset of the window sits on a normal grid (down to 32nds) or a triplet grid.
    const isPlainWindow = (first: number, last: number, span: number): boolean => {
        const p0 = pos[first];
        return events.slice(first, last + 1).every((_, idx) => {
            const rel = pos[first + idx] - p0;
            const onGrid = (division: number) => near(rel, Math.round(rel / (span / division)) * (span / division));
            return onGrid(8) || onGrid(3); // sixths are NOT plain: six notes in a beat is a sextuplet
        });
    };

    let groupCounter = 0;
    let i = 0;
    while (i < count) {
        let accepted: { last: number; assigns: TupletAssign[] } | null = null;
        let plainUntil = -1;
        const p0 = pos[i];

        for (const span of [1, 2, 0.5, 1.5]) {
            if (!aligned(p0, span === 2 ? 1 : span === 1.5 ? 0.5 : span)) continue;
            // The group must tile the span exactly: some event ends where the span ends.
            let last = -1;
            for (let j = i; j < count && end[j] <= p0 + span + TUPLET_POSITION_TOLERANCE; j++) {
                if (near(end[j], p0 + span)) { last = j; break; }
                if (j + 1 < count && !near(pos[j + 1], end[j], 0.05)) break; // a hole in the timeline
            }
            if (last < 0) continue;
            const c = last - i + 1;
            if (c < 3) continue;

            // A whole beat that a normal or triplet rhythm explains is not part of a bigger tuplet:
            // otherwise the neighbouring quarter note would be swallowed (3 triplet 8ths + a quarter).
            if (span === 1 && isPlainWindow(i, last, span)) {
                plainUntil = last;
                break;
            }

            if (span === 1.5) {
                // 4 in the time of 3, or 8 in the time of 6: equal notes filling a dotted quarter.
                for (const n of [4, 8]) {
                    if (c !== n) continue;
                    const each = span / n;
                    let equal = true;
                    for (let j = i; j <= last; j++) {
                        if (!near(pos[j] - p0, (j - i) * each) || !near(end[j] - pos[j], each)) { equal = false; break; }
                    }
                    const notes = events.slice(i, last + 1).filter(e => e.type === 'note').length;
                    if (!equal || notes < 3) continue;
                    const m = TUPLET_TIME_OCCUPIED[n];
                    const gid = `tup-${groupCounter++}`;
                    accepted = { last, assigns: Array.from({ length: c }, () => ({ groupId: gid, n, m, notatedQuarters: span / m })) };
                    break;
                }
                if (accepted) break;
                continue;
            }

            for (const n of [5, 6, 7, 9, 10]) {
                if (c < Math.min(n, Math.max(3, Math.ceil(n * 0.5)))) continue;
                const ks: number[] = [];
                let fits = true;
                let binaryDeviation = 0;
                for (let j = i; j <= last && fits; j++) {
                    const x = ((pos[j] - p0) / span) * n;
                    const k = Math.round(x);
                    if (k < 0 || k >= n || Math.abs(x - k) * (span / n) > TUPLET_POSITION_TOLERANCE) { fits = false; break; }
                    if (ks.length > 0 && k <= ks[ks.length - 1]) { fits = false; break; }
                    ks.push(k);
                    const grid = span / 8;
                    binaryDeviation = Math.max(binaryDeviation, Math.abs((pos[j] - p0) - Math.round((pos[j] - p0) / grid) * grid));
                }
                if (!fits || ks[0] !== 0) continue;
                if (binaryDeviation < 0.03 * span) continue; // a normal grid explains it
                let g = n;
                for (const k of ks) g = gcd(g, k);
                if (n / g <= 4) continue; // that is a triplet or a normal rhythm, handled elsewhere
                // No single note may last more than half the group: that is a tuplet plus a note that
                // belongs next to it, not one group.
                const maxUnits = Math.ceil(n / 2) - 1;
                let tooLong = false;
                for (let q = 0; q < ks.length; q++) {
                    if ((q + 1 < ks.length ? ks[q + 1] : n) - ks[q] > maxUnits) { tooLong = true; break; }
                }
                if (tooLong) continue;
                const m = TUPLET_TIME_OCCUPIED[n];
                const unit = span / m;
                const gid = `tup-${groupCounter++}`;
                const assigns: TupletAssign[] = [];
                for (let q = 0; q < ks.length; q++) {
                    const units = (q + 1 < ks.length ? ks[q + 1] : n) - ks[q];
                    assigns.push({ groupId: gid, n, m, notatedQuarters: units * unit });
                }
                accepted = { last, assigns };
                break;
            }
            if (accepted) break;
        }

        if (accepted) {
            accepted.assigns.forEach((a, idx) => plan.set(i + idx, a));
            i = accepted.last + 1;
        } else if (plainUntil >= i) {
            i = plainUntil + 1;
        } else {
            i++;
        }
    }
    return plan;
}

function processHandAndAccidentals(
    allFragmentsInMeasure: NoteFragment[],
    hand: 'left' | 'right',
    effectiveClef: 'treble' | 'bass' | 'percussion',
    measureStartTime: number,
    measureEndTime: number,
    keySpec: { [note: string]: string },
    activeAccidentals: Map<string, string>,
    is8vaActive: boolean,
    is15maActive: boolean,
    is8vbActive: boolean,
    is15mbActive: boolean,
    showOnlyMajorRests: boolean,
    currentMeasureKeySignature: string,
    getBpmAtTime: (timeMs: number) => number,
    isRollView: boolean,
    instrumentMode: 'piano' | 'drum' = 'piano'
): { notes: VexFlowNoteInfo[], tuplets: VexFlowTupletGroup[], finalClef: 'treble' | 'bass' | 'percussion' } {
    const handFragments = allFragmentsInMeasure.filter(n => n.hand === hand);
    // the bar was snapped to a rhythm grid: lengths are exact and are written exactly
    const barGrid = handFragments.length > 0 && handFragments.every(f => !!f.gridSnapped) ? Math.min(...handFragments.map(f => f.gridSnapped!)) : 0;
    const exactBar = barGrid > 0;
    const groupedByTime = new Map<number, NoteFragment[]>();
    handFragments.forEach(note => {
        if (!groupedByTime.has(note.timeMs)) groupedByTime.set(note.timeMs, []);
        groupedByTime.get(note.timeMs)!.push(note);
    });
    const sortedTimestamps = Array.from(groupedByTime.keys()).sort((a, b) => a - b);
    
    const rawTimelineEvents: TimelineEvent[] = [];
    let timelineCursorMs = measureStartTime; 
    let noteCounter = 0;

    sortedTimestamps.forEach((timestamp, index) => {
        const restGapMs = timestamp - timelineCursorMs;
        const bpmForRest = getBpmAtTime(timelineCursorMs);
        const msPerQuarterForRest = 60000 / bpmForRest;
        const minRestDurationMs = 0.25 * msPerQuarterForRest;

        if (restGapMs >= minRestDurationMs) {
            rawTimelineEvents.push({ type: 'rest', timeMs: timelineCursorMs, durationMs: restGapMs });
            timelineCursorMs += restGapMs;
        } else {
            if (rawTimelineEvents.length > 0 && rawTimelineEvents[rawTimelineEvents.length - 1].type === 'note') {
                rawTimelineEvents[rawTimelineEvents.length - 1].durationMs += restGapMs;
            }
            timelineCursorMs = timestamp;
        }

        const notesAtTime = groupedByTime.get(timestamp)!.sort((a, b) => a.midi - b.midi);
        
        const nextNoteEventTime = sortedTimestamps[index + 1];
        const maxAvailableMs = (nextNoteEventTime !== undefined ? nextNoteEventTime : measureEndTime) - timestamp;
        const maxNoteDurationMs = Math.max(...notesAtTime.map(n => n.durationMs));

        const localBpm = getBpmAtTime(timestamp);
        const localMsPerQuarter = 60000 / localBpm;
        const gapToNextMs = maxAvailableMs - maxNoteDurationMs;
        const gapInQuarters = gapToNextMs / localMsPerQuarter;

        // Jika showOnlyMajorRests aktif (show only major notes / drum):
        // Kembali ke versi dulu saat tidak memakai note duration MIDI dan tidak pakai tie dll.
        // Durasi dihitung ritmis hingga not berikutnya atau akhir birama.
        let durationForGroupMs: number;
        // A short note (an 8th or a 16th) let go well before the next one: a staccato. It is written
        // at its full value with a dot, rather than as a shorter note and a rest.
        const isStaccato = !showOnlyMajorRests && maxAvailableMs > 0
            && maxNoteDurationMs / maxAvailableMs <= 0.5
            && maxAvailableMs <= 0.55 * localMsPerQuarter && maxAvailableMs >= 0.2 * localMsPerQuarter; // 8ths and 16ths
        if (showOnlyMajorRests) {
            // "Tidy Overlong Notes" keeps rests minimal by extending each note up to the next onset
            // as a single clean note value (no ties). Only when the distance itself has no single
            // written value (e.g. 2.5 or 1.25 beats) is the largest clean single value used plus an
            // exact remaining rest so the bar's rhythm stays 100% accurate.
            durationForGroupMs = maxAvailableMs;
            const ioiQ = maxAvailableMs / localMsPerQuarter;
            const fitsSingle = ioiQ <= 0
                || Object.keys(DURATION_TO_VEXFLOW).some(k => Math.abs(Number(k) - ioiQ) <= 0.06 * Math.max(1, Number(k)))
                || isTripletLike(ioiQ) || ioiQ < 0.25 || ioiQ > 4.6;
            if (!fitsSingle) {
                const vFit = STANDARD_NON_TRIPLET_DURATIONS.find(d => d <= ioiQ + 0.01);
                if (vFit !== undefined && ioiQ - vFit >= 0.125) {
                    durationForGroupMs = vFit * localMsPerQuarter;
                }
            }
        } else if (isStaccato) {
            durationForGroupMs = maxAvailableMs;
        } else if (maxAvailableMs > 0 && gapInQuarters >= 0.25 && maxNoteDurationMs / maxAvailableMs <= 0.8
            && !DURATION_TO_VEXFLOW[Math.round(maxAvailableMs / localMsPerQuarter * 8) / 8]
            && !isTripletLike(maxAvailableMs / localMsPerQuarter)
            && DURATION_TO_VEXFLOW[quantizeMusicalDuration(maxNoteDurationMs / localMsPerQuarter)]
            && !DURATION_TO_VEXFLOW[quantizeMusicalDuration(maxNoteDurationMs / localMsPerQuarter)].isTriplet) {
            // The distance to the next note (2.5 beats, 1.25 ...) has no single written value, and the note
            // let go clearly before it has one (a half note, then a rest): written as played, not tied over the gap.
            durationForGroupMs = maxNoteDurationMs;
        } else if (gapInQuarters < 0.25 || (maxAvailableMs > 0 && (maxNoteDurationMs / maxAvailableMs >= 0.60 || (maxNoteDurationMs / maxAvailableMs >= 0.45 && isDottedInterval(maxAvailableMs / localMsPerQuarter))))) {
            // Sensitivitas celah antar-not pada mode realistis piano: gabungkan jika legato / celah kecil
            durationForGroupMs = maxAvailableMs;
        } else {
            durationForGroupMs = Math.max(0, Math.min(maxNoteDurationMs, maxAvailableMs));
        }

        rawTimelineEvents.push({
            type: 'note', timeMs: timestamp, durationMs: durationForGroupMs, notesAtTime: notesAtTime,
            vexNoteId: `vexnote-${hand}-${timestamp}-${noteCounter++}`,
            originalNoteId: notesAtTime[0].originalNoteId,
            fragmentMapping: notesAtTime.map((note, idx) => ({ fragmentId: note.fragmentId, keyIndex: idx })),
            midiValue: Math.min(...notesAtTime.map(n => n.midi)),
            staccato: isStaccato,
        });
        timelineCursorMs += durationForGroupMs;
    });

    const finalRestGapMs = measureEndTime - timelineCursorMs;
    const bpmForFinalRest = getBpmAtTime(timelineCursorMs);
    const msPerQuarterForFinalRest = 60000 / bpmForFinalRest;
    const minFinalRestMs = 0.25 * msPerQuarterForFinalRest;

    if (finalRestGapMs >= minFinalRestMs) {
        rawTimelineEvents.push({ type: 'rest', timeMs: timelineCursorMs, durationMs: finalRestGapMs });
    } else if (finalRestGapMs > 0 && rawTimelineEvents.length > 0 && rawTimelineEvents[rawTimelineEvents.length - 1].type === 'note' && !showOnlyMajorRests) {
        rawTimelineEvents[rawTimelineEvents.length - 1].durationMs += finalRestGapMs;
    }

    const processedTimelineEvents: TimelineEvent[] = [];
    rawTimelineEvents.forEach(event => {
        if (event.type === 'note') {
            const bpm = getBpmAtTime(event.timeMs);
            const localMsPerQuarterNote = 60000 / bpm;
            if (localMsPerQuarterNote <= 0) return;
            const durationQuarters = event.durationMs / localMsPerQuarterNote;
            if (durationQuarters < MIN_NOTE_DURATION_TO_RENDER) {
                processedTimelineEvents.push({ type: 'rest', timeMs: event.timeMs, durationMs: event.durationMs });
            } else {
                processedTimelineEvents.push(event);
            }
        } else {
            processedTimelineEvents.push(event);
        }
    });

    const finalFilteredTimelineEvents: TimelineEvent[] = [...processedTimelineEvents];

    const finalVexNotes: VexFlowNoteInfo[] = [];
    let currentClef: 'treble' | 'bass' | 'percussion' = effectiveClef;
    // Measure-level clef lookahead with hysteresis:
    // Switch cleanly at the start of a new measure if either the whole measure OR its opening notes
    // sit clearly in the other clef's register (e.g. a sweeping LH arpeggio starting deep in bass
    // after the previous bar ended in treble clef).
    if (instrumentMode === 'piano' && handFragments.length > 0) {
        const mMin = Math.min(...handFragments.map(f => f.midi));
        const mMax = Math.max(...handFragments.map(f => f.midi));
        const mAvg = handFragments.reduce((s, f) => s + f.midi, 0) / handFragments.length;
        const highTrebleCount = handFragments.filter(f => f.midi >= 64).length;
        const lowBassCount = handFragments.filter(f => f.midi <= 55).length;
        const highTrebleRatio = highTrebleCount / handFragments.length;
        const lowBassRatio = lowBassCount / handFragments.length;

        const barNoteEvents = finalFilteredTimelineEvents.filter(
            (ev): ev is TimelineNoteEvent => ev.type === 'note' && Boolean(ev.notesAtTime && ev.notesAtTime.length > 0)
        );
        const firstEventMidis = barNoteEvents.length > 0 ? barNoteEvents[0].notesAtTime.map(n => n.midi) : handFragments.map(f => f.midi);
        const firstMin = Math.min(...firstEventMidis);
        const firstMax = Math.max(...firstEventMidis);
        const openingEvents = barNoteEvents.slice(0, 2);
        const openingMidis = openingEvents.flatMap(ev => ev.notesAtTime.map(n => n.midi));
        const openingCount = openingEvents.length;
        const openingMin = openingMidis.length > 0 ? Math.min(...openingMidis) : firstMin;
        const openingMax = openingMidis.length > 0 ? Math.max(...openingMidis) : firstMax;

        if (hand === 'left') {
            if (currentClef === 'bass') {
                const wholeBarToTreble = (mMin >= 60 && mMax >= 65) || (mAvg >= 64 && mMin >= 57) || (highTrebleRatio >= 0.75 && mMax >= 67);
                const openingToTreble = firstMin >= 67 || (openingCount >= 2 && openingMin >= 64 && openingMax >= 67);
                if (wholeBarToTreble || openingToTreble) {
                    currentClef = 'treble';
                }
            } else if (currentClef === 'treble') {
                const wholeBarToBass = mMax <= 57 || (mAvg <= 56 && mMax <= 61) || (mMin <= 50 && mMax <= 60) || (lowBassRatio >= 0.75 && mMin <= 52);
                const openingToBass = firstMin <= CLEF_CHANGE_DEEP_BASS_MIDI || firstMax <= 55 || (openingCount >= 2 && openingMax <= 57 && openingMin <= 55);
                if (wholeBarToBass || openingToBass) {
                    currentClef = 'bass';
                }
            }
        } else {
            if (currentClef === 'treble') {
                const wholeBarToBass = (mMax <= 55 && mMin <= 50) || (mAvg <= 53 && mMax <= 59) || (lowBassRatio >= 0.75 && mMin <= 50);
                const openingToBass = firstMax <= 50 || (openingCount >= 2 && openingMax <= 55 && openingMin <= 52);
                if (wholeBarToBass || openingToBass) {
                    currentClef = 'bass';
                }
            } else if (currentClef === 'bass') {
                const wholeBarToTreble = mMin >= 60 || (mAvg >= 62 && mMin >= 57) || (mMax >= 67 && mMin >= 58) || (highTrebleRatio >= 0.75 && mMax >= 67);
                const openingToTreble = (firstMax >= CLEF_CHANGE_HIGH_TREBLE_MIDI && firstMin >= 55) || firstMax >= 69 || firstMin >= 62 || (openingCount >= 2 && openingMin >= 60 && openingMax >= 64);
                if (wholeBarToTreble || openingToTreble) {
                    currentClef = 'treble';
                }
            }
        }
    }
    let lastMidiInHand: number | null = null;

    const tupletPlan = planTuplets(finalFilteredTimelineEvents, measureStartTime, getBpmAtTime);
    const tupletMeta = new Map<string, { n: number; m: number }>();

    finalFilteredTimelineEvents.forEach((event, eventIndex) => {
        const bpm = getBpmAtTime(event.timeMs);
        const localMsPerQuarterNote = 60000 / bpm;
        if (localMsPerQuarterNote <= 0) return;

        let durationQuarters = event.durationMs / localMsPerQuarterNote;
        // (in a snapped bar the length is a whole number of grid steps: measured with the local
        // tempo it can come out a little off when the tempo changes inside the note)
        if (exactBar) {
            durationQuarters = Math.round(durationQuarters / barGrid) * barGrid;
            // a note is never rounded away: at least one grid step (onsets in a snapped bar are a step apart)
            if (event.type === 'note') durationQuarters = Math.max(barGrid, durationQuarters);
        }
        if (durationQuarters < DURATION_MATCH_TOLERANCE) return;

        // A note inside a 4..10-tuplet is written with its notated value (e.g. a 16th) but lasts
        // m/n of it; `tupletScale` converts the written value back to real time.
        const tupletAssign = tupletPlan.get(eventIndex);
        const tupletScale = tupletAssign ? tupletAssign.m / tupletAssign.n : 1;
        if (tupletAssign) tupletMeta.set(tupletAssign.groupId, { n: tupletAssign.n, m: tupletAssign.m });

        // When showOnlyMajorRests is enabled, never split a NOTE into multiple tied notes;
        // rests are still decomposed normally so measure beat totals remain exact.
        let decomposedDurations = tupletAssign
            ? decomposeDuration(tupletAssign.notatedQuarters)
            : (showOnlyMajorRests && event.type === 'note')
                ? [getSingleDurationFromBeats(durationQuarters)]
                : decomposeDuration(durationQuarters, exactBar);

        // A note that would be written as several tied values inside its own bar is written as
        // one value instead (a dotted note, ...): lengthened into the rest after it when there is
        // one, otherwise shortened, with the rest of its time written as a rest. Ties are kept
        // only across barlines.
        let restAfterQuarters = 0;
        if (event.type === 'note' && showOnlyMajorRests && !tupletAssign && decomposedDurations.length === 1 && decomposedDurations[0]) {
            const singleVal = getDurationValue(decomposedDurations[0]);
            if (durationQuarters - singleVal >= 0.125) {
                restAfterQuarters = durationQuarters - singleVal;
            }
        }
        const crossesBar = event.type === 'note' && (event.notesAtTime || []).some(n => !!n.isTieStart); // the tie to the next bar stays
        const mainIsTriplet = !!decomposedDurations[0]?.isTriplet;
        if (event.type === 'note' && !tupletAssign && !showOnlyMajorRests && !crossesBar && !mainIsTriplet && decomposedDurations.length > 1) {
            const d = durationQuarters;
            const nextEvent = finalFilteredTimelineEvents[eventIndex + 1];
            const nextRestQ = nextEvent && nextEvent.type === 'rest' && !tupletPlan.get(eventIndex + 1)
                ? nextEvent.durationMs / localMsPerQuarterNote
                : 0;
            const takeFromRest = (v: number) => {
                const taken = Math.min(nextEvent.durationMs, (v - d) * localMsPerQuarterNote);
                nextEvent.timeMs += taken;
                nextEvent.durationMs = Math.max(0, nextEvent.durationMs - taken);
            };
            // the single value nearest to the note's length, when it is close (a played length is
            // never exact: 0.44 beats is an 8th, not a dotted 16th tied to a 32nd)
            // (never longer than the time up to the next note or the end of the bar: a note rounded
            // past it would push the bar over its length and shift everything after it)
            let nearest = STANDARD_NON_TRIPLET_DURATIONS[STANDARD_NON_TRIPLET_DURATIONS.length - 1];
            for (const v of STANDARD_NON_TRIPLET_DURATIONS) {
                if (v > d + nextRestQ + 0.01) continue;
                if (Math.abs(v - d) < Math.abs(nearest - d)) nearest = v;
            }
            // (a bar snapped to a rhythm grid has exact lengths: those are written exactly, so the
            // two hands stay aligned; rounding is only for bars left in free rhythm)
            // A length on the 32nd grid that no single note can write (a half + an 8th = 2.5, a quarter +
            // a 16th = 1.25, ...) really sounds that long: written as tied notes, not cut short with a rest.
            const gridQ = Math.round(d * 8) / 8;
            const onTieGrid = Math.abs(d - gridQ) <= 0.04 && gridQ > 0.5 && !DURATION_TO_VEXFLOW[gridQ]
                && gridQ <= d + nextRestQ + 0.04;
            if (onTieGrid) {
                if (gridQ > d && nextRestQ > 0) takeFromRest(gridQ);
                decomposedDurations = decomposeDuration(gridQ, true);
            } else if (!exactBar && Math.abs(nearest - d) <= 0.15 * d) {
                if (nearest > d && nextRestQ > 0) takeFromRest(nearest);
                decomposedDurations = [DURATION_TO_VEXFLOW[nearest]];
                if (d - nearest >= 0.1) restAfterQuarters = d - nearest; // what it no longer covers, as a rest
            } else {
                // otherwise lengthened into the rest after it, or shortened with a rest after it
                const longer = STANDARD_NON_TRIPLET_DURATIONS.filter(v => v > d && v <= d + nextRestQ + 0.01);
                const shorter = STANDARD_NON_TRIPLET_DURATIONS.filter(v => v <= d + 0.01);
                if (longer.length) {
                    const v = Math.min(...longer);
                    takeFromRest(v);
                    decomposedDurations = [DURATION_TO_VEXFLOW[v]];
                } else if (shorter.length) {
                    const v = Math.max(...shorter);
                    decomposedDurations = [DURATION_TO_VEXFLOW[v]];
                    restAfterQuarters = d - v;
                }
            }
        }
        
        let cumulativeTimeMs = event.timeMs;
        let cumulativeQuarters = 0;

        decomposedDurations.forEach((vexDuration, index) => {
            if (!vexDuration) return;
            const durationValue = getDurationValue(vexDuration) * tupletScale;
            const durationMsForThisPart = durationValue * localMsPerQuarterNote;

            if (event.type === 'rest') {
                const restKey = instrumentMode === 'drum'
                    ? (hand === 'left' ? "d/4" : "b/4")
                    : (hand === 'right' ? (currentClef === 'bass' ? "d/3" : "b/4") : (currentClef === 'treble' ? "b/4" : "d/3"));
                finalVexNotes.push({
                    vexNoteId: `rest-${hand}-${event.timeMs}-${index}`,
                    hand: hand, midiValue: -1,
                    vexNote: { keys: [restKey], duration: `${vexDuration.type}r`, dots: vexDuration.dots, clef: currentClef },
                    fragmentMapping: [], timeMs: cumulativeTimeMs, durationMs: durationMsForThisPart,
                    isTriplet: vexDuration.isTriplet,
                    tupletGroupId: tupletAssign?.groupId,
                });
            } else {
                const notesAtTime = event.notesAtTime!;
                const keysForStaveNote: string[] = [];
                const accidentalsForStaveNote: { index: number; type: string }[] = [];
                const noteHeadsForStaveNote: string[] = [];

                // Clef calculation:
                // - Bar start (lastMidiInHand === null): already guided by measure-level lookahead above.
                // - Mid-bar (lastMidiInHand !== null): ONLY switch inside a single measure when pitch boundary,
                //   leap from the previous note, AND distance from the other notes in the bar are all extreme.
                const currentMinMidi = notesAtTime.length > 0 ? Math.min(...notesAtTime.map(n => n.midi)) : 60;
                const currentMaxMidi = notesAtTime.length > 0 ? Math.max(...notesAtTime.map(n => n.midi)) : 60;
                const currentCenterMidi = (currentMinMidi + currentMaxMidi) / 2;
                const leapDist = lastMidiInHand !== null ? Math.abs(currentCenterMidi - lastMidiInHand) : 0;

                if (instrumentMode === 'piano' && lastMidiInHand !== null) {
                    const currentIds = new Set(notesAtTime.map(n => n.fragmentId));
                    const otherNotes = handFragments.filter(f => !currentIds.has(f.fragmentId));
                    const otherAvgMidi = otherNotes.length > 0
                        ? otherNotes.reduce((s, f) => s + f.midi, 0) / otherNotes.length
                        : lastMidiInHand;
                    const distFromOtherNotes = Math.abs(currentCenterMidi - otherAvgMidi);
                    const hasExtremeLeapAndGap = leapDist >= MID_BAR_EXTREME_LEAP_SEMITONES
                        && distFromOtherNotes >= MID_BAR_OTHER_NOTES_GAP_SEMITONES;

                    // Sustained/consistent run lookahead inside the current bar:
                    // if 2+ consecutive remaining note events sit clearly in the other clef's register,
                    // switch cleanly right where the run starts so notes don't stack 4-5+ ledger lines.
                    const remainingNoteEvents = finalFilteredTimelineEvents
                        .slice(eventIndex)
                        .filter((ev): ev is Extract<TimelineEvent, { type: 'note' }> => ev.type === 'note' && Boolean(ev.notesAtTime && ev.notesAtTime.length > 0));
                    const remMinMidis = remainingNoteEvents.map(ev => Math.min(...ev.notesAtTime.map(n => n.midi)));
                    const remMaxMidis = remainingNoteEvents.map(ev => Math.max(...ev.notesAtTime.map(n => n.midi)));
                    const sustainedToTreble = remainingNoteEvents.length >= 2
                        && remMinMidis.every(m => m >= 64)
                        && remMaxMidis.some(m => m >= 67);
                    const sustainedToBass = remainingNoteEvents.length >= 2
                        && remMaxMidis.every(m => m <= 55)
                        && remMinMidis.some(m => m <= 52);
                    const localRunToTreble = remainingNoteEvents.length >= 2
                        && remMinMidis.slice(0, 2).every(m => m >= 64)
                        && remMaxMidis.slice(0, 2).some(m => m >= 67);
                    const localRunToBass = remainingNoteEvents.length >= 2
                        && remMaxMidis.slice(0, 2).every(m => m <= 55)
                        && remMinMidis.slice(0, 2).some(m => m <= 52);

                    if (hand === 'right') {
                        if (currentClef === 'treble') {
                            const ultraDeepBoundary = currentMaxMidi <= MID_BAR_DEEP_BASS_MIDI
                                || (currentMaxMidi <= 48 && currentMinMidi <= 40);
                            if ((ultraDeepBoundary && hasExtremeLeapAndGap) || sustainedToBass) {
                                currentClef = 'bass';
                            }
                        } else if (currentClef === 'bass') {
                            const backToTrebleBoundary = currentMinMidi >= 67;
                            const extremeAboveBass = currentMaxMidi >= MID_BAR_HIGH_TREBLE_MIDI && currentMinMidi >= 60;
                            if ((backToTrebleBoundary && hasExtremeLeapAndGap) || sustainedToTreble || localRunToTreble || extremeAboveBass) {
                                currentClef = 'treble';
                            }
                        }
                    } else {
                        if (currentClef === 'bass') {
                            const ultraHighBoundary = currentMinMidi >= MID_BAR_HIGH_TREBLE_MIDI
                                || (currentMinMidi >= 68 && currentMaxMidi >= 76);
                            if ((ultraHighBoundary && hasExtremeLeapAndGap) || sustainedToTreble) {
                                currentClef = 'treble';
                            }
                        } else if (currentClef === 'treble') {
                            const backToBassBoundary = currentMaxMidi <= 50;
                            const extremeBelowTreble = currentMinMidi <= MID_BAR_DEEP_BASS_MIDI && currentMaxMidi <= 55;
                            if ((backToBassBoundary && hasExtremeLeapAndGap) || sustainedToBass || localRunToBass || extremeBelowTreble) {
                                currentClef = 'bass';
                            }
                        }
                    }
                }
                const noteClef = currentClef;

                // 8va / 8vb berubah per bar (bukan per beat), menggunakan status bar-level is8vaActive / is8vbActive:
                const note8va = instrumentMode === 'piano' && hand === 'right' && is8vaActive;
                const note8vb = instrumentMode === 'piano' && hand === 'left' && is8vbActive;
                lastMidiInHand = currentCenterMidi;

                notesAtTime.forEach((note, chordNoteIndex) => {
                    if (instrumentMode === 'drum') {
                        const drumMap = DRUM_MIDI_MAPPING[note.midi] || { key: 'a/4' };
                        const keyWithHead = drumMap.noteHead ? `${drumMap.key}/${drumMap.noteHead}` : drumMap.key;
                        keysForStaveNote.push(keyWithHead);
                        noteHeadsForStaveNote.push(drumMap.noteHead || '');
                        return;
                    }
                    let octave = Math.floor(note.midi / 12) - 1;
                    let currentNotePitchClass = note.pitchClass;
                    const isSharpContext = SHARP_KEYS.includes(currentMeasureKeySignature) || NEUTRAL_KEYS.includes(currentMeasureKeySignature);
                    const isFlatContext = FLAT_KEYS.includes(currentMeasureKeySignature);

                    if (isSharpContext) {
                        const sharpEquivalent = ENHARMONIC_MAP_TO_SHARP[currentNotePitchClass];
                        if (sharpEquivalent) currentNotePitchClass = sharpEquivalent;
                    } else if (isFlatContext) {
                        const flatEquivalent = ENHARMONIC_MAP_TO_FLAT[currentNotePitchClass];
                        if (flatEquivalent) currentNotePitchClass = flatEquivalent;
                    }

                    const basePitch = currentNotePitchClass.charAt(0);
                    const intendedModifier = currentNotePitchClass.substring(1);
                    const notePositionKey = `${basePitch}/${octave}`;
                    const keySigModifier = keySpec[basePitch] || '';
                    const lastAppliedModifierInBar = activeAccidentals.get(notePositionKey);
                    const currentlyActiveModifier = (lastAppliedModifierInBar !== undefined) ? lastAppliedModifierInBar : keySigModifier;

                    if (index === 0 && intendedModifier !== currentlyActiveModifier) {
                        let accidentalType = '';
                        if (intendedModifier === '#') accidentalType = '#';
                        else if (intendedModifier === 'b') accidentalType = 'b';
                        else if (intendedModifier === '') accidentalType = 'n';
                        if (accidentalType) accidentalsForStaveNote.push({ index: chordNoteIndex, type: accidentalType });
                    }
                    activeAccidentals.set(notePositionKey, intendedModifier);
                    
                    if (hand === 'right') {
                        if (note8va) octave -= 1;
                    } else {
                        if (note8vb) octave += 1;
                    }
                    
                    keysForStaveNote.push(`${basePitch.toLowerCase()}/${octave}`);
                    noteHeadsForStaveNote.push('');
                });

                const tempStave = new Stave(0, 0, 100);
                tempStave.setClef(noteClef);
                const tempNote = new StaveNote({ keys: keysForStaveNote, duration: vexDuration.type, clef: noteClef });
                
                if (accidentalsForStaveNote.length > 0) {
                    accidentalsForStaveNote.forEach(acc => {
                        if (acc && acc.type) tempNote.addModifier(new Accidental(acc.type), acc.index);
                    });
                }
                tempNote.setStave(tempStave);
                const noteYs = tempNote.getYs();
                const keyProps = tempNote.getKeyProps();

                const isGroupTieStart = !showOnlyMajorRests && notesAtTime.some(n => !!n.isTieStart);
                const isGroupTieEnd = !showOnlyMajorRests && notesAtTime.some(n => !!n.isTieEnd);
                const partTieStart = !showOnlyMajorRests && (index < decomposedDurations.length - 1 || isGroupTieStart);
                const partTieEnd = !showOnlyMajorRests && (index > 0 || isGroupTieEnd);

                finalVexNotes.push({
                    vexNoteId: `${event.vexNoteId}-${index}`,
                    hand: hand,
                    vexNote: { keys: keysForStaveNote, duration: vexDuration.type, dots: vexDuration.dots, clef: noteClef },
                    octaveShift: note8va ? '8va' : note8vb ? '8vb' : undefined,
                    midiValue: event.midiValue!,
                    accidentals: accidentalsForStaveNote,
                    noteHeads: noteHeadsForStaveNote.some(h => h !== '') ? noteHeadsForStaveNote : undefined,
                    fragmentMapping: event.fragmentMapping!,
                    timeMs: cumulativeTimeMs,
                    durationMs: durationMsForThisPart,
                    originalNotes: notesAtTime,
                    originalNoteIds: notesAtTime.map(n => n.originalNoteId),
                    fingering: notesAtTime.map(n => n.finger),
                    articulations: index === 0
                        ? [
                            ...((event as TimelineNoteEvent).staccato ? ['a.'] : []),
                            ...(notesAtTime.some(n => ACCENTED_NOTE_IDS.has(n.originalNoteId)) ? ['a>'] : []),
                        ]
                        : undefined,
                    isTieStart: notesAtTime.map(n => !showOnlyMajorRests && (index < decomposedDurations.length - 1 || !!n.isTieStart)),
                    isTieEnd: notesAtTime.map(n => !showOnlyMajorRests && (index > 0 || !!n.isTieEnd)),
                    vexNoteYPositions: noteYs,
                    vexNoteKeyProps: keyProps.map(kp => ({ line: kp.line })),
                    isTriplet: vexDuration.isTriplet,
                    tupletGroupId: tupletAssign?.groupId,
                });
            }
            cumulativeQuarters += durationValue;
            cumulativeTimeMs = event.timeMs + (cumulativeQuarters * localMsPerQuarterNote);
        });

        // the time a shortened note no longer covers is written as rests
        if (restAfterQuarters > DURATION_MATCH_TOLERANCE) {
            const restKey = hand === 'right' ? (currentClef === 'bass' ? "d/3" : "b/4") : (currentClef === 'treble' ? "b/4" : "d/3");
            decomposeDuration(restAfterQuarters, exactBar).forEach((rd, ri) => {
                const ms = getDurationValue(rd) * localMsPerQuarterNote;
                finalVexNotes.push({
                    vexNoteId: `rest-${hand}-${event.timeMs}-after-${ri}`,
                    hand: hand, midiValue: -1,
                    vexNote: { keys: [restKey], duration: `${rd.type}r`, dots: rd.dots, clef: currentClef },
                    fragmentMapping: [], timeMs: cumulativeTimeMs, durationMs: ms,
                    isTriplet: rd.isTriplet,
                });
                cumulativeTimeMs += ms;
            });
        }
    });

    // Detect Tuplets mathematically
    const tuplets: VexFlowTupletGroup[] = [];
    let pendingIndices: number[] = [];
    let pendingType = '';

    finalVexNotes.forEach((vn, idx) => {
        if (vn.isTriplet) {
            if (pendingType && vn.vexNote.duration !== pendingType) {
                pendingIndices = [];
            }
            pendingType = vn.vexNote.duration;
            pendingIndices.push(idx);
            if (pendingIndices.length === 3) {
                tuplets.push({ hand, indices: [...pendingIndices] });
                pendingIndices = [];
                pendingType = '';
            }
        } else {
            pendingIndices = [];
            pendingType = '';
        }
    });

    // 4..10-tuplets found by planTuplets: one group per id, in order.
    const groupIndices = new Map<string, number[]>();
    finalVexNotes.forEach((vn, idx) => {
        if (!vn.tupletGroupId) return;
        if (!groupIndices.has(vn.tupletGroupId)) groupIndices.set(vn.tupletGroupId, []);
        groupIndices.get(vn.tupletGroupId)!.push(idx);
    });
    groupIndices.forEach((indices, id) => {
        const meta = tupletMeta.get(id);
        if (meta && indices.length > 1) tuplets.push({ hand, indices, numNotes: meta.n, notesOccupied: meta.m });
    });
    tuplets.sort((x, y) => x.indices[0] - y.indices[0]);

    return { notes: finalVexNotes, tuplets, finalClef: currentClef };
}

function computeMinWidthFromNotes(
    fragmentsInMeasure: NoteFragment[], 
    getBpmAtTime: (timeMs: number) => number, 
    zoom: number, 
    isRollView: boolean,
    measureEndTime: number
): number {
    const noteZoom = getNoteZoom(zoom, isRollView);
    const layoutZoom = getLayoutZoom(zoom, isRollView);
    if (fragmentsInMeasure.length === 0) return 90 * layoutZoom * UNIVERSAL_SCALE;

    let total = 0;
    const timestamps = [...new Set(fragmentsInMeasure.map(f => f.timeMs))].sort((a,b)=>a-b);
    
    for (let i = 0; i < timestamps.length; i++) {
        const t = timestamps[i];
        const group = fragmentsInMeasure.filter(f => f.timeMs === t);
        const nextTime = (i + 1 < timestamps.length) ? timestamps[i+1] : measureEndTime;
        const distanceMs = nextTime - t;
        const bpm = getBpmAtTime(t);
        const localMsPerQuarterNote = 60000 / bpm;
        const distanceQN = distanceMs > 0 ? distanceMs / localMsPerQuarterNote : 0;

        let baseWidth = 40;
        if (distanceQN >= 1) baseWidth = 50;          
        else if (distanceQN >= 0.5) baseWidth = 44;   
        else if (distanceQN >= 0.25) baseWidth = 38;  
        else baseWidth = 34;                        
        
        baseWidth += (group.length - 1) * 8;
        const hasAccidental = group.some(n => n.pitchClass.includes("#") || n.pitchClass.includes("b"));
        if (hasAccidental) baseWidth += 14;
        
        const calculatedPx = baseWidth * UNIVERSAL_SCALE * noteZoom;
        const minSpacingPx = isRollView ? 0 : (hasAccidental ? 20 : 15);
        total += Math.max(minSpacingPx, calculatedPx);
    }
    return Math.max(100 * layoutZoom * UNIVERSAL_SCALE, total);
}

// ==================================================================================
// RHYTHM QUANTIZATION (tempo-aware)
// Note timings are converted to beats with the real tempo map (so a tempo change never bends
// the durations of the notes around it), then each bar's onsets are snapped to the grid that
// fits that bar best (16ths, 8th-triplets, 16th-triplets or 32nds). Human timing jitter is
// absorbed by the snap; a bar whose timing fits no grid (free rubato) is left as it was played.
// ==================================================================================
interface TempoMap { beatsAt(ms: number): number; msAt(beats: number): number }

function makeTempoMap(events: { timeMs: number; bpm: number }[], initialBpm: number): TempoMap {
  const pts: { ms: number; bpm: number }[] = [{ ms: 0, bpm: initialBpm }];
  [...events].sort((a, b) => a.timeMs - b.timeMs).forEach(e => {
    if (!(e.bpm > 0) || !Number.isFinite(e.timeMs)) return;
    if (e.timeMs <= pts[pts.length - 1].ms) { pts[pts.length - 1].bpm = e.bpm; return; }
    pts.push({ ms: e.timeMs, bpm: e.bpm });
  });
  const beat: number[] = [0];
  for (let i = 1; i < pts.length; i++) beat.push(beat[i - 1] + (pts[i].ms - pts[i - 1].ms) * pts[i - 1].bpm / 60000);
  const segAtMs = (ms: number) => {
    let lo = 0, hi = pts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (pts[mid].ms <= ms) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const segAtBeat = (b: number) => {
    let lo = 0, hi = beat.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (beat[mid] <= b) lo = mid; else hi = mid - 1; }
    return lo;
  };
  return {
    beatsAt: (ms: number) => { const i = segAtMs(ms); return beat[i] + (ms - pts[i].ms) * pts[i].bpm / 60000; },
    msAt: (b: number) => { const i = segAtBeat(b); return pts[i].ms + (b - beat[i]) * 60000 / pts[i].bpm; },
  };
}

const RHYTHM_GRIDS = [1 / 4, 1 / 3, 1 / 6, 1 / 8]; // in beats; simplest grid that fits a bar wins

function quantizeFragmentsToBars(frags: NoteFragment[], barLines: number[], tmap: TempoMap): NoteFragment[] {
  const out = frags.map(f => f);
  if (barLines.length < 2 || frags.length === 0) return out;
  for (let bi = 0; bi < barLines.length - 1; bi++) {
    const barStart = barLines[bi], barEnd = barLines[bi + 1];
    const idx: number[] = [];
    for (let k = 0; k < frags.length; k++) if (frags[k].timeMs >= barStart && frags[k].timeMs < barEnd) idx.push(k);
    if (idx.length === 0) continue;
    const base = tmap.beatsAt(barStart);
    const barLen = tmap.beatsAt(barEnd) - base;
    if (!(barLen > 0)) continue;
    const onsets = idx.map(k => tmap.beatsAt(frags[k].timeMs) - base);

    const gridError = (g: number) => {
      let sum = 0;
      for (const p of onsets) sum += Math.abs(p - Math.round(p / g) * g);
      return sum / onsets.length;
    };
    const fits = (g: number) => {
      let sum = 0, worst = 0;
      for (const p of onsets) {
        const e = Math.abs(p - Math.round(p / g) * g);
        sum += e; if (e > worst) worst = e;
      }
      return sum / onsets.length <= 0.15 * g && worst <= 0.3 * g;
    };
    // A grid too coarse for the bar would put two notes that were clearly played one after the
    // other (a quick grace note, a 32nd before the beat) on the same spot, and they would be drawn
    // as one chord. Such a grid is rejected and a finer one tried.
    const collides = (g: number) => {
      const seen = new Map<string, number>();
      for (let q = 0; q < idx.length; q++) {
        const f = frags[idx[q]];
        const key = `${f.hand}:${Math.round(onsets[q] / g)}`;
        const prev = seen.get(key);
        if (prev === undefined) { seen.set(key, q); continue; }
        const other = frags[idx[prev]];
        const early = f.timeMs < other.timeMs ? f : other;
        const dMs = Math.abs(f.timeMs - other.timeMs);
        // played one after the other: the earlier note is let go about when the next one comes
        // (a rolled chord is held: its notes stay together)
        if (dMs >= 25 && early.durationMs <= Math.max(2.5 * dMs, dMs + 60)) return true;
      }
      return false;
    };
    let grid = 0;
    // The simplest grid that fits wins, unless a later one explains the onsets clearly better
    // (a dotted 16th + 32nd pattern "fits" a sixteenth-triplet grid loosely but sits exactly on
    // the 32nd grid).
    const usable = RHYTHM_GRIDS.filter(g => fits(g) && !collides(g));
    if (usable.length) {
      const errs = usable.map(gridError);
      const best = Math.min(...errs);
      const pick = usable.findIndex((_, i) => errs[i] <= best * 1.12 + 0.0015);
      grid = usable[pick];
    }
    if (!grid) continue; // free rhythm (or no grid keeps the notes apart): keep the timing as played

    const snap = (p: number) => Math.round(p / grid) * grid;
    idx.forEach(k => {
      const f = frags[k];
      let a = snap(tmap.beatsAt(f.timeMs) - base);
      if (a < 0) a = 0;
      if (a >= barLen - grid / 2) a = barLen; // onset that jitters onto the barline belongs to the next bar
      let e = snap(tmap.beatsAt(f.timeMs + f.durationMs) - base);
      if (e <= a) e = a + grid;
      const startMs = tmap.msAt(base + a);
      const endMs = tmap.msAt(base + e);
      out[k] = { ...f, timeMs: startMs, durationMs: Math.max(1, endMs - startMs), gridSnapped: grid };
    });
  }
  return out;
}

export const getVexFlowRenderData = (
    notes: MidiNotePlaybackItem[], timeSignature: TimeSignatureInfo, initialTempoBpm: number, keySignatureStr: string, zoom: number = 1,
    barLinesMs: number[], signatureEvents: SignatureEvent[], viewWidth: number, viewHeight: number, showOnlyMajorRests: boolean,
    tempoEvents: TempoEvent[], playbackTempoMultiplier: number, isRollView: boolean = false, instrumentMode: 'piano' | 'drum' = 'piano'
): VexFlowRenderData => {
    if (viewWidth == null || viewWidth <= 0 || !Number.isFinite(viewWidth) || viewHeight == null || viewHeight <= 0 || !Number.isFinite(viewHeight)) {
      return { measures: [], octaveLines: [], tempoMarkings: [], topStaveYOffset: 60, fragments: [], noteIdToFragmentsMap: new Map(), keySignature: keySignatureStr, timeSignature: timeSignature, verticalSpacing: BASE_GRAND_STAFF_VERTICAL_SPACING, instrumentMode };
    }
    
    const effectiveShowOnlyMajorRests = instrumentMode === 'drum' ? true : showOnlyMajorRests;
    const verticalSpacing = isRollView ? BASE_GRAND_STAFF_VERTICAL_SPACING * ROLL_VIEW_SCALE_MULTIPLIER : BASE_GRAND_STAFF_VERTICAL_SPACING;
    const defaultReturn = { measures: [], octaveLines: [], tempoMarkings: [], topStaveYOffset: 60, fragments: [], noteIdToFragmentsMap: new Map(), keySignature: keySignatureStr, timeSignature: timeSignature, verticalSpacing, instrumentMode };
    if (notes.length === 0 || !timeSignature || initialTempoBpm <= 0) return defaultReturn;

    const effectiveZoom = isRollView ? zoom * ROLL_VIEW_SCALE_MULTIPLIER : zoom * SHEET_VIEW_SCALE_MULTIPLIER;
    const sortedTempoEvents = [...tempoEvents].sort((a, b) => a.timeMs - b.timeMs);
    const getBpmAtTime = (timeMs: number): number => {
      let activeBpm = initialTempoBpm;
      for (const event of sortedTempoEvents) { if (event.timeMs <= timeMs) activeBpm = event.bpm; else break; }
      return activeBpm;
    };

    const initialMsPerQuarterNote = 60000 / initialTempoBpm;
    const totalMusicalDurationMs = notes.length > 0 ? Math.max(...notes.map(n => n.timeMs + n.durationMs)) : 0;
    const totalBeats = totalMusicalDurationMs / initialMsPerQuarterNote;
    let PIXELS_PER_BEAT = 135 * UNIVERSAL_SCALE * getLayoutZoom(effectiveZoom, isRollView);

    const STAFF_HEIGHT_PX = 50 * UNIVERSAL_SCALE;
    let topStaveYOffset = Math.max(65 * UNIVERSAL_SCALE, (viewHeight - (STAFF_HEIGHT_PX + verticalSpacing + STAFF_HEIGHT_PX)) / 2);

    const effectiveBarLines = [...barLinesMs];
    const lastNoteEndTime = notes.length > 0 ? Math.max(...notes.map(n => n.timeMs + n.durationMs)) : 0;
    if (effectiveBarLines.length === 0 && notes.length > 0) effectiveBarLines.push(notes[0].timeMs);
    if (lastNoteEndTime > effectiveBarLines[effectiveBarLines.length - 1]) effectiveBarLines.push(lastNoteEndTime);
    if (effectiveBarLines.length < 2) return defaultReturn;

    const isDrumFoot = (midi: number) => midi === 35 || midi === 36 || midi === 44;
    const allFragments: NoteFragment[] = notes.map(n => ({
        ...n,
        hand: instrumentMode === 'drum' ? (isDrumFoot(n.midi) ? 'left' : 'right') : n.hand,
        fragmentId: `${n.noteId}-0`,
        originalNoteId: n.noteId
    }));
    const tempoMap = makeTempoMap(sortedTempoEvents, initialTempoBpm);
    const quantizedFragments = quantizeFragmentsToBars(allFragments, effectiveBarLines, tempoMap);
    const noteIdToFragmentsMap = new Map<string, NoteFragment[]>();
    allFragments.forEach(f => { if (!noteIdToFragmentsMap.has(f.originalNoteId)) noteIdToFragmentsMap.set(f.originalNoteId, []); noteIdToFragmentsMap.get(f.originalNoteId)!.push(f); });

    const timeSigChanges = new Map<number, TimeSignatureInfo>();
    const keySigChanges = new Map<number, string>();
    const tempoChanges = new Map<number, number>();

    signatureEvents.forEach(e => {
        const nextBarLine = effectiveBarLines.find(b => b >= e.timeMs);
        if (nextBarLine !== undefined) {
            if (e.time) timeSigChanges.set(nextBarLine, e.time);
            if (e.key) keySigChanges.set(nextBarLine, e.key);
        } else if (e.timeMs === 0) {
            if (e.time) timeSigChanges.set(0, e.time);
            if (e.key) keySigChanges.set(0, e.key);
        }
    });

    tempoEvents.forEach(e => {
        const nextBarLine = effectiveBarLines.find(b => b >= e.timeMs);
        if (nextBarLine !== undefined && !tempoChanges.has(nextBarLine)) {
            tempoChanges.set(nextBarLine, e.bpm);
        } else if (e.timeMs === 0 && !tempoChanges.has(0)) {
            tempoChanges.set(0, e.bpm);
        }
    });

    let runningClefRH: 'treble' | 'bass' | 'percussion' = instrumentMode === 'drum' ? 'percussion' : 'treble';
    let runningClefLH: 'treble' | 'bass' | 'percussion' = instrumentMode === 'drum' ? 'percussion' : 'bass';
    let runningOctaveRH: 'none' | '8va' = 'none';
    let runningOctaveLH: 'none' | '8vb' = 'none';
    let lastDrawnClefRH: 'treble' | 'bass' | 'percussion' = runningClefRH;
    let lastDrawnClefLH: 'treble' | 'bass' | 'percussion' = runningClefLH;
    let lastDrawnKeySig = keySignatureStr;
    let lastDrawnTimeSig = timeSignature;
    let currentKeySig = keySignatureStr;
    let currentTsig = timeSignature;
    let currentTempoBpmForMeasure = initialTempoBpm;

    const boundaryEpsilon = 1.0; 

    // Precompute note boundaries and durations once for extreme performance (no repeated BPM lookups in loops)
    const preparedFragments = quantizedFragments.map(f => {
        const bpmVal = getBpmAtTime(f.timeMs);
        const eighthMs = (60000 / bpmVal) / 2;
        let effectiveDur = instrumentMode === 'drum' ? Math.min(f.durationMs, eighthMs) : f.durationMs;
        // A note that only spills over the next barline by a hair (less than a 32nd: a grace
        // note held a moment too long) ends at the barline: a tie to a sliver too short to be
        // written would be a tie with no end.
        {
            let lo = 0, hi = effectiveBarLines.length;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (effectiveBarLines[mid] <= f.timeMs + 1) lo = mid + 1; else hi = mid; }
            const bar = effectiveBarLines[lo];
            const over = f.timeMs + effectiveDur - (bar ?? Infinity);
            if (bar !== undefined && over > 0 && over < eighthMs / 4) effectiveDur = bar - f.timeMs;
        }
        let startMs = f.timeMs;
        // A note struck a hair before a barline (less than a 64th: played a little early) belongs to the
        // downbeat; left in the bar before, it would be a sliver of a note tied over the barline.
        {
            let lo = 0, hi = effectiveBarLines.length;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (effectiveBarLines[mid] <= f.timeMs + 1) lo = mid + 1; else hi = mid; }
            const bar = effectiveBarLines[lo];
            if (bar !== undefined && bar - f.timeMs > 1 && bar - f.timeMs < eighthMs / 8 && f.timeMs + effectiveDur > bar + eighthMs / 4) {
                effectiveDur -= bar - f.timeMs;
                startMs = bar;
            }
        }
        const noteEndMs = startMs + effectiveDur;
        return {
            fragment: startMs === f.timeMs ? f : { ...f, timeMs: startMs, durationMs: effectiveDur },
            timeMs: startMs,
            effectiveDur,
            noteEndMs
        };
    }).sort((a, b) => a.timeMs - b.timeMs);

    const getMeasureFragments = (mStart: number, mEnd: number): NoteFragment[] => {
        const result: NoteFragment[] = [];
        if (effectiveShowOnlyMajorRests) {
            // Versi dulu (show only major notes / drum): not tidak dipotong melintasi barline menjadi not tie
            for (let j = 0; j < preparedFragments.length; j++) {
                const p = preparedFragments[j];
                if (p.timeMs >= mEnd - boundaryEpsilon) {
                    break;
                }
                if (p.timeMs >= mStart - boundaryEpsilon) {
                    result.push({
                        ...p.fragment,
                        timeMs: p.timeMs,
                        durationMs: p.fragment.durationMs,
                        isTieStart: false,
                        isTieEnd: false
                    });
                }
            }
            return result;
        }

        for (let j = 0; j < preparedFragments.length; j++) {
            const p = preparedFragments[j];
            if (p.timeMs >= mEnd - boundaryEpsilon) {
                break;
            }
            if (p.noteEndMs > mStart + boundaryEpsilon) {
                const fragStart = Math.max(p.timeMs, mStart);
                const fragEnd = Math.min(p.noteEndMs, mEnd);
                result.push({
                    ...p.fragment,
                    timeMs: fragStart,
                    durationMs: fragEnd - fragStart,
                    isTieStart: p.noteEndMs > mEnd + boundaryEpsilon,
                    isTieEnd: p.timeMs < mStart - boundaryEpsilon
                });
            }
        }
        return result;
    };

    // accents: louder than the general level around them (about a second either way, same hand)
    {
        const acc = new Set<string>();
        for (const hand of ['left', 'right'] as const) {
            const hs = notes.filter(n => n.hand === hand && n.velocity > 0).sort((a, b) => a.timeMs - b.timeMs);
            let lo = 0, hi = 0, sum = 0;
            for (let i = 0; i < hs.length; i++) {
                const t = hs[i].timeMs;
                while (hi < hs.length && hs[hi].timeMs <= t + 1000) sum += hs[hi++].velocity;
                while (hs[lo].timeMs < t - 1000) sum -= hs[lo++].velocity;
                const count = hi - lo;
                const mean = count > 1 ? (sum - hs[i].velocity) / (count - 1) : hs[i].velocity;
                if (count >= 4 && hs[i].velocity >= 0.55 && hs[i].velocity - mean >= 0.16) acc.add(hs[i].noteId);
            }
        }
        ACCENTED_NOTE_IDS = acc;
    }

    const measures: VexFlowMeasureData[] = [];
    const measureStartXList: number[] = [];
    let cumulativeWidth = HORIZONTAL_PADDING;

    for (let i = 0; i < effectiveBarLines.length - 1; i++) {
        const measureStartTime = effectiveBarLines[i], measureEndTime = effectiveBarLines[i + 1];
        
        const newKey = keySigChanges.get(measureStartTime);
        const newTime = timeSigChanges.get(measureStartTime);
        const newTempo = tempoChanges.get(measureStartTime);
        
        if (newKey) currentKeySig = newKey;
        if (newTime) currentTsig = newTime;
        if (newTempo) currentTempoBpmForMeasure = newTempo;

        const fragmentsInMeasure = getMeasureFragments(measureStartTime, measureEndTime);

        // Hand assignment is governed by handAssignment.ts (no conflicting post-hoc hand override).

        const getFragmentsForHand = (h: 'left' | 'right') => {
            return fragmentsInMeasure.filter(f => f.hand === h);
        };

        const rhNotes = getFragmentsForHand('right');
        const lhNotes = getFragmentsForHand('left');

        const checkOctave = (notes: NoteFragment[], threshold: number, isHigher: boolean) => 
            notes.length > 0 && (notes.filter(n => isHigher ? n.midi >= threshold : n.midi <= threshold).length / notes.length >= OCTAVA_THRESHOLD_RATIO);

        if (instrumentMode === 'piano') {
            if (rhNotes.length > 0) {
                const maxMidiRH = Math.max(...rhNotes.map(n => n.midi));
                const minMidiRH = Math.min(...rhNotes.map(n => n.midi));
                if (runningOctaveRH === 'none') {
                    if (checkOctave(rhNotes, OCTAVA_8VA_THRESHOLD_MIDI, true) || (maxMidiRH >= OCTAVA_8VA_THRESHOLD_MIDI && minMidiRH >= 79)) {
                        runningOctaveRH = '8va';
                    }
                } else {
                    if (maxMidiRH < 86 || minMidiRH < 72) {
                        runningOctaveRH = 'none';
                    }
                }
            } else {
                runningOctaveRH = 'none';
            }

            if (lhNotes.length > 0) {
                const minMidiLH = Math.min(...lhNotes.map(n => n.midi));
                const maxMidiLH = Math.max(...lhNotes.map(n => n.midi));
                if (runningOctaveLH === 'none') {
                    if (checkOctave(lhNotes, OCTAVA_8VB_THRESHOLD_MIDI, false) || (minMidiLH <= OCTAVA_8VB_THRESHOLD_MIDI && maxMidiLH <= 45)) {
                        runningOctaveLH = '8vb';
                    }
                } else {
                    if (minMidiLH > 36 || maxMidiLH > 48) {
                        runningOctaveLH = 'none';
                    }
                }
            } else {
                runningOctaveLH = 'none';
            }
        } else {
            runningOctaveRH = 'none';
            runningOctaveLH = 'none';
        }

        const is15maActiveRH = false;
        const is8vaActiveRH = runningOctaveRH === '8va';
        const is15mbActiveLH = false;
        const is8vbActiveLH = runningOctaveLH === '8vb';

        const keySpec = KEY_SIGNATURE_SPEC[currentKeySig] || {};
        const accRH = new Map<string, string>();
        const accLH = new Map<string, string>();

        const incomingClefRH = runningClefRH;
        const incomingClefLH = runningClefLH;

        const processedRH = processHandAndAccidentals(rhNotes, 'right', incomingClefRH, measureStartTime, measureEndTime, keySpec, accRH, is8vaActiveRH, is15maActiveRH, is8vbActiveLH, is15mbActiveLH, effectiveShowOnlyMajorRests, currentKeySig, getBpmAtTime, isRollView, instrumentMode);
        const processedLH = processHandAndAccidentals(lhNotes, 'left', incomingClefLH, measureStartTime, measureEndTime, keySpec, accLH, is8vaActiveRH, is15maActiveRH, is8vbActiveLH, is15mbActiveLH, effectiveShowOnlyMajorRests, currentKeySig, getBpmAtTime, isRollView, instrumentMode);

        const firstRh = processedRH.notes.find(n => !n.vexNote.duration.includes('r'));
        const startClefRH = (firstRh && firstRh.vexNote.clef) ? firstRh.vexNote.clef : incomingClefRH;

        const firstLh = processedLH.notes.find(n => !n.vexNote.duration.includes('r'));
        const startClefLH = (firstLh && firstLh.vexNote.clef) ? firstLh.vexNote.clef : incomingClefLH;

        const isClefChangeRH = (i > 0 && startClefRH !== lastDrawnClefRH);
        const isClefChangeLH = (i > 0 && startClefLH !== lastDrawnClefLH);
        const isKeySigChange = (i > 0 && currentKeySig !== lastDrawnKeySig);
        const isTimeSigChange = (i > 0 && (currentTsig.numerator !== lastDrawnTimeSig.numerator || currentTsig.denominator !== lastDrawnTimeSig.denominator));

        let extraSignatureWidth = 0;
        if (isClefChangeRH || isClefChangeLH || isKeySigChange || isTimeSigChange) {
            try {
                const measureStave = new Stave(0, 0, 400);
                measureStave.setBegBarType(0);
                measureStave.setEndBarType(0);
                measureStave.options.num_lines = 0;
                measureStave.options.left_bar = false;
                measureStave.options.right_bar = false;
                if (isClefChangeRH) measureStave.addClef(startClefRH, 'default');
                else if (isClefChangeLH) measureStave.addClef(startClefLH, 'default');
                if (isKeySigChange) measureStave.addKeySignature(currentKeySig, lastDrawnKeySig);
                if (isTimeSigChange) measureStave.addTimeSignature(`${currentTsig.numerator}/${currentTsig.denominator}`);
                extraSignatureWidth = Math.max(35, Math.round(measureStave.getNoteStartX()) + 15);
            } catch (e) {
                if (isClefChangeRH || isClefChangeLH) extraSignatureWidth += 45;
                if (isKeySigChange) extraSignatureWidth += 40;
                if (isTimeSigChange) extraSignatureWidth += 35;
            }
        }

        let measureWidth = isRollView 
            ? (measureEndTime - measureStartTime) / 1000 * ROLL_VIEW_PIXELS_PER_SECOND * effectiveZoom * UNIVERSAL_SCALE
            : Math.max(computeMinWidthFromNotes(fragmentsInMeasure, getBpmAtTime, effectiveZoom, false, measureEndTime), currentTsig.numerator * (4 / currentTsig.denominator) * PIXELS_PER_BEAT) + HORIZONTAL_PADDING + (extraSignatureWidth * getLayoutZoom(effectiveZoom, false) * UNIVERSAL_SCALE);

        measureStartXList.push(cumulativeWidth);

        const m: VexFlowMeasureData = {
            rightHand: processedRH.notes,
            leftHand: processedLH.notes,
            startTimeMs: measureStartTime,
            endTimeMs: measureEndTime,
            width: measureWidth,
            durationMs: measureEndTime - measureStartTime,
            newKeySignature: (i === 0 || isKeySigChange) ? currentKeySig : undefined,
            newTimeSignature: (i === 0 || isTimeSigChange) ? currentTsig : undefined,
            newTempoBpm: (i === 0 || newTempo) ? currentTempoBpmForMeasure : undefined,
            activeKeySignature: currentKeySig,
            previousKeySignature: isKeySigChange ? lastDrawnKeySig : undefined,
            effectiveClefRH: startClefRH, 
            effectiveClefLH: startClefLH, 
            newClefRH: (i === 0 || isClefChangeRH) ? startClefRH : undefined,
            newClefLH: (i === 0 || isClefChangeLH) ? startClefLH : undefined, 
            isClefChangeRH,
            isClefChangeLH,
            isKeySigChange,
            isTimeSigChange,
            is8vaActiveRH: processedRH.notes.some(n => n.octaveShift === '8va'),
            is15maActiveRH: false,
            is8vbActiveLH: processedLH.notes.some(n => n.octaveShift === '8vb'),
            is15mbActiveLH: false,
            starts8vaRH: false, ends8vaRH: false, starts15maRH: false, ends15maRH: false, starts8vbLH: false, ends8vbLH: false, starts15mbLH: false, ends15mbLH: false,
            effectiveTimeSignature: currentTsig,
            hasDottedBeamableNotes: fragmentsInMeasure.some(f => {
                const dur = f.durationMs / (60000 / getBpmAtTime(f.timeMs));
                const vfd = getVexFlowDuration(dur);
                return !!(vfd && vfd.dots > 0 && ['8', '16', '32', '64'].includes(vfd.type));
            }),
            startsRepeat: fragmentsInMeasure.some(n => n.isRepeatStart),
            endsRepeat: fragmentsInMeasure.some(n => n.isRepeatEnd),
            rightHandTuplets: processedRH.tuplets,
            leftHandTuplets: processedLH.tuplets,
            instrumentMode
        };

        measures.push(m);

        // Update running clefs and last drawn clefs for next measure:
        runningClefRH = processedRH.finalClef;
        runningClefLH = processedLH.finalClef;
        lastDrawnClefRH = processedRH.finalClef;
        lastDrawnClefLH = processedLH.finalClef;
        lastDrawnKeySig = currentKeySig;
        lastDrawnTimeSig = currentTsig;

        cumulativeWidth += measureWidth;
    }

    const octaveLines: OctaveLineInfo[] = [];
    const tempoMarkings: TempoMarkingInfo[] = [];

    for (let i = 0; i < measures.length; i++) {
        const m = measures[i];
        const mStartX = measureStartXList[i];
        if (m.newTempoBpm !== undefined) {
            tempoMarkings.push({
                bpm: Math.round(m.newTempoBpm * playbackTempoMultiplier),
                x: mStartX,
                y: topStaveYOffset - 10
            });
        }
    }

    const addOctaveLine = (check: (idx: number) => boolean, type: OctaveLineInfo['type'], hand: 'right' | 'left', yOff: number) => {
        if (instrumentMode === 'drum') return;
        for (let i = 0; i < measures.length; i++) {
            if (check(i) && (i === 0 || !check(i - 1))) {
                let end = i;
                let w = 0;
                while (end < measures.length && check(end)) {
                    w += measures[end].width;
                    end++;
                }
                const startMeasure = measures[i];
                const endMeasure = measures[end - 1];
                octaveLines.push({
                    type,
                    hand,
                    startX: measureStartXList[i],
                    endX: measureStartXList[i] + w,
                    startY: topStaveYOffset + yOff,
                    endY: topStaveYOffset + yOff,
                    startTimeMs: startMeasure.startTimeMs,
                    endTimeMs: endMeasure.endTimeMs
                });
            }
        }
    };

    addOctaveLine(idx => measures[idx].is15maActiveRH, '15ma', 'right', -40);
    addOctaveLine(idx => measures[idx].is8vaActiveRH, '8va', 'right', -40);
    addOctaveLine(idx => measures[idx].is15mbActiveLH, '15mb', 'left', verticalSpacing + 80);
    addOctaveLine(idx => measures[idx].is8vbActiveLH, '8vb', 'left', verticalSpacing + 80);

    return { measures, octaveLines, tempoMarkings, topStaveYOffset, fragments: allFragments, noteIdToFragmentsMap, keySignature: keySignatureStr, timeSignature, verticalSpacing, instrumentMode };
};
