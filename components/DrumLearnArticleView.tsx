import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AppLanguage } from '../types';
import {
  DRUM_LEARN_LESSONS,
  DRUM_LESSON_LIST,
  DRUM_MIDI,
  DRUM_PIECE_META,
  DrumLearnLesson,
} from '../drumLearnData';

export type DrumViewTarget = 'drum_mania' | 'sheet' | 'falling';
export type DrumChapterId =
  | 'beginner'
  | 'notation'
  | 'engine'
  | 'technique'
  | 'controls'
  | 'theory'
  | 'exercises'
  | 'eartraining'
  | 'midieditor'
  | 'videos';

interface DrumLearnArticleViewProps {
  onBackToMainMenu: () => void;
  onLaunchDrumPractice: (
    lessonId: string,
    viewTarget: DrumViewTarget,
    bpm?: number,
    bars?: number,
    openModeSelection?: boolean,
  ) => void;
  initialChapter?: DrumChapterId | 'kit' | 'drills' | 'rudiments' | 'grooves' | 'fills';
  onOpenMidiEditor?: () => void;
  isModal?: boolean;
  onCloseModal?: () => void;
  appLanguage?: AppLanguage;
}

const ChapterIcon: React.FC<{ id: DrumChapterId; active: boolean }> = ({ id, active }) => {
  const cls = `w-4 h-4 ${active ? 'text-cyan-400' : 'text-slate-500'}`;
  switch (id) {
    case 'beginner':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="10" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
      );
    case 'notation':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 18V5l12-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="18" cy="16" r="3" />
        </svg>
      );
    case 'engine':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="16" rx="2" /><line x1="8" y1="8" x2="8" y2="16" /><line x1="12" y1="6" x2="12" y2="14" /><line x1="16" y1="10" x2="16" y2="16" />
        </svg>
      );
    case 'technique':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2v6" /><path d="m4.93 10.93 4.24 4.24" /><path d="M2 18h20" /><path d="m19.07 10.93-4.24 4.24" />
        </svg>
      );
    case 'controls':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="2" y="5" width="20" height="14" rx="2" /><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M8 13h8" />
        </svg>
      );
    case 'theory':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m3 21 9-9" /><path d="m21 3-9 9" /><circle cx="12" cy="12" r="3" />
        </svg>
      );
    case 'exercises':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 20V10" /><path d="M18 20V4" /><path d="M6 20v-4" />
        </svg>
      );
    case 'eartraining':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8.5a6.5 6.5 0 1 1 13 0c0 6-6 6-6 10a3.5 3.5 0 1 1-7 0" />
          <path d="M15 8.5a2.5 2.5 0 0 0-5 0v1a2 2 0 1 1 0 4" />
        </svg>
      );
    case 'midieditor':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="4" y1="21" x2="4" y2="14" /><line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" /><line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" /><line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" /><line x1="9" y1="8" x2="15" y2="8" /><line x1="17" y1="16" x2="23" y2="16" />
        </svg>
      );
    case 'videos':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polygon points="5 3 19 12 5 21 5 3" />
        </svg>
      );
  }
};

// Shared Figure Blueprint Card matching LearnArticleView.tsx
const FigureCard: React.FC<{
  fig: string;
  title: string;
  badge: string;
  children: React.ReactNode;
}> = ({ fig, title, badge, children }) => (
  <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-6 md:p-8 space-y-6 shadow-2xl backdrop-blur-sm">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
      <div>
        <span className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest block">
          {fig}
        </span>
        <h3 className="text-base md:text-lg font-bold text-white mt-1">{title}</h3>
      </div>
      <span className="text-xs font-mono text-slate-300 bg-slate-800/80 px-3 py-1 rounded-lg border border-slate-700">
        {badge}
      </span>
    </div>
    {children}
  </div>
);

const DrumBeatGrid: React.FC<{ lesson: DrumLearnLesson; lang: AppLanguage }> = ({ lesson, lang }) => {
  const previewBar = lesson.id === 'rock_beat_plus_fill' ? lesson.bars[3] : lesson.bars[0];
  const activeMidis = useMemo(() => {
    const order = [
      DRUM_MIDI.CRASH,
      DRUM_MIDI.RIDE,
      DRUM_MIDI.HI_HAT_OPEN,
      DRUM_MIDI.HI_HAT_CLOSED,
      DRUM_MIDI.HIGH_TOM,
      DRUM_MIDI.LOW_TOM,
      DRUM_MIDI.SNARE,
      DRUM_MIDI.FLOOR_TOM,
      DRUM_MIDI.KICK,
      DRUM_MIDI.HI_HAT_FOOT,
    ];
    const present = new Set<number>();
    lesson.bars.forEach((b) => b.forEach((h) => present.add(h.midi)));
    return order.filter((m) => present.has(m));
  }, [lesson]);

  const stepLabels =
    lesson.stepsPerBar === 12
      ? ['1', 't', 'l', '2', 't', 'l', '3', 't', 'l', '4', 't', 'l']
      : ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'];
  const beatStep = lesson.stepsPerBar === 12 ? 3 : 4;

  return (
    <div className="bg-[#090d16] border border-slate-800 rounded-xl p-3.5 overflow-x-auto custom-scrollbar">
      <div className="min-w-[460px]">
        <div className="flex items-center gap-1.5 mb-2">
          <div className="w-16 shrink-0 text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500">
            {lesson.id === 'rock_beat_plus_fill' ? 'BAR 4' : 'COUNT'}
          </div>
          <div
            className="grid flex-1 gap-1"
            style={{ gridTemplateColumns: `repeat(${lesson.stepsPerBar}, minmax(0, 1fr))` }}
          >
            {stepLabels.map((lbl, idx) => (
              <div
                key={idx}
                className={`text-center text-[10px] font-mono font-bold ${
                  idx % beatStep === 0 ? 'text-cyan-400' : 'text-slate-500'
                }`}
              >
                {lbl}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          {activeMidis.map((midi) => {
            const meta = DRUM_PIECE_META[midi];
            return (
              <div key={midi} className="flex items-center gap-1.5">
                <div className="w-16 shrink-0 flex items-center gap-1.5 pr-1">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: meta?.color || '#94a3b8' }} />
                  <span className="text-[11px] font-mono font-bold text-slate-300 truncate">{meta?.short || midi}</span>
                </div>
                <div
                  className="grid flex-1 gap-1"
                  style={{ gridTemplateColumns: `repeat(${lesson.stepsPerBar}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: lesson.stepsPerBar }, (_, step) => {
                    const hit = previewBar.find((h) => h.step === step && h.midi === midi);
                    const isDownbeat = step % beatStep === 0;
                    return (
                      <div
                        key={step}
                        title={hit ? `${meta?.name[lang] || meta?.short}${hit.ghost ? ' (Ghost)' : hit.accent ? ' (Accent)' : ''}` : undefined}
                        className={`h-6 rounded flex items-center justify-center text-[10px] font-mono font-black ${
                          hit
                            ? hit.ghost
                              ? 'border border-dashed text-slate-200 opacity-80'
                              : 'text-slate-950 shadow-sm'
                            : isDownbeat
                              ? 'bg-slate-800/80 border border-slate-700/60'
                              : 'bg-slate-900/70 border border-slate-800/60'
                        }`}
                        style={
                          hit
                            ? hit.ghost
                              ? { borderColor: meta?.color, backgroundColor: `${meta?.color}25` }
                              : { backgroundColor: meta?.color }
                            : undefined
                        }
                      >
                        {hit ? (hit.ghost ? 'g' : hit.accent ? '>' : '•') : ''}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};


interface DrumTutorialVideo {
  id: string;
  ytId: string;
  url: string;
  tag: string;
  duration: string;
  category: string;
  categoryId: string;
  categoryEs: string;
  title: string;
  titleId: string;
  titleEs: string;
  description: string;
  descriptionId: string;
  descriptionEs: string;
  keyTakeaways: string[];
  keyTakeawaysId: string[];
  keyTakeawaysEs: string[];
  chapterTarget: DrumChapterId;
}

const DRUM_TUTORIAL_VIDEOS: DrumTutorialVideo[] = [
  {
    id: 'drum_notation',
    ytId: 'Zsjr3PuTbPU',
    url: 'https://www.youtube.com/watch?v=Zsjr3PuTbPU',
    tag: 'NOTATION',
    duration: '10 MIN',
    category: 'Drum Notation & Reading',
    categoryId: 'Notasi & Membaca Drum',
    categoryEs: 'Notación y Lectura',
    title: 'Drum Notation for Dummies',
    titleId: 'Dasar Membaca Notasi Drum',
    titleEs: 'Notación de Batería para Principiantes',
    description: 'Complete beginner breakdown of the 5-line percussion staff, note values, time signatures, and subdivisions.',
    descriptionId: 'Penjelasan lengkap paranada perkusi 5 garis, nilai not, tanda birama, dan subdivisi untuk pemula.',
    descriptionEs: 'Guía completa del pentagrama de percusión, figuras, compases y subdivisiones.',
    keyTakeaways: ['Staff position for kick, snare, toms & cymbals', 'Quarter, 8th, and 16th subdivisions', 'How to read time signatures cleanly'],
    keyTakeawaysId: ['Posisi garis untuk kick, snare, tom & simbal', 'Subdivisi not 1/4, 1/8, dan 1/16', 'Cara membaca tanda birama dengan cepat'],
    keyTakeawaysEs: ['Posición de bombo, caja, toms y platos', 'Subdivisiones básicas', 'Lectura de compases'],
    chapterTarget: 'notation',
  },
  {
    id: 'matched_grip',
    ytId: '6nq-JeTUIEY',
    url: 'https://www.youtube.com/watch?v=6nq-JeTUIEY',
    tag: 'TECHNIQUE',
    duration: '8 MIN',
    category: 'Grip & Biomechanics',
    categoryId: 'Grip & Biomekanika',
    categoryEs: 'Agarre y Biomecánica',
    title: 'How To Hold Drumsticks (Matched Grip)',
    titleId: 'Cara Memegang Stik Drum (Matched Grip)',
    titleEs: 'Cómo Sujetar las Baquetas (Matched Grip)',
    description: 'Find your natural stick fulcrum, avoid the death grip, and switch fluidly between German, American, and French angles.',
    descriptionId: 'Temukan titik tumpu (fulcrum) alami stik, hindari genggaman kaku, dan kuasai sudut German, American, serta French grip.',
    descriptionEs: 'Encuentra el fulcro natural y domina los ángulos alemán, americano y francés.',
    keyTakeaways: ['Finding the 1/3 fulcrum bounce point', 'Relaxed fingers for effortless rebound', 'Avoiding wrist tension and injury'],
    keyTakeawaysId: ['Mencari titik pantul fulcrum 1/3 stik', 'Jari rileks untuk rebound ringan', 'Menghindari cedera dan tegang pergelangan'],
    keyTakeawaysEs: ['Punto de fulcro 1/3', 'Dedos relajados para rebote', 'Prevención de lesiones'],
    chapterTarget: 'technique',
  },
  {
    id: 'all_40_rudiments',
    ytId: 'ebQxttu1X8g',
    url: 'https://www.youtube.com/watch?v=ebQxttu1X8g',
    tag: 'RUDIMENTS',
    duration: 'MASTERCLASS',
    category: 'Rudiments & Sticking Theory',
    categoryId: 'Teori Rudimen & Sticking',
    categoryEs: 'Teoría de Rudimentos',
    title: 'All 40 Drum Rudiments Explained',
    titleId: 'Penjelasan Lengkap 40 Rudimen Drum',
    titleEs: 'Los 40 Rudimentos de Batería Explicados',
    description: 'A single reference covering single strokes, double strokes, paradiddles, flams, drags, and ratamacues with practice tips.',
    descriptionId: 'Referensi lengkap mulai dari single stroke, double stroke, paradiddle, flam, drag, hingga ratamacue beserta tips latihan.',
    descriptionEs: 'Referencia completa de golpes simples, dobles, paradiddles, flams y drags.',
    keyTakeaways: ['Core families: rolls, diddles, flams & drags', 'Even left/right velocity balance', 'Translating snare rudiments around the kit'],
    keyTakeawaysId: ['Keluarga inti: roll, diddle, flam & drag', 'Keseimbangan tenaga tangan kiri/kanan', 'Memindahkan rudimen snare ke seluruh kit'],
    keyTakeawaysEs: ['Familias de rudimentos', 'Balance entre ambas manos', 'Aplicación al kit'],
    chapterTarget: 'theory',
  },
  {
    id: 'rock_beats',
    ytId: 'kclUtptKsT8',
    url: 'https://www.youtube.com/watch?v=kclUtptKsT8',
    tag: 'GROOVE',
    duration: 'LESSON 1/5',
    category: 'Core Rock & Pop Grooves',
    categoryId: 'Groove Rock & Pop Inti',
    categoryEs: 'Grooves Rock y Pop',
    title: 'Rock Drum Beats - Beginner Drum Lesson',
    titleId: 'Beat Drum Rock untuk Pemula',
    titleEs: 'Ritmos de Rock para Principiantes',
    description: 'Build your first rock grooves step by step while locking kick, snare backbeat, and steady 8th-note hi-hats together.',
    descriptionId: 'Bangun groove rock pertama bertahap sambil mengunci kick, backbeat snare, dan hi-hat 1/8 yang stabil.',
    descriptionEs: 'Construye tus primeros grooves de rock bloqueando bombo, caja y hi-hat.',
    keyTakeaways: ['Backbeat anchor on beats 2 and 4', 'Coordinating kick drum between hi-hat hits', 'Keeping consistent pocket at slow BPM'],
    keyTakeawaysId: ['Jangkar backbeat di ketukan 2 dan 4', 'Koordinasi kick di antara pukulan hi-hat', 'Menjaga pocket di BPM lambat'],
    keyTakeawaysEs: ['Backbeat en tiempos 2 y 4', 'Coordinación de bombo y hi-hat', 'Pulso constante'],
    chapterTarget: 'theory',
  },
  {
    id: 'rock_fills',
    ytId: '8XCHBwCQ3Oo',
    url: 'https://www.youtube.com/watch?v=8XCHBwCQ3Oo',
    tag: 'FILLS',
    duration: 'ESSENTIALS',
    category: 'Fills & Song Transitions',
    categoryId: 'Fill & Transisi Lagu',
    categoryEs: 'Fills y Transiciones',
    title: '7 Rock Drum Fills for Beginners',
    titleId: '7 Fill Drum Rock Wajib Pemula',
    titleEs: '7 Fills de Rock para Principiantes',
    description: 'Learn seven widely used rock fills across snare and toms to transition smoothly into Beat 1 crash hits.',
    descriptionId: 'Pelajari tujuh fill rock populer di snare dan tom untuk transisi mulus menuju crash di ketukan 1.',
    descriptionEs: 'Aprende siete fills clásicos para enlazar secciones hacia el tiempo 1.',
    keyTakeaways: ['3+1 bar phrasing structure', 'Smooth tom walkdown transitions', 'Returning cleanly on Beat 1 crash + kick'],
    keyTakeawaysId: ['Struktur frase 3+1 bar', 'Transisi tom walkdown yang rapi', 'Kembali tepat di crash + kick ketukan 1'],
    keyTakeawaysEs: ['Fraseo 3+1 compases', 'Descenso por toms', 'Entrada en crash tiempo 1'],
    chapterTarget: 'theory',
  },
  {
    id: 'midi_drums',
    ytId: '3cQaqUVafKo',
    url: 'https://www.youtube.com/watch?v=3cQaqUVafKo',
    tag: 'MIDI PROD',
    duration: 'STUDIO',
    category: 'MIDI Programming & Mixing',
    categoryId: 'Pemrograman & Mixing MIDI',
    categoryEs: 'Programación MIDI',
    title: 'How to Program Realistic MIDI Drums',
    titleId: 'Cara Memprogram Drum MIDI agar Natural',
    titleEs: 'Cómo Programar Batería MIDI Realista',
    description: 'Practical velocity, timing humanization, and arrangement habits so programmed Channel 10 drum parts sound alive.',
    descriptionId: 'Tips praktis variasi velocity, humanisasi timing, dan aransemen agar drum Channel 10 terdengar hidup.',
    descriptionEs: 'Técnicas de velocidad y humanización para pistas MIDI del Canal 10.',
    keyTakeaways: ['Dynamic velocity curves for snare & hats', 'Humanizing off-grid groove feel', 'Avoiding machine-gun cymbal hits'],
    keyTakeawaysId: ['Kurva velocity dinamis untuk snare & hi-hat', 'Humanisasi timing biar tidak kaku', 'Menghindari suara simbal seperti mesin'],
    keyTakeawaysEs: ['Dinámica de velocidad', 'Humanización de timing', 'Platos naturales'],
    chapterTarget: 'midieditor',
  },
];

type DrumEarMode = 'kit' | 'pattern';
type DrumEarItem = {
  id: string;
  label: string;
  labelId: string;
  hint: string;
  midi?: number;
  steps?: { step: number; midi: number; vel: number }[];
};

const DRUM_EAR_KIT_ITEMS: DrumEarItem[] = [
  { id: 'kick', label: 'Kick Drum', labelId: 'Kick Drum (Bass)', hint: 'MIDI 36 · Low punch', midi: 36 },
  { id: 'snare', label: 'Snare Drum', labelId: 'Snare Drum', hint: 'MIDI 38 · Crisp crack', midi: 38 },
  { id: 'chh', label: 'Closed Hi-Hat', labelId: 'Hi-Hat Tertutup', hint: 'MIDI 42 · Tight chick', midi: 42 },
  { id: 'htom', label: 'High Tom', labelId: 'High Tom', hint: 'MIDI 48 · Bright tom', midi: 48 },
  { id: 'ftom', label: 'Floor Tom', labelId: 'Floor Tom', hint: 'MIDI 41 · Deep tom', midi: 41 },
  { id: 'crash', label: 'Crash Cymbal', labelId: 'Crash Cymbal', hint: 'MIDI 49 · Wide splash', midi: 49 },
];

const DRUM_EAR_PATTERN_ITEMS: DrumEarItem[] = [
  {
    id: 'four_floor',
    label: 'Four on the Floor',
    labelId: 'Four on the Floor (Disco/Pop)',
    hint: 'Kick 1-2-3-4 · Snare 2 & 4',
    steps: [
      { step: 0, midi: 36, vel: 1 }, { step: 0, midi: 42, vel: 0.7 }, { step: 2, midi: 42, vel: 0.5 },
      { step: 4, midi: 36, vel: 0.95 }, { step: 4, midi: 38, vel: 1 }, { step: 4, midi: 42, vel: 0.7 }, { step: 6, midi: 42, vel: 0.5 },
      { step: 8, midi: 36, vel: 1 }, { step: 8, midi: 42, vel: 0.7 }, { step: 10, midi: 42, vel: 0.5 },
      { step: 12, midi: 36, vel: 0.95 }, { step: 12, midi: 38, vel: 1 }, { step: 12, midi: 42, vel: 0.7 }, { step: 14, midi: 42, vel: 0.5 },
    ],
  },
  {
    id: 'basic_rock',
    label: 'Standard Rock 8th',
    labelId: 'Rock 1/8 Standar',
    hint: 'Kick 1 & 3 · Snare 2 & 4',
    steps: [
      { step: 0, midi: 36, vel: 1 }, { step: 0, midi: 42, vel: 0.7 }, { step: 2, midi: 42, vel: 0.55 },
      { step: 4, midi: 38, vel: 1 }, { step: 4, midi: 42, vel: 0.7 }, { step: 6, midi: 42, vel: 0.55 },
      { step: 8, midi: 36, vel: 1 }, { step: 8, midi: 42, vel: 0.7 }, { step: 10, midi: 42, vel: 0.55 },
      { step: 12, midi: 38, vel: 1 }, { step: 12, midi: 42, vel: 0.7 }, { step: 14, midi: 42, vel: 0.55 },
    ],
  },
  {
    id: 'half_time',
    label: 'Half-Time Feel',
    labelId: 'Half-Time Feel',
    hint: 'Snare only on beat 3',
    steps: [
      { step: 0, midi: 36, vel: 1 }, { step: 0, midi: 42, vel: 0.7 }, { step: 2, midi: 42, vel: 0.5 },
      { step: 4, midi: 42, vel: 0.65 }, { step: 6, midi: 36, vel: 0.85 }, { step: 6, midi: 42, vel: 0.5 },
      { step: 8, midi: 38, vel: 1 }, { step: 8, midi: 42, vel: 0.7 }, { step: 10, midi: 42, vel: 0.5 },
      { step: 12, midi: 42, vel: 0.65 }, { step: 14, midi: 42, vel: 0.5 },
    ],
  },
  {
    id: 'tom_walkdown',
    label: 'Tom Walkdown Fill',
    labelId: 'Tom Walkdown Fill',
    hint: 'Snare → High Tom → Floor Tom → Crash',
    steps: [
      { step: 0, midi: 38, vel: 0.9 }, { step: 2, midi: 38, vel: 0.85 },
      { step: 4, midi: 48, vel: 0.9 }, { step: 6, midi: 48, vel: 0.85 },
      { step: 8, midi: 41, vel: 0.95 }, { step: 10, midi: 41, vel: 0.9 },
      { step: 12, midi: 49, vel: 1 }, { step: 12, midi: 36, vel: 1 },
    ],
  },
];

function triggerSynthDrum(ctx: AudioContext, midi: number, when: number, gainScale = 0.9) {
  if (midi === 36) {
    // Kick
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, when);
    osc.frequency.exponentialRampToValueAtTime(42, when + 0.14);
    g.gain.setValueAtTime(0.95 * gainScale, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.28);
    osc.connect(g).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.3);
  } else if (midi === 38) {
    // Snare (noise + body)
    const bufSize = Math.floor(ctx.sampleRate * 0.18);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1200, when);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.65 * gainScale, when);
    ng.gain.exponentialRampToValueAtTime(0.001, when + 0.18);
    noise.connect(hp).connect(ng).connect(ctx.destination);
    noise.start(when);
    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, when);
    osc.frequency.exponentialRampToValueAtTime(120, when + 0.08);
    og.gain.setValueAtTime(0.45 * gainScale, when);
    og.gain.exponentialRampToValueAtTime(0.001, when + 0.12);
    osc.connect(og).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.13);
  } else if (midi === 42) {
    // Closed Hi-Hat
    const bufSize = Math.floor(ctx.sampleRate * 0.06);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6500, when);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32 * gainScale, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.055);
    noise.connect(hp).connect(g).connect(ctx.destination);
    noise.start(when);
  } else if (midi === 48 || midi === 45 || midi === 41) {
    // Toms
    const base = midi === 48 ? 220 : midi === 45 ? 160 : 108;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 1.25, when);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, when + 0.22);
    g.gain.setValueAtTime(0.75 * gainScale, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + 0.28);
    osc.connect(g).connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.3);
  } else if (midi === 49 || midi === 51) {
    // Crash / Ride
    const dur = midi === 49 ? 0.95 : 0.45;
    const bufSize = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufSize, 1.4);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.setValueAtTime(midi === 49 ? 4200 : 5800, when);
    const g = ctx.createGain();
    g.gain.setValueAtTime((midi === 49 ? 0.42 : 0.28) * gainScale, when);
    g.gain.exponentialRampToValueAtTime(0.001, when + dur);
    noise.connect(bp).connect(g).connect(ctx.destination);
    noise.start(when);
  }
}

export const DrumLearnArticleView: React.FC<DrumLearnArticleViewProps> = ({
  onBackToMainMenu,
  onLaunchDrumPractice,
  initialChapter = 'beginner',
  onOpenMidiEditor,
  isModal = false,
  onCloseModal,
  appLanguage = 'en',
}) => {
  const isId = appLanguage === 'id';
  const isEs = appLanguage === 'es';
  const L = <T,>(en: T, id: T, es: T): T => (isId ? id : isEs ? es : en);

  const normalizedInitial: DrumChapterId =
    initialChapter === 'kit'
      ? 'controls'
      : initialChapter === 'drills'
        ? 'exercises'
        : initialChapter === 'rudiments' || initialChapter === 'grooves' || initialChapter === 'fills'
          ? 'theory'
          : initialChapter;

  const [activeChapter, setActiveChapter] = useState<DrumChapterId>(normalizedInitial);
  const articleScrollRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [theoryFilter, setTheoryFilter] = useState<'all' | 'rudiment' | 'groove' | 'fill'>('all');
  const [beginnerFlashMidi, setBeginnerFlashMidi] = useState<number | null>(null);
  const [beginnerBeatStep, setBeginnerBeatStep] = useState<number | null>(null);
  const [isBeginnerDemoPlaying, setIsBeginnerDemoPlaying] = useState(false);
  const beginnerDrumTimersRef = useRef<number[]>([]);
  useEffect(() => {
    return () => {
      beginnerDrumTimersRef.current.forEach((id) => window.clearTimeout(id));
      beginnerDrumTimersRef.current = [];
    };
  }, []);
  const [earMode, setEarMode] = useState<DrumEarMode>('kit');
  const [earTargetId, setEarTargetId] = useState<string>(DRUM_EAR_KIT_ITEMS[0].id);
  const [earGuessId, setEarGuessId] = useState<string | null>(null);
  const [earScore, setEarScore] = useState<{ correct: number; total: number; streak: number }>({
    correct: 0,
    total: 0,
    streak: 0,
  });

  const getAudioCtx = () => {
    if (!audioCtxRef.current) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtxRef.current = new AC();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  };

  const playEarItem = (item: DrumEarItem) => {
    try {
      const ctx = getAudioCtx();
      const now = ctx.currentTime + 0.02;
      if (item.midi) {
        triggerSynthDrum(ctx, item.midi, now, 0.95);
      } else if (item.steps) {
        const sixteenth = 60 / 100 / 4; // 100 BPM
        item.steps.forEach((s) => triggerSynthDrum(ctx, s.midi, now + s.step * sixteenth, s.vel * 0.9));
      }
    } catch {
      // Audio unavailable
    }
  };

  const earPool = earMode === 'kit' ? DRUM_EAR_KIT_ITEMS : DRUM_EAR_PATTERN_ITEMS;
  const activeEarTarget = earPool.find((x) => x.id === earTargetId) || earPool[0];

  const handleEarSwitchMode = (mode: DrumEarMode) => {
    setEarMode(mode);
    const pool = mode === 'kit' ? DRUM_EAR_KIT_ITEMS : DRUM_EAR_PATTERN_ITEMS;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setEarTargetId(pick.id);
    setEarGuessId(null);
  };

  const handleEarNext = () => {
    const others = earPool.filter((x) => x.id !== earTargetId);
    const next = others[Math.floor(Math.random() * others.length)] || earPool[0];
    setEarTargetId(next.id);
    setEarGuessId(null);
    playEarItem(next);
  };

  const handleEarGuess = (id: string) => {
    if (earGuessId !== null) return;
    setEarGuessId(id);
    const ok = id === activeEarTarget.id;
    setEarScore((prev) => ({
      correct: prev.correct + (ok ? 1 : 0),
      total: prev.total + 1,
      streak: ok ? prev.streak + 1 : 0,
    }));
  };

  const [drillCategory, setDrillCategory] = useState<'all' | 'rudiment' | 'groove' | 'fill' | 'coordination'>('all');
  const [selectedDrillId, setSelectedDrillId] = useState<string>('basic_rock_beat');
  const [drillBpm, setDrillBpm] = useState<number>(DRUM_LEARN_LESSONS.basic_rock_beat.defaultBpm);
  const [drillBars, setDrillBars] = useState<number>(8);

  const filteredDrills = useMemo(
    () => (drillCategory === 'all' ? DRUM_LESSON_LIST : DRUM_LESSON_LIST.filter((l) => l.category === drillCategory)),
    [drillCategory],
  );
  const selectedDrill = DRUM_LEARN_LESSONS[selectedDrillId] || DRUM_LEARN_LESSONS.basic_rock_beat;

  const handleSelectDrill = (lesson: DrumLearnLesson) => {
    setSelectedDrillId(lesson.id);
    setDrillBpm(lesson.defaultBpm);
    setDrillBars(lesson.defaultBars);
  };

  const chapters: { id: DrumChapterId; num: string; label: string; sub: string; badge: string }[] = isId
    ? [
        { id: 'beginner', num: '00', label: 'Mulai dari Nol (Pemula Total)', sub: '3 Suara Inti, Hitung 1-2-3-4, Beat Pertama & Kamus', badge: 'START' },
        { id: 'notation', num: '01', label: 'Notasi Drum & Paranada', sub: 'Kunci Perkusi, Subdivisi & Dinamika', badge: 'NOTASI' },
        { id: 'engine', num: '02', label: 'Drum Mania, Drum Typer & Wait Mode', sub: 'Pad Melingkar, Jalur Not & Hit Windows', badge: 'ENGINE' },
        { id: 'technique', num: '03', label: 'Biomekanika & Teknik Drum', sub: 'Postur, Grip, Rebound & Pedal', badge: 'TEKNIK' },
        { id: 'controls', num: '04', label: 'Keyboard PC & E-Drum MIDI', sub: 'Peta 10-Piece Kit & Channel 10', badge: 'QWERTY' },
        { id: 'theory', num: '05', label: 'Teori Ritme, Rudimen & Groove', sub: 'Sticking, Beat, 4-Limb & Fill 3+1', badge: 'TEORI' },
        { id: 'exercises', num: '06', label: 'Drum Warm Up', sub: 'Latihan Teknis BPM & Rutinitas Harian', badge: 'PEMANASAN' },
        { id: 'eartraining', num: '07', label: 'Latihan Telinga & Ritme', sub: 'Tebak Suara Kit, Kuis Audio & Groove', badge: 'EAR' },
        { id: 'midieditor', num: '08', label: 'Editor MIDI & Sekuenser', sub: 'Channel 10, Kuantisasi & Velocity', badge: 'PRODUKSI' },
        { id: 'videos', num: '09', label: 'Referensi Video & Studi Kasus', sub: 'Kurasi Masterclass & Intisari Materi', badge: 'VIDEO' },
      ]
    : isEs
      ? [
          { id: 'beginner', num: '00', label: 'Empieza Desde Cero (Principiante)', sub: '3 Sonidos Base, Contar 1-2-3-4 y Primer Ritmo', badge: 'INICIO' },
          { id: 'notation', num: '01', label: 'Notación y Pentagrama', sub: 'Clave de Percusión, Ritmo y Dinámica', badge: 'NOTACIÓN' },
          { id: 'engine', num: '02', label: 'Drum Mania, Drum Typer y Wait Mode', sub: 'Pads Circulares, Carriles y Ventanas', badge: 'MOTOR' },
          { id: 'technique', num: '03', label: 'Biomecánica y Técnica', sub: 'Postura, Agarre, Rebote y Pedal', badge: 'TÉCNICA' },
          { id: 'controls', num: '04', label: 'Teclado PC y Batería MIDI', sub: 'Mapa de 10 Piezas y Canal 10', badge: 'QWERTY' },
          { id: 'theory', num: '05', label: 'Teoría Rítmica, Rudimentos y Grooves', sub: 'Digitación, Beats y Fills 3+1', badge: 'TEORÍA' },
          { id: 'exercises', num: '06', label: 'Drum Warm Up', sub: 'Ejercicios Técnicos BPM y Rutina Diaria', badge: 'CALENTAMIENTO' },
          { id: 'eartraining', num: '07', label: 'Entrenamiento Auditivo Rítmico', sub: 'Reconocimiento de Kit, Quiz y Grooves', badge: 'EAR' },
          { id: 'midieditor', num: '08', label: 'Editor MIDI y Secuenciador', sub: 'Canal 10, Cuantización y Velocidad', badge: 'PRODUCCIÓN' },
          { id: 'videos', num: '09', label: 'Videoteca y Guía de Estudio', sub: 'Clases Magistrales y Puntos Clave', badge: 'VIDEO' },
        ]
      : [
          { id: 'beginner', num: '00', label: 'Start From Zero (Pure Beginner)', sub: '3 Core Sounds, Count 1-2-3-4, First Beat & Glossary', badge: 'START' },
          { id: 'notation', num: '01', label: 'Drum Notation & Staff', sub: 'Percussion Clef, Rhythm & Dynamics', badge: 'NOTATION' },
          { id: 'engine', num: '02', label: 'Drum Mania, Drum Typer & Wait Mode', sub: 'Circular Pads, Lanes & Hit Windows', badge: 'ENGINE' },
          { id: 'technique', num: '03', label: 'Biomechanics & Technique', sub: 'Posture, Grip, Rebound & Pedal', badge: 'TECHNIQUE' },
          { id: 'controls', num: '04', label: 'PC Keyboard & E-Drum MIDI', sub: '10-Piece Kit Map & Channel 10', badge: 'QWERTY' },
          { id: 'theory', num: '05', label: 'Rhythm Theory, Rudiments & Grooves', sub: 'Sticking, Beats, 4-Limb & 3+1 Fills', badge: 'THEORY' },
          { id: 'exercises', num: '06', label: 'Drum Warm Up', sub: 'BPM Technical Drills & Daily Routine', badge: 'WARM UP' },
          { id: 'eartraining', num: '07', label: 'Rhythm & Kit Ear Training', sub: 'Kit Recognition, Audio Quiz & Grooves', badge: 'EAR' },
          { id: 'midieditor', num: '08', label: 'MIDI Editor & Sequencer', sub: 'Channel 10, Quantization & Velocity', badge: 'PRODUCTION' },
          { id: 'videos', num: '09', label: 'Video Reference Library', sub: 'Curated Masterclasses & Study Notes', badge: 'VIDEO' },
        ];

  const currentIndex = chapters.findIndex((c) => c.id === activeChapter);
  const prevChapter = currentIndex > 0 ? chapters[currentIndex - 1] : null;
  const nextChapter = currentIndex < chapters.length - 1 ? chapters[currentIndex + 1] : null;

  const hitBeginnerDrum = (midi: number) => {
    try {
      const ctx = getAudioCtx();
      triggerSynthDrum(ctx, midi, ctx.currentTime + 0.01, 0.95);
    } catch {}
    setBeginnerFlashMidi(midi);
    const id = window.setTimeout(() => setBeginnerFlashMidi((prev) => (prev === midi ? null : prev)), 220);
    beginnerDrumTimersRef.current.push(id);
  };

  const playBeginnerBeatDemo = () => {
    beginnerDrumTimersRef.current.forEach((id) => window.clearTimeout(id));
    beginnerDrumTimersRef.current = [];
    setIsBeginnerDemoPlaying(true);
    const stepMs = Math.round((60 / 75 / 2) * 1000); // 8th notes at 75 BPM (400ms each)
    const pattern: { step: number; hits: number[] }[] = [
      { step: 0, hits: [DRUM_MIDI.HI_HAT_CLOSED, DRUM_MIDI.KICK] },
      { step: 1, hits: [DRUM_MIDI.HI_HAT_CLOSED] },
      { step: 2, hits: [DRUM_MIDI.HI_HAT_CLOSED, DRUM_MIDI.SNARE] },
      { step: 3, hits: [DRUM_MIDI.HI_HAT_CLOSED] },
      { step: 4, hits: [DRUM_MIDI.HI_HAT_CLOSED, DRUM_MIDI.KICK] },
      { step: 5, hits: [DRUM_MIDI.HI_HAT_CLOSED] },
      { step: 6, hits: [DRUM_MIDI.HI_HAT_CLOSED, DRUM_MIDI.SNARE] },
      { step: 7, hits: [DRUM_MIDI.HI_HAT_CLOSED] },
    ];
    // Play 2 full bars so beginner can feel the groove
    for (let bar = 0; bar < 2; bar++) {
      pattern.forEach(({ step, hits }) => {
        const delay = (bar * 8 + step) * stepMs;
        const tId = window.setTimeout(() => {
          setBeginnerBeatStep(step);
          try {
            const ctx = getAudioCtx();
            const now = ctx.currentTime + 0.01;
            hits.forEach((m) => triggerSynthDrum(ctx, m, now, m === DRUM_MIDI.HI_HAT_CLOSED ? 0.65 : 0.95));
          } catch {}
        }, delay);
        beginnerDrumTimersRef.current.push(tId);
      });
    }
    const endId = window.setTimeout(() => {
      setBeginnerBeatStep(null);
      setIsBeginnerDemoPlaying(false);
    }, 16 * stepMs + 150);
    beginnerDrumTimersRef.current.push(endId);
  };

  const handleSelectChapter = (chId: DrumChapterId) => {
    setActiveChapter(chId);
    articleScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderChapterHeader = (
    eyebrow: string,
    metaBadge: string,
    title: string,
    desc: string,
    rightSlot?: React.ReactNode,
  ) => (
    <div className="border-b border-slate-800 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span className="text-xs md:text-sm font-mono font-bold text-cyan-400 uppercase tracking-widest">
            {eyebrow}
          </span>
          <span className="text-xs font-mono px-3 py-1 rounded-lg bg-slate-800/90 text-slate-300 border border-slate-700">
            {metaBadge}
          </span>
        </div>
        <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">{title}</h2>
        <p className="text-sm md:text-[15px] text-slate-200 mt-3 leading-relaxed max-w-4xl">{desc}</p>
      </div>
      {rightSlot ?? (
        <button
          type="button"
          onClick={() => handleSelectChapter('exercises')}
          className="px-4 py-2.5 rounded-xl bg-slate-800/90 hover:bg-cyan-950/60 border border-slate-700 hover:border-cyan-500/50 text-cyan-400 hover:text-cyan-300 text-xs md:text-sm font-mono font-bold transition-all flex items-center gap-2 flex-shrink-0 shadow-sm active:scale-95 cursor-pointer"
        >
          <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse" />
          <span>{L('Jump to Drills', 'Buka Drum Warm Up', 'Ir a Ejercicios')}</span>
          <span>→</span>
        </button>
      )}
    </div>
  );

  const diffLabel = (d: DrumLearnLesson['difficulty']) =>
    d === 'Beginner'
      ? L('Beginner', 'Pemula', 'Principiante')
      : d === 'Intermediate'
        ? L('Intermediate', 'Menengah', 'Intermedio')
        : L('Advanced', 'Mahir', 'Avanzado');

  const renderLessonCard = (lesson: DrumLearnLesson) => {
    const diffColors =
      lesson.difficulty === 'Beginner'
        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
        : lesson.difficulty === 'Intermediate'
          ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
          : 'bg-rose-500/15 text-rose-300 border-rose-500/30';

    return (
      <div
        key={lesson.id}
        className="bg-slate-900/90 border border-slate-800/90 hover:border-cyan-500/40 rounded-2xl p-6 space-y-4 shadow-xl transition-all"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800/80 pb-3">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border ${diffColors}`}>
                {diffLabel(lesson.difficulty)}
              </span>
              <span className="text-xs font-mono text-slate-400">
                {lesson.defaultBpm} BPM · {lesson.timeSignature.numerator}/{lesson.timeSignature.denominator}
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-white">{lesson.title[appLanguage]}</h3>
            <p className="text-xs font-mono text-cyan-400 mt-0.5">{lesson.subtitle[appLanguage]}</p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed">{lesson.description[appLanguage]}</p>

        {lesson.sticking && (
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
              {L('STICKING SEQUENCE', 'URUTAN STICKING', 'DIGITACIÓN')}
            </div>
            <div className="grid grid-cols-8 sm:grid-cols-[repeat(16,minmax(0,1fr))] gap-1">
              {lesson.sticking.map((st, idx) => (
                <div
                  key={idx}
                  className={`py-1 rounded text-center text-xs font-black font-mono border ${
                    st === 'R'
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                      : 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                  } ${idx % 4 === 0 ? 'ring-1 ring-white/25' : ''}`}
                >
                  {st}
                </div>
              ))}
            </div>
          </div>
        )}

        <DrumBeatGrid lesson={lesson} lang={appLanguage} />

        <div className="bg-cyan-950/30 border border-cyan-500/25 rounded-xl px-4 py-2.5 text-xs text-slate-200 leading-relaxed">
          <span className="font-mono font-bold uppercase tracking-wider text-cyan-400 mr-2">
            {L('TIP:', 'TIPS:', 'CONSEJO:')}
          </span>
          {lesson.tip[appLanguage]}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <button
            onClick={() => onLaunchDrumPractice(lesson.id, 'drum_mania', lesson.defaultBpm, lesson.defaultBars)}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-xs transition-all shadow-sm active:scale-95"
          >
            {L('Practice in Drum Mania', 'Latihan di Drum Mania', 'Practicar en Drum Mania')}
          </button>
          <button
            onClick={() => onLaunchDrumPractice(lesson.id, 'sheet', lesson.defaultBpm, lesson.defaultBars)}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/35 font-bold text-xs transition-all active:scale-95"
          >
            {L('Drum Sheet', 'Partitur Drum', 'Partitura Drum')}
          </button>
          <button
            onClick={() => onLaunchDrumPractice(lesson.id, 'falling', lesson.defaultBpm, lesson.defaultBars)}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs transition-all active:scale-95"
          >
            Drum Typer
          </button>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`flex flex-col text-slate-100 overflow-hidden ${
        isModal
          ? 'w-full max-w-7xl h-[92vh] rounded-2xl border border-slate-800 shadow-2xl'
          : 'w-full h-full'
      }`}
      style={{ backgroundColor: '#070a12' }}
    >
      {/* Top Header — exact match to LearnArticleView.tsx */}
      <header
        className="w-full px-4 md:px-6 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-4 flex-shrink-0"
        style={{ backgroundColor: '#090d16' }}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          {!isModal ? (
            <button
              onClick={onBackToMainMenu}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-sm font-bold transition-all flex items-center gap-2 border border-slate-700 shadow-sm active:scale-95"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
              </svg>
              <span>{L('Back to Menu', 'Kembali ke Menu', 'Volver al Menú')}</span>
            </button>
          ) : (
            <button
              onClick={onCloseModal}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white text-sm font-bold transition-all flex items-center gap-2 border border-slate-700 shadow-sm active:scale-95"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
              <span>{L('Close', 'Tutup', 'Cerrar')}</span>
            </button>
          )}

          <div className="h-5 w-px bg-slate-800 hidden sm:block" />

          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-900/80 to-blue-950 border border-cyan-500/40 flex items-center justify-center text-cyan-300 font-mono text-xs font-black tracking-tighter shadow-sm shrink-0">
              OCT
            </div>
            <div className="min-w-0">
              <h1 className="text-base md:text-xl font-black tracking-tight text-cyan-400 uppercase truncate">
                Octavia Conservatory &amp; Technical Manual
              </h1>
            </div>
          </div>
        </div>
      </header>

      {/* Main Container: Sidebar + Content Area — exact match to LearnArticleView.tsx */}
      <div className="flex-grow flex flex-col md:flex-row min-h-0 overflow-hidden" style={{ minHeight: 0 }}>
        <nav
          className="w-full md:w-80 border-b md:border-b-0 md:border-r border-slate-800/90 p-3.5 pb-6 md:pb-16 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto flex-shrink-0 custom-scrollbar"
          style={{ backgroundColor: '#090d16' }}
        >
          <div className="hidden md:flex items-center justify-between px-3.5 py-2.5 text-xs font-mono font-bold uppercase tracking-widest text-cyan-400 border-b border-slate-800/80 mb-2">
            <span>{L('CURRICULUM MODULES', 'MODUL KURIKULUM', 'MÓDULOS DEL CURSO')}</span>
            <span className="text-slate-500">01–09</span>
          </div>
          {chapters.map((ch) => {
            const isActive = activeChapter === ch.id;
            return (
              <button
                key={ch.id}
                onClick={() => handleSelectChapter(ch.id)}
                className={`w-full text-left px-3.5 py-2.5 rounded-xl transition-all flex items-center justify-between gap-2.5 whitespace-nowrap md:whitespace-normal cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-950/80 via-slate-900 to-slate-900 text-white border-l-4 border-l-cyan-400 border-y border-r border-cyan-500/30 shadow-lg ring-1 ring-cyan-500/20'
                    : 'text-slate-400 hover:bg-slate-900/40 hover:text-slate-200 border border-transparent'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex-shrink-0">
                    <ChapterIcon id={ch.id} active={isActive} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={`font-mono text-xs font-bold ${isActive ? 'text-cyan-400' : 'text-slate-500'}`}>
                        {ch.num}
                      </span>
                      <span className="text-sm font-bold truncate leading-tight">{ch.label}</span>
                    </div>
                    <p className="text-[11px] text-slate-400 truncate hidden md:block mt-0.5">{ch.sub}</p>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md flex-shrink-0 ${
                    isActive
                      ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                      : 'bg-slate-900 text-slate-500 border border-slate-800'
                  }`}
                >
                  {ch.badge}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Article Reader Area */}
        <main
          ref={articleScrollRef}
          className="flex-grow overflow-y-auto p-6 md:p-10 pb-28 md:pb-36 custom-scrollbar space-y-10 min-h-0"
          style={{ backgroundColor: '#070a12' }}
        >
          {/* MODULE 00: START FROM ZERO (PURE BEGINNER DRUM) */}
          {activeChapter === 'beginner' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {/* Welcoming Header */}
              <div className="border-b border-slate-800 pb-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="text-xs md:text-sm font-mono font-bold text-emerald-400 uppercase tracking-widest">
                      {L('MODULE 00 • PURE BEGINNER START GUIDE', 'MODUL 00 • PANDUAN PEMULA TOTAL (MULAI DARI NOL)', 'MÓDULO 00 • GUÍA DESDE CERO')}
                    </span>
                    <span className="text-xs font-mono px-3 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {L('ZERO EXPERIENCE NEEDED', 'TANPA PENGALAMAN SEBELUMNYA', 'SIN EXPERIENCIA PREVIA')}
                    </span>
                  </div>
                  <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
                    {L(
                      'Never Played Drums Before? Play Your First Real Beat in 5 Minutes',
                      'Belum Pernah Main Drum Sama Sekali? Mainkan Beat Pertamamu dalam 5 Menit',
                      '¿Nunca Tocaste Batería? Toca Tu Primer Ritmo Real en 5 Minutos',
                    )}
                  </h2>
                  <p className="text-sm md:text-[15px] text-slate-200 mt-3 leading-relaxed max-w-4xl">
                    {L(
                      'Forget memorizing 10 drums or reading percussion sheet music on Day 1. Almost every pop and rock song in history is built on just 3 core sounds and counting 1–2–3–4. Tap the pads below to hear them right now!',
                      'Lupakan dulu menghafal 10 bagian drum atau membaca notasi perkusi di hari pertama. Hampir semua lagu pop dan rock di dunia dibangun hanya dari 3 suara inti dan hitungan 1–2–3–4. Klik pad di bawah untuk langsung mendengar suaranya!',
                      'Olvida memorizar 10 piezas o leer partituras el primer día. Casi todas las canciones pop y rock usan solo 3 sonidos básicos y contar 1–2–3–4.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onLaunchDrumPractice('basic_rock_beat', 'drum_mania', 75, 8, false)}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 text-xs md:text-sm font-black transition-all flex items-center gap-2 flex-shrink-0 shadow-md active:scale-95 cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4" /></svg>
                  <span>{L('Try First Beat (75 BPM)', 'Coba Beat Pertama (75 BPM)', 'Probar Primer Ritmo (75 BPM)')}</span>
                </button>
              </div>

              {/* STEP 1: INTERACTIVE 3-PIECE STARTER KIT */}
              <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 md:p-6 space-y-4">
                <div>
                  <span className="text-[11px] font-mono font-bold text-cyan-400 uppercase tracking-widest">
                    {L('STEP 1 • MEET THE 3 CORE DRUM SOUNDS', 'LANGKAH 1 • KENALI 3 SUARA INTI DRUM', 'PASO 1 • CONOCE LOS 3 SONIDOS PRINCIPALES')}
                  </span>
                  <h3 className="text-lg font-black text-white mt-0.5">
                    {L('Tap Each Drum Pad Below to Hear How It Sounds', 'Klik Setiap Pad di Bawah untuk Mendengar Karakter Suaranya', 'Toca Cada Pad Abajo para Escuchar Su Sonido')}
                  </h3>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Hi-Hat Pad */}
                  <button
                    type="button"
                    onClick={() => hitBeginnerDrum(DRUM_MIDI.HI_HAT_CLOSED)}
                    className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-95 ${
                      beginnerFlashMidi === DRUM_MIDI.HI_HAT_CLOSED
                        ? 'bg-cyan-500/25 border-cyan-300 shadow-lg shadow-cyan-500/20'
                        : 'bg-slate-950/80 border-cyan-500/30 hover:border-cyan-400'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-black bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                        "TSK" • {L('TIMEKEEPER', 'PENJAGA WAKTU', 'PULSO')}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                        PC: S / D
                      </span>
                    </div>
                    <div className="text-lg font-black text-white">Hi-Hat</div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {L(
                        'Played by your Right Hand. Makes a crisp "tsk-tsk" cymbal sound that keeps the rhythm steady like a ticking clock.',
                        'Dimainkan Tangan Kanan. Menghasilkan suara simbal "tsk-tsk" yang menjaga tempo tetap stabil seperti detak jam.',
                        'Se toca con la mano derecha. Produce un "tsk-tsk" constante que mantiene el tempo.',
                      )}
                    </p>
                  </button>

                  {/* Snare Pad */}
                  <button
                    type="button"
                    onClick={() => hitBeginnerDrum(DRUM_MIDI.SNARE)}
                    className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-95 ${
                      beginnerFlashMidi === DRUM_MIDI.SNARE
                        ? 'bg-rose-500/25 border-rose-300 shadow-lg shadow-rose-500/20'
                        : 'bg-slate-950/80 border-rose-500/30 hover:border-rose-400'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-black bg-rose-500/20 text-rose-300 border border-rose-500/30">
                        "TAK" • {L('BACKBEAT', 'AKSEN UTAMA', 'ACENTO')}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                        PC: F / G
                      </span>
                    </div>
                    <div className="text-lg font-black text-white">Snare Drum</div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {L(
                        'Played by your Left Hand. Makes a sharp "TAK / PA" crack — the exact beat people clap along to on counts 2 and 4.',
                        'Dimainkan Tangan Kiri. Menghasilkan bunyi "TAK / PA" yang tegas — inilah ketukan di mana penonton bertepuk tangan (hitungan 2 & 4).',
                        'Se toca con la mano izquierda. Suena "TAK" en los tiempos 2 y 4 donde la gente aplaude.',
                      )}
                    </p>
                  </button>

                  {/* Kick Pad */}
                  <button
                    type="button"
                    onClick={() => hitBeginnerDrum(DRUM_MIDI.KICK)}
                    className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer active:scale-95 ${
                      beginnerFlashMidi === DRUM_MIDI.KICK
                        ? 'bg-amber-500/25 border-amber-300 shadow-lg shadow-amber-500/20'
                        : 'bg-slate-950/80 border-amber-500/30 hover:border-amber-400'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-black bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        "BOOM" • {L('HEARTBEAT', 'DETAK JANTUNG', 'LATIDO')}
                      </span>
                      <span className="text-[11px] font-mono font-bold text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                        PC: V / N
                      </span>
                    </div>
                    <div className="text-lg font-black text-white">Bass Drum (Kick)</div>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {L(
                        'Played by your Right Foot pedal. Deep, low "BOOM" thump that anchors the song on counts 1 and 3.',
                        'Dimainkan Kaki Kanan (pedal). Bunyi "BOOM" rendah dan bulat yang menjadi detak jantung lagu pada hitungan 1 & 3.',
                        'Se toca con el pedal del pie derecho. Produce el "BOOM" grave en los tiempos 1 y 3.',
                      )}
                    </p>
                  </button>
                </div>
              </section>

              {/* STEP 2 & 3: COUNTING 1 & 2 & 3 & 4 & + LIVE FIRST BEAT DEMO */}
              <section className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 md:p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-mono font-bold text-amber-400 uppercase tracking-widest">
                      {L('STEP 2 • COUNTING & YOUR FIRST UNIVERSAL BEAT', 'LANGKAH 2 • CARA MENGHITUNG & BEAT PERTAMAMU', 'PASO 2 • CONTAR Y TU PRIMER RITMO UNIVERSAL')}
                    </span>
                    <h3 className="text-lg font-black text-white mt-0.5">
                      {L('Say Out Loud: "1 & 2 & 3 & 4 &" ("Boom – Tsk – Tak – Tsk")', 'Ucapkan Pelan: "1 & 2 & 3 & 4 &" ("Boom – Tsk – Tak – Tsk")', 'Di en Voz Alta: "1 y 2 y 3 y 4 y" ("Boom – Tsk – Tak – Tsk")')}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={playBeginnerBeatDemo}
                    className={`px-4 py-2 rounded-xl text-xs font-black border transition cursor-pointer flex items-center gap-2 ${
                      isBeginnerDemoPlaying
                        ? 'bg-amber-500 text-slate-950 border-amber-300'
                        : 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/40'
                    }`}
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4" /></svg>
                    <span>{L('Listen to First Beat (75 BPM)', 'Dengarkan Contoh Beat (75 BPM)', 'Escuchar Demo del Ritmo (75 BPM)')}</span>
                  </button>
                </div>

                {/* Live 8-Step Visual Grid */}
                <div className="overflow-x-auto pb-1">
                  <div className="min-w-[560px] rounded-xl bg-slate-950/90 border border-slate-800 p-4 space-y-2.5">
                    <div className="grid grid-cols-9 gap-2 items-center text-center text-xs font-mono font-black">
                      <div className="text-left text-slate-500">{L('COUNT', 'HITUNG', 'CUENTA')}</div>
                      {['1', '&', '2', '&', '3', '&', '4', '&'].map((lbl, idx) => (
                        <div
                          key={idx}
                          className={`py-1 rounded-lg transition-all ${
                            beginnerBeatStep === idx
                              ? 'bg-cyan-400 text-slate-950 scale-105'
                              : idx % 2 === 0
                                ? 'bg-slate-800 text-white'
                                : 'bg-slate-900 text-slate-400'
                          }`}
                        >
                          {lbl}
                        </div>
                      ))}
                    </div>

                    {/* Row 1: Hi-Hat */}
                    <div className="grid grid-cols-9 gap-2 items-center text-center text-xs font-bold">
                      <div className="text-left text-cyan-300">Hi-Hat (S/D)</div>
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
                        <div
                          key={idx}
                          className={`py-1.5 rounded-lg border transition-all ${
                            beginnerBeatStep === idx
                              ? 'bg-cyan-400 text-slate-950 border-white font-black'
                              : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                          }`}
                        >
                          TSK
                        </div>
                      ))}
                    </div>

                    {/* Row 2: Snare */}
                    <div className="grid grid-cols-9 gap-2 items-center text-center text-xs font-bold">
                      <div className="text-left text-rose-300">Snare (F/G)</div>
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
                        const hit = idx === 2 || idx === 6;
                        return (
                          <div
                            key={idx}
                            className={`py-1.5 rounded-lg border transition-all ${
                              hit
                                ? beginnerBeatStep === idx
                                  ? 'bg-rose-400 text-slate-950 border-white font-black'
                                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : 'bg-slate-900/40 text-slate-700 border-slate-800/60'
                            }`}
                          >
                            {hit ? 'TAK' : '·'}
                          </div>
                        );
                      })}
                    </div>

                    {/* Row 3: Kick */}
                    <div className="grid grid-cols-9 gap-2 items-center text-center text-xs font-bold">
                      <div className="text-left text-amber-300">Kick (V/N)</div>
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => {
                        const hit = idx === 0 || idx === 4;
                        return (
                          <div
                            key={idx}
                            className={`py-1.5 rounded-lg border transition-all ${
                              hit
                                ? beginnerBeatStep === idx
                                  ? 'bg-amber-400 text-slate-950 border-white font-black'
                                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : 'bg-slate-900/40 text-slate-700 border-slate-800/60'
                            }`}
                          >
                            {hit ? 'BOOM' : '·'}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 3-Layer Build-Up */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5">
                    <div className="font-mono font-bold text-cyan-400 mb-1">{L('LAYER 1 • HI-HAT ONLY', 'TAHAP 1 • HI-HAT SAJA', 'CAPA 1 • SOLO HI-HAT')}</div>
                    <p className="text-slate-300 leading-relaxed">
                      {L('Hit Hi-Hat steadily on every count: 1 & 2 & 3 & 4 &. Do this for 30 seconds until it feels automatic.', 'Pukul Hi-Hat stabil di setiap hitungan: 1 & 2 & 3 & 4 &. Lakukan 30 detik sampai tangan kanan terasa otomatis.', 'Toca el Hi-Hat en cada cuenta (1 y 2 y 3 y 4 y) durante 30 segundos.')}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5">
                    <div className="font-mono font-bold text-amber-400 mb-1">{L('LAYER 2 • ADD KICK (1 & 3)', 'TAHAP 2 • TAMBAH KICK (1 & 3)', 'CAPA 2 • AÑADE BOMBO (1 y 3)')}</div>
                    <p className="text-slate-300 leading-relaxed">
                      {L('Keep Hi-Hat going, and press Kick together with Hi-Hat on numbers 1 and 3.', 'Tetap jaga Hi-Hat, lalu tekan Kick bersamaan dengan Hi-Hat tepat di angka 1 dan 3.', 'Mantén el Hi-Hat y añade el Bombo junto con el Hi-Hat en 1 y 3.')}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-3.5">
                    <div className="font-mono font-bold text-rose-400 mb-1">{L('LAYER 3 • ADD SNARE (2 & 4)', 'TAHAP 3 • TAMBAH SNARE (2 & 4)', 'CAPA 3 • AÑADE CAJA (2 y 4)')}</div>
                    <p className="text-slate-300 leading-relaxed">
                      {L('Finally, hit Snare together with Hi-Hat on numbers 2 and 4. Congratulations — you are playing a real drum groove!', 'Terakhir, tekan Snare bersamaan dengan Hi-Hat di angka 2 dan 4. Selamat — kamu baru saja memainkan groove drum sungguhan!', 'Por último, toca la Caja con el Hi-Hat en 2 y 4. ¡Ya estás tocando un ritmo real!')}
                    </p>
                  </div>
                </div>
              </section>

              {/* STEP 3: OCTAVIA BEGINNER ROUTINE + PLAIN GLOSSARY */}
              <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-3">
                  <span className="text-[11px] font-mono font-bold text-cyan-400 uppercase tracking-widest">
                    {L('STEP 3 • HOW TO START IN OCTAVIA', 'LANGKAH 3 • CARA MULAI LATIHAN DI OCTAVIA', 'PASO 3 • CÓMO EMPEZAR EN OCTAVIA')}
                  </span>
                  <h3 className="text-base font-black text-white">
                    {L('4-Step Beginner Routine (10 Min/Day)', 'Rutinitas 4 Langkah Pemula (10 Menit/Hari)', 'Rutina de 4 Pasos (10 Min/Día)')}
                  </h3>
                  <ol className="space-y-2.5 text-xs md:text-sm text-slate-300">
                    <li className="flex gap-2.5"><span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-xs flex items-center justify-center shrink-0">1</span><span>{L('Start with Drum Mania or Drum Typer view — visual falling notes show you exactly when to hit S/D, F/G, and V/N.', 'Mulai dengan tampilan Drum Mania atau Drum Typer — jalur not visual langsung menunjukkan kapan harus menekan S/D, F/G, dan V/N.', 'Empieza con Drum Mania o Drum Typer para ver exactamente cuándo golpear cada tecla.')}</span></li>
                    <li className="flex gap-2.5"><span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-xs flex items-center justify-center shrink-0">2</span><span>{L('Use Lenient Practice (Wait Mode) and keep BPM slow (70–80 BPM). Accuracy always beats speed!', 'Gunakan Lenient Practice (Mode Tunggu) dan atur tempo pelan (70–80 BPM). Ketepatan selalu lebih penting daripada kecepatan!', 'Usa Lenient Practice y tempo lento (70–80 BPM). ¡La precisión siempre gana a la velocidad!')}</span></li>
                    <li className="flex gap-2.5"><span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-xs flex items-center justify-center shrink-0">3</span><span>{L('Tap your foot or nod your head along to "1 – 2 – 3 – 4" so your body learns the pulse naturally.', 'Hentakkan kaki pelan atau anggukkan kepala mengikuti "1 – 2 – 3 – 4" supaya tubuhmu merasakan tempo secara alami.', 'Marca el pulso con el pie o la cabeza siguiendo el 1 – 2 – 3 – 4.')}</span></li>
                    <li className="flex gap-2.5"><span className="w-5 h-5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-xs flex items-center justify-center shrink-0">4</span><span>{L('When the basic beat feels effortless, open Module 06 (Drum Warm Up) to practice fills and new grooves!', 'Setelah beat dasar terasa mudah, buka Modul 06 (Drum Warm Up) untuk belajar fill dan variasi groove baru!', 'Cuando domines el ritmo básico, abre el Módulo 06 para practicar fills y nuevos grooves.')}</span></li>
                  </ol>
                </div>

                <div className="rounded-2xl bg-slate-900/70 border border-slate-800 p-5 space-y-3">
                  <span className="text-[11px] font-mono font-bold text-emerald-400 uppercase tracking-widest">
                    {L('MINI GLOSSARY • ZERO JARGON', 'KAMUS MINI • BAHASA SEDERHANA', 'MINIGLOSARIO SIN TECNICISMOS')}
                  </span>
                  <h3 className="text-base font-black text-white">
                    {L('6 Drum Words You Will See Everywhere', '6 Istilah Drum yang Sering Muncul', '6 Términos de Batería Básicos')}
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {[
                      { term: 'BPM / Tempo', def: L('How fast the beat is (Beats Per Minute). 75 BPM is slow & beginner-friendly.', 'Kecepatan ketukan per menit. 75 BPM itu santai dan pas untuk pemula.', 'Velocidad del ritmo. 75 BPM es lento e ideal para empezar.') },
                      { term: L('Bar / Measure', 'Birama (Bar)', 'Compás'), def: L('One cycle of 4 beats (1–2–3–4) before the pattern repeats.', 'Satu siklus penuh 4 ketukan (1–2–3–4) sebelum pola berulang.', 'Un ciclo completo de 4 pulsos (1–2–3–4).') },
                      { term: 'Groove / Beat', def: L('The main repeating drum pattern that drives the song forward.', 'Pola pukulan utama yang diulang-ulang sepanjang lagu.', 'El patrón rítmico principal que se repite en la canción.') },
                      { term: 'Fill', def: L('A short drum variation at the end of a phrase (e.g., hitting Toms before the chorus).', 'Variasi pukulan singkat (biasanya di Tom) sebagai jembatan menuju reff.', 'Variación corta al final de una frase antes del coro.') },
                      { term: L('Rudiment', 'Rudimen', 'Rudimento'), def: L('Simple sticking drills (like R–L–R–L) that train left/right hand balance.', 'Latihan dasar pola tangan kanan-kiri (mis. R–L–R–L) agar seimbang.', 'Ejercicios básicos de manos (D–I–D–I) para coordinación.') },
                      { term: L('Metronome', 'Metronom', 'Metrónomo'), def: L('Steady "click" sound that keeps your timing rock-solid.', 'Suara klik stabil supaya ketukanmu tidak makin cepat atau melambat.', 'Clic constante que mantiene tu tiempo firme.') },
                    ].map((g) => (
                      <div key={g.term} className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                        <div className="font-bold text-cyan-300">{g.term}</div>
                        <div className="text-slate-400 mt-0.5 leading-snug">{g.def}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </article>
          )}

          {/* MODULE 01: DRUM NOTATION & STAFF */}
          {activeChapter === 'notation' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 01 • DRUM NOTATION & STAFF', 'MODUL 01 • NOTASI DRUM & PARANADA', 'MÓDULO 01 • NOTACIÓN Y PENTAGRAMA'),
                L('3 SECTIONS • 2 TECHNICAL DIAGRAMS', '3 BAGIAN • 2 DIAGRAM TEKNIS', '3 SECCIONES • 2 DIAGRAMAS TÉCNICOS'),
                L(
                  'Reading Drum Sheet Music: Percussion Clef, Kit Voices & Rhythm',
                  'Membaca Notasi Drum: Kunci Perkusi, Posisi Kit & Subdivisi Ritme',
                  'Lectura de Partituras de Batería: Clave de Percusión y Ritmo',
                ),
                L(
                  'Drum notation operates as a two-dimensional coordinate grid: the vertical axis maps every cymbal and shell across the 10-piece kit, while the horizontal axis maps rhythmic subdivisions against a steady metric pulse.',
                  'Notasi drum bekerja seperti grafik koordinat dua dimensi: sumbu vertikal memetakan setiap cymbal dan shell pada 10-piece drum kit, sedangkan sumbu horizontal memetakan subdivisi waktu proporsional terhadap ketukan.',
                  'La partitura de batería funciona como un plano bidimensional: el eje vertical asigna cada platillo y tambor, mientras el horizontal mide el tiempo.',
                ),
              )}

              <FigureCard
                fig="FIG 1.1 — PERCUSSION STAFF & VEXFLOW COORDINATE BLUEPRINT"
                title={L(
                  'Exact Staff Positions (Crash A5, Hi-Hat G5, Ride F5, Toms, Snare A4 & Kick D4)',
                  'Peta Geometri Paranada Drum (Crash A5, Hi-Hat G5, Ride F5, Tom, Snare A4 & Kick D4)',
                  'Mapa del Pentagrama de Percusión (Crash, Hi-Hat, Ride, Toms, Caja y Bombo)',
                )}
                badge="MIDI CH. 10 (36–51)"
              >
                <div className="w-full overflow-x-auto custom-scrollbar pb-1">
                  <svg viewBox="0 0 860 220" className="w-full min-w-[740px] h-auto select-none font-sans">
                    <defs>
                      <linearGradient id="drumStaffBg" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#0c1222" />
                        <stop offset="100%" stopColor="#070a14" />
                      </linearGradient>
                    </defs>
                    <rect width="860" height="220" rx="8" fill="url(#drumStaffBg)" stroke="#334155" strokeWidth="1.2" />
                    {[130, 205, 280, 355, 430, 505, 580, 655, 730, 805].map((x) => (
                      <line key={x} x1={x} y1="20" x2={x} y2="180" stroke="#0f172a" strokeWidth="1" />
                    ))}
                    {[62, 80, 98, 116, 134].map((y) => (
                      <line key={y} x1="48" y1={y} x2="835" y2={y} stroke="#334155" strokeWidth="1.4" />
                    ))}
                    {/* Percussion Clef */}
                    <rect x="64" y="76" width="6" height="44" rx="1" fill="#e2e8f0" />
                    <rect x="76" y="76" width="6" height="44" rx="1" fill="#e2e8f0" />
                    <text x="32" y="66" fill="#64748b" fontSize="11" fontFamily="monospace">5</text>
                    <text x="32" y="138" fill="#64748b" fontSize="11" fontFamily="monospace">1</text>
                    {[
                      { x: 130, y: 44, t: 'x', l: true, lbl: 'Crash', c: '#fbbf24', k: 'E/R • #49' },
                      { x: 205, y: 53, t: 'x', lbl: 'Closed HH', c: '#22d3ee', k: 'S/D • #42' },
                      { x: 280, y: 53, t: 'xo', lbl: 'Open HH', c: '#67e8f9', k: 'Open • #46' },
                      { x: 355, y: 62, t: 'x', lbl: 'Ride', c: '#38bdf8', k: 'O/P • #51' },
                      { x: 430, y: 71, t: 'o', lbl: 'High Tom', c: '#34d399', k: 'T/Y • #48' },
                      { x: 505, y: 89, t: 'o', lbl: 'Low Tom', c: '#a78bfa', k: 'U/I • #45' },
                      { x: 580, y: 107, t: 'o', lbl: 'Snare', c: '#fb7185', k: 'F/G • #38' },
                      { x: 655, y: 125, t: 'o', lbl: 'Floor Tom', c: '#f97316', k: 'J/K • #41' },
                      { x: 730, y: 143, t: 'o', lbl: 'Kick', c: '#ef4444', k: 'V/N • #36' },
                      { x: 805, y: 143, t: 'x', lbl: 'HH Foot', c: '#94a3b8', k: 'X/C • #44' },
                    ].map((n) => (
                      <g key={n.lbl}>
                        {n.l && <line x1={n.x - 14} y1={n.y} x2={n.x + 14} y2={n.y} stroke="#94a3b8" strokeWidth="1.5" />}
                        <line
                          x1={n.y >= 134 ? n.x - 7 : n.x + 7}
                          y1={n.y}
                          x2={n.y >= 134 ? n.x - 7 : n.x + 7}
                          y2={n.y >= 134 ? n.y + 28 : n.y - 26}
                          stroke={n.c}
                          strokeWidth="1.8"
                        />
                        {n.t === 'o' ? (
                          <ellipse cx={n.x} cy={n.y} rx="8" ry="6" fill={n.c} />
                        ) : (
                          <>
                            <line x1={n.x - 6.5} y1={n.y - 6.5} x2={n.x + 6.5} y2={n.y + 6.5} stroke={n.c} strokeWidth="2.4" />
                            <line x1={n.x + 6.5} y1={n.y - 6.5} x2={n.x - 6.5} y2={n.y + 6.5} stroke={n.c} strokeWidth="2.4" />
                            {n.t === 'xo' && <circle cx={n.x} cy={n.y - 18} r="4.5" fill="none" stroke={n.c} strokeWidth="1.8" />}
                          </>
                        )}
                        <text x={n.x} y="190" textAnchor="middle" fill="#f8fafc" fontSize="11.5" fontWeight="700">{n.lbl}</text>
                        <text x={n.x} y="206" textAnchor="middle" fill={n.c} fontSize="10" fontFamily="monospace">{n.k}</text>
                      </g>
                    ))}
                  </svg>
                </div>
              </FigureCard>

              <FigureCard
                fig="FIG 1.2 — 4/4 RHYTHM SUBDIVISION TREE & COUNTING MATRIX"
                title={L('Quarter, 8th, 16th & Triplet Subdivision Ratios', 'Rasio Subdivisi Not 1/4, 1/8, 1/16 & Triplet', 'Proporción de Negras, Corcheas, Semicorcheas y Tresillos')}
                badge="TIME SIG 4/4"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {[
                    { name: L('Quarter Notes (1/4)', 'Not 1/4 (Quarter)', 'Negras (1/4)'), count: '1 — 2 — 3 — 4', desc: L('4 beats per bar. Core kick-drum foundation in pop, rock, and disco.', '4 ketukan per bar. Denyut utama kick drum di pop, rock, dan disco.', '4 pulsos por compás. Base de bombo en pop, rock y disco.') },
                    { name: L('8th Notes (1/8)', 'Not 1/8 (Eighth)', 'Corcheas (1/8)'), count: '1 & 2 & 3 & 4 &', desc: L('8 hits per bar. Standard driving Hi-Hat / Ride pattern.', '8 pukulan per bar. Pola Hi-Hat / Ride standar di rock & pop.', '8 golpes por compás. Pulso estándar de Hi-Hat / Ride.') },
                    { name: L('16th Notes (1/16)', 'Not 1/16 (Sixteenth)', 'Semicorcheas (1/16)'), count: '1 e & a 2 e & a 3 e & a 4 e & a', desc: L('16 hits per bar. Used for funk ghost notes, rudiments, and tom fills.', '16 pukulan per bar. Dipakai untuk ghost note funk, rudimen, dan tom fill.', '16 golpes por compás. Clave en funk, rudimentos y fills.') },
                    { name: L('8th-Note Triplets', 'Triplet 1/8', 'Tresillos de Corchea'), count: '1 trip-let 2 trip-let 3 trip-let 4 trip-let', desc: L('12 subdivisions per bar. Defines jazz ride swing and shuffle feel.', '12 subdivisi per bar. Memberi ayunan khas jazz swing dan blues shuffle.', '12 subdivisiones por compás. Balanceo esencial del swing.') },
                  ].map((sub, i) => (
                    <div key={i} className="bg-[#090d16] border border-slate-800 rounded-xl p-4 space-y-2">
                      <div className="text-sm font-bold text-white">{sub.name}</div>
                      <div className="font-mono text-xs font-bold text-cyan-300 bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5">{sub.count}</div>
                      <p className="text-xs text-slate-300 leading-relaxed">{sub.desc}</p>
                    </div>
                  ))}
                </div>
              </FigureCard>
            </article>
          )}

          {/* MODULE 02: DRUM MANIA & TIMING ENGINE */}
          {activeChapter === 'engine' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 02 • DRUM MANIA & TIMING ENGINE', 'MODUL 02 • DRUM MANIA & TIMING ENGINE', 'MÓDULO 02 • DRUM MANIA Y MOTOR'),
                L('HIT WINDOWS • SYNC CALIBRATION', 'HIT WINDOW • KALIBRASI SINKRON', 'VENTANAS • CALIBRACIÓN'),
                L(
                  'Falling Drum Lanes, Hit Windows, Audio Offset & Anti Double Trigger',
                  'Jalur Drum Mania, Hit Window, Audio Offset & Anti Double Trigger',
                  'Carriles de Batería, Ventanas de Golpe, Audio Offset y Anti-Stutter',
                ),
                L(
                  'Understand how Octavia judges every drum hit relative to the playhead and how to calibrate Hitbox Offset, Audio Offset, and Anti Double Trigger for acoustic/electronic pads.',
                  'Pahami cara Octavia menilai setiap pukulan drum terhadap garis hitline serta cara mengatur Hitbox Offset, Audio Offset, dan Anti Double Trigger untuk pad drum elektrik.',
                  'Comprende cómo Octavia evalúa cada golpe y cómo calibrar Hitbox Offset, Audio Offset y Anti Doble Disparo.',
                ),
              )}

              <FigureCard
                fig="FIG 2.1 — JUDGMENT HIT-WINDOW & TIMING ARCHITECTURE"
                title={L('Symmetric Timing Tolerance Around Beat 0ms', 'Toleransi Timing Simetris di Sekitar Garis Hitline (0ms)', 'Tolerancia de Tiempo Simétrica en Línea de Impacto (0ms)')}
                badge="ACCURACY LV. 3–7"
              >
                <div className="w-full overflow-x-auto custom-scrollbar pb-1">
                  <svg viewBox="0 0 860 150" className="w-full min-w-[700px] h-auto select-none font-sans">
                    <rect width="860" height="150" rx="8" fill="#090d16" stroke="#334155" />
                    <rect x="60" y="54" width="740" height="36" rx="6" fill="#1e293b" />
                    <rect x="140" y="54" width="580" height="36" fill="#3b82f6" fillOpacity="0.35" />
                    <rect x="260" y="54" width="340" height="36" fill="#10b981" fillOpacity="0.45" />
                    <rect x="355" y="54" width="150" height="36" fill="#facc15" fillOpacity="0.65" />
                    <line x1="430" y1="30" x2="430" y2="112" stroke="#ffffff" strokeWidth="3" />
                    <text x="430" y="22" textAnchor="middle" fill="#22d3ee" fontSize="11" fontFamily="monospace" fontWeight="bold">HITLINE (0ms)</text>
                    <text x="430" y="77" textAnchor="middle" fill="#0f172a" fontSize="12" fontFamily="monospace" fontWeight="bold">PERFECT</text>
                    <text x="305" y="77" textAnchor="middle" fill="#6ee7b7" fontSize="11" fontFamily="monospace" fontWeight="bold">GREAT</text>
                    <text x="555" y="77" textAnchor="middle" fill="#6ee7b7" fontSize="11" fontFamily="monospace" fontWeight="bold">GREAT</text>
                    <text x="195" y="77" textAnchor="middle" fill="#93c5fd" fontSize="11" fontFamily="monospace" fontWeight="bold">GOOD</text>
                    <text x="665" y="77" textAnchor="middle" fill="#93c5fd" fontSize="11" fontFamily="monospace" fontWeight="bold">GOOD</text>
                    <text x="98" y="77" textAnchor="middle" fill="#fb7185" fontSize="10" fontFamily="monospace" fontWeight="bold">EARLY</text>
                    <text x="762" y="77" textAnchor="middle" fill="#fb7185" fontSize="10" fontFamily="monospace" fontWeight="bold">LATE</text>
                    <text x="430" y="132" textAnchor="middle" fill="#94a3b8" fontSize="11" fontFamily="monospace">
                      {L('Adjust Hitbox Offset (-) if late, (+) if early • Anti Double Trigger: 5ms–200ms', 'Atur Hitbox Offset (-) jika terlambat, (+) jika terlalu cepat • Anti Double Trigger: 5ms–200ms', 'Ajusta Hitbox Offset (-) si vas tarde, (+) si vas pronto')}
                    </text>
                  </svg>
                </div>
              </FigureCard>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { title: 'Drum Mania', desc: L('Vertical lanes grouped by cymbals, toms, snare, and kick for fast sight-reading.', 'Jalur vertikal per suara drum & cymbal untuk pembacaan cepat.', 'Carriles verticales por pieza del kit.') },
                  { title: L('Drum Sheet Music', 'Partitur Drum', 'Partitura Drum'), desc: L('Live VexFlow percussion staff synchronized to the audio playhead.', 'Partitur perkusi VexFlow real-time mengikuti playhead lagu.', 'Pentagrama de percusión VexFlow sincronizado.') },
                  { title: 'Drum Typer', desc: L('Interactive on-screen pads for keyboard or touchscreen play.', 'Pad drum interaktif di layar untuk keyboard maupun layar sentuh.', 'Pads interactivos para teclado o pantalla táctil.') },
                ].map((m) => (
                  <div key={m.title} className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-5 space-y-2 shadow-xl">
                    <h3 className="text-base font-bold text-cyan-400">{m.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{m.desc}</p>
                  </div>
                ))}
              </div>

              <FigureCard
                fig="FIG 2.2 — DRUM TYPER APPROACH-RING & CIRCULAR PAD ARCHITECTURE"
                title={L(
                  'Circular Kit Pads, Shrinking Approach Rings & Transparency Control',
                  'Pad Kit Melingkar, Cincin Pendekatan (Approach Ring) & Kontrol Transparansi',
                  'Pads Circulares, Anillos de Aproximación y Control de Opacidad',
                )}
                badge="DRUM TYPER"
              >
                <div className="space-y-4">
                  <div className="w-full overflow-x-auto custom-scrollbar pb-1">
                    <svg viewBox="0 0 860 190" className="w-full min-w-[700px] h-auto select-none">
                      <rect width="860" height="190" rx="8" fill="#090d16" stroke="#334155" />
                      {/* Circular kit preview */}
                      {[
                        { cx: 115, cy: 62, r: 28, c: '#f59e0b', k: 'E/R', n: 'CRASH' },
                        { cx: 205, cy: 78, r: 24, c: '#06b6d4', k: 'T/Y', n: 'HI TOM' },
                        { cx: 290, cy: 78, r: 24, c: '#38bdf8', k: 'U/I', n: 'LO TOM' },
                        { cx: 380, cy: 62, r: 28, c: '#a855f7', k: 'O/P', n: 'RIDE' },
                        { cx: 130, cy: 132, r: 24, c: '#eab308', k: 'S/D', n: 'HI-HAT' },
                        { cx: 220, cy: 136, r: 27, c: '#ef4444', k: 'F/G', n: 'SNARE' },
                        { cx: 315, cy: 136, r: 26, c: '#10b981', k: 'J/K', n: 'FL TOM' },
                      ].map((p) => (
                        <g key={p.n}>
                          <circle cx={p.cx} cy={p.cy} r={p.r + 7} fill="none" stroke={p.c} strokeWidth="1.5" strokeDasharray="4 3" opacity="0.65" />
                          <circle cx={p.cx} cy={p.cy} r={p.r} fill="#0c1222" stroke={p.c} strokeWidth="2.5" />
                          <text x={p.cx} y={p.cy - 2} textAnchor="middle" fill="#e2e8f0" fontSize="11" fontFamily="monospace" fontWeight="bold">{p.k}</text>
                          <text x={p.cx} y={p.cy + 12} textAnchor="middle" fill={p.c} fontSize="8" fontFamily="monospace">{p.n}</text>
                        </g>
                      ))}
                      {/* Approach ring timing callout on right */}
                      <rect x="460" y="28" width="372" height="134" rx="8" fill="#0c1222" stroke="#1e293b" />
                      <circle cx="545" cy="95" r="46" fill="none" stroke="#22d3ee" strokeWidth="2" strokeDasharray="5 4" opacity="0.8" />
                      <circle cx="545" cy="95" r="34" fill="none" stroke="#22d3ee" strokeWidth="2" opacity="0.95" />
                      <circle cx="545" cy="95" r="24" fill="#0f172a" stroke="#ef4444" strokeWidth="3" />
                      <text x="545" y="99" textAnchor="middle" fill="#ffffff" fontSize="11" fontFamily="monospace" fontWeight="bold">F / G</text>
                      <text x="615" y="62" fill="#22d3ee" fontSize="11" fontFamily="monospace" fontWeight="bold">1. APPROACH RING</text>
                      <text x="615" y="79" fill="#cbd5e1" fontSize="10">{L('Shrinks inward to beat 0ms', 'Mengecil tepat saat ketukan 0ms', 'Se contrae al pulso 0ms')}</text>
                      <text x="615" y="106" fill="#10b981" fontSize="11" fontFamily="monospace" fontWeight="bold">2. PAD OPACITY (0–100%)</text>
                      <text x="615" y="123" fill="#cbd5e1" fontSize="10">{L('0% hides idle pads until notes appear', '0% menyembunyikan pad saat kosong', '0% oculta pads inactivos')}</text>
                      <text x="615" y="148" fill="#f59e0b" fontSize="11" fontFamily="monospace" fontWeight="bold">3. KICK: V / N  •  HH FOOT: X / C</text>
                    </svg>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {[
                      {
                        title: L('Circular Kit Layout', 'Tata Letak Pad Melingkar', 'Distribución Circular'),
                        desc: L(
                          'Drum Typer arranges cymbals, toms, snare, and hi-hat in an ergonomic arc that mirrors a physical drum kit.',
                          'Drum Typer menata simbal, tom, snare, dan hi-hat dalam lengkungan ergonomis menyerupai posisi kit drum asli.',
                          'Organiza platos, toms, caja y hi-hat en un arco ergonómico.',
                        ),
                      },
                      {
                        title: L('Appearing Pads & Opacity', 'Transparansi Pad (0–100%)', 'Opacidad de Pads (0–100%)'),
                        desc: L(
                          'Configure Drum Typer Pad Opacity in Settings → Gameplay & Visuals. At 0%, idle pads fade out until a note approaches.',
                          'Atur Drum Typer Pad Opacity di Pengaturan → Gameplay & Visual. Di 0%, pad diam menghilang sampai not mendekat.',
                          'Ajusta la opacidad desde Ajustes → Jugabilidad y Visuales.',
                        ),
                      },
                      {
                        title: L('Keyboard, Touch & MIDI Input', 'Input Keyboard, Sentuh & E-Drum', 'Teclado, Táctil y E-Drum'),
                        desc: L(
                          'Every pad supports dual QWERTY keys (e.g. F/G for Snare), direct touchscreen taps, or live Channel 10 e-drum hits.',
                          'Setiap pad mendukung dua tombol QWERTY (mis. F/G untuk Snare), ketukan layar sentuh, atau pukulan e-drum Channel 10.',
                          'Compatible con doble tecla QWERTY, pantalla táctil y batería electrónica MIDI.',
                        ),
                      },
                    ].map((item) => (
                      <div key={item.title} className="bg-slate-950/85 border border-slate-800 rounded-xl p-4 space-y-1.5">
                        <h4 className="text-sm font-bold text-cyan-400">{item.title}</h4>
                        <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </FigureCard>
            </article>
          )}

          {/* MODULE 03: BIOMECHANICS & TECHNIQUE */}
          {activeChapter === 'technique' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 03 • BIOMECHANICS & TECHNIQUE', 'MODUL 03 • BIOMEKANIKA & TEKNIK DRUM', 'MÓDULO 03 • BIOMECÁNICA Y TÉCNICA'),
                L('POSTURE • GRIP • REBOUND', 'POSTUR • GRIP • REBOUND', 'POSTURA • AGARRE • REBOTE'),
                L(
                  'Matched Grip Fulcrum, Rebound Physics & Kick Pedal Mechanics',
                  'Matched Grip Fulcrum, Fisika Rebound & Teknik Pedal Kick',
                  'Agarre Paralelo, Física del Rebote y Mecánica de Pedal',
                ),
                L(
                  'Speed and endurance come from relaxed levers and natural drumhead rebound — never from tense shoulders or death-gripping the sticks.',
                  'Kecepatan dan daya tahan lahir dari tuas pergelangan yang rileks serta pantulan alami drumhead, bukan dari bahu kaku atau cengkeraman keras.',
                  'La velocidad y resistencia vienen de muñecas relajadas y del rebote natural del parche.',
                ),
              )}

              <FigureCard
                fig="FIG 3.1 — MATCHED GRIP FULCRUM & REBOUND VECTOR"
                title={L('1/3 Fulcrum Balance Point & Upward Rebound Arc', 'Titik Tumpu 1/3 Stik & Arah Pantulan (Rebound)', 'Punto de Fulcro 1/3 y Arco de Rebote')}
                badge="STICK MECHANICS"
              >
                <div className="w-full overflow-x-auto custom-scrollbar pb-1">
                  <svg viewBox="0 0 860 150" className="w-full min-w-[700px] h-auto select-none">
                    <rect width="860" height="150" rx="8" fill="#090d16" stroke="#334155" />
                    <line x1="120" y1="115" x2="740" y2="115" stroke="#475569" strokeWidth="3" />
                    <text x="430" y="135" textAnchor="middle" fill="#64748b" fontSize="11" fontFamily="monospace">DRUMHEAD / PAD SURFACE</text>
                    <line x1="170" y1="62" x2="640" y2="95" stroke="#f8fafc" strokeWidth="8" strokeLinecap="round" />
                    <circle cx="325" cy="73" r="11" fill="#22d3ee" fillOpacity="0.25" stroke="#22d3ee" strokeWidth="2.5" />
                    <text x="325" y="42" textAnchor="middle" fill="#22d3ee" fontSize="11" fontFamily="monospace" fontWeight="bold">FULCRUM (1/3 FROM BUTT)</text>
                    <path d="M 640 90 Q 675 35 615 24" fill="none" stroke="#10b981" strokeWidth="2.5" strokeDasharray="5 4" />
                    <polygon points="615,24 624,20 622,30" fill="#10b981" />
                    <text x="715" y="54" textAnchor="middle" fill="#10b981" fontSize="11" fontFamily="monospace" fontWeight="bold">NATURAL REBOUND</text>
                  </svg>
                </div>
              </FigureCard>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  { num: '01', title: L('Matched Grip', 'Matched Grip', 'Agarre Paralelo'), desc: L('Thumb + index pinch the fulcrum; back fingers cradle loosely to catch rebound.', 'Jempol + telunjuk menjepit fulcrum; jari belakang rileks menangkap pantulan.', 'Pulgar e índice forman el fulcro; dedos traseros acompañan el rebote.') },
                  { num: '02', title: L('Wrist & Fingers', 'Pergelangan & Jari', 'Muñeca y Dedos'), desc: L('Snap cleanly from the wrist without raising elbows or locking shoulders.', 'Ayunkan dari pergelangan tangan tanpa mengangkat siku berlebihan.', 'Impulsa desde la muñeca sin tensar los hombros.') },
                  { num: '03', title: L('Heel-Down vs. Heel-Up', 'Heel-Down vs Heel-Up', 'Talón Abajo vs Arriba'), desc: L('Heel-down for soft jazz control; heel-up for punchy rock & funk kicks.', 'Heel-down untuk dinamika lembut jazz; heel-up untuk kick rock & funk bertenaga.', 'Talón abajo en jazz; talón arriba para pegada rock/funk.') },
                  { num: '04', title: L('Hi-Hat Foot Anchor', 'Jangkar Kaki Kiri (Hi-Hat)', 'Ancla de Pie Izquierdo'), desc: L('Keep beats 2 & 4 crisp on the pedal while closing open hi-hat lifts cleanly.', 'Jaga ketukan 2 & 4 di pedal dan tutup open hi-hat tepat di downbeat.', 'Marca 2 y 4 firmemente en el pedal y cierra tras aperturas.') },
                ].map((c) => (
                  <div key={c.num} className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-5 space-y-2 shadow-xl">
                    <span className="text-xs font-mono font-bold text-cyan-400">SECTION {c.num}</span>
                    <h3 className="text-base font-bold text-white">{c.title}</h3>
                    <p className="text-sm text-slate-300 leading-relaxed">{c.desc}</p>
                  </div>
                ))}
              </div>
            </article>
          )}

          {/* MODULE 04: PC KEYBOARD & E-DRUM MIDI */}
          {activeChapter === 'controls' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 04 • PC KEYBOARD & E-DRUM MIDI', 'MODUL 04 • KEYBOARD PC & E-DRUM MIDI', 'MÓDULO 04 • TECLADO PC Y BATERÍA MIDI'),
                L('10-PIECE KIT • CH. 10', '10-PIECE KIT • CH. 10', '10 PIEZAS • CANAL 10'),
                L(
                  'Octavia Drum Kit Map, QWERTY Shortcuts & General MIDI Notes',
                  'Peta 10-Piece Drum Kit Octavia, Shortcut QWERTY & General MIDI',
                  'Mapa del Kit de 10 Piezas, Atajos QWERTY y General MIDI',
                ),
                L(
                  'Every voice below works simultaneously on your QWERTY keyboard and any USB/Bluetooth electronic drum kit mapped to General MIDI Channel 10.',
                  'Setiap suara di bawah aktif bersamaan pada keyboard QWERTY maupun drum elektrik USB/Bluetooth standar General MIDI Channel 10.',
                  'Cada pieza funciona tanto con teclado QWERTY como con batería electrónica MIDI en el Canal 10.',
                ),
              )}

              <FigureCard
                fig="FIG 4.1 — OVERHEAD 10-PIECE KIT & KEYBOARD SHORTCUT MAP"
                title={L('Physical Layout & Instant Key Bindings', 'Tata Letak Kit & Pemetaan Tombol Instan', 'Distribución Física y Teclas Directas')}
                badge="E-DRUM + QWERTY"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    DRUM_MIDI.CRASH,
                    DRUM_MIDI.RIDE,
                    DRUM_MIDI.HI_HAT_CLOSED,
                    DRUM_MIDI.HI_HAT_OPEN,
                    DRUM_MIDI.HIGH_TOM,
                    DRUM_MIDI.LOW_TOM,
                    DRUM_MIDI.SNARE,
                    DRUM_MIDI.FLOOR_TOM,
                    DRUM_MIDI.KICK,
                    DRUM_MIDI.HI_HAT_FOOT,
                  ].map((midi) => {
                    const piece = DRUM_PIECE_META[midi];
                    return (
                      <div key={midi} className="flex items-center justify-between gap-3 bg-[#090d16] border border-slate-800 rounded-xl p-3.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-lg flex items-center justify-center font-mono font-black text-xs text-slate-950 shrink-0" style={{ backgroundColor: piece.color }}>
                            {piece.short}
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-white truncate">{piece.name[appLanguage]}</div>
                            <div className="text-[11px] font-mono text-slate-400 truncate">MIDI #{midi} · {piece.staffPos[appLanguage]}</div>
                          </div>
                        </div>
                        <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 font-mono text-xs font-bold text-cyan-300">{piece.keys}</span>
                      </div>
                    );
                  })}
                </div>
              </FigureCard>
            </article>
          )}

          {/* MODULE 05: RUDIMENTS */}
          {activeChapter === 'theory' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 05 • RHYTHM THEORY, RUDIMENTS & GROOVES', 'MODUL 05 • TEORI RITME, RUDIMEN & GROOVE', 'MÓDULO 05 • TEORÍA RÍTMICA, RUDIMENTOS Y GROOVES'),
                L('RUDIMENTS • GROOVES • FILLS', 'RUDIMEN • GROOVE • FILL', 'RUDIMENTOS • GROOVES • FILLS'),
                L('Sticking Mechanics, Core Grooves & 3+1 Song Phrasing', 'Mekanika Sticking, Groove Esensial & Rumus Frase 3+1', 'Digitación, Grooves Esenciales y Fraseo 3+1'),
                L(
                  'Combine alternating snare rudiments, 4-limb groove coordination, and 3+1 bar fill phrasing into one cohesive drum vocabulary.',
                  'Gabungkan rudimen sticking snare, koordinasi groove 4 anggota gerak, dan rumus fill 3+1 bar menjadi satu kosa kata permainan drum yang utuh.',
                  'Integra rudimentos, coordinación de grooves y fraseo de fills 3+1 en un solo vocabulario rítmico.',
                ),
              )}

              <FigureCard
                fig="FIG 5.1 — 3+1 SONG PHRASING ARCHITECTURE"
                title={L('Groove Consistency Through Bar 4 Fill Into Beat 1', 'Alur 3 Bar Groove → Bar 4 Fill → Crash + Kick', 'Flujo 3 Compases Groove → Compás 4 Fill → Crash + Bombo')}
                badge="4-BAR PHRASE"
              >
                <div className="w-full overflow-x-auto custom-scrollbar pb-1">
                  <svg viewBox="0 0 860 110" className="w-full min-w-[700px] h-auto select-none">
                    <rect width="860" height="110" rx="8" fill="#090d16" stroke="#334155" />
                    {[
                      { x: 18, w: 152, label: 'BAR 1', sub: 'GROOVE (LOCK)', c: '#38bdf8' },
                      { x: 180, w: 152, label: 'BAR 2', sub: 'GROOVE (STEADY)', c: '#38bdf8' },
                      { x: 342, w: 152, label: 'BAR 3', sub: 'GROOVE (POCKET)', c: '#38bdf8' },
                      { x: 504, w: 162, label: 'BAR 4', sub: 'TOM WALKDOWN FILL', c: '#f59e0b' },
                      { x: 676, w: 166, label: 'BAR 5 (BEAT 1)', sub: 'CRASH + KICK!', c: '#10b981' },
                    ].map((b) => (
                      <g key={b.label} transform={`translate(${b.x}, 18)`}>
                        <rect width={b.w} height="74" rx="6" fill="#0c1222" stroke="#1e293b" />
                        <line x1="0" y1="0" x2={b.w} y2="0" stroke={b.c} strokeWidth="3.5" />
                        <text x={b.w / 2} y="30" textAnchor="middle" fill={b.c} fontSize="12" fontFamily="monospace" fontWeight="bold">{b.label}</text>
                        <text x={b.w / 2} y="52" textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700">{b.sub}</text>
                      </g>
                    ))}
                  </svg>
                </div>
              </FigureCard>

              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: L('All Theory Drills', 'Semua Pola', 'Todos') },
                  { id: 'rudiment', label: L('Rudiments', 'Rudimen', 'Rudimentos') },
                  { id: 'groove', label: L('Grooves & 4-Limb', 'Groove & 4-Limb', 'Grooves y 4-Ext.') },
                  { id: 'fill', label: L('Fills & Transitions', 'Fill & Transisi', 'Fills') },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setTheoryFilter(tab.id as 'all' | 'rudiment' | 'groove' | 'fill')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-mono font-bold border transition-all ${
                      theoryFilter === tab.id
                        ? 'bg-emerald-600 text-white border-cyan-400'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="space-y-5">
                {DRUM_LESSON_LIST.filter((l) => {
                  if (theoryFilter === 'all') return true;
                  if (theoryFilter === 'groove') return l.category === 'groove' || l.category === 'coordination';
                  return l.category === theoryFilter;
                }).map(renderLessonCard)}
              </div>
            </article>
          )}

          {/* MODULE 06: DRUM WARM UP — matches Piano Warm Up (Chapter 06) */}
          {activeChapter === 'exercises' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 06 • DRUM WARM UP', 'MODUL 06 • DRUM WARM UP', 'MÓDULO 06 • DRUM WARM UP'),
                L('REAL-TIME DRILL BUILDER', 'DRILL BUILDER REAL-TIME', 'CONSTRUCTOR DE EJERCICIOS'),
                L('Daily Drum Warm-Up & Custom Pattern Drills', 'Pemanasan Drum Harian & Pola Latihan Kustom', 'Calentamiento Diario y Ejercicios Personalizados'),
                L(
                  'Pick any rudiment, groove, fill, or coordination pattern, choose your target tempo and bar count, and jump straight into live drum practice.',
                  'Pilih rudimen, groove, fill, atau latihan koordinasi, atur tempo BPM serta jumlah bar, lalu langsung mainkan di mode drum.',
                  'Elige cualquier patrón, ajusta el BPM y compases, y practica al instante en modo batería.',
                ),
                <div className="bg-slate-900 px-4 py-2.5 rounded-lg border border-slate-800 flex items-center gap-2 flex-shrink-0">
                  <span className="text-xs font-mono text-slate-400">{L('ACTIVE BPM:', 'BPM AKTIF:', 'BPM ACTIVO:')}</span>
                  <strong className="text-sm font-mono font-bold text-cyan-400">{drillBpm}</strong>
                </div>,
              )}

              <FigureCard
                fig="FIG 6.1 — CONSERVATORY 30-MINUTE DAILY DRUM PRACTICE ARCHITECTURE"
                title={L(
                  '4-Block Session Plan: Rudiments, Grooves, Sight-Reading & Fills',
                  'Struktur Sesi Latihan 30 Menit: Rudimen, Groove, Sight-Reading & Fill',
                  'Plan de Práctica Diaria de 30 Minutos: Rudimentos, Grooves, Lectura y Fills',
                )}
                badge={L('4-BLOCK SESSION PLAN', 'RENCANA 4 BLOK', 'PLAN DE 4 BLOQUES')}
              >
                <div className="w-full overflow-x-auto custom-scrollbar pb-1">
                  <svg viewBox="0 0 860 130" className="w-full min-w-[740px] h-auto select-none font-sans">
                    <rect width="860" height="130" rx="8" fill="#0a0f1d" stroke="#334155" />
                    {[
                      { min: L('MIN 00–05 (5m)', 'MENIT 00–05 (5m)', 'MIN 00–05 (5m)'), title: L('1. Rudiments & Rebound', '1. Rudimen & Rebound', '1. Rudimentos y Rebote'), sub: L('Singles, Doubles & Paradiddles on Snare', 'Single, Double & Paradiddle di Snare', 'Simples, dobles y paradiddles'), col: '#38bdf8', w: 188, x: 18 },
                      { min: L('MIN 05–12 (7m)', 'MENIT 05–12 (7m)', 'MIN 05–12 (7m)'), title: L('2. Core Grooves & Pocket', '2. Groove Inti & Pocket', '2. Grooves y Pulso'), sub: L('Rock / Funk / Swing locked to metronome', 'Rock / Funk / Swing rapat ke metronom', 'Rock / Funk / Swing con metrónomo'), col: '#10b981', w: 205, x: 216 },
                      { min: L('MIN 12–18 (6m)', 'MENIT 12–18 (6m)', 'MIN 12–18 (6m)'), title: L('3. Drum Sheet Reading', '3. Baca Partitur Drum', '3. Lectura de Partitura'), sub: L('Practice Drum Sheet view at 80% tempo', 'Mainkan di Partitur Drum tempo 80%', 'Practica en Partitura al 80%'), col: '#f59e0b', w: 188, x: 431 },
                      { min: L('MIN 18–30 (12m)', 'MENIT 18–30 (12m)', 'MIN 18–30 (12m)'), title: L('4. Fills & Song Loop (A–B)', '4. Fill & Loop Lagu (A–B)', '4. Fills y Bucle (A–B)'), sub: L('3+1 transitions from 70% → 100% BPM', 'Transisi 3+1 dari 70% → 100% BPM', 'Transiciones 3+1 del 70% → 100%'), col: '#a855f7', w: 213, x: 629 },
                    ].map((blk, i) => (
                      <g key={i} transform={`translate(${blk.x}, 16)`}>
                        <rect width={blk.w} height="98" rx="5" fill="#0a0f1a" stroke="#1e293b" />
                        <line x1="0" y1="0" x2={blk.w} y2="0" stroke={blk.col} strokeWidth="3" />
                        <text x="12" y="22" fill={blk.col} fontSize="12.5" fontFamily="monospace" fontWeight="bold">{blk.min}</text>
                        <text x="12" y="44" fill="#f8fafc" fontSize="13.5" fontWeight="bold">{blk.title}</text>
                        <text x="12" y="66" fill="#94a3b8" fontSize="11.5">{blk.sub}</text>
                      </g>
                    ))}
                  </svg>
                </div>
              </FigureCard>

              {/* BPM Selector Grid — mirrors Piano Warm Up's 12-key selector grid */}
              <div className="bg-slate-900/90 border border-slate-800/80 shadow-xl rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm md:text-base font-mono font-bold uppercase tracking-wider text-slate-100">
                    {L('TARGET TEMPO (BPM)', 'PILIH TEMPO (BPM)', 'TEMPO OBJETIVO (BPM)')}
                  </h3>
                  <span className="text-xs md:text-sm text-slate-400">
                    {L('Click a preset or fine-tune below', 'Pilih preset cepat atau geser slider', 'Elige un preset o ajusta abajo')}
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-2">
                  {[60, 70, 80, 90, 95, 100, 110, 120, 130, 140, 150, 160].map((bpmPreset) => {
                    const isSelected = drillBpm === bpmPreset;
                    return (
                      <button
                        key={bpmPreset}
                        type="button"
                        onClick={() => setDrillBpm(bpmPreset)}
                        className={`py-3 px-2 rounded-xl text-sm font-mono font-bold transition-all shadow-sm active:scale-95 ${
                          isSelected
                            ? 'bg-emerald-600 text-white border border-cyan-400'
                            : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                        }`}
                      >
                        {bpmPreset}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Category Filter Tabs */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
                {(['all', 'rudiment', 'groove', 'fill', 'coordination'] as const).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setDrillCategory(cat)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold border whitespace-nowrap transition-all ${
                      drillCategory === cat
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                    }`}
                  >
                    {cat === 'all'
                      ? L('All Drills', 'Semua Latihan', 'Todos los Ejercicios')
                      : cat === 'rudiment'
                        ? L('Rudiments', 'Rudimen', 'Rudimentos')
                        : cat === 'groove'
                          ? 'Grooves'
                          : cat === 'fill'
                            ? 'Fills'
                            : L('Coordination', 'Koordinasi', 'Coordinación')}
                  </button>
                ))}
              </div>

              {/* Drill Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredDrills.map((lesson) => {
                  const active = lesson.id === selectedDrill.id;
                  return (
                    <button
                      key={lesson.id}
                      onClick={() => handleSelectDrill(lesson)}
                      className={`text-left p-4 rounded-xl border transition-all ${
                        active ? 'bg-cyan-950/50 border-cyan-400 shadow-md' : 'bg-slate-900/80 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-white">{lesson.title[appLanguage]}</span>
                        <span className="text-xs font-mono text-cyan-400">{lesson.defaultBpm} BPM</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 truncate">{lesson.subtitle[appLanguage]}</p>
                    </button>
                  );
                })}
              </div>

              {/* Active Drill Launcher */}
              <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-6 space-y-5 shadow-2xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-mono font-bold text-cyan-400 uppercase">{selectedDrill.title[appLanguage]}</div>
                    <p className="text-xs text-slate-400">{selectedDrill.subtitle[appLanguage]}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-400">{L('BARS:', 'BAR:', 'COMPASES:')}</span>
                    {[4, 8, 12, 16].map((bars) => (
                      <button
                        key={bars}
                        onClick={() => setDrillBars(bars)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border ${
                          drillBars === bars ? 'bg-emerald-600 text-white border-cyan-400' : 'bg-[#090d16] text-slate-400 border-slate-800'
                        }`}
                      >
                        {bars}
                      </button>
                    ))}
                  </div>
                </div>

                <DrumBeatGrid lesson={selectedDrill} lang={appLanguage} />

                <div className="flex flex-wrap gap-2.5">
                  <button
                    onClick={() => onLaunchDrumPractice(selectedDrill.id, 'drum_mania', drillBpm, drillBars, false)}
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-xs transition-all active:scale-95"
                  >
                    {L('Start Drum Mania', 'Mulai Drum Mania', 'Iniciar Drum Mania')}
                  </button>
                  <button
                    onClick={() => onLaunchDrumPractice(selectedDrill.id, 'sheet', drillBpm, drillBars, false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/35 font-bold text-xs transition-all active:scale-95"
                  >
                    {L('Start Drum Sheet', 'Mulai Partitur Drum', 'Iniciar Partitura Drum')}
                  </button>
                  <button
                    onClick={() => onLaunchDrumPractice(selectedDrill.id, 'falling', drillBpm, drillBars, false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs transition-all active:scale-95"
                  >
                    Drum Typer
                  </button>
                  <button
                    onClick={() => onLaunchDrumPractice(selectedDrill.id, 'drum_mania', drillBpm, drillBars, true)}
                    className="px-4 py-2.5 rounded-xl bg-[#090d16] hover:bg-slate-800 text-cyan-300 border border-cyan-500/30 font-bold text-xs transition-all active:scale-95"
                  >
                    {L('Mode Selection', 'Atur di Mode Selection', 'Mode Selection')}
                  </button>
                </div>
              </div>
            </article>
          )}

          {/* MODULE 07: RHYTHM & KIT EAR TRAINING — matches Piano Perfect Pitch & Ear Training (Chapter 07) */}
          {activeChapter === 'eartraining' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 07 • RHYTHM & KIT EAR TRAINING', 'MODUL 07 • LATIHAN TELINGA & RITME', 'MÓDULO 07 • ENTRENAMIENTO AUDITIVO RÍTMICO'),
                L('INTERACTIVE AUDIO QUIZ', 'KUIS AUDIO INTERAKTIF', 'QUIZ DE AUDIO'),
                L('Kit Piece Recognition & Groove Ear Training', 'Pengenalan Suara Kit & Latihan Telinga Groove', 'Reconocimiento de Kit y Grooves'),
                L(
                  'Train your ears to identify individual drum pieces by timbre and recognize classic drum patterns in real time using built-in Web Audio synthesis.',
                  'Latih telingamu mengenali setiap bagian drum dari warna suaranya serta menebak pola beat klasik secara langsung dengan sintesis Web Audio bawaan.',
                  'Entrena tu oído para reconocer piezas de batería y patrones clásicos en tiempo real.',
                ),
              )}

              <FigureCard
                fig="FIG 7.1 — INTERACTIVE DRUM EAR TRAINING LAB"
                title={L('Listen, Identify & Build Recognition Streaks', 'Dengarkan, Tebak & Bangun Streak Akurasi', 'Escucha, Identifica y Mejora tu Racha')}
                badge="WEB AUDIO SYNTH"
              >
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleEarSwitchMode('kit')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold border transition-all ${
                          earMode === 'kit'
                            ? 'bg-emerald-600 text-white border-cyan-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                        }`}
                      >
                        {L('Kit Piece Quiz', 'Tebak Suara Kit', 'Pieza del Kit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEarSwitchMode('pattern')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-mono font-bold border transition-all ${
                          earMode === 'pattern'
                            ? 'bg-emerald-600 text-white border-cyan-400'
                            : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-cyan-500/50'
                        }`}
                      >
                        {L('Beat & Groove Quiz', 'Tebak Pola Beat', 'Patrón / Groove')}
                      </button>
                    </div>

                    <div className="flex items-center gap-3 text-xs font-mono">
                      <span className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-emerald-400">
                        {L('Score', 'Skor', 'Puntos')}: {earScore.correct}/{earScore.total}
                      </span>
                      <span className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-cyan-400">
                        {L('Streak', 'Streak', 'Racha')}: {earScore.streak}
                      </span>
                      <span className="px-2.5 py-1 rounded bg-slate-950 border border-slate-800 text-amber-300">
                        {earScore.total > 0 ? Math.round((earScore.correct / earScore.total) * 100) : 0}%
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 p-4 rounded-xl bg-slate-950/90 border border-slate-800">
                    <button
                      type="button"
                      onClick={() => playEarItem(activeEarTarget)}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-sm transition-all active:scale-95"
                    >
                      {L('Play Mystery Sound', 'Putar Suara Misteri', 'Reproducir Sonido')}
                    </button>
                    <button
                      type="button"
                      onClick={handleEarNext}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm border border-slate-700 transition-all"
                    >
                      {L('Next Question →', 'Soal Berikutnya →', 'Siguiente →')}
                    </button>
                    {earGuessId !== null && (
                      <span
                        className={`text-sm font-bold ${
                          earGuessId === activeEarTarget.id ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {earGuessId === activeEarTarget.id
                          ? L('Correct!', 'Benar!', '¡Correcto!')
                          : `${L('Answer:', 'Jawaban:', 'Respuesta:')} ${isId ? activeEarTarget.labelId : activeEarTarget.label}`}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {earPool.map((item) => {
                      const isPicked = earGuessId === item.id;
                      const isAnswer = item.id === activeEarTarget.id;
                      const reveal = earGuessId !== null;
                      let cls = 'bg-slate-950 border-slate-800 hover:border-cyan-500/60 text-slate-100';
                      if (reveal && isAnswer) cls = 'bg-emerald-950/70 border-emerald-400 text-emerald-200';
                      else if (reveal && isPicked && !isAnswer) cls = 'bg-rose-950/70 border-rose-400 text-rose-200';
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleEarGuess(item.id)}
                          className={`p-4 rounded-xl border text-left transition-all ${cls}`}
                        >
                          <div className="text-sm font-bold">{isId ? item.labelId : item.label}</div>
                          <div className="text-[11px] font-mono text-slate-400 mt-1">{item.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </FigureCard>
            </article>
          )}

          {/* MODULE 08: MIDI EDITOR & SEQUENCER */}
          {activeChapter === 'midieditor' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              {renderChapterHeader(
                L('MODULE 08 • MIDI EDITOR & SEQUENCER', 'MODUL 08 • EDITOR MIDI & SEKUENSER', 'MÓDULO 08 • EDITOR MIDI Y SECUENCIADOR'),
                L('CHANNEL 10 • SEQUENCING', 'CHANNEL 10 • SEKUENSING', 'CANAL 10 • SECUENCIACIÓN'),
                L('Programming Drum Arrangements in Octavia MIDI Editor', 'Membuat Aransemen Drum di Editor MIDI Octavia', 'Programación de Batería en el Editor MIDI'),
                L(
                  'Use Channel 10 note lanes, realistic velocity curves, and Audio Offset alignment to author clean custom drum charts inside Octavia.',
                  'Gunakan jalur nada Channel 10, variasi velocity manusiawi, dan penyelarasan Audio Offset untuk membuat chart drum sendiri di Octavia.',
                  'Usa el Canal 10, curvas de velocidad naturales y Audio Offset para crear partituras de batería.',
                ),
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { title: L('1. Channel 10 Mapping', '1. Pemetaan Channel 10', '1. Mapeo Canal 10'), desc: L('Kick 36 · Snare 38 · Closed HH 42 · Open HH 46 · Toms 41/45/48 · Crash 49 · Ride 51.', 'Kick 36 · Snare 38 · Closed HH 42 · Open HH 46 · Tom 41/45/48 · Crash 49 · Ride 51.', 'Bombo 36 · Caja 38 · HH 42/46 · Toms 41/45/48 · Crash 49 · Ride 51.') },
                  { title: L('2. Velocity & Ghost Notes', '2. Velocity & Ghost Notes', '2. Velocidad y Fantasmas'), desc: L('Accented backbeats: 95–120. Snare ghost notes: 35–50.', 'Aksen backbeat: 95–120. Ghost note snare: 35–50.', 'Acentos: 95–120. Notas fantasma: 35–50.') },
                  { title: L('3. Quantization & Audio Offset', '3. Kuantisasi & Audio Offset', '3. Cuantización y Audio Offset'), desc: L('Snap straight grooves to 1/16 grid, swing to 1/8 triplets, then sync MP3 via Audio Offset.', 'Kuantisasi groove ke grid 1/16, swing ke triplet 1/8, lalu sinkronkan MP3 via Audio Offset.', 'Cuantiza a 1/16 o tresillos y sincroniza MP3 con Audio Offset.') },
                ].map((item) => (
                  <div key={item.title} className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-5 space-y-2 shadow-xl">
                    <h3 className="text-sm font-bold text-cyan-400">{item.title}</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
                  </div>
                ))}
              </div>

              {onOpenMidiEditor && (
                <button
                  onClick={onOpenMidiEditor}
                  className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-black text-sm transition-all shadow-md active:scale-95"
                >
                  {L('Open Octavia MIDI Editor', 'Buka Editor MIDI Octavia', 'Abrir Editor MIDI Octavia')}
                </button>
              )}
            </article>
          )}

          {/* MODULE 09: VIDEO REFERENCE LIBRARY — matches Piano Learn Mode Chapter 09 */}
          {activeChapter === 'videos' && (
            <article className="space-y-8 animate-fadeIn max-w-5xl mx-auto">
              <div className="border-b border-slate-800 pb-6">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs md:text-sm font-mono font-bold text-cyan-400 uppercase tracking-widest">
                    {L('MODULE 09 • VIDEO REFERENCE LIBRARY', 'MODUL 09 • REFERENSI VIDEO & STUDI KASUS', 'MÓDULO 09 • VIDEOTECA Y GUÍA DE ESTUDIO')}
                  </span>
                  <span className="text-xs font-mono px-3 py-1 rounded-lg bg-slate-800/90 text-slate-300 border border-slate-700">
                    {DRUM_TUTORIAL_VIDEOS.length} CURATED LECTURES
                  </span>
                </div>
                <h2 className="text-xl md:text-2xl font-black text-white tracking-tight">
                  {L('Curated Drum Masterclasses & Study Notes', 'Kurasi Masterclass Drum & Catatan Studi', 'Clases Magistrales de Batería y Notas')}
                </h2>
                <p className="text-sm md:text-[15px] text-slate-200 mt-3 leading-relaxed max-w-4xl">
                  {L(
                    'Watch hand-picked lessons covering notation, matched grip, rudiments, rock grooves, fills, and realistic MIDI drum programming, paired with direct links back to each module.',
                    'Tonton video pilihan seputar notasi drum, matched grip, rudimen, groove rock, fill, hingga pemrograman MIDI drum yang realistis, lengkap dengan tautan langsung ke modul terkait.',
                    'Explora lecciones seleccionadas de notación, técnica, rudimentos, grooves, fills y programación MIDI.',
                  )}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {DRUM_TUTORIAL_VIDEOS.map((video) => {
                  const takeaways = isId ? video.keyTakeawaysId : isEs ? video.keyTakeawaysEs : video.keyTakeaways;
                  return (
                    <div
                      key={video.id}
                      className="bg-slate-900/90 border border-slate-800/80 shadow-xl rounded-xl overflow-hidden hover:border-slate-700 transition-colors flex flex-col justify-between group"
                    >
                      <div>
                        <a
                          href={video.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="relative block aspect-video overflow-hidden bg-slate-950"
                        >
                          <img
                            src={`https://img.youtube.com/vi/${video.ytId}/mqdefault.jpg`}
                            alt={isId ? video.titleId : isEs ? video.titleEs : video.title}
                            className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/20 to-transparent" />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-12 h-9 rounded-lg bg-slate-950/90 border border-slate-700 group-hover:border-cyan-400 flex items-center justify-center text-white text-sm transition-colors">
                              <svg className="w-4 h-4 fill-current ml-0.5" viewBox="0 0 24 24">
                                <polygon points="5 3 19 12 5 21 5 3" />
                              </svg>
                            </div>
                          </div>
                          <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs font-mono font-semibold text-slate-200">
                            <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-800">{video.tag}</span>
                            <span className="px-2 py-0.5 rounded bg-slate-900/90 text-cyan-300 border border-slate-800">{video.duration}</span>
                          </div>
                        </a>

                        <div className="p-5 space-y-3">
                          <div className="text-xs font-mono font-bold text-cyan-400 uppercase tracking-widest">
                            {isId ? video.categoryId : isEs ? video.categoryEs : video.category}
                          </div>
                          <h3 className="text-base font-bold text-white leading-snug">
                            {isId ? video.titleId : isEs ? video.titleEs : video.title}
                          </h3>
                          <p className="text-sm md:text-[15px] text-slate-200 leading-relaxed">
                            {isId ? video.descriptionId : isEs ? video.descriptionEs : video.description}
                          </p>
                          <div className="pt-2 border-t border-slate-800/80 space-y-1">
                            <div className="text-xs font-mono text-slate-400 uppercase font-bold">
                              {L('Key Study Takeaways:', 'Intisari Materi:', 'Puntos Clave del Estudio:')}
                            </div>
                            <ul className="text-xs md:text-sm text-slate-400 space-y-1">
                              {takeaways.map((tk, i) => (
                                <li key={i}>• {tk}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>

                      <div className="px-5 py-3.5 border-t border-slate-800 bg-slate-950/50 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => handleSelectChapter(video.chapterTarget)}
                          className="text-xs text-cyan-400 hover:text-cyan-300 font-semibold transition-colors flex items-center gap-1.5"
                        >
                          <span>{L('Read Related Chapter', 'Buka Modul Terkait', 'Leer Módulo Relacionado')}</span>
                          <span>→</span>
                        </button>

                        <a
                          href={video.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-200 hover:text-white border border-slate-700 font-semibold rounded-lg text-xs flex items-center gap-1.5 transition-colors"
                        >
                          <span>{L('Watch on YouTube', 'Tonton di YouTube', 'Ver en YouTube')}</span>
                          <span>↗</span>
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>
          )}

          {/* Previous / Next Module Footer Navigation */}
          <div className="max-w-5xl mx-auto pt-8 border-t border-slate-800 flex items-center justify-between gap-4">
            {prevChapter ? (
              <button
                onClick={() => handleSelectChapter(prevChapter.id)}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-left transition-all"
              >
                <span className="block text-[10px] font-mono text-slate-500 uppercase">{L('Previous Module', 'Modul Sebelumnya', 'Módulo Anterior')}</span>
                <span className="text-sm font-bold text-slate-200">← {prevChapter.num} {prevChapter.label}</span>
              </button>
            ) : <div />}

            {nextChapter && (
              <button
                onClick={() => handleSelectChapter(nextChapter.id)}
                className="px-4 py-2.5 rounded-xl bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-500/35 text-right transition-all"
              >
                <span className="block text-[10px] font-mono text-cyan-400 uppercase">{L('Next Module', 'Modul Berikutnya', 'Siguiente Módulo')}</span>
                <span className="text-sm font-bold text-white">{nextChapter.num} {nextChapter.label} →</span>
              </button>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default DrumLearnArticleView;
