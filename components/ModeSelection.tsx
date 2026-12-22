import React, { useState, useEffect, useRef, useMemo, memo } from 'react';
import { ExtendedResult, WaitMode, GameSettings, PracticeHand, AppLanguage, ViewMode, NoteLabelType, SelectedSongMetadata } from '../types';
import DifficultyAnalysis from './DifficultyAnalysis';
import { normalizeYoutubeUrl } from '../utils';
import { translations } from '../translations';

type Mode = 'practice_lenient' | 'practice_strict' | 'autoplay' | 'retical';
type BackingType = 'none' | 'mp3' | 'online';

interface ModeSelectionProps {
    onStartGame: (settings: GameSettings) => void;
    onBack: () => void;
    onOpenSettings?: (targetSection?: string) => void;
    /** Copies the loaded MIDI + fingering as JSON; resolves true when it was copied. */
    onCopyMidiJson?: () => Promise<boolean>;
    analysisResult: ExtendedResult | null;
    analysisResultForPreview: ExtendedResult | null;
    fileName: string | null;
    songMetadata?: SelectedSongMetadata | null;
    initialTempoBpm: number | null;
    initialPlaybackTempoMultiplier: number;
    onPlaybackTempoMultiplierChange: (multiplier: number) => void;
    backingTrackFile: File | null;
    backingTrackBlobUrl?: string | null;
    onBackingTrackFileChange: (file: File | null) => void;
    backingTrackOffset: number;
    onBackingTrackOffsetChange: (offset: number) => void;
    isAudioInputEnabled: boolean;
    midiLink: string | null;
    midiOffset: number | null;
    instrumentMode: 'piano' | 'drum';
    onInstrumentModeChange: (mode: 'piano' | 'drum') => void;
    currentSongAccuracyLevel?: number | null;
    userAverageOffset: number;
    userAudioSyncOffset: number;
    onUserAudioSyncOffsetChange: (offset: number) => void;
    appLanguage?: AppLanguage;
    showHand3D?: boolean;
    onShowHand3DChange?: (show: boolean) => void;
    viewMode?: ViewMode;
    onViewModeChange?: (mode: ViewMode) => void;
    noteLabelType?: NoteLabelType;
    onNoteLabelTypeChange?: (type: NoteLabelType) => void;
    gameplayStyle?: 'piano' | 'computer';
}

const ModeSelection: React.FC<ModeSelectionProps> = memo(({
    onStartGame,
    onBack,
    onOpenSettings,
    onCopyMidiJson,
    analysisResult,
    analysisResultForPreview,
    fileName,
    songMetadata = null,
    initialTempoBpm,
    initialPlaybackTempoMultiplier,
    onPlaybackTempoMultiplierChange,
    backingTrackFile,
    backingTrackBlobUrl = null,
    onBackingTrackFileChange,
    backingTrackOffset,
    onBackingTrackOffsetChange,
    isAudioInputEnabled,
    midiLink,
    midiOffset,
    instrumentMode,
    onInstrumentModeChange,
    currentSongAccuracyLevel,
    userAverageOffset,
    userAudioSyncOffset,
    onUserAudioSyncOffsetChange,
    appLanguage = 'en',
    showHand3D = false,
    onShowHand3DChange,
    viewMode = 'falling',
    onViewModeChange,
    noteLabelType = 'noteName',
    onNoteLabelTypeChange,
    gameplayStyle = 'piano',
}) => {
    const t = translations[appLanguage] || translations.en;
    const [selectedMode, setSelectedMode] = useState<Mode>('practice_lenient');
    const [practiceHand, setPracticeHand] = useState<PracticeHand>('both');
    const [accuracyLevel, setAccuracyLevel] = useState<number>(5);
    const [isRendered, setIsRendered] = useState(false);

    useEffect(() => {
        setAccuracyLevel(5);
    }, [currentSongAccuracyLevel]);

    const [isNonStop, setIsNonStop] = useState(false);
    const [isHpEnabled, setIsHpEnabled] = useState(true);
    const [backingType, setBackingType] = useState<BackingType>('none');
    const mp3InputRef = useRef<HTMLInputElement>(null);
    const [isIdCopied, setIsIdCopied] = useState(false);
    const copyIdTimeoutRef = useRef<number | null>(null);
    useEffect(() => {
        return () => {
            if (copyIdTimeoutRef.current !== null) {
                window.clearTimeout(copyIdTimeoutRef.current);
            }
        };
    }, []);

    useEffect(() => {
        if (backingTrackFile) {
            setBackingType('mp3');
        } else if (midiLink) {
            setBackingType('online');
        } else {
            setBackingType('none');
        }
    }, [backingTrackFile, midiLink]);

    useEffect(() => {
        const timer = setTimeout(() => setIsRendered(true), 20);
        return () => clearTimeout(timer);
    }, []);

    const RANKED_TEMPOS = [0.75, 1, 1.25, 1.5];
    const minTempoPercentage = selectedMode === 'retical' ? 75 : 10;
    const maxTempoPercentage = selectedMode === 'retical' ? 150 : 400;

    const getViewModeTitle = (mode: ViewMode, inst: 'piano' | 'drum') => {
        if (inst === 'drum') {
            switch (mode) {
                case 'falling':
                    return t.viewModeDrumTyper || 'Drum Typer';
                case 'drum_mania':
                    return t.viewModeDrumMania || 'Drum Mania';
                case 'sheet':
                    return t.viewModeSheetMusic || 'Sheet Music';
                case 'sheet-roll':
                    return t.viewModeRollSheet || 'Sheet Music Roll';
                default:
                    return t.viewModeDrumTyper || 'Drum Typer';
            }
        }
        switch (mode) {
            case 'falling':
                return t.viewModeFallingNotes || 'Falling Notes';
            case 'sheet':
                return t.viewModeSheetMusic || 'Sheet Music';
            case 'sheet-roll':
                return t.viewModeRollSheet || 'Sheet Music Roll';
            case 'sheet-qwerty':
                return t.viewModeSheetQwerty || 'Sheet Music QWERTY';
            case 'qwerty_mania':
                return t.viewModeQwertyTyper || 'Qwerty Typer';
            default:
                return mode.replace('_', ' ');
        }
    };

    useEffect(() => {
        if (selectedMode === 'retical') {
            const currentMultiplier = initialPlaybackTempoMultiplier;
            const isRankedValid = RANKED_TEMPOS.some(rate => Math.abs(rate - currentMultiplier) < 0.001);
            if (!isRankedValid) {
                const closest = RANKED_TEMPOS.reduce((prev, curr) =>
                    Math.abs(curr - currentMultiplier) < Math.abs(prev - currentMultiplier) ? curr : prev
                , 1);
                onPlaybackTempoMultiplierChange(closest);
            }
        }
    }, [selectedMode, initialPlaybackTempoMultiplier, onPlaybackTempoMultiplierChange]);

    const handleModeSelect = (mode: Mode) => {
        if (mode === 'retical' && isAudioInputEnabled) return;
        setSelectedMode(mode);
        if (mode === 'retical' || mode === 'autoplay') {
            setAccuracyLevel(5);
            setIsNonStop(true);
        } else if (mode === 'practice_strict') {
            setAccuracyLevel(3);
            setIsNonStop(false);
        } else if (mode === 'practice_lenient') {
            setAccuracyLevel(5);
            setIsNonStop(false);
        }
    };

    const handleMp3Upload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            onBackingTrackFileChange(e.target.files[0]);
        } else {
            onBackingTrackFileChange(null);
        }
    };

    const handleStart = () => {
        let waitMode: WaitMode;
        let noteToleranceMs: number;

        const isEffectivelyNonStop = selectedMode === 'retical' || selectedMode === 'autoplay' || (selectedMode === 'practice_lenient' && isNonStop);
        // Lenient / Autoplay / Retical use level 5 (piano & drum). Strict stays 3.
        const finalAccuracyLevel = selectedMode === 'practice_strict' ? 3 : 5;

        const perfectWindow = 100 + (5 - finalAccuracyLevel) * 20;
        const goodWindow = perfectWindow * 2;

        switch (selectedMode) {
            case 'practice_lenient':
                waitMode = 'rhythm';
                noteToleranceMs = goodWindow;
                break;
            case 'practice_strict':
                waitMode = 'strict';
                noteToleranceMs = 30;
                break;
            case 'autoplay':
                waitMode = 'off';
                noteToleranceMs = goodWindow;
                break;
            case 'retical':
                waitMode = 'retical';
                noteToleranceMs = goodWindow;
                break;
            default:
                waitMode = 'strict';
                noteToleranceMs = 30;
        }

        let backingConfig = undefined;
        if (backingType === 'mp3' && backingTrackFile) {
            backingConfig = {
                type: 'mp3' as const,
                url: backingTrackBlobUrl || URL.createObjectURL(backingTrackFile),
                offsetMs: backingTrackOffset
            };
        } else if (backingType === 'online' && midiLink) {
            const isYoutube = midiLink.includes('youtube.com') || midiLink.includes('youtu.be');
            backingConfig = {
                type: isYoutube ? 'youtube' as const : 'link' as const,
                url: midiLink,
                offsetMs: backingTrackOffset
            };
        }

        onStartGame({
            waitMode,
            playbackTempoMultiplier: initialPlaybackTempoMultiplier,
            practiceHand: (selectedMode === 'practice_lenient' || selectedMode === 'practice_strict') ? practiceHand : 'both',
            noteToleranceMs,
            accuracyLevel: finalAccuracyLevel as any,
            isNonStop: (selectedMode === 'retical' || selectedMode === 'autoplay') ? true : (selectedMode === 'practice_lenient' ? isNonStop : false),
            isHpEnabled: (selectedMode === 'practice_lenient' || selectedMode === 'practice_strict') ? isHpEnabled : true,
            backingTrack: backingConfig,
            instrumentMode,
            isAutoplay: selectedMode === 'autoplay',
        });
    };

    const displayedBpm = initialTempoBpm ? Math.round(initialTempoBpm * initialPlaybackTempoMultiplier) : 'N/A';
    const displayedPlaybackPercentage = Math.round(initialPlaybackTempoMultiplier * 100);
    const isPractice = selectedMode === 'practice_lenient' || selectedMode === 'practice_strict';

    return (
        <div className={`fixed inset-0 bg-slate-950/85 backdrop-blur-md flex flex-col z-40 p-3 md:p-6 transition-opacity duration-300 ease-in-out ${isRendered ? 'opacity-100' : 'opacity-0'}`}>
            
            {/* Header Navigation */}
            <header className="max-w-7xl w-full mx-auto flex flex-col md:flex-row items-center justify-between gap-4 pb-4 border-b border-white/10 flex-shrink-0">
                <div className="flex items-center gap-3 w-full md:w-auto">
                    <button 
                        onClick={onBack} 
                        className="flex items-center gap-2 text-slate-300 hover:text-white transition-all px-4 py-2 rounded-xl border border-white/10 bg-slate-900/90 hover:bg-slate-800 shadow-md active:scale-95 text-sm font-semibold"
                    >
                        <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M19 12H5M12 19l-7-7 7-7"/>
                        </svg>
                        <span>{t.changeSongBtn}</span>
                    </button>
                    <div>
                        <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
                            {t.gameMode}
                        </h2>
                        {fileName && (
                            <p className="text-xs text-cyan-400 font-semibold truncate max-w-sm md:max-w-md flex items-center gap-1.5 mt-0.5">
                                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>
                                <span>{fileName}</span>
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex items-center gap-2.5">
                    {analysisResultForPreview && !songMetadata && (
                        <DifficultyAnalysis analysisResult={analysisResultForPreview} appLanguage={appLanguage} />
                    )}
                </div>
            </header>

            {songMetadata && (
                <div className="max-w-7xl w-full mx-auto mt-3 flex-shrink-0">
                    <div className="bg-slate-900/80 border border-slate-700/70 rounded-2xl p-3.5 md:p-4 flex flex-col gap-2 shadow-lg">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <h3 className="text-base md:text-lg font-black text-white truncate max-w-[320px] md:max-w-md" title={songMetadata.title}>
                                    {songMetadata.title}
                                </h3>
                                {songMetadata.is_ranked && (
                                    <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1">
                                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>
                                        <span>{t.rankedTag}</span>
                                    </span>
                                )}
                                {songMetadata.midi_link && (
                                    <span className="px-2 py-0.5 text-[10px] font-black rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center gap-1">
                                        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 18v-6a9 9 0 0 1 18 0v6M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
                                        <span>{t.backingTag}</span>
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    navigator.clipboard.writeText(songMetadata.id);
                                    setIsIdCopied(true);
                                    if (copyIdTimeoutRef.current !== null) {
                                        window.clearTimeout(copyIdTimeoutRef.current);
                                    }
                                    copyIdTimeoutRef.current = window.setTimeout(() => {
                                        setIsIdCopied(false);
                                        copyIdTimeoutRef.current = null;
                                    }, 2000);
                                }}
                                className="text-[10px] text-slate-400 hover:text-cyan-300 font-medium bg-slate-800/60 hover:bg-slate-800 border border-slate-700/50 py-1 px-2.5 rounded-lg transition-all"
                                title={t.copyIdTooltip}
                            >
                                {isIdCopied ? <span className="text-green-400 font-bold">{t.copiedBadge}</span> : t.copyIdTooltip}
                            </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                            <span className="font-semibold text-slate-200">{songMetadata.artist || 'Unknown Artist'}</span>
                            {songMetadata.arranger && (
                                <>
                                    <span className="text-slate-600">•</span>
                                    <span>Arr. {songMetadata.arranger}</span>
                                </>
                            )}
                            {songMetadata.uploader_name && (
                                <>
                                    <span className="text-slate-600">•</span>
                                    <span className="text-[11px] text-slate-400">
                                        {t.uploadedBy} {songMetadata.uploader_name}
                                        {songMetadata.created_at ? ` • ${new Date(songMetadata.created_at).toLocaleDateString('en-US')}` : ''}
                                    </span>
                                </>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            {analysisResultForPreview ? (
                                <DifficultyAnalysis analysisResult={analysisResultForPreview} appLanguage={appLanguage} />
                            ) : (songMetadata.difficulty_level != null && songMetadata.performance_score != null) ? (
                                <DifficultyAnalysis
                                    analysisResult={{
                                        difficultyLevel: songMetadata.difficulty_level,
                                        performanceScore: songMetadata.performance_score,
                                        parameters: {
                                            starLevel: Math.round(songMetadata.difficulty_level),
                                            density: 0, intervalComplexity: 0, physicalEffort: 0,
                                            chordMobility: 0, arpeggioVirtuosity: 0, arpeggioRepetition: 0,
                                            totalNps: songMetadata.total_nps || 0, polyphony: 0,
                                            chordNps: 0, patternRepPenalty: 0, trillRatio: 0,
                                        },
                                        meta: {
                                            durationSec: songMetadata.duration_sec || 0,
                                            totalNotes: songMetadata.total_notes || 0,
                                            highestNote: 0, lowestNote: 0,
                                            avgGapMs: 0, gapVariance: 0, irregularityIndex: 0,
                                        },
                                    }}
                                    isInteractive={false}
                                    appLanguage={appLanguage}
                                />
                            ) : null}
                            {songMetadata.difficulty_name && (
                                <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-violet-500/20 text-violet-300 border border-violet-500/30">
                                    {songMetadata.difficulty_name}
                                </span>
                            )}
                            {songMetadata.description && (
                                <span className="text-[11px] text-slate-300 italic truncate max-w-full md:max-w-lg" title={songMetadata.description}>
                                    {songMetadata.description}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Main Scrollable Configuration Area */}
            <main className="max-w-7xl w-full mx-auto flex-grow overflow-y-auto custom-scrollbar my-4 pr-1 space-y-6 pb-24">
                
                {/* Step 1: Mode Selection Cards */}
                <div>
                    <div className="flex items-center gap-2 mb-3">
                        <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center justify-center text-xs font-bold">1</span>
                        <h3 className="text-lg font-bold text-white tracking-wide">
                            {t.step1Title}
                        </h3>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        
                        {/* Mode 1: Lenient Practice */}
                        <div
                            onClick={() => handleModeSelect('practice_lenient')}
                            className={`p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                                selectedMode === 'practice_lenient'
                                    ? 'bg-gradient-to-b from-emerald-950/60 to-slate-900/90 border-emerald-400 shadow-md scale-[1.02]'
                                    : 'bg-slate-900/60 border-slate-700/80 hover:border-slate-600'
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    {/* Sprout / Learning SVG */}
                                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-300">
                                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M7 20h10"/>
                                            <path d="M10 20c0-4.5 1.5-7 6-8"/>
                                            <path d="M16 12c-4.5 0-7-1.5-8-6 4.5 0 7 1.5 8 6z"/>
                                        </svg>
                                    </div>
                                    {selectedMode === 'practice_lenient' && (
                                        <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                            {t.activeBadge}
                                        </span>
                                    )}
                                </div>
                                <h4 className="font-black text-lg text-emerald-300 mb-1">
                                    {t.lenientPracticeTitle}
                                </h4>
                                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                                    {t.lenientPracticeDesc}
                                </p>
                            </div>
                            <div className="pt-3 border-t border-white/5 text-[11px] font-semibold text-emerald-400/80">
                                {t.lenientBadgeDesc}
                            </div>
                        </div>

                        {/* Mode 2: Strict Practice */}
                        <div
                            onClick={() => handleModeSelect('practice_strict')}
                            className={`p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                                selectedMode === 'practice_strict'
                                    ? 'bg-gradient-to-b from-rose-950/60 to-slate-900/90 border-rose-400 shadow-md scale-[1.02]'
                                    : 'bg-slate-900/60 border-slate-700/80 hover:border-slate-600'
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    {/* Target / Precision SVG */}
                                    <div className="w-9 h-9 rounded-xl bg-rose-500/20 flex items-center justify-center text-rose-300">
                                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <circle cx="12" cy="12" r="10"/>
                                            <circle cx="12" cy="12" r="6"/>
                                            <circle cx="12" cy="12" r="2"/>
                                        </svg>
                                    </div>
                                    {selectedMode === 'practice_strict' && (
                                        <div className="flex items-center gap-1.5">
                                            <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                                Acc Lvl 3
                                            </span>
                                            <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30">
                                                {t.activeBadge}
                                            </span>
                                        </div>
                                    )}
                                </div>
                                <h4 className="font-black text-lg text-rose-300 mb-1">
                                    {t.strictPracticeTitle}
                                </h4>
                                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                                    {t.strictPracticeDesc}
                                </p>
                            </div>
                            <div className="pt-3 border-t border-white/5 text-[11px] font-semibold text-rose-400/80">
                                {t.strictBadgeDesc}
                            </div>
                        </div>

                        {/* Mode 3: Ranked Retical */}
                        <div
                            onClick={() => handleModeSelect('retical')}
                            className={`p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                                isAudioInputEnabled 
                                    ? 'opacity-50 cursor-not-allowed bg-slate-900/40 border-slate-800'
                                    : selectedMode === 'retical'
                                        ? 'bg-gradient-to-b from-amber-950/60 to-slate-900/90 border-amber-400 shadow-md scale-[1.02]'
                                        : 'bg-slate-900/60 border-slate-700/80 hover:border-slate-600'
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    {/* Trophy SVG */}
                                    <div className="w-9 h-9 rounded-xl bg-amber-500/20 flex items-center justify-center text-amber-300">
                                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/>
                                            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/>
                                            <path d="M4 22h16"/>
                                            <path d="M10 14.66V17c0 .55-.45 1-1 1H7"/>
                                            <path d="M14 14.66V17c0 .55.45 1 1 1h2"/>
                                            <path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/>
                                        </svg>
                                    </div>
                                    {selectedMode === 'retical' && (
                                        <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                            {t.activeBadge}
                                        </span>
                                    )}
                                </div>
                                <h4 className={`font-black text-lg mb-1 ${isAudioInputEnabled ? 'text-slate-500' : 'text-amber-300'}`}>
                                    {t.reticalModeTitle}
                                </h4>
                                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                                    {t.reticalModeDesc}
                                </p>
                                {isAudioInputEnabled && (
                                    <p className="text-[10px] text-red-400 font-bold">
                                        {t.reticalDisabledMic}
                                    </p>
                                )}
                            </div>
                            <div className="pt-3 border-t border-white/5 text-[11px] font-semibold text-amber-400/80">
                                {t.rankedBadgeDesc}
                            </div>
                        </div>

                        {/* Mode 4: Autoplay Demo */}
                        <div
                            onClick={() => handleModeSelect('autoplay')}
                            className={`p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between ${
                                selectedMode === 'autoplay'
                                    ? 'bg-gradient-to-b from-sky-950/60 to-slate-900/90 border-sky-400 shadow-md scale-[1.02]'
                                    : 'bg-slate-900/60 border-slate-700/80 hover:border-slate-600'
                            }`}
                        >
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    {/* Headphones SVG */}
                                    <div className="w-9 h-9 rounded-xl bg-sky-500/20 flex items-center justify-center text-sky-300">
                                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M3 18v-6a9 9 0 0 1 18 0v6"/>
                                            <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>
                                        </svg>
                                    </div>
                                    {selectedMode === 'autoplay' && (
                                        <span className="text-[10px] uppercase font-black px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30">
                                            {t.activeBadge}
                                        </span>
                                    )}
                                </div>
                                <h4 className="font-black text-lg text-sky-300 mb-1">
                                    {t.autoplayTitle}
                                </h4>
                                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                                    {t.autoplayDesc}
                                </p>
                            </div>
                            <div className="pt-3 border-t border-white/5 text-[11px] font-semibold text-sky-400/80">
                                {t.autoplayBadgeDesc}
                            </div>
                        </div>

                    </div>
                </div>

                {/* Step 2: Streamlined Options */}
                <div>
                    <div className="flex items-center gap-2 mb-3">
                        <span className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 flex items-center justify-center text-xs font-bold">2</span>
                        <h3 className="text-lg font-bold text-white tracking-wide">
                            {t.step2Title}
                        </h3>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        
                        {/* Panel A: Tempo, Display Settings & Practice Assists */}
                        <div className="bg-slate-900/70 p-6 rounded-3xl border border-white/10 space-y-6">
                            
                            {/* Tempo Control */}
                            <div>
                                <div className="flex items-center justify-between mb-3">
                                    <div className="flex items-center gap-2 text-cyan-400">
                                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                                        </svg>
                                        <label className="text-sm font-bold text-white">
                                            {t.tempo}
                                        </label>
                                    </div>
                                    <div className="flex items-center gap-2 font-mono">
                                        <span className="text-xl font-black text-cyan-400">
                                            {displayedPlaybackPercentage}%
                                        </span>
                                        {initialTempoBpm && (
                                            <span className="text-xs text-slate-400">
                                                ({displayedBpm} BPM)
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {selectedMode === 'retical' ? (
                                    <div className="space-y-3">
                                        <div className="flex flex-wrap gap-2">
                                            {RANKED_TEMPOS.map(rate => (
                                                <button
                                                    key={rate}
                                                    onClick={() => onPlaybackTempoMultiplierChange(rate)}
                                                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                                                        Math.abs(initialPlaybackTempoMultiplier - rate) < 0.001
                                                            ? 'bg-amber-500 text-slate-950 font-extrabold shadow-lg ring-2 ring-amber-300'
                                                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                                                    }`}
                                                >
                                                    {rate}x
                                                </button>
                                            ))}
                                        </div>
                                        <p className="text-[11px] text-amber-400/90 font-medium">
                                            {t.rankedTempoNotice}
                                        </p>
                                    </div>
                                ) : (
                                    <div className="space-y-3">
                                        <div className="flex flex-wrap gap-2">
                                            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => {
                                                const isAllowed = rate * 100 >= minTempoPercentage && rate * 100 <= maxTempoPercentage;
                                                return (
                                                    <button
                                                        key={rate}
                                                        onClick={() => isAllowed && onPlaybackTempoMultiplierChange(rate)}
                                                        disabled={!isAllowed}
                                                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                                                            initialPlaybackTempoMultiplier === rate
                                                                ? 'bg-cyan-600 text-white shadow-md'
                                                                : isAllowed
                                                                    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                                                    : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                                                        }`}
                                                    >
                                                        {rate}x
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <input
                                            type="range"
                                            min={minTempoPercentage}
                                            max={maxTempoPercentage}
                                            step="1"
                                            value={displayedPlaybackPercentage}
                                            onChange={(e) => onPlaybackTempoMultiplierChange(parseInt(e.target.value, 10) / 100)}
                                            className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                                        />
                                    </div>
                                )}
                            </div>

                            {/* Display & Game View (directly under tempo) */}
                            <div className="pt-5 border-t border-white/5 space-y-4">
                                <div className="flex items-center gap-2 text-cyan-400">
                                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
                                        <line x1="8" y1="21" x2="16" y2="21"/>
                                        <line x1="12" y1="17" x2="12" y2="21"/>
                                    </svg>
                                    <label className="text-sm font-bold text-white">
                                        {t.displayAndLabelsHeader}
                                    </label>
                                </div>

                                {/* Active Configuration Summary Badges */}
                                <div className="grid grid-cols-2 gap-3">
                                    <div className="p-3 rounded-2xl bg-slate-800/60 border border-slate-700/60 space-y-1">
                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                            {t.gameViewLabel}
                                        </span>
                                        <span className="text-xs md:text-sm font-black text-cyan-300 block capitalize truncate">
                                            {getViewModeTitle(viewMode, instrumentMode)}
                                        </span>
                                    </div>
                                    <div className="p-3 rounded-2xl bg-slate-800/60 border border-slate-700/60 space-y-1">
                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                                            {t.noteLabelsLabel}
                                        </span>
                                        <span className="text-xs md:text-sm font-black text-cyan-300 block capitalize truncate">
                                            {noteLabelType === 'noteName' ? t.noteLabelNameDisplay : noteLabelType === 'fingering' ? t.noteLabelFingeringDisplay : noteLabelType === 'qwerty' ? t.noteLabelQwertyDisplay : t.noteLabelNoneDisplay}
                                        </span>
                                    </div>
                                </div>

                                {/* Concise Explanatory Callout */}
                                <div className="p-3.5 rounded-2xl bg-cyan-950/20 border border-cyan-500/20 text-xs text-slate-300 leading-relaxed space-y-1.5">
                                    <div className="flex items-center gap-2 font-bold text-cyan-300 text-xs">
                                        <svg className="w-4 h-4 shrink-0 text-cyan-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <circle cx="12" cy="12" r="10"/>
                                            <line x1="12" y1="16" x2="12" y2="12"/>
                                            <line x1="12" y1="8" x2="12.01" y2="8"/>
                                        </svg>
                                        <span>{t.visualSettingsHeader}</span>
                                    </div>
                                    <p className="text-[11px] text-slate-400 leading-normal">
                                        {instrumentMode === 'drum' ? t.displayPanelDescDrum : t.displayPanelDesc}
                                    </p>
                                </div>

                                {/* Direct Action Button to Settings */}
                                {onOpenSettings && (
                                    <button
                                        type="button"
                                        onClick={() => onOpenSettings("view-mode")}
                                        className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-black text-xs md:text-sm shadow-md transition-all hover:scale-[1.01] active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                                    >
                                        <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                        </svg>
                                        <span>{t.openDisplaySettingsBtn}</span>
                                    </button>
                                )}
                            </div>

                            {/* Hand Selection (Only for Practice) */}
                            {isPractice && (
                                <div className="pt-4 border-t border-white/5">
                                    <div className="flex items-center gap-2 mb-3 text-cyan-400">
                                        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <path d="M18 11V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v0"/>
                                            <path d="M14 10V4a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v2"/>
                                            <path d="M10 10.5V6a2 2 0 0 0-2-2v0a2 2 0 0 0-2 2v8"/>
                                            <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>
                                        </svg>
                                        <label className="text-sm font-bold text-white">
                                            {t.handSelection}
                                        </label>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                        {(['left', 'right', 'both'] as PracticeHand[]).map(hand => (
                                            <button
                                                key={hand}
                                                onClick={() => setPracticeHand(hand)}
                                                className={`py-2 px-3 text-xs rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 ${
                                                    practiceHand === hand
                                                        ? 'bg-cyan-600 text-white shadow-md'
                                                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                                }`}
                                            >
                                                <span>{hand === 'left' ? t.leftHand : hand === 'right' ? t.rightHand : t.bothHands}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Assists / Toggles */}
                            {isPractice && (
                                <div className="pt-4 border-t border-white/5 space-y-3">
                                    {selectedMode === 'practice_lenient' && (
                                        <div 
                                            role="button"
                                            tabIndex={0}
                                            onClick={() => setIsNonStop(!isNonStop)}
                                            onKeyDown={e => (e.key === ' ' || e.key === 'Enter') && setIsNonStop(!isNonStop)}
                                            className="flex items-center justify-between cursor-pointer p-2.5 rounded-xl bg-slate-800/40 hover:bg-slate-800/70 transition-colors select-none"
                                        >
                                            <div className="pointer-events-none">
                                                <span className="text-xs font-bold text-slate-200">{t.nonStopMode}</span>
                                                <p className="text-[10px] text-slate-400">{t.nonStopDesc}</p>
                                            </div>
                                            <div className="flex items-center pointer-events-none">
                                                <div className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${isNonStop ? 'bg-cyan-500' : 'bg-slate-700'}`}>
                                                    <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${isNonStop ? 'translate-x-5' : 'translate-x-0'}`} />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                    <div 
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => setIsHpEnabled(!isHpEnabled)}
                                        onKeyDown={e => (e.key === ' ' || e.key === 'Enter') && setIsHpEnabled(!isHpEnabled)}
                                        className="flex items-center justify-between cursor-pointer p-2.5 rounded-xl bg-slate-800/40 hover:bg-slate-800/70 transition-colors select-none"
                                    >
                                        <div className="pointer-events-none">
                                            <span className="text-xs font-bold text-slate-200">{t.enableHp}</span>
                                            <p className="text-[10px] text-slate-400">{t.enableHpDesc}</p>
                                        </div>
                                        <div className="flex items-center pointer-events-none">
                                            <div className={`w-11 h-6 flex items-center rounded-full p-1 transition-colors ${isHpEnabled ? 'bg-cyan-500' : 'bg-slate-700'}`}>
                                                <div className={`bg-white w-4 h-4 rounded-full shadow-md transform transition-transform ${isHpEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            )}

                        </div>

                        {/* Panel B: Backing Track & Sync */}
                        <div className="bg-slate-900/70 p-6 rounded-3xl border border-white/10 space-y-6">
                            
                            {/* Backing Track Selection */}
                            <div>
                                <div className="flex items-center gap-2 mb-3 text-cyan-400">
                                    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <path d="M9 18V5l12-2v13"/>
                                        <circle cx="6" cy="18" r="3"/>
                                        <circle cx="18" cy="16" r="3"/>
                                    </svg>
                                    <label className="text-sm font-bold text-white">
                                        {t.backingTrackHeader}
                                    </label>
                                </div>

                                <div className="grid grid-cols-3 gap-2 mb-3">
                                    <button
                                        type="button"
                                        onClick={() => setBackingType('none')}
                                        className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                                            backingType === 'none'
                                                ? 'bg-cyan-600 text-white shadow-md'
                                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                        }`}
                                    >
                                        {t.backingNone}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setBackingType('mp3')}
                                        className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                                            backingType === 'mp3'
                                                ? 'bg-cyan-600 text-white shadow-md'
                                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                        }`}
                                    >
                                        {t.backingMp3}
                                    </button>
                                    {midiLink && (
                                        <button
                                            type="button"
                                            onClick={() => setBackingType('online')}
                                            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all ${
                                                backingType === 'online'
                                                    ? 'bg-cyan-600 text-white shadow-md'
                                                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                                        }`}
                                        >
                                            {t.backingOnline}
                                        </button>
                                    )}
                                </div>

                                {backingType === 'mp3' && (
                                    <div className="p-3 bg-slate-800/60 rounded-xl border border-slate-700/60 space-y-2">
                                        <input
                                            type="file"
                                            accept="audio/mp3,audio/wav,audio/*"
                                            onChange={handleMp3Upload}
                                            ref={mp3InputRef}
                                            className="text-xs text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-cyan-600 file:text-white hover:file:bg-cyan-500 cursor-pointer"
                                        />
                                        {backingTrackFile && (
                                            <p className="text-[11px] text-emerald-400 font-semibold truncate flex items-center gap-1">
                                                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>
                                                <span>File: {backingTrackFile.name}</span>
                                            </p>
                                        )}
                                    </div>
                                )}

                                {backingType === 'online' && midiLink && (
                                    <div className="p-3 rounded-xl bg-slate-800/60 border border-slate-700/60 text-xs">
                                        <span className="font-semibold text-cyan-400 block mb-1">{t.streamingLink}</span>
                                        <span className="text-slate-400 truncate block text-[11px]">{normalizeYoutubeUrl(midiLink)}</span>
                                    </div>
                                )}
                            </div>

                            {/* MIDI & Audio Latency Offset */}
                            <div className="pt-4 border-t border-white/5 space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 text-cyan-400">
                                        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <circle cx="12" cy="12" r="10"/>
                                            <polyline points="12 6 12 12 16 14"/>
                                        </svg>
                                        <div>
                                            <label className="text-sm font-bold text-white block">
                                                MIDI &amp; Audio Latency Offset
                                            </label>
                                            <span className="text-[11px] text-slate-400 block">
                                                {t.latencyOffsetDesc}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-end shrink-0 bg-slate-800/80 border border-cyan-500/20 px-2.5 py-1 rounded-xl">
                                        <span className="text-[9px] text-slate-400 uppercase font-bold tracking-wider">
                                            Avg Input
                                        </span>
                                        <span className="font-mono text-cyan-400 font-black text-xs tabular-nums">
                                            {Math.abs(userAverageOffset) < 1000 && userAverageOffset !== 0
                                                ? `${userAverageOffset > 0 ? `+${Math.round(userAverageOffset)}` : Math.round(userAverageOffset)}ms`
                                                : "0ms"}
                                        </span>
                                    </div>
                                </div>

                                {/* Direct Action Buttons: Open Settings & Launch Sync Tuner */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {onOpenSettings && (
                                        <button 
                                            type="button"
                                            onClick={() => onOpenSettings("note-offset-section")} 
                                            className="py-2.5 px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-slate-700/80 hover:border-cyan-500/50 text-slate-200 hover:text-white text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-95 shadow-sm"
                                            title={t.settingsTitle}
                                        >
                                            <svg className="w-4 h-4 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"></path>
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"></path>
                                            </svg>
                                            <span>{t.settingsTitle}</span>
                                        </button>
                                    )}
                                    <button 
                                        type="button"
                                        onClick={() => {
                                            let backingConfig = undefined;
                                            if (backingType === 'mp3' && backingTrackFile) {
                                                backingConfig = {
                                                    type: 'mp3' as const,
                                                    url: backingTrackBlobUrl || URL.createObjectURL(backingTrackFile),
                                                    offsetMs: backingTrackOffset
                                                };
                                            } else if (backingType === 'online' && midiLink) {
                                                const isYoutube = midiLink.includes('youtube.com') || midiLink.includes('youtu.be');
                                                backingConfig = {
                                                    type: isYoutube ? 'youtube' as const : 'link' as const,
                                                    url: midiLink,
                                                    offsetMs: backingTrackOffset
                                                };
                                            }
                                            onStartGame({
                                                waitMode: 'off',
                                                playbackTempoMultiplier: initialPlaybackTempoMultiplier,
                                                practiceHand: 'both',
                                                noteToleranceMs: 280,
                                                accuracyLevel: 3,
                                                isNonStop: true,
                                                backingTrack: backingConfig,
                                                instrumentMode,
                                                isCalibrationMode: true
                                            });
                                        }}
                                        className="py-2.5 px-3 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 hover:border-cyan-400 text-cyan-300 hover:text-white text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-95 shadow-sm"
                                    >
                                        <svg className="w-4 h-4 text-cyan-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                            <polygon points="5 3 19 12 5 21 5 3"/>
                                        </svg>
                                        <span>Audio Offset</span>
                                    </button>
                                </div>

                                {/* 3 Latency Offsets Overview / Keterangan */}
                                <div className="p-3.5 bg-slate-800/40 border border-slate-700/60 rounded-2xl space-y-2.5 text-xs">
                                    <div className="text-slate-300 font-semibold text-[11px] leading-relaxed">
                                        {appLanguage === 'id' 
                                            ? "Tersedia 3 jenis penyesuaian latensi untuk menyelaraskan audio dan ketukan Anda:"
                                            : appLanguage === 'es'
                                                ? "Hay 3 tipos de ajuste de latencia para sincronizar audio y notas:"
                                                : "There are 3 types of latency offsets to synchronize audio and note inputs:"}
                                    </div>
                                    <div className="space-y-1.5 text-[11px] text-slate-300/90">
                                        <div className="flex items-start gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 mt-1.5 shrink-0" />
                                            <div>
                                                <strong className="text-cyan-300">1. {t.midiHitTimingOffset || "Hitbox Offset"}:</strong>{" "}
                                                <span className="text-slate-400">
                                                    {appLanguage === 'id'
                                                        ? "Kompensasi delay respons ketukan keyboard / controller MIDI terhadap garis hitline."
                                                        : appLanguage === 'es'
                                                            ? "Compensa el retraso de entrada de tu teclado o controlador MIDI."
                                                            : "Compensates for hardware input delay from your MIDI keyboard/controller."}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="flex items-start gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400 mt-1.5 shrink-0" />
                                            <div>
                                                <strong className="text-blue-300">2. {t.metronomeOffset || "Metronome Offset"}:</strong>{" "}
                                                <span className="text-slate-400">
                                                    {appLanguage === 'id'
                                                        ? "Kalibrasi keselarasan klik suara metronom dengan garis nada falling notes."
                                                        : appLanguage === 'es'
                                                            ? "Calibra los clics del metrónomo con la línea de impacto de notas."
                                                            : "Aligns the metronome audio clicks with visual falling notes."}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="flex items-start gap-2">
                                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 mt-1.5 shrink-0" />
                                            <div>
                                                <strong className="text-emerald-300">3. {t.mp3AudioOffset || "Audio Offset"}:</strong>{" "}
                                                <span className="text-slate-400">
                                                    {appLanguage === 'id'
                                                        ? "Sinkronisasi ketukan audio MP3 atau streaming YouTube."
                                                        : appLanguage === 'es'
                                                            ? "Sincroniza el audio MP3 o de YouTube con las notas."
                                                            : "Aligns external MP3 audio or YouTube audio streams."}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="pt-2 border-t border-white/5 text-[11px] text-slate-400 flex items-center gap-1.5">
                                        <svg className="w-3.5 h-3.5 text-cyan-400 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                        </svg>
                                        <span>
                                            {appLanguage === 'id'
                                                ? "Untuk mengatur nilai milidetik (ms) masing-masing offset, silakan ke menu Pengaturan atau gunakan Audio Offset."
                                                : appLanguage === 'es'
                                                    ? "Para configurar los valores en milisegundos (ms), ve a Ajustes o usa Audio Offset."
                                                    : "To adjust millisecond (ms) values for each offset, open Settings or calibrate via Audio Offset."}
                                        </span>
                                    </div>
                                </div>

                                {(midiLink || midiOffset != null) && (
                                    <div className="p-3 rounded-xl bg-black/40 border border-white/5 text-xs text-slate-400 space-y-1">
                                        {midiLink && (
                                            <div className="flex items-start gap-2">
                                                <span className="font-bold text-slate-300 whitespace-nowrap">{t.defaultSource}</span>
                                                <a href={midiLink} target="_blank" rel="noopener noreferrer" className="text-cyan-400 hover:underline break-all">{normalizeYoutubeUrl(midiLink)}</a>
                                            </div>
                                        )}
                                        {midiOffset != null && (
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-slate-300">{t.defaultOffset}</span>
                                                <span className="text-cyan-300 font-mono">{midiOffset > 0 ? `+${midiOffset}` : midiOffset}ms</span>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                        </div>

                    </div>
                </div>

            </main>

            {/* Sticky Bottom Action Bar */}
            <footer className="fixed bottom-0 left-0 right-0 z-50 bg-slate-900/95 border-t border-cyan-500/30 p-3 md:p-4 backdrop-blur-md shadow-2xl">
                <div className="max-w-7xl w-full mx-auto flex items-center justify-between gap-4">
                    
                    {/* Selected Mode Summary */}
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                            {selectedMode === 'practice_lenient' ? (
                                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M7 20h10M10 20c0-4.5 1.5-7 6-8M16 12c-4.5 0-7-1.5-8-6 4.5 0 7 1.5 8 6z"/></svg>
                            ) : selectedMode === 'practice_strict' ? (
                                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>
                            ) : selectedMode === 'retical' ? (
                                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M18 2H6v7a6 6 0 0 0 12 0V2z"/></svg>
                            ) : (
                                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
                            )}
                        </div>
                        <div>
                            <div className="text-xs text-slate-400 font-medium">{t.modeReadyLabel}</div>
                            <div className="text-sm md:text-base font-black text-white">
                                {selectedMode === 'practice_lenient' 
                                    ? t.lenientPracticeTitle 
                                    : selectedMode === 'practice_strict' 
                                        ? t.strictPracticeTitle 
                                        : selectedMode === 'retical' 
                                            ? t.reticalModeTitle 
                                            : t.autoplayTitle}
                                <span className="text-xs text-cyan-400 ml-2 font-mono">({displayedPlaybackPercentage}%)</span>
                                <span className="hidden md:inline-flex items-center gap-1.5 ml-3 text-xs font-semibold text-slate-400 border-l border-white/10 pl-3">
                                    <span className="text-slate-500">View:</span>
                                    <span className="text-cyan-300 font-bold capitalize">{getViewModeTitle(viewMode, instrumentMode)}</span>
                                    <span className="text-slate-500">•</span>
                                    <span className="text-slate-500">Label:</span>
                                    <span className="text-cyan-300 font-bold capitalize">{noteLabelType}</span>
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Start Button */}
                    <button
                        onClick={handleStart}
                        className="bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 hover:from-cyan-400 hover:via-blue-500 hover:to-indigo-500 text-white font-black py-3.5 px-8 md:px-12 rounded-2xl shadow-md transition-all hover:scale-105 active:scale-95 text-base md:text-lg flex items-center gap-3"
                    >
                        <span>{t.startGameAction}</span>
                        <svg className="w-5 h-5 fill-current" viewBox="0 0 20 20">
                            <path d="M6.3 2.841A1.5 1.5 0 004 4.11V15.89a1.5 1.5 0 002.3 1.269l9.344-5.89a1.5 1.5 0 000-2.538L6.3 2.84z"/>
                        </svg>
                    </button>

                </div>
            </footer>

        </div>
    );
});

export default ModeSelection;
