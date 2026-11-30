// Physical keyboard layout shared by the hand assignment, the fingering engine and the
// 3D hand planner. Units are centimetres-ish: an octave is 16.5, a white key 16.5 / 7
// (about 2.36 cm, a real key's width). Black keys sit halfway between their white
// neighbours. The hands care how far a key is, not what interval it makes: E-F is as
// wide as C-D.

export const OCTAVE_WIDTH = 16.5;
export const WHITE_WIDTH = OCTAVE_WIDTH / 7;

const POSITION = [0.5, 1, 1.5, 2, 2.5, 3.5, 4, 4.5, 5, 5.5, 6, 6.5];
const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];

/** Centre of a key (same formula as components/handScene.keyX). */
export const keyX = (midi: number): number => OCTAVE_WIDTH * (Math.floor(midi / 12) - 1) + POSITION[((midi % 12) + 12) % 12] * WHITE_WIDTH;

export const isBlack = (midi: number): boolean => BLACK[((midi % 12) + 12) % 12];

/** Centre of a key in white-key widths. */
export const keyW = (midi: number): number => keyX(midi) / WHITE_WIDTH;
