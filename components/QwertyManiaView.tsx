import React, { useEffect, useRef, useState } from 'react';
import { ActiveMidiNoteInfo, MidiNotePlaybackItem, ThemeSettings, FreePlayLiveNote, QwertyLayout } from '../types';
import { FULL_KEYBOARD_LAYOUT, FULL_KEYBOARD_MAPPING, QWERTY_MINI_KEYBOARD_MAPPING, MIRP_KEYBOARD_MAPPING, KEY_CODES_TO_DISPLAY, VISUAL_NOTE_CAP_MS, DRUM_KEYBOARD_MAP, DRUM_PADS } from '../constants';
import { formatKeySignatureForDisplay, getVelocityOutlineColor, getOptimalKeyTranspose } from '../utils';

interface QwertyManiaViewProps {
    currentTimeMs: number;
    playbackData: MidiNotePlaybackItem[];
    liveNotes?: FreePlayLiveNote[];
    activePlaybackNotes: Map<string, ActiveMidiNoteInfo>;
    userActiveKeys: Set<number>;
    noteSpeedMultiplier: number;
    themeSettings: ThemeSettings;
    zoomScale?: number;
    zoomDirection?: 'normal' | 'reverse';
    drumTyperPadOpacity?: number;
    isPaused?: boolean;
    onSeek?: (timeMs: number) => void;
    qwertyLayout?: QwertyLayout;
    qwertyCurrentOctaveShift?: number;
    mirpTranspose?: number;
    activeKeySignature?: string;
    activeBpm?: number;
    majorNoteVisualDurationMs?: number;
    visualDurationByNoteId?: ReadonlyMap<string, number>;
    showOnlyMajorNotes?: boolean;
    resolutionScale?: number;
    waitMode?: string;
    showDynamics?: boolean;
    instrumentMode?: "piano" | "drum";
    onPadDown?: (padId: string) => void;
    onPadUp?: (padId: string) => void;
    onKeyPress?: (keyName: string, midiNote: number) => void;
    onKeyRelease?: (keyName: string, midiNote: number) => void;
}

// Helper for drawing rounded rectangle shapes matching keyboard keys
const drawRoundedRect = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
) => {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
};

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

export const QwertyManiaView: React.FC<QwertyManiaViewProps> = ({
    currentTimeMs,
    playbackData,
    liveNotes = [],
    activePlaybackNotes,
    userActiveKeys,
    noteSpeedMultiplier,
    themeSettings,
    zoomScale = 1,
    zoomDirection = 'normal',
    drumTyperPadOpacity = 100,
    isPaused = false,
    onSeek,
    qwertyLayout = 'mirp',
    qwertyCurrentOctaveShift = 0,
    mirpTranspose = 0,
    activeKeySignature = 'C',
    activeBpm = 120,
    majorNoteVisualDurationMs,
    visualDurationByNoteId,
    showOnlyMajorNotes = false,
    resolutionScale = 1.0,
    waitMode = 'strict',
    showDynamics = false,
    instrumentMode = 'piano',
    onPadDown,
    onPadUp,
    onKeyPress,
    onKeyRelease,
}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

    const noteSpeedMultiplierRef = useRef(noteSpeedMultiplier);
    const zoomScaleRef = useRef(zoomScale);
    const zoomDirectionRef = useRef(zoomDirection);
    const drumTyperPadOpacityRef = useRef(drumTyperPadOpacity);
    const approachDurationMsRef = useRef(1000);

    useEffect(() => {
        noteSpeedMultiplierRef.current = noteSpeedMultiplier;
        zoomScaleRef.current = zoomScale;
        zoomDirectionRef.current = zoomDirection;
        drumTyperPadOpacityRef.current = drumTyperPadOpacity;
        approachDurationMsRef.current = 1000 / (noteSpeedMultiplier * (zoomScale || 1));
    }, [noteSpeedMultiplier, zoomScale, zoomDirection, drumTyperPadOpacity]);

    const currentTimeMsRef = useRef(currentTimeMs);
    const playbackDataRef = useRef(playbackData);
    const activePlaybackNotesRef = useRef(activePlaybackNotes);
    const userActiveKeysRef = useRef(userActiveKeys);
    const qwertyLayoutRef = useRef(qwertyLayout);
    const qwertyCurrentOctaveShiftRef = useRef(qwertyCurrentOctaveShift);
    const mirpTransposeRef = useRef(mirpTranspose);
    const showOnlyMajorNotesRef = useRef(showOnlyMajorNotes);
    const majorNoteVisualDurationMsRef = useRef(majorNoteVisualDurationMs ?? (60000 / activeBpm) / 2);
    const visualDurationByNoteIdRef = useRef(visualDurationByNoteId);
    const waitModeRef = useRef(waitMode);

    useEffect(() => {
        currentTimeMsRef.current = currentTimeMs;
        playbackDataRef.current = playbackData;
        activePlaybackNotesRef.current = activePlaybackNotes;
        userActiveKeysRef.current = userActiveKeys;
        qwertyLayoutRef.current = qwertyLayout;
        qwertyCurrentOctaveShiftRef.current = qwertyCurrentOctaveShift;
        mirpTransposeRef.current = mirpTranspose;
        showOnlyMajorNotesRef.current = showOnlyMajorNotes;
        majorNoteVisualDurationMsRef.current = majorNoteVisualDurationMs ?? (60000 / activeBpm) / 2;
        visualDurationByNoteIdRef.current = visualDurationByNoteId;
        waitModeRef.current = waitMode;
    }, [currentTimeMs, playbackData, activePlaybackNotes, userActiveKeys, qwertyLayout, qwertyCurrentOctaveShift, mirpTranspose, showOnlyMajorNotes, majorNoteVisualDurationMs, visualDurationByNoteId, activeBpm, waitMode]);

    useEffect(() => {
        const updateDimensions = () => {
            if (canvasRef.current && canvasRef.current.parentElement) {
                const rect = canvasRef.current.parentElement.getBoundingClientRect();
                const width = Math.floor(rect.width);
                const height = Math.floor(rect.height);
                if (width > 0 && height > 0) {
                    setDimensions({ width, height });
                }
            }
        };

        updateDimensions();

        let resizeObserver: ResizeObserver | null = null;
        if (typeof ResizeObserver !== 'undefined' && canvasRef.current && canvasRef.current.parentElement) {
            resizeObserver = new ResizeObserver(() => {
                updateDimensions();
            });
            resizeObserver.observe(canvasRef.current.parentElement);
        }

        window.addEventListener('resize', updateDimensions);
        return () => {
            window.removeEventListener('resize', updateDimensions);
            if (resizeObserver) {
                resizeObserver.disconnect();
            }
        };
    }, []);

    const getKeyboardLayout = () => {
        if (dimensions.width <= 0 || dimensions.height <= 0) return [];

        const rows = FULL_KEYBOARD_LAYOUT.length;
        const maxCols = Math.max(...FULL_KEYBOARD_LAYOUT.map(r => r.length));
        
        const keyMargin = 4;
        const paddingX = Math.min(80, dimensions.width * 0.1);

        const availableWidth = Math.max(0, dimensions.width - paddingX - 30);

        // maxKeyW constrained by width
        const maxKeyW = Math.max(10, availableWidth / maxCols - keyMargin);
        // maxKeyH constrained by height (accounting for note zoom expansion)
        const maxKeyH = Math.max(10, (dimensions.height - 30) / 4.6 - keyMargin);

        const keySize = Math.max(14, Math.min(maxKeyW, maxKeyH, 64));
        
        const totalKeyboardWidth = maxCols * (keySize + keyMargin);
        const totalKeyboardHeight = rows * (keySize + keyMargin);
        
        const startX = (dimensions.width - totalKeyboardWidth) / 2;
        // Shift keyboard slightly downwards for better visibility, clamped so it never shifts offscreen
        const rawShift = Math.max(0, (dimensions.height - totalKeyboardHeight) * 0.18);
        const verticalShift = Math.min(32, rawShift);
        // Ensure startY never goes below top margin (e.g. 50px below top bar) and doesn't get cut off
        const minTopMargin = 45;
        const startY = Math.max(minTopMargin, (dimensions.height - totalKeyboardHeight) / 2 + verticalShift);

        const currentLayout = qwertyLayoutRef.current;
        const currentOctaveShift = qwertyCurrentOctaveShiftRef.current;
        const currentMirpTranspose = mirpTransposeRef.current;

        const layout: Array<{
            code: string;
            midis: number[];
            displayLabel: string;
            cx: number;
            cy: number;
            width: number;
            height: number;
        }> = [];

        FULL_KEYBOARD_LAYOUT.forEach((row, rowIndex) => {
            // Row offsets for a more realistic QWERTY look
            const rowOffsets = [0, 10, 20, 30];
            const xOffset = rowOffsets[rowIndex] || 0;

            row.forEach((code, colIndex) => {
                const midis: number[] = [];
                const codeLower = code.toLowerCase();
                let displayLabel = KEY_CODES_TO_DISPLAY[codeLower] || code.replace('Key', '').replace('Digit', '');

                if (currentLayout === 'mirp') {
                    const mirpEntries = MIRP_KEYBOARD_MAPPING.filter(m => m.code === code);
                    if (mirpEntries.length > 0) {
                        mirpEntries.forEach(m => {
                            midis.push(m.midi + currentMirpTranspose);
                        });
                        const nonShift = mirpEntries.find(m => !m.shift);
                        if (nonShift) {
                            displayLabel = nonShift.label;
                        } else if (mirpEntries[0]) {
                            displayLabel = mirpEntries[0].label;
                        }
                    } else {
                        // System control or unmapped keys in MIRP layout
                        displayLabel = KEY_CODES_TO_DISPLAY[codeLower] || '';
                    }
                } else {
                    const isControlKey = ['tab', 'backspace', 'enter', 'shiftleft', 'shiftright', 'capslock', 'space', 'delete'].includes(codeLower);
                    if (!isControlKey) {
                        const miniEntry = QWERTY_MINI_KEYBOARD_MAPPING.find(m => m.qwertyKey === codeLower);
                        if (miniEntry) {
                            midis.push(miniEntry.midiBase + currentOctaveShift * 12);
                        } else {
                            const fallback = FULL_KEYBOARD_MAPPING[code];
                            if (fallback !== undefined) {
                                midis.push(fallback + currentOctaveShift * 12);
                            }
                        }
                    }
                    displayLabel = KEY_CODES_TO_DISPLAY[codeLower] || code.replace('Key', '').replace('Digit', '');
                }

                const x = startX + xOffset + colIndex * (keySize + keyMargin) + keySize / 2;
                const y = startY + rowIndex * (keySize + keyMargin) + keySize / 2;

                layout.push({
                    code,
                    midis,
                    displayLabel,
                    cx: x,
                    cy: y,
                    width: keySize,
                    height: keySize,
                });
            });
        });

        return layout;
    };

    const pressedPhysicalCodesRef = useRef<Set<string>>(new Set());

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            pressedPhysicalCodesRef.current.add(e.code);
        };
        const handleKeyUp = (e: KeyboardEvent) => {
            pressedPhysicalCodesRef.current.delete(e.code);
        };
        const handleBlur = () => {
            pressedPhysicalCodesRef.current.clear();
        };
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('blur', handleBlur);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', handleBlur);
        };
    }, []);

    const dragRef = useRef<{ isDragging: boolean; startX: number; startTime: number } | null>(null);
    const activePointersRef = useRef<Map<number, { padId?: string; keyName?: string; midiNote?: number }>>(new Map());

    const getKeyAtCoordinates = (x: number, y: number) => {
        const layout = getKeyboardLayout();
        let bestKey: typeof layout[0] | null = null;
        let minDistSq = Infinity;

        for (const item of layout) {
            const halfW = item.width / 2 + 6;
            const halfH = item.height / 2 + 6;
            if (
                x >= item.cx - halfW &&
                x <= item.cx + halfW &&
                y >= item.cy - halfH &&
                y <= item.cy + halfH
            ) {
                const dx = x - item.cx;
                const dy = y - item.cy;
                const dSq = dx * dx + dy * dy;
                if (dSq < minDistSq) {
                    minDistSq = dSq;
                    bestKey = item;
                }
            }
        }
        return bestKey;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        if (isPaused) {
            dragRef.current = {
                isDragging: true,
                startX: e.clientX,
                startTime: currentTimeMs
            };
            return;
        }

        const rect = canvas.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * dimensions.width;
        const y = ((e.clientY - rect.top) / rect.height) * dimensions.height;

        const keyItem = getKeyAtCoordinates(x, y);
        if (keyItem) {
            const char = keyItem.code.toLowerCase().replace('key', '').replace('digit', '');
            if (instrumentMode === 'drum') {
                const drumMidi = DRUM_KEYBOARD_MAP[char];
                if (drumMidi !== undefined) {
                    const pad = DRUM_PADS.find(p => p.midiNotes.includes(drumMidi));
                    if (pad && onPadDown) {
                        activePointersRef.current.set(e.pointerId, { padId: pad.id });
                        onPadDown(pad.id);
                        return;
                    } else if (onKeyPress) {
                        activePointersRef.current.set(e.pointerId, { keyName: keyItem.displayLabel, midiNote: drumMidi });
                        onKeyPress(keyItem.displayLabel, drumMidi);
                        return;
                    }
                }
            } else if (keyItem.midis.length > 0 && onKeyPress) {
                activePointersRef.current.set(e.pointerId, { keyName: keyItem.displayLabel, midiNote: keyItem.midis[0] });
                onKeyPress(keyItem.displayLabel, keyItem.midis[0]);
            }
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
        }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
        const active = activePointersRef.current.get(e.pointerId);
        if (active) {
            if (active.padId && onPadUp) {
                onPadUp(active.padId);
            } else if (active.keyName && active.midiNote !== undefined && onKeyRelease) {
                onKeyRelease(active.keyName, active.midiNote);
            }
            activePointersRef.current.delete(e.pointerId);
        }
        if (dragRef.current) dragRef.current.isDragging = false;
    };

    const handlePointerLeave = (e: React.PointerEvent<HTMLCanvasElement>) => {
        if (e.pointerType === 'touch') return;
        handlePointerUp(e);
    };

    const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
        handlePointerUp(e);
    };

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

        let animationFrameId: number;

        const render = () => {
            ctx.clearRect(0, 0, dimensions.width, dimensions.height);

            const currentMs = currentTimeMsRef.current;
            const currentPlaybackData = playbackDataRef.current;
            const currentActiveNotes = activePlaybackNotesRef.current;
            const currentUserKeys = userActiveKeysRef.current;

            const keys = getKeyboardLayout();
            if (keys.length === 0) {
                animationFrameId = requestAnimationFrame(render);
                return;
            }

            // Determine visible notes and key approaching progress
            const currentSpeed = noteSpeedMultiplierRef.current || 1;
            const currentZoom = zoomScaleRef.current || 1;
            const approachMs = 1000 / (currentSpeed * currentZoom);

            const getNoteKey = (midi: number) => {
                let exactKey = keys.find(k => k.midis.length > 0 && k.midis.includes(midi));
                if (exactKey) return exactKey;

                const notePitch = ((midi % 12) + 12) % 12;
                let bestKey: typeof keys[0] | undefined = undefined;
                let minDistance = Infinity;

                keys.forEach(k => {
                    if (k.midis.length === 0) return;
                    k.midis.forEach(m => {
                        if (((m % 12) + 12) % 12 === notePitch) {
                            const dist = Math.abs(m - midi);
                            if (dist < minDistance) {
                                minDistance = dist;
                                bestKey = k;
                            }
                        }
                    });
                });

                return bestKey;
            };

            // Active keys calculation (100% synced with AR approach arrival)
            const activeKeyCodes = new Set<string>();

            // Physical user input (based on held midi keys and physical computer key states)
            keys.forEach(key => {
                if (key.code === 'ShiftLeft' || key.code === 'ShiftRight') {
                    if (pressedPhysicalCodesRef.current.has(key.code)) {
                        activeKeyCodes.add(key.code);
                    }
                } else if (key.midis.some(m => currentUserKeys.has(m))) {
                    activeKeyCodes.add(key.code);
                } else if (pressedPhysicalCodesRef.current.has(key.code)) {
                    activeKeyCodes.add(key.code);
                }
            });

            const isAutoPlay = waitModeRef.current === 'off';

            if (isAutoPlay) {
                // Active playback notes from audio engine
                currentActiveNotes.forEach(activeInfo => {
                    const key = getNoteKey(activeInfo.midi);
                    if (key) {
                        activeKeyCodes.add(key.code);
                    }
                });

                // Active playback notes in hit window [timeMs, timeMs + duration]
                if (currentPlaybackData.length > 0) {
                    const hitStartIdx = findNoteStartIndex(currentPlaybackData, currentMs - 2000);
                    for (let i = hitStartIdx; i < currentPlaybackData.length; i++) {
                        const note = currentPlaybackData[i];
                        const rawDuration = note.durationMs || 100;
                        const noteDuration = showOnlyMajorNotesRef.current
                          ? (visualDurationByNoteIdRef.current?.get(note.noteId) ?? Math.min(rawDuration, majorNoteVisualDurationMsRef.current))
                          : Math.min(rawDuration, VISUAL_NOTE_CAP_MS);
                        if (note.timeMs > currentMs + 100) break;
                        if (currentMs >= note.timeMs && currentMs < note.timeMs + noteDuration) {
                            const key = getNoteKey(note.midi);
                            if (key) {
                                activeKeyCodes.add(key.code);
                            }
                        }
                    }
                }
            }

            const isMajorCap = showOnlyMajorNotesRef.current;

            const keyApproachingProgressMap = new Map<string, number>();

            const visibleNotes: MidiNotePlaybackItem[] = [];
            if (currentPlaybackData.length > 0) {
                const approachStartIdx = findNoteStartIndex(currentPlaybackData, currentMs - VISUAL_NOTE_CAP_MS);
                for (let i = approachStartIdx; i < currentPlaybackData.length; i++) {
                    const note = currentPlaybackData[i];
                    if (note.timeMs - currentMs > approachMs + 100) break;
                    const timeUntilHit = note.timeMs - currentMs;
                    const rawDuration = note.durationMs || 0;
                    const noteDuration = isMajorCap
                        ? (visualDurationByNoteIdRef.current?.get(note.noteId) ?? Math.min(rawDuration, majorNoteVisualDurationMsRef.current))
                        : Math.min(rawDuration, VISUAL_NOTE_CAP_MS);
                    if (timeUntilHit <= approachMs && currentMs <= note.timeMs + noteDuration + 150) {
                        visibleNotes.push(note);
                    }
                }
            }

            visibleNotes.forEach(note => {
                const key = getNoteKey(note.midi);
                if (key) {
                    const timeUntilHit = note.timeMs - currentMs;
                    const rawDuration = note.durationMs || 0;
                    const noteDuration = isMajorCap
                        ? (visualDurationByNoteIdRef.current?.get(note.noteId) ?? Math.min(rawDuration, majorNoteVisualDurationMsRef.current))
                        : Math.min(rawDuration, VISUAL_NOTE_CAP_MS);
                    let progress = 0;
                    if (timeUntilHit > 0) {
                        progress = Math.max(0, Math.min(1, 1 - (timeUntilHit / approachMs)));
                    } else if (currentMs <= note.timeMs + noteDuration) {
                        progress = 1.0;
                    } else {
                        const timeSinceEnd = currentMs - (note.timeMs + noteDuration);
                        progress = Math.max(0, 1 - (timeSinceEnd / 150));
                    }
                    const existing = keyApproachingProgressMap.get(key.code) || 0;
                    keyApproachingProgressMap.set(key.code, Math.max(existing, progress));
                }
            });

            const baseOpacity = (drumTyperPadOpacityRef.current ?? 100) / 100;

            // Draw keys
            keys.forEach(key => {
                const isActive = activeKeyCodes.has(key.code);
                const approachingProgress = keyApproachingProgressMap.get(key.code) || 0;
                const finalKeyOpacity = Math.max(baseOpacity, approachingProgress, isActive ? 1 : 0);

                ctx.save();
                ctx.globalAlpha = finalKeyOpacity;

                const rx = key.cx - key.width / 2;
                const ry = key.cy - key.height / 2;
                const cornerRadius = 6;

                drawRoundedRect(ctx, rx, ry, key.width, key.height, cornerRadius);
                ctx.fillStyle = isActive ? themeSettings.hitNoteColor : '#1e293b';
                ctx.strokeStyle = isActive ? '#f59e0b' : '#475569';
                ctx.lineWidth = 2;
                ctx.fill();
                ctx.stroke();

                // Draw label
                ctx.fillStyle = isActive ? '#000' : '#e2e8f0';
                const labelText = key.displayLabel || '';
                const fontScale = labelText.length > 3 ? 0.24 : labelText.length > 1 ? 0.30 : 0.38;
                const fontSize = Math.max(9, Math.min(key.width * fontScale, 18));
                ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(labelText, key.cx, key.cy);

                ctx.restore();
            });

            // Draw zooming notes (Key-shaped rounded rectangles matching keyboard key shape)
            const currentZoomDir = zoomDirectionRef.current || 'normal';

            visibleNotes.forEach(note => {
                const key = getNoteKey(note.midi);
                if (!key) return;

                const timeUntilHit = note.timeMs - currentMs;
                const rawDuration = note.durationMs || 0;
                const noteDuration = isMajorCap
                    ? (visualDurationByNoteIdRef.current?.get(note.noteId) ?? Math.min(rawDuration, majorNoteVisualDurationMsRef.current))
                    : Math.min(rawDuration, VISUAL_NOTE_CAP_MS);

                const isMirp = qwertyLayoutRef.current === 'mirp';
                const targetBaseMidi = note.midi - mirpTransposeRef.current;
                const match = isMirp ? MIRP_KEYBOARD_MAPPING.find(m => m.midi === targetBaseMidi) : null;
                const requiresShift = match ? match.shift : false;

                const drawNoteOnKey = (targetKey: typeof keys[0], strokeColor?: string) => {
                    if (timeUntilHit > 0) {
                        // Approaching phase
                        const progress = Math.max(0, Math.min(1, 1 - (timeUntilHit / approachMs)));
                        
                        let scale: number;
                        if (currentZoomDir === 'reverse') {
                            const minScale = 0.2;
                            scale = minScale + progress * (1.0 - minScale);
                        } else {
                            const initialScale = 2.8;
                            scale = initialScale - progress * (initialScale - 1.0);
                        }

                        if (isNaN(scale)) return;

                        const boxW = targetKey.width * scale;
                        const boxH = targetKey.height * scale;
                        const boxX = targetKey.cx - boxW / 2;
                        const boxY = targetKey.cy - boxH / 2;
                        const cornerR = Math.max(2, 6 * scale);

                        const opacity = Math.min(1, progress * 1.5);
                        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, cornerR);
                        const defaultStroke = showDynamics ? getVelocityOutlineColor(note.velocity, opacity) : `rgba(34,211,238,${opacity})`;
                        ctx.strokeStyle = strokeColor || (requiresShift ? (showDynamics ? getVelocityOutlineColor(note.velocity, opacity) : `rgba(244,63,94,${opacity})`) : defaultStroke);
                        ctx.lineWidth = 3;
                        ctx.stroke();

                        // Subtle inner glow as it hits
                        if (progress > 0.7) {
                            const glowOpacity = (progress - 0.7) / 0.3;
                            const keyX = targetKey.cx - targetKey.width / 2;
                            const keyY = targetKey.cy - targetKey.height / 2;
                            drawRoundedRect(ctx, keyX, keyY, targetKey.width, targetKey.height, 6);
                            ctx.strokeStyle = `rgba(251, 191, 36, ${glowOpacity})`;
                            ctx.lineWidth = 2;
                            ctx.stroke();
                        }
                    } else if (currentMs <= note.timeMs + noteDuration) {
                        // Sustaining phase (stays highlighted with perfect scale and opacity)
                        const boxW = targetKey.width * 1.02;
                        const boxH = targetKey.height * 1.02;
                        const boxX = targetKey.cx - boxW / 2;
                        const boxY = targetKey.cy - boxH / 2;
                        const cornerR = 6;

                        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, cornerR);
                        ctx.strokeStyle = strokeColor || (requiresShift ? '#f43f5e' : themeSettings.hitNoteColor);
                        ctx.lineWidth = 3;
                        ctx.stroke();
                    } else {
                        // Release / Post-hit burst phase (0ms to 150ms after note ends)
                        const timeSinceEnd = currentMs - (note.timeMs + noteDuration);
                        const hitFade = Math.max(0, 1 - (timeSinceEnd / 150));

                        const burstScale = 1.02 + (timeSinceEnd / 150) * 0.23;
                        const boxW = targetKey.width * burstScale;
                        const boxH = targetKey.height * burstScale;
                        const boxX = targetKey.cx - boxW / 2;
                        const boxY = targetKey.cy - boxH / 2;
                        const cornerR = Math.max(2, 6 * burstScale);

                        drawRoundedRect(ctx, boxX, boxY, boxW, boxH, cornerR);
                        ctx.strokeStyle = `rgba(251, 191, 36, ${hitFade})`;
                        ctx.lineWidth = 3;
                        ctx.stroke();
                    }
                };

                // Draw note on its specific key (with red outline if requiresShift)
                drawNoteOnKey(key);
            });

            animationFrameId = requestAnimationFrame(render);
        };

        render();
        return () => cancelAnimationFrame(animationFrameId);
    }, [dimensions, themeSettings, resolutionScale]);

    return (
        <div className={`w-full h-full relative overflow-hidden touch-none ${isPaused ? 'cursor-ns-resize' : ''}`}>
            <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerLeave}
                onPointerCancel={handlePointerCancel}
                onWheel={handleWheel}
                style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }}
            />

            {/* FLOATING HUD */}
            <div 
                className="absolute top-[72px] sm:top-[78px] left-3 sm:left-4 text-white p-2.5 rounded-xl text-xs font-mono tabular-nums shadow-xl border border-white/10 flex flex-col gap-1 transition-all duration-300 pointer-events-none select-none max-w-[160px]"
                style={{ 
                    background: 'rgba(15, 23, 42, 0.88)', 
                    backdropFilter: 'blur(8px)', 
                    zIndex: 30,
                    minWidth: '135px'
                }}
            >
                {/* Header */}
                <div className="text-[9px] font-sans font-bold tracking-wider text-slate-400 uppercase border-b border-white/10 pb-1 mb-0.5">
                    Live Status
                </div>

                {/* Key Signature */}
                <div className="flex justify-between items-center gap-3">
                    <span className="text-slate-400 text-[10px] font-sans">Key</span>
                    <span className="text-cyan-400 font-bold drop-shadow-md">
                        {formatKeySignatureForDisplay(activeKeySignature)}
                    </span>
                </div>

                {/* BPM */}
                <div className="flex justify-between items-center gap-3">
                    <span className="text-slate-400 text-[10px] font-sans">BPM</span>
                    <span className="text-yellow-400 font-bold drop-shadow-md">
                        {Math.round(activeBpm)}
                    </span>
                </div>

                {/* Transpose / Octave Shift */}
                <div className="flex justify-between items-center gap-3 border-t border-white/5 pt-1 mt-0.5">
                    <span className="text-slate-400 text-[10px] font-sans">
                        {qwertyLayout === 'mirp' ? 'Transpose' : 'Octave Shift'}
                    </span>
                    <span className="text-amber-400 font-bold drop-shadow-md flex items-center gap-1.5">
                        <span>
                            {qwertyLayout === 'mirp' 
                                ? (mirpTranspose >= 0 ? `+${mirpTranspose}` : mirpTranspose)
                                : (qwertyCurrentOctaveShift >= 0 ? `+${qwertyCurrentOctaveShift}` : qwertyCurrentOctaveShift)
                            }
                        </span>
                        {qwertyLayout === 'mirp' && (() => {
                            const suggested = getOptimalKeyTranspose(activeKeySignature);
                            const formattedSuggested = suggested >= 0 ? `+${suggested}` : `${suggested}`;
                            return (
                                <span 
                                    className="text-[9px] font-normal text-cyan-400/90 bg-cyan-950/60 px-1 py-0.5 rounded border border-cyan-500/30 font-mono tracking-tight"
                                    title="Saran transpose otomatis untuk Key Signature saat ini"
                                >
                                    ({formattedSuggested})
                                </span>
                            );
                        })()}
                    </span>
                </div>

                {/* Layout name */}
                <div className="flex justify-between items-center gap-3 border-t border-white/5 pt-1 text-[9px]">
                    <span className="text-slate-500 font-sans">Layout</span>
                    <span className="text-slate-300 font-medium font-sans">
                        {qwertyLayout === 'mirp' ? 'Roblox' : 'Standard'}
                    </span>
                </div>
            </div>
        </div>
    );
};
