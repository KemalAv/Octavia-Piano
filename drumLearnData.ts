import { MidiNotePlaybackItem } from './types';

export const DRUM_MIDI = {
  KICK: 36,
  SNARE: 38,
  FLOOR_TOM: 41,
  HI_HAT_CLOSED: 42,
  HI_HAT_FOOT: 44,
  LOW_TOM: 45,
  HI_HAT_OPEN: 46,
  HIGH_TOM: 48,
  CRASH: 49,
  RIDE: 51,
} as const;

export type DrumMidiNumber = (typeof DRUM_MIDI)[keyof typeof DRUM_MIDI];

export const DRUM_PIECE_META: Record<
  number,
  {
    short: string;
    name: { en: string; id: string; es: string };
    keys: string;
    color: string;
    staffPos: { en: string; id: string; es: string };
  }
> = {
  [DRUM_MIDI.CRASH]: {
    short: 'CR',
    name: { en: 'Crash Cymbal', id: 'Crash Cymbal', es: 'Platillo Crash' },
    keys: 'E / R',
    color: '#fbbf24',
    staffPos: {
      en: 'Ledger line above staff (×)',
      id: 'Garis bantu di atas paranada (×)',
      es: 'Línea adicional superior (×)',
    },
  },
  [DRUM_MIDI.RIDE]: {
    short: 'RD',
    name: { en: 'Ride Cymbal', id: 'Ride Cymbal', es: 'Platillo Ride' },
    keys: 'O / P',
    color: '#38bdf8',
    staffPos: {
      en: 'Top line — Line 5 (×)',
      id: 'Garis paling atas — Garis 5 (×)',
      es: 'Línea superior — Línea 5 (×)',
    },
  },
  [DRUM_MIDI.HI_HAT_CLOSED]: {
    short: 'HH',
    name: { en: 'Closed Hi-Hat', id: 'Hi-Hat Tertutup', es: 'Hi-Hat Cerrado' },
    keys: 'S / D',
    color: '#22d3ee',
    staffPos: {
      en: 'Space above Line 5 (×)',
      id: 'Spasi di atas Garis 5 (×)',
      es: 'Espacio sobre Línea 5 (×)',
    },
  },
  [DRUM_MIDI.HI_HAT_OPEN]: {
    short: 'OH',
    name: { en: 'Open Hi-Hat', id: 'Hi-Hat Terbuka', es: 'Hi-Hat Abierto' },
    keys: 'S / D (Open)',
    color: '#67e8f9',
    staffPos: {
      en: 'Space above Line 5 (○)',
      id: 'Spasi di atas Garis 5 (○)',
      es: 'Espacio sobre Línea 5 (○)',
    },
  },
  [DRUM_MIDI.HIGH_TOM]: {
    short: 'HT',
    name: { en: 'High Tom', id: 'High Tom', es: 'Tom Agudo' },
    keys: 'T / Y',
    color: '#34d399',
    staffPos: {
      en: 'Space 4 (top space)',
      id: 'Spasi 4 (spasi teratas)',
      es: 'Espacio 4 (espacio superior)',
    },
  },
  [DRUM_MIDI.LOW_TOM]: {
    short: 'LT',
    name: { en: 'Mid / Low Tom', id: 'Mid / Low Tom', es: 'Tom Medio / Bajo' },
    keys: 'U / I',
    color: '#a78bfa',
    staffPos: {
      en: 'Space 3',
      id: 'Spasi 3',
      es: 'Espacio 3',
    },
  },
  [DRUM_MIDI.SNARE]: {
    short: 'SD',
    name: { en: 'Snare Drum', id: 'Snare Drum', es: 'Caja / Tarola' },
    keys: 'F / G',
    color: '#fb7185',
    staffPos: {
      en: 'Space 2 (middle)',
      id: 'Spasi 2 (tengah)',
      es: 'Espacio 2 (centro)',
    },
  },
  [DRUM_MIDI.FLOOR_TOM]: {
    short: 'FT',
    name: { en: 'Floor Tom', id: 'Floor Tom', es: 'Tom de Piso' },
    keys: 'J / K',
    color: '#f97316',
    staffPos: {
      en: 'Space 1 (bottom space)',
      id: 'Spasi 1 (spasi terbawah)',
      es: 'Espacio 1 (espacio inferior)',
    },
  },
  [DRUM_MIDI.KICK]: {
    short: 'BD',
    name: { en: 'Bass Drum (Kick)', id: 'Bass Drum (Kick)', es: 'Bombo (Kick)' },
    keys: 'V / N',
    color: '#ef4444',
    staffPos: {
      en: 'Space below Line 1',
      id: 'Spasi di bawah Garis 1',
      es: 'Espacio debajo de Línea 1',
    },
  },
  [DRUM_MIDI.HI_HAT_FOOT]: {
    short: 'HF',
    name: { en: 'Hi-Hat Pedal', id: 'Pedal Hi-Hat', es: 'Pedal de Hi-Hat' },
    keys: 'X / C',
    color: '#94a3b8',
    staffPos: {
      en: 'Below Line 1 (×)',
      id: 'Di bawah Garis 1 (×)',
      es: 'Debajo de Línea 1 (×)',
    },
  },
};

export interface DrumStepHit {
  step: number; // 0-indexed within bar (0..stepsPerBar-1)
  midi: number;
  velocity?: number; // 0.0 - 1.0 (e.g., 0.35 for ghost note, 0.95 for accent)
  stick?: 'R' | 'L' | 'RF' | 'LF';
  accent?: boolean;
  ghost?: boolean;
}

export interface DrumLearnLesson {
  id: string;
  category: 'rudiment' | 'groove' | 'fill' | 'coordination';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  title: { en: string; id: string; es: string };
  subtitle: { en: string; id: string; es: string };
  description: { en: string; id: string; es: string };
  tip: { en: string; id: string; es: string };
  defaultBpm: number;
  defaultBars: number;
  timeSignature: { numerator: number; denominator: number };
  stepsPerBar: number; // 16 for 16th-note 4/4, 12 for triplet swing 4/4
  sticking?: string[]; // Optional sticking sequence for display
  /**
   * Pattern bars. If multiple bars are provided (e.g. 3 bars groove + 1 bar fill),
   * the generator cycles through them cleanly across the requested bar count.
   */
  bars: DrumStepHit[][];
  /** Optional crash + kick hit placed on beat 1 after the final bar to resolve fills/grooves cleanly */
  endWithCrash?: boolean;
}

const isDrumFootMidi = (midi: number): boolean =>
  midi === 35 || midi === 36 || midi === 44;

// Helper to build standard 8th-note rock bar
const BASIC_ROCK_BAR: DrumStepHit[] = [
  // Hi-Hat on every 8th note (steps 0, 2, 4, 6, 8, 10, 12, 14)
  ...[0, 2, 4, 6, 8, 10, 12, 14].map((step) => ({
    step,
    midi: DRUM_MIDI.HI_HAT_CLOSED,
    velocity: step % 4 === 0 ? 0.85 : 0.68,
    stick: 'R' as const,
  })),
  // Kick on 1 & 3
  { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
  { step: 8, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
  // Snare on 2 & 4
  { step: 4, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
  { step: 12, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
];

const TOM_WALKDOWN_BAR: DrumStepHit[] = [
  // 4x 16th notes on Snare -> High Tom -> Low Tom -> Floor Tom
  { step: 0, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'R', accent: true },
  { step: 1, midi: DRUM_MIDI.SNARE, velocity: 0.78, stick: 'L' },
  { step: 2, midi: DRUM_MIDI.SNARE, velocity: 0.82, stick: 'R' },
  { step: 3, midi: DRUM_MIDI.SNARE, velocity: 0.78, stick: 'L' },
  { step: 4, midi: DRUM_MIDI.HIGH_TOM, velocity: 0.92, stick: 'R', accent: true },
  { step: 5, midi: DRUM_MIDI.HIGH_TOM, velocity: 0.78, stick: 'L' },
  { step: 6, midi: DRUM_MIDI.HIGH_TOM, velocity: 0.82, stick: 'R' },
  { step: 7, midi: DRUM_MIDI.HIGH_TOM, velocity: 0.78, stick: 'L' },
  { step: 8, midi: DRUM_MIDI.LOW_TOM, velocity: 0.92, stick: 'R', accent: true },
  { step: 9, midi: DRUM_MIDI.LOW_TOM, velocity: 0.78, stick: 'L' },
  { step: 10, midi: DRUM_MIDI.LOW_TOM, velocity: 0.82, stick: 'R' },
  { step: 11, midi: DRUM_MIDI.LOW_TOM, velocity: 0.78, stick: 'L' },
  { step: 12, midi: DRUM_MIDI.FLOOR_TOM, velocity: 0.95, stick: 'R', accent: true },
  { step: 13, midi: DRUM_MIDI.FLOOR_TOM, velocity: 0.82, stick: 'L' },
  { step: 14, midi: DRUM_MIDI.FLOOR_TOM, velocity: 0.88, stick: 'R' },
  { step: 15, midi: DRUM_MIDI.FLOOR_TOM, velocity: 0.85, stick: 'L' },
];

export const DRUM_LEARN_LESSONS: Record<string, DrumLearnLesson> = {
  // === RUDIMENTS ===
  single_stroke_roll: {
    id: 'single_stroke_roll',
    category: 'rudiment',
    difficulty: 'Beginner',
    title: {
      en: 'Single Stroke Roll',
      id: 'Single Stroke Roll',
      es: 'Redoble de Golpe Simple',
    },
    subtitle: {
      en: 'R L R L — Even Alternating Control',
      id: 'R L R L — Kontrol Bergantian yang Rata',
      es: 'R L R L — Control Alternado Uniforme',
    },
    description: {
      en: 'The #1 foundational drum rudiment. Alternate right and left strokes evenly on the snare drum with matching volume and relaxed rebound.',
      id: 'Rudimen paling dasar untuk semua drummer. Pukul snare secara bergantian kanan-kiri dengan volume seragam dan pantulan stik yang rileks.',
      es: 'El rudimento fundamental #1. Alterna golpes derechos e izquierdos en la caja con volumen parejo y rebote relajado.',
    },
    tip: {
      en: 'Keep both sticks rising to the same height. Accent beat 1 slightly so you never lose track of the pulse.',
      id: 'Jaga tinggi ayunan stik kanan dan kiri agar sama. Beri aksen tipis di ketukan 1 supaya tempo tidak lari.',
      es: 'Mantén ambas baquetas a la misma altura. Acentúa ligeramente el tiempo 1 para no perder el pulso.',
    },
    defaultBpm: 90,
    defaultBars: 4,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    sticking: ['R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L', 'R', 'L'],
    bars: [
      Array.from({ length: 16 }, (_, step) => ({
        step,
        midi: DRUM_MIDI.SNARE,
        velocity: step % 4 === 0 ? 0.92 : 0.72,
        stick: step % 2 === 0 ? 'R' : 'L',
        accent: step % 4 === 0,
      })),
    ],
  },

  double_stroke_roll: {
    id: 'double_stroke_roll',
    category: 'rudiment',
    difficulty: 'Beginner',
    title: {
      en: 'Double Stroke Roll',
      id: 'Double Stroke Roll',
      es: 'Redoble de Golpe Doble',
    },
    subtitle: {
      en: 'R R L L — Rebound & Finger Control',
      id: 'R R L L — Kontrol Pantulan & Jari',
      es: 'R R L L — Rebote y Control de Dedos',
    },
    description: {
      en: 'Two consecutive strokes per hand (RR LL). Use your wrist for the first hit and let your fingers catch and snap the rebound for the second hit.',
      id: 'Dua pukulan berurutan per tangan (RR LL). Gunakan pergelangan untuk pukulan pertama dan jari untuk menangkap pantulan pada pukulan kedua.',
      es: 'Dos golpes consecutivos por mano (RR LL). Usa la muñeca en el primer golpe y los dedos para controlar el rebote en el segundo.',
    },
    tip: {
      en: 'Make sure the second note of each pair is just as clear as the first — avoid letting it sound weak or rushed.',
      id: 'Pastikan pukulan kedua tiap tangan terdengar sama tegasnya dengan pukulan pertama, jangan terlalu lemah atau terburu-buru.',
      es: 'Asegúrate de que el segundo golpe de cada par suene tan claro como el primero.',
    },
    defaultBpm: 85,
    defaultBars: 4,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    sticking: ['R', 'R', 'L', 'L', 'R', 'R', 'L', 'L', 'R', 'R', 'L', 'L', 'R', 'R', 'L', 'L'],
    bars: [
      Array.from({ length: 16 }, (_, step) => ({
        step,
        midi: DRUM_MIDI.SNARE,
        velocity: step % 4 === 0 ? 0.9 : 0.75,
        stick: Math.floor(step / 2) % 2 === 0 ? 'R' : 'L',
        accent: step % 4 === 0,
      })),
    ],
  },

  single_paradiddle: {
    id: 'single_paradiddle',
    category: 'rudiment',
    difficulty: 'Intermediate',
    title: {
      en: 'Single Paradiddle',
      id: 'Single Paradiddle',
      es: 'Paradiddle Simple',
    },
    subtitle: {
      en: 'R L R R  L R L L — Groove & Fill Secret Weapon',
      id: 'R L R R  L R L L — Senjata Rahasia Groove & Fill',
      es: 'R L R R  L R L L — Clave para Grooves y Fills',
    },
    description: {
      en: 'Combines singles and doubles so the lead hand naturally switches every beat. Here the accented lead hits move to Hi-Hat while ghosted notes stay on Snare.',
      id: 'Menggabungkan single dan double stroke sehingga tangan pemimpin otomatis bergantian tiap ketukan. Di latihan ini aksen diarahkan ke Hi-Hat dan sisa not di Snare.',
      es: 'Combina golpes simples y dobles cambiando de mano líder en cada pulso. Los acentos van al Hi-Hat y el resto a la Caja.',
    },
    tip: {
      en: 'Count "PA-ra-did-dle" on every beat. Accent the first note of each group of four cleanly.',
      id: 'Hitung "PA-ra-did-dle" di setiap ketukan. Beri aksen jelas pada not pertama di tiap kelompok empat.',
      es: 'Cuenta "PA-ra-did-dle" en cada pulso, acentuando con claridad la primera nota de cada grupo.',
    },
    defaultBpm: 88,
    defaultBars: 4,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    sticking: ['R', 'L', 'R', 'R', 'L', 'R', 'L', 'L', 'R', 'L', 'R', 'R', 'L', 'R', 'L', 'L'],
    bars: [
      [
        { step: 0, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.95, stick: 'R', accent: true },
        { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.9, stick: 'RF' },
        { step: 1, midi: DRUM_MIDI.SNARE, velocity: 0.45, stick: 'L', ghost: true },
        { step: 2, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.62, stick: 'R' },
        { step: 3, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.58, stick: 'R' },

        { step: 4, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
        { step: 5, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.55, stick: 'R' },
        { step: 6, midi: DRUM_MIDI.SNARE, velocity: 0.42, stick: 'L', ghost: true },
        { step: 7, midi: DRUM_MIDI.SNARE, velocity: 0.42, stick: 'L', ghost: true },

        { step: 8, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.95, stick: 'R', accent: true },
        { step: 8, midi: DRUM_MIDI.KICK, velocity: 0.9, stick: 'RF' },
        { step: 9, midi: DRUM_MIDI.SNARE, velocity: 0.45, stick: 'L', ghost: true },
        { step: 10, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.62, stick: 'R' },
        { step: 11, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.58, stick: 'R' },

        { step: 12, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
        { step: 13, midi: DRUM_MIDI.HI_HAT_CLOSED, velocity: 0.55, stick: 'R' },
        { step: 14, midi: DRUM_MIDI.SNARE, velocity: 0.42, stick: 'L', ghost: true },
        { step: 15, midi: DRUM_MIDI.SNARE, velocity: 0.42, stick: 'L', ghost: true },
      ],
    ],
  },

  // === CORE GROOVES ===
  basic_rock_beat: {
    id: 'basic_rock_beat',
    category: 'groove',
    difficulty: 'Beginner',
    title: {
      en: '8th-Note Basic Rock Beat',
      id: 'Basic Rock Beat (Not 1/8)',
      es: 'Ritmo Básico de Rock (Corcheas)',
    },
    subtitle: {
      en: 'The "Money Beat" — Used in Thousands of Songs',
      id: 'Pola "Money Beat" — Dipakai di Ribuan Lagu Pop & Rock',
      es: 'El "Money Beat" — Presente en Miles de Canciones',
    },
    description: {
      en: 'Steady 8th notes on the Closed Hi-Hat, Kick on beats 1 and 3, and a strong Snare backbeat on beats 2 and 4. Master this lock before anything else.',
      id: 'Hi-Hat stabil di tiap not 1/8 (1 & 2 & 3 & 4 &), Kick di ketukan 1 dan 3, serta Snare tegas di ketukan 2 dan 4. Wajib lancar sebelum naik level.',
      es: 'Corcheas constantes en Hi-Hat cerrado, Bombo en tiempos 1 y 3, y Caja firme en tiempos 2 y 4.',
    },
    tip: {
      en: 'Make sure the Hi-Hat lands at the exact same millisecond as the Kick (beats 1 & 3) and Snare (beats 2 & 4) — zero flamming.',
      id: 'Pastikan pukulan Hi-Hat jatuh tepat bersamaan dengan Kick (ketukan 1 & 3) dan Snare (ketukan 2 & 4) tanpa meleset.',
      es: 'Asegúrate de que el Hi-Hat caiga exactamente al unísono con el Bombo y la Caja.',
    },
    defaultBpm: 95,
    defaultBars: 8,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    bars: [BASIC_ROCK_BAR],
    endWithCrash: true,
  },

  four_on_the_floor: {
    id: 'four_on_the_floor',
    category: 'groove',
    difficulty: 'Beginner',
    title: {
      en: 'Four-on-the-Floor Pop / Disco',
      id: 'Four-on-the-Floor Pop / Disco',
      es: 'Four-on-the-Floor Pop / Disco',
    },
    subtitle: {
      en: 'Driving Quarter-Note Kick + Open Hi-Hat Lift',
      id: 'Kick di Semua Ketukan + Aksen Open Hi-Hat',
      es: 'Bombo en Negras + Acento de Hi-Hat Abierto',
    },
    description: {
      en: 'Kick drum drives every quarter-note beat (1-2-3-4) while Snare snaps on 2 and 4, finished with an Open Hi-Hat lift on the "&" of beat 4.',
      id: 'Kick memukul stabil di setiap ketukan 1-2-3-4, Snare tetap di 2 & 4, ditambah bukaan Open Hi-Hat di "&" ketukan 4 biar makin groovy.',
      es: 'El bombo marca los cuatro tiempos (1-2-3-4), la caja golpea en 2 y 4, con apertura de Hi-Hat en el "&" del 4.',
    },
    tip: {
      en: 'Close the Hi-Hat sharply on beat 1 of the next bar right after the Open Hi-Hat on the "&" of 4.',
      id: 'Tutup kembali Hi-Hat dengan rapi tepat di ketukan 1 bar berikutnya setelah Open Hi-Hat.',
      es: 'Cierra el Hi-Hat con precisión en el tiempo 1 del siguiente compás tras la apertura.',
    },
    defaultBpm: 112,
    defaultBars: 8,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    bars: [
      [
        ...[0, 2, 4, 6, 8, 10, 12].map((step) => ({
          step,
          midi: DRUM_MIDI.HI_HAT_CLOSED,
          velocity: step % 4 === 0 ? 0.82 : 0.65,
          stick: 'R' as const,
        })),
        { step: 14, midi: DRUM_MIDI.HI_HAT_OPEN, velocity: 0.88, stick: 'R', accent: true },
        { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
        { step: 4, midi: DRUM_MIDI.KICK, velocity: 0.9, stick: 'RF' },
        { step: 8, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
        { step: 12, midi: DRUM_MIDI.KICK, velocity: 0.9, stick: 'RF' },
        { step: 4, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
        { step: 12, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
      ],
    ],
    endWithCrash: true,
  },

  syncopated_rock: {
    id: 'syncopated_rock',
    category: 'groove',
    difficulty: 'Intermediate',
    title: {
      en: 'Syncopated Double-Kick Rock',
      id: 'Syncopated Rock (Double Kick)',
      es: 'Rock Sincopado con Doble Bombo',
    },
    subtitle: {
      en: 'Classic Anthem Groove — Kick on 1, 3 & "3-and"',
      id: 'Groove Rock Klasik — Kick di 1, 3, dan "&" Ketukan 3',
      es: 'Groove Clásico — Bombo en 1, 3 y "&" del 3',
    },
    description: {
      en: 'Adds an energetic off-beat Kick on the "&" of beat 3 (and "&" of beat 1 on bar 2) while keeping rock-solid 8th-note Hi-Hat and Snare backbeats.',
      id: 'Menambahkan aksen Kick ganda di ketukan 3 & "&" (plus variasi di bar 2) sambil mempertahankan Hi-Hat 1/8 dan Snare yang kokoh.',
      es: 'Agrega un bombo sincopado en el "&" del tiempo 3 manteniendo corcheas sólidas en Hi-Hat y caja en 2 y 4.',
    },
    tip: {
      en: 'Keep your right hand completely steady on the Hi-Hat — do not let your hand flinch when the foot plays two Kicks in a row.',
      id: 'Jaga tangan kanan tetap stabil di Hi-Hat, jangan ikut tegang saat kaki menekan Kick dua kali beruntun.',
      es: 'Mantén la mano derecha relajada y constante al ejecutar el doble bombo.',
    },
    defaultBpm: 105,
    defaultBars: 8,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    bars: [
      [
        ...[0, 2, 4, 6, 8, 10, 12, 14].map((step) => ({
          step,
          midi: DRUM_MIDI.HI_HAT_CLOSED,
          velocity: step % 4 === 0 ? 0.85 : 0.68,
          stick: 'R' as const,
        })),
        { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
        { step: 8, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
        { step: 10, midi: DRUM_MIDI.KICK, velocity: 0.9, stick: 'RF' },
        { step: 4, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
        { step: 12, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
      ],
      [
        ...[0, 2, 4, 6, 8, 10, 12, 14].map((step) => ({
          step,
          midi: DRUM_MIDI.HI_HAT_CLOSED,
          velocity: step % 4 === 0 ? 0.85 : 0.68,
          stick: 'R' as const,
        })),
        { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
        { step: 6, midi: DRUM_MIDI.KICK, velocity: 0.88, stick: 'RF' },
        { step: 8, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
        { step: 10, midi: DRUM_MIDI.KICK, velocity: 0.9, stick: 'RF' },
        { step: 4, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
        { step: 12, midi: DRUM_MIDI.SNARE, velocity: 0.95, stick: 'L', accent: true },
      ],
    ],
    endWithCrash: true,
  },

  funk_groove_16th: {
    id: 'funk_groove_16th',
    category: 'groove',
    difficulty: 'Advanced',
    title: {
      en: '16th-Note Funk with Ghost Notes',
      id: 'Funk Not 1/16 + Ghost Notes',
      es: 'Funk en Semicorcheas con Notas Fantasma',
    },
    subtitle: {
      en: 'Syncopated Kick + Dynamic Snare Contrast',
      id: 'Kick Sinkopasi + Kontras Dinamika Snare',
      es: 'Bombo Sincopado + Contraste Dinámico en Caja',
    },
    description: {
      en: 'A pocket funk groove combining syncopated 16th-note Kicks with ultra-soft Snare ghost notes tucked between loud 2 & 4 backbeats.',
      id: 'Groove funk yang nge-pocket: menggabungkan Kick not 1/16 yang sinkopatif dengan ghost note Snare tipis di antara backbeat 2 & 4.',
      es: 'Un groove funk con bombos sincopados y notas fantasma suaves entre los acentos fuertes de 2 y 4.',
    },
    tip: {
      en: 'The secret to funk is dynamic contrast: keep ghost notes whisper-quiet (~1 inch stick height) so beats 2 and 4 explode.',
      id: 'Kunci groove funk adalah dinamika: mainkan ghost note pelan saja agar backbeat ketukan 2 & 4 terasa nendang.',
      es: 'El secreto del funk es el contraste: toca las notas fantasma muy suaves para que los tiempos 2 y 4 resalten.',
    },
    defaultBpm: 86,
    defaultBars: 8,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    bars: [
      [
        ...[0, 2, 4, 6, 8, 10, 12, 14].map((step) => ({
          step,
          midi: DRUM_MIDI.HI_HAT_CLOSED,
          velocity: step % 4 === 0 ? 0.84 : 0.62,
          stick: 'R' as const,
        })),
        { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.95, stick: 'RF' },
        { step: 3, midi: DRUM_MIDI.KICK, velocity: 0.86, stick: 'RF' },
        { step: 10, midi: DRUM_MIDI.KICK, velocity: 0.92, stick: 'RF' },
        { step: 4, midi: DRUM_MIDI.SNARE, velocity: 0.96, stick: 'L', accent: true },
        { step: 7, midi: DRUM_MIDI.SNARE, velocity: 0.36, stick: 'L', ghost: true },
        { step: 9, midi: DRUM_MIDI.SNARE, velocity: 0.36, stick: 'L', ghost: true },
        { step: 12, midi: DRUM_MIDI.SNARE, velocity: 0.96, stick: 'L', accent: true },
        { step: 15, midi: DRUM_MIDI.SNARE, velocity: 0.36, stick: 'L', ghost: true },
      ],
    ],
  },

  jazz_ride_swing: {
    id: 'jazz_ride_swing',
    category: 'groove',
    difficulty: 'Intermediate',
    title: {
      en: 'Jazz Ride Swing ("Spang-a-Lang")',
      id: 'Jazz Ride Swing ("Spang-a-Lang")',
      es: 'Swing de Jazz en Ride ("Spang-a-Lang")',
    },
    subtitle: {
      en: 'Triplet Swing Ride + Hi-Hat Pedal on 2 & 4',
      id: 'Pola Triplet Ride + Pedal Hi-Hat di 2 & 4',
      es: 'Ride en Tresillos + Pedal de Hi-Hat en 2 y 4',
    },
    description: {
      en: 'The heartbeat of jazz drumming. Play the iconic triplet swing pattern on the Ride cymbal while snapping the Hi-Hat foot cleanly on beats 2 and 4.',
      id: 'Jantung dari permainan drum jazz. Mainkan pola triplet swing pada Ride cymbal sambil menginjak pedal Hi-Hat di ketukan 2 dan 4.',
      es: 'El corazón de la batería de jazz: patrón de tresillos en el Ride con el pedal de Hi-Hat marcando 2 y 4.',
    },
    tip: {
      en: 'Hear the Ride phrase as "walk-the-dog, walk-the-dog" and lock your left foot hi-hat chick firmly on beats 2 & 4.',
      id: 'Rasakan ayunan triplet pada Ride ("ting, ting-ta-ting") dan kunci injakan pedal Hi-Hat di ketukan 2 & 4.',
      es: 'Siente el fraseo de tresillos en el Ride y bloquea el pie izquierdo en los tiempos 2 y 4.',
    },
    defaultBpm: 110,
    defaultBars: 8,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 12, // 4 beats * 3 triplet subdivisions
    bars: [
      [
        // Ride: 1, 2, 2-let, 3, 4, 4-let -> steps 0, 3, 5, 6, 9, 11
        { step: 0, midi: DRUM_MIDI.RIDE, velocity: 0.88, stick: 'R', accent: true },
        { step: 3, midi: DRUM_MIDI.RIDE, velocity: 0.85, stick: 'R' },
        { step: 5, midi: DRUM_MIDI.RIDE, velocity: 0.72, stick: 'R' },
        { step: 6, midi: DRUM_MIDI.RIDE, velocity: 0.88, stick: 'R', accent: true },
        { step: 9, midi: DRUM_MIDI.RIDE, velocity: 0.85, stick: 'R' },
        { step: 11, midi: DRUM_MIDI.RIDE, velocity: 0.72, stick: 'R' },
        // Hi-Hat Foot on beats 2 & 4 (steps 3 & 9)
        { step: 3, midi: DRUM_MIDI.HI_HAT_FOOT, velocity: 0.82, stick: 'LF', accent: true },
        { step: 9, midi: DRUM_MIDI.HI_HAT_FOOT, velocity: 0.82, stick: 'LF', accent: true },
        // Light comping Kick on 1 and Snare on 3-let
        { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.62, stick: 'RF' },
        { step: 8, midi: DRUM_MIDI.SNARE, velocity: 0.52, stick: 'L', ghost: true },
      ],
    ],
  },

  // === FILLS & TRANSITIONS ===
  tom_walkdown_fill: {
    id: 'tom_walkdown_fill',
    category: 'fill',
    difficulty: 'Beginner',
    title: {
      en: 'Classic 1-Bar Tom Walkdown Fill',
      id: 'Fill 1-Bar Tom Walkdown Klasik',
      es: 'Fill Clásico Descendente por Toms (1 Compás)',
    },
    subtitle: {
      en: 'Snare → High Tom → Low Tom → Floor Tom → Crash!',
      id: 'Snare → High Tom → Low Tom → Floor Tom → Crash!',
      es: 'Caja → Tom Agudo → Tom Bajo → Tom de Piso → ¡Crash!',
    },
    description: {
      en: 'The most recognizable rock fill ever played: four 16th notes on each drum moving down the kit, resolving powerfully with Crash + Kick on beat 1.',
      id: 'Fill rock paling ikonik sepanjang masa: empat not 1/16 di tiap drum turun dari Snare ke Floor Tom, lalu ditutup Crash + Kick di ketukan 1.',
      es: 'El fill de rock más icónico: cuatro semicorcheas en cada tambor bajando por el kit hasta resolver en Crash + Bombo.',
    },
    tip: {
      en: 'Lead every drum transition with your right hand (R L R L) so your arms never cross awkwardly between toms.',
      id: 'Awali perpindahan ke tiap tom dengan tangan kanan (R L R L) agar stik tidak saling bertabrakan.',
      es: 'Inicia cada cambio de tom con la mano derecha (R L R L) para evitar que se crucen los brazos.',
    },
    defaultBpm: 92,
    defaultBars: 4,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    bars: [TOM_WALKDOWN_BAR],
    endWithCrash: true,
  },

  rock_beat_plus_fill: {
    id: 'rock_beat_plus_fill',
    category: 'fill',
    difficulty: 'Intermediate',
    title: {
      en: '3-Bar Rock Groove + 1-Bar Fill',
      id: '3 Bar Rock Groove + 1 Bar Fill',
      es: '3 Compases de Groove Rock + 1 Compás de Fill',
    },
    subtitle: {
      en: 'Real Song Phrasing & Seamless Beat-1 Recovery',
      id: 'Struktur Lagu Nyata & Transisi Mulus ke Ketukan 1',
      es: 'Fraseo Real de Canción y Regreso al Tiempo 1',
    },
    description: {
      en: 'Practice what drummers actually do on stage: lock 3 solid bars of Basic Rock Beat, launch into a 1-bar Tom Walkdown Fill on bar 4, and land on Crash + Kick.',
      id: 'Latih pola panggung sungguhan: tahan 3 bar Basic Rock Beat yang solid, masuk ke 1 bar Tom Walkdown Fill di bar ke-4, dan mendarat di Crash + Kick.',
      es: 'Practica la estructura real: 3 compases firmes de Rock, 1 compás de Fill por toms y aterrizaje en Crash + Bombo.',
    },
    tip: {
      en: 'Do not speed up when entering bar 4! Keep counting "1 e & a 2 e & a..." evenly through the transition.',
      id: 'Jangan ngebut saat masuk ke bar 4! Tetap hitung "1 e & a 2 e & a..." dengan tempo konsisten.',
      es: 'No aceleres al entrar al compás 4; mantén la cuenta de semicorcheas constante.',
    },
    defaultBpm: 96,
    defaultBars: 8,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    bars: [
      BASIC_ROCK_BAR.map((hit, i) =>
        i === 0 ? { ...hit, midi: DRUM_MIDI.CRASH, velocity: 0.95, accent: true } : hit,
      ),
      BASIC_ROCK_BAR,
      BASIC_ROCK_BAR,
      TOM_WALKDOWN_BAR,
    ],
    endWithCrash: true,
  },

  // === COORDINATION ===
  hihat_foot_ostinato: {
    id: 'hihat_foot_ostinato',
    category: 'coordination',
    difficulty: 'Intermediate',
    title: {
      en: '4-Way Limb Independence Drill',
      id: 'Latihan Koordinasi 4 Anggota Tubuh',
      es: 'Independencia de 4 Extremidades',
    },
    subtitle: {
      en: 'Ride Pulse + Hi-Hat Foot + Alternating Kick & Snare',
      id: 'Ride Stabil + Pedal Hi-Hat + Pola Kick & Snare',
      es: 'Pulso en Ride + Pedal Hi-Hat + Bombo y Caja',
    },
    description: {
      en: 'Builds true 4-limb independence: Ride plays steady 8th notes, left foot keeps quarter-note time on Hi-Hat Pedal, while Kick and Snare trade phrases.',
      id: 'Melatih kemandirian 4 anggota tubuh: tangan kanan menjaga Ride 1/8, kaki kiri menjaga tempo pedal Hi-Hat, sementara Kick dan Snare bergantian.',
      es: 'Desarrolla independencia total: Ride en corcheas, pie izquierdo en pedal de Hi-Hat, y conversación entre Bombo y Caja.',
    },
    tip: {
      en: 'Start slow (70–80 BPM). Lock your Ride hand and Hi-Hat foot together first, then layer Kick and Snare.',
      id: 'Mulai pelan di 70–80 BPM. Kunci dulu sinkronisasi Ride dan pedal Hi-Hat, baru masukkan Kick dan Snare.',
      es: 'Empieza lento (70–80 BPM), bloqueando Ride y pie izquierdo antes de sumar Bombo y Caja.',
    },
    defaultBpm: 84,
    defaultBars: 8,
    timeSignature: { numerator: 4, denominator: 4 },
    stepsPerBar: 16,
    bars: [
      [
        ...[0, 2, 4, 6, 8, 10, 12, 14].map((step) => ({
          step,
          midi: DRUM_MIDI.RIDE,
          velocity: step % 4 === 0 ? 0.85 : 0.65,
          stick: 'R' as const,
        })),
        ...[0, 4, 8, 12].map((step) => ({
          step,
          midi: DRUM_MIDI.HI_HAT_FOOT,
          velocity: 0.72,
          stick: 'LF' as const,
        })),
        { step: 0, midi: DRUM_MIDI.KICK, velocity: 0.92, stick: 'RF' },
        { step: 4, midi: DRUM_MIDI.SNARE, velocity: 0.92, stick: 'L', accent: true },
        { step: 6, midi: DRUM_MIDI.KICK, velocity: 0.85, stick: 'RF' },
        { step: 10, midi: DRUM_MIDI.KICK, velocity: 0.88, stick: 'RF' },
        { step: 12, midi: DRUM_MIDI.SNARE, velocity: 0.92, stick: 'L', accent: true },
      ],
    ],
    endWithCrash: true,
  },
};

export const DRUM_LESSON_LIST: DrumLearnLesson[] = Object.values(DRUM_LEARN_LESSONS);

export interface GeneratedDrumExercise {
  lesson: DrumLearnLesson;
  notes: MidiNotePlaybackItem[];
  barLinesMs: number[];
  initialTempoBpm: number;
  timeSignature: { numerator: number; denominator: number };
}

export function generateDrumExercise(
  lessonId: string,
  bpmOverride?: number,
  barsOverride?: number,
  startOffsetMs = 0,
): GeneratedDrumExercise {
  const lesson = DRUM_LEARN_LESSONS[lessonId] || DRUM_LEARN_LESSONS.basic_rock_beat;
  const bpm = Math.max(45, Math.min(200, Math.round(bpmOverride ?? lesson.defaultBpm)));
  const totalBars = Math.max(1, Math.min(32, Math.round(barsOverride ?? lesson.defaultBars)));

  const quarterMs = 60000 / bpm;
  const beatsPerBar = lesson.timeSignature.numerator * (4 / lesson.timeSignature.denominator);
  const barDurationMs = quarterMs * beatsPerBar;
  const stepDurationMs = barDurationMs / lesson.stepsPerBar;
  const hitDurationMs = Math.max(85, Math.min(220, Math.round(stepDurationMs * 0.75)));

  const notes: MidiNotePlaybackItem[] = [];
  const barLinesMs: number[] = [];

  for (let barIdx = 0; barIdx < totalBars; barIdx++) {
    const barStartMs = startOffsetMs + barIdx * barDurationMs;
    barLinesMs.push(Math.round(barStartMs));

    const barPattern = lesson.bars[barIdx % lesson.bars.length];
    for (let hitIdx = 0; hitIdx < barPattern.length; hitIdx++) {
      const hit = barPattern[hitIdx];
      const timeMs = Math.round(barStartMs + hit.step * stepDurationMs);
      const piece = DRUM_PIECE_META[hit.midi];
      notes.push({
        noteId: `drum-learn-${lesson.id}-b${barIdx}-s${hit.step}-m${hit.midi}-${hitIdx}`,
        midi: hit.midi,
        name: piece ? piece.short : `D${hit.midi}`,
        pitchClass: piece ? piece.short : 'DR',
        timeMs,
        durationMs: hitDurationMs,
        velocity: hit.velocity ?? 0.85,
        trackIndex: 9,
        hand: isDrumFootMidi(hit.midi) ? 'left' : 'right',
      });
    }
  }

  // Final barline + optional resolving Crash + Kick on beat 1 after the last bar
  const endBarStartMs = Math.round(startOffsetMs + totalBars * barDurationMs);
  barLinesMs.push(endBarStartMs);

  if (lesson.endWithCrash) {
    notes.push(
      {
        noteId: `drum-learn-${lesson.id}-end-crash`,
        midi: DRUM_MIDI.CRASH,
        name: 'CR',
        pitchClass: 'CR',
        timeMs: endBarStartMs,
        durationMs: Math.round(quarterMs),
        velocity: 0.96,
        trackIndex: 9,
        hand: 'right',
      },
      {
        noteId: `drum-learn-${lesson.id}-end-kick`,
        midi: DRUM_MIDI.KICK,
        name: 'BD',
        pitchClass: 'BD',
        timeMs: endBarStartMs,
        durationMs: Math.round(quarterMs),
        velocity: 0.96,
        trackIndex: 9,
        hand: 'left',
      },
    );
    barLinesMs.push(Math.round(endBarStartMs + barDurationMs));
  }

  notes.sort((a, b) => a.timeMs - b.timeMs || a.midi - b.midi);

  return {
    lesson,
    notes,
    barLinesMs,
    initialTempoBpm: bpm,
    timeSignature: lesson.timeSignature,
  };
}
