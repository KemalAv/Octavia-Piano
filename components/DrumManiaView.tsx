import React, { useEffect, useRef, useState } from 'react';
import { ActiveMidiNoteInfo, MidiNotePlaybackItem, DrumPadConfig, ThemeSettings, FreePlayLiveNote } from '../types';
import { DRUM_KEYBOARD_MAP, DRUM_PADS } from '../constants';
import { getDynamicFromVelocity, getVelocityOutlineColor, getPointerInElement } from '../utils';
import { computeClosedHatRanges, ClosedHatRange } from '../closedHiHat';


// Order from user request
const MANIA_PAD_ORDER = [
    'hihat_foot',
    'hihat',
    'crash',
    'snare',
    'bass',
    'high_tom',
    'low_tom',
    'floor_tom',
    'ride'
];

interface DrumManiaViewProps {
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
    zoomScale?: number;
    barLines?: number[];
    unitsPerBar?: number;
    unitsPerBeat?: number;
    pixelsPerMillisecond?: number;
    isPaused?: boolean;
    onSeek?: (timeMs: number) => void;
    showPianoTilesBackground?: boolean;
    pianoTilesOpacity?: number;
    waitMode?: string;
    resolutionScale?: number;
    showDynamics?: boolean;
    hasBottomDrumKit?: boolean;
    /** the drum typer is laid over this view as the controller: its own pads are not drawn */
    hidePads?: boolean;
    /** perspective tilt of the whole view (notes and pads) in degrees; 0 = flat. The drum pads overlay is separate and stays flat. */
    tiltDeg?: number;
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

export const DrumManiaView: React.FC<DrumManiaViewProps> = React.memo(({
    currentTimeMs,
    playbackData,
    liveNotes = [],
    activePlaybackNotes,
    userActiveKeys,
    noteSpeedMultiplier,
    drumInputMode = 'non-midi',
    onPadDown,
    onPadUp,
    themeSettings,
    zoomScale = 1,
    barLines = [],
    unitsPerBar = 32,
    unitsPerBeat = 8,
    pixelsPerMillisecond = 0.5,
    isPaused = false,
    onSeek,
    showPianoTilesBackground = true,
    pianoTilesOpacity = 50,
    waitMode = 'strict',
    resolutionScale = 1.0,
    showDynamics = false,
    hasBottomDrumKit = false,
    hidePads = false,
    tiltDeg = 0,
}) => {
    const MIDI_TO_PAD_MAP = new Map<number, DrumPadConfig>();
    DRUM_PADS.forEach(pad => {
        pad.midiNotes.forEach(note => {
            MIDI_TO_PAD_MAP.set(note, pad);
        });
    });

    const PAD_TO_KEYS_MAP = new Map<string, string[]>();
    Object.entries(DRUM_KEYBOARD_MAP).forEach(([key, midi]) => {
        const pad = MIDI_TO_PAD_MAP.get(midi);
        if (pad) {
            const existing = PAD_TO_KEYS_MAP.get(pad.id) || [];
            PAD_TO_KEYS_MAP.set(pad.id, [...existing, key.toUpperCase()]);
        }
    });

    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

    const approachDurationMsRef = useRef(1000);

    useEffect(() => {
        approachDurationMsRef.current = 1000 / (noteSpeedMultiplier * 2);
    }, [noteSpeedMultiplier]);

    // Removed excessive logging for performance
    // useEffect(() => {
    //     console.log("DrumManiaView rendered", { currentTimeMs, playbackDataLength: playbackData.length, barLinesLength: barLines.length });
    // }, [currentTimeMs, playbackData, barLines]);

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
    const dragRef = useRef<{ isDragging: boolean; startY: number; startTime: number } | null>(null);

    const getPadLayout = () => {
        const padCount = MANIA_PAD_ORDER.length;
        const padWidth = dimensions.width / padCount;
        // When bottom drum kit is present, bring pads and hitbox close to the bottom boundary (no empty gap)
        const centerY = hasBottomDrumKit
            ? dimensions.height - 62
            : dimensions.height - 125;
        // Enlarge drum pads slightly (up to 46px radius or padWidth * 0.45)
        const r = Math.min(padWidth * 0.45, 46);

        return MANIA_PAD_ORDER.map((id, index) => {
            const pad = DRUM_PADS.find(p => p.id === id)!;
            const cx = (index + 0.5) * padWidth;
            const cy = centerY;

            return { ...pad, cx, cy, r };
        });
    };

    // The tilted plane squashes things vertically (by cos of the angle): the scene is drawn that much
    // taller (about the bottom edge) so pads and notes look round again after the tilt.
    const vComp = 1; // (the plane is stretched back with scaleY instead, see the root element)
    const unCompY = (y: number) => dimensions.height - (dimensions.height - y) / vComp;

    const getPadFromCoordinates = (x: number, y: number): string | null => {
        const padCount = MANIA_PAD_ORDER.length;
        if (padCount === 0 || dimensions.width <= 0) return null;
        const padWidth = dimensions.width / padCount;
        const centerY = hasBottomDrumKit
            ? dimensions.height - 62
            : dimensions.height - 125;
        const r = Math.min(padWidth * 0.45, 46);

        // Click zone only around the drum icon (icon circle and label area)
        // Leaving the lane area above free for scrolling/seeking
        const topBound = centerY - r * 1.35;
        const bottomBound = Math.min(dimensions.height, centerY + r * 1.45 + 18);

        if (y >= topBound && y <= bottomBound) {
            const colIndex = Math.floor(x / padWidth);
            if (colIndex >= 0 && colIndex < padCount) {
                return MANIA_PAD_ORDER[colIndex];
            }
        }
        return null;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        const pt = getPointerInElement(canvas, e.clientX, e.clientY);
        const x = (pt.x / pt.width) * dimensions.width;
        const y = unCompY((pt.y / pt.height) * dimensions.height);

        const padId = getPadFromCoordinates(x, y);

        if (padId) {
            if (onPadDown) {
                activePointersRef.current.set(e.pointerId, padId);
                onPadDown(padId);
            }
        } else if (isPaused) {
            dragRef.current = {
                isDragging: true,
                startY: e.clientY,
                startTime: currentTimeMs
            };
        }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (dragRef.current && dragRef.current.isDragging && onSeek) {
            const canvas = canvasRef.current;
            let scaleY = 1;
            if (canvas) {
                const rect = canvas.getBoundingClientRect();
                scaleY = rect.height / (canvas as HTMLElement).offsetHeight;
            }
            const deltaY = (e.clientY - dragRef.current.startY) / scaleY;
            const deltaTime = deltaY / pixelsPerMillisecond;
            onSeek(dragRef.current.startTime + deltaTime);
            return;
        }

        // Support sliding / dragging across mania lanes with lane hysteresis
        if (!isPaused && onPadDown && onPadUp) {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const pt = getPointerInElement(canvas, e.clientX, e.clientY);
            const x = (pt.x / pt.width) * dimensions.width;
            const y = unCompY((pt.y / pt.height) * dimensions.height);

            const padId = getPadFromCoordinates(x, y);
            const currentActivePadId = activePointersRef.current.get(e.pointerId);

            if (currentActivePadId) {
                const padCount = MANIA_PAD_ORDER.length;
                const padWidth = dimensions.width / padCount;
                const centerY = hasBottomDrumKit
                    ? dimensions.height - 62
                    : dimensions.height - 125;
                const r = Math.min(padWidth * 0.45, 46);
                const topBound = centerY - r * 1.45;
                const bottomBound = Math.min(dimensions.height, centerY + r * 1.55 + 20);

                const currentColIndex = MANIA_PAD_ORDER.indexOf(currentActivePadId);
                const minLaneX = currentColIndex * padWidth - padWidth * 0.20;
                const maxLaneX = (currentColIndex + 1) * padWidth + padWidth * 0.20;
                const isStillInLane = x >= minLaneX && x <= maxLaneX && y >= topBound && y <= bottomBound;

                if (!isStillInLane && padId && padId !== currentActivePadId) {
                    onPadUp(currentActivePadId);
                    activePointersRef.current.set(e.pointerId, padId);
                    onPadDown(padId);
                } else if (!isStillInLane && !padId) {
                    onPadUp(currentActivePadId);
                    activePointersRef.current.delete(e.pointerId);
                }
            } else if (padId) {
                activePointersRef.current.set(e.pointerId, padId);
                onPadDown(padId);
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

    const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
        if (!isPaused || !onSeek) return;
        const delta = e.deltaX || e.deltaY;
        const deltaTime = -delta / pixelsPerMillisecond;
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
        if (vComp !== 1) {
            ctx.translate(0, dimensions.height);
            ctx.scale(1, vComp);
            ctx.translate(0, -dimensions.height);
        }

        const drawIcon = (padId: string, cx: number, cy: number, r: number) => {
            ctx.save();
            ctx.translate(cx, cy);
            ctx.lineWidth = 2;
            ctx.strokeStyle = "#e2e8f0";

            switch (padId) {
                case "bass":
                    const kickR = r * 0.4;
                    ctx.beginPath();
                    ctx.arc(0, 0, kickR, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(0, 0, kickR * 0.8, 0, Math.PI * 2);
                    ctx.setLineDash([2, 2]);
                    ctx.stroke();
                    ctx.setLineDash([]);
                    ctx.beginPath();
                    ctx.arc(kickR * 0.4, kickR * 0.3, kickR * 0.15, 0, Math.PI * 2);
                    ctx.fillStyle = "#475569";
                    ctx.fill();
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
                    ctx.beginPath();
                    ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
                    ctx.stroke();
                    ctx.beginPath();
                    ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
                    ctx.stroke();
                    for (let i = 0; i < 6; i++) {
                        const angle = (i / 6) * Math.PI * 2;
                        ctx.beginPath();
                        ctx.rect(Math.cos(angle) * r * 0.47 - 2, Math.sin(angle) * r * 0.47 - 2, 4, 4);
                        ctx.fillStyle = "#e2e8f0";
                        ctx.fill();
                    }
                    break;
                case "hihat":
                    const gap = r * 0.08;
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
                    ctx.beginPath();
                    ctx.arc(0, 0, r * 0.05, 0, Math.PI * 2);
                    ctx.stroke();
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
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.restore();

            const currentMs = currentTimeMsRef.current;
            const currentPlaybackData = playbackDataRef.current;
            const currentActiveNotes = activePlaybackNotesRef.current;
            const currentUserKeys = userActiveKeysRef.current;

            const pads = getPadLayout();
            // Hitbox and horizontal strike line placed at the bottom edge of the inner concentric circle (pad.cy + pad.r * 0.7)
            const hitLineY = pads.length > 0 ? (pads[0].cy + pads[0].r * 0.7) : (dimensions.height - 97);

            // Perspective for the falling part only (pads and strike line stay flat): lanes narrow towards
            // the top like a tilted plane. d = distance above the strike line.
            const tiltRad = 0; // the perspective is applied to the whole view with CSS (see the root element below)
            const tiltOn = tiltRad > 0.01;
            const persp = (() => {
                const P = hitLineY * 3;
                const sinT = Math.sin(tiltRad), cosT = Math.cos(tiltRad);
                // the same plane as the piano view: a tilted plane stretched so the far end still reaches the top
                const sy = Math.min(1.5, 3 / (3 * cosT - sinT));
                const raw = (d: number) => (d * sy * cosT) / (1 + (d * sy * sinT) / P);
                const k = tiltOn ? hitLineY / raw(hitLineY) : 1; // the far end still reaches the top of the view
                const mx = dimensions.width / 2;
                return (x: number, y: number) => {
                    const d = hitLineY - y;
                    if (!tiltOn || d <= 0) return { x, y, s: 1, v: 1 };
                    const sc = 1 / (1 + (d * sy * sinT) / P);
                    // local vertical scale (how much a step along the plane is squashed): derivative of raw()
                    const v = Math.max(0.15, k * sy * cosT * sc * sc);
                    return { x: mx + (x - mx) * sc, y: hitLineY - k * raw(d), s: sc, v };
                };
            })();

            // Draw horizontal strike/hitbox guide line across all lanes
            ctx.save();
            ctx.shadowColor = 'rgba(139, 92, 246, 0.85)';
            ctx.shadowBlur = 12;
            ctx.beginPath();
            ctx.moveTo(0, hitLineY);
            ctx.lineTo(dimensions.width, hitLineY);
            ctx.strokeStyle = 'rgba(167, 139, 250, 0.9)'; // Radiant violet-cyan neon strike line
            ctx.lineWidth = 3;
            ctx.stroke();

            // Crisp inner white laser beam line
            ctx.shadowBlur = 0;
            ctx.beginPath();
            ctx.moveTo(0, hitLineY);
            ctx.lineTo(dimensions.width, hitLineY);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.restore();

            // Vertical divider lines between the pads (no lane tint: the piano-tile backgrounds are not used in drum mode)
            {
                const laneW = dimensions.width / pads.length;
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
                ctx.lineWidth = 1;
                const topY = -dimensions.height * Math.max(1, vComp); // reaches past the top even when the scene is drawn taller
                ctx.beginPath();
                for (let index = 0; index <= pads.length; index++) {
                    const lx = Math.round(index * laneW) + 0.5;
                    ctx.moveTo(lx, topY);
                    ctx.lineTo(lx, dimensions.height);
                }
                ctx.stroke();
                ctx.restore();
            }

            // Draw bar lines
            const bufferMs = 50 / pixelsPerMillisecond;
            const minBarTime = currentMs - bufferMs;
            const maxBarTime = currentMs + (dimensions.height / pixelsPerMillisecond) + bufferMs;

            const defaultNoteRadius = pads.length > 0 ? pads[0].r * 0.6 : 20;

            barLines.forEach((barTime, index) => {
                if (barTime < minBarTime || barTime > maxBarTime) return;
                // Bar line sits on the leading (bottom) edge of a note that starts on this beat
                const y = hitLineY - (barTime - currentMs) * pixelsPerMillisecond;
                if (y >= 0 && y <= dimensions.height) {
                    ctx.beginPath();
                    const bl = persp(0, y), br = persp(dimensions.width, y);
                    ctx.moveTo(bl.x, bl.y);
                    ctx.lineTo(br.x, br.y);
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'; // Fainter bar lines
                    ctx.lineWidth = 1;
                    ctx.stroke();
                }
            });

            // Draw pads
            pads.forEach(pad => {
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

                ctx.beginPath();
                ctx.arc(pad.cx, pad.cy, pad.r, 0, Math.PI * 2);

                if (isActive) {
                    ctx.strokeStyle = themeSettings.hitNoteColor;
                } else {
                    ctx.strokeStyle = '#8b5cf6';
                }

                ctx.lineWidth = isActive ? 6 : 4;
                ctx.stroke();

                if (isActive) {
                    ctx.beginPath();
                    ctx.arc(pad.cx, pad.cy, pad.r, 0, Math.PI * 2);
                    ctx.fillStyle = themeSettings.hitNoteColor;
                    ctx.save();
                    ctx.globalAlpha = (isUserActive ? 0.4 : 0.25);
                    ctx.fill();
                    ctx.restore();
                }

                // Draw inner concentric indicator at pad center
                ctx.beginPath();
                ctx.arc(pad.cx, pad.cy, pad.r * 0.7, 0, Math.PI * 2);
                ctx.strokeStyle = isActive ? themeSettings.hitNoteColor : 'rgba(255, 255, 255, 0.2)';
                ctx.lineWidth = 2;
                ctx.stroke();

                if (isActive) {
                    ctx.beginPath();
                    ctx.arc(pad.cx, pad.cy, pad.r * 0.7, 0, Math.PI * 2);
                    // Match theme hit color
                    const hc = themeSettings.hitNoteColor;
                    ctx.fillStyle = hc.length === 7 ? hc + '4d' : hc;
                    ctx.fill();
                }

                drawIcon(pad.id, pad.cx, pad.cy, pad.r);

                // Draw labels (only if not pushed to the very bottom boundary)
                if (!hasBottomDrumKit) {
                    ctx.fillStyle = isActive ? '#ffffff' : '#e2e8f0';
                    ctx.font = 'bold 9px "Exo 2", sans-serif'; // Slightly smaller font to fit
                    ctx.textAlign = 'center';
                    ctx.fillText(pad.name, pad.cx, pad.cy + pad.r + 10);

                    if (drumInputMode === 'non-midi') {
                        const keys = PAD_TO_KEYS_MAP.get(pad.id);
                        if (keys) {
                            ctx.fillStyle = isActive ? '#34d399' : '#22d3ee'; // Greener for active
                            ctx.font = 'bold 10px "JetBrains Mono", monospace';
                            ctx.fillText(`[${keys.join('/')}]`, pad.cx, pad.cy + pad.r + 22);
                        }
                    }
                }
            });

            // Draw falling notes
            // Efficiently find visible notes using binary search with dynamic and precise boundaries
            const minNoteTime = currentMs - (pixelsPerMillisecond > 0 ? 200 / pixelsPerMillisecond : 1000);
            const maxNoteTime = currentMs + (pixelsPerMillisecond > 0 ? (hitLineY + 100) / pixelsPerMillisecond : 2000);

            const startIndex = currentPlaybackData.length > 0 ? findNoteStartIndex(currentPlaybackData, minNoteTime) : 0;

            const visibleNotes: MidiNotePlaybackItem[] = [];
            for (let i = startIndex; i < currentPlaybackData.length; i++) {
                const note = currentPlaybackData[i];
                if (note.timeMs > maxNoteTime) break;
                visibleNotes.push(note);
            }

            const closedRanges = closedRangesRef.current;
            // Closed hi-hat state: the foot lane holds a slider from the first closed hit until a bar
            // passes without one, or a lone hi-hat foot note releases it.
            {
                const footPad = pads.find(p => p.id === 'hihat_foot');
                if (footPad) {
                    const r = footPad.r * 0.6;
                    for (const range of closedRanges) {
                        const yHead = hitLineY - (range.start - currentMs) * pixelsPerMillisecond - r;
                        const yEnd = hitLineY - (range.end - currentMs) * pixelsPerMillisecond - r;
                        if (yHead < -50 || yEnd > dimensions.height + 50) {
                            if (yEnd > dimensions.height + 50) continue;
                            if (yHead < -50 && yEnd < -50) continue;
                        }
                        if (tiltOn) {
                            const edgeHead = yHead + r, edgeEnd = yEnd - r; // far end of the body, in flat coordinates
                            if (edgeHead < -200 && edgeEnd < -200) continue;
                            const pb = persp(footPad.cx, edgeHead), pt = persp(footPad.cx, Math.max(edgeEnd, -200));
                            const rb = r * pb.s, rt = r * pt.s;
                            ctx.save();
                            ctx.beginPath();
                            ctx.moveTo(pb.x - rb, pb.y - rb);
                            ctx.lineTo(pt.x - rt, pt.y + rt);
                            ctx.arc(pt.x, pt.y + rt, rt, Math.PI, Math.PI * 2);
                            ctx.lineTo(pb.x + rb, pb.y - rb);
                            ctx.arc(pb.x, pb.y - rb, rb, 0, Math.PI);
                            ctx.closePath();
                            ctx.fillStyle = 'rgba(168,0,168,0.55)';
                            ctx.fill();
                            ctx.strokeStyle = 'rgb(255,0,255)';
                            ctx.lineWidth = 3;
                            ctx.stroke();
                            ctx.restore();
                            ctx.beginPath();
                            ctx.arc(pb.x, pb.y - rb, rb, 0, Math.PI * 2);
                            ctx.fillStyle = 'rgba(34,211,238,1)';
                            ctx.fill();
                            ctx.strokeStyle = 'rgb(255,0,255)';
                            ctx.lineWidth = 3;
                            ctx.stroke();
                            continue;
                        }
                        // The head is at the bottom (it is hit first); the body reaches up to the end of the slider.
                        const top = Math.min(yEnd, yHead) - r;
                        const bodyBottom = yHead + r;
                        ctx.save();
                        ctx.beginPath();
                        ctx.roundRect(footPad.cx - r, top, r * 2, bodyBottom - top, r);
                        ctx.fillStyle = 'rgba(168,0,168,0.55)';
                        ctx.fill();
                        ctx.strokeStyle = 'rgb(255,0,255)';
                        ctx.lineWidth = 3;
                        ctx.stroke();
                        ctx.restore();
                        // round note at the start of the slider
                        if (yHead >= -50 && yHead <= dimensions.height + 50) {
                            ctx.beginPath();
                            ctx.arc(footPad.cx, yHead, r, 0, Math.PI * 2);
                            ctx.fillStyle = 'rgba(34,211,238,1)';
                            ctx.fill();
                            ctx.strokeStyle = 'rgb(255,0,255)';
                            ctx.lineWidth = 3;
                            ctx.stroke();
                        }
                    }
                }
            }

            visibleNotes.forEach(note => {
                const pad = pads.find(p => p.midiNotes.includes(note.midi));
                if (!pad) return;

                const timeUntilHit = note.timeMs - currentMs;
                const noteRadius = pad.r * 0.6;
                // The note's leading (bottom) edge reaches the hitbox line exactly when the note is hit
                const y = hitLineY - (timeUntilHit * pixelsPerMillisecond) - noteRadius;

                if (tiltOn) {
                    const pn = persp(pad.cx, y + noteRadius); // its leading edge, then drawn at the scale of that depth
                    const rn = noteRadius * pn.s;
                    const ry = rn * Math.max(0.4, Math.cos(tiltRad)); // a disc lying on the tilted plane is squashed
                    if (pn.y - ry < -50) return;
                    ctx.beginPath();
                    ctx.ellipse(pn.x, pn.y - ry, rn, ry, 0, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(34,211,238,1)`;
                    ctx.fill();
                    ctx.strokeStyle = showDynamics ? getVelocityOutlineColor(note.velocity) : 'rgba(255,255,255,1)';
                    ctx.lineWidth = showDynamics ? 2.5 : 2;
                    ctx.stroke();
                    return;
                }
                if (y >= -50 && y <= dimensions.height + 50) {
                    ctx.beginPath();
                    ctx.arc(pad.cx, y, noteRadius, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(34,211,238,1)`;
                    ctx.fill();
                    ctx.strokeStyle = showDynamics ? getVelocityOutlineColor(note.velocity) : 'rgba(255,255,255,1)';
                    ctx.lineWidth = showDynamics ? 2.5 : 2;
                    ctx.stroke();
                }
            });

            animationFrameId = requestAnimationFrame(render);
        };

        render();
        return () => cancelAnimationFrame(animationFrameId);
    }, [dimensions, drumInputMode, themeSettings, pixelsPerMillisecond, waitMode, resolutionScale, showPianoTilesBackground, pianoTilesOpacity, hasBottomDrumKit, hidePads, showDynamics, zoomScale, tiltDeg]);

    const cssTilt = tiltDeg > 0.5;
    return (
        <div
            className={`w-full h-full relative overflow-hidden touch-none ${isPaused ? 'cursor-ns-resize' : ''}`}
            {...(cssTilt ? { 'data-tilt-root': '1' } : null)}
            style={cssTilt ? (() => {
                // a plane tilted about its bottom edge and stretched so its far end lands on the top of the view
                const r = (tiltDeg * Math.PI) / 180;
                const sy = Math.min(2.2, 3 / (3 * Math.cos(r) - Math.sin(r)));
                return {
                    transform: `perspective(${Math.round(Math.max(dimensions.height, 300) * 3)}px) rotateX(${tiltDeg}deg) scaleY(${sy.toFixed(3)})`,
                    transformOrigin: '50% 100%',
                };
            })() : undefined}
        >
            <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerLeave}
                onPointerCancel={handlePointerCancel}
                onWheel={handleWheel}
                className="relative z-10"
                style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
            />
        </div>
    );
});
