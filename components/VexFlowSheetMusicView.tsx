import type { ChordSpan } from '../chordDetection';
import React, {
  useEffect,
  useRef,
  useMemo,
  useState,
  useCallback,
  useLayoutEffect,
  memo,
} from 'react';
import {
  Accidental,
  Barline,
  Beam,
  ClefNote,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StemmableNote,
  Voice,
  Tuplet,
  Fraction,
  FretHandFinger,
  Modifier,

  StaveTie,
} from 'vexflow';
import {
  MidiNotePlaybackItem,
  TimeSignatureInfo,
  ActiveMidiNoteInfo,
  VexFlowMeasureData,
  VexFlowNoteInfo,
  TempoEvent,
  VexFlowTupletGroup,
  NoteLabelType,
} from '../types';
import type { PedalEvent } from '../types';
import { getVexFlowRenderData } from '../vexflow-helper';
import { getDynamicFromVelocity } from '../utils';

// Notation scaling factor to scale down bars & engraving slightly (diperkecil sedikit ~14%)
const NOTATION_SCALE = 0.86;

// Vertical spacing configuration:
// - TOP_STAVE_Y: 32 (room above for measure numbers and tempo)
// - VERTICAL_STAFF_SPACING: 94 (clean distance between treble and bass staves)
// - VIRTUAL_SYSTEM_HEIGHT: 280 (leaves ample space below line 4 of bass clef so low notes C1-C2,
//   ledger lines, down stems, and barlines are never cut off)
const TOP_STAVE_Y = 55; // Increased further to give more room for high RH fingering
const VERTICAL_STAFF_SPACING = 125; // Increased further to give room for LH fingering above bass staff
const VIRTUAL_SYSTEM_HEIGHT = 350; // Increased to accommodate more vertical space
const VIRTUAL_DRUM_SYSTEM_HEIGHT = 190;
const SYSTEM_SPACING = 16;
const DRUM_SYSTEM_SPACING = 38;
const SYSTEM_PADDING_X = 20;
// A measure is never given less room than VexFlow's own minimum spacing: formatting into less width
// pushes the last notes through the barline / past the end of the system.
const NOTE_SQUEEZE = 0.5; // never go below this share of VexFlow's reported minimum
const MIN_PX_PER_EVENT = 30; // room one note (or chord) really needs, even in a fast run
const PEDAL_LINE_Y = TOP_STAVE_Y + VERTICAL_STAFF_SPACING + 92; // under the bass staff
const SHEET_TOP_PADDING_PX = 72; // Clearance to prevent sheet music bars from being covered by top HUD bar

const NATURAL_PITCH_CLASS: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const KEY_ACCIDENTALS: Record<string, Record<string, string>> = {
  // Major keys
  'C': {},
  'G': { F: '#' },
  'D': { F: '#', C: '#' },
  'A': { F: '#', C: '#', G: '#' },
  'E': { F: '#', C: '#', G: '#', D: '#' },
  'B': { F: '#', C: '#', G: '#', D: '#', A: '#' },
  'F#': { F: '#', C: '#', G: '#', D: '#', A: '#', E: '#' },
  'C#': { F: '#', C: '#', G: '#', D: '#', A: '#', E: '#', B: '#' },
  'F': { B: 'b' },
  'Bb': { B: 'b', E: 'b' },
  'Eb': { B: 'b', E: 'b', A: 'b' },
  'Ab': { B: 'b', E: 'b', A: 'b', D: 'b' },
  'Db': { B: 'b', E: 'b', A: 'b', D: 'b', G: 'b' },
  'Gb': { B: 'b', E: 'b', A: 'b', D: 'b', G: 'b', C: 'b' },
  'Cb': { B: 'b', E: 'b', A: 'b', D: 'b', G: 'b', C: 'b', F: 'b' },
  // Minor keys
  'Am': {},
  'Em': { F: '#' },
  'Bm': { F: '#', C: '#' },
  'F#m': { F: '#', C: '#', G: '#' },
  'C#m': { F: '#', C: '#', G: '#', D: '#' },
  'G#m': { F: '#', C: '#', G: '#', D: '#', A: '#' },
  'D#m': { F: '#', C: '#', G: '#', D: '#', A: '#', E: '#' },
  'A#m': { F: '#', C: '#', G: '#', D: '#', A: '#', E: '#', B: '#' },
  'Dm': { B: 'b' },
  'Gm': { B: 'b', E: 'b' },
  'Cm': { B: 'b', E: 'b', A: 'b' },
  'Fm': { B: 'b', E: 'b', A: 'b', D: 'b' },
  'Bbm': { B: 'b', E: 'b', A: 'b', D: 'b', G: 'b' },
  'Ebm': { B: 'b', E: 'b', A: 'b', D: 'b', G: 'b', C: 'b' },
  'Abm': { B: 'b', E: 'b', A: 'b', D: 'b', G: 'b', C: 'b', F: 'b' },
};

const getNoteNameForDisplay = (
  keyStr: string,
  idx: number,
  info: VexFlowNoteInfo,
  activeKey: string
): string => {
  const keyWithoutOctave = keyStr.split('/')[0];
  const baseLetter = keyWithoutOctave.charAt(0).toUpperCase();

  // If the key already has an explicit modifier (e.g. "c#", "eb")
  if (keyWithoutOctave.length > 1) {
    const rawAcc = keyWithoutOctave.slice(1);
    return `${baseLetter}${rawAcc}`;
  }

  // 1. Try to compute from original note MIDI pitch
  const orig = info.originalNotes?.[idx];
  const midi = orig?.midi ?? (info.vexNote.keys.length === 1 && info.midiValue >= 0 ? info.midiValue : undefined);

  if (midi !== undefined && NATURAL_PITCH_CLASS[baseLetter] !== undefined) {
    const naturalPitch = NATURAL_PITCH_CLASS[baseLetter];
    const actualPitch = ((midi % 12) + 12) % 12;
    const diff = (actualPitch - naturalPitch + 12) % 12;
    if (diff === 0) return baseLetter;
    if (diff === 1) return `${baseLetter}#`;
    if (diff === 2) return `${baseLetter}##`;
    if (diff === 11) return `${baseLetter}b`;
    if (diff === 10) return `${baseLetter}bb`;
  }

  // 2. Check explicit accidental attached to this note in VexFlow
  const explicitAcc = info.accidentals?.find(a => a && a.index === idx);
  if (explicitAcc && explicitAcc.type) {
    if (explicitAcc.type === '#') return `${baseLetter}#`;
    if (explicitAcc.type === 'b') return `${baseLetter}b`;
    if (explicitAcc.type === 'n') return baseLetter;
    if (explicitAcc.type === '##') return `${baseLetter}##`;
    if (explicitAcc.type === 'bb') return `${baseLetter}bb`;
  }

  // 3. Fall back to Key Signature accidental
  const keyAcc = KEY_ACCIDENTALS[activeKey]?.[baseLetter];
  if (keyAcc) {
    return `${baseLetter}${keyAcc}`;
  }

  return baseLetter;
};

interface Props {
  notes: MidiNotePlaybackItem[];
  timeSignature: TimeSignatureInfo;
  keySignature: string;
  initialTempoBpm: number;
  width: number;
  height: number;
  currentTimeMs: number;
  totalDurationMs: number;
  activePlaybackNotesInfo: Map<string, ActiveMidiNoteInfo>;
  onSeek: (timeMs: number) => void;
  isPlaying: boolean;
  sheetMusicZoom: number;
  barLines: number[];
  rightHandColor: string;
  leftHandColor: string;
  hitNoteColor: string;
  signatureEvents: { timeMs: number; key?: string; time?: TimeSignatureInfo }[];
  onLayoutRendered: (layoutId: number) => void;
  tempoEvents: TempoEvent[];
  playbackTempoMultiplier: number;
  backgroundColor?: string;
  notationColor?: string;
  lowDetailMode?: boolean;
  instrumentMode?: 'piano' | 'drum';
  resolutionScale?: number;
  noteLabelType?: NoteLabelType;
  showDynamics?: boolean;
  chordSpans?: ChordSpan[];
  showOnlyMajorNotes?: boolean;
  pedalEvents?: PedalEvent[];
}

interface NotePosInfo {
  x: number;
  y: number;
  w: number;
  h: number;
  systemIndex: number;
  measureIndex: number;
  timeMs: number;
}

interface SystemMeasureLayout {
  measure: VexFlowMeasureData;
  globalIndex: number;
  systemIndex: number;
  x: number;
  width: number;
  isFirstInSystem: boolean;
  isLastInSystem: boolean;
  noteStartX: number;
}

interface SystemLayout {
  systemIndex: number;
  measures: SystemMeasureLayout[];
  width: number;
  height: number;
  virtualWidth: number;
  virtualHeight: number;
  startY: number;
  firstMeasureIndex: number;
  lastMeasureIndex: number;
  scale: number;
}

/**
 * Calculates lead width required for clefs, key signatures, and time signatures.
 */
function getSystemLeadWidth(
  isFirstSystem: boolean,
  keySignature: string,
  timeSignature?: TimeSignatureInfo,
  isTimeSigChange?: boolean
): number {
  let lead = 36; // Clef + initial left margin
  const keyAccidentals: Record<string, number> = {
    'C': 0, 'Am': 0,
    'G': 1, 'Em': 1, 'F': 1, 'Dm': 1,
    'D': 2, 'Bm': 2, 'Bb': 2, 'Gm': 2,
    'A': 3, 'F#m': 3, 'Eb': 3, 'Cm': 3,
    'E': 4, 'C#m': 4, 'Ab': 4, 'Fm': 4,
    'B': 5, 'G#m': 5, 'Db': 5, 'Bbm': 5,
    'F#': 6, 'D#m': 6, 'Gb': 6, 'Ebm': 6,
    'C#': 7, 'A#m': 7, 'Cb': 7, 'Abm': 7,
  };
  const accCount = keyAccidentals[keySignature] ?? 0;
  if (accCount > 0) {
    lead += accCount * 11 + 6;
  }
  if (isFirstSystem || isTimeSigChange) {
    lead += 30;
  }
  return Math.ceil(lead + 10);
}

const EMPTY_HIGHLIGHTS_ARRAY: Array<{ key: string; cx: number; cy: number; color: string; isWaiting: boolean }> = [];
const EMPTY_OVERLAY_ITEMS: any[] = [];
const EMPTY_PEDAL_EVENTS: PedalEvent[] = [];
const EMPTY_PEDAL_MARKS: PedalMark[] = [];

interface PedalMark { key: string; x1: number; x2: number; y: number; closed: boolean }
interface HairpinMark { key: string; x1: number; x2: number; y: number; type: 'cresc' | 'dim' }
const EMPTY_HAIRPINS: HairpinMark[] = [];

const EMPTY_CHORD_SPANS: ChordSpan[] = [];
interface ChordMark { key: string; x: number; y: number; label: string }
const EMPTY_CHORD_MARKS: ChordMark[] = [];

interface SheetMusicSystemRowProps {
  system: SystemLayout;
  sysIdx: number;
  isDrum: boolean;
  notationColor: string;
  showDynamics?: boolean;
  pedals: PedalMark[];
  hairpins: HairpinMark[];
  chords: ChordMark[];
  octaves: any[];
  tempos: any[];
  dynamics: any[];
  playhead: { x: number; y: number; w: number; h: number } | null;
  activeHighlights: Array<{ key: string; cx: number; cy: number; color: string; isWaiting: boolean }>;
  onMeasureClick: (startTimeMs: number) => void;
  setCanvasRef: (el: HTMLCanvasElement | null) => void;
  setDivRef: (el: HTMLDivElement | null) => void;
}

const SheetMusicSystemRow: React.FC<SheetMusicSystemRowProps> = memo(({
  system,
  sysIdx,
  isDrum,
  notationColor,
  showDynamics,
  pedals,
  hairpins,
  chords,
  octaves,
  tempos,
  dynamics,
  playhead,
  activeHighlights,
  onMeasureClick,
  setCanvasRef,
  setDivRef,
}) => {
  return (
    <div
      ref={setDivRef}
      className="relative"
      style={{
        width: `${system.width}px`,
        height: `${system.height}px`,
        marginBottom: `${isDrum ? DRUM_SYSTEM_SPACING : 12}px`,
        borderRadius: '6px',
      }}
    >
      {/* VexFlow System Canvas */}
      <canvas
        ref={setCanvasRef}
        className="absolute top-0 left-0"
        style={{
          width: `${system.width}px`,
          height: `${system.height}px`,
        }}
      />

      {/* SVG Overlay: Playhead cursor, Measure numbers, Octaves, Tempo, Notehead Highlights. */}
      <svg
        className="absolute top-0 left-0 pointer-events-none"
        style={{
          width: `${system.width}px`,
          height: `${system.height}px`,
          zIndex: 10,
        }}
        viewBox={`0 0 ${system.virtualWidth} ${system.virtualHeight}`}
        preserveAspectRatio="none"
      >
        {/* Measure Numbers */}
        {system.measures.map((mLayout) => {
          const measureNum = mLayout.globalIndex + 1;
          const textX = mLayout.x + (mLayout.isFirstInSystem ? mLayout.noteStartX - 28 : 2);
          const isSystemFirst = mLayout.isFirstInSystem;

          return (
            <g key={`measure-header-${mLayout.globalIndex}`}>
              <text
                x={Math.max(2, textX)}
                y={TOP_STAVE_Y - 8}
                fontFamily="'Times New Roman', Cambria, Georgia, serif"
                fontSize={isSystemFirst ? '14' : '12'}
                fontWeight={isSystemFirst ? 'bold' : 'normal'}
                fill={notationColor}
              >
                {measureNum}
              </text>
            </g>
          );
        })}

        {/* Octave Markings */}
        {octaves.map(oItem => (
          <g key={oItem.key} fill={notationColor} stroke={notationColor} strokeWidth="0.8">
            <text x={oItem.startX} y={oItem.textY} fontSize="11" fontStyle="italic" fontWeight="bold" stroke="none">
              {oItem.type}
            </text>
            <line
              x1={oItem.startX + (oItem.type.startsWith('15') ? 28 : 22)}
              y1={oItem.lineY}
              x2={oItem.endX}
              y2={oItem.lineY}
              strokeDasharray="3,3"
            />
            <line x1={oItem.endX} y1={oItem.lineY} x2={oItem.endX} y2={oItem.hookY} />
          </g>
        ))}

        {/* Tempo Markings */}
        {tempos.map(tItem => (
          <text
            key={tItem.key}
            x={tItem.textX}
            y={TOP_STAVE_Y - 36}
            fontSize="13"
            fontWeight="bold"
            fontFamily="sans-serif"
            fill={notationColor}
          >
            ♩ = {tItem.bpm}
          </text>
        ))}

        {/* Chord symbols above the staff */}
        {chords.map(c => (
          <text
            key={c.key}
            x={c.x}
            y={c.y}
            fontFamily="'Helvetica Neue', Arial, sans-serif"
            fontSize="16"
            fontWeight="700"
            fill={notationColor}
          >
            {c.label}
          </text>
        ))}

        {/* Traditional Sheet Music Dynamics per Beat */}
        {showDynamics && dynamics.map(dItem => (
          <g key={dItem.key}>
            <text
              x={dItem.textX}
              y={dItem.textY}
              fontFamily="'Times New Roman', Cambria, Georgia, serif"
              fontSize="19"
              fontStyle="italic"
              fontWeight="900"
              dominantBaseline="central"
              fill={notationColor}
            >
              {dItem.mark}
            </text>
          </g>
        ))}

        {/* Crescendo / diminuendo hairpins */}
        {showDynamics && hairpins.map(h => {
          const open = 7;
          const [xa, xb] = h.type === 'cresc' ? [h.x1, h.x2] : [h.x2, h.x1]; // the point, then the open end
          return (
            <g key={h.key} stroke={notationColor} strokeWidth={1.3} fill="none">
              <line x1={xa} y1={h.y} x2={xb} y2={h.y - open} />
              <line x1={xa} y1={h.y} x2={xb} y2={h.y + open} />
            </g>
          );
        })}

        {/* Sustain pedal markings: "Ped." at pedal down, "*" at pedal up */}
        {showDynamics && pedals.map(p => (
          <g key={p.key}>
            <line x1={p.x1} x2={p.x2} y1={p.y} y2={p.y} stroke={notationColor} strokeWidth={1.2} />
            <line x1={p.x1} x2={p.x1} y1={p.y - 4} y2={p.y + 2} stroke={notationColor} strokeWidth={1.2} />
            <text x={p.x1 + 3} y={p.y - 4} fontFamily="'Times New Roman', Cambria, Georgia, serif" fontSize="14" fontStyle="italic" fontWeight="700" fill={notationColor}>Ped.</text>
            {p.closed && (
              <>
                <line x1={p.x2} x2={p.x2} y1={p.y - 4} y2={p.y + 2} stroke={notationColor} strokeWidth={1.2} />
                <text x={p.x2 - 4} y={p.y - 4} textAnchor="middle" fontFamily="'Times New Roman', Cambria, Georgia, serif" fontSize="16" fontWeight="700" fill={notationColor}>*</text>
              </>
            )}
          </g>
        ))}

        {/* Sleek Playhead Indicator Line */}
        {playhead && (
          <g key={`playhead-${sysIdx}`}>
            <line
              x1={playhead.x}
              y1={playhead.y}
              x2={playhead.x}
              y2={playhead.y + playhead.h}
              stroke="rgba(239, 68, 68, 0.9)"
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            <polygon
              points={`
                ${playhead.x - 4},${playhead.y}
                ${playhead.x + 4},${playhead.y}
                ${playhead.x},${playhead.y + 6}
              `}
              fill="rgba(239, 68, 68, 0.95)"
            />
          </g>
        )}

        {/* User Note Glow Highlights */}
        {activeHighlights.map(hl => (
          <g key={hl.key} transform={`rotate(-20, ${hl.cx}, ${hl.cy})`}>
            <ellipse
              cx={hl.cx}
              cy={hl.cy}
              rx={9}
              ry={6}
              fill={hl.color}
              opacity={hl.isWaiting ? 0.35 : 0.4}
            />
            <ellipse
              cx={hl.cx}
              cy={hl.cy}
              rx={6.8}
              ry={4.5}
              fill={hl.color}
              opacity={hl.isWaiting ? 0.8 : 0.9}
              stroke={hl.isWaiting ? '#fbbf24' : '#34d399'}
              strokeWidth={1}
            />
          </g>
        ))}
      </svg>

      {/* Clickable Measure Hitboxes for Seeking */}
      {system.measures.map((mLayout) => (
        <div
          key={`hitbox-${mLayout.globalIndex}`}
          className="absolute cursor-pointer hover:bg-black/[0.03] transition-colors rounded"
          style={{
            left: `${Math.round(mLayout.x * system.scale)}px`,
            top: 0,
            width: `${Math.round(mLayout.width * system.scale)}px`,
            height: `${system.height}px`,
            zIndex: 20,
          }}
          onClick={() => onMeasureClick(mLayout.measure.startTimeMs)}
          title={`Measure ${mLayout.globalIndex + 1} - Click to seek`}
        />
      ))}
    </div>
  );
});

export const VexFlowSheetMusicView: React.FC<Props> = React.memo(({
  notes,
  timeSignature,
  keySignature,
  initialTempoBpm,
  width,
  height,
  currentTimeMs,
  totalDurationMs,
  activePlaybackNotesInfo,
  onSeek,
  isPlaying,
  sheetMusicZoom,
  barLines,
  rightHandColor,
  leftHandColor,
  hitNoteColor,
  signatureEvents,
  onLayoutRendered,
  tempoEvents,
  playbackTempoMultiplier,
  backgroundColor = '#f7f5ed',
  lowDetailMode = false,
  instrumentMode = 'piano',
  resolutionScale = 1.0,
  noteLabelType = 'none',
  showDynamics = false,
  chordSpans = EMPTY_CHORD_SPANS,
  showOnlyMajorNotes = false,
  pedalEvents = EMPTY_PEDAL_EVENTS,
  notationColor: foregroundColor,
}) => {
  const isDrum = instrumentMode === 'drum';
  const effectiveShowOnlyMajorNotes = isDrum ? true : showOnlyMajorNotes;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const notationColor = foregroundColor || (!backgroundColor || backgroundColor === 'transparent' ? '#e2e8f0' : '#1a1816');
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);
  const systemDivRefs = useRef<(HTMLDivElement | null)[]>([]);

  const [renderedLayoutId, setRenderedLayoutId] = useState(0);
  // Real minimum widths VexFlow reports for crowded measures (dense 16th/32nd runs, tuplets), fed back
  // into the layout so such a measure gets enough room instead of running past the end of the staff.
  const measuredMinWidthRef = useRef<WeakMap<VexFlowMeasureData, number>>(new WeakMap());
  const needsRelayoutRef = useRef(false);
  const relayoutPassesRef = useRef(0);
  const [relayoutTick, setRelayoutTick] = useState(0);
  const [notePositions, setNotePositions] = useState<Map<string, NotePosInfo>>(new Map());
  const [notePositionsByNoteId, setNotePositionsByNoteId] = useState<Map<string, NotePosInfo[]>>(new Map());
  const lastActiveSystemRef = useRef<number>(-1);

  // Compute base VexFlow render data with sheetMusicZoom
  const vexFlowData = useMemo(() => {
    if (!notes.length || !timeSignature || initialTempoBpm <= 0) return null;
    if (width == null || width <= 0 || !Number.isFinite(width) || height == null || height <= 0 || !Number.isFinite(height)) return null;
    try {
      return getVexFlowRenderData(
        notes,
        timeSignature,
        initialTempoBpm,
        keySignature,
        sheetMusicZoom,
        barLines,
        signatureEvents,
        width,
        height,
        effectiveShowOnlyMajorNotes,
        tempoEvents,
        playbackTempoMultiplier,
        false,
        instrumentMode
      );
    } catch (e) {
      console.error('Error generating VexFlow render data:', e);
      return null;
    }
  }, [notes, timeSignature, initialTempoBpm, keySignature, sheetMusicZoom, barLines, signatureEvents, width, height, effectiveShowOnlyMajorNotes, tempoEvents, playbackTempoMultiplier, instrumentMode]);

  // Dynamic system wrapping:
  // Packs measures cleanly. If a measure would exceed the line width, it wraps to the line below
  // so bars are never squashed or cut off halfway, guaranteed across all screen widths.
  const systems = useMemo<SystemLayout[]>(() => {
    if (!vexFlowData || vexFlowData.measures.length === 0) return [];

    const isDrum = instrumentMode === 'drum';
    const zoom = Math.max(0.4, Math.min(2.5, sheetMusicZoom || 1));
    const effectiveScale = NOTATION_SCALE * zoom;
    const systemDisplayWidth = Math.max(280, Math.floor(width - SYSTEM_PADDING_X * 2));
    const virtualSystemWidth = Math.floor(systemDisplayWidth / effectiveScale);
    const virtualSystemHeight = isDrum ? VIRTUAL_DRUM_SYSTEM_HEIGHT : VIRTUAL_SYSTEM_HEIGHT;
    const systemDisplayHeight = Math.floor(virtualSystemHeight * effectiveScale);

    // Responsive limit on max measures per line adjusted by virtual width
    let maxMeasuresPerLine = 4;
    if (virtualSystemWidth < 500) maxMeasuresPerLine = 2;
    else if (virtualSystemWidth < 800) maxMeasuresPerLine = 3;
    else if (virtualSystemWidth < 1200) maxMeasuresPerLine = 4;
    else if (virtualSystemWidth < 1600) maxMeasuresPerLine = 5;
    else maxMeasuresPerLine = 6;

    const allMeasures = vexFlowData.measures;
    const result: SystemLayout[] = [];

    let currentSystemMeasures: { measure: VexFlowMeasureData; globalIndex: number }[] = [];
    let currentSystemIndex = 0;
    let accumulatedWidth = 0;

    // Helper to calculate required width strictly based on note count, accidentals, and zoom,
    // ensuring measures with dense notes/accidentals get adequate room and don't crowd/cross barlines!
    const getItemRequiredWidth = (item: { measure: VexFlowMeasureData }) => {
      // Fast notes need less room each: a 32nd needs about half of a quarter's space, so a run of
      // them packs tightly instead of stretching the bar across the whole line.
      const speedWeight = (d: string) => (d === '128' || d === '64' ? 0.55 : d === '32' ? 0.7 : d === '16' ? 0.92 : 1);
      const handWeight = (arr: VexFlowNoteInfo[]) => arr.reduce((sum, n) => sum + speedWeight(n.vexNote?.duration || '4'), 0);
      const nCount = Math.max(handWeight(item.measure.rightHand), handWeight(item.measure.leftHand), 1);

      let totalAccidentals = 0;
      let maxChordNotes = 1;
      item.measure.rightHand.forEach(n => {
        if (n.accidentals) totalAccidentals += n.accidentals.length;
        if (n.vexNote && n.vexNote.keys) maxChordNotes = Math.max(maxChordNotes, n.vexNote.keys.length);
      });
      item.measure.leftHand.forEach(n => {
        if (n.accidentals) totalAccidentals += n.accidentals.length;
        if (n.vexNote && n.vexNote.keys) maxChordNotes = Math.max(maxChordNotes, n.vexNote.keys.length);
      });

      // Realistic physical width per note in VexFlow:
      // Single note without accidental: 24px
      // Note with accidental: 34px
      // Chord with multiple accidentals (e.g. Chopin Etudes): 42-46px
      let perNoteWidth = 24;
      if (totalAccidentals > 0) {
        perNoteWidth = maxChordNotes > 1 ? 42 : 34;
        if (totalAccidentals >= nCount) {
          perNoteWidth += 4; // heavily chromatic piece with accidentals on almost every note
        }
      } else if (maxChordNotes > 1) {
        perNoteWidth = 30;
      }

      const accidentalExtra = (item.measure.isClefChangeRH || item.measure.isClefChangeLH ? 35 : 0) +
        (item.measure.isKeySigChange ? 60 : 0) +
        (item.measure.isTimeSigChange ? 30 : 0);
      const measured = measuredMinWidthRef.current.get(item.measure) || 0;
      // Once VexFlow has reported the real minimum width of a measure, that is what the layout uses, so
      // every measure of a line is stretched by the same factor: even spacing, nothing squeezed or
      // pushed past the barline. Until then (first pass) the estimate stands in.
      if (measured > 0) return Math.max(60, measured);
      return Math.max(80, nCount * perNoteWidth + accidentalExtra + 24);
    };

    // ---- Line breaking -------------------------------------------------------------------------
    // Every measure has the width its rhythm needs. Lines are chosen so that all of them are
    // stretched by about the same comfortable factor (a little roomier than the bare minimum), instead
    // of packing each line as tight as it goes. Only when a line cannot reach the minimum does it
    // get fewer bars (or, for one very dense bar, a smaller drawing) rather than being squeezed.
    const TARGET_STRETCH = 1.3;
    const nMeasures = allMeasures.length;
    const reqW = allMeasures.map(mm => getItemRequiredWidth({ measure: mm }));
    const prefix: number[] = [0];
    for (let k = 0; k < nMeasures; k++) prefix.push(prefix[k] + reqW[k]);
    const leadAt = (a: number) => {
      const mm = allMeasures[a];
      return getSystemLeadWidth(
        a === 0,
        mm.activeKeySignature || vexFlowData.keySignature,
        mm.effectiveTimeSignature || vexFlowData.timeSignature,
        mm.isTimeSigChange
      );
    };
    const bestCost: number[] = new Array(nMeasures + 1).fill(Infinity);
    const bestFrom: number[] = new Array(nMeasures + 1).fill(0);
    bestCost[0] = 0;
    for (let j = 1; j <= nMeasures; j++) {
      for (let a = Math.max(0, j - maxMeasuresPerLine); a < j; a++) {
        if (bestCost[a] === Infinity) continue;
        const count = j - a;
        const base = prefix[j] - prefix[a];
        const avail = Math.max(100, virtualSystemWidth - leadAt(a));
        const stretch = avail / base;
        if (count > 1 && stretch < 1) continue; // never squeeze several bars into one line
        let cost: number;
        if (count === 1 && stretch < 1) cost = 10 + (1 / stretch - 1) * 10; // one huge bar: drawn smaller
        else if (stretch < TARGET_STRETCH) cost = 3 * (TARGET_STRETCH - stretch) ** 2; // too tight
        else cost = j === nMeasures ? 0 : (stretch - TARGET_STRETCH) ** 2; // too loose (last line is free)
        const total = bestCost[a] + cost;
        if (total < bestCost[j]) { bestCost[j] = total; bestFrom[j] = a; }
      }
    }
    const breakBefore = new Set<number>();
    if (bestCost[nMeasures] !== Infinity) {
      for (let j = nMeasures; j > 0; j = bestFrom[j]) if (bestFrom[j] > 0) breakBefore.add(bestFrom[j]);
    }

    for (let i = 0; i < allMeasures.length; i++) {
      const m = allMeasures[i];
      const isFirstInSystem = currentSystemMeasures.length === 0;
      const lead = getSystemLeadWidth(
        currentSystemIndex === 0 && isFirstInSystem,
        m.activeKeySignature || vexFlowData.keySignature,
        m.effectiveTimeSignature || vexFlowData.timeSignature,
        m.isTimeSigChange
      );
      const extraLead = isFirstInSystem ? lead : 0;
      const mReqWidth = getItemRequiredWidth({ measure: m }) + extraLead;

      const wouldExceed = breakBefore.size > 0 ? breakBefore.has(i) : accumulatedWidth + mReqWidth > virtualSystemWidth;
      const hasAtLeastOneMeasure = currentSystemMeasures.length >= 1;

      // Measures wrap naturally when required width exceeds the line width (wouldExceed).
      // maxMeasuresPerLine provides a clean responsive upper bound based on screen width/zoom.
      const isMaxMeasures = breakBefore.size > 0 ? false : currentSystemMeasures.length >= maxMeasuresPerLine;

      // Wrap immediately to the next row if adding this measure would exceed the line width
      if ((wouldExceed && hasAtLeastOneMeasure) || isMaxMeasures) {
        const firstIdx = currentSystemMeasures[0].globalIndex;
        const lastIdx = currentSystemMeasures[currentSystemMeasures.length - 1].globalIndex;
        const firstMeasure = currentSystemMeasures[0].measure;
        const lineExtraLead = getSystemLeadWidth(
          currentSystemIndex === 0,
          firstMeasure.activeKeySignature || vexFlowData.keySignature,
          firstMeasure.effectiveTimeSignature || vexFlowData.timeSignature,
          firstMeasure.isTimeSigChange
        );
        const totalBaseWidth = currentSystemMeasures.reduce((sum, item) => sum + getItemRequiredWidth(item), 0);
        // A single measure can need more room than one line has (very dense runs). Then the line is laid
        // out wider and drawn smaller so everything still fits exactly instead of running off the edge.
        const sysVW = Math.max(virtualSystemWidth, totalBaseWidth + lineExtraLead);
        const sysScale = effectiveScale * Math.max(0.2, virtualSystemWidth / sysVW);
        const availableForContent = Math.max(100, sysVW - lineExtraLead);

        let curX = 0;
        const measureLayouts: SystemMeasureLayout[] = currentSystemMeasures.map((item, mIdx) => {
          const isFirst = mIdx === 0;
          const isLast = mIdx === currentSystemMeasures.length - 1;
          const prop = getItemRequiredWidth(item) / totalBaseWidth;
          const contentW = prop * availableForContent;
          const actualW = isFirst ? contentW + lineExtraLead : contentW;

          const layout: SystemMeasureLayout = {
            measure: item.measure,
            globalIndex: item.globalIndex,
            systemIndex: currentSystemIndex,
            x: curX,
            width: actualW,
            isFirstInSystem: isFirst,
            isLastInSystem: isLast,
            noteStartX: isFirst ? lineExtraLead : 0,
          };
          curX += actualW;
          return layout;
        });

        // Snap last measure to right margin
        if (measureLayouts.length > 0) {
          const actualTotalX = measureLayouts[measureLayouts.length - 1].x + measureLayouts[measureLayouts.length - 1].width;
          const diff = sysVW - actualTotalX;
          measureLayouts[measureLayouts.length - 1].width += diff;
        }

        const effectiveSpacing = isDrum ? DRUM_SYSTEM_SPACING : SYSTEM_SPACING;
        result.push({
          systemIndex: currentSystemIndex,
          measures: measureLayouts,
          width: systemDisplayWidth,
          height: systemDisplayHeight,
          virtualWidth: sysVW,
          virtualHeight: virtualSystemHeight,
          startY: SHEET_TOP_PADDING_PX + currentSystemIndex * (systemDisplayHeight + effectiveSpacing),
          firstMeasureIndex: firstIdx,
          lastMeasureIndex: lastIdx,
          scale: sysScale,
        });

        currentSystemIndex++;
        currentSystemMeasures = [];
        accumulatedWidth = 0;
      }

      currentSystemMeasures.push({ measure: m, globalIndex: i });
      accumulatedWidth += mReqWidth;
    }

    // Process remaining measures in the last line
    if (currentSystemMeasures.length > 0) {
      const firstIdx = currentSystemMeasures[0].globalIndex;
      const lastIdx = currentSystemMeasures[currentSystemMeasures.length - 1].globalIndex;
      const firstMeasure = currentSystemMeasures[0].measure;
      const lineExtraLead = getSystemLeadWidth(
        currentSystemIndex === 0,
        firstMeasure.activeKeySignature || vexFlowData.keySignature,
        firstMeasure.effectiveTimeSignature || vexFlowData.timeSignature,
        firstMeasure.isTimeSigChange
      );
      const totalBaseWidth = currentSystemMeasures.reduce((sum, item) => sum + getItemRequiredWidth(item), 0);
      const sysVW = Math.max(virtualSystemWidth, totalBaseWidth + lineExtraLead);
      const sysScale = effectiveScale * Math.max(0.2, virtualSystemWidth / sysVW);
      const availableForContent = Math.max(100, sysVW - lineExtraLead);

      let curX = 0;
      const shouldJustify = currentSystemMeasures.length >= 3;

      const measureLayouts: SystemMeasureLayout[] = currentSystemMeasures.map((item, mIdx) => {
        const isFirst = mIdx === 0;
        const isLast = mIdx === currentSystemMeasures.length - 1;
        const prop = getItemRequiredWidth(item) / totalBaseWidth;
        const contentW = shouldJustify ? prop * availableForContent : Math.min(prop * availableForContent, Math.max(80, getItemRequiredWidth(item) * 1.05));
        const actualW = isFirst ? contentW + lineExtraLead : contentW;

        const layout: SystemMeasureLayout = {
          measure: item.measure,
          globalIndex: item.globalIndex,
          systemIndex: currentSystemIndex,
          x: curX,
          width: actualW,
          isFirstInSystem: isFirst,
          isLastInSystem: isLast,
          noteStartX: isFirst ? lineExtraLead : 0,
        };
        curX += actualW;
        return layout;
      });

      if (shouldJustify && measureLayouts.length > 0) {
        const actualTotalX = measureLayouts[measureLayouts.length - 1].x + measureLayouts[measureLayouts.length - 1].width;
        const diff = sysVW - actualTotalX;
        measureLayouts[measureLayouts.length - 1].width += diff;
      }

      const effectiveSpacing = isDrum ? DRUM_SYSTEM_SPACING : SYSTEM_SPACING;
      result.push({
        systemIndex: currentSystemIndex,
        measures: measureLayouts,
        width: systemDisplayWidth,
        height: systemDisplayHeight,
        virtualWidth: sysVW,
        virtualHeight: virtualSystemHeight,
        startY: SHEET_TOP_PADDING_PX + currentSystemIndex * (systemDisplayHeight + effectiveSpacing),
        firstMeasureIndex: firstIdx,
        lastMeasureIndex: lastIdx,
        scale: sysScale,
      });
    }

    return result;
  }, [vexFlowData, width, instrumentMode, sheetMusicZoom, relayoutTick]);

  // Notify parent of layout render
  useEffect(() => {
    if (renderedLayoutId > 0) {
      onLayoutRendered(renderedLayoutId);
    }
  }, [renderedLayoutId, onLayoutRendered]);

  // Render VexFlow score onto canvases with high-DPI scaling and compact notation
  useLayoutEffect(() => {
    if (!vexFlowData || systems.length === 0 || width <= 0 || height <= 0) {
      canvasRefs.current.forEach(canvas => {
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      });
      setNotePositions(new Map());
      setNotePositionsByNoteId(new Map());
      setRenderedLayoutId(prev => prev + 1);
      return;
    }

    const dpr = (typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1) * (resolutionScale || 1.0);
    const newPositions = new Map<string, NotePosInfo>();
    const newPositionsByNoteId = new Map<string, NotePosInfo[]>();
    const isDrum = instrumentMode === 'drum';

    systems.forEach((system, sysIdx) => {
      const canvas = canvasRefs.current[sysIdx];
      if (!canvas) return;

      canvas.width = Math.floor(system.width * dpr);
      canvas.height = Math.floor(system.height * dpr);
      canvas.style.width = `${system.width}px`;
      canvas.style.height = `${system.height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Scale context directly by (DPR * system.scale)
      // Note: Do NOT call renderer.resize() as it applies window.devicePixelRatio a second time
      ctx.scale(dpr * system.scale, dpr * system.scale);

      const renderer = new Renderer(canvas, Renderer.Backends.CANVAS);
      const vexCtx = renderer.getContext();
      const originalFill = vexCtx.setFillStyle.bind(vexCtx);
      vexCtx.setFillStyle = (style: string) => originalFill(/^(black|#000(?:000)?|#444(?:444)?)$/i.test(style) ? notationColor : style);

      const originalStroke = vexCtx.setStrokeStyle.bind(vexCtx);
      vexCtx.setStrokeStyle = (style: string) => originalStroke(/^(black|#000(?:000)?|#444(?:444)?)$/i.test(style) ? notationColor : style);
      vexCtx.setFillStyle(notationColor);
      vexCtx.setStrokeStyle(notationColor);

      const systemMeasureNotes: {
        measureIndex: number;
        rightNotes: StaveNote[];
        rightInfoMap: Map<string, VexFlowNoteInfo>;
        leftNotes: StaveNote[];
        leftInfoMap: Map<string, VexFlowNoteInfo>;
      }[] = [];

      system.measures.forEach((mLayout) => {
        const { measure, isFirstInSystem, isLastInSystem, globalIndex } = mLayout;
        const curX = mLayout.x;
        const activeMeasureKey = measure.activeKeySignature || vexFlowData.keySignature || 'C';

        // Stave width strictly matches measure layout width to prevent barline overlap or desync
        const curW = mLayout.width;

        const treble = new Stave(curX, TOP_STAVE_Y, curW);
        const bass = isDrum ? null : new Stave(curX, TOP_STAVE_Y + VERTICAL_STAFF_SPACING, curW);

        // Clefs & signatures on system starts
        if (isFirstInSystem) {
          treble.addClef(measure.effectiveClefRH || 'treble');
          if (bass) bass.addClef(measure.effectiveClefLH || 'bass');

          // Key signature (with courtesy naturals when flats/sharps are cancelled at system start)
          const activeKey = activeMeasureKey;
          if (measure.isKeySigChange && activeKey) {
            treble.addKeySignature(activeKey, measure.previousKeySignature);
            if (bass) bass.addKeySignature(activeKey, measure.previousKeySignature);
          } else if (activeKey && activeKey !== 'C' && activeKey !== 'Am') {
            treble.addKeySignature(activeKey);
            if (bass) bass.addKeySignature(activeKey);
          }

          // Time signature on system 0 or on change
          if (sysIdx === 0 || measure.isTimeSigChange) {
            const ts = measure.effectiveTimeSignature || vexFlowData.timeSignature;
            const tsStr = (ts.numerator === 4 && ts.denominator === 4) ? 'C' : `${ts.numerator}/${ts.denominator}`;
            treble.addTimeSignature(tsStr);
            if (bass) bass.addTimeSignature(tsStr);
          }
        } else {
          // Mid-system clef, key, or time signature changes
          if (measure.isClefChangeRH && measure.effectiveClefRH) {
            treble.addClef(measure.effectiveClefRH);
          }
          if (bass && measure.isClefChangeLH && measure.effectiveClefLH) {
            bass.addClef(measure.effectiveClefLH);
          }
          if (measure.isKeySigChange && measure.activeKeySignature) {
            treble.addKeySignature(measure.activeKeySignature, measure.previousKeySignature);
            if (bass) bass.addKeySignature(measure.activeKeySignature, measure.previousKeySignature);
          }
          if (measure.isTimeSigChange && measure.effectiveTimeSignature) {
            const ts = measure.effectiveTimeSignature;
            const tsStr = `${ts.numerator}/${ts.denominator}`;
            treble.addTimeSignature(tsStr);
            if (bass) bass.addTimeSignature(tsStr);
          }
        }

        // Barlines: Repeat begin / end / standard barline / final end
        if (measure.startsRepeat) {
          treble.setBegBarType(Barline.type.REPEAT_BEGIN);
          if (bass) bass.setBegBarType(Barline.type.REPEAT_BEGIN);
        }
        if (measure.endsRepeat) {
          treble.setEndBarType(Barline.type.REPEAT_END);
          if (bass) bass.setEndBarType(Barline.type.REPEAT_END);
        } else if (globalIndex === vexFlowData.measures.length - 1) {
          treble.setEndBarType(Barline.type.END);
          if (bass) bass.setEndBarType(Barline.type.END);
        } else {
          // Explicit end barline on EVERY measure
          treble.setEndBarType(Barline.type.SINGLE);
          if (bass) bass.setEndBarType(Barline.type.SINGLE);
        }

        // Draw staves
        treble.setContext(vexCtx).draw();
        if (bass) bass.setContext(vexCtx).draw();

        // Connectors across Grand Staff:
        // 1. Initial brace and bracket on first measure of system
        if (isFirstInSystem && bass) {
          new StaveConnector(treble, bass).setType(StaveConnector.type.BRACE).setContext(vexCtx).draw();
          new StaveConnector(treble, bass).setType(StaveConnector.type.SINGLE_LEFT).setContext(vexCtx).draw();
        }

        if (bass && !isFirstInSystem) {
          new StaveConnector(treble, bass).setType(StaveConnector.type.SINGLE_LEFT).setContext(vexCtx).draw();
        }

        // 2. Continuous vertical end barline connecting treble and bass at the end of EVERY measure!
        if (bass) {
          if (globalIndex === vexFlowData.measures.length - 1) {
            new StaveConnector(treble, bass).setType(StaveConnector.type.BOLD_DOUBLE_RIGHT).setContext(vexCtx).draw();
          } else {
            new StaveConnector(treble, bass).setType(StaveConnector.type.SINGLE_RIGHT).setContext(vexCtx).draw();
          }
        }

        // Create StaveNotes
        const createStaveNote = (info: VexFlowNoteInfo) => {
          const n = new StaveNote({ ...info.vexNote });
          if (info.vexNote.dots) {
            for (let d = 0; d < info.vexNote.dots; d++) n.addModifier(new Dot());
          }
          if (info.accidentals) {
            info.accidentals.forEach(acc => {
              if (acc && acc.type) {
                n.addModifier(new Accidental(acc.type), acc.index);
              }
            });
          }
          n.setAttribute('id', info.vexNoteId);

          const props = n.getKeyProps();
          let onOrAboveCount = 0;
          let belowCount = 0;
          let maxDist = -1;
          let farthestLine = 2;

          props.forEach(p => {
            const dist = Math.abs(p.line - 2);
            if (dist > maxDist) {
              maxDist = dist;
              farthestLine = p.line;
            }
            // In VexFlow, line 0 is bottom stave line, line 2 is middle stave line, line 4 is top stave line.
            // Notes on or above middle line (line >= 2) standardly have stem pointing DOWN.
            // Notes below middle line (line < 2) standardly have stem pointing UP.
            if (p.line >= 2) onOrAboveCount++;
            else belowCount++;
          });

          if (instrumentMode === 'drum') {
            // Two-Voice drum notation:
            // Voice 1 (hand === 'right' / Hands: Cymbals, Snare, Toms) -> STEM_UP
            // Voice 2 (hand === 'left' / Feet: Kick, Pedal Hi-Hat) -> STEM_DOWN
            const isFeetVoice = info.hand === 'left';
            n.setStemDirection(isFeetVoice ? StaveNote.STEM_DOWN : StaveNote.STEM_UP);
          } else {
            const direction = onOrAboveCount > belowCount
              ? StaveNote.STEM_DOWN
              : belowCount > onOrAboveCount
                ? StaveNote.STEM_UP
                : farthestLine >= 2 ? StaveNote.STEM_DOWN : StaveNote.STEM_UP;

            n.setStemDirection(direction);
          }
          // Fingering numbers are drawn after the notes, from the real stem / beam positions (see drawFingering).

          // (note names are drawn with the fingering numbers below: next to the notes they name)

          return n;
        };

        const rightTickables: (StaveNote | ClefNote)[] = [];
        const rightStaveNotes: StaveNote[] = [];
        const rightInfoMap = new Map<string, VexFlowNoteInfo>();
        let curClefRH = measure.effectiveClefRH || 'treble';

        // index in measure.rightHand -> index in rightStaveNotes (duplicates are skipped below, so the
        // tuplet groups, which count measure.rightHand, are mapped through this)
        const rightStaveIdx = new Map<number, number>();
        measure.rightHand.forEach((info, infoIdx) => {
          // (a duplicate is the same NOTE twice; rests all share midiValue -1 and are never duplicates)
          const isRestInfo = info.midiValue < 0 || info.vexNote.duration.endsWith('r');
          const dupIdx = isRestInfo ? -1 : rightStaveNotes.findIndex(sn => {
            const rh = rightInfoMap.get(sn.getAttribute('id'));
            return rh && Math.abs(rh.timeMs - info.timeMs) < 1 && rh.midiValue === info.midiValue;
          });
          const isDup = dupIdx >= 0;
          if (isDup) rightStaveIdx.set(infoIdx, dupIdx);
          if (!isDup) {
            // Mid-measure clef change per beat (hanya jika ada nada sebelumnya dalam birama):
            const noteClef = info.vexNote.clef || 'treble';
            if (!isDrum && noteClef !== curClefRH) {
              if (rightStaveNotes.length > 0) {
                const cn = new ClefNote(noteClef, 'small');
                rightTickables.push(cn);
              }
              curClefRH = noteClef;
            }
            const sn = createStaveNote(info);
            rightStaveIdx.set(infoIdx, rightStaveNotes.length);
            rightStaveNotes.push(sn);
            rightTickables.push(sn);
            rightInfoMap.set(info.vexNoteId, info);
          }
        });

        const leftTickables: (StaveNote | ClefNote)[] = [];
        const leftStaveNotes: StaveNote[] = [];
        const leftInfoMap = new Map<string, VexFlowNoteInfo>();
        let curClefLH = measure.effectiveClefLH || 'bass';

        const leftStaveIdx = new Map<number, number>();
        measure.leftHand.forEach((info, infoIdx) => {
          const isRestInfoL = info.midiValue < 0 || info.vexNote.duration.endsWith('r');
          const dupIntIdx = isRestInfoL ? -1 : leftStaveNotes.findIndex(sn => {
            const lh = leftInfoMap.get(sn.getAttribute('id'));
            return lh && Math.abs(lh.timeMs - info.timeMs) < 1 && lh.midiValue === info.midiValue;
          });
          const isDupInt = dupIntIdx >= 0;
          if (isDupInt) leftStaveIdx.set(infoIdx, dupIntIdx);
          const isDupAcross = !isDrum && !isRestInfoL && rightStaveNotes.some(sn => {
            const rh = rightInfoMap.get(sn.getAttribute('id'));
            return rh && Math.abs(rh.timeMs - info.timeMs) < 1 && rh.midiValue === info.midiValue;
          });
          if (!isDupInt && !isDupAcross) {
            // Mid-measure clef change per beat (hanya jika ada nada sebelumnya dalam birama):
            const noteClef = info.vexNote.clef || 'bass';
            if (!isDrum && noteClef !== curClefLH) {
              if (leftStaveNotes.length > 0) {
                const cn = new ClefNote(noteClef, 'small');
                leftTickables.push(cn);
              }
              curClefLH = noteClef;
            }
            const sn = createStaveNote(info);
            leftStaveIdx.set(infoIdx, leftStaveNotes.length);
            leftStaveNotes.push(sn);
            leftTickables.push(sn);
            leftInfoMap.set(info.vexNoteId, info);
          }
        });

        // Beams
        // A beam over notes that zigzag far up and down (a chord high above, a single note far below,
        // again and again) lies flat and drags every stem out to it: long stems, the beam crossing
        // the other notes. Such a beam is split into groups that stay within about an octave and a
        // half; a note left alone keeps its flag and its own stem direction. A run that keeps
        // rising or falling (an arpeggio) stays one sloped beam.
        const BEAM_SPREAD_LINES = 5; // staff lines (a line is a third)
        const keyRange = (n: StaveNote) => {
          const lines = n.getKeyProps().map(k => k.line);
          return { lo: Math.min(...lines), hi: Math.max(...lines) };
        };
        const spreadOf = (chunk: StaveNote[]) => {
          const r = chunk.map(keyRange);
          const his = r.map(x => x.hi);
          const los = r.map(x => x.lo);
          // stems up hang from the top notes, stems down from the bottom ones: the better of the two
          return Math.min(Math.max(...his) - Math.min(...his), Math.max(...los) - Math.min(...los));
        };
        const isMonotonic = (chunk: StaveNote[]) => {
          let dir = 0;
          for (let i = 1; i < chunk.length; i++) {
            const a = keyRange(chunk[i - 1]);
            const c = keyRange(chunk[i]);
            const sgn = Math.sign((c.lo + c.hi) - (a.lo + a.hi));
            if (sgn && dir && sgn !== dir) return false;
            if (sgn) dir = sgn;
          }
          return true;
        };
        const naturalStem = (n: StaveNote) => {
          const lines = n.getKeyProps().map(k => k.line);
          const above = lines.filter(l => l >= 2).length;
          const below = lines.length - above;
          if (above !== below) return above > below ? StaveNote.STEM_DOWN : StaveNote.STEM_UP;
          const far = lines.reduce((f, l) => (Math.abs(l - 2) > Math.abs(f - 2) ? l : f), 2);
          return far >= 2 ? StaveNote.STEM_DOWN : StaveNote.STEM_UP;
        };
        const splitWideBeams = (beams: Beam[]): Beam[] => {
          if (isDrum) return beams;
          const out: Beam[] = [];
          beams.forEach(b => {
            const ns = b.getNotes() as StaveNote[];
            if (ns.length < 2 || spreadOf(ns) <= BEAM_SPREAD_LINES || isMonotonic(ns)) {
              out.push(b);
              return;
            }
            const chunks: StaveNote[][] = [[ns[0]]];
            for (let i = 1; i < ns.length; i++) {
              const cur = chunks[chunks.length - 1];
              if (spreadOf([...cur, ns[i]]) > BEAM_SPREAD_LINES) chunks.push([ns[i]]);
              else cur.push(ns[i]);
            }
            chunks.forEach(chunk => {
              if (chunk.length > 1) {
                try {
                  out.push(new Beam(chunk, true));
                } catch (e) {
                  console.warn('Could not split beam:', e);
                }
              } else {
                chunk[0].setBeam(null as any);
                chunk[0].setStemDirection(naturalStem(chunk[0]));
              }
            });
          });
          return out;
        };

        const buildBeams = (notesArr: StaveNote[], ts: TimeSignatureInfo, tupletGroups: VexFlowTupletGroup[], hand: 'right' | 'left') => splitWideBeams(buildBeamsRaw(notesArr, ts, tupletGroups, hand));
        const buildBeamsRaw = (notesArr: StaveNote[], ts: TimeSignatureInfo, tupletGroups: VexFlowTupletGroup[], hand: 'right' | 'left') => {
          if (notesArr.length === 0) return [];

          const beams: Beam[] = [];
          const beamedNoteIds = new Set<string>();

          // 1. Manually beam tuplets only if they are composed of beamable notes
          // (Notes shorter than a quarter note: 8th, 16th, 32nd, 64th, 128th).
          // Quarter-note triplets and half-note triplets use tuplet brackets, not beams.
          const BEAMABLE_DURATIONS = new Set(['8', '16', '32', '64', '128']);
          tupletGroups.forEach(tg => {
            const tNotes = tg.indices
              .map(idx => notesArr[idx])
              .filter(n => n && !n.isRest());

            const isAllBeamable = tNotes.length > 1 && tNotes.every(n => BEAMABLE_DURATIONS.has(n.getDuration()));
            if (isAllBeamable) {
              try {
                // Pass true for auto_stem to harmonize stem directions across all notes in the tuplet beam
                const b = new Beam(tNotes, true);
                if (isDrum) b.render_options.flat_beams = true;
                beams.push(b);
                tNotes.forEach(n => beamedNoteIds.add(n.getAttribute('id')));
              } catch (e) {
                console.warn('Could not beam tuplet:', e);
              }
            }
          });

          // Build lookup for note timing info to detect gaps/rests between notes
          const noteInfoMap = new Map<string, VexFlowNoteInfo>();
          const handNoteList = hand === 'right' ? measure.rightHand : measure.leftHand;
          handNoteList.forEach(n => noteInfoMap.set(n.vexNoteId, n));

          const hasTemporalGap = (n1: StaveNote, n2: StaveNote): boolean => {
            const i1 = noteInfoMap.get(n1.getAttribute('id'));
            const i2 = noteInfoMap.get(n2.getAttribute('id'));
            if (!i1 || !i2) return false;
            // If the start of next note is noticeably after the end of the previous note,
            // there is an empty rest/gap between them - they must NOT be beamed together!
            return (i2.timeMs - (i1.timeMs + i1.durationMs)) > 25;
          };

          // 2. Identify rapid arpeggio / flourish notes ('32', '64', '128')
          // When consecutive rapid notes occur, beam them in beat-sized chunks (e.g. 4 notes per 8th beat in 3/8)!
          // They should NEVER be joined with preceding/following slower notes (e.g. dotted 8th notes).
          // For RH / treble clef, stems point UP and beams sit neatly at the top.
          const isRapidNote = (n: StemmableNote | StaveNote) => ['32', '64', '128'].includes(n.getDuration());

          let currentRapidRun: StaveNote[] = [];
          const rapidRuns: StaveNote[][] = [];

          for (let i = 0; i < notesArr.length; i++) {
            const n = notesArr[i];
            const prevN = i > 0 ? notesArr[i - 1] : null;
            const gap = prevN && currentRapidRun.length > 0 ? hasTemporalGap(prevN, n) : false;

            if (!n.isRest() && isRapidNote(n) && !beamedNoteIds.has(n.getAttribute('id')) && !gap) {
              currentRapidRun.push(n);
            } else {
              if (currentRapidRun.length > 1) {
                rapidRuns.push(currentRapidRun);
              }
              currentRapidRun = [];
              if (!n.isRest() && isRapidNote(n) && !beamedNoteIds.has(n.getAttribute('id'))) {
                currentRapidRun.push(n);
              }
            }
          }
          if (currentRapidRun.length > 1) {
            rapidRuns.push(currentRapidRun);
          }

          // Beam rapid notes in clean beat chunks (max 4 notes per beam chunk in 3/8 or rapid runs)
          // so we never get an 11-note monster beam like in Beethoven Fur Elise measure 54!
          const maxRapidChunk = (ts.numerator === 3 && ts.denominator === 8) ? 4 : 4;
          rapidRuns.forEach(rRun => {
            for (let i = 0; i < rRun.length; i += maxRapidChunk) {
              const chunk = rRun.slice(i, i + maxRapidChunk);
              if (chunk.length > 1) {
                try {
                  if (hand === 'right' || (isDrum && hand !== 'left')) {
                    chunk.forEach(n => n.setStemDirection(StaveNote.STEM_UP));
                  } else if (isDrum && hand === 'left') {
                    chunk.forEach(n => n.setStemDirection(StaveNote.STEM_DOWN));
                  }
                  const b = new Beam(chunk, true);
                  if (isDrum) b.render_options.flat_beams = true;
                  beams.push(b);
                  chunk.forEach(n => beamedNoteIds.add(n.getAttribute('id')));
                } catch (e) {
                  console.warn('Could not beam rapid run chunk:', e);
                }
              }
            }
          });

          // Helper to check if a note has dots
          const noteHasDots = (sn: StaveNote) => {
            const info = noteInfoMap.get(sn.getAttribute('id'));
            return (info?.vexNote?.dots ?? 0) > 0;
          };

          // 3. Split remaining beamable notes into contiguous runs (breaking on rests and temporal gaps)
          const runs: StaveNote[][] = [];
          let currentRun: StaveNote[] = [];

          for (let i = 0; i < notesArr.length; i++) {
            const n = notesArr[i];
            const prevN = i > 0 ? notesArr[i - 1] : null;
            const gap = prevN && currentRun.length > 0 ? hasTemporalGap(prevN, n) : false;

            if (!n.isRest() && BEAMABLE_DURATIONS.has(n.getDuration()) && !beamedNoteIds.has(n.getAttribute('id')) && !gap) {
              currentRun.push(n);
            } else {
              if (currentRun.length > 1) {
                runs.push(currentRun);
              }
              currentRun = [];
              if (!n.isRest() && BEAMABLE_DURATIONS.has(n.getDuration()) && !beamedNoteIds.has(n.getAttribute('id'))) {
                currentRun.push(n);
              }
            }
          }
          if (currentRun.length > 1) {
            runs.push(currentRun);
          }

          // 4. Determine beaming groups per run based on time signature and the run's note durations
          runs.forEach(run => {
            const runHasSubdivisions = run.some(n => ['16', '32', '64', '128'].includes(n.getDuration()));
            const runHasDots = run.some(n => noteHasDots(n));
            let runGroups = [new Fraction(1, 4)]; // Default: beam by quarter note

            if (ts.numerator === 4 && ts.denominator === 4) {
              // 4/4:
              // - Runs of 8th notes only OR runs containing dotted notes (e.g. dotted 8th + 16th + 8th): beam by half note (Fraction(1, 2))
              // - Runs of 16th notes or faster without dots: beam by quarter note (Fraction(1, 4))
              runGroups = (runHasSubdivisions && !runHasDots) ? [new Fraction(1, 4)] : [new Fraction(1, 2)];
            } else if (ts.numerator === 3 && ts.denominator === 4) {
              // 3/4:
              runGroups = (runHasSubdivisions && !runHasDots) ? [new Fraction(3, 8)] : [new Fraction(3, 4)];
            } else if (ts.numerator === 3 && ts.denominator === 8) {
              // 3/8: Full measure beam for 16th notes (6 notes) or 8th notes (3 notes)
              runGroups = [new Fraction(3, 8)];
            } else if (ts.numerator === 6 && ts.denominator === 4) {
              // 6/4:
              // - 8th notes: 6 notes per beam (Fraction(3, 4))
              // - 16th notes: 6 notes per beam (Fraction(3, 8))
              runGroups = (runHasSubdivisions && !runHasDots) ? [new Fraction(3, 8)] : [new Fraction(3, 4)];
            } else if (ts.numerator === 2 && ts.denominator === 4) {
              // 2/4:
              // - 8th notes: full measure (Fraction(2, 4))
              // - 16th notes: per quarter note (Fraction(1, 4))
              runGroups = (runHasSubdivisions && !runHasDots) ? [new Fraction(1, 4)] : [new Fraction(2, 4)];
            } else if (ts.denominator === 8) {
              // Compound meters (6/8, 9/8, 12/8): beam by dotted quarter note
              runGroups = [new Fraction(3, 8)];
            } else if (ts.denominator === 2) {
              runGroups = [new Fraction(1, 2)];
            }

            // Enforce maximum beam length based on metric beat boundaries:
            // - In 3/4, 3/8, 6/4, or compound meters (6/8, 9/8, 12/8): max 6 notes per beam.
            // - In simple meters (4/4, 2/4): max 4 notes per beam.
            const addBeamWithMeterConstraint = (b: Beam) => {
              if (isDrum) b.render_options.flat_beams = true;
              const is6NoteMeter = (ts.numerator === 3 && ts.denominator === 4) ||
                (ts.numerator === 3 && ts.denominator === 8) ||
                (ts.numerator === 6 && ts.denominator === 4) ||
                (ts.denominator === 8);
              const maxBeamNotes = is6NoteMeter ? 6 : 4;
              if (b.notes.length > maxBeamNotes) {
                // Even chunks (5 -> 3+2, never 4+1): a lone leftover note would lose its beam
                const nChunks = Math.ceil(b.notes.length / maxBeamNotes);
                const baseSize = Math.floor(b.notes.length / nChunks);
                let extra = b.notes.length - baseSize * nChunks;
                let start = 0;
                for (let c = 0; c < nChunks; c++) {
                  const size = baseSize + (extra > 0 ? 1 : 0);
                  if (extra > 0) extra--;
                  const chunk = b.notes.slice(start, start + size);
                  start += size;
                  if (chunk.length > 1) {
                    try {
                      const splitB = new Beam(chunk, true);
                      if (isDrum) splitB.render_options.flat_beams = true;
                      beams.push(splitB);
                    } catch (e) {
                      console.warn('Could not beam split chunk:', e);
                    }
                  }
                }
              } else {
                beams.push(b);
              }
            };

            // In 4/4:
            // When notes are uniform 8th notes (duration '8') without dots, ALWAYS beam up to 4 notes together per beam
            // (half measure / 4 notes per beam), NEVER split into 2-2!
            if (ts.numerator === 4 && ts.denominator === 4 && !runHasSubdivisions) {
              const isUniform8ths = run.every(n => n.getDuration() === '8' && !noteHasDots(n));
              if (isUniform8ths) {
                for (let i = 0; i < run.length; i += 4) {
                  const chunk = run.slice(i, i + 4);
                  if (chunk.length > 1) {
                    try {
                      const b = new Beam(chunk, true);
                      if (isDrum) b.render_options.flat_beams = true;
                      beams.push(b);
                    } catch (e) {
                      console.warn('Could not beam 4-note chunk in 4/4:', e);
                    }
                  }
                }
                return;
              }
            }

            // In 3/4:
            // - When notes are uniform 8th notes (duration '8') without dots: beam up to 6 notes together in 1 continuous beam (full measure), NEVER split into 4-2!
            // - When notes are uniform 16th notes (duration '16') without dots: beam up to 6 notes per beam (3/8 half measure / max 6 notes)!
            if (ts.numerator === 3 && ts.denominator === 4) {
              const isUniform = run.every(n => n.getDuration() === run[0].getDuration() && !noteHasDots(n));
              if (isUniform && (run[0].getDuration() === '8' || run[0].getDuration() === '16')) {
                for (let i = 0; i < run.length; i += 6) {
                  const chunk = run.slice(i, i + 6);
                  if (chunk.length > 1) {
                    try {
                      const b = new Beam(chunk, true);
                      if (isDrum) b.render_options.flat_beams = true;
                      beams.push(b);
                    } catch (e) {
                      console.warn('Could not beam 6-note chunk in 3/4:', e);
                    }
                  }
                }
                return;
              }
            }

            // In 3/8 (e.g. Für Elise bass):
            // Beam up to 6 uniform notes (full measure of 16th notes or 8th notes without dots) in one continuous beam,
            // exactly as it was originally, NEVER split into 2-2-2!
            if (ts.numerator === 3 && ts.denominator === 8) {
              const isUniform = run.every(n => n.getDuration() === run[0].getDuration() && !noteHasDots(n));
              if (isUniform) {
                for (let i = 0; i < run.length; i += 6) {
                  const chunk = run.slice(i, i + 6);
                  if (chunk.length > 1) {
                    try {
                      const b = new Beam(chunk, true);
                      if (isDrum) b.render_options.flat_beams = true;
                      beams.push(b);
                    } catch (e) {
                      console.warn('Could not beam 6-note chunk in 3/8:', e);
                    }
                  }
                }
                return;
              }
            }

            try {
              const autoBeams = Beam.generateBeams(run, {
                groups: runGroups,
                beam_middle_only: false,
                beam_rests: false,
                maintain_stem_directions: false,
                flat_beams: isDrum,
              });
              if (autoBeams && autoBeams.length > 0) {
                autoBeams.forEach(ab => addBeamWithMeterConstraint(ab));
              } else if (run.length > 1) {
                const b = new Beam(run, true);
                if (isDrum) b.render_options.flat_beams = true;
                addBeamWithMeterConstraint(b);
              }
            } catch {
              try {
                const b = new Beam(run, true);
                if (isDrum) b.render_options.flat_beams = true;
                addBeamWithMeterConstraint(b);
              } catch (e) {
                console.warn('Could not beam run:', e);
              }
            }
          });

          // A note can still carry a beam that was discarded (the constructor attaches it at once). Such a note
          // would draw neither a beam nor a stem/flag, so hand it back to normal stem and flag drawing.
          const finalBeamed = new Set<StaveNote>();
          beams.forEach(b => b.notes.forEach(n => finalBeamed.add(n as StaveNote)));
          notesArr.forEach(n => {
            if (!n.isRest() && !finalBeamed.has(n) && n.hasBeam()) {
              (n as any).beam = undefined;
              try { n.setStemDirection(n.getStemDirection()); } catch { /* keep default */ }
            }
          });

          // Harmonize and unify stem direction for ALL notes across each beam:
          // In standard music engraving (Gould, "Behind Bars"), all notes connected by a beam
          // MUST share the exact same stem direction.
          // For drum sheet music, standard notation requires all stems to point UP to clean
          // horizontal (flat) beams sitting neatly at the top of the staff above the cymbals.
          beams.forEach(b => {
            if (!b.notes || b.notes.length === 0) return;

            let unifiedDir: number;

            if (isDrum) {
              b.render_options.flat_beams = true;
              unifiedDir = hand === 'left' ? StaveNote.STEM_DOWN : StaveNote.STEM_UP;
            } else if (hand === 'right') {
              // Right Hand in piano grand staff: default stems UP so beams float cleanly above the treble staff,
              // never dropping down to collide with the bass staff
              unifiedDir = StaveNote.STEM_UP;
            } else {
              // Left Hand in piano grand staff: default stems DOWN so beams stay below the bass staff,
              // keeping the space between staves clean
              unifiedDir = StaveNote.STEM_DOWN;
            }

            b.notes.forEach(note => {
              if (!note.isRest()) {
                note.setStemDirection(unifiedDir);
                const stem = note.getStem();
                if (stem) stem.setDirection(unifiedDir);
              }
              // CRUCIAL: In VexFlow, note.setStemDirection(...) resets note.beam = undefined and builds a flag glyph!
              // Calling note.setBeam(b) re-attaches the beam to the note so shouldDrawFlag() returns false,
              // preventing rogue flag tails from rendering on beamed notes.
              note.setBeam(b);
              (note as any).flag = undefined;
            });
            (b as any).stem_direction = unifiedDir;
            (b as any).postFormatted = false;
          });

          return beams;
        };

        const effTime = measure.effectiveTimeSignature || vexFlowData.timeSignature;
        const remapTuplets = (groups: VexFlowTupletGroup[], idx: Map<number, number>) =>
          groups.map(g => ({ ...g, indices: [...new Set(g.indices.map(i => idx.get(i)).filter((i): i is number => i !== undefined))] }));
        const rightTuplets = remapTuplets(measure.rightHandTuplets || [], rightStaveIdx);
        const leftTuplets = remapTuplets(measure.leftHandTuplets || [], leftStaveIdx);
        const rightBeams = buildBeams(rightStaveNotes, effTime, rightTuplets, 'right');
        const leftBeams = buildBeams(leftStaveNotes, effTime, leftTuplets, 'left');

        const rightTies: any[] = []; // Removed tie logic
        const leftTies: any[] = [];

        // Tuplets
        const createTupletObjects = (tuplets: VexFlowTupletGroup[], staveNotes: StaveNote[]) => {
          return tuplets.flatMap(g => {
            const tNotes = g.indices.map(idx => staveNotes[idx]).filter(Boolean);
            // a group that lost notes on the way (rests merged, notes hidden) is not drawn: a lone
            // "2" or "1" under two notes is not a tuplet
            if (tNotes.length < 2 || (!g.numNotes && tNotes.length !== 3)) return [];

            const isBeamed = tNotes.some(n => n.hasBeam());
            const stemDir = tNotes[0].getStemDirection();
            // In standard music engraving (as shown in reference image):
            // - If stems point UP, the beam is at the top -> place tuplet number ABOVE the beam (LOCATION_TOP)
            // - If stems point DOWN, the beam is at the bottom -> place tuplet number BELOW the beam (LOCATION_BOTTOM)
            const location = stemDir === StaveNote.STEM_UP ? Tuplet.LOCATION_TOP : Tuplet.LOCATION_BOTTOM;
            const yOffset = isBeamed ? (location === Tuplet.LOCATION_TOP ? -4 : 6) : 0;

            const tuplet = new Tuplet(tNotes, {
              location: location,
              bracketed: !isBeamed,
              y_offset: yOffset,
              ratioed: false, // engraving convention: just the number (6, 7, 10), not 6:4
              // 5 in the time of 4, 7 in 4, ...: the default (3 in 2) is only right for triplets
              ...(g.numNotes ? { num_notes: g.numNotes, notes_occupied: g.notesOccupied ?? 2 } : { num_notes: 3, notes_occupied: 2 }),
            });

            tuplet.setTupletLocation(location);
            tuplet.setBracketed(!isBeamed);

            return [tuplet];
          });
        };

        const rhTupletObjs = createTupletObjects(rightTuplets, rightStaveNotes);
        const lhTupletObjs = createTupletObjects(leftTuplets, leftStaveNotes);

        // Format and draw voices
        const voices: Voice[] = [];

        if (rightTickables.length > 0) {
          voices.push(new Voice({ num_beats: effTime.numerator, beat_value: effTime.denominator }).setStrict(false).addTickables(rightTickables));
        }
        if (leftTickables.length > 0) {
          voices.push(new Voice({ num_beats: effTime.numerator, beat_value: effTime.denominator }).setStrict(false).addTickables(leftTickables));
        }

        if (voices.length > 0) {
          const noteStartX = Math.max(treble.getNoteStartX(), bass ? bass.getNoteStartX() : curX);
          treble.setNoteStartX(noteStartX);
          if (bass) bass.setNoteStartX(noteStartX);
          // Format notes across the full available measure space so notes fit cleanly between start of stave
          // and end barline without leaving huge gaps or ever poking through the barline
          const availableVoiceWidth = Math.max(25, curW - (noteStartX - curX) - 14);
          // Each hand is its own voice on its own stave: joined one by one (aligned by beat when formatted
          // together). Joining both into one context made VexFlow treat them as two voices on ONE
          // stave and push rests and notes out of each other's way (a rest moved off its stave, a
          // note shifted aside).
          const formatter = new Formatter();
          voices.forEach(v => formatter.joinVoices([v]));
          try {
            const minW = formatter.preCalculateMinTotalWidth(voices);
            if (Number.isFinite(minW)) {
              // VexFlow's minimum is accurate for sparse bars but grows faster than the notes do in long
              // 32nd / 64th runs. So: the minimum, trimmed towards what the notes physically need
              // (events x MIN_PX_PER_EVENT) but never below half of it.
              const events = Math.max(rightTickables.length, leftTickables.length, 1);
              const midSystemLead = isFirstInSystem ? 0 : Math.max(0, noteStartX - curX);
              const need = Math.min(minW, Math.max(minW * NOTE_SQUEEZE, events * MIN_PX_PER_EVENT)) + midSystemLead + 14 + 10;
              const prev = measuredMinWidthRef.current.get(measure) || 0;
              if (Math.abs(need - prev) > 2) {
                measuredMinWidthRef.current.set(measure, need);
                needsRelayoutRef.current = true;
              }
            }
          } catch { /* measuring is best effort */ }
          formatter.format(voices, availableVoiceWidth);

          try {
            if (rightTickables.length > 0) {
              voices[0].draw(vexCtx, treble);
            }
            if (leftTickables.length > 0) {
              const lhVoice = rightTickables.length > 0 ? voices[1] : voices[0];
              lhVoice.draw(vexCtx, isDrum ? treble : (bass as Stave));
            }
          } catch (err) {
            console.warn('Error drawing stave voices in measure', globalIndex, err);
          }

          try {
            rightBeams.forEach(b => b.setContext(vexCtx).draw());
            leftBeams.forEach(b => b.setContext(vexCtx).draw());
            rhTupletObjs.forEach(t => t.setContext(vexCtx).draw());
            lhTupletObjs.forEach(t => t.setContext(vexCtx).draw());
          } catch (err) {
            console.warn('Error drawing beams/tuplets in measure', globalIndex, err);
          }

          // Fingering numbers. Placed from where the stems and beams really are, so they never sit on a
          // beam: above the stem tip (stem up) or above the highest notehead (stem down). In a chord the
          // numbers are stacked in pitch order, never on top of each other.
          // Articulations read from the performance (staccato dot, accent), shown with the dynamics:
          // centred on the notehead, on the side away from the stem.
          if (showDynamics && !isDrum) {
            const drawArticulations = (notesArr: StaveNote[], infoMap: Map<string, VexFlowNoteInfo>) => {
              notesArr.forEach(sn => {
                if (sn.isRest()) return;
                const info = infoMap.get(sn.getAttribute('id'));
                if (!info || !info.articulations || info.articulations.length === 0) return;
                const ys = sn.getYs();
                if (!ys || ys.length === 0) return;
                const glyphW = typeof (sn as any).getGlyphWidth === 'function' ? (sn as any).getGlyphWidth() : 11;
                const cx = (typeof sn.getNoteHeadBeginX === 'function' ? sn.getNoteHeadBeginX() : sn.getAbsoluteX()) + glyphW / 2;
                const up = sn.getStemDirection() === StaveNote.STEM_UP;
                const dirY = up ? 1 : -1; // away from the stem: below when the stem is up
                let y = (up ? Math.max(...ys) : Math.min(...ys)) + dirY * 10;
                vexCtx.save();
                vexCtx.setFillStyle(notationColor);
                vexCtx.setStrokeStyle(notationColor);
                // the dot nearest the notehead, the accent outside it
                const order = [...info.articulations].sort((a, b) => (a === 'a.' ? -1 : 0) - (b === 'a.' ? -1 : 0));
                order.forEach(code => {
                  if (code === 'a.') {
                    vexCtx.beginPath();
                    vexCtx.arc(cx, y, 1.9, 0, Math.PI * 2, false);
                    vexCtx.fill();
                    y += dirY * 7;
                  } else if (code === 'a>') {
                    const yy = y + dirY * 2;
                    vexCtx.beginPath();
                    vexCtx.setLineWidth(1.4);
                    vexCtx.moveTo(cx - 5, yy - 3);
                    vexCtx.lineTo(cx + 5, yy);
                    vexCtx.lineTo(cx - 5, yy + 3);
                    vexCtx.stroke();
                    y += dirY * 10;
                  }
                });
                vexCtx.restore();
              });
            };
            try {
              drawArticulations(rightStaveNotes, rightInfoMap);
              drawArticulations(leftStaveNotes, leftInfoMap);
            } catch (err) {
              console.warn('Error drawing articulations in measure', globalIndex, err);
            }
          }

          if ((noteLabelType === 'fingering' || noteLabelType === 'noteName') && !isDrum) {
            const showNames = noteLabelType === 'noteName';
            const FINGER_FONT_PX = 11;
            const FINGER_LINE_PX = 13;
            const tupletNoteIds = new Set<string>();
            [...rightTuplets.map(g => ({ g, arr: rightStaveNotes })), ...leftTuplets.map(g => ({ g, arr: leftStaveNotes }))]
              .forEach(({ g, arr }) => g.indices.forEach(idx => { const sn = arr[idx]; if (sn) tupletNoteIds.add(sn.getAttribute('id')); }));
            // labels already drawn in this measure, so neighbouring numbers never sit on each other
            const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
            // the tuplet numbers drawn above count as taken too
            [...rhTupletObjs, ...lhTupletObjs].forEach((tp: any) => {
              if (typeof tp.x_pos !== 'number' || typeof tp.y_pos !== 'number') return;
              const tcx = tp.x_pos + (tp.width || 0) / 2;
              placed.push({ x0: tcx - 9, x1: tcx + 9, y0: tp.y_pos - 11, y1: tp.y_pos + 9 });
            });
            const drawFingering = (notesArr: StaveNote[], infoMap: Map<string, VexFlowNoteInfo>) => {
              notesArr.forEach(sn => {
                if (sn.isRest()) return;
                const info = infoMap.get(sn.getAttribute('id'));
                if (!info) return;
                // rests carry no fingering or note name, however they were built
                if (info.midiValue < 0 || String(info.vexNote.duration).endsWith('r') || (sn.getDuration && String(sn.getDuration()).includes('r')) || (info.vexNote.keys || []).some((k: string) => /^r/i.test(k))) return;
                const labels: (string | null)[] = showNames
                  ? (info.vexNote.keys || []).map((k, idx) => getNoteNameForDisplay(k, idx, info, activeMeasureKey))
                  : (info.fingering || []).map(f => (f && f > 0 ? String(f) : null));
                // the second half of a tied note is the same note: no second number / name
                if (info.isTieEnd) labels.forEach((_, i) => { if (info.isTieEnd![i]) labels[i] = null; });
                if (labels.length === 0 || labels.every(l => !l)) return;
                const ys = sn.getYs();
                if (!ys || ys.length === 0) return;
                const glyphW = typeof (sn as any).getGlyphWidth === 'function' ? (sn as any).getGlyphWidth() : 11;
                const cx = (typeof sn.getNoteHeadBeginX === 'function' ? sn.getNoteHeadBeginX() : sn.getAbsoluteX()) + glyphW / 2;
                let baseY = Math.min(...ys) - 9; // just above the highest notehead
                if (showDynamics && info.articulations && info.articulations.length > 0 && sn.getStemDirection() !== StaveNote.STEM_UP) {
                  baseY -= 9 * info.articulations.length; // above the staccato dot / accent
                }
                if (sn.hasStem && sn.hasStem() && sn.getStemDirection() === StaveNote.STEM_UP) {
                  const ext = sn.getStem().getExtents();
                  baseY = Math.min(baseY, Math.min(ext.topY, ext.baseY) - 5); // above the stem tip (and the beam that sits on it)
                }
                if (tupletNoteIds.has(sn.getAttribute('id'))) baseY -= 12; // keep clear of the tuplet number
                // Lowest pitch nearest the note, then upwards.
                const order = ys.map((y, i) => ({ y, label: labels[i] })).sort((a, b) => b.y - a.y);
                let y = baseY;
                order.forEach(({ label }) => {
                  if (!label) return;
                  vexCtx.save();
                  vexCtx.setFont('Arial', FINGER_FONT_PX, 'bold');
                  vexCtx.setFillStyle(notationColor);
                  const w = vexCtx.measureText(label).width;
                  const hits = (yy: number) =>
                    placed.some(p => cx - w / 2 - 1 < p.x1 && cx + w / 2 + 1 > p.x0 && yy - FINGER_FONT_PX < p.y1 && yy + 1 > p.y0);
                  for (let k = 0; k < 4 && hits(y); k++) y -= FINGER_LINE_PX;
                  vexCtx.fillText(label, cx - w / 2, y);
                  vexCtx.restore();
                  placed.push({ x0: cx - w / 2 - 1, x1: cx + w / 2 + 1, y0: y - FINGER_FONT_PX, y1: y + 1 });
                  y -= FINGER_LINE_PX;
                });
              });
            };
            try {
              drawFingering(rightStaveNotes, rightInfoMap);
              drawFingering(leftStaveNotes, leftInfoMap);
            } catch (err) {
              console.warn('Error drawing fingering in measure', globalIndex, err);
            }
          }
        }

        // Capture notehead positions directly using exact VexFlow notehead stave line coordinates!
        // sn.getNoteHeadBeginX() provides the horizontal origin of the notehead.
        // glyphW / 2 centers the highlight directly on the notehead ellipse.
        // sn.getYs()[hi] provides the exact center Y coordinate of that notehead on the stave!
        const capture = (notesArr: StaveNote[], map: Map<string, VexFlowNoteInfo>) => {
          notesArr.forEach(sn => {
            if (sn.isRest()) return;
            const info = map.get(sn.getAttribute('id'));
            if (!info) return;

            const beginX = typeof sn.getNoteHeadBeginX === 'function' ? sn.getNoteHeadBeginX() : sn.getAbsoluteX();
            const glyphW = typeof (sn as any).getGlyphWidth === 'function' ? (sn as any).getGlyphWidth() : 11;
            const noteYs = typeof sn.getYs === 'function' ? sn.getYs() : [];

            sn.noteHeads.forEach((nh, hi) => {
              const isDisplaced = typeof (nh as any).isDisplaced === 'function'
                ? (nh as any).isDisplaced()
                : Boolean((nh as any).displaced);
              const shift = isDisplaced ? (sn.getStemDirection() === -1 ? -glyphW : glyphW) : 0;
              const headCenterX = beginX + glyphW / 2 + shift;
              const headCenterY = noteYs[hi] !== undefined
                ? noteYs[hi]
                : (typeof nh.getY === 'function' ? nh.getY() : TOP_STAVE_Y + 20);

              const w = 12;
              const h = 10;
              let x = headCenterX - w / 2;
              let y = headCenterY - h / 2;
              // Prefer where the notehead was really drawn, so the highlight can never drift off it
              // (stem/beam/chord displacement, re-spacing after the first pass, ...).
              try {
                const el = typeof (nh as any).getSVGElement === 'function' ? (nh as any).getSVGElement() as SVGGraphicsElement | undefined : undefined;
                if (el && typeof el.getBBox === 'function') {
                  const bb = el.getBBox();
                  if (bb && bb.width > 2 && bb.height > 2 && bb.width < 30 && bb.height < 30) {
                    const bx = bb.x + bb.width / 2;
                    const by = bb.y + bb.height / 2;
                    if (Math.abs(bx - headCenterX) < 25 && Math.abs(by - headCenterY) < 40) {
                      x = bx - w / 2;
                      y = by - h / 2;
                    }
                  }
                }
              } catch { /* fall back to the computed position */ }

              const posData: NotePosInfo = {
                x,
                y,
                w,
                h,
                systemIndex: sysIdx,
                measureIndex: globalIndex,
                timeMs: info.timeMs || measure.startTimeMs,
              };

              const addPos = (key: string, pos: NotePosInfo) => {
                if (!newPositions.has(key)) {
                  newPositions.set(key, pos);
                }
                let list = newPositionsByNoteId.get(key);
                if (!list) {
                  list = [];
                  newPositionsByNoteId.set(key, list);
                }
                if (!list.some(p => Math.abs(p.x - pos.x) < 1 && Math.abs(p.y - pos.y) < 1 && p.systemIndex === pos.systemIndex)) {
                  list.push(pos);
                }
              };

              if (info.fragmentMapping) {
                const m = info.fragmentMapping.find(xm => xm.keyIndex === hi);
                if (m) {
                  addPos(m.fragmentId, posData);
                  const raw = m.fragmentId.replace(/-\d+$/, '');
                  if (raw) addPos(raw, posData);
                }
              }

              if (info.originalNotes && info.originalNotes[hi]) {
                const on = info.originalNotes[hi];
                if (on.noteId) addPos(on.noteId, posData);
                if (on.originalNoteId) addPos(on.originalNoteId, posData);
                if (on.fragmentId) addPos(on.fragmentId, posData);
              }

              addPos(`${info.vexNoteId}-${hi}`, posData);
            });
          });
        };

        capture(rightStaveNotes, rightInfoMap);
        capture(leftStaveNotes, leftInfoMap);

        systemMeasureNotes.push({
          measureIndex: globalIndex,
          rightNotes: rightStaveNotes,
          rightInfoMap: rightInfoMap,
          leftNotes: leftStaveNotes,
          leftInfoMap: leftInfoMap,
        });
      });

      // Draw ties for this system
      const drawTiesForHand = (hand: 'right' | 'left') => {
        if (effectiveShowOnlyMajorNotes) return;
        systemMeasureNotes.forEach((mNotes, mIdx) => {
          const staveNotes = hand === 'right' ? mNotes.rightNotes : mNotes.leftNotes;
          const infoMap = hand === 'right' ? mNotes.rightInfoMap : mNotes.leftInfoMap;

          // Helper to match tie indices pitch-to-pitch (same note to same note)
          const getMatchedTieIndices = (info1: VexFlowNoteInfo, info2: VexFlowNoteInfo) => {
            const firstIdxs: number[] = [];
            const lastIdxs: number[] = [];
            const usedLast = new Set<number>();

            const k1 = info1.vexNote?.keys || [];
            const k2 = info2.vexNote?.keys || [];

            for (let idx1 = 0; idx1 < k1.length; idx1++) {
              if (!info1.isTieStart || !info1.isTieStart[idx1]) continue;

              const orig1 = info1.originalNotes && info1.originalNotes[idx1];
              const origId1 = orig1 ? orig1.originalNoteId : (info1.originalNoteIds && info1.originalNoteIds[idx1]);
              const midi1 = orig1 ? orig1.midi : info1.midiValue;
              const keyStr1 = k1[idx1].toLowerCase();

              let matchedIdx2 = -1;

              for (let idx2 = 0; idx2 < k2.length; idx2++) {
                if (usedLast.has(idx2)) continue;
                if (!info2.isTieEnd || !info2.isTieEnd[idx2]) continue;

                const orig2 = info2.originalNotes && info2.originalNotes[idx2];
                const origId2 = orig2 ? orig2.originalNoteId : (info2.originalNoteIds && info2.originalNoteIds[idx2]);
                const midi2 = orig2 ? orig2.midi : info2.midiValue;
                const keyStr2 = k2[idx2].toLowerCase();

                // Match condition: priority 1 = same originalNoteId, priority 2 = same midi, priority 3 = same key string
                if (origId1 && origId2 && origId1 === origId2) {
                  matchedIdx2 = idx2;
                  break;
                }
                if (midi1 !== undefined && midi2 !== undefined && midi1 === midi2) {
                  matchedIdx2 = idx2;
                  break;
                }
                if (keyStr1 === keyStr2) {
                  matchedIdx2 = idx2;
                  break;
                }
              }

              if (matchedIdx2 !== -1) {
                firstIdxs.push(idx1);
                lastIdxs.push(matchedIdx2);
                usedLast.add(matchedIdx2);
              }
            }

            return { firstIndices: firstIdxs, lastIndices: lastIdxs };
          };

          // 1. Intra-measure ties
          for (let k = 0; k < staveNotes.length - 1; k++) {
            const sn1 = staveNotes[k];
            const sn2 = staveNotes[k + 1];
            const i1 = infoMap.get(sn1.getAttribute('id'));
            const i2 = infoMap.get(sn2.getAttribute('id'));
            if (i1 && i2 && i1.isTieStart && i1.isTieStart.some(Boolean) && i2.isTieEnd && i2.isTieEnd.some(Boolean)) {
              const { firstIndices, lastIndices } = getMatchedTieIndices(i1, i2);
              if (firstIndices.length > 0) {
                try {
                  const tie = new StaveTie({
                    first_note: sn1,
                    last_note: sn2,
                    first_indices: firstIndices,
                    last_indices: lastIndices,
                  });
                  tie.setContext(vexCtx).draw();
                } catch (e) {
                  console.warn('Could not draw intra-measure tie:', e);
                }
              }
            }
          }

          // 2. Inter-measure ties within the same system
          if (mIdx < systemMeasureNotes.length - 1) {
            const nextMNotes = systemMeasureNotes[mIdx + 1];
            const nextStaveNotes = hand === 'right' ? nextMNotes.rightNotes : nextMNotes.leftNotes;
            const nextInfoMap = hand === 'right' ? nextMNotes.rightInfoMap : nextMNotes.leftInfoMap;

            staveNotes.forEach(sn1 => {
              const i1 = infoMap.get(sn1.getAttribute('id'));
              if (!i1 || !i1.isTieStart || !i1.isTieStart.some(Boolean)) return;

              const sn2 = nextStaveNotes.find(candidate => {
                const i2 = nextInfoMap.get(candidate.getAttribute('id'));
                if (!i2 || !i2.isTieEnd || !i2.isTieEnd.some(Boolean)) return false;
                const { firstIndices } = getMatchedTieIndices(i1, i2);
                return firstIndices.length > 0;
              });

              if (sn2) {
                const i2 = nextInfoMap.get(sn2.getAttribute('id'))!;
                const { firstIndices, lastIndices } = getMatchedTieIndices(i1, i2);
                if (firstIndices.length > 0) {
                  try {
                    const tie = new StaveTie({
                      first_note: sn1,
                      last_note: sn2,
                      first_indices: firstIndices,
                      last_indices: lastIndices,
                    });
                    tie.setContext(vexCtx).draw();
                  } catch (e) {
                    console.warn('Could not draw inter-measure tie:', e);
                  }
                }
              }
            });
          }

          // 3. Cross-system ties (system boundary)
          if (mIdx === systemMeasureNotes.length - 1 && sysIdx < systems.length - 1) {
            staveNotes.forEach(sn1 => {
              const i1 = infoMap.get(sn1.getAttribute('id'));
              if (i1 && i1.isTieStart && i1.isTieStart.some(Boolean)) {
                const firstIndices = i1.isTieStart.map((v, idx) => v ? idx : -1).filter(idx => idx !== -1);
                if (firstIndices.length > 0) {
                  try {
                    // (a tie running off the end of the line: VexFlow needs as many end indices as start ones)
                    const tie = new StaveTie({
                      first_note: sn1,
                      first_indices: firstIndices,
                      last_indices: firstIndices,
                    });
                    tie.setContext(vexCtx).draw();
                  } catch (e) {
                    console.warn('Could not draw tie-out at system end:', e);
                  }
                }
              }
            });
          }

          if (mIdx === 0 && sysIdx > 0) {
            staveNotes.forEach(sn2 => {
              const i2 = infoMap.get(sn2.getAttribute('id'));
              if (i2 && i2.isTieEnd && i2.isTieEnd.some(Boolean)) {
                const lastIndices = i2.isTieEnd.map((v, idx) => v ? idx : -1).filter(idx => idx !== -1);
                if (lastIndices.length > 0) {
                  try {
                    const tie = new StaveTie({
                      last_note: sn2,
                      first_indices: lastIndices,
                      last_indices: lastIndices,
                    });
                    tie.setContext(vexCtx).draw();
                  } catch (e) {
                    console.warn('Could not draw tie-in at system start:', e);
                  }
                }
              }
            });
          }
        });
      };

      drawTiesForHand('right');
      if (!isDrum) drawTiesForHand('left');
    });

    setNotePositions(newPositions);
    setNotePositionsByNoteId(newPositionsByNoteId);
    setRenderedLayoutId(prev => prev + 1);
    if (needsRelayoutRef.current) {
      needsRelayoutRef.current = false;
      // Measuring settles after a pass or two; the cap only protects against a measure whose
      // reported width keeps shifting between passes.
      if (relayoutPassesRef.current < 4) {
        relayoutPassesRef.current += 1;
        setRelayoutTick(t => t + 1);
      }
    } else {
      relayoutPassesRef.current = 0;
    }
  }, [vexFlowData, systems, width, height, instrumentMode, resolutionScale, noteLabelType, notationColor, sheetMusicZoom, showDynamics]);

  // Precompute O(1) mapping from measureIndex to system & systemMeasure layout
  const measureToSystemMap = useMemo(() => {
    const map = new Map<number, { system: SystemLayout; systemMeasure: any }>();
    systems.forEach(system => {
      system.measures.forEach(sm => {
        map.set(sm.globalIndex, { system, systemMeasure: sm });
      });
    });
    return map;
  }, [systems]);

  // Find currently active measure and system based on currentTimeMs using O(log N) binary search
  const activeMeasureInfo = useMemo(() => {
    if (!vexFlowData || vexFlowData.measures.length === 0) return null;
    const measures = vexFlowData.measures;
    let low = 0;
    let high = measures.length - 1;
    let mIdx = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const m = measures[mid];
      if (currentTimeMs < m.startTimeMs) {
        high = mid - 1;
      } else if (currentTimeMs >= m.endTimeMs) {
        low = mid + 1;
      } else {
        mIdx = mid;
        break;
      }
    }
    if (mIdx === -1) {
      if (currentTimeMs >= (measures[measures.length - 1]?.endTimeMs || 0)) {
        mIdx = measures.length - 1;
      } else {
        mIdx = 0;
      }
    }

    const measure = measures[mIdx];
    const sysInfo = measureToSystemMap.get(mIdx);

    return {
      measureIndex: mIdx,
      measure,
      system: sysInfo?.system,
      systemMeasure: sysInfo?.systemMeasure,
    };
  }, [vexFlowData, measureToSystemMap, currentTimeMs]);

  // Traditional Sheet Music Dynamic Markings (p, mp, mf, f, ff, etc.) per Beat:
  // Dynamically tracked per beat whenever dynamic changes (cukup per BEAT saja agar tidak lag)!
  const dynamicEvents = useMemo(() => {
    const sourceNotes = notes && notes.length > 0 ? notes : (vexFlowData?.fragments || []);
    if (!sourceNotes || sourceNotes.length === 0) return [];
    const notesWithVelocity: { timeMs: number; velocity: number; noteId: string }[] = [];

    sourceNotes.forEach(on => {
      if (on.velocity !== undefined && on.velocity !== null && on.velocity > 0) {
        notesWithVelocity.push({
          timeMs: on.timeMs,
          velocity: on.velocity,
          noteId: (on as any).noteId || (on as any).fragmentId || '',
        });
      }
    });

    notesWithVelocity.sort((a, b) => a.timeMs - b.timeMs);

    // A performance's velocities change from note to note (accents, voicing). The marking
    // follows the general level instead: the average velocity over about two seconds, and a
    // new level is only marked when it lasts (short swells do not get their own marking).
    const SMOOTH_MS = 1000;
    const MIN_RUN_MS = 1800;
    const n = notesWithVelocity.length;
    const level: string[] = new Array(n);
    let lo = 0;
    let hi = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const t = notesWithVelocity[i].timeMs;
      while (hi < n && notesWithVelocity[hi].timeMs <= t + SMOOTH_MS) sum += notesWithVelocity[hi++].velocity;
      while (notesWithVelocity[lo].timeMs < t - SMOOTH_MS) sum -= notesWithVelocity[lo++].velocity;
      level[i] = getDynamicFromVelocity(sum / Math.max(1, hi - lo));
    }
    // runs of one level; a run too short to matter joins the one before it
    const runs: { start: number; end: number; mark: string }[] = [];
    for (let i = 0; i < n; i++) {
      const last = runs[runs.length - 1];
      if (last && last.mark === level[i]) last.end = i;
      else runs.push({ start: i, end: i, mark: level[i] });
    }
    const events: { timeMs: number; dynamicMark: string; noteId: string }[] = [];
    let current = '';
    runs.forEach((r, k) => {
      const until = k + 1 < runs.length ? notesWithVelocity[runs[k + 1].start].timeMs : Infinity;
      const length = until - notesWithVelocity[r.start].timeMs;
      if (r.mark === current) return;
      if (current && length < MIN_RUN_MS) return;
      const item = notesWithVelocity[r.start];
      events.push({ timeMs: item.timeMs, dynamicMark: r.mark, noteId: item.noteId });
      current = r.mark;
    });

    return events;
  }, [notes, vexFlowData, initialTempoBpm]);

  // Crescendo / diminuendo hairpins: where the general level climbs (or falls) steadily into the
  // next dynamic marking, a wedge runs from where the climb starts to that marking.
  const hairpinEvents = useMemo(() => {
    const out: { startMs: number; endMs: number; type: 'cresc' | 'dim' }[] = [];
    if (dynamicEvents.length < 2) return out;
    const pts = (notes || []).filter(n => n.velocity > 0).map(n => ({ t: n.timeMs, v: n.velocity })).sort((a, b) => a.t - b.t);
    const n = pts.length;
    if (!n) return out;
    const sm: number[] = new Array(n);
    let lo = 0, hi = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      while (hi < n && pts[hi].t <= pts[i].t + 1000) sum += pts[hi++].v;
      while (pts[lo].t < pts[i].t - 1000) sum -= pts[lo++].v;
      sm[i] = sum / Math.max(1, hi - lo);
    }
    const ORDER: Record<string, number> = { ppp: 0, pp: 1, p: 2, mp: 3, mf: 4, f: 5, ff: 6, fff: 7 };
    for (let k = 1; k < dynamicEvents.length; k++) {
      const a = dynamicEvents[k - 1];
      const b = dynamicEvents[k];
      const dir = Math.sign((ORDER[b.dynamicMark] ?? 0) - (ORDER[a.dynamicMark] ?? 0));
      if (!dir) continue;
      // the last point before the new marking, then back while the level keeps moving that way
      let j = -1;
      for (let i = 0; i < n && pts[i].t <= b.timeMs; i++) j = i;
      if (j < 0) continue;
      let start = j;
      while (start - 1 >= 0 && pts[start - 1].t >= a.timeMs && (dir > 0 ? sm[start - 1] <= sm[start] + 0.004 : sm[start - 1] >= sm[start] - 0.004)) start--;
      // a real, steady change, written over at most a few seconds before the new marking
      const from = Math.max(pts[start].t, a.timeMs + 300, b.timeMs - 5000);
      let fromIdx = start;
      while (fromIdx < j && pts[fromIdx].t < from) fromIdx++;
      const change = dir * (sm[j] - sm[fromIdx]);
      if (b.timeMs - from >= 1000 && change >= 0.05) out.push({ startMs: from, endMs: b.timeMs - 60, type: dir > 0 ? 'cresc' : 'dim' });
    }
    return out;
  }, [notes, dynamicEvents]);

  // Tempo Events per Beat:
  // Tracked at exact beat / timeMs across the score whenever tempo changes (cukup per BEAT saja)!
  const effectiveTempoEvents = useMemo(() => {
    const events: { timeMs: number; bpm: number }[] = [];
    const sorted = [...(tempoEvents || [])].sort((a, b) => a.timeMs - b.timeMs);
    let lastBpm = -1;
    let lastTimeMs = -Infinity;

    const startBpm = Math.round((initialTempoBpm || 120) * playbackTempoMultiplier);
    if (sorted.length === 0 || sorted[0].timeMs > 0) {
      events.push({ timeMs: 0, bpm: startBpm });
      lastBpm = startBpm;
      lastTimeMs = 0;
    }

    // A recorded performance changes tempo all the time (rubato, a held fermata shows up as a
    // very slow tempo for a moment). Only a tempo that holds for a while is marked, and only
    // when it differs noticeably from the last one marked.
    const MIN_HOLD_MS = 2000;
    for (let k = 0; k < sorted.length; k++) {
      const te = sorted[k];
      const effectiveBpm = Math.round(te.bpm * playbackTempoMultiplier);
      const holds = (k + 1 < sorted.length ? sorted[k + 1].timeMs : Infinity) - te.timeMs;
      if (holds < MIN_HOLD_MS) continue;
      if (lastBpm > 0 && Math.abs(effectiveBpm - lastBpm) < Math.max(4, lastBpm * 0.06)) continue;
      events.push({ timeMs: te.timeMs, bpm: effectiveBpm });
      lastBpm = effectiveBpm;
      lastTimeMs = te.timeMs;
    }

    return events;
  }, [tempoEvents, initialTempoBpm, playbackTempoMultiplier]);

  // Precompute tempo markings and dynamic markings per system layout ONCE
  // so rendering frames at 60-120fps does zero linear searches over notePositions!
  // Pedal-down spans: from each "down" to the next "up" (or to the end of the piece).
  const pedalSegments = useMemo(() => {
    const segs: { startMs: number; endMs: number }[] = [];
    let open: number | null = null;
    [...pedalEvents].sort((a, b) => a.timeMs - b.timeMs).forEach(e => {
      if (e.down && open === null) open = e.timeMs;
      else if (!e.down && open !== null) { segs.push({ startMs: open, endMs: e.timeMs }); open = null; }
    });
    if (open !== null) segs.push({ startMs: open, endMs: Infinity });
    return segs;
  }, [pedalEvents]);

  const systemOverlayData = useMemo(() => {
    const tempoBySystem = new Map<number, Array<{ key: string; textX: number; bpm: number }>>();
    const dynamicsBySystem = new Map<number, Array<{ key: string; textX: number; textY: number; mark: string }>>();
    const pedalsBySystem = new Map<number, PedalMark[]>();
    const hairpinsBySystem = new Map<number, HairpinMark[]>();
    const chordsBySystem = new Map<number, ChordMark[]>();
    const octavesBySystem = new Map<number, Array<{
      key: string;
      type: '8va' | '15ma' | '8vb' | '15mb';
      startX: number;
      endX: number;
      textY: number;
      lineY: number;
      hookY: number;
    }>>();
    const isDrum = instrumentMode === 'drum';
    const textY = isDrum ? (TOP_STAVE_Y + 68) : (TOP_STAVE_Y + 88);

    systems.forEach((system, sysIdx) => {
      const systemFirstMeasure = system.measures[0]?.measure;
      const systemLastMeasure = system.measures[system.measures.length - 1]?.measure;
      const systemStartTime = systemFirstMeasure ? systemFirstMeasure.startTimeMs : 0;
      const systemEndTime = systemLastMeasure ? systemLastMeasure.endTimeMs : Infinity;

      // Tempo
      const tItems: Array<{ key: string; textX: number; bpm: number }> = [];
      let lastTempoX = -999;
      effectiveTempoEvents
        .filter(te => (sysIdx === 0 && te.timeMs < systemStartTime) || (te.timeMs >= systemStartTime && te.timeMs < systemEndTime))
        .forEach((te, idx) => {
          let targetX: number | null = null;
          for (const [_, pos] of notePositions) {
            if (pos.systemIndex === sysIdx && Math.abs(pos.timeMs - te.timeMs) < 25) {
              targetX = pos.x;
              break;
            }
          }
          const mLayout = system.measures.find(m => te.timeMs >= m.measure.startTimeMs && te.timeMs < m.measure.endTimeMs) || system.measures[0];
          if (targetX === null && mLayout) {
            const mStartX = mLayout.x + (mLayout.isFirstInSystem ? mLayout.noteStartX : 0);
            const mWidth = mLayout.width - (mLayout.isFirstInSystem ? mLayout.noteStartX : 0);
            const mDuration = Math.max(1, mLayout.measure.endTimeMs - mLayout.measure.startTimeMs);
            const progress = Math.max(0, Math.min(1, (te.timeMs - mLayout.measure.startTimeMs) / mDuration));
            targetX = mStartX + progress * Math.max(10, mWidth - 16);
          }
          const textX = Math.max(mLayout ? mLayout.x + 4 : 4, targetX ?? 20);
          // Dedup tempo labels horizontally (min 65px distance) to prevent overlapping text
          if (textX - lastTempoX >= 65) {
            tItems.push({ key: `tempo-${sysIdx}-${idx}-${te.timeMs}`, textX, bpm: te.bpm });
            lastTempoX = textX;
          }
        });
      tempoBySystem.set(sysIdx, tItems);

      // Dynamics
      const dItems: Array<{ key: string; textX: number; textY: number; mark: string }> = [];
      if (showDynamics) {
        dynamicEvents
          .filter(de => (sysIdx === 0 && de.timeMs < systemStartTime) || (de.timeMs >= systemStartTime && de.timeMs < systemEndTime))
          .forEach((de, idx) => {
            let targetX: number | null = null;
            const pos = notePositions.get(de.noteId) || notePositions.get(`${de.noteId}-0`);
            if (pos && pos.systemIndex === sysIdx) {
              targetX = pos.x;
            } else {
              for (const [_, p] of notePositions) {
                if (p.systemIndex === sysIdx && Math.abs(p.timeMs - de.timeMs) < 25) {
                  targetX = p.x;
                  break;
                }
              }
            }
            const mLayout = system.measures.find(m => de.timeMs >= m.measure.startTimeMs && de.timeMs < m.measure.endTimeMs) || system.measures[0];
            if (targetX === null && mLayout) {
              const mStartX = mLayout.x + (mLayout.isFirstInSystem ? mLayout.noteStartX : 0);
              const mWidth = mLayout.width - (mLayout.isFirstInSystem ? mLayout.noteStartX : 0);
              const mDuration = Math.max(1, mLayout.measure.endTimeMs - mLayout.measure.startTimeMs);
              const progress = Math.max(0, Math.min(1, (de.timeMs - mLayout.measure.startTimeMs) / mDuration));
              targetX = mStartX + progress * Math.max(10, mWidth - 16);
            }
            let textX = Math.max(mLayout ? mLayout.x + 4 : 4, targetX ?? 20);
            // never on top of the previous marking
            const prev = dItems[dItems.length - 1];
            if (prev && textX < prev.textX + 34) {
              if (prev.mark === de.dynamicMark) return;
              textX = prev.textX + 34;
            }
            // between the staves, in the middle of the gap the notes leave around it
            // (a VexFlow stave's top line sits 40 below its y; each stave is 40 tall)
            const trebleBottom = TOP_STAVE_Y + 80;
            const bassTop = TOP_STAVE_Y + VERTICAL_STAFF_SPACING + 40;
            const mid = (trebleBottom + bassTop) / 2;
            let lowestTreble = trebleBottom;
            let highestBass = bassTop;
            // (the left hand's fingering numbers / note names stack above its highest note)
            const labelRoom = noteLabelType === 'fingering' || noteLabelType === 'noteName' ? 34 : 8;
            for (const [, p] of notePositions) {
              if (p.systemIndex !== sysIdx || Math.abs(p.x - textX - 8) > 30) continue;
              if (p.y < mid) lowestTreble = Math.max(lowestTreble, p.y + 8);
              else highestBass = Math.min(highestBass, p.y - labelRoom);
            }
            const y = highestBass - lowestTreble >= 18 ? (lowestTreble + highestBass) / 2 : Math.min(trebleBottom + 14, mid);
            dItems.push({ key: `dynamic-${sysIdx}-${idx}-${de.timeMs}`, textX, textY: y, mark: de.dynamicMark });
          });
      }
      dynamicsBySystem.set(sysIdx, dItems);

      // Chord symbols (only where the chord changes), above the treble staff
      const cItems: ChordMark[] = [];
      if (!isDrum && chordSpans.length > 0) {
        let lastLabel: string | null = null;
        let lastX = -1e9;
        // the chord already sounding when the system starts counts as "previous" so it is repeated at the system's first beat
        for (const sp of chordSpans) {
          if (!sp.label || sp.startMs < systemStartTime || sp.startMs >= systemEndTime) continue;
          if (sp.label === lastLabel) continue;
          const mLayout = system.measures.find(m => sp.startMs >= m.measure.startTimeMs && sp.startMs < m.measure.endTimeMs);
          if (!mLayout) continue;
          let x: number | null = null;
          for (const [, p] of notePositions) {
            if (p.systemIndex === sysIdx && Math.abs(p.timeMs - sp.startMs) < 25) { x = p.x - 4; break; }
          }
          if (x === null) {
            const mStartX = mLayout.x + (mLayout.isFirstInSystem ? mLayout.noteStartX : 0);
            const mWidth = mLayout.width - (mLayout.isFirstInSystem ? mLayout.noteStartX : 0);
            const dur = Math.max(1, mLayout.measure.endTimeMs - mLayout.measure.startTimeMs);
            x = mStartX + Math.max(0, Math.min(1, (sp.startMs - mLayout.measure.startTimeMs) / dur)) * Math.max(10, mWidth - 16);
          }
          x = Math.max(mLayout.x + 4, x);
          if (x < lastX + 26 + sp.label.length * 7) continue; // no room: skip, a later change will show
          // just above the treble staff's top line (at TOP_STAVE_Y + 40), like a lead sheet; lifted over
          // any higher note (and its fingering / note name) under the symbol, but under the measure number
          let y = TOP_STAVE_Y + 30;
          const labelRoom = noteLabelType === 'fingering' || noteLabelType === 'noteName' ? 26 : 14;
          for (const [, p] of notePositions) {
            if (p.systemIndex !== sysIdx || p.x < x - 6 || p.x > x + 26 + sp.label.length * 8) continue;
            if (p.y < TOP_STAVE_Y + VERTICAL_STAFF_SPACING / 2) y = Math.min(y, p.y - labelRoom);
          }
          y = Math.max(TOP_STAVE_Y + 10, y);
          cItems.push({ key: `chord-${sysIdx}-${sp.startMs}`, x, y, label: sp.label });
          lastLabel = sp.label;
          lastX = x;
        }
      }
      chordsBySystem.set(sysIdx, cItems);

      // Sustain pedal (piano only, shown together with the dynamics): a bracket from pedal-down to pedal-up.
      const pItems: PedalMark[] = [];
      if (showDynamics && !isDrum && pedalSegments.length > 0) {
        const sysFirst = system.measures[0];
        const sysLast = system.measures[system.measures.length - 1];
        const xAtTime = (t: number): number => {
          const m = system.measures.find(ml => t >= ml.measure.startTimeMs && t < ml.measure.endTimeMs)
            || (t < (sysFirst?.measure.startTimeMs ?? 0) ? sysFirst : sysLast);
          if (!m) return 4;
          const startX = m.x + (m.isFirstInSystem ? m.noteStartX : 0);
          const width = Math.max(10, m.width - (m.isFirstInSystem ? m.noteStartX : 0) - 12);
          const dur = Math.max(1, m.measure.endTimeMs - m.measure.startTimeMs);
          const progress = Math.max(0, Math.min(1, (t - m.measure.startTimeMs) / dur));
          return startX + progress * width;
        };
        pedalSegments.forEach((seg, idx) => {
          if (seg.endMs <= systemStartTime || seg.startMs >= systemEndTime) return;
          const from = Math.max(seg.startMs, systemStartTime);
          const to = Math.min(seg.endMs, systemEndTime);
          const x1 = xAtTime(from);
          const x2 = Math.max(x1 + 12, xAtTime(to));
          // under the bass staff, and under any low notes (ledger lines) along the way
          let lowest = 0;
          for (const [, p] of notePositions) {
            if (p.systemIndex === sysIdx && p.x >= x1 - 12 && p.x <= x2 + 12) lowest = Math.max(lowest, p.y);
          }
          // (+ room for a down stem or a beam under the lowest notehead)
          const y = Math.min(VIRTUAL_SYSTEM_HEIGHT - 6, Math.max(PEDAL_LINE_Y + 6, lowest + 34));
          pItems.push({ key: `pedal-${sysIdx}-${idx}-${seg.startMs}`, x1, x2, y, closed: seg.endMs <= systemEndTime });
        });
      }
      // one height for the whole line (the lowest any of its marks needs), so the pedal line does
      // not jump up and down from one mark to the next
      if (pItems.length > 1) {
        const lineY = Math.max(...pItems.map(p => p.y));
        for (let k = 0; k < pItems.length; k++) pItems[k] = { ...pItems[k], y: lineY };
      }
      // a pedal change (up and straight down again) is one mark, not a "*" on top of "Ped."
      for (let k = 0; k + 1 < pItems.length; k++) {
        if (pItems[k].closed && pItems[k + 1].x1 - pItems[k].x2 < 16) pItems[k] = { ...pItems[k], closed: false };
      }
      pedalsBySystem.set(sysIdx, pItems);

      // Hairpins, between the staves like the dynamics, never through a dynamic marking
      const hItems: HairpinMark[] = [];
      if (showDynamics && !isDrum && hairpinEvents.length > 0) {
        const sysFirst = system.measures[0];
        const sysLast = system.measures[system.measures.length - 1];
        const xAt = (t: number): number => {
          const m = system.measures.find(ml => t >= ml.measure.startTimeMs && t < ml.measure.endTimeMs)
            || (t < (sysFirst?.measure.startTimeMs ?? 0) ? sysFirst : sysLast);
          if (!m) return 4;
          const startX = m.x + (m.isFirstInSystem ? m.noteStartX : 0);
          const w = Math.max(10, m.width - (m.isFirstInSystem ? m.noteStartX : 0) - 12);
          const dur = Math.max(1, m.measure.endTimeMs - m.measure.startTimeMs);
          return startX + Math.max(0, Math.min(1, (t - m.measure.startTimeMs) / dur)) * w;
        };
        const trebleBottom = TOP_STAVE_Y + 80;
        hairpinEvents.forEach((h, idx) => {
          if (h.endMs <= systemStartTime || h.startMs >= systemEndTime) return;
          let x1 = xAt(Math.max(h.startMs, systemStartTime));
          let x2 = xAt(Math.min(h.endMs, systemEndTime));
          for (const d of dItems) {
            if (d.textX <= x1 + 4 && d.textX + 30 > x1) x1 = d.textX + 30; // start after a marking
            if (d.textX >= x1 && d.textX - 6 < x2) x2 = d.textX - 6; // end before the next one
          }
          if (x2 - x1 < 24) return;
          // just under the treble staff and its lowest notes (the left hand's fingering sits lower)
          let lowest = trebleBottom;
          for (const [, p] of notePositions) {
            if (p.systemIndex === sysIdx && p.x >= x1 - 8 && p.x <= x2 + 8 && p.y < trebleBottom + 30) lowest = Math.max(lowest, p.y);
          }
          hItems.push({ key: `hairpin-${sysIdx}-${idx}`, x1, x2, y: lowest + 15, type: h.type });
        });
      }
      hairpinsBySystem.set(sysIdx, hItems);

      // Octaves per Bar (Measure)
      const octItems: Array<{
        key: string;
        type: '8va' | '15ma' | '8vb' | '15mb';
        startX: number;
        endX: number;
        textY: number;
        lineY: number;
        hookY: number;
      }> = [];

      const buildMeasureOctaveSpans = (isRightHand: boolean) => {
        let currentMeasures: SystemMeasureLayout[] = [];
        let currentType: '8va' | '15ma' | '8vb' | '15mb' | undefined = undefined;

        const flushMeasureGroup = () => {
          if (currentMeasures.length === 0 || !currentType) return;
          const firstM = currentMeasures[0];
          const lastM = currentMeasures[currentMeasures.length - 1];
          const sX = Math.max(4, firstM.x + (firstM.isFirstInSystem ? firstM.noteStartX : 8));
          const eX = Math.max(sX + 24, lastM.x + lastM.width - 6);

          if (isRightHand) {
            octItems.push({
              key: `oct-rh-${sysIdx}-bar-${firstM.globalIndex}`,
              type: currentType,
              startX: sX,
              endX: eX,
              textY: TOP_STAVE_Y - 22, // above the measure numbers
              lineY: TOP_STAVE_Y - 26,
              hookY: TOP_STAVE_Y - 12,
            });
          } else {
            octItems.push({
              key: `oct-lh-${sysIdx}-bar-${firstM.globalIndex}`,
              type: currentType,
              startX: sX,
              endX: eX,
              textY: TOP_STAVE_Y + VERTICAL_STAFF_SPACING + 104,
              lineY: TOP_STAVE_Y + VERTICAL_STAFF_SPACING + 100,
              hookY: TOP_STAVE_Y + VERTICAL_STAFF_SPACING + 94,
            });
          }
          currentMeasures = [];
          currentType = undefined;
        };

        system.measures.forEach(mLayout => {
          const shiftType: '8va' | '15ma' | '8vb' | '15mb' | undefined = isRightHand
            ? (mLayout.measure.is15maActiveRH ? '15ma' : mLayout.measure.is8vaActiveRH ? '8va' : undefined)
            : (mLayout.measure.is15mbActiveLH ? '15mb' : mLayout.measure.is8vbActiveLH ? '8vb' : undefined);

          if (shiftType) {
            if (!currentType) {
              currentType = shiftType;
              currentMeasures.push(mLayout);
            } else if (currentType === shiftType) {
              currentMeasures.push(mLayout);
            } else {
              flushMeasureGroup();
              currentType = shiftType;
              currentMeasures.push(mLayout);
            }
          } else {
            flushMeasureGroup();
          }
        });
        flushMeasureGroup();
      };

      if (!isDrum) {
        buildMeasureOctaveSpans(true);
        buildMeasureOctaveSpans(false);
      }
      octavesBySystem.set(sysIdx, octItems);
    });

    return { tempoBySystem, dynamicsBySystem, octavesBySystem, pedalsBySystem, hairpinsBySystem, chordsBySystem };
  }, [systems, effectiveTempoEvents, dynamicEvents, hairpinEvents, notePositions, showDynamics, chordSpans, instrumentMode, pedalSegments, noteLabelType]);

  // Precompute measure anchors for smooth O(1) playhead interpolation without runtime note filtering
  const measureAnchorsByMeasure = useMemo(() => {
    const map = new Map<number, { timeMs: number; x: number }[]>();
    if (!vexFlowData || systems.length === 0) return map;

    const notesByMIdx = new Map<number, NotePosInfo[]>();
    for (const np of notePositions.values()) {
      let list = notesByMIdx.get(np.measureIndex);
      if (!list) {
        list = [];
        notesByMIdx.set(np.measureIndex, list);
      }
      list.push(np);
    }

    systems.forEach(system => {
      system.measures.forEach(sm => {
        const mIdx = sm.globalIndex;
        const measure = vexFlowData.measures[mIdx];
        if (!measure) return;

        const measureStartX = sm.x + (sm.isFirstInSystem ? sm.noteStartX : 15);
        const measureEndX = sm.x + sm.width;

        const mNotes = notesByMIdx.get(mIdx) || [];
        const timeToX = new Map<number, number[]>();
        for (let i = 0; i < mNotes.length; i++) {
          const np = mNotes[i];
          let xs = timeToX.get(np.timeMs);
          if (!xs) {
            xs = [];
            timeToX.set(np.timeMs, xs);
          }
          xs.push(np.x + np.w / 2);
        }

        const anchors: { timeMs: number; x: number }[] = [];
        anchors.push({ timeMs: measure.startTimeMs, x: measureStartX });

        Array.from(timeToX.entries())
          .sort((a, b) => a[0] - b[0])
          .forEach(([t, xs]) => {
            const avgX = xs.reduce((sum, v) => sum + v, 0) / xs.length;
            if (t > measure.startTimeMs && t < measure.endTimeMs) {
              anchors.push({ timeMs: t, x: avgX });
            }
          });

        anchors.push({ timeMs: measure.endTimeMs, x: measureEndX });
        map.set(mIdx, anchors);
      });
    });

    return map;
  }, [vexFlowData, systems, notePositions]);

  // Compute smooth playhead X coordinate within active measure in O(1)
  const playheadHighlightInfo = useMemo(() => {
    if (!activeMeasureInfo || !activeMeasureInfo.system || !activeMeasureInfo.systemMeasure) return null;
    const { system, systemMeasure, measure } = activeMeasureInfo;
    const isDrum = instrumentMode === 'drum';

    // 1. If there are notes currently waiting in activePlaybackNotesInfo, lock playhead directly to that notehead
    if (activePlaybackNotesInfo.size > 0) {
      for (const [noteId, info] of activePlaybackNotesInfo.entries()) {
        if (info.status === 'waiting') {
          const pos = notePositions.get(noteId) || notePositions.get(`${noteId}-0`);
          if (pos && pos.systemIndex === system.systemIndex) {
            return {
              systemIndex: system.systemIndex,
              x: pos.x + pos.w / 2,
              y: TOP_STAVE_Y - 4,
              w: 2,
              h: isDrum ? 86 : (VERTICAL_STAFF_SPACING + 72),
            };
          }
        }
      }
    }

    // 2. Interpolate within precomputed measure note anchors in O(1)
    const measureAnchors = measureAnchorsByMeasure.get(activeMeasureInfo.measureIndex);
    if (!measureAnchors || measureAnchors.length === 0) {
      return {
        systemIndex: system.systemIndex,
        x: systemMeasure.x + 15,
        y: TOP_STAVE_Y - 4,
        w: 2,
        h: isDrum ? 86 : (VERTICAL_STAFF_SPACING + 72),
      };
    }

    let currentX = measureAnchors[0].x;
    if (currentTimeMs <= measureAnchors[0].timeMs) {
      currentX = measureAnchors[0].x;
    } else if (currentTimeMs >= measureAnchors[measureAnchors.length - 1].timeMs) {
      currentX = measureAnchors[measureAnchors.length - 1].x;
    } else {
      for (let i = 1; i < measureAnchors.length; i++) {
        if (measureAnchors[i].timeMs >= currentTimeMs) {
          const prev = measureAnchors[i - 1];
          const next = measureAnchors[i];
          const span = next.timeMs - prev.timeMs;
          const ratio = span > 0 ? (currentTimeMs - prev.timeMs) / span : 0;
          currentX = prev.x + (next.x - prev.x) * ratio;
          break;
        }
      }
    }

    return {
      systemIndex: system.systemIndex,
      x: currentX,
      y: TOP_STAVE_Y - 4,
      w: 2,
      h: isDrum ? 86 : (VERTICAL_STAFF_SPACING + 72),
    };
  }, [activeMeasureInfo, measureAnchorsByMeasure, notePositions, activePlaybackNotesInfo, currentTimeMs, instrumentMode]);

  // Reset to Bar 1 at top when entering in-game or when currentTimeMs === 0
  useEffect(() => {
    if (currentTimeMs === 0 && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
      lastActiveSystemRef.current = -1;
    }
  }, [currentTimeMs]);

  useEffect(() => {
    lastActiveSystemRef.current = -1;
  }, [sheetMusicZoom]);

  useEffect(() => {
    if (renderedLayoutId > 0 && currentTimeMs === 0 && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
      lastActiveSystemRef.current = -1;
    }
  }, [renderedLayoutId, currentTimeMs]);

  const isPlayingPrevRef = useRef(isPlaying);
  useEffect(() => {
    if (isPlaying && !isPlayingPrevRef.current) {
      // Force re-centering on active system when user starts playing
      lastActiveSystemRef.current = -1;
    }
    isPlayingPrevRef.current = isPlaying;
  }, [isPlaying]);

  // Smooth vertical auto-scroll: Keep active system row comfortably in view below the top HUD
  useEffect(() => {
    if (!activeMeasureInfo?.system || !scrollContainerRef.current) return;
    const activeSysIdx = activeMeasureInfo.system.systemIndex;

    if (activeSysIdx !== lastActiveSystemRef.current) {
      lastActiveSystemRef.current = activeSysIdx;

      const container = scrollContainerRef.current;
      if (activeSysIdx === 0) {
        container.scrollTo({
          top: 0,
          behavior: 'auto',
        });
        return;
      }

      const targetEl = systemDivRefs.current[activeSysIdx];
      if (targetEl && container) {
        // Measure element's absolute offset from the top of the container content
        let elementAbsoluteTop = targetEl.offsetTop;
        let parent = targetEl.offsetParent as HTMLElement | null;
        while (parent && parent !== container) {
          elementAbsoluteTop += parent.offsetTop;
          parent = parent.offsetParent as HTMLElement | null;
        }

        const desiredTopOffset = SHEET_TOP_PADDING_PX;
        const targetTop = Math.max(0, Math.round(elementAbsoluteTop - desiredTopOffset));

        // Scrolling down animates like a normal scroll; jumping back up (loop / seek) stays instant.
        const scrollingDown = targetTop > container.scrollTop;
        container.scrollTo({
          top: targetTop,
          behavior: scrollingDown ? 'smooth' : 'auto',
        });
      }
    }
  }, [activeMeasureInfo, isPlaying]);

  const activeHighlightsBySystem = useMemo(() => {
    const map = new Map<number, Array<{ key: string; cx: number; cy: number; color: string; isWaiting: boolean }>>();
    if (activePlaybackNotesInfo.size === 0) return map;

    for (const [noteId, info] of activePlaybackNotesInfo.entries()) {
      // Only a note that was really played lights up: by the computer in auto mode, otherwise by
      // the player pressing it. A note that is merely waiting to be pressed is not highlighted.
      if (info.status !== 'user_played') continue;
      const positions = notePositionsByNoteId.get(noteId)
        || notePositionsByNoteId.get(`${noteId}-0`)
        || (notePositions.get(noteId) ? [notePositions.get(noteId)!] : (notePositions.get(`${noteId}-0`) ? [notePositions.get(`${noteId}-0`)!] : []));
      if (!positions || positions.length === 0) continue;

      const isWaiting = false;
      const highlightColor = isWaiting ? '#f59e0b' : (hitNoteColor || '#10b981');

      for (let pIdx = 0; pIdx < positions.length; pIdx++) {
        const pos = positions[pIdx];
        if (!pos) continue;
        let list = map.get(pos.systemIndex);
        if (!list) {
          list = [];
          map.set(pos.systemIndex, list);
        }
        list.push({
          key: `hit-${noteId}-${pIdx}`,
          cx: pos.x + pos.w / 2,
          cy: pos.y + pos.h / 2,
          color: highlightColor,
          isWaiting,
        });
      }
    }
    return map;
  }, [activePlaybackNotesInfo, notePositionsByNoteId, notePositions, hitNoteColor]);

  // Click on a measure in the sheet music to seek to its start time
  const handleMeasureClick = useCallback((measureStartTimeMs: number) => {
    lastActiveSystemRef.current = -1;
    onSeek(measureStartTimeMs);
  }, [onSeek]);

  return (
    <div
      className="sheet-container relative select-none overflow-hidden"
      style={{
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: backgroundColor || 'transparent',
        color: notationColor,
      }}
    >
      {/* Vertically Scrollable Sheet Music Area */}
      <div
        ref={scrollContainerRef}
        className="w-full h-full overflow-y-auto overflow-x-hidden relative"
        style={{
          paddingTop: `${SHEET_TOP_PADDING_PX}px`,
          paddingBottom: `${Math.max(200, height * 0.5)}px`,
        }}
      >
        <div
          className="mx-auto flex flex-col items-center"
          style={{
            paddingLeft: `${SYSTEM_PADDING_X}px`,
            paddingRight: `${SYSTEM_PADDING_X}px`,
            maxWidth: `${width}px`,
          }}
        >
          {systems.map((system, sysIdx) => {
            const isSystemActive = playheadHighlightInfo?.systemIndex === sysIdx;
            const playhead = isSystemActive ? playheadHighlightInfo : null;
            const octaves = systemOverlayData.octavesBySystem?.get(sysIdx) || EMPTY_OVERLAY_ITEMS;
            const tempos = systemOverlayData.tempoBySystem.get(sysIdx) || EMPTY_OVERLAY_ITEMS;
            const dynamics = systemOverlayData.dynamicsBySystem.get(sysIdx) || EMPTY_OVERLAY_ITEMS;
            const pedals = systemOverlayData.pedalsBySystem.get(sysIdx) || EMPTY_PEDAL_MARKS;
            const hairpins = systemOverlayData.hairpinsBySystem.get(sysIdx) || EMPTY_HAIRPINS;
            const chords = systemOverlayData.chordsBySystem.get(sysIdx) || EMPTY_CHORD_MARKS;
            const highlights = activeHighlightsBySystem.get(sysIdx) || EMPTY_HIGHLIGHTS_ARRAY;

            return (
              <SheetMusicSystemRow
                key={`system-${sysIdx}`}
                system={system}
                sysIdx={sysIdx}
                isDrum={isDrum}
                notationColor={notationColor}
                showDynamics={showDynamics}
                octaves={octaves}
                tempos={tempos}
                dynamics={dynamics}
                pedals={pedals}
                hairpins={hairpins}
                chords={chords}
                playhead={playhead}
                activeHighlights={highlights}
                onMeasureClick={handleMeasureClick}
                setCanvasRef={el => { canvasRefs.current[sysIdx] = el; }}
                setDivRef={el => { systemDivRefs.current[sysIdx] = el; }}
              />
            );
          })}
        </div>
      </div>

      {/* Loading state indicator */}
      {!vexFlowData && notes.length > 0 && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80 z-30">
          <p className="text-slate-300 font-medium animate-pulse">
            Rendering Sheet Music...
          </p>
        </div>
      )}
    </div>
  );
});

export default VexFlowSheetMusicView;
