import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { MidiNotePlaybackItem, KeyPosition, FingeringPreferences, HandPose } from '../types';
import { PIANO_KEYS_CONFIG } from '../constants';
import { keyX, keyboardMapper } from './handScene';
import { planMotion, sampleHand } from '../handMotion';
import { WHITE_WIDTH } from '../keyGeometry';

interface Props {
  notes: MidiNotePlaybackItem[];
  poses: HandPose[];
  timeMs: number;
  handSize?: FingeringPreferences['handSize'];
  leftHandColor: string;
  rightHandColor: string;
  preview?: boolean;
  overlay?: {
    keyPositions: KeyPosition[];
    width: number;
    whiteKeyHeight: number;
    blackKeyHeight: number;
  };
}

type Side = 'left' | 'right';

/** One hand at one moment, in screen pixels (x grows toward the little finger in local space). */
interface HandState {
  palm: number;
  rel: number[];
  tipY: number[];
  down: boolean[];
  /** 0..1: how close each finger is to striking its next key (it travels there ahead of time). */
  near: number[];
  /** 0..1: how much each fingertip is over a key (on it, leaving it, arriving) rather than resting */
  onKey: number[];
  /** fingertip height above the key top in key widths; while on its key, minus the press (0..1) */
  height: number[];
  black: boolean[];
  /** planned rise of the whole hand (pixels): rest when idle, arcs over leaps, giving under strikes */
  handLift: number;
  /** radians, + = fingers lean toward the little finger (forearm toward its shoulder, thumb passages) */
  turn: number;
  /** 0..1: a free thumb tucks in under the palm while the other hand is close */
  tuck: number;
  lift: number;
}

const BLACK_KEYS = [1, 3, 6, 8, 10];
const isBlackKey = (midi: number) => BLACK_KEYS.includes(midi % 12);

// ---------------------------------------------------------------------------------------------
// Anatomy (all lengths in "white key widths", 1 key ~ 2.35 cm, proportioned to a real human hand)
// ---------------------------------------------------------------------------------------------
const FINGER_TOTAL = [3.50, 3.82, 3.55, 2.92]; // index, middle, ring, pinky (natural pianist reach)
const FINGER_SPLIT = [0.46, 0.30, 0.24];       // proximal, middle, distal phalanx ratios
const FINGER_R = [0.33, 0.34, 0.32, 0.27];     // natural tapered human finger radii
const KNUCKLE_X = [-1.26, -0.42, 0.42, 1.22];  // MCP knuckles seated inside broad sculpted palm
const KNUCKLE_Y = [1.24, 1.38, 1.30, 1.08];    // natural curved knuckle arch (middle highest, pinky lowest)
const FAN_X = [-0.40, 0.0, 0.38, 0.78];

const THUMB_BASE = new THREE.Vector3(-0.98, -0.60, -0.02); // CMC root anchored deep inside radial palm
const THUMB_ROOT = THUMB_BASE;
const THUMB_LEN = [1.45, 1.05, 0.85];          // metacarpal + proximal + distal thumb phalanges
const THUMB_R = [0.52, 0.35, 0.29, 0.24];

const PALM_TO_REST_TIP = 4.05; // realistic palm-to-tip distance
const HAND_HOVER = 1.92;       // natural arched piano hand height
const LEFT_HAND_EXTRA_LIFT = 0.35;
const BASE_WIDTH_SCALE = 1.08;
const MAX_HAND_SPAN_KEYS = 10;
const HAND_SCALE = 1.18;

// Relaxed five-finger position: where each fingertip rests relative to the palm centre,
// in white-key widths (thumb .. little finger). One key per finger, like C-D-E-F-G.
const NATURAL_OFFSET = [-3.0, -1.15, 0, 1.15, 2.2];
/** Preview: each hand plays up and down a five-finger position (C-G), one finger at a time. */
const DEMO_LENGTH_S = 30;
const DEMO_NOTES: MidiNotePlaybackItem[] = (() => {
  const out: MidiNotePlaybackItem[] = [];
  const order = [1, 2, 3, 4, 5, 4, 3, 2];
  for (let k = 0; k * 0.75 < DEMO_LENGTH_S + 2; k++) {
    const f = order[k % order.length] as 1 | 2 | 3 | 4 | 5;
    for (const hand of ['left', 'right'] as const) {
      const midi = hand === 'right' ? [60, 62, 64, 65, 67][f - 1] : [55, 53, 52, 50, 48][f - 1];
      out.push({ noteId: `demo-${hand}-${k}`, midi, timeMs: k * 750, durationMs: 600, name: '', pitchClass: '', velocity: 0.7, hand, originalTrackSourceInfo: 'demo', finger: f });
    }
  }
  return out;
})();

// // Skin and shadow textures
// ---------------------------------------------------------------------------------------------
function makeBumpTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 128);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 150 + Math.random() * 70;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function makeShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10,16,30,0.75)');
  grad.addColorStop(1, 'rgba(10,16,30,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// ---------------------------------------------------------------------------------------------
// Skeleton solver: 3-bone FABRIK with dynamic stretch so fingers 100% reach target keys
// ---------------------------------------------------------------------------------------------
// Joint follow-through: the knuckle leads, PIP / DIP / tip trail a few milliseconds behind, then
// bone lengths are restored. Joints visibly flex instead of the finger moving as one stiff rod.
// ---------------------------------------------------------------------------------------------
const JOINT_TAU_MS = [0, 30, 44, 58];
function followThrough(sm: THREE.Vector3[], pts: THREE.Vector3[], lens: number[], dt: number) {
  if (sm.length === 0) {
    for (let i = 0; i < 4; i++) sm.push(pts[i].clone());
    return;
  }
  sm[0].copy(pts[0]);
  for (let i = 1; i < 4; i++) {
    const a = 1 - Math.exp(-dt / JOINT_TAU_MS[i]);
    sm[i].lerp(pts[i], a);
    // keep every bone at its real length, measured from the (already placed) previous joint
    const dx = sm[i].x - sm[i - 1].x, dy = sm[i].y - sm[i - 1].y, dz = sm[i].z - sm[i - 1].z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const L = lens[i - 1]; // rigid bone: always its real length
    if (d > 1e-5) sm[i].set(sm[i - 1].x + (dx / d) * L, sm[i - 1].y + (dy / d) * L, sm[i - 1].z + (dz / d) * L);
  }
  for (let i = 0; i < 4; i++) pts[i].copy(sm[i]);
}

// ---------------------------------------------------------------------------------------------
function solveChain(pts: THREE.Vector3[], lens: number[], target: THREE.Vector3, maxStretch = 1.04) {
  const root = pts[0];
  const baseTotal = lens.reduce((a, b) => a + b, 0);

  let dx = target.x - root.x;
  let dy = target.y - root.y;
  let dz = target.z - root.z;

  let d_xy = Math.sqrt(dx * dx + dy * dy);
  const ux = d_xy < 1e-4 ? 0 : dx / d_xy;
  const uy = d_xy < 1e-4 ? 1 : dy / d_xy;
  let dist = Math.sqrt(d_xy * d_xy + dz * dz);

  // Dynamic stretch when target is far (e.g. wide chord / mekar)
  // Ensures the fingertip reaches 100% of the target distance without short-changing!
  const maxReach = baseTotal * 0.96;
  // Bones may stretch a little for wide reaches, but never into spaghetti.
  // A finger on its key may reach a little further (the hand would lean in); a free finger never stretches more than 4%.
  const stretch = dist > maxReach ? Math.min(maxStretch, dist / maxReach) : 1.0;
  const curLens = stretch > 1.0 ? lens.map((l) => l * stretch) : lens;
  const total = baseTotal * stretch;

  const effectiveMax = total * 0.96;
  const minReach = total * 0.35;
  if (dist > effectiveMax) {
    const sc = effectiveMax / dist;
    d_xy *= sc;
    dz *= sc;
  } else if (dist < minReach) {
    const sc = minReach / dist;
    d_xy *= sc;
    dz *= sc;
  }

  // Smooth natural curvature (biasa aja, melengkung wajar tanpa nekuk aneh)
  const p0: [number, number] = [0.0, 0.0];
  const p3: [number, number] = [d_xy, dz];
  // Close targets curl the finger (PIP flexes more, tip hangs down); far targets stay long.
  const bend = Math.min(1, Math.max(0, (total * 0.8 - dist) / (total * 0.5)));
  const p1: [number, number] = [d_xy * 0.38, Math.max(0.06 * total, dz * 0.15 + (0.12 + 0.16 * bend) * total)];
  const p2: [number, number] = [d_xy * 0.70, dz * 0.50 + 0.10 * bend * total];
  const chain: [number, number][] = [p0, p1, p2, p3];

  for (let it = 0; it < 8; it++) {
    chain[3] = [p3[0], p3[1]];
    for (let i = 2; i >= 0; i--) {
      const dr = chain[i][0] - chain[i + 1][0];
      const dz_i = chain[i][1] - chain[i + 1][1];
      const seg = Math.sqrt(dr * dr + dz_i * dz_i);
      if (seg > 1e-5) {
        chain[i][0] = chain[i + 1][0] + (dr / seg) * curLens[i];
        chain[i][1] = chain[i + 1][1] + (dz_i / seg) * curLens[i];
      }
    }
    chain[0] = [p0[0], p0[1]];
    for (let i = 0; i < 3; i++) {
      let dr = chain[i + 1][0] - chain[i][0];
      let dz_i = chain[i + 1][1] - chain[i][1];
      if (i === 0) dz_i = Math.max(dz_i, 0.06); // maintain natural dome arch
      dr = Math.max(dr, 0.05);
      const seg = Math.sqrt(dr * dr + dz_i * dz_i);
      if (seg > 1e-5) {
        chain[i + 1][0] = chain[i][0] + (dr / seg) * curLens[i];
        chain[i + 1][1] = chain[i][1] + (dz_i / seg) * curLens[i];
      }
    }
  }

  for (let i = 1; i <= 3; i++) {
    pts[i].set(root.x + chain[i][0] * ux, root.y + chain[i][0] * uy, root.z + chain[i][1]);
  }
}

// One fully modelled hand: palm, metacarpal ridges, knuckles, 3-phalanx fingers, thumb, nails,
// wrist, forearm. Built once in kw units, scaled to the keyboard and posed every frame.
// ---------------------------------------------------------------------------------------------
/**
 * Continuous seamless 3D finger mesh: ONE single lofted BufferGeometry from inside the palm through
 * PIP & DIP joints to a smoothly rounded fingertip dome — zero cylinder/sphere seams or doll joints.
 */
class ContinuousFinger {
  group = new THREE.Group();
  mesh: THREE.Mesh;
  nail: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private radii: number[];
  private thick: number;
  private readonly nRadial = 16;
  private readonly segSteps = [5, 4, 5]; // 14 shaft rings + 5 dome rings = 19 rings
  private readonly domeAngles = [0.0, 0.35, 0.72, 1.10, 1.48];
  private readonly totalRings: number;
  private centers: THREE.Vector3[] = [];
  private ringRadii: number[] = [];

  constructor(skin: THREE.Material, radii: number[], thick: number) {
    this.radii = radii;
    this.thick = thick;
    this.totalRings = this.segSteps.reduce((a, b) => a + b, 0) + this.domeAngles.length;
    for (let i = 0; i < this.totalRings; i++) {
      this.centers.push(new THREE.Vector3());
      this.ringRadii.push(0.2);
    }

    const vertCount = this.totalRings * this.nRadial;
    const positions = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let r = 0; r < this.totalRings - 1; r++) {
      for (let c = 0; c < this.nRadial; c++) {
        const cNext = (c + 1) % this.nRadial;
        const a = r * this.nRadial + c;
        const b = (r + 1) * this.nRadial + c;
        const d = (r + 1) * this.nRadial + cNext;
        const e = r * this.nRadial + cNext;
        indices.push(a, b, d, a, d, e);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geo.setIndex(indices);
    this.mesh = new THREE.Mesh(this.geo, skin);
    this.group.add(this.mesh);

    const rNail = radii[3];
    this.nail = new THREE.Mesh(
      new THREE.SphereGeometry(1, 18, 12),
      new THREE.MeshPhysicalMaterial({
        color: '#ebc9b8',
        roughness: 0.28,
        clearcoat: 0.72,
        clearcoatRoughness: 0.22,
      })
    );
    this.nail.scale.set(rNail * 0.72, rNail * 1.05, rNail * 0.14);
    this.group.add(this.nail);
  }

  pose(pts: THREE.Vector3[]) {
    // Extend ring 0 slightly back inside the palm so finger base blends seamlessly with zero gap
    const baseDir = pts[1].clone().sub(pts[0]).normalize();
    const p0Embed = pts[0].clone().addScaledVector(baseDir, -0.22);
    const chain = [p0Embed, pts[1], pts[2], pts[3]];

    let idx = 0;
    for (let seg = 0; seg < 3; seg++) {
      const a = chain[seg];
      const b = chain[seg + 1];
      const r0 = this.radii[seg];
      const r1 = this.radii[seg + 1];
      const steps = this.segSteps[seg];
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        this.centers[idx].lerpVectors(a, b, t);
        // Very subtle anatomical knuckle warmth at joints without harsh bulges
        const jointSoft = (seg > 0 && k === 0) ? 1.02 : 1.0;
        this.ringRadii[idx] = (r0 + (r1 - r0) * t) * jointSoft;
        idx++;
      }
    }

    const tipDir = pts[3].clone().sub(pts[2]).normalize();
    const rTip = this.radii[3];
    // Pull tip dome start slightly back so overall finger tip lands right on pts[3]
    const domeBase = pts[3].clone().addScaledVector(tipDir, -rTip * 0.55);
    for (let k = 0; k < this.domeAngles.length; k++) {
      const ang = this.domeAngles[k];
      this.centers[idx].copy(domeBase).addScaledVector(tipDir, rTip * 0.92 * Math.sin(ang));
      this.ringRadii[idx] = Math.max(0.015, rTip * Math.cos(ang));
      idx++;
    }

    const posAttr = this.geo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const tang = new THREE.Vector3();
    const up = new THREE.Vector3(0, 0, 1);
    const side = new THREE.Vector3();
    const normal = new THREE.Vector3();
    let vPtr = 0;

    for (let r = 0; r < this.totalRings; r++) {
      const c = this.centers[r];
      const rad = this.ringRadii[r];
      if (r === 0) tang.subVectors(this.centers[1], this.centers[0]);
      else if (r === this.totalRings - 1) tang.subVectors(this.centers[r], this.centers[r - 1]);
      else tang.subVectors(this.centers[r + 1], this.centers[r - 1]);
      tang.normalize();

      side.crossVectors(tang, up);
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
      else side.normalize();
      normal.crossVectors(side, tang).normalize();

      for (let j = 0; j < this.nRadial; j++) {
        const theta = (j / this.nRadial) * Math.PI * 2;
        const cs = Math.cos(theta) * rad;
        const sn = Math.sin(theta) * rad * this.thick;
        arr[vPtr++] = c.x + side.x * cs + normal.x * sn;
        arr[vPtr++] = c.y + side.y * cs + normal.y * sn;
        arr[vPtr++] = c.z + side.z * cs + normal.z * sn;
      }
    }
    posAttr.needsUpdate = true;
    this.geo.computeVertexNormals();

    // Place fingernail flush on dorsal distal phalanx
    const nailPos = pts[2].clone().lerp(pts[3], 0.66);
    const nailSide = new THREE.Vector3().crossVectors(tipDir, up);
    if (nailSide.lengthSq() < 1e-6) nailSide.set(1, 0, 0);
    else nailSide.normalize();
    const nailNorm = new THREE.Vector3().crossVectors(nailSide, tipDir).normalize();
    this.nail.position.copy(nailPos).addScaledVector(nailNorm, rTip * 0.86 * this.thick);
    this.nail.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tipDir);
  }
}

/**
 * Dynamic 3D thumb-index skin web (purlicue) built as a smooth double-sided organic cushion mesh
 * bridging the radial palm edge to the thumb's inner shaft so wide reaches never detach.
 */
class ThumbWeb {
  mesh: THREE.Mesh;
  private geo: THREE.BufferGeometry;
  private readonly nu = 8;
  private readonly nv = 10;

  constructor(skin: THREE.Material) {
    const vertCount = this.nv * this.nu;
    const positions = new Float32Array(vertCount * 3);
    const indices: number[] = [];
    for (let v = 0; v < this.nv - 1; v++) {
      for (let u = 0; u < this.nu; u++) {
        const uNext = (u + 1) % this.nu;
        const a = v * this.nu + u;
        const b = (v + 1) * this.nu + u;
        const d = (v + 1) * this.nu + uNext;
        const e = v * this.nu + uNext;
        indices.push(a, b, d, a, d, e);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geo.setIndex(indices);
    this.mesh = new THREE.Mesh(this.geo, skin);
  }

  pose(thumbPts: THREE.Vector3[], indexRoot: THREE.Vector3) {
    // Bridge smoothly from radial palm side (-1.10, -0.45..+0.95) across to thumb shaft (pts[0]..pts[1])
    const posAttr = this.geo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const pThumb = new THREE.Vector3();
    const pPalm = new THREE.Vector3();
    const center = new THREE.Vector3();
    const span = new THREE.Vector3();
    let ptr = 0;

    for (let iv = 0; iv < this.nv; iv++) {
      const t = iv / (this.nv - 1); // 0 = near wrist/thenar, 1 = curved web edge between thumb & index
      pThumb.lerpVectors(thumbPts[0], thumbPts[1], Math.min(1, t * 0.95));
      pPalm.set(
        -0.95 - 0.28 * t,
        -0.55 + (indexRoot.y - 0.15 + 0.55) * t,
        -0.02 + 0.04 * t
      );
      center.lerpVectors(pThumb, pPalm, 0.5);
      // Slight concave dip at the top web margin (t -> 1) like real human skin webbing
      const dip = Math.sin(t * Math.PI) * 0.12;
      center.y -= dip * 0.5;
      span.subVectors(pPalm, pThumb);
      const halfSpan = Math.max(0.18, span.length() * 0.52);
      const dir = span.lengthSq() > 1e-6 ? span.normalize() : new THREE.Vector3(1, 0, 0);
      const thickness = (0.28 - 0.14 * t) * Math.sin(Math.min(1, 0.15 + 0.85 * (1 - t * 0.45)) * Math.PI * 0.5);

      for (let iu = 0; iu < this.nu; iu++) {
        const ang = (iu / this.nu) * Math.PI * 2;
        const cx = Math.cos(ang) * halfSpan;
        const cz = Math.sin(ang) * thickness;
        arr[ptr++] = center.x + dir.x * cx;
        arr[ptr++] = center.y + dir.y * cx;
        arr[ptr++] = center.z + cz;
      }
    }
    posAttr.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

/**
 * Single continuous lofted human palm + wrist + forearm mesh:
 * broad & arched across all 4 knuckles (never an egg, never a flat box), tapering smoothly through
 * the wrist into the forearm with zero seams.
 */
function buildPalmForearmGeometry(): THREE.BufferGeometry {
  const nv = 30;
  const nu = 32;
  const positions = new Float32Array(nv * nu * 3);
  const indices: number[] = [];

  let ptr = 0;
  for (let iv = 0; iv < nv; iv++) {
    const v = iv / (nv - 1); // 0 = forearm bottom, 0.28 = wrist, 0.86 = knuckle ridge, 1.0 = knuckle cap
    let wL: number;
    let wR: number;
    let th: number;
    let yBase: number;
    let topWeight = 0;

    if (v < 0.28) {
      // Forearm gently tapering into wrist (y: -6.8 -> -1.55)
      const t = v / 0.28;
      const w = 1.18 - 0.22 * t;
      wL = w;
      wR = w;
      th = 0.62 - 0.18 * t;
      yBase = -6.8 + t * 5.25;
      topWeight = 0;
    } else if (v < 0.86) {
      // Palm widening smoothly from wrist (-1.55) to broad knuckle ridge (+1.32)
      const t = (v - 0.28) / 0.58;
      wL = 0.96 + 0.54 * Math.sin(t * Math.PI * 0.56) + 0.10 * t;
      wR = 0.94 + 0.48 * Math.sin(t * Math.PI * 0.56) + 0.08 * t;
      th = 0.44 - 0.07 * t;
      yBase = -1.55 + t * 2.87;
      topWeight = Math.pow(t, 1.4);
    } else {
      // Smooth rounded dome cap over the knuckle ridge (v: 0.86 -> 1.0)
      const s = (v - 0.86) / 0.14;
      const ang = s * (Math.PI / 2);
      const rCap = Math.cos(ang);
      wL = 1.56 * (0.20 + 0.80 * rCap);
      wR = 1.48 * (0.20 + 0.80 * rCap);
      th = 0.37 * rCap;
      yBase = 1.32 + 0.20 * Math.sin(ang);
      topWeight = 1.0;
    }

    for (let iu = 0; iu < nu; iu++) {
      const u = (iu / nu) * Math.PI * 2;
      const cu = Math.cos(u);
      const su = Math.sin(u);
      // Soft superellipse cross-section for natural human palm fullness without flat box edges
      const sx = Math.sign(cu) * Math.pow(Math.abs(cu), 0.90);
      const sz = Math.sign(su) * Math.pow(Math.abs(su), 0.94);
      const x = sx * (sx >= 0 ? wR : wL);
      // Natural curved knuckle arch: highest near index/middle, sloping smoothly down toward pinky (+x)
      const arch = (-0.22 * Math.max(0, sx) * Math.max(0, sx) - 0.05 * Math.max(0, -sx) * Math.max(0, -sx)) * topWeight;
      const y = yBase + arch;
      const dorsalArch = 0.06 * (1 - sx * sx) * topWeight;
      const z = sz * th + dorsalArch;
      positions[ptr++] = x;
      positions[ptr++] = y;
      positions[ptr++] = z;
    }
  }

  for (let iv = 0; iv < nv - 1; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      const iu2 = (iu + 1) % nu;
      const a = iv * nu + iu;
      const b = (iv + 1) * nu + iu;
      const d = (iv + 1) * nu + iu2;
      const e = iv * nu + iu2;
      indices.push(a, b, d, a, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

class HandRig {
  root = new THREE.Group();
  inner = new THREE.Group();
  cuffMat = new THREE.MeshStandardMaterial({ color: '#a000ff', roughness: 0.38, metalness: 0.12 });
  fingerPts: THREE.Vector3[][] = [];
  fingerSm: THREE.Vector3[][] = [[], [], [], []];
  thumbSm: THREE.Vector3[] = [];
  fingers: ContinuousFinger[] = [];
  thumb!: ContinuousFinger;
  thumbPts: THREE.Vector3[] = [];
  thumbWeb!: ThumbWeb;
  rings: THREE.Mesh[] = [];

  constructor(skin: THREE.Material) {
    this.root.add(this.inner);
    const add = (m: THREE.Object3D) => this.inner.add(m);

    // Single seamless sculpted palm + wrist + forearm mesh
    const palmArm = new THREE.Mesh(buildPalmForearmGeometry(), skin);
    add(palmArm);

    // Sleek coloured wrist band to distinguish left/right hands
    const cuffWrap = new THREE.Group();
    cuffWrap.position.set(0.0, -2.35, -0.02);
    cuffWrap.scale.set(1.02, 1.0, 0.56);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.98, 0.085, 14, 40), this.cuffMat);
    cuff.rotation.x = Math.PI / 2;
    cuffWrap.add(cuff);
    add(cuffWrap);

    // 4 continuous seamless fingers (index..pinky)
    for (let i = 0; i < 4; i++) {
      const total = FINGER_TOTAL[i];
      const r0 = FINGER_R[i];
      const radii = [0, 1, 2, 3].map((j) => r0 * (1 - 0.28 * (j / 3)));
      const finger = new ContinuousFinger(skin, radii, 0.86);
      add(finger.group);
      this.fingers.push(finger);

      const root = new THREE.Vector3(KNUCKLE_X[i], KNUCKLE_Y[i], 0.05);
      const lens = FINGER_SPLIT.map((f) => f * total);
      const pts = [root.clone()];
      for (let j = 0; j < 3; j++) pts.push(pts[j].clone().add(new THREE.Vector3(0, lens[j] * 0.9, j === 0 ? lens[j] * 0.4 : -0.05)));
      this.fingerPts.push(pts);
    }

    // Continuous seamless thumb + dynamic 3D skin webbing
    this.thumbPts = [THUMB_BASE.clone()];
    for (let j = 0; j < 3; j++) this.thumbPts.push(this.thumbPts[j].clone().add(new THREE.Vector3(-0.3, THUMB_LEN[j] * 0.9, 0.08)));
    this.thumb = new ContinuousFinger(skin, THUMB_R, 0.88);
    add(this.thumb.group);
    this.thumbWeb = new ThumbWeb(skin);
    add(this.thumbWeb.mesh);
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
    });
  }
}

export function HandFingering3D({
  notes,
  timeMs,
  leftHandColor,
  rightHandColor,
  preview = false,
  overlay,
}: Props) {
  const bgRef = useRef<HTMLCanvasElement>(null); // standalone keyboard
  const glRef = useRef<HTMLCanvasElement>(null); // WebGL hands
  const hudRef = useRef<HTMLCanvasElement>(null); // finger numbers
  const live = useRef({ timeMs, leftHandColor, rightHandColor });
  live.current = { timeMs, leftHandColor, rightHandColor };
  const [collapsed, setCollapsed] = useState(false);
  const toScreen = useMemo(() => {
    const defs = new Map(PIANO_KEYS_CONFIG.map((k) => [k.name, k.midiNote]));
    const list = (overlay?.keyPositions || []).flatMap((k) =>
      defs.has(k.name) ? [{ midi: defs.get(k.name)!, x: k.x, width: k.width }] : []
    );
    return keyboardMapper(list);
  }, [overlay?.keyPositions]);

  const keyPx = useMemo(() => {
    const all = overlay?.keyPositions || [];
    if (all.length < 2) return 26;
    const maxW = Math.max(...all.map((k) => k.width));
    const whites = all.filter((k) => k.width >= maxW * 0.8).sort((a, b) => a.x - b.x);
    return whites.length > 1 ? (whites[whites.length - 1].x - whites[0].x) / (whites.length - 1) : maxW;
  }, [overlay?.keyPositions]);

  const score = useMemo(() => {
    const sorted = [...notes].sort((a, b) => a.timeMs - b.timeMs);
    const lo = notes.reduce((v, n) => Math.min(v, n.midi), 48);
    const hi = notes.reduce((v, n) => Math.max(v, n.midi), 84);
    const byHand = {
      left: sorted.filter((n) => n.hand === 'left'),
      right: sorted.filter((n) => n.hand === 'right'),
    } as Record<Side, MidiNotePlaybackItem[]>;
    const perFinger = (list: MidiNotePlaybackItem[]) =>
      [1, 2, 3, 4, 5].map((f) => list.filter((n) => n.finger === f));
    return {
      byHand,
      // One time-sorted list per finger, so each finger can look up "my current key" and
      // "my next key" directly.
      byFinger: { left: perFinger(byHand.left), right: perFinger(byHand.right) } as Record<Side, MidiNotePlaybackItem[][]>,
      lo: Math.max(21, Math.floor((lo - 4) / 12) * 12),
      hi: Math.min(108, Math.ceil((hi + 4) / 12) * 12),
    };
  }, [notes]);

  // The hands' motion is planned once for the whole piece (see handMotion.ts), then read at
  // any time: anticipation, reach while keys are held, and travel are all worked out ahead.
  const plan = useMemo(() => planMotion(preview ? DEMO_NOTES : notes, NATURAL_OFFSET), [notes, preview]);

  useEffect(() => {
    if (collapsed) return;
    const gl = glRef.current;
    const hud = hudRef.current;
    if (!gl || !hud) return;
    const hctx = hud.getContext('2d');
    if (!hctx) return;

    // ---- three.js scene ------------------------------------------------------------------
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: gl, alpha: true, antialias: true });
    } catch {
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(0, 1, 0, -1, 0.1, 4000);
    scene.add(new THREE.HemisphereLight(0xfff6f0, 0x8a6e60, 1.25));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(0, 450, 700); // centered from above so both hands are equally well-lit
    scene.add(sun);
    const fillLight = new THREE.DirectionalLight(0xffdfcb, 0.75);
    fillLight.position.set(-350, 150, 350);
    scene.add(fillLight);
    const fillRight = new THREE.DirectionalLight(0xffdfcb, 0.75);
    fillRight.position.set(350, 150, 350);
    scene.add(fillRight);

    const bump = makeBumpTexture();
    const skin = new THREE.MeshPhysicalMaterial({
      color: '#c99778', // Natural warm human skin tone
      roughness: 0.58,
      bumpScale: 0.0,
      sheen: 0.55,
      sheenColor: new THREE.Color('#f0c4a8'),
      sheenRoughness: 0.55,
    });
    const shadowTex = makeShadowTexture();

    const rigs: Record<Side, HandRig> = { left: new HandRig(skin), right: new HandRig(skin) };
    const blobs: Record<Side, THREE.Mesh> = {
      left: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })),
      right: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })),
    };
    (['left', 'right'] as Side[]).forEach((s) => {
      scene.add(blobs[s]);
      scene.add(rigs[s].root);
    });

    let raf = 0;
    let prev = performance.now();
    const t0 = prev;
    const tmpV = new THREE.Vector3();

    const render = (now: number) => {
      raf = requestAnimationFrame(render);
      const dt = Math.min(64, now - prev);
      if (dt < 15) return;
      prev = now;

      const W = gl.clientWidth;
      const H = gl.clientHeight;
      if (!W || !H) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(W, H, false);
      if (hud.width !== Math.round(W * dpr) || hud.height !== Math.round(H * dpr)) {
        hud.width = Math.round(W * dpr);
        hud.height = Math.round(H * dpr);
      }
      hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      hctx.clearRect(0, 0, W, H);

      // Orthographic camera: 1:1 pixel exact, eliminates 100% of parallax distortion across all pitches!
      camera.left = 0;
      camera.right = W;
      camera.top = 0;
      camera.bottom = -H;
      camera.near = 0.1;
      camera.far = 4000;
      camera.position.set(0, 0, 1000);
      camera.lookAt(0, 0, 0);
      camera.updateProjectionMatrix();

      const kw = keyPx;
      const t = live.current.timeMs;
      const toPx = (world: number) => {
        if (overlay) return toScreen(world);
        const a = keyX(score.lo);
        const b = keyX(score.hi);
        const k = Math.min((W - 32) / (b - a + 8), (H - 30) / 30);
        return W / 2 + (world - (a + b) / 2) * k;
      };
      const px = (midi: number) => toPx(keyX(midi));

      // standalone mini keyboard (2D underlay)
      const bg = bgRef.current;
      const bctx = bg?.getContext('2d');
      if (bg && bctx && !overlay) {
        if (bg.width !== Math.round(W * dpr) || bg.height !== Math.round(H * dpr)) {
          bg.width = Math.round(W * dpr);
          bg.height = Math.round(H * dpr);
        }
        bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        bctx.clearRect(0, 0, W, H);
        const top = H * 0.08;
        const kh = H * 0.75;
        bctx.fillStyle = '#f8fafc';
        bctx.fillRect(16, top, W - 32, kh);
        bctx.strokeStyle = '#cbd5e1';
        for (let m = score.lo; m <= score.hi; m++) if (!isBlackKey(m)) bctx.strokeRect(px(m) - kw / 2, top, kw, kh);
        bctx.fillStyle = '#1e293b';
        for (let m = score.lo; m <= score.hi; m++) if (isBlackKey(m)) bctx.fillRect(px(m) - kw * 0.28, top, kw * 0.56, kh * 0.62);
      }

      // ---- the planned hands at this moment (screen space) ----------------------------------
      // Everything comes from the plan, which is a pure function of time: a finger that is
      // down is exactly on its key, whatever the palm is doing.
      const restTip = H * 0.18; // reach deep into keys
      const restLen = [0, -0.08, 0, 0.08, 0.32].map((v) => v * kw);
      const breathe = Math.sin((now - t0) / 500);
      const tSec = preview ? ((now - t0) / 1000) % DEMO_LENGTH_S : t / 1000;
      const pxPerWorld = kw / WHITE_WIDTH;
      const sides: Side[] = ['left', 'right'];
      const cur: HandState[] = sides.map((side) => {
        const dir = side === 'right' ? 1 : -1;
        const smp = sampleHand(plan[side], tSec);
        const palm = toPx(smp.palm);
        const rel = smp.tipX.map((x) => dir * (toPx(x) - palm));
        const black = smp.midi.map((m, i) => m >= 0 && smp.onKey[i] > 0.3 && isBlackKey(m));
        const tipY = smp.midi.map((m, i) => {
          const rest = restTip + restLen[i] + breathe;
          if (m < 0) return rest;
          const pressed = restTip - kw * (isBlackKey(m) ? 0.4 : 0.22);
          return rest + (pressed - rest) * smp.onKey[i];
        });
        const height = smp.height.map((h) => (h >= 0 ? h / WHITE_WIDTH : h));
        // free fingers 2-5 never pile up on each other; a finger on a key never moves
        const minGap = kw * 0.95;
        for (let pass = 0; pass < 4; pass++)
          for (let i = 2; i < 5; i++) {
            const d = rel[i] - rel[i - 1];
            if (d >= minGap) continue;
            const need = minGap - d;
            if (smp.down[i] && smp.down[i - 1]) continue;
            if (smp.down[i]) rel[i - 1] -= need;
            else if (smp.down[i - 1]) rel[i] += need;
            else {
              rel[i] += need / 2;
              rel[i - 1] -= need / 2;
            }
          }
        return {
          palm,
          rel,
          tipY,
          down: smp.down,
          near: smp.near,
          onKey: smp.onKey,
          height,
          black,
          handLift: smp.lift * pxPerWorld,
          turn: smp.turn,
          tuck: smp.tuck,
          lift: 0,
        };
      });

      const gap = cur[1].palm - cur[0].palm;
      cur[0].lift = gap < 0 ? Math.min(22, 10 + -gap * 0.15) : gap < 60 ? (1 - gap / 60) * 10 : 0;

      // ---- pose each rig -------------------------------------------------------------------
      const palmScreenY = restTip + PALM_TO_REST_TIP * kw * HAND_SCALE;
      sides.forEach((side, si) => {
        const s = cur[si];
        const rig = rigs[side];
        const left = side === 'left';
        const tintHex = left ? live.current.leftHandColor : live.current.rightHandColor;
        rig.cuffMat.color.set(tintHex || (left ? '#007dff' : '#a000ff'));

        // Dynamic width & mekar when playing wide intervals/chords
        const minRel = Math.min(...s.rel);
        const maxRel = Math.max(...s.rel);
        const spanKeys = (maxRel - minRel) / kw;
        const spreadFactor = Math.min(1.0, Math.max(0, (spanKeys - 3.5) / 4.5));
        const dynamicWidth = BASE_WIDTH_SCALE; // fixed hand width: no stretching/fanning

        // The planned lift: the hand rests a little higher when idle and arcs over leaps.
        const hoverZ = (HAND_HOVER + (left ? LEFT_HAND_EXTRA_LIFT : 0)) * kw * HAND_SCALE + s.handLift + s.lift;
        rig.root.position.set(s.palm, -palmScreenY, hoverZ);
        rig.root.scale.set(1, 1, 1);
        // the hand turns in the keyboard plane about the palm (the forearm swings with it)
        const dir = left ? -1 : 1;
        const theta = -dir * s.turn;
        rig.root.rotation.z = theta;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const unitX = kw * HAND_SCALE * dynamicWidth;
        /** fingertip target in the hand's own frame: a finger over a key goes exactly there on the
         *  keyboard (turned into the hand's frame); a resting finger keeps the hand's own shape */
        const localXY = (i: number): [number, number] => {
          const dxw = dir * s.rel[i];
          const dyw = palmScreenY - s.tipY[i];
          const turnedX = (dir * (cosT * dxw + sinT * dyw)) / unitX;
          const turnedY = (-sinT * dxw + cosT * dyw) / (kw * HAND_SCALE);
          const w = s.down[i] ? 1 : s.onKey[i];
          return [s.rel[i] / unitX + (turnedX - s.rel[i] / unitX) * w, dyw / (kw * HAND_SCALE) + (turnedY - dyw / (kw * HAND_SCALE)) * w];
        };
        rig.inner.scale.set((left ? -1 : 1) * kw * HAND_SCALE * dynamicWidth, kw * HAND_SCALE, kw * HAND_SCALE);

        // Target derived directly from hand's actual position relative to note (sesuai posisi tangan sama notnya)
        const tipLocal = (i: number) => {
          const isAct = s.down[i];
          // key top under the fingertip, pressed down by up to 0.17 key widths, or the planned
          // height above it while the finger travels (rising off a key, arcing, striking)
          const surface = s.black[i] ? 0.55 : 0.22;
          const h = s.height[i];
          const wz = surface + (h >= 0 ? h : 0.17 * h);

          const [lx, ly] = localXY(i);
          let forward = ly;

          if (i === 0) forward -= 0.9;

          let targetX = 0;
          if (i === 0) {
            // Thumb: on its key when playing; relaxed open C-curve outside the index finger
            // when idle (tucked in under the palm while the other hand is close); and it slides
            // between the two as its next key comes up (this is what makes a thumb-under
            // visible before the note).
            const idle = Math.min(-2.2, localXY(1)[0] - 1.4) + 1.2 * s.tuck;
            const k = isAct ? 1 : s.onKey[0];
            targetX = idle + (lx - idle) * k;
          } else {
            // Fingers 2..5 (index..pinky): on, leaving or approaching their keys, or resting
            // in the hand's own shape.
            targetX = lx;
          }

          return new THREE.Vector3(
            targetX,
            forward,
            (wz * kw - hoverZ) / (kw * HAND_SCALE)
          );
        };

        // Contact has priority: where fingers on keys would fall short of them from the planned
        // palm, the hand yields sideways a little (as a pianist's would), so they reach.
        {
          const unit = kw * HAND_SCALE * dynamicWidth; // one local x unit, in pixels
          const probe = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
          for (let it = 0; it < 2; it++) {
            let sum = 0;
            let cnt = 0;
            for (let i = 0; i < 5; i++) {
              if (!s.down[i]) continue;
              const target = tipLocal(i);
              if (i === 0) {
                const ax = Math.max(-0.18, Math.min(0.08, (target.x - THUMB_BASE.x) * 0.10));
                const ay = Math.max(-0.15, Math.min(0.25, (target.y - 2.6) * 0.12));
                probe[0].set(THUMB_BASE.x + ax, THUMB_BASE.y + ay, THUMB_BASE.z);
                solveChain(probe, THUMB_LEN, target, 1.14);
              } else {
                probe[0].set(KNUCKLE_X[i - 1], KNUCKLE_Y[i - 1], 0.12);
                solveChain(probe, FINGER_SPLIT.map((p) => p * FINGER_TOTAL[i - 1]), target, 1.14);
              }
              sum += target.x - probe[3].x;
              cnt++;
            }
            if (!cnt) break;
            const shift = Math.max(-0.45, Math.min(0.45, sum / cnt));
            if (Math.abs(shift) < 0.01) break;
            // the palm moves; every target stays where it is on the keyboard
            s.palm += (left ? -1 : 1) * shift * unit;
            for (let i = 0; i < 5; i++) s.rel[i] -= shift * unit;
            rig.root.position.x = s.palm;
          }
        }

        // Pose fingers: index..pinky
        for (let f = 0; f < 4; f++) {
          const lens = FINGER_SPLIT.map((p) => p * FINGER_TOTAL[f]);
          const target = tipLocal(f + 1);

          // Dynamic knuckle abduction when fanning out wide
          const baseKnuckleX = KNUCKLE_X[f];
          let kx = baseKnuckleX;
          // knuckles stay fixed: a real palm does not change shape
          const knucklePos = new THREE.Vector3(kx, KNUCKLE_Y[f], 0.05);
          rig.fingerPts[f][0].copy(knucklePos);

          const pts = rig.fingerPts[f];
          solveChain(pts, lens, target, s.down[f + 1] ? 1.14 : 1.04);
          if (s.down[f + 1]) rig.fingerSm[f].length = 0; // on its key: no trailing, exactly there
          followThrough(rig.fingerSm[f], pts, lens, dt);
          rig.fingers[f].pose(pts);
        }

        // Pose thumb
        {
          const target = tipLocal(0);
          // Keep thumb CMC root anchored inside the radial palm so it never detaches on wide reaches
          const abductX = Math.max(-0.16, Math.min(0.08, (target.x - THUMB_BASE.x) * 0.10));
          const abductY = Math.max(-0.12, Math.min(0.22, (target.y - 2.6) * 0.10));
          const thumbRoot = new THREE.Vector3(THUMB_BASE.x + abductX, THUMB_BASE.y + abductY, THUMB_BASE.z);
          rig.thumbPts[0].copy(thumbRoot);

          const pts = rig.thumbPts;
          solveChain(pts, THUMB_LEN, target, s.down[0] ? 1.16 : 1.04);
          if (s.down[0]) rig.thumbSm.length = 0;
          followThrough(rig.thumbSm, pts, THUMB_LEN, dt);
          rig.thumb.pose(pts);
          rig.thumbWeb.pose(pts, rig.fingerPts[0][0]);
        }

        // soft contact shadow on the keys
        const blob = blobs[side];
        blob.position.set(s.palm, -(palmScreenY - 1.0 * kw), 0.5);
        blob.scale.set(kw * 5.6 * dynamicWidth, kw * 6.8, 1);
        (blob.material as THREE.MeshBasicMaterial).opacity = Math.max(0.15, 0.68 - s.lift * 0.02);
      });

      renderer.render(scene, camera);

      // ---- finger numbers (projected from the 3D fingertip positions) ---------------------
      sides.forEach((side, si) => {
        const s = cur[si];
        const rig = rigs[side];
        const left = side === 'left';
        const tint = left ? live.current.leftHandColor : live.current.rightHandColor;
        const r = Math.max(5.5, kw * 0.20);
        for (let i = 0; i < 5; i++) {
          const pts = i === 0 ? rig.thumbPts : rig.fingerPts[i - 1];
          tmpV.copy(pts[3]);
          tmpV.z += 0.1;
          rig.inner.localToWorld(tmpV);
          tmpV.project(camera);
          const bx = ((tmpV.x + 1) / 2) * W;
          const by = ((1 - tmpV.y) / 2) * H + kw * 0.25;
          hctx.beginPath();
          hctx.arc(bx, by, r, 0, Math.PI * 2);
          // Pressed: filled in the hand colour. About to play: coloured ring that closes in.
          const soon = !s.down[i] && s.near[i] > 0.12;
          hctx.fillStyle = s.down[i] ? tint : 'rgba(15,23,42,0.82)';
          hctx.fill();
          hctx.lineWidth = soon ? 1.1 + 1.6 * s.near[i] : 1.1;
          hctx.strokeStyle = s.down[i] ? '#fff' : soon ? tint : 'rgba(255,255,255,0.45)';
          hctx.stroke();
          hctx.fillStyle = '#fff';
          hctx.font = `bold ${Math.round(r * 1.35)}px system-ui, sans-serif`;
          hctx.textAlign = 'center';
          hctx.textBaseline = 'middle';
          hctx.fillText(String(i + 1), bx, by + 0.5);
        }
      });

      if (!overlay) {
        hctx.textAlign = 'left';
        hctx.textBaseline = 'alphabetic';
        hctx.fillStyle = '#94a3b8';
        hctx.font = '11px system-ui';
        hctx.fillText(preview ? 'Finger movement preview' : '3D hands', 12, H - 9);
      }
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      rigs.left.dispose();
      rigs.right.dispose();
      skin.dispose();
      bump.dispose();
      shadowTex.dispose();
      renderer.dispose();
    };
  }, [score, plan, collapsed, preview, overlay?.whiteKeyHeight, overlay?.blackKeyHeight, toScreen, keyPx]);

  const layers = (
    <>
      {!overlay && <canvas ref={bgRef} className="absolute inset-0 w-full h-full" />}
      <canvas ref={glRef} className="absolute inset-0 w-full h-full" aria-label="3D hands showing fingering on the piano keys" />
      <canvas ref={hudRef} className="absolute inset-0 w-full h-full" />
    </>
  );

  if (overlay) {
    return (
      <div
        className="absolute top-0 left-0 pointer-events-none"
        style={{ width: overlay.width, height: overlay.whiteKeyHeight, zIndex: 35 }}
      >
        {layers}
      </div>
    );
  }

  return (
    <div>
      <div className="flex justify-between items-center px-3 py-2 text-xs text-cyan-300">
        <span>3D Hands</span>
        <div className="flex gap-3">
          {!preview && (
            <button type="button" onClick={() => setCollapsed((v) => !v)} aria-expanded={!collapsed}>
              {collapsed ? 'Show' : 'Collapse'}
            </button>
          )}
        </div>
      </div>
      {!collapsed && <div className="relative w-full h-[205px] touch-none cursor-default">{layers}</div>}
    </div>
  );
}
