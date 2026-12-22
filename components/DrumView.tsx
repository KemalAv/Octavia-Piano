import React, { useEffect, useRef, useState } from 'react';
import { ActiveMidiNoteInfo, MidiNotePlaybackItem, DrumPadConfig, ThemeSettings, FreePlayLiveNote } from '../types';
import { DRUM_KEYBOARD_MAP, DRUM_PADS, BOTTOM_DRUM_PADS } from '../constants';
import { getDynamicFromVelocity, getVelocityOutlineColor, getPointerInElement } from '../utils';
import { computeClosedHatRanges, ClosedHatRange } from '../closedHiHat';


interface DrumViewProps {
    currentTimeMs: number;
    playbackData: MidiNotePlaybackItem[];
    liveNotes?: FreePlayLiveNote[];
    activePlaybackNotes: Map<string, ActiveMidiNoteInfo>;
    userActiveKeys: Set<number>;
    noteSpeedMultiplier: number;
    drumInputMode?: 'midi' | 'non-midi';
    onPadDown?: (padId: string) => void;
    onPadUp?: (padId: string) => void;
    themeSettings: ThemeSettings;
    zoomDirection?: 'normal' | 'reverse';
    zoomScale?: number;
    isPaused?: boolean;
    onSeek?: (timeMs: number) => void;
    drumTyperPadOpacity?: number;
    waitMode?: string;
    resolutionScale?: number;
    showDynamics?: boolean;
    showApproachCircles?: boolean;
    hasBottomDrumKit?: boolean;
    /** Laid over another game view, full size: only the pads are drawn, and only a touch on a pad is taken
     *  (every other touch goes through to the view underneath). The drum typer acts purely as the controller. */
    overlay?: boolean;
    /** overlay only: how visible the pads are (percent) */
    overlayOpacity?: number;
    barLines?: number[];
    unitsPerBar?: number;
    unitsPerBeat?: number;
}

// Binary search helper to find starting note index in O(log N) time
const _noteMaxDurCache = new WeakMap<object, { len: number; maxDur: number }>();
function findNoteStartIndex<T extends { timeMs: number; durationMs?: number }>(
  noteList: T[],
  targetMinTimeMs: number
): number {
  const len = noteList.length;
  if (len === 0) return 0;
  let cached = _noteMaxDurCache.get(noteList);
  if (!cached || cached.len !== len) {
    let maxDur = 0;
    for (let i = 0; i < len; i++) {
      const d = noteList[i].durationMs || 0;
      if (d > maxDur) maxDur = d;
    }
    cached = { len, maxDur };
    _noteMaxDurCache.set(noteList, cached);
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

export const DrumView: React.FC<DrumViewProps> = React.memo(({
    currentTimeMs,
    playbackData,
    barLines = [],
    unitsPerBar = 32,
    unitsPerBeat = 8,
    liveNotes = [],
    activePlaybackNotes,
    userActiveKeys,
    noteSpeedMultiplier,
    drumInputMode = 'non-midi',
    onPadDown,
    onPadUp,
    themeSettings,
    zoomDirection = 'normal',
    zoomScale = 1,
    isPaused = false,
    onSeek,
    drumTyperPadOpacity = 100,
    waitMode = 'strict',
    resolutionScale = 1.0,
    showDynamics = false,
    showApproachCircles = true,
    overlay = false,
    overlayOpacity = 100,
}) => {
    // (the overlay uses the full drum typer layout; the half-screen kit layout is only for the old bottom kit)
    const typerLayout = showApproachCircles || overlay;
    const currentPads = typerLayout ? DRUM_PADS : BOTTOM_DRUM_PADS;

    const MIDI_TO_PAD_MAP = React.useMemo(() => {
        const map = new Map<number, DrumPadConfig>();
        currentPads.forEach(pad => {
            pad.midiNotes.forEach(note => {
                map.set(note, pad);
            });
        });
        return map;
    }, [currentPads]);

    const PAD_TO_KEYS_MAP = React.useMemo(() => {
        const map = new Map<string, string[]>();
        Object.entries(DRUM_KEYBOARD_MAP).forEach(([key, midi]) => {
            const pad = MIDI_TO_PAD_MAP.get(midi);
            if (pad) {
                const existing = map.get(pad.id) || [];
                map.set(pad.id, [...existing, key.toUpperCase()]);
            }
        });
        return map;
    }, [MIDI_TO_PAD_MAP]);

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

    const approachDurationMsRef = useRef(1000 / (noteSpeedMultiplier * 1.8));

    useEffect(() => {
        approachDurationMsRef.current = 1000 / (noteSpeedMultiplier * 1.8);
    }, [noteSpeedMultiplier]);

    const currentTimeMsRef = useRef(currentTimeMs);
    const playbackDataRef = useRef(playbackData);
    const closedRangesRef = useRef<ClosedHatRange[]>([]);
    useEffect(() => {
        closedRangesRef.current = computeClosedHatRanges(playbackData, barLines, unitsPerBar, unitsPerBeat);
    }, [playbackData, barLines, unitsPerBar, unitsPerBeat]);
    const liveNotesRef = useRef(liveNotes);
    const activePlaybackNotesRef = useRef(activePlaybackNotes);
    const userActiveKeysRef = useRef(userActiveKeys);

    useEffect(() => {
        currentTimeMsRef.current = currentTimeMs;
        playbackDataRef.current = playbackData;
        liveNotesRef.current = liveNotes;
        activePlaybackNotesRef.current = activePlaybackNotes;
        userActiveKeysRef.current = userActiveKeys;
    }, [currentTimeMs, playbackData, liveNotes, activePlaybackNotes, userActiveKeys]);

    useEffect(() => {

        const updateDimensions = () => {
            if (canvasRef.current && canvasRef.current.parentElement) {
                setDimensions({
                    width: canvasRef.current.parentElement.clientWidth,
                    height: canvasRef.current.parentElement.clientHeight
                });
            }
        };

        updateDimensions();

        window.addEventListener('resize', updateDimensions);

        return () => window.removeEventListener('resize', updateDimensions);

    }, []);

    const activePointersRef = useRef<Map<number, string>>(new Map());
    const containerRef = useRef<HTMLDivElement>(null);
    // latest handlers for the native listeners below (they are attached once)
    const handlersRef = useRef<{ down: (e: any) => void; move: (e: any) => void; up: (e: any) => void; hit: (x: number, y: number) => boolean }>({
        down: () => {}, move: () => {}, up: () => {}, hit: () => false,
    });
    const dragRef = useRef<{ isDragging: boolean; startX: number; startTime: number } | null>(null);

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const pt = getPointerInElement(canvas, e.clientX, e.clientY);
        // Exact normalized position mapped directly to logical dimensions
        const x = (pt.x / pt.width) * dimensions.width;
        const y = (pt.y / pt.height) * dimensions.height;

        const layoutScale = typerLayout ? 0.82 : 0.94;
        const centerX = dimensions.width / 2;
        const centerY = dimensions.height / 2;

        // Size scaled proportionally based on width and height
        const minDim = Math.min(dimensions.width, dimensions.height);
        const r = typerLayout
            ? Math.max(0.11 * dimensions.height, Math.min(0.15 * minDim, 50))
            : Math.max(0.135 * dimensions.height, Math.min(0.20 * minDim, 58));

        let bestPad: { id: string; distSq: number } | null = null;

        for (const pad of currentPads) {
            const cx = centerX + (pad.x * dimensions.width - centerX) * layoutScale;
            const cy = centerY + (pad.y * dimensions.height - centerY) * layoutScale;
            const padR = pad.id === 'bass'
                ? r * 1.25
                : r;

            // Generous touch hitbox: covers circle and extends slightly downward to include label/keys
            const touchRadiusX = padR * 1.35 + 12;
            const touchRadiusY = padR * 1.45 + 16;
            const touchCenterY = cy + Math.min(10, padR * 0.18);

            const dx = x - cx;
            const dy = y - touchCenterY;

            const normDistSq = (dx * dx) / (touchRadiusX * touchRadiusX) + (dy * dy) / (touchRadiusY * touchRadiusY);

            if (normDistSq <= 1.0) {
                if (!bestPad || normDistSq < bestPad.distSq) {
                    bestPad = { id: pad.id, distSq: normDistSq };
                }
            }
        }

        if (bestPad) {
            if (onPadDown) {
                activePointersRef.current.set(e.pointerId, bestPad.id);
                onPadDown(bestPad.id);
            }
        } else if (isPaused && !overlay) {
            dragRef.current = {
                isDragging: true,
                startX: e.clientX,
                startTime: currentTimeMs
            };
        }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (dragRef.current && dragRef.current.isDragging && onSeek) {
            const canvas = canvasRef.current;
            let scaleX = 1;
            if (canvas) {
                const rect = canvas.getBoundingClientRect();
                scaleX = rect.width / (canvas as HTMLElement).offsetWidth;
            }
            const deltaX = (e.clientX - dragRef.current.startX) / scaleX;
            const pixelsPerMillisecond = 1000 / approachDurationMsRef.current;
            const deltaTime = -deltaX / (pixelsPerMillisecond || 0.5);
            onSeek(dragRef.current.startTime + deltaTime);
            return;
        }

        // Support sliding / dragging across pads on touch screen with hysteresis
        if ((!isPaused || overlay) && onPadDown && onPadUp) {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const pt = getPointerInElement(canvas, e.clientX, e.clientY);
            const x = (pt.x / pt.width) * dimensions.width;
            const y = (pt.y / pt.height) * dimensions.height;

            const layoutScale = typerLayout ? 0.82 : 0.94;
            const centerX = dimensions.width / 2;
            const centerY = dimensions.height / 2;
            const minDim = Math.min(dimensions.width, dimensions.height);
            const r = typerLayout
                ? Math.max(0.11 * dimensions.height, Math.min(0.15 * minDim, 50))
                : Math.max(0.135 * dimensions.height, Math.min(0.20 * minDim, 58));

            let bestPadId: string | null = null;
            let minDistSq = Infinity;

            for (const pad of currentPads) {
                const cx = centerX + (pad.x * dimensions.width - centerX) * layoutScale;
                const cy = centerY + (pad.y * dimensions.height - centerY) * layoutScale;
                const padR = pad.id === 'bass' ? r * 1.25 : r;

                const touchRadiusX = padR * 1.35 + 12;
                const touchRadiusY = padR * 1.45 + 16;
                const touchCenterY = cy + Math.min(10, padR * 0.18);

                const dx = x - cx;
                const dy = y - touchCenterY;
                const normDistSq = (dx * dx) / (touchRadiusX * touchRadiusX) + (dy * dy) / (touchRadiusY * touchRadiusY);

                if (normDistSq <= 1.0 && normDistSq < minDistSq) {
                    minDistSq = normDistSq;
                    bestPadId = pad.id;
                }
            }

            const currentActivePadId = activePointersRef.current.get(e.pointerId);

            // If pointer is already active on a pad, keep it held with generous hysteresis
            if (currentActivePadId) {
                const currentPad = currentPads.find(p => p.id === currentActivePadId);
                let isStillOnCurrent = false;
                if (currentPad) {
                    const cx = centerX + (currentPad.x * dimensions.width - centerX) * layoutScale;
                    const cy = centerY + (currentPad.y * dimensions.height - centerY) * layoutScale;
                    const padR = currentPad.id === 'bass' ? r * 1.25 : r;
                    const touchRadiusX = padR * 1.55 + 18;
                    const touchRadiusY = padR * 1.65 + 22;
                    const touchCenterY = cy + Math.min(10, padR * 0.18);
                    const dx = x - cx;
                    const dy = y - touchCenterY;
                    const curDistSq = (dx * dx) / (touchRadiusX * touchRadiusX) + (dy * dy) / (touchRadiusY * touchRadiusY);
                    if (curDistSq <= 1.0) {
                        isStillOnCurrent = true;
                    }
                }

                if (!isStillOnCurrent && bestPadId && bestPadId !== currentActivePadId) {
                    onPadUp(currentActivePadId);
                    activePointersRef.current.set(e.pointerId, bestPadId);
                    onPadDown(bestPadId);
                }
            } else if (bestPadId) {
                activePointersRef.current.set(e.pointerId, bestPadId);
                onPadDown(bestPadId);
            }
        }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const padId = activePointersRef.current.get(e.pointerId);
        if (padId && onPadUp) {
            onPadUp(padId);
            activePointersRef.current.delete(e.pointerId);
        }
        if (dragRef.current) {
            dragRef.current.isDragging = false;
        }
    };

    const handlePointerLeave = (e: React.PointerEvent<HTMLCanvasElement>) => {
        // Do not prematurely cancel on touch boundary crossing
        if (e.pointerType === 'touch') return;

        const padId = activePointersRef.current.get(e.pointerId);
        if (padId && onPadUp) {
            onPadUp(padId);
            activePointersRef.current.delete(e.pointerId);
        }
        if (dragRef.current) {
            dragRef.current.isDragging = false;
        }
    };

    const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const padId = activePointersRef.current.get(e.pointerId);
        if (padId && onPadUp) {
            onPadUp(padId);
            activePointersRef.current.delete(e.pointerId);
        }
        if (dragRef.current) {
            dragRef.current.isDragging = false;
        }
    };

    /** is this screen point on a pad? (the same hit test as a touch) */
    const isOnPad = (clientX: number, clientY: number): boolean => {
        const canvas = canvasRef.current;
        if (!canvas || !dimensions.width) return false;
        const pt = getPointerInElement(canvas, clientX, clientY);
        const x = (pt.x / pt.width) * dimensions.width;
        const y = (pt.y / pt.height) * dimensions.height;
        const layoutScale = typerLayout ? 0.82 : 0.94;
        const centerX = dimensions.width / 2;
        const centerY = dimensions.height / 2;
        const minDim = Math.min(dimensions.width, dimensions.height);
        const r = typerLayout
            ? Math.max(0.11 * dimensions.height, Math.min(0.15 * minDim, 50))
            : Math.max(0.135 * dimensions.height, Math.min(0.20 * minDim, 58));
        for (const pad of currentPads) {
            const cx = centerX + (pad.x * dimensions.width - centerX) * layoutScale;
            const cy = centerY + (pad.y * dimensions.height - centerY) * layoutScale;
            const padR = pad.id === 'bass' ? r * 1.25 : r;
            const tx = padR * 1.35 + 12;
            const ty = padR * 1.45 + 16;
            const dx = x - cx;
            const dy = y - (cy + Math.min(10, padR * 0.18));
            if ((dx * dx) / (tx * tx) + (dy * dy) / (ty * ty) <= 1) return true;
        }
        return false;
    };
    handlersRef.current = { down: handlePointerDown, move: handlePointerMove, up: handlePointerUp, hit: isOnPad };

    // Overlay: the canvas lets every touch through, so these listeners (before the view underneath sees the event) take the touches that start on a pad - and everything that follows
    // them (sliding across pads, release) - and leave all the others alone.
    useEffect(() => {
        if (!overlay) return;
        // (on the document: the view underneath is not inside this component, so only a listener above
        // both sees the touch first)
        const host: Document = document;
        const owned = new Set<number>();
        const onDown = (e: PointerEvent) => {
            // a button or a control on top of the game is its own
            if ((e.target as Element | null)?.closest?.('button, a, input, select, textarea, [role="button"], [role="slider"]')) return;
            if (!handlersRef.current.hit(e.clientX, e.clientY)) return;
            owned.add(e.pointerId);
            e.stopPropagation();
            e.preventDefault();
            handlersRef.current.down(e);
        };
        const onMove = (e: PointerEvent) => {
            if (!owned.has(e.pointerId)) {
                // a finger (or button) already down that slides onto a pad plays it too
                if (e.buttons === 0 && e.pointerType === 'mouse') return;
                if (!handlersRef.current.hit(e.clientX, e.clientY)) return;
                owned.add(e.pointerId);
            }
            e.stopPropagation();
            handlersRef.current.move(e);
        };
        const onUp = (e: PointerEvent) => {
            if (!owned.has(e.pointerId)) return;
            owned.delete(e.pointerId);
            e.stopPropagation();
            handlersRef.current.up(e);
        };
        host.addEventListener('pointerdown', onDown, true);
        host.addEventListener('pointermove', onMove, true);
        host.addEventListener('pointerup', onUp, true);
        host.addEventListener('pointercancel', onUp, true);
        return () => {
            host.removeEventListener('pointerdown', onDown, true);
            host.removeEventListener('pointermove', onMove, true);
            host.removeEventListener('pointerup', onUp, true);
            host.removeEventListener('pointercancel', onUp, true);
        };
    }, [overlay]);

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
        if (!isPaused || !onSeek) return;
        const delta = e.deltaX || e.deltaY;
        const pixelsPerMillisecond = 1000 / approachDurationMsRef.current;
        const deltaTime = delta / (pixelsPerMillisecond || 0.5);
        onSeek(currentTimeMs + deltaTime);
    };

    useEffect(() => {

        const canvas = canvasRef.current;
        if (!canvas) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const dpr = (window.devicePixelRatio || 1) * (resolutionScale || 1.0);

        canvas.width = dimensions.width * dpr;
        canvas.height = dimensions.height * dpr;

        ctx.scale(dpr, dpr);

        const layoutScale = typerLayout ? 0.82 : 0.94;
        const minDim = Math.min(dimensions.width, dimensions.height);
        const padRadius = typerLayout
            ? Math.max(0.11 * dimensions.height, Math.min(0.15 * minDim, 50))
            : Math.max(0.135 * dimensions.height, Math.min(0.20 * minDim, 58));

        const drawIcon = (padId: string, cx: number, cy: number, r: number) => {

    ctx.save();
    ctx.translate(cx, cy);

    ctx.lineWidth = 2;
    ctx.strokeStyle = "#e2e8f0";

    switch (padId) {

        case "bass":

            const kickR = r * 0.4;

            // bass drum shell
            ctx.beginPath();
            ctx.arc(0, 0, kickR, 0, Math.PI * 2);
            ctx.stroke();

            // bass drum head (inner circle)
            ctx.beginPath();
            ctx.arc(0, 0, kickR * 0.8, 0, Math.PI * 2);
            ctx.setLineDash([2, 2]);
            ctx.stroke();
            ctx.setLineDash([]);

            // bass hole
            ctx.beginPath();
            ctx.arc(kickR * 0.4, kickR * 0.3, kickR * 0.15, 0, Math.PI * 2);
            ctx.fillStyle = "#475569";
            ctx.fill();

            // pedal detail (simplified and smaller)
            ctx.beginPath();
            ctx.rect(-kickR * 0.5, kickR * 0.4, kickR * 0.3, kickR * 0.4);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(-kickR * 0.35, kickR * 0.4);
            ctx.lineTo(-kickR * 0.35, kickR * 0.1);
            ctx.stroke();

            break;

        case "snare":

            ctx.beginPath();
            ctx.rect(-r * 0.45, -r * 0.25, r * 0.9, r * 0.5);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(-r * 0.45, 0);
            ctx.lineTo(r * 0.45, 0);
            ctx.stroke();

            // snare wires
            ctx.save();
            ctx.globalAlpha = 0.5;
            for (let i = -3; i <= 3; i++) {
                ctx.beginPath();
                ctx.moveTo(-r * 0.3, i * 2);
                ctx.lineTo(r * 0.3, i * 2);
                ctx.stroke();
            }
            ctx.restore();

            break;

        case "high_tom":
        case "low_tom":
        case "floor_tom":

            // tom drum shell
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
            ctx.stroke();

            // drum head
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
            ctx.stroke();

            // lugs
            for (let i = 0; i < 6; i++) {
                const angle = (i / 6) * Math.PI * 2;
                ctx.beginPath();
                ctx.rect(
                    Math.cos(angle) * r * 0.47 - 2,
                    Math.sin(angle) * r * 0.47 - 2,
                    4,
                    4
                );
                ctx.fillStyle = "#e2e8f0";
                ctx.fill();
            }

            break;

        case "hihat":

    const gap = r * 0.08; // jarak antar cymbal lebih kecil
    const cymbalR = r * 0.42;

    ctx.beginPath();
    ctx.arc(0, -gap, cymbalR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, gap, cymbalR, 0, Math.PI * 2);
    ctx.stroke();

    break;

        case "hihat_foot":

            ctx.beginPath();
            ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(0, -r * 0.45);
            ctx.lineTo(0, r * 0.45);
            ctx.stroke();

            break;

        case "crash":
        case "ride":

            ctx.beginPath();
            ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
            ctx.stroke();

            // center hole
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.05, 0, Math.PI * 2);
            ctx.stroke();

            // shimmer lines
            for (let i = 0; i < 8; i++) {
                const angle = (i / 8) * Math.PI * 2;
                ctx.beginPath();
                ctx.moveTo(Math.cos(angle) * r * 0.1, Math.sin(angle) * r * 0.1);
                ctx.lineTo(Math.cos(angle) * r * 0.45, Math.sin(angle) * r * 0.45);
                ctx.save();
                ctx.globalAlpha = 0.3;
                ctx.stroke();
                ctx.restore();
            }

            break;

    }

    ctx.restore();

};

        let animationFrameId: number;

        const render = () => {

            ctx.clearRect(0, 0, dimensions.width, dimensions.height);

            const currentMs = currentTimeMsRef.current;
            const currentPlaybackData = playbackDataRef.current;
            const currentLiveNotes = liveNotesRef.current;
            const currentActiveNotes = activePlaybackNotesRef.current;
            const currentUserKeys = userActiveKeysRef.current;

            const centerX = dimensions.width / 2;
            const centerY = dimensions.height / 2;

            const padApproachingMaxProgress = new Map<string, number>();
            const visibleNotes: MidiNotePlaybackItem[] = [];
            if (currentPlaybackData.length > 0) {
                // Find starting note that could be visible (timeMs is close to currentMs)
                const startIndex = findNoteStartIndex(currentPlaybackData, currentMs);
                const maxNoteTime = currentMs + approachDurationMsRef.current;
                
                for (let i = startIndex; i < currentPlaybackData.length; i++) {
                    const note = currentPlaybackData[i];
                    if (note.timeMs > maxNoteTime) break;
                    
                    const timeUntilHit = note.timeMs - currentMs;
                    if (timeUntilHit > 0 && timeUntilHit <= approachDurationMsRef.current) {
                        const pad = MIDI_TO_PAD_MAP.get(note.midi);
                        if (pad) {
                            const progress = 1 - (timeUntilHit / approachDurationMsRef.current);
                            const currentMax = padApproachingMaxProgress.get(pad.id) || 0;
                            padApproachingMaxProgress.set(pad.id, Math.max(currentMax, progress));
                        }
                        visibleNotes.push(note);
                    }
                }
            }

            const activePads = currentPads;

            activePads.forEach(pad => {
                const cx = centerX + (pad.x * dimensions.width - centerX) * layoutScale;
                const cy = centerY + (pad.y * dimensions.height - centerY) * layoutScale;

                const r = pad.id === 'bass'
                    ? padRadius * 1.25
                    : padRadius;
                
                const approachingProgress = showApproachCircles ? (padApproachingMaxProgress.get(pad.id) || 0) : 0;
                const baseOpacity = overlay ? overlayOpacity / 100 : showApproachCircles ? (drumTyperPadOpacity / 100) : 1;
                const finalPadOpacity = Math.max(baseOpacity, approachingProgress);

                let isUserActive = false;
                let isPlaybackActive = false;

                for (const note of pad.midiNotes) {
                    if (currentUserKeys.has(note)) {
                        isUserActive = true;
                        break;
                    }
                }

                const isAutoMode = waitMode === 'off';
                if (!isUserActive && isAutoMode) {
                    for (const info of currentActiveNotes.values()) {
                        if (pad.midiNotes.includes(info.midi)) {
                            isPlaybackActive = true;
                            break;
                        }
                    }
                }

                // Autoplay: the hi-hat foot pad stays lit for the whole closed hi-hat slider.
                if (!isUserActive && isAutoMode && pad.id === 'hihat_foot' && closedRangesRef.current.some(r => currentMs >= r.start && currentMs <= r.end)) {
                    isPlaybackActive = true;
                }

                const isActive = isUserActive || isPlaybackActive;

                ctx.save();
                ctx.globalAlpha = finalPadOpacity;

                ctx.beginPath();
                ctx.arc(cx, cy, r, 0, Math.PI * 2);
                
                if (isActive) {
                    ctx.strokeStyle = themeSettings.hitNoteColor;
                } else {
                    ctx.strokeStyle = '#8b5cf6';
                }
                
                ctx.lineWidth = isActive ? 6 : 4;
                ctx.stroke();

                if (drumInputMode === 'non-midi') {
                    const keys = PAD_TO_KEYS_MAP.get(pad.id);
                    if (keys) {
                        ctx.fillStyle = isActive ? '#ffffff' : '#22d3ee';
                        ctx.font = 'bold 12px "JetBrains Mono", monospace';
                        ctx.fillText(`[${keys.join('/')}]`, cx, cy + r + 26);
                    }
                }

                if (isActive) {
                    ctx.beginPath();
                    ctx.arc(cx, cy, r, 0, Math.PI * 2);
                    ctx.fillStyle = themeSettings.hitNoteColor;
                    ctx.save();
                    ctx.globalAlpha = (isUserActive ? 0.4 : 0.25) * finalPadOpacity;
                    ctx.fill();
                    ctx.restore();
                }

                drawIcon(pad.id, cx, cy, r);

                ctx.fillStyle = isActive ? '#ffffff' : '#e2e8f0';
                ctx.font = 'bold 10px "Exo 2", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(pad.name, cx, cy + r + 12);
                
                ctx.restore();
            });

            // Closed hi-hat slider: two rings joined by a short body, like an osu! slider. The head sits on the
            // hi-hat foot pad, the tail towards the bass pad; how far it reaches depends on how long the
            // slider lasts (full distance at two beats), so a short slider stays short.
            const sliderPads = (() => {
                const foot = currentPads.find(p => p.id === 'hihat_foot');
                if (!foot) return null;
                const bass = currentPads.find(p => p.id === 'bass');
                const fx = centerX + (foot.x * dimensions.width - centerX) * layoutScale;
                const fy = centerY + (foot.y * dimensions.height - centerY) * layoutScale;
                const bx = bass ? centerX + (bass.x * dimensions.width - centerX) * layoutScale : fx + padRadius * 4;
                const by = bass ? centerY + (bass.y * dimensions.height - centerY) * layoutScale : fy;
                return { fx, fy, bx, by };
            })();
            // Closed hi-hat slider: one ring on the hi-hat foot pad (filled band between `inner` and `outer`).
            const drawSlider = (_range: unknown, outer: number, inner: number, op: number) => {
                if (!sliderPads) return;
                const { fx, fy } = sliderPads;
                ctx.save();
                ctx.beginPath();
                ctx.arc(fx, fy, outer, 0, Math.PI * 2);
                ctx.arc(fx, fy, inner, 0, Math.PI * 2, true);
                ctx.fillStyle = `rgba(255,0,255,${0.4 * op})`;
                ctx.fill('evenodd');
                ctx.strokeStyle = `rgba(255,0,255,${op})`;
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(fx, fy, outer, 0, Math.PI * 2);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(fx, fy, inner, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            };
            {
                // (not on the overlay: it is only the controller there, the slider belongs to the game view)
                const active = sliderPads && !overlay ? closedRangesRef.current.find(r => currentMs >= r.start && currentMs <= r.end) : undefined;
                if (active) {
                    const pr = padRadius;
                    const holdR = pr * 2;
                    const shrinkMs = Math.max(1, Math.min(approachDurationMsRef.current, active.end - active.start));
                    const k = Math.min(1, Math.max(0, (currentMs - (active.end - shrinkMs)) / shrinkMs));
                    drawSlider(active, holdR + (pr - holdR) * k, pr, 1);
                }
            }

            if (showApproachCircles) {
                visibleNotes.forEach(note => {

                const pad = MIDI_TO_PAD_MAP.get(note.midi);

                if (!pad) return;

                const timeUntilHit = note.timeMs - currentMs;

                const progress = 1 - (timeUntilHit / approachDurationMsRef.current);

                if (timeUntilHit <= approachDurationMsRef.current && timeUntilHit > 0) {

                    const cx = centerX + (pad.x * dimensions.width - centerX) * layoutScale;
                    const cy = centerY + (pad.y * dimensions.height - centerY) * layoutScale;

                    // Scaled size for pads in Drum Typer
                    const baseR = pad.id === 'bass'
                        ? padRadius * 1.25
                        : padRadius;
                    const maxR = baseR / zoomScale;

                    let currentR: number;

                    if (zoomDirection === 'reverse') {
                        currentR = Math.max(0.1 * maxR, progress * maxR * zoomScale);
                    } else {
                        currentR = Math.max(maxR * zoomScale, (2 - progress) * maxR * zoomScale);
                    }

                    const opacity = Math.min(1, progress * 2);

                    ctx.beginPath();
                    ctx.arc(cx, cy, currentR, 0, Math.PI * 2);
                    ctx.strokeStyle = showDynamics ? getVelocityOutlineColor(note.velocity, opacity) : `rgba(34,211,238,${opacity})`;
                    ctx.lineWidth = 3;
                    ctx.stroke();
                }

                });
            }

            // The closed hi-hat slider starts with an approach that behaves like every other circle.
            if (showApproachCircles && sliderPads) {
                for (const range of closedRangesRef.current) {
                    const timeUntilHit = range.start - currentMs;
                    if (timeUntilHit > approachDurationMsRef.current) break;
                    if (timeUntilHit <= 0) continue;
                    const progress = 1 - (timeUntilHit / approachDurationMsRef.current);
                    // Entering: a thin band at the start of the approach (same size as every other approach
                    // circle, 2x the pad) that thickens inward onto the pad ring.
                    const outer = padRadius * 2;
                    const inner = padRadius + (outer * 0.8 - padRadius) * (1 - progress);
                    drawSlider(range, outer, inner, Math.min(1, progress * 2));
                }
            }

            currentLiveNotes.forEach(note => {
                const pad = MIDI_TO_PAD_MAP.get(note.midi);
                if (!pad) return;

                const timeSinceStart = currentMs - note.startTime;
                if (timeSinceStart >= 0 && (note.endTime === null || timeSinceStart <= (note.endTime - note.startTime) + 200)) {
                    const cx = centerX + (pad.x * dimensions.width - centerX) * layoutScale;
                    const cy = centerY + (pad.y * dimensions.height - centerY) * layoutScale;

                    const maxR = pad.id === 'bass'
                        ? padRadius * 1.25
                        : padRadius;

                    ctx.beginPath();
                    ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
                    ctx.strokeStyle = themeSettings.hitNoteColor;
                    ctx.lineWidth = 6;
                    ctx.stroke();
                }
            });

            animationFrameId = requestAnimationFrame(render);

        };

        render();

        return () => cancelAnimationFrame(animationFrameId);

    }, [dimensions, drumInputMode, themeSettings, waitMode, resolutionScale, showApproachCircles, overlay, overlayOpacity]);

    return (
        <div ref={containerRef} className={`w-full h-full relative overflow-hidden touch-none ${isPaused && !overlay ? 'cursor-ns-resize' : ''} ${overlay ? 'pointer-events-none' : ''}`}>

            <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerLeave}
                onPointerCancel={handlePointerCancel}
                onWheel={handleWheel}
                className="relative z-10"
                style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none', pointerEvents: overlay ? 'none' : undefined }}
            />

        </div>
    );

});