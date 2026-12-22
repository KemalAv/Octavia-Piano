
import React, { useMemo, useEffect, useRef, useCallback, memo } from 'react';
import { Renderer, Stave, StaveConnector, Glyph, Accidental } from 'vexflow';
import { ActiveMidiNoteInfo, VexFlowRenderData, VexFlowNoteInfo, NoteFragment, NoteLabelType, QwertyLayout, TempoEvent, PedalEvent } from '../types';
import type { ChordSpan } from '../chordDetection';
import { USER_PLAY_COLOR, PLAY_LINE_THICKNESS_PX, VISUAL_NOTE_CAP_MS, QWERTY_MINI_KEYBOARD_MAPPING, MIRP_KEYBOARD_MAPPING, KEY_CODES_TO_DISPLAY } from '../constants';
import { SHARP_KEYS, FLAT_KEYS, NEUTRAL_KEYS, ENHARMONIC_MAP_TO_SHARP, ENHARMONIC_MAP_TO_FLAT, formatKeySignatureForDisplay, getActiveKeySignature, SignatureEvent, darkenHex, getDynamicFromVelocity, getOptimalKeyTranspose } from '../utils';

// --- Constants ---
const HORIZONTAL_PADDING = 30;
const SIDEBAR_WIDTH = 200; // Matched to VexFlowSheetMusicView
const STAFF_LINE_SPACING = 10;
const STEP_HEIGHT = STAFF_LINE_SPACING / 2;
const NOTE_HEAD_WIDTH = 12.5;
const STEM_WIDTH = 1.5;
const STEM_HEIGHT = 31.25;

interface HorizontalNotesViewProps {
  currentTimeMs: number;
  width: number;
  height: number;
  pixelsPerMillisecond: number;
  activePlaybackNotesInfo: Map<string, ActiveMidiNoteInfo>;
  rightHandColor: string;
  leftHandColor: string;
  hitNoteColor: string;
  backgroundColor: string;
  vexFlowData: VexFlowRenderData | null;
  showOnlyMajorNotes: boolean;
  noteLabelType: NoteLabelType;
  activeKeySignature: string;
  initialKeySignature?: string;
  signatureEvents?: SignatureEvent[];
  qwertyLayout?: QwertyLayout;
  qwertyCurrentOctaveShift?: number;
  mirpTranspose?: number;
  isQwertyView?: boolean;
  isMixedHandView?: boolean;
  activeBpmForDisplay?: number;
  majorNoteVisualDurationMs?: number;
  visualDurationByNoteId?: ReadonlyMap<string, number>;
  lowDetailMode?: boolean;
  instrumentMode?: 'piano' | 'drum';
  isPaused?: boolean;
  onSeek?: (timeMs: number) => void;
  resolutionScale?: number;
  showDynamics?: boolean;
  chordSpans?: ChordSpan[];
  pedalEvents?: PedalEvent[];
  tempoEvents?: TempoEvent[];
  playbackTempoMultiplier?: number;
}

// Binary search helper to find the starting fragment index in O(log N) time
const _fragMaxDurCache = new WeakMap<object, { len: number; maxDur: number }>();
function findFragmentStartIndex(
  noteList: NoteFragment[],
  targetMinTimeMs: number
): number {
  const len = noteList.length;
  if (len === 0) return 0;
  let cached = _fragMaxDurCache.get(noteList);
  if (!cached || cached.len !== len) {
    let maxDur = 0;
    for (let i = 0; i < len; i++) {
      const d = noteList[i].durationMs || 0;
      if (d > maxDur) maxDur = d;
    }
    cached = { len, maxDur };
    _fragMaxDurCache.set(noteList, cached);
  }
  const earliestStart = targetMinTimeMs - cached.maxDur;
  let low = 0;
  let high = len - 1;
  let result = 0;

  while (low <= high) {
    const mid = (low + high) >> 1;
    if (noteList[mid].timeMs >= earliestStart) {
      result = mid;
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }
  return result;
}

function getStaffLineForNote(
  midi: number,
  hand: 'right' | 'left',
  pitchClass: string,
  keySignature: string,
  isDrum: boolean,
  vexKeyProps?: { line: number },
  clef?: 'treble' | 'bass'
): number {
  if (isDrum) {
    if ([35, 36].includes(midi)) return 0.5; // Kick/Bass drum: Space below line 1 (d/4)
    if ([41, 43].includes(midi)) return 1.5; // Floor Tom: Space 1 (between line 1 and 2, f/4)
    if ([38, 40, 37, 39].includes(midi)) return 2.5; // Snare Drum: Space 2 (between line 2 and 3, a/4)
    if ([45, 47, 61, 64, 66, 68].includes(midi)) return 3.5; // Tom Drum (Low/Mid Tom): Space 3 (between line 3 and 4, c/5)
    if ([48, 50, 60, 62, 63, 65, 67].includes(midi)) return 4.5; // Tom Drum 2 (High Tom): Space 4 (between line 4 and 5, e/5)
    if ([51, 59, 53].includes(midi)) return 5.0; // Ride Cymbal: Line 5 (top line, f/5)
    if ([42, 46, 54, 56, 58].includes(midi)) return 5.5; // Closed / Open Hi-Hat: Space above line 5 (g/5)
    if (midi === 44) return 0.5; // Pedal Hi-Hat: Space below line 1 (d/4)
    if ([49, 57, 55, 52].includes(midi)) return 6.0; // Open Cymbal / Crash: Ledger line above staff (a/5)
    return 2.5;
  }

  if (vexKeyProps && typeof vexKeyProps.line === 'number') {
    return vexKeyProps.line;
  }

  const octave = Math.floor(midi / 12) - 1;
  const pc = pitchClass.charAt(0).toUpperCase();
  const stepInOctave: { [key: string]: number } = { 'C': 0, 'D': 1, 'E': 2, 'F': 3, 'G': 4, 'A': 5, 'B': 6 };
  const diatonicStep = octave * 7 + (stepInOctave[pc] ?? 0);

  const effectiveClef = clef || (hand === 'right' ? 'treble' : 'bass');
  if (effectiveClef === 'treble') {
    return 1 + (diatonicStep - 30) / 2;
  } else {
    return 1 + (diatonicStep - 18) / 2;
  }
}

interface SidebarSignaturePanelProps {
  vexFlowData: VexFlowRenderData | null;
  currentTimeMs: number;
  height: number;
  activeKeySignature: string;
  timeSignature?: { numerator: number; denominator: number };
  isDrum: boolean;
  backgroundColor: string;
  lowDetailMode?: boolean;
  isQwertyView?: boolean;
  isMixedHandView?: boolean;
  resolutionScale?: number;
}

const SidebarSignaturePanel: React.FC<SidebarSignaturePanelProps> = React.memo(({
  vexFlowData,
  currentTimeMs,
  height,
  activeKeySignature,
  timeSignature,
  isDrum,
  backgroundColor,
  lowDetailMode = false,
  isQwertyView = false,
  isMixedHandView = false,
  resolutionScale = 1.0
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const currentMeasure = useMemo(() => {
    if (!vexFlowData || !vexFlowData.measures || vexFlowData.measures.length === 0) return null;
    const measures = vexFlowData.measures;
    let low = 0;
    let high = measures.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const m = measures[mid];
      if (currentTimeMs < m.startTimeMs) {
        high = mid - 1;
      } else if (currentTimeMs >= m.endTimeMs) {
        low = mid + 1;
      } else {
        return m;
      }
    }
    return measures[0];
  }, [vexFlowData, currentTimeMs]);

  const lastDrawnStateRef = useRef<string>('');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !vexFlowData) return;

    let activeClefRH = currentMeasure?.effectiveClefRH || 'treble';
    let activeClefLH = currentMeasure?.effectiveClefLH || 'bass';
    if (currentMeasure) {
      for (const n of currentMeasure.rightHand) {
        if (n.timeMs !== undefined && n.timeMs <= currentTimeMs && n.vexNote?.clef) {
          activeClefRH = n.vexNote.clef;
        }
      }
      for (const n of currentMeasure.leftHand) {
        if (n.timeMs !== undefined && n.timeMs <= currentTimeMs && n.vexNote?.clef) {
          activeClefLH = n.vexNote.clef;
        }
      }
    }

    const activeKey = currentMeasure?.activeKeySignature || activeKeySignature || 'C';
    const activeTime = currentMeasure?.effectiveTimeSignature || timeSignature;
    const topStaveYOffset = Math.floor(vexFlowData.topStaveYOffset);
    const verticalSpacing = Math.floor(vexFlowData.verticalSpacing);
    const effectiveStaffLineSpacing = (isQwertyView || isMixedHandView) ? 14 : STAFF_LINE_SPACING;
    const dpr = (window.devicePixelRatio || 1) * (resolutionScale || 1.0);

    const stateKey = `${topStaveYOffset}_${verticalSpacing}_${effectiveStaffLineSpacing}_${activeClefRH}_${activeClefLH}_${activeKey}_${activeTime?.numerator}/${activeTime?.denominator}_${height}_${dpr}_${isDrum ? 'd' : 'p'}_${isQwertyView ? 'q' : 's'}`;
    if (lastDrawnStateRef.current === stateKey) {
      return;
    }
    lastDrawnStateRef.current = stateKey;

    const renderer = new Renderer(canvas, Renderer.Backends.CANVAS);
    renderer.resize(SIDEBAR_WIDTH * resolutionScale, height * resolutionScale);
    canvas.style.width = `${SIDEBAR_WIDTH}px`;
    canvas.style.height = `${height}px`;

    const vexCtx = renderer.getContext();
    vexCtx.scale(resolutionScale, resolutionScale);
    (vexCtx as any).setFillStyle = function(style: string) { this.fillStyle = style; };

    if (isDrum || isQwertyView || isMixedHandView) {
      const mainStave = new Stave(0, topStaveYOffset, SIDEBAR_WIDTH - 5, {
        spacing_between_lines_px: effectiveStaffLineSpacing,
        space_above_staff_ln: 0
      });
      mainStave.addClef(isDrum ? 'percussion' : 'treble');
      if (activeTime) {
        mainStave.addTimeSignature(`${activeTime.numerator}/${activeTime.denominator}`);
      }
      if (isQwertyView || isMixedHandView) {
        if (activeKey) mainStave.addKeySignature(activeKey);
      }
      mainStave.setContext(vexCtx).draw();
    } else {
      const treble = new Stave(0, topStaveYOffset, SIDEBAR_WIDTH - 5, {
        spacing_between_lines_px: effectiveStaffLineSpacing,
        space_above_staff_ln: 0
      });
      const bass = new Stave(0, topStaveYOffset + verticalSpacing, SIDEBAR_WIDTH - 5, {
        spacing_between_lines_px: effectiveStaffLineSpacing,
        space_above_staff_ln: 0
      });

      treble.addClef(activeClefRH);
      if (activeKey) treble.addKeySignature(activeKey);
      if (activeTime) treble.addTimeSignature(`${activeTime.numerator}/${activeTime.denominator}`);

      bass.addClef(activeClefLH);
      if (activeKey) bass.addKeySignature(activeKey);
      if (activeTime) bass.addTimeSignature(`${activeTime.numerator}/${activeTime.denominator}`);

      treble.setContext(vexCtx).draw();
      bass.setContext(vexCtx).draw();

      new StaveConnector(treble, bass).setType(StaveConnector.type.BRACE).setContext(vexCtx).draw();
      new StaveConnector(treble, bass).setType(StaveConnector.type.SINGLE_LEFT).setContext(vexCtx).draw();
    }
  }, [vexFlowData, currentMeasure, height, activeKeySignature, timeSignature, isDrum, isQwertyView, isMixedHandView, currentTimeMs, resolutionScale]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute top-0 left-0 z-30 pointer-events-none"
      style={{
        width: SIDEBAR_WIDTH,
        height: height,
        backgroundColor: backgroundColor === 'transparent' ? 'transparent' : backgroundColor,
        borderRight: '1px solid rgba(0,0,0,0.1)',
        boxShadow: backgroundColor === 'transparent' ? 'none' : '4px 0 12px rgba(0,0,0,0.08)'
      }}
    />
  );
});

// Helper to measure signature block width
const getSignatureBlockWidth = (
  clef?: 'treble' | 'bass' | 'percussion',
  key?: string,
  time?: { numerator: number; denominator: number },
  spacing = 10,
  cancelKey?: string,
  clefSize: 'default' | 'small' = 'default'
): number => {
  try {
    const s = new Stave(0, 0, 400, {
      spacing_between_lines_px: spacing,
      space_above_staff_ln: 0
    });
    s.setBegBarType(0);
    s.setEndBarType(0);
    s.options.num_lines = 0;
    s.options.left_bar = false;
    s.options.right_bar = false;
    if (clef && clef !== 'percussion') s.addClef(clef, clefSize);
    if (key) s.addKeySignature(key, cancelKey);
    if (time) s.addTimeSignature(`${time.numerator}/${time.denominator}`);
    return Math.max(clefSize === 'small' ? 20 : 30, Math.round(s.getNoteStartX()));
  } catch (e) {
    return clefSize === 'small' ? 22 : 35;
  }
};

const drawSignatureChange = (
  ctx: CanvasRenderingContext2D,
  x: number,
  staffTopY: number,
  spacing: number,
  clefType?: 'treble' | 'bass' | 'percussion',
  keySignature?: string,
  timeSignature?: { numerator: number; denominator: number },
  cancelKeySignature?: string,
  clefSize: 'default' | 'small' = 'default',
  activeClefForLayout?: 'treble' | 'bass' | 'percussion'
) => {
  // If nothing to draw, return
  if (!clefType && !keySignature && !timeSignature) return;
  if (clefType === 'percussion' && !keySignature && !timeSignature) return;

  ctx.save();
  try {
    const stave = new Stave(x | 0, staffTopY | 0, 400, {
      spacing_between_lines_px: spacing,
      space_above_staff_ln: 0
    });
    stave.setBegBarType(0);
    stave.setEndBarType(0);
    stave.options.num_lines = 0;
    stave.options.left_bar = false;
    stave.options.right_bar = false;

    if (clefType && clefType !== 'percussion') {
      stave.addClef(clefType, clefSize);
    } else if (clefType) {
      stave.setClef(clefType);
    } else if (activeClefForLayout) {
      stave.setClef(activeClefForLayout);
    }
    if (keySignature) {
      stave.addKeySignature(keySignature, cancelKeySignature);
    }
    if (timeSignature) {
      stave.addTimeSignature(`${timeSignature.numerator}/${timeSignature.denominator}`);
    }

    const canvasCtx = ctx as any;
    const originalFill = canvasCtx.fill;
    canvasCtx.fill = function() {
      canvasCtx.strokeStyle = '#ffffff';
      canvasCtx.lineWidth = 3.5;
      canvasCtx.stroke();
      canvasCtx.fillStyle = '#0f172a';
      originalFill.apply(this, arguments);
    };

    const vexCtx: any = {
      clear: () => {},
      setStrokeStyle: (s: string) => { ctx.strokeStyle = s; },
      setFillStyle: (s: string) => { ctx.fillStyle = s; },
      setLineWidth: (w: number) => { ctx.lineWidth = w; },
      beginPath: () => ctx.beginPath(),
      moveTo: (x: number, y: number) => ctx.moveTo(x, y),
      lineTo: (x: number, y: number) => ctx.lineTo(x, y),
      bezierCurveTo: (a: number, b: number, c: number, d: number, e: number, f: number) => ctx.bezierCurveTo(a, b, c, d, e, f),
      quadraticCurveTo: (a: number, b: number, c: number, d: number) => ctx.quadraticCurveTo(a, b, c, d),
      arc: (x: number, y: number, r: number, sa: number, ea: number, ac: boolean) => ctx.arc(x, y, r, sa, ea, ac),
      fill: () => ctx.fill(),
      stroke: () => ctx.stroke(),
      fillRect: (x: number, y: number, w: number, h: number) => ctx.fillRect(x, y, w, h),
      clearRect: (x: number, y: number, w: number, h: number) => ctx.clearRect(x, y, w, h),
      save: () => ctx.save(),
      restore: () => ctx.restore(),
      fillText: (t: string, x: number, y: number) => ctx.fillText(t, x, y),
      measureText: (t: string) => ctx.measureText(t),
      scale: (x: number, y: number) => ctx.scale(x, y),
      rect: (x: number, y: number, w: number, h: number) => ctx.rect(x, y, w, h),
      closePath: () => ctx.closePath(),
      setFont: () => {},
      setLineDash: () => {},
      openGroup: () => {},
      closeGroup: () => {}
    };

    stave.setContext(vexCtx);
    stave.draw();

    canvasCtx.fill = originalFill;
  } catch (e) {
    // Fallback: simple text rendering if needed
    ctx.fillStyle = '#0f172a';
    ctx.font = `bold ${Math.round(spacing * 3.2)}px serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (clefType && clefType !== 'percussion') {
      ctx.fillText(clefType === 'treble' ? '𝄞' : '𝄢', x + 12, staffTopY + 2 * spacing);
    }
  }
  ctx.restore();
};

const HorizontalNotesView: React.FC<HorizontalNotesViewProps> = React.memo(({
  currentTimeMs,
  width,
  height,
  pixelsPerMillisecond,
  activePlaybackNotesInfo,
  rightHandColor,
  leftHandColor,
  hitNoteColor,
  backgroundColor,
  vexFlowData,
  showOnlyMajorNotes,
  noteLabelType,
  activeKeySignature,
  qwertyLayout,
  qwertyCurrentOctaveShift = 0,
  mirpTranspose = 0,
  isQwertyView = false,
  isMixedHandView = false,
  activeBpmForDisplay,
  majorNoteVisualDurationMs,
  visualDurationByNoteId,
  lowDetailMode = false,
  instrumentMode = 'piano',
  isPaused = false,
  onSeek,
  resolutionScale = 1.0,
  showDynamics = false,
  chordSpans,
  pedalEvents,
  tempoEvents,
  playbackTempoMultiplier = 1.0
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const backgroundCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const dragRef = useRef<{ isDragging: boolean; startX: number; startTime: number } | null>(null);

  // Background Caching Effect
  useEffect(() => {
    if (width <= 0 || height <= 0 || !vexFlowData) return;
    
    const dpr = (typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1) * (resolutionScale || 1.0);
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = Math.floor(width * dpr);
    bgCanvas.height = Math.floor(height * dpr);
    const bgCtx = bgCanvas.getContext('2d');
    if (!bgCtx) return;
    
    bgCtx.scale(dpr, dpr);
    
    // Fill Background
    if (backgroundColor !== 'transparent') {
      bgCtx.fillStyle = backgroundColor;
      bgCtx.fillRect(0, 0, width | 0, height | 0);
    }
    
    backgroundCanvasRef.current = bgCanvas;
  }, [width, height, backgroundColor, !!vexFlowData, resolutionScale]);

  const PLAY_LINE_X = SIDEBAR_WIDTH + (width > SIDEBAR_WIDTH ? (width - SIDEBAR_WIDTH) * 0.1 : 0);

  const originalNoteToVexMap = useMemo(() => {
    const map = new Map<string, VexFlowNoteInfo>();
    if (!vexFlowData) return map;
    vexFlowData.measures.flatMap(m => [...m.rightHand, ...m.leftHand]).forEach(vn => {
      vn.originalNotes?.forEach(on => {
        if (!map.has(on.originalNoteId)) map.set(on.originalNoteId, vn);
      });
    });
    return map;
  }, [vexFlowData]);

  const firstMeasureStartTime = vexFlowData?.measures[0]?.startTimeMs ?? 0;
  const totalMusicWidth = useMemo(() => vexFlowData ? vexFlowData.measures.reduce((sum, m) => sum + m.width, 0) + (HORIZONTAL_PADDING * 2) : width, [vexFlowData, width]);

  // Traditional Sheet Music Dynamic Markings (p, mp, mf, f, ff, etc.) per Beat:
  // Cukup per BEAT saja munculnya jika ada perubahan dinamika agar tidak lag!
  // Sustain pedal spans: from each pedal-down to the next pedal-up (open-ended if never released).
  const pedalSpans = useMemo(() => {
    const spans: { startMs: number; endMs: number }[] = [];
    if (!pedalEvents || pedalEvents.length === 0) return spans;
    let open: number | null = null;
    [...pedalEvents].sort((a, b) => a.timeMs - b.timeMs).forEach(e => {
      if (e.down && open === null) open = e.timeMs;
      else if (!e.down && open !== null) { spans.push({ startMs: open, endMs: e.timeMs }); open = null; }
    });
    if (open !== null) spans.push({ startMs: open, endMs: Infinity });
    return spans;
  }, [pedalEvents]);

  const dynamicEvents = useMemo(() => {
    if (!vexFlowData || !vexFlowData.fragments || vexFlowData.fragments.length === 0) return [];
    const notesWithVelocity: { timeMs: number; velocity: number }[] = [];

    for (const f of vexFlowData.fragments) {
      if (f.velocity !== undefined && f.velocity !== null && f.velocity > 0) {
        notesWithVelocity.push({
          timeMs: f.timeMs,
          velocity: f.velocity,
        });
      }
    }

    notesWithVelocity.sort((a, b) => a.timeMs - b.timeMs);

    const msPerBeat = 60000 / Math.max(30, activeBpmForDisplay || 120);
    const events: { timeMs: number; dynamicMark: string }[] = [];
    let lastDynamic = '';
    let lastTimeMs = -Infinity;

    for (const item of notesWithVelocity) {
      const dyn = getDynamicFromVelocity(item.velocity);
      if (!lastDynamic || (dyn !== lastDynamic && item.timeMs - lastTimeMs >= msPerBeat * 0.9)) {
        events.push({
          timeMs: item.timeMs,
          dynamicMark: dyn,
        });
        lastDynamic = dyn;
        lastTimeMs = item.timeMs;
      }
    }

    return events;
  }, [vexFlowData, activeBpmForDisplay]);

  // Hairpins (crescendo < / diminuendo >) matching VexFlowSheetMusicView when dynamics are shown
  const hairpinEvents = useMemo(() => {
    const out: { startMs: number; endMs: number; type: 'cresc' | 'dim' }[] = [];
    if (!vexFlowData || !vexFlowData.fragments || dynamicEvents.length < 2) return out;
    const pts = vexFlowData.fragments
      .filter(f => f.velocity !== undefined && f.velocity > 0)
      .map(f => ({ t: f.timeMs, v: f.velocity }))
      .sort((a, b) => a.t - b.t);
    const n = pts.length;
    if (n < 4) return out;
    const sm = new Float32Array(n);
    let lo = 0, hi = 0, sum = 0;
    for (let i = 0; i < n; i++) {
      while (hi < n && pts[hi].t <= pts[i].t + 1200) sum += pts[hi++].v;
      while (lo < hi && pts[lo].t < pts[i].t - 1200) sum -= pts[lo++].v;
      sm[i] = sum / Math.max(1, hi - lo);
    }
    const ORDER: Record<string, number> = { ppp: 0, pp: 1, p: 2, mp: 3, mf: 4, f: 5, ff: 6, fff: 7 };
    for (let k = 1; k < dynamicEvents.length; k++) {
      const a = dynamicEvents[k - 1];
      const b = dynamicEvents[k];
      const dir = Math.sign((ORDER[b.dynamicMark] ?? 0) - (ORDER[a.dynamicMark] ?? 0));
      if (!dir) continue;
      let j = -1;
      for (let i = 0; i < n && pts[i].t <= b.timeMs; i++) j = i;
      if (j < 0) continue;
      let start = j;
      while (start - 1 >= 0 && pts[start - 1].t >= a.timeMs && (dir > 0 ? sm[start - 1] <= sm[start] + 0.004 : sm[start - 1] >= sm[start] - 0.004)) start--;
      const from = Math.max(pts[start].t, a.timeMs + 300, b.timeMs - 5000);
      let fromIdx = start;
      while (fromIdx < j && pts[fromIdx].t < from) fromIdx++;
      const change = dir * (sm[j] - sm[fromIdx]);
      if (b.timeMs - from >= 1000 && change >= 0.05) {
        out.push({ startMs: from, endMs: b.timeMs - 60, type: dir > 0 ? 'cresc' : 'dim' });
      }
    }
    return out;
  }, [vexFlowData, dynamicEvents]);

  // Tempo Events per Beat:
  // Cukup per BEAT saja jika ada perubahan tempo nyata!
  const effectiveTempoEvents = useMemo(() => {
    const events: { timeMs: number; bpm: number }[] = [];
    const multiplier = playbackTempoMultiplier || 1.0;
    const sorted = [...(tempoEvents || [])].sort((a, b) => a.timeMs - b.timeMs);
    let lastBpm = -1;
    let lastTimeMs = -Infinity;

    const startBpm = Math.round((activeBpmForDisplay || 120) * multiplier);
    if (sorted.length === 0 || sorted[0].timeMs > 0) {
      events.push({ timeMs: 0, bpm: startBpm });
      lastBpm = startBpm;
      lastTimeMs = 0;
    }

    const msPerBeat = 60000 / Math.max(30, startBpm);
    for (const te of sorted) {
      const effectiveBpm = Math.round(te.bpm * multiplier);
      if (Math.abs(effectiveBpm - lastBpm) >= 2 && (te.timeMs - lastTimeMs >= msPerBeat * 0.9)) {
        events.push({ timeMs: te.timeMs, bpm: effectiveBpm });
        lastBpm = effectiveBpm;
        lastTimeMs = te.timeMs;
      }
    }

    return events;
  }, [tempoEvents, activeBpmForDisplay, playbackTempoMultiplier]);

  const isDrum = instrumentMode === 'drum';
  const effectiveShowOnlyMajorNotes = isDrum || isQwertyView ? true : showOnlyMajorNotes;
  const bpm = vexFlowData?.tempoMarkings[0]?.bpm || activeBpmForDisplay || 120;
  const eighthNoteMs = (60000 / bpm) / 2;
  const thirtySecondNoteMs = (60000 / bpm) / 8;
  const noteCap = isQwertyView
    ? thirtySecondNoteMs
    : (effectiveShowOnlyMajorNotes
        ? (majorNoteVisualDurationMs ?? eighthNoteMs)
        : VISUAL_NOTE_CAP_MS);
  const visualDuration = (note: NoteFragment) =>
    isQwertyView
      ? Math.min(note.durationMs, thirtySecondNoteMs)
      : (effectiveShowOnlyMajorNotes
          ? (visualDurationByNoteId?.get(note.originalNoteId) ?? Math.min(note.durationMs, noteCap))
          : note.durationMs);

  const visibleNotes = useMemo(() => {
    if (!vexFlowData || pixelsPerMillisecond <= 0 || !vexFlowData.fragments || vexFlowData.fragments.length === 0) return [];
    const relT = currentTimeMs - firstMeasureStartTime;
    const curPx = relT * pixelsPerMillisecond;
    const startPx = curPx - PLAY_LINE_X - 100;
    const endPx = startPx + width + 200;

    const fragments = vexFlowData.fragments;
    
    // Using binary search to find starting index of visible fragments
    const targetMinTimeMs = currentTimeMs - (PLAY_LINE_X + 100) / pixelsPerMillisecond;
    const startIdx = findFragmentStartIndex(fragments, targetMinTimeMs);
    const maxTimeMs = currentTimeMs + (width - PLAY_LINE_X + 100) / pixelsPerMillisecond;

    const result: NoteFragment[] = [];

    for (let i = startIdx; i < fragments.length; i++) {
      const n = fragments[i];
      if (n.timeMs > maxTimeMs) break;

      const sp = (n.timeMs - firstMeasureStartTime) * pixelsPerMillisecond;
      const duration = visualDuration(n);
      const ep = sp + (duration * pixelsPerMillisecond);
      if (ep > startPx && sp < endPx) {
        result.push(n);
      }
    }
    
    return result;
  }, [vexFlowData, currentTimeMs, pixelsPerMillisecond, width, PLAY_LINE_X, firstMeasureStartTime, isDrum, effectiveShowOnlyMajorNotes, noteCap, visualDurationByNoteId]);

  const notesGroupedByTimeAndHand = useMemo(() => {
    if (!isQwertyView && !isMixedHandView) return null;
    const groups = new Map<string, NoteFragment[]>();
    for (let i = 0; i < visibleNotes.length; i++) {
      const note = visibleNotes[i];
      // For isQwertyView: merge both hands into a single time group so notes stack directly on the single staff
      const key = isQwertyView ? `${note.timeMs}` : `${note.timeMs}-${note.hand}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(note);
    }
    groups.forEach(group => group.sort((a, b) => b.midi - a.midi));
    return groups;
  }, [visibleNotes, isQwertyView, isMixedHandView]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width <= 0 || height <= 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = (window.devicePixelRatio || 1) * (resolutionScale || 1.0);
    const targetW = Math.floor(width * dpr);
    const targetH = Math.floor(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    // Use Cached Background
    if (backgroundCanvasRef.current) {
      ctx.drawImage(backgroundCanvasRef.current, 0, 0, width, height);
    } else {
      // 1. Fill Background
      if (backgroundColor !== 'transparent') {
        ctx.fillStyle = backgroundColor;
        ctx.fillRect(0, 0, width | 0, height | 0);
      }
    }

    if (!vexFlowData) {
      ctx.restore();
      return;
    }

    const topStaveYOffset = Math.floor(vexFlowData.topStaveYOffset);
    const verticalSpacing = Math.floor(vexFlowData.verticalSpacing);
    const scrollOffset = (currentTimeMs - firstMeasureStartTime) * pixelsPerMillisecond;
    const contentStartX = (PLAY_LINE_X - HORIZONTAL_PADDING - scrollOffset) | 0;

    // 2. Draw Scrolling Content Area (Clipped to right of sidebar)
    ctx.save();
    ctx.beginPath();
    ctx.rect(SIDEBAR_WIDTH | 0, 0, (width - SIDEBAR_WIDTH) | 0, height | 0);
    ctx.clip();

    ctx.save();
    ctx.translate(contentStartX, 0);

    // 2a. Draw Staff Lines & Barlines
    const effectiveStaffLineSpacing = (isQwertyView || isMixedHandView) ? 14 : STAFF_LINE_SPACING;
    const staffHeight = (effectiveStaffLineSpacing * 4);
    const trebleTop = (isQwertyView ? Math.floor((height - staffHeight) / 2) : topStaveYOffset) | 0;
    const trebleBottom = (trebleTop + staffHeight) | 0;
    const bassTop = (topStaveYOffset + verticalSpacing) | 0;
    const bassBottom = (bassTop + staffHeight) | 0;
    const barTop = isQwertyView ? (Math.floor(height * 0.15) | 0) : trebleTop;
    const barBottom = isQwertyView ? (Math.floor(height * 0.85) | 0) : ((isDrum || isMixedHandView) ? trebleBottom : bassBottom);

    if (!isQwertyView && vexFlowData.measures.length > 0) {
      const firstM = vexFlowData.measures[0];
      const lastM = vexFlowData.measures[vexFlowData.measures.length - 1];
      const startStaffX = Math.min(
        SIDEBAR_WIDTH - contentStartX - 5,
        ((firstM.startTimeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING
      ) | 0;
      const endStaffX = (((lastM.endTimeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING + 200) | 0;

      ctx.fillStyle = '#999999';
      for (let l = 0; l < 5; l++) {
        const y = Math.floor(trebleTop + l * effectiveStaffLineSpacing) | 0;
        ctx.fillRect(startStaffX, y, endStaffX - startStaffX, 1);
      }
      
      if (!isDrum) {
        for (let l = 0; l < 5; l++) {
          const y = Math.floor(bassTop + l * effectiveStaffLineSpacing) | 0;
          ctx.fillRect(startStaffX, y, endStaffX - startStaffX, 1);
        }
      }
    }

      const measures = vexFlowData.measures;
      for (let idx = 0; idx < measures.length; idx++) {
        const measure = measures[idx];
        const measureLeft = (((measure.startTimeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
        const measureRight = (((measure.endTimeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;

        // Skip measure if completely off-screen to prevent massive frame drops in middle of songs
        if (measureRight + contentStartX < -100 || measureLeft + contentStartX > width + 100) {
          continue;
        }

        ctx.fillStyle = '#000000';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(`${idx + 1}`, measureLeft + 2, barTop - 4);

        const drawVerticalLine = (x: number, y1: number, y2: number, w: number) => {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(Math.floor(x) | 0, Math.floor(y1) | 0, w | 0, (Math.floor(y2 - y1) + 1) | 0);
        };

        const drawRepeatDots = (x: number) => {
          ctx.fillStyle = '#000000';
          ctx.beginPath();
          const dotCenterY = (barTop + barBottom) / 2;
          ctx.arc(x | 0, (dotCenterY - 12) | 0, 2.5, 0, Math.PI * 2);
          ctx.arc(x | 0, (dotCenterY + 12) | 0, 2.5, 0, Math.PI * 2);
          ctx.fill();
          if (!isDrum && !isMixedHandView && !isQwertyView) {
            ctx.beginPath();
            ctx.arc(x | 0, (bassTop + 1.5 * effectiveStaffLineSpacing) | 0, 2.5, 0, Math.PI * 2);
            ctx.arc(x | 0, (bassTop + 2.5 * effectiveStaffLineSpacing) | 0, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        };

        if (measure.startsRepeat) {
          drawVerticalLine(measureLeft, barTop, barBottom, 3);
          drawVerticalLine(measureLeft + 4, barTop, barBottom, 1);
          drawRepeatDots(measureLeft + 9);
        } else if (idx === 0) {
          drawVerticalLine(measureLeft, barTop, barBottom, 1);
        }

        const isLastMeasure = idx === measures.length - 1;
        const lastMeasureEndTime = measures[measures.length - 1].endTimeMs;
        const isEndOfSong = measure.endTimeMs >= lastMeasureEndTime - 50;

        if (measure.endsRepeat) {
          drawRepeatDots(measureRight - 9);
          drawVerticalLine(measureRight - 4, barTop, barBottom, 1);
          drawVerticalLine(measureRight, barTop, barBottom, 3);
        } else if (isLastMeasure || isEndOfSong) {
          drawVerticalLine(measureRight - 4, barTop, barBottom, 1);
          drawVerticalLine(measureRight, barTop, barBottom, 3);
        } else {
          drawVerticalLine(measureRight, barTop, barBottom, 1);
        }

        // Signature changes: Full-size clef, key signature, and time signature changes right before new notes start (matching left bar)
        if (!isDrum && !isQwertyView && idx > 0) {
          const hasChangeRH = measure.isClefChangeRH || measure.isKeySigChange || measure.isTimeSigChange;
          const hasChangeLH = (!isMixedHandView && !isQwertyView) && (measure.isClefChangeLH || measure.isKeySigChange || measure.isTimeSigChange);

          if (hasChangeRH) {
            const firstRhTime = measure.rightHand.length > 0 
              ? measure.rightHand[0].timeMs ?? measure.startTimeMs
              : measure.startTimeMs;
            const firstRhX = (((firstRhTime - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
            const blockWidth = getSignatureBlockWidth(
              measure.isClefChangeRH ? measure.newClefRH : undefined,
              measure.isKeySigChange ? measure.activeKeySignature : undefined,
              measure.isTimeSigChange ? measure.effectiveTimeSignature : undefined,
              effectiveStaffLineSpacing,
              measure.isKeySigChange ? measure.previousKeySignature : undefined
            );
            const sigPadding = 14; // Standard spacing between signature changes and the first note
            const sigX = Math.max(measureLeft + 4, firstRhX - blockWidth - sigPadding);
            drawSignatureChange(
              ctx,
              sigX,
              trebleTop,
              effectiveStaffLineSpacing,
              measure.isClefChangeRH ? measure.newClefRH : undefined,
              measure.isKeySigChange ? measure.activeKeySignature : undefined,
              measure.isTimeSigChange ? measure.effectiveTimeSignature : undefined,
              measure.isKeySigChange ? measure.previousKeySignature : undefined,
              'default',
              measure.effectiveClefRH || 'treble'
            );
          }

          if (hasChangeLH) {
            const firstLhTime = measure.leftHand.length > 0 
              ? measure.leftHand[0].timeMs ?? measure.startTimeMs
              : measure.startTimeMs;
            const firstLhX = (((firstLhTime - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
            const blockWidth = getSignatureBlockWidth(
              measure.isClefChangeLH ? measure.newClefLH : undefined,
              measure.isKeySigChange ? measure.activeKeySignature : undefined,
              measure.isTimeSigChange ? measure.effectiveTimeSignature : undefined,
              effectiveStaffLineSpacing,
              measure.isKeySigChange ? measure.previousKeySignature : undefined
            );
            const sigPadding = 14; // Standard spacing between signature changes and the first note
            const sigX = Math.max(measureLeft + 4, firstLhX - blockWidth - sigPadding);
            drawSignatureChange(
              ctx,
              sigX,
              bassTop,
              effectiveStaffLineSpacing,
              measure.isClefChangeLH ? measure.newClefLH : undefined,
              measure.isKeySigChange ? measure.activeKeySignature : undefined,
              measure.isTimeSigChange ? measure.effectiveTimeSignature : undefined,
              measure.isKeySigChange ? measure.previousKeySignature : undefined,
              'default',
              measure.effectiveClefLH || 'bass'
            );
          }
        }

        // 2a-2. Mid-Measure Clef Changes (Mini Clefs)
        if (!isDrum && !isQwertyView) {
          // Right hand mid-measure clef changes
          let curClefRH = measure.effectiveClefRH || 'treble';
          const drawnMidClefRH = new Set<number>();
          measure.rightHand.forEach(info => {
            if (info.timeMs === undefined) return;
            const noteClef = info.vexNote?.clef;
            if (noteClef && noteClef !== curClefRH) {
              if (!drawnMidClefRH.has(info.timeMs)) {
                drawnMidClefRH.add(info.timeMs);
                const noteX = (((info.timeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
                const blockWidth = getSignatureBlockWidth(noteClef, undefined, undefined, effectiveStaffLineSpacing, undefined, 'small');
                const sigX = noteX - blockWidth - 4;
                if (sigX + contentStartX >= -100 && sigX + contentStartX <= width + 100) {
                  drawSignatureChange(
                    ctx,
                    sigX,
                    trebleTop,
                    effectiveStaffLineSpacing,
                    noteClef,
                    undefined,
                    undefined,
                    undefined,
                    'small'
                  );
                }
              }
              curClefRH = noteClef;
            }
          });

          // Left hand mid-measure clef changes
          if (!isMixedHandView && !isQwertyView) {
            let curClefLH = measure.effectiveClefLH || 'bass';
            const drawnMidClefLH = new Set<number>();
            measure.leftHand.forEach(info => {
              if (info.timeMs === undefined) return;
              const noteClef = info.vexNote?.clef;
              if (noteClef && noteClef !== curClefLH) {
                if (!drawnMidClefLH.has(info.timeMs)) {
                  drawnMidClefLH.add(info.timeMs);
                  const noteX = (((info.timeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
                  const blockWidth = getSignatureBlockWidth(noteClef, undefined, undefined, effectiveStaffLineSpacing, undefined, 'small');
                  const sigX = noteX - blockWidth - 4;
                  if (sigX + contentStartX >= -100 && sigX + contentStartX <= width + 100) {
                    drawSignatureChange(
                      ctx,
                      sigX,
                      bassTop,
                      effectiveStaffLineSpacing,
                      noteClef,
                      undefined,
                      undefined,
                      undefined,
                      'small'
                    );
                  }
                }
                curClefLH = noteClef;
              }
            });
          }
        }
      }

      // 2a-3. Measure Numbers above barlines
      ctx.save();
      ctx.fillStyle = '#64748b';
      ctx.font = 'italic 600 11px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      for (let idx = 0; idx < measures.length; idx++) {
        const m = measures[idx];
        const mLeft = (((m.startTimeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
        if (mLeft + contentStartX >= SIDEBAR_WIDTH - 40 && mLeft + contentStartX <= width + 40) {
          ctx.fillText(String(idx + 1), mLeft + 3, trebleTop - 6);
        }
      }
      ctx.restore();

      // 2b. Draw Tempo Markings per Beat
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < effectiveTempoEvents.length; i++) {
        const te = effectiveTempoEvents[i];
        const tempoX = (((te.timeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
        if (tempoX + contentStartX >= -120 && tempoX + contentStartX <= width + 120) {
          ctx.fillText(`♩ = ${te.bpm}`, tempoX + 2, topStaveYOffset - 26);
        }
      }

      // 2b-1. Chord Symbols above the treble staff (matching VexFlowSheetMusicView)
      if (!isDrum && chordSpans && chordSpans.length > 0) {
        ctx.save();
        ctx.font = '700 14px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        const chordY = Math.max(18, trebleTop - 16);
        let lastLabel: string | null = null;
        let lastDrawnX = -1e9;
        for (let i = 0; i < chordSpans.length; i++) {
          const sp = chordSpans[i];
          if (!sp.label || sp.label === lastLabel) continue;
          const cx = (((sp.startMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
          lastLabel = sp.label;
          if (cx + contentStartX < SIDEBAR_WIDTH - 60 || cx + contentStartX > width + 80) continue;
          const minGap = 24 + sp.label.length * 8;
          if (cx < lastDrawnX + minGap) continue;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3.5;
          ctx.strokeText(sp.label, cx, chordY);
          ctx.fillStyle = '#0f172a';
          ctx.fillText(sp.label, cx, chordY);
          lastDrawnX = cx;
        }
        ctx.restore();
      }

      // 2b-2. Traditional Sheet Music Dynamics per Beat: Centered at C4 Middle C level between staves
      if (showDynamics && dynamicEvents.length > 0) {
        const dynamicY = isDrum 
          ? (trebleBottom + 28) 
          : ((trebleBottom + bassTop) / 2 + 10) | 0;
        ctx.fillStyle = '#0f172a';
        ctx.font = 'italic 900 22px "Times New Roman", Cambria, Georgia, serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';

        for (let i = 0; i < dynamicEvents.length; i++) {
          const de = dynamicEvents[i];
          const dynX = (((de.timeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
          if (dynX + contentStartX >= -120 && dynX + contentStartX <= width + 120) {
            ctx.fillText(de.dynamicMark, dynX + 2, dynamicY);
          }
        }

        // Hairpins (< crescendo / > diminuendo) between staves
        if (!isDrum && hairpinEvents.length > 0) {
          ctx.save();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.4;
          const halfH = 6;
          for (const h of hairpinEvents) {
            let x1 = (((h.startMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
            let x2 = (((h.endMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
            if (x2 + contentStartX < SIDEBAR_WIDTH || x1 + contentStartX > width) continue;
            if (x2 - x1 < 22) continue;
            ctx.beginPath();
            if (h.type === 'cresc') {
              ctx.moveTo(x2, dynamicY - halfH);
              ctx.lineTo(x1, dynamicY);
              ctx.lineTo(x2, dynamicY + halfH);
            } else {
              ctx.moveTo(x1, dynamicY - halfH);
              ctx.lineTo(x2, dynamicY);
              ctx.lineTo(x1, dynamicY + halfH);
            }
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      // 2b-3. Sustain pedal, written like the sheet music: a bracket under the bass staff,
      // "Ped." where the pedal goes down and "*" where it is released.
      if (showDynamics && !isDrum && pedalSpans.length > 0) {
        const pedalY = bassBottom + 36;
        const ink = '#0f172a';
        ctx.save();
        ctx.strokeStyle = ink;
        ctx.fillStyle = ink;
        ctx.lineWidth = 1.2;
        for (const sp of pedalSpans) {
          const x1 = (((sp.startMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
          const closed = Number.isFinite(sp.endMs);
          const x2 = closed
            ? (((sp.endMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0
            : x1 + ((width * 2) | 0);
          if (x2 + contentStartX < SIDEBAR_WIDTH || x1 + contentStartX > width) continue;
          ctx.beginPath();
          ctx.moveTo(x1, pedalY);
          ctx.lineTo(x2, pedalY);
          ctx.moveTo(x1, pedalY - 4);
          ctx.lineTo(x1, pedalY + 2);
          if (closed) {
            ctx.moveTo(x2, pedalY - 4);
            ctx.lineTo(x2, pedalY + 2);
          }
          ctx.stroke();
          ctx.textBaseline = 'alphabetic';
          ctx.textAlign = 'left';
          ctx.font = 'italic 700 14px "Times New Roman", Cambria, Georgia, serif';
          ctx.fillText('Ped.', x1 + 3, pedalY - 4);
          if (closed) {
            ctx.textAlign = 'center';
            ctx.font = '700 16px "Times New Roman", Cambria, Georgia, serif';
            ctx.fillText('*', x2 - 4, pedalY - 4);
          }
        }
        ctx.restore();
      }

      // 2c. Draw Octave Lines (8va / 15ma)
      if (!isQwertyView) {
        const octaveLines = vexFlowData.octaveLines;
        for (let i = 0; i < octaveLines.length; i++) {
          const line = octaveLines[i];
          const lineStartX = (line.startTimeMs !== undefined)
            ? (((line.startTimeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0
            : (line.startX | 0);
          const lineEndX = (line.endTimeMs !== undefined)
            ? (((line.endTimeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0
            : (line.endX | 0);

          // Skip off-screen octave lines
          if (Math.max(lineStartX, lineEndX) + contentStartX < -100 || Math.min(lineStartX, lineEndX) + contentStartX > width + 100) {
            continue;
          }

          const y = line.startY;
          const text = line.type;
          const isAbove = line.type === '8va' || line.type === '15ma';
          const lineY = (isAbove ? y + 4 : y + 16) | 0;
          const hookEndY = (isAbove ? lineY + 10 : lineY - 10) | 0;

          ctx.fillStyle = '#000000';
          ctx.font = 'italic bold 14px sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(text, lineStartX, y | 0);

          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo((lineStartX + text.length * 10) | 0, lineY);
          ctx.lineTo(lineEndX, lineY);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.beginPath();
          ctx.moveTo(lineEndX, lineY);
          ctx.lineTo(lineEndX, hookEndY);
          ctx.stroke();
        }
      }

      if (!isQwertyView && !isMixedHandView) {
        // Draw Scrolling Notes (Standard View)
        for (let i = 0; i < visibleNotes.length; i++) {
          const note = visibleNotes[i];
          const vn = originalNoteToVexMap.get(note.originalNoteId);
          const idx = vn?.originalNotes?.findIndex(n => n.fragmentId === note.fragmentId) ?? -1;
          const vexKeyProps = (vn && idx !== -1 && vn.vexNoteKeyProps) ? vn.vexNoteKeyProps[idx] : undefined;
          const noteClef = (vn?.vexNote?.clef === 'bass' || vn?.vexNote?.clef === 'treble') ? vn.vexNote.clef : (note.hand === 'left' ? 'bass' : 'treble');

          const line = getStaffLineForNote(note.midi, note.hand, note.pitchClass, activeKeySignature, isDrum, vexKeyProps, noteClef);

          const staffTopY = (isDrum 
            ? topStaveYOffset 
            : (note.hand === 'left' ? topStaveYOffset + verticalSpacing : topStaveYOffset)) | 0;

          const yPos = (staffTopY + (5 - line) * effectiveStaffLineSpacing) | 0;

          const active = activePlaybackNotesInfo.get(note.noteId);
          const status = active?.status || null;
          let baseC = note.hand === 'left' ? leftHandColor : rightHandColor;
          
          if (!isDrum && isBlackKey(note.midi)) {
            baseC = darkenHex(baseC, 25);
          }
          
          const noteColor = status === 'user_played' ? hitNoteColor : baseC;

          let label = '';
          if (noteLabelType === 'qwerty') {
            if (qwertyLayout === 'mirp') {
              const match = MIRP_KEYBOARD_MAPPING.find(m => m.midi === note.midi - mirpTranspose);
              if (match) {
                const physicalKey = KEY_CODES_TO_DISPLAY[match.code.toLowerCase()] || match.code.replace('Key', '').replace('Digit', '');
                label = match.shift ? `⇧${physicalKey}` : physicalKey;
              } else {
                label = note.pitchClass + Math.floor(note.midi/12 - 1);
              }
            } else {
              const match = QWERTY_MINI_KEYBOARD_MAPPING.find(m => m.midiBase === note.midi - (qwertyCurrentOctaveShift * 12));
              if (match) label = KEY_CODES_TO_DISPLAY[match.qwertyKey] || match.qwertyKey.replace('key', '').toUpperCase();
              else label = note.pitchClass + Math.floor(note.midi/12 - 1);
            }
          } else if (noteLabelType === 'noteName') {
            label = note.pitchClass;
            const isS = SHARP_KEYS.includes(activeKeySignature) || NEUTRAL_KEYS.includes(activeKeySignature);
            if (isS) label = ENHARMONIC_MAP_TO_SHARP[label] || label;
            else if (FLAT_KEYS.includes(activeKeySignature)) label = ENHARMONIC_MAP_TO_FLAT[label] || label;
          } else if (noteLabelType === 'fingering' && note.finger) {
            label = String(note.finger);
          }

          const xPos = (((note.timeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;
          const durationForHeight = visualDuration(note);
          const noteWidth = Math.max(28, durationForHeight * pixelsPerMillisecond) | 0;

          ctx.save();

          const barHeight = 10;
          const barY = (yPos - barHeight / 2) | 0;

          if (status && !lowDetailMode) {
            ctx.shadowColor = noteColor;
            ctx.shadowBlur = 6;
          }

          // 1. Ledger lines
          if (!isDrum || line >= 6) {
            const LW = noteWidth + 8;
            const LX = (xPos - 4) | 0;
            ctx.fillStyle = '#475569';
            if (line > 5) {
              for (let l = 6; l <= Math.floor(line); l++) {
                const ly = (staffTopY + (5 - l) * effectiveStaffLineSpacing) | 0;
                ctx.fillRect(LX, ly - 0.75, LW, 1.5);
              }
            } else if (!isDrum && line < 1) {
              for (let l = 0; l >= Math.ceil(line); l--) {
                const ly = (staffTopY + (5 - l) * effectiveStaffLineSpacing) | 0;
                ctx.fillRect(LX, ly - 0.75, LW, 1.5);
              }
            }
          }

          // 2. Accidentals
          if (!isDrum) {
            if (vn && idx !== -1 && vn.accidentals) {
              const accData = vn.accidentals.find(acc => acc.index === idx);
              if (accData) {
                const glyphCode = accData.type === '#' ? 'accidentalSharp' : accData.type === 'b' ? 'accidentalFlat' : 'accidentalNatural';
                ctx.fillStyle = '#0f172a';
                ctx.strokeStyle = '#0f172a';
                try {
                  if (Glyph && typeof (Glyph as any).renderGlyph === 'function') {
                    const canvasCtx = ctx as any;
                    const originalFill = canvasCtx.fill;
                    canvasCtx.fill = function() {
                      canvasCtx.strokeStyle = '#ffffff';
                      canvasCtx.lineWidth = 2.5;
                      canvasCtx.stroke();
                      canvasCtx.fillStyle = '#0f172a';
                      originalFill.apply(this, arguments);
                    };
                    // Standard Bravura musical font symbols align their vertical origin perfectly with the center of the note head (yPos).
                    // Reduced accidental size slightly (point size 28) for cleaner, proportional appearance
                    (Glyph as any).renderGlyph(ctx, (xPos - 10) | 0, yPos | 0, 28, glyphCode);
                    canvasCtx.fill = originalFill;
                  } else {
                    const txt = accData.type === '#' ? '♯' : accData.type === 'b' ? '♭' : '♮';
                    ctx.font = '22px sans-serif';
                    ctx.textAlign = 'right';
                    ctx.textBaseline = 'middle';
                    ctx.strokeStyle = '#ffffff';
                    ctx.lineWidth = 3;
                    ctx.strokeText(txt, (xPos - 9) | 0, yPos);
                    ctx.fillText(txt, (xPos - 9) | 0, yPos);
                  }
                } catch (e) {
                  const txt = accData.type === '#' ? '♯' : accData.type === 'b' ? '♭' : '♮';
                  ctx.font = '22px sans-serif';
                  ctx.textAlign = 'right';
                  ctx.textBaseline = 'middle';
                  ctx.strokeStyle = '#ffffff';
                  ctx.lineWidth = 3;
                  ctx.strokeText(txt, (xPos - 9) | 0, yPos);
                  ctx.fillText(txt, (xPos - 9) | 0, yPos);
                }
              }
            }
          }

          // 3. Balok (Block / Bar) Note Body
          const isXHead = isDrum && [42, 46, 44, 49, 57, 51, 59, 53, 55, 52, 37, 39, 54, 56, 58].includes(note.midi);
          const isOpenHiHat = isDrum && note.midi === 46;

          if (isXHead) {
            const headCenterX = (xPos + 12) | 0;
            ctx.strokeStyle = status === 'user_played' ? hitNoteColor : '#0f172a';
            ctx.lineWidth = 2.5;
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo((headCenterX - 5) | 0, (yPos - 5) | 0);
            ctx.lineTo((headCenterX + 5) | 0, (yPos + 5) | 0);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo((headCenterX + 5) | 0, (yPos - 5) | 0);
            ctx.lineTo((headCenterX - 5) | 0, (yPos + 5) | 0);
            ctx.stroke();
            if (isOpenHiHat) {
              ctx.lineWidth = 1.8;
              ctx.beginPath();
              ctx.arc(headCenterX, yPos, 7.5, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else {
            ctx.fillStyle = status === 'user_played' ? hitNoteColor : baseC;
            ctx.beginPath();
            ctx.roundRect(xPos, barY, noteWidth, barHeight, 4);
            ctx.fill();

            ctx.strokeStyle = (isBlackKey(note.midi) ? '#020617' : '#0f172a');
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          // 4. Label inside or on the Balok Note
          if (label) {
            ctx.fillStyle = status === 'user_played' ? '#000000' : '#ffffff';
            ctx.font = '9px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, (xPos + noteWidth / 2) | 0, yPos);
          }

          // 5. Articulations (staccato / accent) when dynamics are enabled
          if (showDynamics && !isDrum && vn && vn.articulations && vn.articulations.length > 0 && idx === 0) {
            const artX = (xPos + Math.min(noteWidth * 0.5, 8)) | 0;
            let artY = (barY - 6) | 0;
            ctx.fillStyle = '#0f172a';
            ctx.strokeStyle = '#0f172a';
            if (vn.articulations.includes('staccato')) {
              ctx.beginPath();
              ctx.arc(artX, artY, 2.2, 0, Math.PI * 2);
              ctx.fill();
              artY -= 8;
            }
            if (vn.articulations.includes('accent')) {
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.moveTo(artX - 5, artY - 3);
              ctx.lineTo(artX + 5, artY);
              ctx.lineTo(artX - 5, artY + 3);
              ctx.stroke();
            }
          }

          ctx.restore();
        }
      } else if (notesGroupedByTimeAndHand) {
        // Draw Stacked Notes (QWERTY / Roll Views)
        // Group by Time only, ignore hand for stacking calculation IF isMixedHandView
        // BUT user said "sheet music qwerty jarak antara reight hadn dan left hand itu sama semuanya jadinya jangan dicampur jadinya right hadn dan left hand jaraknya sama semua jadinya beda idiot"
        // This means separate staves for RH and LH even in QWERTY, but the STACKING within that hand should be standardized.
        
        const entries = Array.from(notesGroupedByTimeAndHand.entries());
        for (let g = 0; g < entries.length; g++) {
          const [key, group] = entries[g];
          const [timeMsStr, groupHand] = key.split('-');
          const timeMs = parseFloat(timeMsStr);
          const xPos = (((timeMs - firstMeasureStartTime) * pixelsPerMillisecond) + HORIZONTAL_PADDING) | 0;

          // For isQwertyView and isMixedHandView, all notes are centered on the single staff (trebleTop)
          const staffTopY = (isMixedHandView || isQwertyView 
            ? trebleTop 
            : (groupHand === 'left' ? topStaveYOffset + verticalSpacing : topStaveYOffset)) | 0;
            
          const staffCenterY = (staffTopY + (2 * effectiveStaffLineSpacing)) | 0;

          for (let j = 0; j < group.length; j++) {
            const note = group[j];
            const durationForHeight = visualDuration(note);
            const noteWidth = Math.max(NOTE_HEAD_WIDTH, durationForHeight * pixelsPerMillisecond) | 0;
            
            // Equal spacing stacking
            const yPos = (staffCenterY + (j - (group.length - 1) / 2) * 36) | 0;

            const active = activePlaybackNotesInfo.get(note.noteId);
            const status = active?.status || null;
            let baseC = note.hand === 'left' ? leftHandColor : rightHandColor;
            if (isBlackKey(note.midi)) baseC = darkenHex(baseC, 25);
            const noteColor = status === 'user_played' ? hitNoteColor : baseC;

            let label = '';
            if (noteLabelType === 'qwerty') {
              if (qwertyLayout === 'mirp') {
                const match = MIRP_KEYBOARD_MAPPING.find(m => m.midi === note.midi - mirpTranspose);
                if (match) {
                  const physicalKey = KEY_CODES_TO_DISPLAY[match.code.toLowerCase()] || match.code.replace('Key', '').replace('Digit', '');
                  label = match.shift ? `⇧${physicalKey}` : physicalKey;
                } else {
                  label = note.pitchClass + Math.floor(note.midi/12 - 1);
                }
              } else {
                const match = QWERTY_MINI_KEYBOARD_MAPPING.find(m => m.midiBase === note.midi - (qwertyCurrentOctaveShift * 12));
                if (match) label = KEY_CODES_TO_DISPLAY[match.qwertyKey] || match.qwertyKey.replace('key', '').toUpperCase();
                else label = note.pitchClass + Math.floor(note.midi/12 - 1);
              }
            } else if (noteLabelType === 'noteName') {
              label = note.pitchClass;
              const isS = SHARP_KEYS.includes(activeKeySignature) || NEUTRAL_KEYS.includes(activeKeySignature);
              if (isS) label = ENHARMONIC_MAP_TO_SHARP[label] || label;
              else if (FLAT_KEYS.includes(activeKeySignature)) label = ENHARMONIC_MAP_TO_FLAT[label] || label;
            } else if (noteLabelType === 'fingering' && note.finger) {
              label = String(note.finger);
            }

            ctx.save();
            const barHeight = 20;
            const barY = (yPos - barHeight / 2) | 0;

            if (status && !lowDetailMode) {
              ctx.shadowColor = noteColor;
              ctx.shadowBlur = 4;
            }
            ctx.fillStyle = status ? noteColor : (noteColor.length === 7 ? noteColor + 'c0' : noteColor);
            ctx.beginPath();
            ctx.roundRect(xPos, barY, noteWidth + 12, barHeight, 4);
            ctx.fill();

            if (label) {
              ctx.fillStyle = '#ffffff';
              ctx.font = '13px monospace';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(label, (xPos + (noteWidth + 12) / 2) | 0, yPos);
            }
            ctx.restore();
          }
        }
      }

    ctx.restore(); // Restore scrolling offset
    ctx.restore(); // Restore clipping rectangle

    // 3. Draw Sticky Sidebar on Left
    ctx.save();
    // Use the same light-themed sidebar background for both views
    ctx.fillStyle = '#f7f5ed';
    ctx.fillRect(0, 0, SIDEBAR_WIDTH | 0, height | 0);

    ctx.strokeStyle = 'rgba(0,0,0,0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(SIDEBAR_WIDTH | 0, 0);
    ctx.lineTo(SIDEBAR_WIDTH | 0, height | 0);
    ctx.stroke();

    if (isQwertyView || isMixedHandView) {
      const bpmText = activeBpmForDisplay !== undefined ? Math.round(activeBpmForDisplay) : (vexFlowData?.tempoMarkings[0]?.bpm || '120');

      ctx.textAlign = 'center';
      
      // KEY
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('KEY', (SIDEBAR_WIDTH / 2) | 0, (height * 0.14) | 0);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(formatKeySignatureForDisplay(activeKeySignature || 'C'), (SIDEBAR_WIDTH / 2) | 0, (height * 0.21) | 0, SIDEBAR_WIDTH - 20);

      // BPM
      ctx.fillStyle = '#64748b';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('BPM', (SIDEBAR_WIDTH / 2) | 0, (height * 0.35) | 0);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 24px monospace';
      ctx.fillText(`${bpmText}`, (SIDEBAR_WIDTH / 2) | 0, (height * 0.43) | 0);

      if (isQwertyView) {
        // QWERTY LAYOUT
        ctx.fillStyle = '#64748b';
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText('QWERTY LAYOUT', (SIDEBAR_WIDTH / 2) | 0, (height * 0.75) | 0);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 14px sans-serif';
        ctx.fillText(qwertyLayout === 'mirp' ? 'Roblox' : 'Standard', (SIDEBAR_WIDTH / 2) | 0, (height * 0.81) | 0);

        ctx.fillStyle = '#475569';
        ctx.font = '11px monospace';
        if (qwertyLayout === 'mirp') {
          const suggested = getOptimalKeyTranspose(activeKeySignature);
          const formattedSuggested = suggested >= 0 ? `+${suggested}` : `${suggested}`;
          const currentFormatted = mirpTranspose >= 0 ? `+${mirpTranspose}` : `${mirpTranspose}`;
          ctx.fillText(`Transpose: ${currentFormatted} (${formattedSuggested}) (↑/↓)`, (SIDEBAR_WIDTH / 2) | 0, (height * 0.86) | 0);
        } else {
          ctx.fillText(`Octave Shift: ${qwertyCurrentOctaveShift} (↑/↓)`, (SIDEBAR_WIDTH / 2) | 0, (height * 0.86) | 0);
        }
      }
    }
    ctx.restore();

    // 4. Draw Play Line Cursor
    ctx.save();
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    if (!lowDetailMode) {
      ctx.shadowColor = '#ef4444';
      ctx.shadowBlur = 4;
    }
    ctx.beginPath();
    ctx.moveTo(PLAY_LINE_X | 0, 0);
    ctx.lineTo(PLAY_LINE_X | 0, height | 0);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [
    currentTimeMs,
    width,
    height,
    pixelsPerMillisecond,
    activePlaybackNotesInfo,
    rightHandColor,
    leftHandColor,
    hitNoteColor,
    backgroundColor,
    vexFlowData,
    showOnlyMajorNotes,
    noteLabelType,
    activeKeySignature,
    qwertyLayout,
    qwertyCurrentOctaveShift,
    mirpTranspose,
    isQwertyView,
    activeBpmForDisplay,
    lowDetailMode,
    instrumentMode,
    visibleNotes,
    notesGroupedByTimeAndHand,
    PLAY_LINE_X,
    firstMeasureStartTime,
    isDrum,
    originalNoteToVexMap,
    showDynamics,
    chordSpans,
    dynamicEvents,
    hairpinEvents,
    pedalSpans,
    effectiveTempoEvents
  ]);

  // Interactivity for seeking
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    if (!isPaused) return;
    dragRef.current = {
      isDragging: true,
      startX: e.clientX,
      startTime: currentTimeMs
    };
  }, [isPaused, currentTimeMs]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!dragRef.current || !dragRef.current.isDragging || !onSeek) return;
    const deltaX = e.clientX - dragRef.current.startX;
    const deltaTime = -deltaX / pixelsPerMillisecond;
    onSeek(dragRef.current.startTime + deltaTime);
  }, [onSeek, pixelsPerMillisecond]);

  const handleMouseUp = useCallback(() => {
    if (dragRef.current) dragRef.current.isDragging = false;
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (!isPaused || !onSeek) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    const deltaTime = delta / pixelsPerMillisecond * 2;
    onSeek(currentTimeMs + deltaTime);
  }, [isPaused, onSeek, pixelsPerMillisecond, currentTimeMs]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (!isPaused) return;
    dragRef.current = {
      isDragging: true,
      startX: e.touches[0].clientX,
      startTime: currentTimeMs
    };
  }, [isPaused, currentTimeMs]);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (!dragRef.current || !dragRef.current.isDragging || !onSeek) return;
    const deltaX = e.touches[0].clientX - dragRef.current.startX;
    const deltaTime = -deltaX / pixelsPerMillisecond;
    onSeek(dragRef.current.startTime + deltaTime);
  }, [onSeek, pixelsPerMillisecond]);

  const handleTouchEnd = useCallback(() => {
    if (dragRef.current) dragRef.current.isDragging = false;
  }, []);

  return (
    <div
      className={`relative overflow-hidden no-select ${isPaused ? 'cursor-ew-resize' : ''}`}
      style={{ width, height, backgroundColor }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onWheel={handleWheel}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <canvas
        ref={canvasRef}
        className="absolute top-0 left-0"
        style={{
          width: `${width}px`,
          height: `${height}px`,
          display: 'block',
        }}
      />
      {!isQwertyView && (
        <SidebarSignaturePanel
          vexFlowData={vexFlowData}
          currentTimeMs={currentTimeMs}
          height={height}
          activeKeySignature={activeKeySignature}
          timeSignature={vexFlowData?.timeSignature}
          isDrum={isDrum}
          backgroundColor={backgroundColor}
          lowDetailMode={lowDetailMode}
          isQwertyView={isQwertyView}
          isMixedHandView={isMixedHandView}
          resolutionScale={resolutionScale}
        />
      )}
    </div>
  );
});

// Helper check for accidentals
function vexNoteInfoAccidentalCheck(vn: VexFlowNoteInfo, fragmentId: string): boolean {
  if (!vn.accidentals || !vn.originalNotes) return false;
  const idx = vn.originalNotes.findIndex(n => n.fragmentId === fragmentId);
  if (idx === -1) return false;
  return vn.accidentals.some(acc => acc.index === idx);
}

export default HorizontalNotesView;
