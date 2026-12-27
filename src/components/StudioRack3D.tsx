import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AudioTelemetry,
  CableTone,
  CouchFocusTarget,
  FpsInputState,
  InputJackId,
  JackId,
  OutputJackId,
  PatchCable,
  RackModuleId,
  RackParameters,
  SeatMode,
  SelectedControlInfo,
  SslChannelKey,
  StudioSide,
} from '../types/studio';
import { StudioAudioEngine } from '../engine/audioEngine';
import {
  buildAimNeonEmblem,
  buildHoneycombStudioEnvironment,
  CouchHitBinding,
} from './studio3d/honeycombEnvironment';
import { buildAimRacingChair, RacingChairHitBinding } from './studio3d/racingChair';
import {
  BoothHitBinding,
  buildRecordingBooth,
} from './studio3d/recordingBooth';
import {
  buildCenterDeskAndSsl,
  ScreenHitBinding,
  SslInteractiveBinding,
  SslKnobBinding,
  SslSliderBinding,
} from './studio3d/studioDeskAndSsl';
import { buildTorontoSkyline } from './studio3d/torontoSkyline';
import { buildGlassPiano, formatMidiNote, PianoKeyHitBinding } from './studio3d/glassPiano';

export type CameraPreset =
  | 'three_quarter'
  | 'front'
  | 'rear'
  | 'top_angle'
  | 'screen_overview'
  | 'ssl_zoom';

interface StudioRack3DProps {
  audioEngine?: StudioAudioEngine;
  params: RackParameters;
  cables: PatchCable[];
  telemetryRef: React.MutableRefObject<AudioTelemetry>;
  cameraPreset: CameraPreset;
  cameraPresetNonce: number;
  focusedModuleId?: RackModuleId | null;
  focusedRackIndex?: number | null;
  fpsInputRef?: React.MutableRefObject<FpsInputState>;
  seatMode?: SeatMode;
  activeSide?: StudioSide;
  sideChangeNonce?: number;
  spinNonce?: number;
  autoRotate: boolean;
  xRayWalls: boolean;
  abstractRacks: boolean;
  showFractal: boolean;
  showCables3D?: boolean;
  pendingJack: OutputJackId | null;
  sourceStatus: {
    isDronePlaying: boolean;
    isMicActive: boolean;
    isMicMuted?: boolean;
    isFilePlaying: boolean;
    hasLoadedFile: boolean;
    loadedFileName?: string | null;
    isRecordingBus?: boolean;
    isRecordingWebm?: boolean;
  };
  playbackProgress?: { currentSec: number; durationSec: number };
  inBooth?: boolean;
  boothTriggerNonce?: number;
  couchFocusTarget?: CouchFocusTarget;
  couchFocusNonce?: number;
  onUpdateParam: (
    moduleId: RackModuleId,
    controlId: string,
    value: number | boolean | string
  ) => void;
  onUpdateSslParam?: (
    channel: SslChannelKey | 'master',
    controlId: string,
    value: number | boolean
  ) => void;
  onSelectControl: (info: SelectedControlInfo | null) => void;
  onSelectModule?: (moduleId: RackModuleId | null) => void;
  onSelectRack?: (cabIdx: number | null, moduleId?: RackModuleId | null) => void;
  onChairClick?: () => void;
  onCouchClick?: () => void;
  onChairBumpSpin?: (spinSpeed: number) => void;
  onSelectSide?: (side: StudioSide) => void;
  onJackClick: (jackId: JackId) => void;
  onConnectCable: (from: OutputJackId, to: InputJackId, replaceCableId?: string) => void;
  onRemoveCable: (cableId: string) => void;
  onTransportAction: (
    action: 'open_mp3' | 'play_pause' | 'drone' | 'mic' | 'export_wav'
  ) => void;
  onOpenLargeScreen?: () => void;
  onOpenFlowScreen?: () => void;
  onOpenPeakScreen?: () => void;
  onToggleBoothRequest?: () => void;
  onBoothPresenceChange?: (inside: boolean) => void;
  onBoothMicAction?: () => void;
}

interface KnobBinding {
  kind: 'knob';
  moduleId: RackModuleId;
  controlId: string;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  getValue: (p: RackParameters) => number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
}

interface SwitchBinding {
  kind: 'switch';
  moduleId: RackModuleId;
  controlId: string;
  label: string;
  getValue: (p: RackParameters) => boolean;
  leverPivot: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
}

interface PadBinding {
  kind: 'pad';
  moduleId: RackModuleId;
  controlId: string;
  label: string;
  action: 'open_mp3' | 'play_pause' | 'drone' | 'mic' | 'export_wav';
  ledMat: THREE.MeshStandardMaterial;
  activeColor: number;
  idleColor: number;
  hitMesh: THREE.Mesh;
}

interface JackBinding {
  kind: 'jack';
  jackId: JackId;
  direction: 'out' | 'in';
  moduleId: RackModuleId;
  label: string;
  worldAnchorLocal: THREE.Vector3;
  collarMat: THREE.MeshStandardMaterial;
  hitMesh: THREE.Mesh;
}

interface CableHitBinding {
  kind: 'cable';
  cableId: string;
  from: OutputJackId;
  to: InputJackId;
  part: 'tube' | 'plugA' | 'plugB';
}

interface ModuleHitBinding {
  kind: 'module';
  moduleId: RackModuleId;
  cabIdx: number;
  code: string;
  title: string;
  cabinetX: number;
  yCenter: number;
  height: number;
}

type InteractiveBinding =
  | KnobBinding
  | SwitchBinding
  | PadBinding
  | JackBinding
  | CableHitBinding
  | ScreenHitBinding
  | ModuleHitBinding
  | SslInteractiveBinding
  | RacingChairHitBinding
  | CouchHitBinding
  | BoothHitBinding
  | PianoKeyHitBinding;

const RACK_W = 2.44;
const RACK_D = 1.18;
const RACK_H = 4.65;
const CAB1_X = -1.42;
const CAB2_X = 1.42;
const CAB3_X = -1.42;
const CAB4_X = 1.42;

const SIDE_YAW: Record<StudioSide, { yaw: number; pitch: number }> = {
  left: { yaw: 1.05, pitch: -0.04 },
  center: { yaw: 0, pitch: -0.09 },
  right: { yaw: -1.05, pitch: -0.04 },
};

const CHAIR_POS = new THREE.Vector3(0, 0, 1.35);

const PIANO_KEY_MAP: Record<string, number> = {
  KeyZ: 48,
  KeyS: 49,
  KeyX: 50,
  KeyD: 51,
  KeyC: 52,
  KeyV: 53,
  KeyG: 54,
  KeyB: 55,
  KeyH: 56,
  KeyN: 57,
  KeyJ: 58,
  KeyM: 59,
  KeyQ: 60,
  Digit2: 61,
  KeyW: 62,
  Digit3: 63,
  KeyE: 64,
  KeyR: 65,
  Digit5: 66,
  KeyT: 67,
  Digit6: 68,
  KeyY: 69,
  Digit7: 70,
  KeyU: 71,
  KeyI: 72,
};

interface ModuleSpec {
  id: RackModuleId;
  cabIdx: 0 | 1 | 2 | 3;
  cabinetX: number;
  code: string;
  title: string;
  yCenter: number;
  height: number;
  faceTone: 'slate' | 'steel' | 'charcoal' | 'silver' | 'obsidian';
  accentHex: string;
  accentNum: number;
}

const MODULE_SPECS: ModuleSpec[] = [
  // --- Cabinet I (Left Wing Tower I: Analog Source, Tube Amp, Hyper-Compressor, Mastering EQ, 128k Bus) ---
  {
    id: 'player',
    cabIdx: 0,
    cabinetX: CAB1_X,
    code: 'MP3-01',
    title: 'TRANSPORT & SOURCE DECK',
    yCenter: 4.02,
    height: 0.72,
    faceTone: 'charcoal',
    accentHex: '#f59e0b',
    accentNum: 0xf59e0b,
  },
  {
    id: 'amp',
    cabIdx: 0,
    cabinetX: CAB1_X,
    code: 'AMP-02',
    title: 'CLASS-A TUBE SCREAM AMP',
    yCenter: 3.22,
    height: 0.74,
    faceTone: 'steel',
    accentHex: '#ea580c',
    accentNum: 0xea580c,
  },
  {
    id: 'compressor',
    cabIdx: 0,
    cabinetX: CAB1_X,
    code: 'CMP-03',
    title: 'MCLASS HYPER-COMPRESSOR',
    yCenter: 2.38,
    height: 0.80,
    faceTone: 'slate',
    accentHex: '#3b82f6',
    accentNum: 0x3b82f6,
  },
  {
    id: 'eq',
    cabIdx: 0,
    cabinetX: CAB1_X,
    code: 'EQ-04',
    title: '4-BAND MASTERING EQUALIZER',
    yCenter: 1.54,
    height: 0.74,
    faceTone: 'silver',
    accentHex: '#10b981',
    accentNum: 0x10b981,
  },
  {
    id: 'exporter',
    cabIdx: 0,
    cabinetX: CAB1_X,
    code: 'EXP-05',
    title: '128K AUDIO I/O MASTER BUS',
    yCenter: 0.72,
    height: 0.74,
    faceTone: 'obsidian',
    accentHex: '#eab308',
    accentNum: 0xeab308,
  },
  // --- Cabinet II (Left Wing Tower II: Negative Cancellation, 4-Band Acoustic Space & True-0dB Silence Master) ---
  {
    id: 'phaseNull',
    cabIdx: 1,
    cabinetX: CAB2_X,
    code: 'INV-06',
    title: 'NEGATIVE PHASE CANCELLATION',
    yCenter: 4.02,
    height: 0.72,
    faceTone: 'obsidian',
    accentHex: '#06b6d4',
    accentNum: 0x06b6d4,
  },
  {
    id: 'acousticSpace',
    cabIdx: 1,
    cabinetX: CAB2_X,
    code: 'SPC-07',
    title: '4-BAND ACOUSTIC SPACE MATRIX',
    yCenter: 3.22,
    height: 0.74,
    faceTone: 'slate',
    accentHex: '#8b5cf6',
    accentNum: 0x8b5cf6,
  },
  {
    id: 'revAmp',
    cabIdx: 1,
    cabinetX: CAB2_X,
    code: 'REV-08',
    title: 'REVERSED-FREQ SILENCE AMP',
    yCenter: 2.38,
    height: 0.80,
    faceTone: 'charcoal',
    accentHex: '#10b981',
    accentNum: 0x10b981,
  },
  {
    id: 'negMaster',
    cabIdx: 1,
    cabinetX: CAB2_X,
    code: 'NCL-09',
    title: 'NEGATIVE CMP / LIMIT / GATE',
    yCenter: 1.54,
    height: 0.74,
    faceTone: 'steel',
    accentHex: '#ec4899',
    accentNum: 0xec4899,
  },
  {
    id: 'zeroDbBus',
    cabIdx: 1,
    cabinetX: CAB2_X,
    code: 'ZDB-10',
    title: 'TRUE 0dB SILENCE SUMMATION',
    yCenter: 0.72,
    height: 0.74,
    faceTone: 'obsidian',
    accentHex: '#22d3ee',
    accentNum: 0x22d3ee,
  },
  // --- Cabinet III (Right Wing Tower I: Luxury Tape, Hall Verb, Exciter, M/S Imager & Champagne Reference) ---
  {
    id: 'tapeSat',
    cabIdx: 2,
    cabinetX: CAB3_X,
    code: 'TAP-11',
    title: 'ANALOG TAPE & WOW / FLUTTER',
    yCenter: 4.02,
    height: 0.72,
    faceTone: 'charcoal',
    accentHex: '#e8c488',
    accentNum: 0xe8c488,
  },
  {
    id: 'luxuryVerb',
    cabIdx: 2,
    cabinetX: CAB3_X,
    code: 'LUX-12',
    title: 'AMBIENT LUXURY HALL REVERB',
    yCenter: 3.22,
    height: 0.74,
    faceTone: 'obsidian',
    accentHex: '#fbbf24',
    accentNum: 0xfbbf24,
  },
  {
    id: 'harmonicExciter',
    cabIdx: 2,
    cabinetX: CAB3_X,
    code: 'EXC-13',
    title: 'AURAL HARMONIC EXCITER & AIR',
    yCenter: 2.38,
    height: 0.80,
    faceTone: 'steel',
    accentHex: '#d97706',
    accentNum: 0xd97706,
  },
  {
    id: 'stereoImager',
    cabIdx: 2,
    cabinetX: CAB3_X,
    code: 'IMG-14',
    title: 'MID / SIDE STEREO FIELD IMAGER',
    yCenter: 1.54,
    height: 0.74,
    faceTone: 'slate',
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
  },
  {
    id: 'luxuryMaster',
    cabIdx: 2,
    cabinetX: CAB3_X,
    code: 'FIN-15',
    title: 'CHAMPAGNE REFERENCE STAGE',
    yCenter: 0.72,
    height: 0.74,
    faceTone: 'silver',
    accentHex: '#b45309',
    accentNum: 0xd97706,
  },
  // --- Cabinet IV (Right Wing Tower II: D/A Stereoscope, Peak EQ Density Auto-Gate/Limit, Distortion Matrix, Auto-Guard) ---
  {
    id: 'dacStereoscope',
    cabIdx: 3,
    cabinetX: CAB4_X,
    code: 'DAC-16',
    title: 'D/A STEREOSCOPE RECONSTRUCTOR',
    yCenter: 4.02,
    height: 0.72,
    faceTone: 'obsidian',
    accentHex: '#22c55e',
    accentNum: 0x22c55e,
  },
  {
    id: 'peakDensity',
    cabIdx: 3,
    cabinetX: CAB4_X,
    code: 'PKD-17',
    title: 'PEAK EQ DENSITY & AUTO-GATE',
    yCenter: 3.22,
    height: 0.74,
    faceTone: 'slate',
    accentHex: '#06b6d4',
    accentNum: 0x06b6d4,
  },
  {
    id: 'distortionMatrix',
    cabIdx: 3,
    cabinetX: CAB4_X,
    code: 'DST-18',
    title: 'SOUND DISTORTION MATRIX AUDIT',
    yCenter: 2.38,
    height: 0.80,
    faceTone: 'charcoal',
    accentHex: '#f43f5e',
    accentNum: 0xf43f5e,
  },
  {
    id: 'autoGuard',
    cabIdx: 3,
    cabinetX: CAB4_X,
    code: 'AGD-19',
    title: 'QUAD-BUS AUTO-GUARD CLAMP',
    yCenter: 1.54,
    height: 0.74,
    faceTone: 'steel',
    accentHex: '#38bdf8',
    accentNum: 0x38bdf8,
  },
];

const CABLE_COLORS: Record<CableTone, number> = {
  amber: 0xf59e0b,
  crimson: 0xdc2626,
  cobalt: 0x2563eb,
  emerald: 0x10b981,
  gold: 0xeab308,
  cyan: 0x06b6d4,
  violet: 0x8b5cf6,
  magenta: 0xec4899,
  champagne: 0xe8c488,
  copper: 0xd97706,
  platinum: 0xd4d4d8,
  ivory: 0xf4f4f5,
  graphite: 0x52525b,
  obsidian: 0x27272a,
};

function createBrushedMetalTexture(baseHex: string, streakAlpha: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < canvas.height; y++) {
    const v = Math.random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${Math.random() * streakAlpha})`;
    ctx.fillRect(0, y, canvas.width, 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createWalnutRailTexture(variant: 'walnut' | 'ebony' | 'champagne'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle =
    variant === 'walnut' ? '#3b2416' : variant === 'champagne' ? '#56422d' : '#161a24';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let x = 0; x < canvas.width; x += 2) {
    const shade = 24 + Math.sin(x * 0.14) * 12 + Math.random() * 12;
    if (variant === 'walnut') {
      ctx.fillStyle = `rgba(${Math.round(shade + 26)}, ${Math.round(shade + 8)}, ${Math.round(shade - 6)}, 0.45)`;
    } else if (variant === 'champagne') {
      ctx.fillStyle = `rgba(${Math.round(shade + 68)}, ${Math.round(shade + 50)}, ${Math.round(shade + 24)}, 0.45)`;
    } else {
      ctx.fillStyle = `rgba(${Math.round(shade)}, ${Math.round(shade + 8)}, ${Math.round(shade + 20)}, 0.45)`;
    }
    ctx.fillRect(x, 0, 2, canvas.height);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFaceplateTexture(
  code: string,
  title: string,
  faceTone: 'slate' | 'steel' | 'charcoal' | 'silver' | 'obsidian',
  accentHex: string,
  dialSpecs: Array<{ xNorm: number; yNorm: number; label: string }>,
  switchSpecs: Array<{ xNorm: number; yNorm: number; label: string }>
): THREE.CanvasTexture {
  const w = 1024;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bgMap = {
    charcoal: '#1b1d23',
    steel: '#2b2f38',
    slate: '#1e2430',
    silver: '#cfd5dd',
    obsidian: '#15171c',
  };
  const isLight = faceTone === 'silver';
  ctx.fillStyle = bgMap[faceTone];
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 420; i++) {
    const y = Math.random() * h;
    ctx.fillStyle = isLight ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.03)';
    ctx.fillRect(0, y, w, 1);
  }

  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 14, 10, h - 28);
  ctx.fillRect(14, 14, w - 28, 4);

  const fg = isLight ? '#0f172a' : '#f4f4f5';
  const muted = isLight ? '#475569' : '#94a3b8';

  ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.2)' : 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  ctx.fillStyle = accentHex;
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.fillText(code, 38, 28);

  ctx.fillStyle = fg;
  ctx.font = '700 16px "DM Sans", sans-serif';
  ctx.fillText(title, 146, 31);

  dialSpecs.forEach((d) => {
    const cx = d.xNorm * w;
    const cy = d.yNorm * h;
    const r = 46;
    for (let t = 0; t <= 10; t++) {
      const ang = Math.PI * 0.75 + (t / 10) * Math.PI * 1.5;
      const r0 = r;
      const r1 = t % 5 === 0 ? r + 10 : r + 5;
      ctx.strokeStyle = t >= 8 ? accentHex : muted;
      ctx.lineWidth = t % 5 === 0 ? 2.6 : 1.8;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.font = '700 14px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(d.label, cx, cy + 58);
  });

  switchSpecs.forEach((s) => {
    const cx = s.xNorm * w;
    const cy = s.yNorm * h;
    ctx.fillStyle = fg;
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(s.label, cx, cy + 36);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRearPatchbayTexture(
  code: string,
  accentHex: string,
  jacks: Array<{ xNorm: number; label: string; dir: 'OUT' | 'IN' }>
): THREE.CanvasTexture {
  const w = 1024;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#18191f';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  for (let gx = 40; gx < w; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 18);
    ctx.lineTo(gx, h - 18);
    ctx.stroke();
  }

  ctx.fillStyle = accentHex;
  ctx.fillRect(20, 18, w - 40, 4);

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(20, 18, w - 40, h - 36);

  ctx.fillStyle = accentHex;
  ctx.font = '700 20px "IBM Plex Mono", monospace';
  ctx.fillText(`${code} // QUAD-CABINET PATCHBAY`, 36, 32);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 13px "IBM Plex Mono", monospace';
  ctx.fillText('CLICK CABLE TO UNPLUG · DRAG PLUGS ACROSS CABINETS I · II · III · IV', 36, 58);

  jacks.forEach((j) => {
    const cx = j.xNorm * w;
    const cy = 175;
    const ringColor = j.dir === 'OUT' ? '#ef4444' : '#38bdf8';
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 40, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#f4f4f5';
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(j.label, cx, cy + 54);

    ctx.fillStyle = ringColor;
    ctx.font = '700 13px "IBM Plex Mono", monospace';
    ctx.fillText(j.dir === 'OUT' ? 'AUDIO OUT ▸' : '◂ AUDIO IN', cx, cy - 58);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 10, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0,0,0,0.85)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.34)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function formatParamValue(val: number, unit: string): string {
  if (unit === 'dB') return `${val >= 0 ? '+' : ''}${val.toFixed(1)} dB`;
  if (unit === 'ms') return `${Math.round(val * 1000)} ms`;
  if (unit === ':1') return `${val.toFixed(1)}:1`;
  if (unit === '%') return `${Math.round(val * 100)}%`;
  if (unit === 'Hz') return `${val.toFixed(0)} Hz`;
  return val.toFixed(2);
}

// --- Zero-GC Dynamic Tubular Cable Mesh Helpers ---
const CABLE_TUBE_SEGS = 28;
const CABLE_RADIAL_SEGS = 8;
const CABLE_NODE_COUNT = 11;

const _tPt = new THREE.Vector3();
const _tTan = new THREE.Vector3();
const _tNorm = new THREE.Vector3();
const _tBinorm = new THREE.Vector3();
const _tUp = new THREE.Vector3(0, 1, 0);
const _tAltUp = new THREE.Vector3(1, 0, 0);
const _tVert = new THREE.Vector3();
const _tNormal = new THREE.Vector3();

function createDynamicCableGeometry(): THREE.BufferGeometry {
  const ringStride = CABLE_RADIAL_SEGS + 1;
  const vertCount = (CABLE_TUBE_SEGS + 1) * ringStride;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const indices: number[] = [];

  for (let i = 0; i < CABLE_TUBE_SEGS; i++) {
    for (let j = 0; j < CABLE_RADIAL_SEGS; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(indices);
  return geo;
}

function updateDynamicCableGeometry(
  geo: THREE.BufferGeometry,
  curve: THREE.CatmullRomCurve3,
  radius: number
) {
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const posArr = posAttr.array as Float32Array;
  const normArr = normAttr.array as Float32Array;
  const ringStride = CABLE_RADIAL_SEGS + 1;

  for (let i = 0; i <= CABLE_TUBE_SEGS; i++) {
    const u = i / CABLE_TUBE_SEGS;
    curve.getPoint(u, _tPt);
    curve.getTangent(u, _tTan).normalize();

    const refUp = Math.abs(_tTan.dot(_tUp)) > 0.92 ? _tAltUp : _tUp;
    _tBinorm.crossVectors(_tTan, refUp).normalize();
    _tNorm.crossVectors(_tBinorm, _tTan).normalize();

    for (let j = 0; j <= CABLE_RADIAL_SEGS; j++) {
      const theta = (j / CABLE_RADIAL_SEGS) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      _tNormal
        .set(0, 0, 0)
        .addScaledVector(_tNorm, cosT)
        .addScaledVector(_tBinorm, sinT)
        .normalize();
      _tVert.copy(_tPt).addScaledVector(_tNormal, radius);

      const idx = (i * ringStride + j) * 3;
      posArr[idx] = _tVert.x;
      posArr[idx + 1] = _tVert.y;
      posArr[idx + 2] = _tVert.z;

      normArr[idx] = _tNormal.x;
      normArr[idx + 1] = _tNormal.y;
      normArr[idx + 2] = _tNormal.z;
    }
  }

  posAttr.needsUpdate = true;
  normAttr.needsUpdate = true;
  geo.computeBoundingSphere();
}

export const StudioRack3D: React.FC<StudioRack3DProps> = ({
  audioEngine,
  params,
  cables,
  telemetryRef,
  cameraPreset,
  cameraPresetNonce,
  focusedModuleId = null,
  focusedRackIndex = null,
  fpsInputRef,
  seatMode = 'fps',
  activeSide = 'center',
  sideChangeNonce = 0,
  spinNonce = 0,
  autoRotate,
  xRayWalls,
  abstractRacks,
  showFractal,
  showCables3D = false,
  pendingJack,
  sourceStatus,
  playbackProgress,
  inBooth = false,
  boothTriggerNonce = 0,
  couchFocusTarget = 'studio',
  couchFocusNonce = 0,
  onUpdateParam,
  onUpdateSslParam,
  onSelectControl,
  onSelectModule,
  onSelectRack,
  onChairClick,
  onCouchClick,
  onChairBumpSpin,
  onSelectSide,
  onJackClick,
  onConnectCable,
  onRemoveCable,
  onTransportAction,
  onOpenLargeScreen,
  onOpenFlowScreen,
  onOpenPeakScreen,
  onToggleBoothRequest,
  onBoothPresenceChange,
  onBoothMicAction,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const audioEngineRef = useRef<StudioAudioEngine | undefined>(audioEngine);
  const paramsRef = useRef<RackParameters>(params);
  const cablesRef = useRef<PatchCable[]>(cables);
  const focusedModuleIdRef = useRef<RackModuleId | null>(focusedModuleId ?? null);
  const focusedRackIndexRef = useRef<number | null>(focusedRackIndex ?? null);
  const seatModeRef = useRef<SeatMode>(seatMode);
  const activeSideRef = useRef<StudioSide>(activeSide);
  const couchFocusTargetRef = useRef<CouchFocusTarget>(couchFocusTarget);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const xRayWallsRef = useRef<boolean>(xRayWalls);
  const abstractRacksRef = useRef<boolean>(abstractRacks);
  const showFractalRef = useRef<boolean>(showFractal);
  const showCablesRef = useRef<boolean>(showCables3D);
  const cameraPresetRef = useRef<CameraPreset>(cameraPreset);
  const pendingJackRef = useRef<OutputJackId | null>(pendingJack);
  const sourceStatusRef = useRef(sourceStatus);
  const playbackProgressRef = useRef(playbackProgress ?? { currentSec: 0, durationSec: 0 });
  const externalFpsInputRef = useRef(fpsInputRef);

  const callbacksRef = useRef({
    onUpdateParam,
    onUpdateSslParam,
    onSelectControl,
    onSelectModule,
    onSelectRack,
    onChairClick,
    onCouchClick,
    onChairBumpSpin,
    onSelectSide,
    onJackClick,
    onConnectCable,
    onRemoveCable,
    onTransportAction,
    onOpenLargeScreen,
    onOpenFlowScreen,
    onOpenPeakScreen,
    onToggleBoothRequest,
    onBoothPresenceChange,
    onBoothMicAction,
  });

  const sceneActionsRef = useRef<{
    applyPreset: (preset: CameraPreset) => void;
    applySide: (side: StudioSide) => void;
    applyCouchFocus: (target: CouchFocusTarget) => void;
    applyRackFocus: (cabIdx: number | null) => void;
    applyBoothMove: (enter: boolean) => void;
    triggerChairSpin: () => void;
  } | null>(null);

  useEffect(() => {
    audioEngineRef.current = audioEngine;
  }, [audioEngine]);

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    cablesRef.current = cables;
  }, [cables]);

  useEffect(() => {
    focusedModuleIdRef.current = focusedModuleId ?? null;
  }, [focusedModuleId]);

  useEffect(() => {
    focusedRackIndexRef.current = focusedRackIndex ?? null;
    sceneActionsRef.current?.applyRackFocus(focusedRackIndex ?? null);
  }, [focusedRackIndex]);

  useEffect(() => {
    seatModeRef.current = seatMode;
    if (focusedRackIndexRef.current !== null) return;
    if (seatMode === 'seated') {
      sceneActionsRef.current?.applySide(activeSideRef.current);
    } else if (seatMode === 'couch') {
      sceneActionsRef.current?.applyCouchFocus(couchFocusTargetRef.current);
    }
  }, [seatMode]);

  useEffect(() => {
    couchFocusTargetRef.current = couchFocusTarget;
    if (seatModeRef.current === 'couch' && focusedRackIndexRef.current === null) {
      sceneActionsRef.current?.applyCouchFocus(couchFocusTarget);
    }
  }, [couchFocusTarget, couchFocusNonce]);

  useEffect(() => {
    activeSideRef.current = activeSide;
    if (focusedRackIndexRef.current === null && seatModeRef.current !== 'couch') {
      sceneActionsRef.current?.applySide(activeSide);
    }
  }, [activeSide, sideChangeNonce]);

  useEffect(() => {
    if (spinNonce > 0) {
      sceneActionsRef.current?.triggerChairSpin();
    }
  }, [spinNonce]);

  useEffect(() => {
    externalFpsInputRef.current = fpsInputRef;
  }, [fpsInputRef]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    xRayWallsRef.current = xRayWalls;
  }, [xRayWalls]);

  useEffect(() => {
    abstractRacksRef.current = abstractRacks;
  }, [abstractRacks]);

  useEffect(() => {
    showFractalRef.current = showFractal;
  }, [showFractal]);

  useEffect(() => {
    showCablesRef.current = showCables3D;
  }, [showCables3D]);

  useEffect(() => {
    cameraPresetRef.current = cameraPreset;
  }, [cameraPreset]);

  useEffect(() => {
    pendingJackRef.current = pendingJack;
  }, [pendingJack]);

  useEffect(() => {
    sourceStatusRef.current = sourceStatus;
  }, [sourceStatus]);

  useEffect(() => {
    playbackProgressRef.current = playbackProgress ?? { currentSec: 0, durationSec: 0 };
  }, [playbackProgress]);

  useEffect(() => {
    if (boothTriggerNonce > 0) {
      sceneActionsRef.current?.applyBoothMove(inBooth);
    }
  }, [boothTriggerNonce, inBooth]);

  useEffect(() => {
    callbacksRef.current = {
      onUpdateParam,
      onUpdateSslParam,
      onSelectControl,
      onSelectModule,
      onSelectRack,
      onChairClick,
      onCouchClick,
      onChairBumpSpin,
      onSelectSide,
      onJackClick,
      onConnectCable,
      onRemoveCable,
      onTransportAction,
      onOpenLargeScreen,
      onOpenFlowScreen,
      onOpenPeakScreen,
      onToggleBoothRequest,
      onBoothPresenceChange,
      onBoothMicAction,
    };
  }, [
    onUpdateParam,
    onUpdateSslParam,
    onSelectControl,
    onSelectModule,
    onSelectRack,
    onChairClick,
    onCouchClick,
    onChairBumpSpin,
    onSelectSide,
    onJackClick,
    onConnectCable,
    onRemoveCable,
    onTransportAction,
    onOpenLargeScreen,
    onOpenFlowScreen,
    onOpenPeakScreen,
    onToggleBoothRequest,
    onBoothPresenceChange,
    onBoothMicAction,
  ]);

  useEffect(() => {
    if (focusedRackIndexRef.current !== null) return;
    sceneActionsRef.current?.applyPreset(cameraPreset);
  }, [cameraPreset, cameraPresetNonce]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x090a0f);
    scene.fog = new THREE.FogExp2(0x090a0f, 0.0045);

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const initAspect = width / height;
    const camera = new THREE.PerspectiveCamera(initAspect < 0.78 ? 60 : 48, initAspect, 0.1, 420);
    camera.rotation.order = 'YXZ';

    const playerPos = new THREE.Vector3(0, 1.68, 5.2);
    const seatedAnchorPos = new THREE.Vector3(CHAIR_POS.x, 1.34, CHAIR_POS.z);
    let camYaw = 0;
    let camPitch = -0.06;
    let camYawTarget = 0;
    let camPitchTarget = -0.06;

    camera.position.copy(playerPos);
    camera.rotation.set(camPitch, camYaw, 0, 'YXZ');

    const camGoal = {
      active: false,
      pos: new THREE.Vector3(0, 1.68, 5.2),
      yaw: 0,
      pitch: -0.06,
      mode: 'preset' as 'preset' | 'side' | 'rack' | 'booth' | 'couch',
    };

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    // Subtle Warm Ambient & Indirect Architectural Studio Lighting (budgeted <= 6 scene lights for 120 FPS)
    const coolLightColor = new THREE.Color(0xdbeafe);
    const warmLightColor = new THREE.Color(0xfff1dc);
    const _litTmp = new THREE.Color();

    const hemiLight = new THREE.HemisphereLight(0xfde68a, 0x0f1118, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 1.45);
    keyLight.position.set(6.5, 9.5, 8.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 512;
    keyLight.shadow.mapSize.height = 512;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 36;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 8;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.78);
    rimLight.position.set(-7.5, 5.8, -6.8);
    scene.add(rimLight);

    // 0. 51st-Floor Downtown Toronto Glass Wall View & Animated Traffic Below
    const torontoSkyline = buildTorontoSkyline(scene, maxAnisotropy);

    // 1. Amber & Black Honeycomb Acoustic Architecture + Twin Live Main Speaker Walls + Panoramic Glass
    const honeycombEnv = buildHoneycombStudioEnvironment(scene, maxAnisotropy);

    // 1b. Expanded Walk-In Glass-Walled Recording Booth (Back-Left Wing)
    const recordingBooth = buildRecordingBooth(scene, maxAnisotropy, isSoftwareGl);

    // 2. Center Desk + Tri-Monitor VESA Bridge (Master EQ, Signal Flow, Peak Density) + SSL 9000 Console
    const centerDeskSsl = buildCenterDeskAndSsl(scene, maxAnisotropy);
    const {
      screenCtx,
      screenTex,
      flowScreenCtx,
      flowScreenTex,
      peakScreenCtx,
      peakScreenTex,
      busVuNeedlePivot,
      sslBindings,
      channelMeterMats,
    } = centerDeskSsl;

    // 3. Yellow & Orange Camo Leather AIM Racing Chair in Center
    const chair = buildAimRacingChair(scene, maxAnisotropy, CHAIR_POS);

    // 3b. Crystal Glass Grand Piano w/ Real Playable Keys Connected to SSL 9000 (Left-Center Floor)
    const glassPiano = buildGlassPiano(
      scene,
      isSoftwareGl,
      new THREE.Vector3(-4.0, 0, 4.35),
      Math.PI * 0.22,
      new THREE.Vector3(0, 0.65, -1.65)
    );

    // 4. 4x-Scale Monochrome Neon Audio-Reactive Fractal Portal overhead above Panoramic Window
    const fractalPortalGroup = new THREE.Group();
    fractalPortalGroup.position.set(0, 5.05, -3.55);
    fractalPortalGroup.rotation.x = -0.14;
    fractalPortalGroup.scale.setScalar(1.24);
    scene.add(fractalPortalGroup);

    const fractalPlaneGeo = new THREE.PlaneGeometry(7.6, 3.0);
    const fractalUniforms = {
      uTime: { value: 0 },
      uBass: { value: 0 },
      uMid: { value: 0 },
      uTreble: { value: 0 },
      uBeat: { value: 0 },
    };
    const fractalShaderMat = new THREE.ShaderMaterial({
      uniforms: fractalUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform float uTime;
        uniform float uBass;
        uniform float uMid;
        uniform float uTreble;
        uniform float uBeat;

        void main() {
          vec2 uv = (vUv - 0.5) * vec2(2.75, 1.15);
          float r = length(uv);
          float angle = atan(uv.y, uv.x);
          float sym = 6.0;
          float a = mod(angle, 6.2831853 / sym) - (3.1415926 / sym);
          vec2 z = vec2(cos(a), abs(sin(a))) * r * (1.28 - uBass * 0.22);
          vec2 c = vec2(
            -0.76 + 0.12 * cos(uTime * 0.45 + uMid * 2.5),
             0.18 + 0.14 * sin(uTime * 0.37 - uTreble * 2.0)
          );

          float minTrap = 100.0;
          float esc = 0.0;
          for (int i = 0; i < 24; i++) {
            z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
            float d = dot(z, z);
            minTrap = min(minTrap, abs(length(z) - 0.85));
            if (d > 12.0) {
              esc = float(i) / 24.0;
              break;
            }
          }

          float neonLine = exp(-minTrap * (13.0 - uBeat * 5.0));
          float ringPulse = exp(-abs(r - (0.55 + uBass * 0.18)) * 18.0) * 0.55;
          float grid = smoothstep(0.95, 1.0, cos(z.x * 8.0) * cos(z.y * 8.0)) * 0.35;
          float lum = clamp(neonLine * 1.15 + ringPulse + grid + esc * 0.22, 0.0, 1.0);

          float edgeMask = smoothstep(1.0, 0.15, max(abs(vUv.x - 0.5) * 2.0, abs(vUv.y - 0.5) * 2.0));
          float finalAlpha = lum * edgeMask * (0.72 + uBeat * 0.28);
          vec3 bw = vec3(lum);
          gl_FragColor = vec4(bw, finalAlpha);
        }
      `,
    });
    const fractalMesh = new THREE.Mesh(fractalPlaneGeo, fractalShaderMat);
    fractalPortalGroup.add(fractalMesh);

    const fractalFrameGeo = new THREE.BoxGeometry(7.78, 0.06, 0.08);
    const fractalNeonWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.4,
      roughness: 0.15,
    });
    const fTopBar = new THREE.Mesh(fractalFrameGeo, fractalNeonWhiteMat);
    fTopBar.position.set(0, 1.56, 0);
    const fBotBar = new THREE.Mesh(fractalFrameGeo, fractalNeonWhiteMat);
    fBotBar.position.set(0, -1.56, 0);
    fractalPortalGroup.add(fTopBar, fBotBar);

    const aimCrest = buildAimNeonEmblem(0.56, false);
    aimCrest.group.position.set(0, 1.96, 0.04);
    fractalPortalGroup.add(aimCrest.group);

    // 5. Symmetrical 2+2 Split Sound Module Wings (Cab I & II Left · Cab III & IV Right)
    const rackGroup = new THREE.Group();
    scene.add(rackGroup);

    const leftWingGroup = new THREE.Group();
    leftWingGroup.position.set(-5.15, 0, 0.75);
    leftWingGroup.rotation.y = Math.PI * 0.36;
    leftWingGroup.scale.setScalar(0.78);
    rackGroup.add(leftWingGroup);

    const rightWingGroup = new THREE.Group();
    rightWingGroup.position.set(5.15, 0, 0.75);
    rightWingGroup.rotation.y = -Math.PI * 0.36;
    rightWingGroup.scale.setScalar(0.78);
    rackGroup.add(rightWingGroup);

    const rackStageGeo = new THREE.BoxGeometry(5.85, 0.08, 1.9);
    const rackStageMat = new THREE.MeshStandardMaterial({
      color: 0x0f1117,
      roughness: 0.38,
      metalness: 0.52,
    });
    const rackStageRimGeo = new THREE.BoxGeometry(5.89, 0.025, 0.05);

    [leftWingGroup, rightWingGroup].forEach((wg) => {
      const stage = new THREE.Mesh(rackStageGeo, rackStageMat);
      stage.position.set(0, 0.04, 0);
      stage.receiveShadow = true;
      wg.add(stage);

      const rim = new THREE.Mesh(rackStageRimGeo, honeycombEnv.amberLedMat);
      rim.position.set(0, 0.075, 0.95);
      wg.add(rim);
    });

    const disposables: Array<{ dispose: () => void }> = [
      envTex,
      ...aimCrest.disposables,
      fractalPlaneGeo,
      fractalShaderMat,
      fractalFrameGeo,
      fractalNeonWhiteMat,
      rackStageGeo,
      rackStageMat,
      rackStageRimGeo,
    ];

    const brushedDarkTex = createBrushedMetalTexture('#1a1c22', 0.07);
    brushedDarkTex.anisotropy = maxAnisotropy;
    const walnutTex = createWalnutRailTexture('walnut');
    walnutTex.anisotropy = maxAnisotropy;
    const ebonyTex = createWalnutRailTexture('ebony');
    ebonyTex.anisotropy = maxAnisotropy;
    const champagneTex = createWalnutRailTexture('champagne');
    champagneTex.anisotropy = maxAnisotropy;
    disposables.push(brushedDarkTex, walnutTex, ebonyTex, champagneTex);

    const sideCheekCab1Mat = new THREE.MeshStandardMaterial({
      map: walnutTex,
      roughness: 0.42,
      metalness: 0.12,
      transparent: true,
      opacity: 1.0,
    });
    const sideCheekCab2Mat = new THREE.MeshStandardMaterial({
      map: ebonyTex,
      roughness: 0.36,
      metalness: 0.28,
      transparent: true,
      opacity: 1.0,
    });
    const sideCheekCab3Mat = new THREE.MeshStandardMaterial({
      map: champagneTex,
      roughness: 0.34,
      metalness: 0.38,
      transparent: true,
      opacity: 1.0,
    });
    const sideCheekCab4Mat = new THREE.MeshStandardMaterial({
      map: brushedDarkTex,
      color: 0x2a3140,
      roughness: 0.32,
      metalness: 0.56,
      transparent: true,
      opacity: 1.0,
    });
    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x1a1c22,
      map: brushedDarkTex,
      roughness: 0.52,
      metalness: 0.68,
      transparent: true,
      opacity: 1.0,
    });
    const trimRailMat = new THREE.MeshStandardMaterial({
      color: 0x333842,
      roughness: 0.34,
      metalness: 0.86,
      transparent: true,
      opacity: 1.0,
    });
    const chromeMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.14,
      metalness: 0.96,
      clearcoat: 0.6,
    });
    const brassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      roughness: 0.22,
      metalness: 0.92,
      clearcoat: 0.5,
    });
    const knobBlackMat = new THREE.MeshStandardMaterial({
      color: 0x16181d,
      roughness: 0.36,
      metalness: 0.7,
    });
    const pointerAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const pointerWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    disposables.push(
      sideCheekCab1Mat,
      sideCheekCab2Mat,
      sideCheekCab3Mat,
      sideCheekCab4Mat,
      chassisMat,
      trimRailMat,
      chromeMat,
      brassMat,
      knobBlackMat,
      pointerAmberMat,
      pointerWhiteMat
    );

    const sideGeo = new THREE.BoxGeometry(0.12, RACK_H, RACK_D);
    const plinthGeo = new THREE.BoxGeometry(RACK_W + 0.24, 0.14, RACK_D + 0.04);
    const footGeo = new THREE.CylinderGeometry(0.09, 0.1, 0.07, 16);
    const railGeo = new THREE.BoxGeometry(0.08, RACK_H - 0.2, 0.04);
    const chassisOcclusionMeshes: THREE.Mesh[] = [];

    [
      { wing: leftWingGroup, cabX: CAB1_X, cheekMat: sideCheekCab1Mat },
      { wing: leftWingGroup, cabX: CAB2_X, cheekMat: sideCheekCab2Mat },
      { wing: rightWingGroup, cabX: CAB3_X, cheekMat: sideCheekCab3Mat },
      { wing: rightWingGroup, cabX: CAB4_X, cheekMat: sideCheekCab4Mat },
    ].forEach(({ wing, cabX, cheekMat }) => {
      const leftSide = new THREE.Mesh(sideGeo, cheekMat);
      leftSide.position.set(cabX - RACK_W / 2 - 0.06, RACK_H / 2 + 0.08, 0);
      leftSide.castShadow = true;
      leftSide.receiveShadow = true;
      wing.add(leftSide);

      const rightSide = new THREE.Mesh(sideGeo, cheekMat);
      rightSide.position.set(cabX + RACK_W / 2 + 0.06, RACK_H / 2 + 0.08, 0);
      rightSide.castShadow = true;
      rightSide.receiveShadow = true;
      wing.add(rightSide);

      const bottomPlinth = new THREE.Mesh(plinthGeo, trimRailMat);
      bottomPlinth.position.set(cabX, 0.14, 0);
      bottomPlinth.castShadow = true;
      bottomPlinth.receiveShadow = true;
      wing.add(bottomPlinth);

      const topPlinth = new THREE.Mesh(plinthGeo, trimRailMat);
      topPlinth.position.set(cabX, RACK_H + 0.04, 0);
      topPlinth.castShadow = true;
      wing.add(topPlinth);

      chassisOcclusionMeshes.push(leftSide, rightSide, bottomPlinth, topPlinth);

      [
        [cabX - RACK_W / 2 + 0.05, 0.035, RACK_D / 2 - 0.12],
        [cabX + RACK_W / 2 - 0.05, 0.035, RACK_D / 2 - 0.12],
        [cabX - RACK_W / 2 + 0.05, 0.035, -RACK_D / 2 + 0.12],
        [cabX + RACK_W / 2 - 0.05, 0.035, -RACK_D / 2 + 0.12],
      ].forEach(([fx, fy, fz]) => {
        const f = new THREE.Mesh(footGeo, knobBlackMat);
        f.position.set(fx, fy, fz);
        wing.add(f);
      });

      [-1, 1].forEach((side) => {
        const frontRail = new THREE.Mesh(railGeo, trimRailMat);
        frontRail.position.set(
          cabX + side * (RACK_W / 2 - 0.04),
          RACK_H / 2 + 0.08,
          RACK_D / 2 - 0.02
        );
        wing.add(frontRail);

        const rearRail = new THREE.Mesh(railGeo, trimRailMat);
        rearRail.position.set(
          cabX + side * (RACK_W / 2 - 0.04),
          RACK_H / 2 + 0.08,
          -RACK_D / 2 + 0.02
        );
        wing.add(rearRail);
      });
    });

    // Instanced Rack Screws across both Left & Right 2-cabinet Wings
    const screwGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.025, 6);
    screwGeo.rotateX(Math.PI / 2);
    const leftMods = MODULE_SPECS.filter((m) => m.cabIdx < 2);
    const rightMods = MODULE_SPECS.filter((m) => m.cabIdx >= 2);
    const dummy = new THREE.Object3D();
    [
      { wing: leftWingGroup, mods: leftMods },
      { wing: rightWingGroup, mods: rightMods },
    ].forEach(({ wing, mods }) => {
      const inst = new THREE.InstancedMesh(screwGeo, chromeMat, mods.length * 8);
      let sIdx = 0;
      mods.forEach((mod) => {
        const dy = mod.height * 0.34;
        [-1, 1].forEach((sx) => {
          [-1, 1].forEach((sy) => {
            dummy.position.set(
              mod.cabinetX + sx * (RACK_W / 2 - 0.06),
              mod.yCenter + sy * dy,
              RACK_D / 2 + 0.025
            );
            dummy.updateMatrix();
            inst.setMatrixAt(sIdx++, dummy.matrix);

            dummy.position.set(
              mod.cabinetX + sx * (RACK_W / 2 - 0.06),
              mod.yCenter + sy * dy,
              -RACK_D / 2 - 0.025
            );
            dummy.updateMatrix();
            inst.setMatrixAt(sIdx++, dummy.matrix);
          });
        });
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      wing.add(inst);
    });

    disposables.push(sideGeo, plinthGeo, footGeo, railGeo, screwGeo);

    const interactives: InteractiveBinding[] = [...sslBindings, ...glassPiano.keyBindings];
    const hitMeshes: THREE.Mesh[] = [
      ...centerDeskSsl.hitMeshes,
      ...chair.hitMeshes,
      ...honeycombEnv.couchHitMeshes,
      ...recordingBooth.hitMeshes,
      ...glassPiano.hitMeshes,
    ];
    const moduleHitMeshes: THREE.Mesh[] = [];

    const sharedKnobGeo = new THREE.CylinderGeometry(0.056, 0.062, 0.052, 24);
    sharedKnobGeo.rotateX(Math.PI / 2);
    const sharedKnobCapGeo = new THREE.CylinderGeometry(0.044, 0.048, 0.016, 24);
    sharedKnobCapGeo.rotateX(Math.PI / 2);
    const sharedKnobPointerGeo = new THREE.BoxGeometry(0.009, 0.036, 0.012);
    const sharedKnobHitGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.09, 12);
    sharedKnobHitGeo.rotateX(Math.PI / 2);
    const sharedRingGeo = new THREE.RingGeometry(0.065, 0.076, 24);
    const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });

    const sharedSwitchBaseGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.02, 8);
    sharedSwitchBaseGeo.rotateX(Math.PI / 2);
    const sharedSwitchBatGeo = new THREE.CylinderGeometry(0.007, 0.012, 0.065, 10);
    sharedSwitchBatGeo.translate(0, 0.032, 0);
    const sharedSwitchHitGeo = new THREE.BoxGeometry(0.11, 0.13, 0.12);
    const sharedLedGeo = new THREE.SphereGeometry(0.014, 10, 10);

    const sharedPadGeo = new THREE.BoxGeometry(0.13, 0.068, 0.032);
    const sharedJackSleeveGeo = new THREE.CylinderGeometry(0.039, 0.044, 0.038, 16);
    sharedJackSleeveGeo.rotateX(Math.PI / 2);
    const sharedJackHoleGeo = new THREE.CylinderGeometry(0.021, 0.021, 0.042, 12);
    sharedJackHoleGeo.rotateX(Math.PI / 2);
    const sharedJackHitGeo = new THREE.CylinderGeometry(0.092, 0.092, 0.12, 12);
    sharedJackHitGeo.rotateX(Math.PI / 2);

    disposables.push(
      sharedKnobGeo,
      sharedKnobCapGeo,
      sharedKnobPointerGeo,
      sharedKnobHitGeo,
      sharedRingGeo,
      invisibleHitMat,
      sharedSwitchBaseGeo,
      sharedSwitchBatGeo,
      sharedSwitchHitGeo,
      sharedLedGeo,
      sharedPadGeo,
      sharedJackSleeveGeo,
      sharedJackHoleGeo,
      sharedJackHitGeo
    );

    const frontZ = RACK_D / 2 + 0.015;
    const rearZ = -RACK_D / 2 - 0.015;
    const panelW = RACK_W - 0.18;

    let activeBuildWing: THREE.Group = leftWingGroup;

    function addKnob(
      cabinetX: number,
      moduleId: RackModuleId,
      yCenter: number,
      modH: number,
      xNorm: number,
      yNorm: number,
      accentNum: number,
      isSilver: boolean,
      controlId: string,
      label: string,
      min: number,
      max: number,
      step: number,
      unit: string,
      getValue: (p: RackParameters) => number
    ) {
      const x = cabinetX + (xNorm - 0.5) * panelW;
      const y = yCenter + (0.5 - yNorm) * modH;

      const knobGroup = new THREE.Group();
      knobGroup.position.set(x, y, frontZ + 0.028);

      const body = new THREE.Mesh(sharedKnobGeo, isSilver ? knobBlackMat : chromeMat);
      body.castShadow = true;
      knobGroup.add(body);

      const capMat = new THREE.MeshStandardMaterial({
        color: isSilver ? accentNum : 0x181b22,
        roughness: 0.35,
        metalness: 0.55,
      });
      disposables.push(capMat);
      const cap = new THREE.Mesh(sharedKnobCapGeo, capMat);
      cap.position.z = 0.028;
      knobGroup.add(cap);

      const ptr = new THREE.Mesh(
        sharedKnobPointerGeo,
        isSilver ? pointerWhiteMat : pointerAmberMat
      );
      ptr.position.set(0, 0.02, 0.036);
      knobGroup.add(ptr);

      const ringMat = new THREE.MeshBasicMaterial({
        color: accentNum,
        transparent: true,
        opacity: 0.25,
      });
      disposables.push(ringMat);
      const ringMesh = new THREE.Mesh(sharedRingGeo, ringMat);
      ringMesh.position.set(x, y, frontZ + 0.004);
      activeBuildWing.add(ringMesh);

      const hitMesh = new THREE.Mesh(sharedKnobHitGeo, invisibleHitMat);
      hitMesh.position.set(x, y, frontZ + 0.04);
      activeBuildWing.add(hitMesh);
      activeBuildWing.add(knobGroup);

      const binding: KnobBinding = {
        kind: 'knob',
        moduleId,
        controlId,
        label,
        min,
        max,
        step,
        unit,
        getValue,
        group: knobGroup,
        hitMesh,
        ringMesh,
      };
      hitMesh.userData.binding = binding;
      interactives.push(binding);
      hitMeshes.push(hitMesh);
    }

    function addSwitch(
      cabinetX: number,
      moduleId: RackModuleId,
      yCenter: number,
      modH: number,
      xNorm: number,
      yNorm: number,
      accentNum: number,
      controlId: string,
      label: string,
      getValue: (p: RackParameters) => boolean
    ) {
      const x = cabinetX + (xNorm - 0.5) * panelW;
      const y = yCenter + (0.5 - yNorm) * modH;

      const base = new THREE.Mesh(sharedSwitchBaseGeo, chromeMat);
      base.position.set(x, y, frontZ + 0.01);
      activeBuildWing.add(base);

      const leverPivot = new THREE.Group();
      leverPivot.position.set(x, y, frontZ + 0.018);
      leverPivot.rotation.x = Math.PI / 2 - 0.42;
      const bat = new THREE.Mesh(sharedSwitchBatGeo, chromeMat);
      bat.castShadow = true;
      leverPivot.add(bat);
      activeBuildWing.add(leverPivot);

      const ledMat = new THREE.MeshStandardMaterial({
        color: accentNum,
        emissive: accentNum,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      });
      disposables.push(ledMat);
      const led = new THREE.Mesh(sharedLedGeo, ledMat);
      led.position.set(x, y + 0.055, frontZ + 0.008);
      activeBuildWing.add(led);

      const hitMesh = new THREE.Mesh(sharedSwitchHitGeo, invisibleHitMat);
      hitMesh.position.set(x, y, frontZ + 0.04);
      activeBuildWing.add(hitMesh);

      const binding: SwitchBinding = {
        kind: 'switch',
        moduleId,
        controlId,
        label,
        getValue,
        leverPivot,
        ledMat,
        hitMesh,
      };
      hitMesh.userData.binding = binding;
      interactives.push(binding);
      hitMeshes.push(hitMesh);
    }

    function addPad(
      cabinetX: number,
      moduleId: RackModuleId,
      yCenter: number,
      modH: number,
      xNorm: number,
      yNorm: number,
      controlId: string,
      label: string,
      action: PadBinding['action'],
      activeColor: number,
      idleColor = 0x3f4451
    ) {
      const x = cabinetX + (xNorm - 0.5) * panelW;
      const y = yCenter + (0.5 - yNorm) * modH;

      const ledMat = new THREE.MeshStandardMaterial({
        color: idleColor,
        emissive: activeColor,
        emissiveIntensity: 0.16,
        roughness: 0.28,
        metalness: 0.25,
      });
      disposables.push(ledMat);

      const pad = new THREE.Mesh(sharedPadGeo, ledMat);
      pad.position.set(x, y, frontZ + 0.016);
      pad.castShadow = true;
      activeBuildWing.add(pad);

      const binding: PadBinding = {
        kind: 'pad',
        moduleId,
        controlId,
        label,
        action,
        ledMat,
        activeColor,
        idleColor,
        hitMesh: pad,
      };
      pad.userData.binding = binding;
      interactives.push(binding);
      hitMeshes.push(pad);
    }

    const jackMap = new Map<JackId, JackBinding>();
    function addJack(
      cabinetX: number,
      moduleId: RackModuleId,
      yCenter: number,
      xNorm: number,
      jackId: JackId,
      direction: 'out' | 'in',
      label: string
    ) {
      const x = cabinetX + (xNorm - 0.5) * panelW;
      const y = yCenter - 0.03;

      const baseColor = direction === 'out' ? 0xf87171 : 0x38bdf8;
      const collarMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: direction === 'out' ? 0xef4444 : 0x38bdf8,
        emissiveIntensity: 0.08,
        roughness: 0.22,
        metalness: 0.85,
      });
      disposables.push(collarMat);

      const sleeve = new THREE.Mesh(sharedJackSleeveGeo, collarMat);
      sleeve.position.set(x, y, rearZ - 0.018);
      activeBuildWing.add(sleeve);

      const hole = new THREE.Mesh(sharedJackHoleGeo, knobBlackMat);
      hole.position.set(x, y, rearZ - 0.022);
      activeBuildWing.add(hole);

      const hitMesh = new THREE.Mesh(sharedJackHitGeo, invisibleHitMat);
      hitMesh.position.set(x, y, rearZ - 0.042);
      activeBuildWing.add(hitMesh);

      activeBuildWing.updateMatrixWorld(true);
      const worldAnchor = activeBuildWing.localToWorld(new THREE.Vector3(x, y, rearZ - 0.052));

      const binding: JackBinding = {
        kind: 'jack',
        jackId,
        direction,
        moduleId,
        label,
        worldAnchorLocal: worldAnchor,
        collarMat,
        hitMesh,
      };
      hitMesh.userData.binding = binding;
      jackMap.set(jackId, binding);
      interactives.push(binding);
      hitMeshes.push(hitMesh);
    }

    // --- Live Meters & Dynamic Visuals inside 3D Faceplates ---
    // Cabinet I Meters
    let ampVuNeedlePivot: THREE.Group | null = null;
    let tubeGlowMat: THREE.MeshStandardMaterial | null = null;
    const cmpLadderMats: Array<{ mat: THREE.MeshStandardMaterial; color: number }> = [];
    const expMeterMats: Array<{ mat: THREE.MeshStandardMaterial; color: number }> = [];
    let oledBarsGroup: THREE.Group | null = null;
    const oledBarMeshes: THREE.Mesh[] = [];

    // Cabinet II Meters
    const nullBarMeshes: THREE.Mesh[] = [];
    const spcBandMeshes: THREE.Mesh[] = [];
    let revVuNeedlePivot: THREE.Group | null = null;
    let cryoTubeGlowMat: THREE.MeshStandardMaterial | null = null;
    const nclLadderMats: Array<{ mat: THREE.MeshStandardMaterial; color: number }> = [];
    const zdbMeterMats: Array<{ mat: THREE.MeshStandardMaterial; color: number }> = [];

    // Cabinet III Meters & Animated Reels
    let tapeReelLeft: THREE.Group | null = null;
    let tapeReelRight: THREE.Group | null = null;
    const luxBarMeshes: THREE.Mesh[] = [];
    let excTubeGlowMat: THREE.MeshStandardMaterial | null = null;
    const imgCorrMats: Array<{ mat: THREE.MeshStandardMaterial; color: number }> = [];
    const finMeterMats: Array<{ mat: THREE.MeshStandardMaterial; color: number }> = [];

    // Cabinet IV Meters & Stereoscope Canvas
    let dacScopeCtx: CanvasRenderingContext2D | null = null;
    let dacScopeTex: THREE.CanvasTexture | null = null;
    const dacLBuf = new Float32Array(128);
    const dacRBuf = new Float32Array(128);
    const pkdBarMeshes: THREE.Mesh[] = [];
    const dstMatrixMats: Array<{ mat: THREE.MeshStandardMaterial; row: number; col: number }> = [];
    const agdLadderMats: Array<{ mat: THREE.MeshStandardMaterial; color: number }> = [];

    // Whole-Rack Inspection Bezel Frame (amber/cyan outline wrapping selected rack cabinet I-IV)
    const focusHighlightGroup = new THREE.Group();
    focusHighlightGroup.visible = false;
    const focusFrameGeo = new THREE.EdgesGeometry(
      new THREE.BoxGeometry(RACK_W + 0.24, 1, RACK_D + 0.16)
    );
    const focusFrameMat = new THREE.LineBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
    });
    const focusHighlightLines = new THREE.LineSegments(focusFrameGeo, focusFrameMat);
    focusHighlightGroup.add(focusHighlightLines);
    leftWingGroup.add(focusHighlightGroup);
    disposables.push(focusFrameGeo, focusFrameMat);

    MODULE_SPECS.forEach((spec) => {
      activeBuildWing = spec.cabIdx < 2 ? leftWingGroup : rightWingGroup;
      const isSilver = spec.faceTone === 'silver';
      const cx = spec.cabinetX;

      const boxGeo = new THREE.BoxGeometry(panelW, spec.height, RACK_D - 0.04);
      const boxMesh = new THREE.Mesh(boxGeo, chassisMat);
      boxMesh.position.set(cx, spec.yCenter, 0);
      boxMesh.castShadow = true;
      boxMesh.receiveShadow = true;
      activeBuildWing.add(boxMesh);
      chassisOcclusionMeshes.push(boxMesh);
      disposables.push(boxGeo);

      let dialMeta: Array<{ xNorm: number; yNorm: number; label: string }> = [];
      let switchMeta: Array<{ xNorm: number; yNorm: number; label: string }> = [];
      let rearMeta: Array<{ xNorm: number; label: string; dir: 'OUT' | 'IN' }> = [];

      if (spec.id === 'player') {
        dialMeta = [{ xNorm: 0.77, yNorm: 0.56, label: 'TRIM' }];
        switchMeta = [
          { xNorm: 0.90, yNorm: 0.54, label: 'LOOP' },
          { xNorm: 0.09, yNorm: 0.58, label: 'OPEN MP3' },
          { xNorm: 0.19, yNorm: 0.58, label: 'PLAY' },
          { xNorm: 0.29, yNorm: 0.58, label: '432Hz' },
          { xNorm: 0.39, yNorm: 0.58, label: 'MIC' },
        ];
        rearMeta = [{ xNorm: 0.78, label: 'PLAYER OUT', dir: 'OUT' }];

        addPad(cx, 'player', spec.yCenter, spec.height, 0.09, 0.54, 'openMp3Pad', 'Open MP3 / Audio', 'open_mp3', 0xf59e0b, 0x78350f);
        addPad(cx, 'player', spec.yCenter, spec.height, 0.19, 0.54, 'playPad', 'Play / Pause MP3', 'play_pause', 0x22c55e);
        addPad(cx, 'player', spec.yCenter, spec.height, 0.29, 0.54, 'dronePad', '432Hz Drone', 'drone', 0x38bdf8);
        addPad(cx, 'player', spec.yCenter, spec.height, 0.39, 0.54, 'micPad', 'Live Mic', 'mic', 0xef4444);
        addKnob(cx, 'player', spec.yCenter, spec.height, 0.77, 0.56, spec.accentNum, isSilver, 'inputTrim', 'Input Trim', 0.2, 2.0, 0.02, 'x', (p) => p.player.inputTrim);
        addSwitch(cx, 'player', spec.yCenter, spec.height, 0.90, 0.54, spec.accentNum, 'loop', 'Track Loop', (p) => p.player.loop);
        addJack(cx, 'player', spec.yCenter, 0.78, 'player_out', 'out', 'Player Output');

        oledBarsGroup = new THREE.Group();
        oledBarsGroup.position.set(cx + 0.16, spec.yCenter - 0.02, frontZ + 0.008);
        const bgGeo = new THREE.PlaneGeometry(0.42, 0.22);
        const bgMat = new THREE.MeshBasicMaterial({ color: 0x0c0904 });
        oledBarsGroup.add(new THREE.Mesh(bgGeo, bgMat));
        const barGeo = new THREE.BoxGeometry(0.015, 0.16, 0.008);
        disposables.push(bgGeo, bgMat, barGeo);
        for (let b = 0; b < 16; b++) {
          const barColor = b > 12 ? 0xf97316 : b > 8 ? 0xfbbf24 : 0x38bdf8;
          const barMat = new THREE.MeshBasicMaterial({ color: barColor });
          disposables.push(barMat);
          const bm = new THREE.Mesh(barGeo, barMat);
          bm.position.set(-0.18 + b * 0.024, -0.06, 0.004);
          oledBarsGroup.add(bm);
          oledBarMeshes.push(bm);
        }
        activeBuildWing.add(oledBarsGroup);
      } else if (spec.id === 'amp') {
        dialMeta = [
          { xNorm: 0.22, yNorm: 0.56, label: 'DRIVE' },
          { xNorm: 0.37, yNorm: 0.56, label: 'BIAS' },
          { xNorm: 0.52, yNorm: 0.56, label: 'OUTPUT' },
        ];
        switchMeta = [
          { xNorm: 0.09, yNorm: 0.54, label: 'POWER' },
          { xNorm: 0.65, yNorm: 0.54, label: 'HPF 75Hz' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'AMP IN', dir: 'IN' },
          { xNorm: 0.75, label: 'AMP OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'amp', spec.yCenter, spec.height, 0.09, 0.54, spec.accentNum, 'power', 'Amp Power', (p) => p.amp.power);
        addKnob(cx, 'amp', spec.yCenter, spec.height, 0.22, 0.56, spec.accentNum, isSilver, 'drive', 'Tube Drive', 0, 1, 0.01, '%', (p) => p.amp.drive);
        addKnob(cx, 'amp', spec.yCenter, spec.height, 0.37, 0.56, spec.accentNum, isSilver, 'bias', 'Tube Bias', -0.5, 0.5, 0.01, '', (p) => p.amp.bias);
        addKnob(cx, 'amp', spec.yCenter, spec.height, 0.52, 0.56, spec.accentNum, isSilver, 'outputGain', 'Amp Output', 0.2, 2.0, 0.02, 'x', (p) => p.amp.outputGain);
        addSwitch(cx, 'amp', spec.yCenter, spec.height, 0.65, 0.54, spec.accentNum, 'hpfEnabled', '75Hz HPF', (p) => p.amp.hpfEnabled);
        addJack(cx, 'amp', spec.yCenter, 0.25, 'amp_in', 'in', 'Amp Input');
        addJack(cx, 'amp', spec.yCenter, 0.75, 'amp_out', 'out', 'Amp Output');

        const vuFrameGeo = new THREE.BoxGeometry(0.42, 0.30, 0.024);
        const vuBackMat = new THREE.MeshStandardMaterial({
          color: 0xfef3c7,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.18,
          roughness: 0.48,
        });
        const vuFrame = new THREE.Mesh(vuFrameGeo, vuBackMat);
        vuFrame.position.set(cx + 0.69, spec.yCenter - 0.02, frontZ + 0.008);
        activeBuildWing.add(vuFrame);

        ampVuNeedlePivot = new THREE.Group();
        ampVuNeedlePivot.position.set(cx + 0.69, spec.yCenter - 0.12, frontZ + 0.025);
        const needleGeo = new THREE.BoxGeometry(0.008, 0.21, 0.005);
        needleGeo.translate(0, 0.105, 0);
        const needleMat = new THREE.MeshBasicMaterial({ color: 0xb91c1c });
        ampVuNeedlePivot.add(new THREE.Mesh(needleGeo, needleMat));
        activeBuildWing.add(ampVuNeedlePivot);

        const tubeGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.13, 14);
        tubeGlowMat = new THREE.MeshStandardMaterial({
          color: 0xfdba74,
          emissive: 0xf97316,
          emissiveIntensity: 0.8,
          roughness: 0.15,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeGlowMat);
        tubeMesh.position.set(cx + 0.95, spec.yCenter - 0.02, frontZ + 0.02);
        activeBuildWing.add(tubeMesh);

        disposables.push(vuFrameGeo, vuBackMat, needleGeo, needleMat, tubeGeo, tubeGlowMat);
      } else if (spec.id === 'compressor') {
        dialMeta = [
          { xNorm: 0.20, yNorm: 0.56, label: 'THRESH' },
          { xNorm: 0.33, yNorm: 0.56, label: 'RATIO' },
          { xNorm: 0.46, yNorm: 0.56, label: 'MAKEUP' },
          { xNorm: 0.60, yNorm: 0.56, label: 'GAP COND' },
          { xNorm: 0.74, yNorm: 0.56, label: 'WAVE RND' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'CMP ON' },
          { xNorm: 0.87, yNorm: 0.54, label: 'HYPER' },
        ];
        rearMeta = [
          { xNorm: 0.28, label: 'CMP IN', dir: 'IN' },
          { xNorm: 0.72, label: 'CMP OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'compressor', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Compressor Power', (p) => p.compressor.power);
        addKnob(cx, 'compressor', spec.yCenter, spec.height, 0.20, 0.56, spec.accentNum, isSilver, 'threshold', 'Threshold', -48, 0, 1, 'dB', (p) => p.compressor.threshold);
        addKnob(cx, 'compressor', spec.yCenter, spec.height, 0.33, 0.56, spec.accentNum, isSilver, 'ratio', 'Ratio', 1, 20, 0.5, ':1', (p) => p.compressor.ratio);
        addKnob(cx, 'compressor', spec.yCenter, spec.height, 0.46, 0.56, spec.accentNum, isSilver, 'makeupGain', 'Makeup Gain', 0.5, 2.5, 0.05, 'x', (p) => p.compressor.makeupGain);
        addKnob(cx, 'compressor', spec.yCenter, spec.height, 0.60, 0.56, spec.accentNum, isSilver, 'gapCondenseMaster', 'Gap Condense', 0, 1, 0.02, '%', (p) => (p.compressor.s1Condense + p.compressor.s2Condense + p.compressor.s3Condense) / 3);
        addKnob(cx, 'compressor', spec.yCenter, spec.height, 0.74, 0.56, spec.accentNum, isSilver, 'waveRoundMaster', 'Wave Round', 0, 1, 0.02, '%', (p) => (p.compressor.s1Round + p.compressor.s2Round + p.compressor.s3Round + p.compressor.s4SpliceRound) / 4);
        addSwitch(cx, 'compressor', spec.yCenter, spec.height, 0.87, 0.54, spec.accentNum, 'hyperEnabled', 'Hyper-Gap DSP', (p) => p.compressor.hyperEnabled);

        addJack(cx, 'compressor', spec.yCenter, 0.28, 'cmp_in', 'in', 'Compressor Input');
        addJack(cx, 'compressor', spec.yCenter, 0.72, 'cmp_out', 'out', 'Compressor Output');

        const ledBarGeo = new THREE.BoxGeometry(0.028, 0.019, 0.012);
        disposables.push(ledBarGeo);
        for (let i = 0; i < 8; i++) {
          const ledCol = i >= 6 ? 0xef4444 : i >= 4 ? 0xf59e0b : 0x38bdf8;
          const lm = new THREE.MeshStandardMaterial({
            color: ledCol,
            emissive: ledCol,
            emissiveIntensity: 0.1,
          });
          disposables.push(lm);
          cmpLadderMats.push({ mat: lm, color: ledCol });
          const lMesh = new THREE.Mesh(ledBarGeo, lm);
          lMesh.position.set(cx + 0.95, spec.yCenter - 0.18 + i * 0.045, frontZ + 0.01);
          activeBuildWing.add(lMesh);
        }
      } else if (spec.id === 'eq') {
        dialMeta = [
          { xNorm: 0.22, yNorm: 0.56, label: '60Hz LOW' },
          { xNorm: 0.37, yNorm: 0.56, label: '350Hz LM' },
          { xNorm: 0.52, yNorm: 0.56, label: '2.4k HM' },
          { xNorm: 0.67, yNorm: 0.56, label: '10k AIR' },
          { xNorm: 0.82, yNorm: 0.56, label: 'PRES Q' },
        ];
        switchMeta = [{ xNorm: 0.09, yNorm: 0.54, label: 'EQ IN' }];
        rearMeta = [
          { xNorm: 0.25, label: 'EQ IN', dir: 'IN' },
          { xNorm: 0.75, label: 'EQ OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'eq', spec.yCenter, spec.height, 0.09, 0.54, spec.accentNum, 'power', 'EQ Active', (p) => p.eq.power);
        addKnob(cx, 'eq', spec.yCenter, spec.height, 0.22, 0.56, spec.accentNum, isSilver, 'lowGain', '60Hz Low', -12, 12, 0.2, 'dB', (p) => p.eq.lowGain);
        addKnob(cx, 'eq', spec.yCenter, spec.height, 0.37, 0.56, spec.accentNum, isSilver, 'lowMidGain', '350Hz Low-Mid', -12, 12, 0.2, 'dB', (p) => p.eq.lowMidGain);
        addKnob(cx, 'eq', spec.yCenter, spec.height, 0.52, 0.56, spec.accentNum, isSilver, 'highMidGain', '2.4k High-Mid', -12, 12, 0.2, 'dB', (p) => p.eq.highMidGain);
        addKnob(cx, 'eq', spec.yCenter, spec.height, 0.67, 0.56, spec.accentNum, isSilver, 'highGain', '10kHz High', -12, 12, 0.2, 'dB', (p) => p.eq.highGain);
        addKnob(cx, 'eq', spec.yCenter, spec.height, 0.82, 0.56, spec.accentNum, isSilver, 'presenceQ', 'Presence Q', 0.4, 4.0, 0.05, '', (p) => p.eq.presenceQ);

        addJack(cx, 'eq', spec.yCenter, 0.25, 'eq_in', 'in', 'EQ Input');
        addJack(cx, 'eq', spec.yCenter, 0.75, 'eq_out', 'out', 'EQ Output');
      } else if (spec.id === 'exporter') {
        dialMeta = [{ xNorm: 0.22, yNorm: 0.56, label: 'MASTER' }];
        switchMeta = [
          { xNorm: 0.38, yNorm: 0.54, label: 'NORM' },
          { xNorm: 0.50, yNorm: 0.54, label: 'DITHER' },
          { xNorm: 0.65, yNorm: 0.58, label: '128K WAV' },
        ];
        rearMeta = [{ xNorm: 0.25, label: 'MASTER IN', dir: 'IN' }];

        addKnob(cx, 'exporter', spec.yCenter, spec.height, 0.22, 0.56, spec.accentNum, isSilver, 'masterVolume', 'Master Volume', 0, 1.5, 0.02, 'x', (p) => p.exporter.masterVolume);
        addSwitch(cx, 'exporter', spec.yCenter, spec.height, 0.38, 0.54, spec.accentNum, 'normalize', 'Peak Normalize', (p) => p.exporter.normalize);
        addSwitch(cx, 'exporter', spec.yCenter, spec.height, 0.50, 0.54, spec.accentNum, 'dither', 'TPDF Dither', (p) => p.exporter.dither);
        addPad(cx, 'exporter', spec.yCenter, spec.height, 0.65, 0.54, 'exportPad', 'Export 128k WAV', 'export_wav', 0xeab308, 0x713f12);
        addJack(cx, 'exporter', spec.yCenter, 0.25, 'exp_in', 'in', 'Exporter Input');

        const segGeo = new THREE.BoxGeometry(0.022, 0.034, 0.01);
        disposables.push(segGeo);
        for (let i = 0; i < 10; i++) {
          const segCol = i >= 8 ? 0xef4444 : i >= 6 ? 0xf59e0b : 0x22c55e;
          const sm = new THREE.MeshStandardMaterial({
            color: segCol,
            emissive: segCol,
            emissiveIntensity: 0.08,
          });
          disposables.push(sm);
          expMeterMats.push({ mat: sm, color: segCol });
          const m = new THREE.Mesh(segGeo, sm);
          m.position.set(cx + 0.76 + i * 0.03, spec.yCenter - 0.02, frontZ + 0.01);
          activeBuildWing.add(m);
        }
      } else if (spec.id === 'phaseNull') {
        dialMeta = [
          { xNorm: 0.34, yNorm: 0.56, label: 'CANCEL %' },
          { xNorm: 0.50, yNorm: 0.56, label: 'NULL FLR' },
          { xNorm: 0.66, yNorm: 0.56, label: '0dB FOCUS' },
        ];
        switchMeta = [
          { xNorm: 0.09, yNorm: 0.54, label: 'INV ON' },
          { xNorm: 0.21, yNorm: 0.54, label: '-180° POL' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'NULL IN', dir: 'IN' },
          { xNorm: 0.75, label: 'NULL OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'phaseNull', spec.yCenter, spec.height, 0.09, 0.54, spec.accentNum, 'power', 'Phase Null Power', (p) => p.phaseNull.power);
        addSwitch(cx, 'phaseNull', spec.yCenter, spec.height, 0.21, 0.54, spec.accentNum, 'polarityInvert', '-180° Invert', (p) => p.phaseNull.polarityInvert);
        addKnob(cx, 'phaseNull', spec.yCenter, spec.height, 0.34, 0.56, spec.accentNum, isSilver, 'cancelDepth', 'Cancel Depth', 0, 1, 0.02, '%', (p) => p.phaseNull.cancelDepth);
        addKnob(cx, 'phaseNull', spec.yCenter, spec.height, 0.50, 0.56, spec.accentNum, isSilver, 'nullFloor', 'Silence Null Floor', 0.002, 0.25, 0.002, '', (p) => p.phaseNull.nullFloor);
        addKnob(cx, 'phaseNull', spec.yCenter, spec.height, 0.66, 0.56, spec.accentNum, isSilver, 'zeroDbFocus', '0dB Pocket Focus', 0, 1, 0.02, '%', (p) => p.phaseNull.zeroDbFocus);
        addJack(cx, 'phaseNull', spec.yCenter, 0.25, 'null_in', 'in', 'Phase Null Input');
        addJack(cx, 'phaseNull', spec.yCenter, 0.75, 'null_out', 'out', 'Phase Null Output');

        // 4-Bar Phase Null Residual OLED
        const bgGeo = new THREE.PlaneGeometry(0.36, 0.22);
        const bgMat = new THREE.MeshBasicMaterial({ color: 0x061016 });
        const bgMesh = new THREE.Mesh(bgGeo, bgMat);
        bgMesh.position.set(cx + 0.79, spec.yCenter - 0.02, frontZ + 0.007);
        activeBuildWing.add(bgMesh);

        const barGeo = new THREE.BoxGeometry(0.042, 0.16, 0.008);
        disposables.push(bgGeo, bgMat, barGeo);
        for (let b = 0; b < 4; b++) {
          const barCol = b % 2 === 0 ? 0x06b6d4 : 0x38bdf8;
          const barMat = new THREE.MeshBasicMaterial({ color: barCol });
          disposables.push(barMat);
          const bm = new THREE.Mesh(barGeo, barMat);
          bm.position.set(cx + 0.69 + b * 0.068, spec.yCenter - 0.08, frontZ + 0.011);
          activeBuildWing.add(bm);
          nullBarMeshes.push(bm);
        }
      } else if (spec.id === 'acousticSpace') {
        dialMeta = [
          { xNorm: 0.21, yNorm: 0.56, label: 'WIDTH' },
          { xNorm: 0.35, yNorm: 0.56, label: 'LOW PAN' },
          { xNorm: 0.49, yNorm: 0.56, label: 'LM PAN' },
          { xNorm: 0.63, yNorm: 0.56, label: 'HM PAN' },
          { xNorm: 0.77, yNorm: 0.56, label: 'HI PAN' },
        ];
        switchMeta = [{ xNorm: 0.08, yNorm: 0.54, label: 'SPACE' }];
        rearMeta = [
          { xNorm: 0.25, label: 'SPACE IN', dir: 'IN' },
          { xNorm: 0.75, label: 'SPACE OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'acousticSpace', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Acoustic Space Power', (p) => p.acousticSpace.power);
        addKnob(cx, 'acousticSpace', spec.yCenter, spec.height, 0.21, 0.56, spec.accentNum, isSilver, 'roomWidth', 'Room Width', 0, 1.5, 0.02, 'x', (p) => p.acousticSpace.roomWidth);
        addKnob(cx, 'acousticSpace', spec.yCenter, spec.height, 0.35, 0.56, spec.accentNum, isSilver, 'low.pan', 'Low Band Pan', -1, 1, 0.02, '', (p) => p.acousticSpace.low.pan);
        addKnob(cx, 'acousticSpace', spec.yCenter, spec.height, 0.49, 0.56, spec.accentNum, isSilver, 'lowMid.pan', 'Low-Mid Pan', -1, 1, 0.02, '', (p) => p.acousticSpace.lowMid.pan);
        addKnob(cx, 'acousticSpace', spec.yCenter, spec.height, 0.63, 0.56, spec.accentNum, isSilver, 'highMid.pan', 'High-Mid Pan', -1, 1, 0.02, '', (p) => p.acousticSpace.highMid.pan);
        addKnob(cx, 'acousticSpace', spec.yCenter, spec.height, 0.77, 0.56, spec.accentNum, isSilver, 'high.pan', 'High Air Pan', -1, 1, 0.02, '', (p) => p.acousticSpace.high.pan);

        addJack(cx, 'acousticSpace', spec.yCenter, 0.25, 'spc_in', 'in', 'Acoustic Space Input');
        addJack(cx, 'acousticSpace', spec.yCenter, 0.75, 'spc_out', 'out', 'Acoustic Space Output');

        // 4 Separated Band Space Level Bars (LOW / LMID / HMID / HIGH)
        const sBgGeo = new THREE.PlaneGeometry(0.24, 0.24);
        const sBgMat = new THREE.MeshBasicMaterial({ color: 0x0d0a1a });
        const sBg = new THREE.Mesh(sBgGeo, sBgMat);
        sBg.position.set(cx + 0.91, spec.yCenter - 0.02, frontZ + 0.007);
        activeBuildWing.add(sBg);

        const sBarGeo = new THREE.BoxGeometry(0.032, 0.17, 0.008);
        const bandColors = [0x8b5cf6, 0x06b6d4, 0x10b981, 0xec4899];
        disposables.push(sBgGeo, sBgMat, sBarGeo);
        for (let b = 0; b < 4; b++) {
          const bmMat = new THREE.MeshBasicMaterial({ color: bandColors[b] });
          disposables.push(bmMat);
          const bm = new THREE.Mesh(sBarGeo, bmMat);
          bm.position.set(cx + 0.835 + b * 0.05, spec.yCenter - 0.08, frontZ + 0.011);
          activeBuildWing.add(bm);
          spcBandMeshes.push(bm);
        }
      } else if (spec.id === 'revAmp') {
        dialMeta = [
          { xNorm: 0.22, yNorm: 0.56, label: 'REV FREQ' },
          { xNorm: 0.37, yNorm: 0.56, label: 'NEG AMP' },
          { xNorm: 0.52, yNorm: 0.56, label: 'PIVOT Hz' },
        ];
        switchMeta = [
          { xNorm: 0.09, yNorm: 0.54, label: 'REV ON' },
          { xNorm: 0.65, yNorm: 0.54, label: '0dB CLAMP' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'REV IN', dir: 'IN' },
          { xNorm: 0.75, label: 'REV OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'revAmp', spec.yCenter, spec.height, 0.09, 0.54, spec.accentNum, 'power', 'Rev-Freq Amp Power', (p) => p.revAmp.power);
        addKnob(cx, 'revAmp', spec.yCenter, spec.height, 0.22, 0.56, spec.accentNum, isSilver, 'reverseFreq', 'Reverse Freq Tilt', 0, 1, 0.02, '%', (p) => p.revAmp.reverseFreq);
        addKnob(cx, 'revAmp', spec.yCenter, spec.height, 0.37, 0.56, spec.accentNum, isSilver, 'negAmpGainDb', 'Negative Silence Gain', 0, 24, 0.2, 'dB', (p) => p.revAmp.negAmpGainDb);
        addKnob(cx, 'revAmp', spec.yCenter, spec.height, 0.52, 0.56, spec.accentNum, isSilver, 'mirrorPivotHz', 'Mirror Pivot Hz', 200, 6000, 20, 'Hz', (p) => p.revAmp.mirrorPivotHz);
        addSwitch(cx, 'revAmp', spec.yCenter, spec.height, 0.65, 0.54, spec.accentNum, 'trueZeroClamp', 'True-0dB Clamp', (p) => p.revAmp.trueZeroClamp);

        addJack(cx, 'revAmp', spec.yCenter, 0.25, 'rev_in', 'in', 'Rev-Freq Input');
        addJack(cx, 'revAmp', spec.yCenter, 0.75, 'rev_out', 'out', 'Rev-Freq Output');

        // Cryo Cyan Backlit Zero-dB VU Meter
        const vuFrameGeo = new THREE.BoxGeometry(0.42, 0.30, 0.024);
        const vuBackMat = new THREE.MeshStandardMaterial({
          color: 0xcffafe,
          emissive: 0x06b6d4,
          emissiveIntensity: 0.22,
          roughness: 0.44,
        });
        const vuFrame = new THREE.Mesh(vuFrameGeo, vuBackMat);
        vuFrame.position.set(cx + 0.69, spec.yCenter - 0.02, frontZ + 0.008);
        activeBuildWing.add(vuFrame);

        revVuNeedlePivot = new THREE.Group();
        revVuNeedlePivot.position.set(cx + 0.69, spec.yCenter - 0.12, frontZ + 0.025);
        const needleGeo = new THREE.BoxGeometry(0.008, 0.21, 0.005);
        needleGeo.translate(0, 0.105, 0);
        const needleMat = new THREE.MeshBasicMaterial({ color: 0x083344 });
        revVuNeedlePivot.add(new THREE.Mesh(needleGeo, needleMat));
        activeBuildWing.add(revVuNeedlePivot);

        // Glowing cryo cyan/violet vacuum tube
        const tubeGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.13, 14);
        cryoTubeGlowMat = new THREE.MeshStandardMaterial({
          color: 0x67e8f9,
          emissive: 0x06b6d4,
          emissiveIntensity: 0.85,
          roughness: 0.14,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, cryoTubeGlowMat);
        tubeMesh.position.set(cx + 0.95, spec.yCenter - 0.02, frontZ + 0.02);
        activeBuildWing.add(tubeMesh);

        disposables.push(vuFrameGeo, vuBackMat, needleGeo, needleMat, tubeGeo, cryoTubeGlowMat);
      } else if (spec.id === 'negMaster') {
        dialMeta = [
          { xNorm: 0.28, yNorm: 0.56, label: 'NEG THR' },
          { xNorm: 0.41, yNorm: 0.56, label: 'INV RAT' },
          { xNorm: 0.54, yNorm: 0.56, label: '0dB LIFT' },
          { xNorm: 0.67, yNorm: 0.56, label: 'GATE FLR' },
          { xNorm: 0.80, yNorm: 0.56, label: 'CEIL 0dB' },
        ];
        switchMeta = [
          { xNorm: 0.07, yNorm: 0.54, label: 'NCL ON' },
          { xNorm: 0.17, yNorm: 0.54, label: 'INV GATE' },
        ];
        rearMeta = [
          { xNorm: 0.28, label: 'NCL IN', dir: 'IN' },
          { xNorm: 0.72, label: 'NCL OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'negMaster', spec.yCenter, spec.height, 0.07, 0.54, spec.accentNum, 'power', 'Neg Master Power', (p) => p.negMaster.power);
        addSwitch(cx, 'negMaster', spec.yCenter, spec.height, 0.17, 0.54, spec.accentNum, 'gateInvert', 'Inverse Silence Gate', (p) => p.negMaster.gateInvert);
        addKnob(cx, 'negMaster', spec.yCenter, spec.height, 0.28, 0.56, spec.accentNum, isSilver, 'negThreshold', 'Negative Threshold', -60, -3, 1, 'dB', (p) => p.negMaster.negThreshold);
        addKnob(cx, 'negMaster', spec.yCenter, spec.height, 0.41, 0.56, spec.accentNum, isSilver, 'invRatio', 'Inverse Ratio', 1, 20, 0.5, ':1', (p) => p.negMaster.invRatio);
        addKnob(cx, 'negMaster', spec.yCenter, spec.height, 0.54, 0.56, spec.accentNum, isSilver, 'silenceLift', 'Silence 0dB Lift', 0, 1, 0.02, '%', (p) => p.negMaster.silenceLift);
        addKnob(cx, 'negMaster', spec.yCenter, spec.height, 0.67, 0.56, spec.accentNum, isSilver, 'gateFloorDb', 'Gate Floor dB', -72, -12, 1, 'dB', (p) => p.negMaster.gateFloorDb);
        addKnob(cx, 'negMaster', spec.yCenter, spec.height, 0.80, 0.56, spec.accentNum, isSilver, 'limiterCeilingDb', '0dB Limiter Ceiling', -3, 0, 0.1, 'dB', (p) => p.negMaster.limiterCeilingDb);

        addJack(cx, 'negMaster', spec.yCenter, 0.28, 'ncl_in', 'in', 'Neg Master Input');
        addJack(cx, 'negMaster', spec.yCenter, 0.72, 'ncl_out', 'out', 'Neg Master Output');

        const nLedGeo = new THREE.BoxGeometry(0.028, 0.019, 0.012);
        disposables.push(nLedGeo);
        for (let i = 0; i < 8; i++) {
          const ledCol = i >= 6 ? 0xffffff : i >= 4 ? 0x06b6d4 : 0xec4899;
          const lm = new THREE.MeshStandardMaterial({
            color: ledCol,
            emissive: ledCol,
            emissiveIntensity: 0.1,
          });
          disposables.push(lm);
          nclLadderMats.push({ mat: lm, color: ledCol });
          const lMesh = new THREE.Mesh(nLedGeo, lm);
          lMesh.position.set(cx + 0.96, spec.yCenter - 0.18 + i * 0.045, frontZ + 0.01);
          activeBuildWing.add(lMesh);
        }
      } else if (spec.id === 'zeroDbBus') {
        dialMeta = [
          { xNorm: 0.36, yNorm: 0.56, label: 'PHASE' },
          { xNorm: 0.52, yNorm: 0.56, label: 'BUS TRIM' },
        ];
        switchMeta = [
          { xNorm: 0.09, yNorm: 0.54, label: 'BUS ON' },
          { xNorm: 0.22, yNorm: 0.54, label: '0dB LOCK' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'ZDB IN', dir: 'IN' },
          { xNorm: 0.75, label: 'ZDB OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'zeroDbBus', spec.yCenter, spec.height, 0.09, 0.54, spec.accentNum, 'power', 'Zero-dB Bus Power', (p) => p.zeroDbBus.power);
        addSwitch(cx, 'zeroDbBus', spec.yCenter, spec.height, 0.22, 0.54, spec.accentNum, 'trueZeroLock', 'True-0dB Reference Lock', (p) => p.zeroDbBus.trueZeroLock);
        addKnob(cx, 'zeroDbBus', spec.yCenter, spec.height, 0.36, 0.56, spec.accentNum, isSilver, 'phaseCoherence', 'Phase Coherence', -1, 1, 0.02, '', (p) => p.zeroDbBus.phaseCoherence);
        addKnob(cx, 'zeroDbBus', spec.yCenter, spec.height, 0.52, 0.56, spec.accentNum, isSilver, 'busTrim', 'Zero-dB Bus Trim', 0.2, 1.5, 0.02, 'x', (p) => p.zeroDbBus.busTrim);

        addJack(cx, 'zeroDbBus', spec.yCenter, 0.25, 'zdb_in', 'in', 'Zero-dB Bus Input');
        addJack(cx, 'zeroDbBus', spec.yCenter, 0.75, 'zdb_out', 'out', 'Zero-dB Bus Output');

        const segGeo = new THREE.BoxGeometry(0.022, 0.034, 0.01);
        disposables.push(segGeo);
        for (let i = 0; i < 10; i++) {
          const segCol = i >= 8 ? 0xffffff : i >= 5 ? 0x22d3ee : 0x8b5cf6;
          const sm = new THREE.MeshStandardMaterial({
            color: segCol,
            emissive: segCol,
            emissiveIntensity: 0.08,
          });
          disposables.push(sm);
          zdbMeterMats.push({ mat: sm, color: segCol });
          const m = new THREE.Mesh(segGeo, sm);
          m.position.set(cx + 0.74 + i * 0.03, spec.yCenter - 0.02, frontZ + 0.01);
          activeBuildWing.add(m);
        }
      } else if (spec.id === 'tapeSat') {
        dialMeta = [
          { xNorm: 0.28, yNorm: 0.56, label: 'WARMTH' },
          { xNorm: 0.42, yNorm: 0.56, label: 'SATURATE' },
          { xNorm: 0.56, yNorm: 0.56, label: 'FLUTTER' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'TAPE ON' },
          { xNorm: 0.17, yNorm: 0.54, label: '30 IPS' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'TAPE IN', dir: 'IN' },
          { xNorm: 0.75, label: 'TAPE OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'tapeSat', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Tape Deck Power', (p) => p.tapeSat.power);
        addSwitch(cx, 'tapeSat', spec.yCenter, spec.height, 0.17, 0.54, spec.accentNum, 'ips30', '30 / 15 IPS Speed', (p) => p.tapeSat.ips30);
        addKnob(cx, 'tapeSat', spec.yCenter, spec.height, 0.28, 0.56, spec.accentNum, isSilver, 'warmth', 'Tape Warmth', 0, 1, 0.02, '%', (p) => p.tapeSat.warmth);
        addKnob(cx, 'tapeSat', spec.yCenter, spec.height, 0.42, 0.56, spec.accentNum, isSilver, 'saturation', 'Tape Saturation', 0, 1, 0.02, '%', (p) => p.tapeSat.saturation);
        addKnob(cx, 'tapeSat', spec.yCenter, spec.height, 0.56, 0.56, spec.accentNum, isSilver, 'wowFlutter', 'Wow & Flutter', 0, 1, 0.02, '%', (p) => p.tapeSat.wowFlutter);
        addJack(cx, 'tapeSat', spec.yCenter, 0.25, 'tap_in', 'in', 'Tape Sat Input');
        addJack(cx, 'tapeSat', spec.yCenter, 0.75, 'tap_out', 'out', 'Tape Sat Output');

        // Spinning 3D Analog Tape Reels
        const reelDiscGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.022, 22);
        reelDiscGeo.rotateX(Math.PI / 2);
        const reelSpokeGeo = new THREE.BoxGeometry(0.18, 0.02, 0.028);
        const hubGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.03, 14);
        hubGeo.rotateX(Math.PI / 2);
        disposables.push(reelDiscGeo, reelSpokeGeo, hubGeo);

        tapeReelLeft = new THREE.Group();
        tapeReelLeft.position.set(cx + 0.65, spec.yCenter - 0.02, frontZ + 0.015);
        tapeReelLeft.add(new THREE.Mesh(reelDiscGeo, chromeMat));
        tapeReelLeft.add(new THREE.Mesh(reelSpokeGeo, knobBlackMat));
        tapeReelLeft.add(new THREE.Mesh(hubGeo, brassMat));
        activeBuildWing.add(tapeReelLeft);

        tapeReelRight = new THREE.Group();
        tapeReelRight.position.set(cx + 0.92, spec.yCenter - 0.02, frontZ + 0.015);
        tapeReelRight.add(new THREE.Mesh(reelDiscGeo, chromeMat));
        tapeReelRight.add(new THREE.Mesh(reelSpokeGeo, knobBlackMat));
        tapeReelRight.add(new THREE.Mesh(hubGeo, brassMat));
        activeBuildWing.add(tapeReelRight);
      } else if (spec.id === 'luxuryVerb') {
        dialMeta = [
          { xNorm: 0.30, yNorm: 0.56, label: 'MIX' },
          { xNorm: 0.44, yNorm: 0.56, label: 'DECAY' },
          { xNorm: 0.58, yNorm: 0.56, label: 'PRE-DLY' },
          { xNorm: 0.72, yNorm: 0.56, label: 'SHIMMER' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'HALL ON' },
          { xNorm: 0.18, yNorm: 0.54, label: 'SPREAD' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'LUX IN', dir: 'IN' },
          { xNorm: 0.75, label: 'LUX OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'luxuryVerb', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Luxury Verb Power', (p) => p.luxuryVerb.power);
        addSwitch(cx, 'luxuryVerb', spec.yCenter, spec.height, 0.18, 0.54, spec.accentNum, 'stereoSpread', 'Wide Hall Spread', (p) => p.luxuryVerb.stereoSpread);
        addKnob(cx, 'luxuryVerb', spec.yCenter, spec.height, 0.30, 0.56, spec.accentNum, isSilver, 'mix', 'Hall Wet Mix', 0, 0.85, 0.02, '%', (p) => p.luxuryVerb.mix);
        addKnob(cx, 'luxuryVerb', spec.yCenter, spec.height, 0.44, 0.56, spec.accentNum, isSilver, 'decaySec', 'Hall Decay Sec', 0.5, 5.5, 0.1, '', (p) => p.luxuryVerb.decaySec);
        addKnob(cx, 'luxuryVerb', spec.yCenter, spec.height, 0.58, 0.56, spec.accentNum, isSilver, 'preDelayMs', 'Pre-Delay ms', 0, 100, 2, '', (p) => p.luxuryVerb.preDelayMs);
        addKnob(cx, 'luxuryVerb', spec.yCenter, spec.height, 0.72, 0.56, spec.accentNum, isSilver, 'shimmer', 'Hall Shimmer', 0, 1, 0.02, '%', (p) => p.luxuryVerb.shimmer);
        addJack(cx, 'luxuryVerb', spec.yCenter, 0.25, 'lux_in', 'in', 'Luxury Hall Input');
        addJack(cx, 'luxuryVerb', spec.yCenter, 0.75, 'lux_out', 'out', 'Luxury Hall Output');

        const lBgGeo = new THREE.PlaneGeometry(0.30, 0.22);
        const lBgMat = new THREE.MeshBasicMaterial({ color: 0x161106 });
        const lBg = new THREE.Mesh(lBgGeo, lBgMat);
        lBg.position.set(cx + 0.88, spec.yCenter - 0.02, frontZ + 0.007);
        activeBuildWing.add(lBg);

        const lBarGeo = new THREE.BoxGeometry(0.028, 0.16, 0.008);
        disposables.push(lBgGeo, lBgMat, lBarGeo);
        for (let b = 0; b < 6; b++) {
          const lmMat = new THREE.MeshBasicMaterial({ color: b >= 4 ? 0xfef08a : 0xf59e0b });
          disposables.push(lmMat);
          const bm = new THREE.Mesh(lBarGeo, lmMat);
          bm.position.set(cx + 0.78 + b * 0.04, spec.yCenter - 0.08, frontZ + 0.011);
          activeBuildWing.add(bm);
          luxBarMeshes.push(bm);
        }
      } else if (spec.id === 'harmonicExciter') {
        dialMeta = [
          { xNorm: 0.30, yNorm: 0.56, label: 'TUNE Hz' },
          { xNorm: 0.44, yNorm: 0.56, label: 'HARM' },
          { xNorm: 0.58, yNorm: 0.56, label: 'SUB PCH' },
          { xNorm: 0.72, yNorm: 0.56, label: 'AIR dB' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'EXC ON' },
          { xNorm: 0.18, yNorm: 0.54, label: 'TRIODE' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'EXC IN', dir: 'IN' },
          { xNorm: 0.75, label: 'EXC OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'harmonicExciter', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Exciter Power', (p) => p.harmonicExciter.power);
        addSwitch(cx, 'harmonicExciter', spec.yCenter, spec.height, 0.18, 0.54, spec.accentNum, 'tubeOddEven', 'Triode / Pentode', (p) => p.harmonicExciter.tubeOddEven);
        addKnob(cx, 'harmonicExciter', spec.yCenter, spec.height, 0.30, 0.56, spec.accentNum, isSilver, 'tuneHz', 'Tune Hz', 1500, 8000, 50, 'Hz', (p) => p.harmonicExciter.tuneHz);
        addKnob(cx, 'harmonicExciter', spec.yCenter, spec.height, 0.44, 0.56, spec.accentNum, isSilver, 'harmonics', 'Harmonics', 0, 1, 0.02, '%', (p) => p.harmonicExciter.harmonics);
        addKnob(cx, 'harmonicExciter', spec.yCenter, spec.height, 0.58, 0.56, spec.accentNum, isSilver, 'subPunch', 'Sub Punch', 0, 1, 0.02, '%', (p) => p.harmonicExciter.subPunch);
        addKnob(cx, 'harmonicExciter', spec.yCenter, spec.height, 0.72, 0.56, spec.accentNum, isSilver, 'airGainDb', 'Air Gain dB', 0, 10, 0.2, 'dB', (p) => p.harmonicExciter.airGainDb);
        addJack(cx, 'harmonicExciter', spec.yCenter, 0.25, 'exc_in', 'in', 'Exciter Input');
        addJack(cx, 'harmonicExciter', spec.yCenter, 0.75, 'exc_out', 'out', 'Exciter Output');

        const eTubeGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.14, 14);
        excTubeGlowMat = new THREE.MeshStandardMaterial({
          color: 0xfed7aa,
          emissive: 0xd97706,
          emissiveIntensity: 0.85,
          roughness: 0.15,
        });
        const eTube = new THREE.Mesh(eTubeGeo, excTubeGlowMat);
        eTube.position.set(cx + 0.92, spec.yCenter - 0.02, frontZ + 0.02);
        activeBuildWing.add(eTube);
        disposables.push(eTubeGeo, excTubeGlowMat);
      } else if (spec.id === 'stereoImager') {
        dialMeta = [
          { xNorm: 0.30, yNorm: 0.56, label: 'WIDTH' },
          { xNorm: 0.44, yNorm: 0.56, label: 'MID dB' },
          { xNorm: 0.58, yNorm: 0.56, label: 'SIDE dB' },
          { xNorm: 0.72, yNorm: 0.56, label: 'MONO Hz' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'IMG ON' },
          { xNorm: 0.18, yNorm: 0.54, label: 'S-SOLO' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'IMG IN', dir: 'IN' },
          { xNorm: 0.75, label: 'IMG OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'stereoImager', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Imager Power', (p) => p.stereoImager.power);
        addSwitch(cx, 'stereoImager', spec.yCenter, spec.height, 0.18, 0.54, spec.accentNum, 'msSolo', 'Side Solo Monitor', (p) => p.stereoImager.msSolo);
        addKnob(cx, 'stereoImager', spec.yCenter, spec.height, 0.30, 0.56, spec.accentNum, isSilver, 'width', 'Stereo Width', 0, 2, 0.02, 'x', (p) => p.stereoImager.width);
        addKnob(cx, 'stereoImager', spec.yCenter, spec.height, 0.44, 0.56, spec.accentNum, isSilver, 'midGainDb', 'Mid Gain', -6, 6, 0.2, 'dB', (p) => p.stereoImager.midGainDb);
        addKnob(cx, 'stereoImager', spec.yCenter, spec.height, 0.58, 0.56, spec.accentNum, isSilver, 'sideGainDb', 'Side Gain', -6, 6, 0.2, 'dB', (p) => p.stereoImager.sideGainDb);
        addKnob(cx, 'stereoImager', spec.yCenter, spec.height, 0.72, 0.56, spec.accentNum, isSilver, 'lowMonoHz', 'Low Mono Hz', 40, 240, 5, 'Hz', (p) => p.stereoImager.lowMonoHz);
        addJack(cx, 'stereoImager', spec.yCenter, 0.25, 'img_in', 'in', 'Imager Input');
        addJack(cx, 'stereoImager', spec.yCenter, 0.75, 'img_out', 'out', 'Imager Output');

        const cSegGeo = new THREE.BoxGeometry(0.028, 0.024, 0.01);
        disposables.push(cSegGeo);
        for (let i = 0; i < 6; i++) {
          const cCol = i >= 4 ? 0x38bdf8 : i >= 2 ? 0x10b981 : 0xf59e0b;
          const cmMat = new THREE.MeshStandardMaterial({
            color: cCol,
            emissive: cCol,
            emissiveIntensity: 0.12,
          });
          disposables.push(cmMat);
          imgCorrMats.push({ mat: cmMat, color: cCol });
          const m = new THREE.Mesh(cSegGeo, cmMat);
          m.position.set(cx + 0.81 + i * 0.036, spec.yCenter - 0.02, frontZ + 0.01);
          activeBuildWing.add(m);
        }
      } else if (spec.id === 'luxuryMaster') {
        dialMeta = [
          { xNorm: 0.44, yNorm: 0.56, label: 'CEIL dB' },
          { xNorm: 0.58, yNorm: 0.56, label: 'GLOW %' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'FIN ON' },
          { xNorm: 0.19, yNorm: 0.54, label: 'DIM -12' },
          { xNorm: 0.30, yNorm: 0.54, label: 'MONO' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'FIN IN', dir: 'IN' },
          { xNorm: 0.75, label: 'FIN OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'luxuryMaster', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Reference Stage Power', (p) => p.luxuryMaster.power);
        addSwitch(cx, 'luxuryMaster', spec.yCenter, spec.height, 0.19, 0.54, spec.accentNum, 'dimSwitch', '-12dB Reference Dim', (p) => p.luxuryMaster.dimSwitch);
        addSwitch(cx, 'luxuryMaster', spec.yCenter, spec.height, 0.30, 0.54, spec.accentNum, 'monoCheck', 'Mono Phase Check', (p) => p.luxuryMaster.monoCheck);
        addKnob(cx, 'luxuryMaster', spec.yCenter, spec.height, 0.44, 0.56, spec.accentNum, isSilver, 'ceilingDb', 'Ceiling dB', -3, 0, 0.1, 'dB', (p) => p.luxuryMaster.ceilingDb);
        addKnob(cx, 'luxuryMaster', spec.yCenter, spec.height, 0.58, 0.56, spec.accentNum, isSilver, 'analogGlow', 'Velvet Glow', 0, 1, 0.02, '%', (p) => p.luxuryMaster.analogGlow);
        addJack(cx, 'luxuryMaster', spec.yCenter, 0.25, 'fin_in', 'in', 'Champagne Input');
        addJack(cx, 'luxuryMaster', spec.yCenter, 0.75, 'fin_out', 'out', 'Champagne Output');

        const fSegGeo = new THREE.BoxGeometry(0.022, 0.034, 0.01);
        disposables.push(fSegGeo);
        for (let i = 0; i < 10; i++) {
          const segCol = i >= 8 ? 0xf59e0b : 0xe8c488;
          const fm = new THREE.MeshStandardMaterial({
            color: segCol,
            emissive: segCol,
            emissiveIntensity: 0.08,
          });
          disposables.push(fm);
          finMeterMats.push({ mat: fm, color: segCol });
          const m = new THREE.Mesh(fSegGeo, fm);
          m.position.set(cx + 0.74 + i * 0.03, spec.yCenter - 0.02, frontZ + 0.01);
          activeBuildWing.add(m);
        }
      } else if (spec.id === 'dacStereoscope') {
        dialMeta = [
          { xNorm: 0.28, yNorm: 0.56, label: 'OVERSMP' },
          { xNorm: 0.41, yNorm: 0.56, label: 'LPF Hz' },
          { xNorm: 0.54, yNorm: 0.56, label: 'SCOPE' },
          { xNorm: 0.67, yNorm: 0.56, label: 'L/R BAL' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'DAC ON' },
          { xNorm: 0.17, yNorm: 0.54, label: 'INV R' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'DAC IN', dir: 'IN' },
          { xNorm: 0.75, label: 'DAC OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'dacStereoscope', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'D/A Stereoscope Power', (p) => p.dacStereoscope.power);
        addSwitch(cx, 'dacStereoscope', spec.yCenter, spec.height, 0.17, 0.54, spec.accentNum, 'phaseInvertR', 'Invert Right Phase', (p) => p.dacStereoscope.phaseInvertR);
        addKnob(cx, 'dacStereoscope', spec.yCenter, spec.height, 0.28, 0.56, spec.accentNum, isSilver, 'oversampleFactor', 'DAC Oversample', 1, 8, 1, 'x', (p) => p.dacStereoscope.oversampleFactor);
        addKnob(cx, 'dacStereoscope', spec.yCenter, spec.height, 0.41, 0.56, spec.accentNum, isSilver, 'reconstructCutoffHz', 'Recon LPF Hz', 6000, 21000, 250, 'Hz', (p) => p.dacStereoscope.reconstructCutoffHz);
        addKnob(cx, 'dacStereoscope', spec.yCenter, spec.height, 0.54, 0.56, spec.accentNum, isSilver, 'scopeGain', 'Stereoscope Gain', 0.4, 2.5, 0.05, 'x', (p) => p.dacStereoscope.scopeGain);
        addKnob(cx, 'dacStereoscope', spec.yCenter, spec.height, 0.67, 0.56, spec.accentNum, isSilver, 'balance', 'Stereo Balance', -1, 1, 0.02, '', (p) => p.dacStereoscope.balance);
        addJack(cx, 'dacStereoscope', spec.yCenter, 0.25, 'dac_in', 'in', 'DAC Stereoscope Input');
        addJack(cx, 'dacStereoscope', spec.yCenter, 0.75, 'dac_out', 'out', 'DAC Stereoscope Output');

        const scopeCanvas = document.createElement('canvas');
        scopeCanvas.width = 512;
        scopeCanvas.height = 256;
        dacScopeCtx = scopeCanvas.getContext('2d');
        dacScopeTex = new THREE.CanvasTexture(scopeCanvas);
        dacScopeTex.colorSpace = THREE.SRGBColorSpace;
        const scopeGeo = new THREE.PlaneGeometry(0.48, 0.30);
        const scopeMat = new THREE.MeshBasicMaterial({ map: dacScopeTex });
        const scopeMesh = new THREE.Mesh(scopeGeo, scopeMat);
        scopeMesh.position.set(cx + 0.78, spec.yCenter - 0.02, frontZ + 0.01);
        activeBuildWing.add(scopeMesh);
        disposables.push(dacScopeTex, scopeGeo, scopeMat);
      } else if (spec.id === 'peakDensity') {
        dialMeta = [
          { xNorm: 0.40, yNorm: 0.56, label: 'GATE THR' },
          { xNorm: 0.53, yNorm: 0.56, label: 'LIM CEIL' },
          { xNorm: 0.66, yNorm: 0.56, label: 'DENS TGT' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'PKD ON' },
          { xNorm: 0.18, yNorm: 0.54, label: 'A-GATE' },
          { xNorm: 0.28, yNorm: 0.54, label: 'A-LIMIT' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'PKD IN', dir: 'IN' },
          { xNorm: 0.75, label: 'PKD OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'peakDensity', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Peak Density Power', (p) => p.peakDensity.power);
        addSwitch(cx, 'peakDensity', spec.yCenter, spec.height, 0.18, 0.54, spec.accentNum, 'autoGateEnabled', 'Auto-Gate', (p) => p.peakDensity.autoGateEnabled);
        addSwitch(cx, 'peakDensity', spec.yCenter, spec.height, 0.28, 0.54, spec.accentNum, 'autoLimitEnabled', 'Auto-Limiter', (p) => p.peakDensity.autoLimitEnabled);
        addKnob(cx, 'peakDensity', spec.yCenter, spec.height, 0.40, 0.56, spec.accentNum, isSilver, 'gateThresholdDb', 'Auto-Gate dB', -68, -18, 1, 'dB', (p) => p.peakDensity.gateThresholdDb);
        addKnob(cx, 'peakDensity', spec.yCenter, spec.height, 0.53, 0.56, spec.accentNum, isSilver, 'limitCeilingDb', 'Auto-Limit Ceiling', -6, 0, 0.1, 'dB', (p) => p.peakDensity.limitCeilingDb);
        addKnob(cx, 'peakDensity', spec.yCenter, spec.height, 0.66, 0.56, spec.accentNum, isSilver, 'densityTargetPct', 'Density Target %', 25, 95, 1, '', (p) => p.peakDensity.densityTargetPct);
        addJack(cx, 'peakDensity', spec.yCenter, 0.25, 'pkd_in', 'in', 'Peak Density Input');
        addJack(cx, 'peakDensity', spec.yCenter, 0.75, 'pkd_out', 'out', 'Peak Density Output');

        const pBgGeo = new THREE.PlaneGeometry(0.46, 0.24);
        const pBgMat = new THREE.MeshBasicMaterial({ color: 0x061217 });
        const pBg = new THREE.Mesh(pBgGeo, pBgMat);
        pBg.position.set(cx + 0.81, spec.yCenter - 0.02, frontZ + 0.007);
        activeBuildWing.add(pBg);

        const pBarGeo = new THREE.BoxGeometry(0.032, 0.17, 0.008);
        disposables.push(pBgGeo, pBgMat, pBarGeo);
        for (let b = 0; b < 8; b++) {
          const bmCol = b >= 6 ? 0xf43f5e : b >= 4 ? 0xf59e0b : 0x06b6d4;
          const bmMat = new THREE.MeshBasicMaterial({ color: bmCol });
          disposables.push(bmMat);
          const bm = new THREE.Mesh(pBarGeo, bmMat);
          bm.position.set(cx + 0.63 + b * 0.05, spec.yCenter - 0.08, frontZ + 0.011);
          activeBuildWing.add(bm);
          pkdBarMeshes.push(bm);
        }
      } else if (spec.id === 'distortionMatrix') {
        dialMeta = [
          { xNorm: 0.32, yNorm: 0.56, label: 'SENSITIV' },
          { xNorm: 0.46, yNorm: 0.56, label: 'DRY AUD' },
          { xNorm: 0.60, yNorm: 0.56, label: 'OUT TRIM' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'DST ON' },
          { xNorm: 0.19, yNorm: 0.54, label: '3D LAYRS' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'DST IN', dir: 'IN' },
          { xNorm: 0.75, label: 'DST OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'distortionMatrix', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Distortion Matrix Power', (p) => p.distortionMatrix.power);
        addSwitch(cx, 'distortionMatrix', spec.yCenter, spec.height, 0.19, 0.54, spec.accentNum, 'showSignalLayers3D', '3D Signal Layers', (p) => p.distortionMatrix.showSignalLayers3D);
        addKnob(cx, 'distortionMatrix', spec.yCenter, spec.height, 0.32, 0.56, spec.accentNum, isSilver, 'auditSensitivity', 'Audit Sensitivity', 0.3, 2.0, 0.05, 'x', (p) => p.distortionMatrix.auditSensitivity);
        addKnob(cx, 'distortionMatrix', spec.yCenter, spec.height, 0.46, 0.56, spec.accentNum, isSilver, 'dryBlend', 'Dry MP3 Audit', 0, 1, 0.02, '%', (p) => p.distortionMatrix.dryBlend);
        addKnob(cx, 'distortionMatrix', spec.yCenter, spec.height, 0.60, 0.56, spec.accentNum, isSilver, 'outputTrim', 'Matrix Out Trim', 0.5, 1.5, 0.02, 'x', (p) => p.distortionMatrix.outputTrim);
        addJack(cx, 'distortionMatrix', spec.yCenter, 0.25, 'dst_in', 'in', 'Distortion Matrix Input');
        addJack(cx, 'distortionMatrix', spec.yCenter, 0.75, 'dst_out', 'out', 'Distortion Matrix Output');

        const cellGeo = new THREE.BoxGeometry(0.068, 0.042, 0.012);
        const rowColors = [0xf43f5e, 0x34d399, 0x22d3ee, 0xa855f7];
        disposables.push(cellGeo);
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            const colHex = rowColors[r];
            const mMat = new THREE.MeshStandardMaterial({
              color: colHex,
              emissive: colHex,
              emissiveIntensity: 0.14,
              roughness: 0.25,
            });
            disposables.push(mMat);
            dstMatrixMats.push({ mat: mMat, row: r, col: c });
            const cell = new THREE.Mesh(cellGeo, mMat);
            cell.position.set(cx + 0.66 + c * 0.088, spec.yCenter + 0.08 - r * 0.058, frontZ + 0.012);
            activeBuildWing.add(cell);
          }
        }
      } else if (spec.id === 'autoGuard') {
        dialMeta = [
          { xNorm: 0.36, yNorm: 0.56, label: 'CLAMP dB' },
          { xNorm: 0.54, yNorm: 0.56, label: 'CREST TGT' },
        ];
        switchMeta = [
          { xNorm: 0.08, yNorm: 0.54, label: 'GRD ON' },
          { xNorm: 0.20, yNorm: 0.54, label: 'SMT HLD' },
        ];
        rearMeta = [
          { xNorm: 0.25, label: 'AGD IN', dir: 'IN' },
          { xNorm: 0.75, label: 'AGD OUT', dir: 'OUT' },
        ];

        addSwitch(cx, 'autoGuard', spec.yCenter, spec.height, 0.08, 0.54, spec.accentNum, 'power', 'Auto-Guard Clamp Power', (p) => p.autoGuard.power);
        addSwitch(cx, 'autoGuard', spec.yCenter, spec.height, 0.20, 0.54, spec.accentNum, 'smartHold', 'Smart Crest Hold', (p) => p.autoGuard.smartHold);
        addKnob(cx, 'autoGuard', spec.yCenter, spec.height, 0.36, 0.56, spec.accentNum, isSilver, 'clampCeilingDb', 'Clamp Ceiling dB', -6, 0, 0.1, 'dB', (p) => p.autoGuard.clampCeilingDb);
        addKnob(cx, 'autoGuard', spec.yCenter, spec.height, 0.54, 0.56, spec.accentNum, isSilver, 'crestTargetDb', 'Crest Target dB', 4, 18, 0.2, 'dB', (p) => p.autoGuard.crestTargetDb);
        addJack(cx, 'autoGuard', spec.yCenter, 0.25, 'agd_in', 'in', 'Auto-Guard Input');
        addJack(cx, 'autoGuard', spec.yCenter, 0.75, 'agd_out', 'out', 'Auto-Guard Output');

        const aLedGeo = new THREE.BoxGeometry(0.028, 0.024, 0.01);
        disposables.push(aLedGeo);
        for (let i = 0; i < 8; i++) {
          const aCol = i >= 6 ? 0xf59e0b : 0x38bdf8;
          const am = new THREE.MeshStandardMaterial({
            color: aCol,
            emissive: aCol,
            emissiveIntensity: 0.1,
          });
          disposables.push(am);
          agdLadderMats.push({ mat: am, color: aCol });
          const lm = new THREE.Mesh(aLedGeo, am);
          lm.position.set(cx + 0.70 + i * 0.036, spec.yCenter - 0.02, frontZ + 0.01);
          activeBuildWing.add(lm);
        }
      }

      const frontTex = createFaceplateTexture(
        spec.code,
        spec.title,
        spec.faceTone,
        spec.accentHex,
        dialMeta,
        switchMeta
      );
      frontTex.anisotropy = maxAnisotropy;
      const frontMat = new THREE.MeshStandardMaterial({
        map: frontTex,
        roughness: isSilver ? 0.28 : 0.48,
        metalness: isSilver ? 0.72 : 0.45,
      });
      const frontPlaneGeo = new THREE.PlaneGeometry(panelW, spec.height);
      const frontPlate = new THREE.Mesh(frontPlaneGeo, frontMat);
      frontPlate.position.set(cx, spec.yCenter, frontZ - 0.002);
      activeBuildWing.add(frontPlate);

      // Module click plane for Frontal Fixed Display Mode (checked after knobs/switches/pads)
      const moduleHit = new THREE.Mesh(frontPlaneGeo, invisibleHitMat);
      moduleHit.position.set(cx, spec.yCenter, frontZ + 0.001);
      moduleHit.userData.binding = {
        kind: 'module',
        moduleId: spec.id,
        cabIdx: spec.cabIdx,
        code: spec.code,
        title: spec.title,
        cabinetX: cx,
        yCenter: spec.yCenter,
        height: spec.height,
      } satisfies ModuleHitBinding;
      activeBuildWing.add(moduleHit);
      moduleHitMeshes.push(moduleHit);

      const rearTex = createRearPatchbayTexture(spec.code, spec.accentHex, rearMeta);
      rearTex.anisotropy = maxAnisotropy;
      const rearMat = new THREE.MeshStandardMaterial({
        map: rearTex,
        roughness: 0.52,
        metalness: 0.42,
      });
      const rearPlate = new THREE.Mesh(frontPlaneGeo, rearMat);
      rearPlate.rotation.y = Math.PI;
      rearPlate.position.set(cx, spec.yCenter, rearZ + 0.002);
      activeBuildWing.add(rearPlate);

      disposables.push(frontTex, frontMat, frontPlaneGeo, rearTex, rearMat);
    });

    // Cabinet IV Lower Bay Filler: Regulated Power Conditioner + Louvered Rack Storage Drawer
    {
      const fillerY = 0.72;
      const fillerH = 0.74;
      const fillerBodyGeo = new THREE.BoxGeometry(panelW, fillerH, RACK_D - 0.04);
      const fillerBody = new THREE.Mesh(fillerBodyGeo, chassisMat);
      fillerBody.position.set(CAB4_X, fillerY, 0);
      fillerBody.castShadow = true;
      fillerBody.receiveShadow = true;
      rightWingGroup.add(fillerBody);
      chassisOcclusionMeshes.push(fillerBody);

      const ventTex = createFaceplateTexture(
        'PWR-20',
        'REGULATED POWER & STUDIO STORAGE BAY',
        'obsidian',
        '#f59e0b',
        [],
        [
          { xNorm: 0.14, yNorm: 0.22, label: '120V AC LOCK' },
          { xNorm: 0.86, yNorm: 0.22, label: 'VENT LOUVERS' },
        ]
      );
      ventTex.anisotropy = maxAnisotropy;
      const ventFrontMat = new THREE.MeshStandardMaterial({
        map: ventTex,
        roughness: 0.44,
        metalness: 0.55,
      });
      const ventGeo = new THREE.PlaneGeometry(panelW, fillerH);
      const ventFront = new THREE.Mesh(ventGeo, ventFrontMat);
      ventFront.position.set(CAB4_X, fillerY, frontZ - 0.001);
      rightWingGroup.add(ventFront);

      // Louvered ventilation ribs + Brushed Drawer Handle Bar + Amber AC Power LED
      const slatGeo = new THREE.BoxGeometry(panelW - 0.34, 0.022, 0.014);
      for (let s = 0; s < 4; s++) {
        const rib = new THREE.Mesh(slatGeo, trimRailMat);
        rib.position.set(CAB4_X, fillerY + 0.08 - s * 0.055, frontZ + 0.008);
        rightWingGroup.add(rib);
      }
      const handleBarGeo = new THREE.BoxGeometry(0.68, 0.036, 0.055);
      const handleBar = new THREE.Mesh(handleBarGeo, chromeMat);
      handleBar.position.set(CAB4_X, fillerY - 0.2, frontZ + 0.028);
      rightWingGroup.add(handleBar);

      const pwrLedMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.15,
      });
      const pwrLed = new THREE.Mesh(sharedLedGeo, pwrLedMat);
      pwrLed.position.set(CAB4_X - panelW * 0.4, fillerY + 0.22, frontZ + 0.01);
      rightWingGroup.add(pwrLed);

      disposables.push(fillerBodyGeo, ventTex, ventFrontMat, ventGeo, slatGeo, handleBarGeo, pwrLedMat);
    }

    // --- BACK-RIGHT CLIENT LOUNGE SPECTRAL STAGE: 4-LAYER 3D SIGNAL DISTORTION MATRIX ---
    const leftBayGroup = new THREE.Group();
    leftBayGroup.position.set(5.4, 0, 4.45);
    leftBayGroup.rotation.y = -Math.PI * 0.14;
    scene.add(leftBayGroup);

    const holoPedGeo = new THREE.CylinderGeometry(1.15, 1.38, 0.88, 6);
    const holoPedMat = new THREE.MeshStandardMaterial({
      color: 0x101218,
      roughness: 0.4,
      metalness: 0.58,
    });
    const holoPed = new THREE.Mesh(holoPedGeo, holoPedMat);
    holoPed.position.set(0, 0.44, 0);
    holoPed.castShadow = true;
    holoPed.receiveShadow = true;
    leftBayGroup.add(holoPed);

    const holoRingGeo = new THREE.CylinderGeometry(1.22, 1.22, 0.045, 6);
    const holoRing = new THREE.Mesh(holoRingGeo, honeycombEnv.amberLedMat);
    holoRing.position.set(0, 0.89, 0);
    leftBayGroup.add(holoRing);
    disposables.push(holoPedGeo, holoPedMat, holoRingGeo);

    const distortionLayersGroup = new THREE.Group();
    distortionLayersGroup.position.set(0, 1.75, 0);
    distortionLayersGroup.rotation.x = 0.18;
    distortionLayersGroup.scale.setScalar(0.42);
    leftBayGroup.add(distortionLayersGroup);

    const layerDefs = [
      { z: -0.42, y: -0.18, color: 0xe4e4e7, opacity: 0.22 },
      { z: -0.14, y: -0.06, color: 0x34d399, opacity: 0.28 },
      { z: 0.14, y: 0.06, color: 0xf43f5e, opacity: 0.30 },
      { z: 0.42, y: 0.18, color: 0x22d3ee, opacity: 0.30 },
    ];
    const distortionLayerGeos: Array<{
      ribbonGeo: THREE.PlaneGeometry;
      lineGeo: THREE.BufferGeometry;
    }> = [];

    layerDefs.forEach((ld) => {
      const ribbonGeo = new THREE.PlaneGeometry(10.0, 0.72, 63, 1);
      const ribbonMat = new THREE.MeshBasicMaterial({
        color: ld.color,
        transparent: true,
        opacity: ld.opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
      ribbonMesh.position.set(0, ld.y, ld.z);
      distortionLayersGroup.add(ribbonMesh);

      const linePositions = new Float32Array(64 * 3);
      for (let i = 0; i < 64; i++) {
        linePositions[i * 3] = THREE.MathUtils.lerp(-5.0, 5.0, i / 63);
        linePositions[i * 3 + 1] = 0;
        linePositions[i * 3 + 2] = 0.004;
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: ld.color,
        transparent: true,
        opacity: 0.92,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.position.set(0, ld.y, ld.z);
      distortionLayersGroup.add(line);

      distortionLayerGeos.push({ ribbonGeo, lineGeo });
      disposables.push(ribbonGeo, ribbonMat, lineGeo, lineMat);
    });

    // --- Real Moving Verlet Physics Patch Cables (hidden cleanly by default; toggleable in Patchbay) ---
    const cableGroup = new THREE.Group();
    cableGroup.visible = Boolean(showCablesRef.current);
    rackGroup.add(cableGroup);

    interface ActiveCableMesh {
      cableId: string;
      from: OutputJackId;
      to: InputJackId;
      nodes: THREE.Vector3[];
      prevNodes: THREE.Vector3[];
      restLen: number;
      curve: THREE.CatmullRomCurve3;
      tubeGeo: THREE.BufferGeometry;
      tubeMesh: THREE.Mesh;
      tubeMat: THREE.MeshStandardMaterial;
      plugA: THREE.Mesh;
      plugB: THREE.Mesh;
      plugMat: THREE.MeshStandardMaterial;
      beads: THREE.InstancedMesh;
      beadMat: THREE.MeshBasicMaterial;
      phaseOffset: number;
      isDetachedTail?: boolean;
    }

    const activeCableMeshes: ActiveCableMesh[] = [];
    const cableHitMeshes: THREE.Mesh[] = [];
    const plugGeo = new THREE.CylinderGeometry(0.030, 0.036, 0.10, 14);
    plugGeo.rotateX(Math.PI / 2);
    const beadGeo = new THREE.SphereGeometry(0.025, 10, 10);
    const BEADS_PER_CABLE = 14;
    disposables.push(plugGeo, beadGeo);

    const dragNodes: THREE.Vector3[] = [];
    const dragPrevNodes: THREE.Vector3[] = [];
    for (let i = 0; i < CABLE_NODE_COUNT; i++) {
      dragNodes.push(new THREE.Vector3(0, 2, rearZ - 0.2));
      dragPrevNodes.push(new THREE.Vector3(0, 2, rearZ - 0.2));
    }
    const dragCurve = new THREE.CatmullRomCurve3(dragNodes);
    const dragTubeGeo = createDynamicCableGeometry();
    const dragTubeMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x06b6d4,
      emissiveIntensity: 0.25,
      roughness: 0.35,
      metalness: 0.25,
    });
    const dragTubeMesh = new THREE.Mesh(dragTubeGeo, dragTubeMat);
    dragTubeMesh.visible = false;
    cableGroup.add(dragTubeMesh);

    const dragPlugLoose = new THREE.Mesh(plugGeo, brassMat);
    dragPlugLoose.visible = false;
    cableGroup.add(dragPlugLoose);
    disposables.push(dragTubeGeo, dragTubeMat);

    function initVerletChain(
      pStart: THREE.Vector3,
      pEnd: THREE.Vector3,
      idx: number
    ): { nodes: THREE.Vector3[]; prevNodes: THREE.Vector3[]; restLen: number } {
      const dist = pStart.distanceTo(pEnd);
      const isCrossWing = Math.hypot(pStart.x - pEnd.x, pStart.z - pEnd.z) > 4.2;
      const sag = isCrossWing ? 0.85 + (idx % 3) * 0.14 : 0.24 + dist * 0.22 + (idx % 3) * 0.05;
      const totalLen = Math.max(dist * (isCrossWing ? 1.12 : 1.22) + 0.36, 0.72);
      const restLen = totalLen / (CABLE_NODE_COUNT - 1);

      const nodes: THREE.Vector3[] = [];
      const prevNodes: THREE.Vector3[] = [];
      for (let i = 0; i < CABLE_NODE_COUNT; i++) {
        const t = i / (CABLE_NODE_COUNT - 1);
        const arc = Math.sin(t * Math.PI);
        const sideKick = isCrossWing ? 0 : (pStart.x < 0 ? -1 : 1) * 0.22;
        const x =
          THREE.MathUtils.lerp(pStart.x, pEnd.x, t) +
          arc * (sideKick + ((idx % 2 === 0 ? 1 : -1) * 0.04));
        const y = Math.max(0.08, THREE.MathUtils.lerp(pStart.y, pEnd.y, t) - arc * sag);
        const z = THREE.MathUtils.lerp(pStart.z, pEnd.z, t) - arc * (isCrossWing ? 0.55 : 0.12);
        const pt = new THREE.Vector3(x, y, z);
        nodes.push(pt);
        prevNodes.push(pt.clone().add(new THREE.Vector3(0, 0.01, -0.01)));
      }
      return { nodes, prevNodes, restLen };
    }

    function rebuildCableMeshes(list: PatchCable[]) {
      cableHitMeshes.length = 0;
      for (const cm of activeCableMeshes) {
        cableGroup.remove(cm.tubeMesh);
        cableGroup.remove(cm.plugA);
        cableGroup.remove(cm.plugB);
        cableGroup.remove(cm.beads);
        cm.tubeGeo.dispose();
        cm.tubeMat.dispose();
        cm.plugMat.dispose();
        cm.beadMat.dispose();
      }
      activeCableMeshes.length = 0;

      list.forEach((cable, idx) => {
        const jA = jackMap.get(cable.from);
        const jB = jackMap.get(cable.to);
        if (!jA || !jB) return;

        const pStart = jA.worldAnchorLocal.clone();
        const pEnd = jB.worldAnchorLocal.clone();
        const { nodes, prevNodes, restLen } = initVerletChain(pStart, pEnd, idx);
        const curve = new THREE.CatmullRomCurve3(nodes);
        const tubeGeo = createDynamicCableGeometry();
        updateDynamicCableGeometry(tubeGeo, curve, 0.020);

        const cableColor = CABLE_COLORS[cable.tone] ?? 0xf59e0b;
        const tubeMat = new THREE.MeshStandardMaterial({
          color: cableColor,
          roughness: 0.36,
          metalness: 0.22,
        });
        const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
        tubeMesh.castShadow = true;
        tubeMesh.userData.binding = {
          kind: 'cable',
          cableId: cable.id,
          from: cable.from,
          to: cable.to,
          part: 'tube',
        } satisfies CableHitBinding;
        cableGroup.add(tubeMesh);
        cableHitMeshes.push(tubeMesh);

        const plugMat = new THREE.MeshStandardMaterial({
          color: cableColor,
          emissive: cableColor,
          emissiveIntensity: 0.1,
          roughness: 0.22,
          metalness: 0.72,
        });
        const plugA = new THREE.Mesh(plugGeo, plugMat);
        plugA.position.copy(pStart);
        plugA.userData.binding = {
          kind: 'cable',
          cableId: cable.id,
          from: cable.from,
          to: cable.to,
          part: 'plugA',
        } satisfies CableHitBinding;

        const plugB = new THREE.Mesh(plugGeo, plugMat);
        plugB.position.copy(pEnd);
        plugB.userData.binding = {
          kind: 'cable',
          cableId: cable.id,
          from: cable.from,
          to: cable.to,
          part: 'plugB',
        } satisfies CableHitBinding;

        cableGroup.add(plugA, plugB);
        cableHitMeshes.push(plugA, plugB);

        const beadMat = new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
        });
        const beads = new THREE.InstancedMesh(beadGeo, beadMat, BEADS_PER_CABLE);
        beads.frustumCulled = false;
        cableGroup.add(beads);

        activeCableMeshes.push({
          cableId: cable.id,
          from: cable.from,
          to: cable.to,
          nodes,
          prevNodes,
          restLen,
          curve,
          tubeGeo,
          tubeMesh,
          tubeMat,
          plugA,
          plugB,
          plugMat,
          beads,
          beadMat,
          phaseOffset: idx * 0.27,
        });
      });
    }

    let lastCableSig = '';

    // --- Raycasting, FPS Look/Move, SSL Console Dragging & Rear Patchbay Interaction ---
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const localRearPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, 0, rearZ - 0.34)
    );
    const worldRearPlane = new THREE.Plane();
    const _planeHit = new THREE.Vector3();
    const _camLocal = new THREE.Vector3();
    const _tmpDir = new THREE.Vector3();

    const computeWholeRackCameraTarget = (cabIdx: number) => {
      const wingGroup = cabIdx < 2 ? leftWingGroup : rightWingGroup;
      const cabX = cabIdx % 2 === 0 ? -1.42 : 1.42;
      wingGroup.updateMatrixWorld(true);
      const center = new THREE.Vector3(cabX, RACK_H * 0.48 + 0.14, 0);
      const frontPt = new THREE.Vector3(cabX, RACK_H * 0.48 + 0.14, RACK_D * 0.5 + 0.02);
      wingGroup.localToWorld(center);
      wingGroup.localToWorld(frontPt);
      const normal = frontPt.sub(center).normalize();

      const aspect = Math.max(0.36, camera.aspect);
      const targetFov = aspect < 0.78 ? 64 : 48;
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }

      const rackScale = 0.78;
      const visW = (RACK_W + 0.76) * rackScale;
      const visH = (RACK_H + 1.28) * rackScale;
      const vFov = THREE.MathUtils.degToRad(camera.fov);
      const distV = (visH * 0.72) / Math.tan(vFov * 0.5);
      const distH = (visW * 0.66) / (Math.tan(vFov * 0.5) * aspect);
      const dist = THREE.MathUtils.clamp(Math.max(distV, distH), 4.1, 7.6);

      const pos = center.clone().addScaledVector(normal, dist);
      const dir = center.clone().sub(pos).normalize();
      const targetYaw = Math.atan2(-dir.x, -dir.z);
      const targetPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
      return { pos, yaw: targetYaw, pitch: targetPitch };
    };

    const setCameraGoalPoint = (
      pos: THREE.Vector3,
      look: THREE.Vector3,
      mode: 'preset' | 'side' | 'rack' | 'booth' | 'couch'
    ) => {
      _tmpDir.subVectors(look, pos).normalize();
      camGoal.pos.copy(pos);
      camGoal.yaw = Math.atan2(-_tmpDir.x, -_tmpDir.z);
      camGoal.pitch = Math.asin(THREE.MathUtils.clamp(_tmpDir.y, -0.95, 0.95));
      camGoal.mode = mode;
      camGoal.active = true;
    };

    const computeSeatedSideGoal = (side: StudioSide) => {
      const aspect = Math.max(0.36, camera.aspect);
      // Use wider FOV in portrait instead of backing the seated camera through the studio room
      const targetFov = aspect < 0.78 ? 70 : 48;
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
      const isPortrait = aspect < 0.78;
      const pos = new THREE.Vector3(
        CHAIR_POS.x,
        isPortrait ? 1.44 : 1.36,
        CHAIR_POS.z + (isPortrait ? 0.45 : 0.06)
      );

      if (side === 'center') {
        const topPos = new THREE.Vector3(
          CHAIR_POS.x,
          isPortrait ? 1.86 : 1.78,
          CHAIR_POS.z + (isPortrait ? 0.25 : -0.14)
        );
        const look = new THREE.Vector3(0, 0.88, -1.52);
        return { pos: topPos, look };
      }

      if (side === 'left') {
        // Left Wing Cab I & II + Crystal Glass Piano + Recording Booth view
        const look = new THREE.Vector3(-4.95, 1.82, 0.95);
        return { pos, look };
      }

      // 'right': Right Wing Cab III & IV + Spectral Lounge Pedestal
      const look = new THREE.Vector3(4.95, 1.82, 0.95);
      return { pos, look };
    };

    const applyCouchGoal = (target: CouchFocusTarget) => {
      const aspect = Math.max(0.36, camera.aspect);
      const targetFov = aspect < 0.78 ? 66 : 52;
      if (Math.abs(camera.fov - targetFov) > 0.2) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
      const lookTarget =
        honeycombEnv.couchLookTargets[target] ?? honeycombEnv.couchLookTargets.studio;
      setCameraGoalPoint(honeycombEnv.couchCamPosWorld, lookTarget, 'couch');
    };

    const applyPresetGoal = (preset: CameraPreset) => {
      if (preset === 'rear') {
        setCameraGoalPoint(
          new THREE.Vector3(0, 2.55, -5.8),
          new THREE.Vector3(0, 1.85, 0.5),
          'preset'
        );
      } else if (preset === 'front') {
        setCameraGoalPoint(
          new THREE.Vector3(0, 2.25, 6.2),
          new THREE.Vector3(0, 1.72, -0.4),
          'preset'
        );
      } else if (preset === 'ssl_zoom') {
        setCameraGoalPoint(
          new THREE.Vector3(0, 1.56, -0.05),
          new THREE.Vector3(0, 0.9, -1.38),
          'preset'
        );
      } else if (preset === 'screen_overview') {
        setCameraGoalPoint(
          new THREE.Vector3(0, 1.88, 1.25),
          new THREE.Vector3(0, 1.48, -1.9),
          'preset'
        );
      } else if (preset === 'top_angle') {
        setCameraGoalPoint(
          new THREE.Vector3(0, 14.2, 0.9),
          new THREE.Vector3(0, 0.4, 0.7),
          'preset'
        );
      } else {
        setCameraGoalPoint(
          new THREE.Vector3(0, 1.68, 5.2),
          new THREE.Vector3(0, 1.35, -1.1),
          'preset'
        );
      }
    };

    sceneActionsRef.current = {
      applyPreset: applyPresetGoal,
      applySide: (side: StudioSide) => {
        if (seatModeRef.current === 'seated') {
          const seated = computeSeatedSideGoal(side);
          seatedAnchorPos.copy(seated.pos);
          setCameraGoalPoint(seated.pos, seated.look, 'side');
        } else {
          if (side === 'left') {
            setCameraGoalPoint(
              new THREE.Vector3(-0.2, 1.75, 2.55),
              new THREE.Vector3(-5.15, 1.85, 0.75),
              'side'
            );
          } else if (side === 'right') {
            setCameraGoalPoint(
              new THREE.Vector3(0.2, 1.75, 2.55),
              new THREE.Vector3(5.15, 1.85, 0.75),
              'side'
            );
          } else {
            const c = computeSeatedSideGoal('center');
            setCameraGoalPoint(
              new THREE.Vector3(0, 1.72, Math.max(2.9, c.pos.z)),
              c.look,
              'side'
            );
          }
        }
      },
      applyCouchFocus: applyCouchGoal,
      applyRackFocus: (cabIdx: number | null) => {
        if (cabIdx === null || cabIdx < 0 || cabIdx > 3) {
          if (seatModeRef.current === 'seated') {
            const seated = computeSeatedSideGoal(activeSideRef.current);
            seatedAnchorPos.copy(seated.pos);
            setCameraGoalPoint(seated.pos, seated.look, 'side');
          } else if (seatModeRef.current === 'couch') {
            applyCouchGoal(couchFocusTargetRef.current);
          } else {
            applyPresetGoal(cameraPresetRef.current);
          }
          return;
        }
        const target = computeWholeRackCameraTarget(cabIdx);
        camGoal.pos.copy(target.pos);
        camGoal.yaw = target.yaw;
        camGoal.pitch = target.pitch;
        camGoal.mode = 'rack';
        camGoal.active = true;
      },
      applyBoothMove: (enter: boolean) => {
        if (enter) {
          setCameraGoalPoint(
            recordingBooth.insideCamPosWorld,
            recordingBooth.insideLookAtWorld,
            'booth'
          );
        } else {
          setCameraGoalPoint(
            recordingBooth.outsideCamPosWorld,
            recordingBooth.outsideLookAtWorld,
            'booth'
          );
        }
      },
      triggerChairSpin: () => {
        chair.spinVelocity = THREE.MathUtils.clamp(chair.spinVelocity + 10.5, -14, 14);
      },
    };

    if (focusedRackIndexRef.current !== null) {
      sceneActionsRef.current.applyRackFocus(focusedRackIndexRef.current);
    }

    let activeDragKnob: KnobBinding | null = null;
    let activeDragSslKnob: SslKnobBinding | null = null;
    let activeDragSslSlider: SslSliderBinding | null = null;
    let dragStartY = 0;
    let dragStartVal = 0;

    interface CableDragState {
      mode: 'new_from_out' | 'new_from_in' | 'rewire_existing';
      existingCableId?: string;
      anchorFrom?: OutputJackId;
      anchorTo?: InputJackId;
      fixedPos: THREE.Vector3;
      loosePos: THREE.Vector3;
      hoveredSnapJack: JackBinding | null;
      hasMoved: boolean;
    }
    let activeCableDrag: CableDragState | null = null;
    let pointerDownBinding: InteractiveBinding | null = null;
    let pointerDownPos = { x: 0, y: 0 };
    let isLooking = false;
    let lookPointerId: number | null = null;
    let lastLookPos = { x: 0, y: 0 };
    let hoveredBinding: InteractiveBinding | null = null;
    let lastHoverCheck = 0;
    let lastChairBumpEmit = 0;
    let lastPianoNoteInfo: { note: string; atMs: number } | null = null;

    const keysPressed = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      keysPressed.add(e.code);
      if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const midi = PIANO_KEY_MAP[e.code];
        if (midi !== undefined) {
          const noteName = formatMidiNote(midi);
          glassPiano.triggerVisualPress(midi);
          audioEngineRef.current?.playPianoNote(midi, 0.86);
          lastPianoNoteInfo = { note: noteName, atMs: performance.now() };
          callbacksRef.current.onSelectControl({
            moduleId: 'piano',
            controlId: noteName,
            label: 'Crystal Glass Grand -> SSL 9000',
            formattedValue: `${noteName} (MIDI ${midi})`,
          });
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressed.delete(e.code);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    function updatePointerNdc(e: PointerEvent) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    function pickVisibleInteractive(includeCables = true): InteractiveBinding | null {
      raycaster.setFromCamera(pointer, camera);
      const useCables = includeCables && cableGroup.visible;
      const targets = useCables ? [...hitMeshes, ...cableHitMeshes] : hitMeshes;
      const hits = raycaster.intersectObjects(targets, false);

      const chassisHits = raycaster.intersectObjects(chassisOcclusionMeshes, false);
      const firstChassisDist = chassisHits.length > 0 ? chassisHits[0].distance : Infinity;

      for (const h of hits) {
        if (h.distance <= firstChassisDist + 0.08) {
          const b = h.object.userData.binding as InteractiveBinding | undefined;
          if (b) return b;
        }
      }

      const modHits = raycaster.intersectObjects(moduleHitMeshes, false);
      for (const mh of modHits) {
        if (mh.distance <= firstChassisDist + 0.08) {
          const b = mh.object.userData.binding as InteractiveBinding | undefined;
          if (b) return b;
        }
      }
      return null;
    }

    function computeRearDragLocalPoint(): THREE.Vector3 {
      if (activeCableDrag) {
        camera.getWorldDirection(_tmpDir);
        worldRearPlane.setFromNormalAndCoplanarPoint(_tmpDir.negate(), activeCableDrag.fixedPos);
      } else {
        rackGroup.updateMatrixWorld(true);
        worldRearPlane.copy(localRearPlane).applyMatrix4(rackGroup.matrixWorld);
      }
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster.ray.intersectPlane(worldRearPlane, _planeHit);
      if (!hit) {
        return new THREE.Vector3(0, 2.3, 0.75);
      }
      return new THREE.Vector3(
        THREE.MathUtils.clamp(_planeHit.x, -7.8, 7.8),
        THREE.MathUtils.clamp(_planeHit.y, 0.2, 4.7),
        THREE.MathUtils.clamp(_planeHit.z, -4.5, 4.5)
      );
    }

    function findNearestCompatibleJack(
      localPt: THREE.Vector3,
      desiredDirection: 'in' | 'out'
    ): JackBinding | null {
      let best: JackBinding | null = null;
      let bestDist = 0.42;
      for (const jb of jackMap.values()) {
        if (jb.direction !== desiredDirection) continue;
        const d = jb.worldAnchorLocal.distanceTo(localPt);
        if (d < bestDist) {
          bestDist = d;
          best = jb;
        }
      }
      return best;
    }

    function onPointerDown(e: PointerEvent) {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      updatePointerNdc(e);
      const binding = pickVisibleInteractive(true);
      pointerDownBinding = binding;

      if (!binding) {
        if (focusedRackIndexRef.current === null) {
          isLooking = true;
          lookPointerId = e.pointerId;
          lastLookPos = { x: e.clientX, y: e.clientY };
          camGoal.active = false;
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          renderer.domElement.style.cursor = 'grabbing';
        }
        return;
      }

      if (binding.kind === 'piano_key') {
        glassPiano.triggerVisualPress(binding.midiNote);
        audioEngineRef.current?.playPianoNote(binding.midiNote, 0.88);
        lastPianoNoteInfo = { note: binding.noteName, atMs: performance.now() };
        callbacksRef.current.onSelectControl({
          moduleId: 'piano',
          controlId: binding.noteName,
          label: 'Crystal Glass Grand -> SSL 9000',
          formattedValue: `${binding.noteName} (MIDI ${binding.midiNote})`,
        });
        return;
      }

      try {
        renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (binding.kind === 'knob') {
        activeDragKnob = binding;
        dragStartY = e.clientY;
        dragStartVal = binding.getValue(paramsRef.current);
        callbacksRef.current.onSelectControl({
          moduleId: binding.moduleId,
          controlId: binding.controlId,
          label: binding.label,
          formattedValue: formatParamValue(dragStartVal, binding.unit),
        });
      } else if (binding.kind === 'ssl_knob') {
        activeDragSslKnob = binding;
        dragStartY = e.clientY;
        dragStartVal = binding.getValue(paramsRef.current);
        callbacksRef.current.onSelectControl({
          moduleId: 'sslConsole',
          controlId: `${binding.channel}.${binding.controlId}`,
          label: binding.label,
          formattedValue: formatParamValue(dragStartVal, binding.unit),
        });
      } else if (binding.kind === 'ssl_slider') {
        activeDragSslSlider = binding;
        dragStartY = e.clientY;
        dragStartVal = binding.getValue(paramsRef.current);
        callbacksRef.current.onSelectControl({
          moduleId: 'sslConsole',
          controlId: `${binding.channel}.${binding.controlId}`,
          label: binding.label,
          formattedValue: `${Math.round(dragStartVal * 100)}%`,
        });
      } else if (binding.kind === 'cable') {
        const outJack = jackMap.get(binding.from);
        const inJack = jackMap.get(binding.to);
        if (outJack && inJack) {
          const loose = inJack.worldAnchorLocal.clone();
          activeCableDrag = {
            mode: 'rewire_existing',
            existingCableId: binding.cableId,
            anchorFrom: binding.from,
            fixedPos: outJack.worldAnchorLocal.clone(),
            loosePos: loose,
            hoveredSnapJack: null,
            hasMoved: false,
          };
          const cm = activeCableMeshes.find((c) => c.cableId === binding.cableId);
          if (cm) cm.isDetachedTail = true;
        }
      } else if (binding.kind === 'jack') {
        if (binding.direction === 'out') {
          const pos = binding.worldAnchorLocal.clone();
          for (let i = 0; i < CABLE_NODE_COUNT; i++) {
            dragNodes[i].copy(pos);
            dragPrevNodes[i].copy(pos);
          }
          activeCableDrag = {
            mode: 'new_from_out',
            anchorFrom: binding.jackId as OutputJackId,
            fixedPos: pos.clone(),
            loosePos: pos.clone(),
            hoveredSnapJack: null,
            hasMoved: false,
          };
        } else {
          const existing = cablesRef.current.find((c) => c.to === binding.jackId);
          if (existing) {
            const outJack = jackMap.get(existing.from);
            if (outJack) {
              activeCableDrag = {
                mode: 'rewire_existing',
                existingCableId: existing.id,
                anchorFrom: existing.from,
                fixedPos: outJack.worldAnchorLocal.clone(),
                loosePos: binding.worldAnchorLocal.clone(),
                hoveredSnapJack: null,
                hasMoved: false,
              };
              const cm = activeCableMeshes.find((c) => c.cableId === existing.id);
              if (cm) cm.isDetachedTail = true;
            }
          } else {
            const pos = binding.worldAnchorLocal.clone();
            for (let i = 0; i < CABLE_NODE_COUNT; i++) {
              dragNodes[i].copy(pos);
              dragPrevNodes[i].copy(pos);
            }
            activeCableDrag = {
              mode: 'new_from_in',
              anchorTo: binding.jackId as InputJackId,
              fixedPos: pos.clone(),
              loosePos: pos.clone(),
              hoveredSnapJack: null,
              hasMoved: false,
            };
          }
        }
      }
    }

    function onPointerMove(e: PointerEvent) {
      if (isLooking && lookPointerId === e.pointerId) {
        const dx = e.clientX - lastLookPos.x;
        const dy = e.clientY - lastLookPos.y;
        lastLookPos = { x: e.clientX, y: e.clientY };
        camYawTarget -= dx * 0.0044;
        camPitchTarget = THREE.MathUtils.clamp(camPitchTarget - dy * 0.0038, -0.82, 0.72);
        return;
      }

      if (activeDragKnob) {
        const dy = dragStartY - e.clientY;
        const range = activeDragKnob.max - activeDragKnob.min;
        const raw = dragStartVal + (dy / 160) * range;
        const stepped =
          Math.round(
            THREE.MathUtils.clamp(raw, activeDragKnob.min, activeDragKnob.max) /
              activeDragKnob.step
          ) * activeDragKnob.step;
        const clamped = Number(
          THREE.MathUtils.clamp(stepped, activeDragKnob.min, activeDragKnob.max).toFixed(4)
        );
        callbacksRef.current.onUpdateParam(
          activeDragKnob.moduleId,
          activeDragKnob.controlId,
          clamped
        );
        callbacksRef.current.onSelectControl({
          moduleId: activeDragKnob.moduleId,
          controlId: activeDragKnob.controlId,
          label: activeDragKnob.label,
          formattedValue: formatParamValue(clamped, activeDragKnob.unit),
        });
        return;
      }

      if (activeDragSslKnob) {
        const dy = dragStartY - e.clientY;
        const range = activeDragSslKnob.max - activeDragSslKnob.min;
        const raw = dragStartVal + (dy / 145) * range;
        const stepped =
          Math.round(
            THREE.MathUtils.clamp(raw, activeDragSslKnob.min, activeDragSslKnob.max) /
              activeDragSslKnob.step
          ) * activeDragSslKnob.step;
        const clamped = Number(
          THREE.MathUtils.clamp(stepped, activeDragSslKnob.min, activeDragSslKnob.max).toFixed(4)
        );
        callbacksRef.current.onUpdateSslParam?.(
          activeDragSslKnob.channel,
          activeDragSslKnob.controlId,
          clamped
        );
        callbacksRef.current.onSelectControl({
          moduleId: 'sslConsole',
          controlId: `${activeDragSslKnob.channel}.${activeDragSslKnob.controlId}`,
          label: activeDragSslKnob.label,
          formattedValue: formatParamValue(clamped, activeDragSslKnob.unit),
        });
        return;
      }

      if (activeDragSslSlider) {
        const dy = dragStartY - e.clientY;
        const range = activeDragSslSlider.max - activeDragSslSlider.min;
        const raw = dragStartVal + (dy / 130) * range;
        const stepped =
          Math.round(
            THREE.MathUtils.clamp(raw, activeDragSslSlider.min, activeDragSslSlider.max) /
              activeDragSslSlider.step
          ) * activeDragSslSlider.step;
        const clamped = Number(
          THREE.MathUtils.clamp(stepped, activeDragSslSlider.min, activeDragSslSlider.max).toFixed(4)
        );
        callbacksRef.current.onUpdateSslParam?.(
          activeDragSslSlider.channel,
          activeDragSslSlider.controlId,
          clamped
        );
        callbacksRef.current.onSelectControl({
          moduleId: 'sslConsole',
          controlId: `${activeDragSslSlider.channel}.${activeDragSslSlider.controlId}`,
          label: activeDragSslSlider.label,
          formattedValue: `${Math.round(clamped * 100)}%`,
        });
        return;
      }

      if (activeCableDrag) {
        const moved = Math.hypot(
          e.clientX - pointerDownPos.x,
          e.clientY - pointerDownPos.y
        );
        if (moved > 6) {
          activeCableDrag.hasMoved = true;
        }
        if (activeCableDrag.hasMoved) {
          updatePointerNdc(e);
          const localPt = computeRearDragLocalPoint();
          const targetDir = activeCableDrag.mode === 'new_from_in' ? 'out' : 'in';
          const snap = findNearestCompatibleJack(localPt, targetDir);
          activeCableDrag.hoveredSnapJack = snap;
          if (snap) {
            activeCableDrag.loosePos.copy(snap.worldAnchorLocal);
          } else {
            activeCableDrag.loosePos.copy(localPt);
          }

          if (activeCableDrag.mode !== 'rewire_existing') {
            dragTubeMesh.visible = true;
            dragPlugLoose.visible = true;
          } else if (activeCableDrag.existingCableId) {
            const cm = activeCableMeshes.find(
              (c) => c.cableId === activeCableDrag!.existingCableId
            );
            if (cm) cm.isDetachedTail = true;
          }
          renderer.domElement.style.cursor = snap ? 'copy' : 'grabbing';
        }
        return;
      }

      const now = performance.now();
      if (now - lastHoverCheck < 45) return;
      lastHoverCheck = now;

      updatePointerNdc(e);
      const nextHover = pickVisibleInteractive(true);

      if (hoveredBinding && hoveredBinding !== nextHover) {
        if (hoveredBinding.kind === 'knob') {
          (hoveredBinding.ringMesh.material as THREE.MeshBasicMaterial).opacity = 0.25;
        } else if (hoveredBinding.kind === 'cable') {
          const cm = activeCableMeshes.find(
            (c) => c.cableId === (hoveredBinding as CableHitBinding).cableId
          );
          if (cm) cm.tubeMat.emissive.setHex(0x000000);
        }
      }
      hoveredBinding = nextHover;
      if (hoveredBinding) {
        if (
          hoveredBinding.kind === 'knob' ||
          hoveredBinding.kind === 'ssl_knob' ||
          hoveredBinding.kind === 'ssl_slider'
        ) {
          renderer.domElement.style.cursor = 'ns-resize';
          if (hoveredBinding.kind === 'knob') {
            (hoveredBinding.ringMesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
          }
        } else if (hoveredBinding.kind === 'cable') {
          renderer.domElement.style.cursor = 'pointer';
          const cm = activeCableMeshes.find(
            (c) => c.cableId === (hoveredBinding as CableHitBinding).cableId
          );
          if (cm) {
            cm.tubeMat.emissive.setHex(0x52525b);
          }
        } else {
          renderer.domElement.style.cursor = 'pointer';
        }
      } else {
        renderer.domElement.style.cursor = 'grab';
      }
    }

    function onPointerUp(e: PointerEvent) {
      if (isLooking && lookPointerId === e.pointerId) {
        isLooking = false;
        lookPointerId = null;
        renderer.domElement.style.cursor = 'grab';
      }
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      if (activeDragKnob) {
        activeDragKnob = null;
        return;
      }
      if (activeDragSslKnob) {
        activeDragSslKnob = null;
        return;
      }
      if (activeDragSslSlider) {
        activeDragSslSlider = null;
        return;
      }

      if (activeCableDrag) {
        const drag = activeCableDrag;
        activeCableDrag = null;
        dragTubeMesh.visible = false;
        dragPlugLoose.visible = false;

        if (drag.existingCableId) {
          const cm = activeCableMeshes.find((c) => c.cableId === drag.existingCableId);
          if (cm) cm.isDetachedTail = false;
        }

        if (drag.hasMoved) {
          updatePointerNdc(e);
          const localPt = computeRearDragLocalPoint();
          const targetDir = drag.mode === 'new_from_in' ? 'out' : 'in';
          const snap = findNearestCompatibleJack(localPt, targetDir) ?? drag.hoveredSnapJack;

          if (drag.mode === 'new_from_out' && drag.anchorFrom) {
            if (snap) {
              callbacksRef.current.onConnectCable(drag.anchorFrom, snap.jackId as InputJackId);
            }
          } else if (drag.mode === 'new_from_in' && drag.anchorTo) {
            if (snap) {
              callbacksRef.current.onConnectCable(snap.jackId as OutputJackId, drag.anchorTo);
            }
          } else if (drag.mode === 'rewire_existing' && drag.existingCableId && drag.anchorFrom) {
            if (snap) {
              callbacksRef.current.onConnectCable(
                drag.anchorFrom,
                snap.jackId as InputJackId,
                drag.existingCableId
              );
            } else {
              callbacksRef.current.onRemoveCable(drag.existingCableId);
            }
          }
          pointerDownBinding = null;
          return;
        }
      }

      const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      const binding = pointerDownBinding;
      pointerDownBinding = null;
      if (moved > 8 || !binding) return;

      if (binding.kind === 'switch') {
        const cur = binding.getValue(paramsRef.current);
        callbacksRef.current.onUpdateParam(binding.moduleId, binding.controlId, !cur);
        callbacksRef.current.onSelectControl({
          moduleId: binding.moduleId,
          controlId: binding.controlId,
          label: binding.label,
          formattedValue: !cur ? 'ON' : 'OFF',
        });
      } else if (binding.kind === 'ssl_switch') {
        const cur = binding.getValue(paramsRef.current);
        callbacksRef.current.onUpdateSslParam?.(binding.channel, binding.controlId, !cur);
        callbacksRef.current.onSelectControl({
          moduleId: 'sslConsole',
          controlId: `${binding.channel}.${binding.controlId}`,
          label: binding.label,
          formattedValue: !cur ? 'ON' : 'OFF',
        });
      } else if (binding.kind === 'pad') {
        callbacksRef.current.onTransportAction(binding.action);
        callbacksRef.current.onSelectControl({
          moduleId: binding.moduleId,
          controlId: binding.controlId,
          label: binding.label,
          formattedValue: 'TRIGGERED',
        });
      } else if (binding.kind === 'cable') {
        callbacksRef.current.onRemoveCable(binding.cableId);
        callbacksRef.current.onSelectControl({
          moduleId: 'player',
          controlId: binding.cableId,
          label: `${binding.from} -> ${binding.to}`,
          formattedValue: 'UNPLUGGED',
        });
      } else if (binding.kind === 'jack') {
        callbacksRef.current.onJackClick(binding.jackId);
        callbacksRef.current.onSelectControl({
          moduleId: binding.moduleId,
          controlId: binding.jackId,
          label: binding.label,
          formattedValue: binding.direction === 'out' ? 'SEND JACK' : 'RECV JACK',
        });
      } else if (binding.kind === 'piano_key') {
        return;
      } else if (binding.kind === 'screen') {
        if (binding.screenType === 'peak') {
          callbacksRef.current.onOpenPeakScreen?.();
          callbacksRef.current.onSelectControl({
            moduleId: 'peakDensity',
            controlId: 'peak_screen',
            label: 'Peak EQ Density Screen',
            formattedValue: 'OPENED',
          });
        } else if (binding.screenType === 'flow') {
          callbacksRef.current.onOpenFlowScreen?.();
          callbacksRef.current.onSelectControl({
            moduleId: 'sslConsole',
            controlId: 'flow_screen',
            label: 'Signal Flow & Activated Modules',
            formattedValue: 'OPENED SCOPE',
          });
        } else {
          callbacksRef.current.onOpenLargeScreen?.();
          callbacksRef.current.onSelectControl({
            moduleId: 'eq',
            controlId: 'master_screen',
            label: 'Master Reference Screen',
            formattedValue: 'OPENED',
          });
        }
      } else if (binding.kind === 'chair') {
        callbacksRef.current.onChairClick?.();
        callbacksRef.current.onSelectControl({
          moduleId: 'chair',
          controlId: 'seat_toggle',
          label: 'AIM Camo Racing Chair',
          formattedValue: seatModeRef.current === 'seated' ? 'STANDING UP' : 'SEATED COCKPIT',
        });
      } else if (binding.kind === 'couch') {
        callbacksRef.current.onCouchClick?.();
        callbacksRef.current.onSelectControl({
          moduleId: 'couch',
          controlId: 'couch_seat',
          label: 'Client Lounge Couch',
          formattedValue: seatModeRef.current === 'couch' ? 'STANDING UP' : 'LOUNGE VIEW',
        });
      } else if (binding.kind === 'booth_door') {
        callbacksRef.current.onToggleBoothRequest?.();
        callbacksRef.current.onSelectControl({
          moduleId: 'player',
          controlId: 'iso_booth',
          label: 'Isolation Recording Booth',
          formattedValue: recordingBooth.isInsideBoothWorld(playerPos) ? 'EXITING' : 'ENTERING',
        });
      } else if (binding.kind === 'booth_mic') {
        callbacksRef.current.onBoothMicAction?.();
        callbacksRef.current.onSelectControl({
          moduleId: 'player',
          controlId: 'booth_mic',
          label: 'Booth Condenser Mic',
          formattedValue: 'REC / MIC TOGGLED',
        });
      } else if (binding.kind === 'module') {
        const cabIdx = binding.cabIdx;
        callbacksRef.current.onSelectRack?.(cabIdx, binding.moduleId);
        callbacksRef.current.onSelectModule?.(binding.moduleId);
        callbacksRef.current.onSelectControl({
          moduleId: binding.moduleId,
          controlId: 'whole_rack',
          label: `Cabinet ${['I', 'II', 'III', 'IV'][cabIdx]} · ${binding.code}`,
          formattedValue: 'WHOLE RACK VIEW',
        });
      }
    }

    const onWheel = (e: WheelEvent) => {
      if (
        focusedRackIndexRef.current !== null ||
        seatModeRef.current === 'seated' ||
        seatModeRef.current === 'couch'
      ) {
        return;
      }
      e.preventDefault();
      camGoal.active = false;
      const step = -Math.sign(e.deltaY) * 0.65;
      const fx = -Math.sin(camYaw);
      const fz = -Math.cos(camYaw);
      playerPos.x = THREE.MathUtils.clamp(playerPos.x + fx * step, -11.6, 11.6);
      playerPos.z = THREE.MathUtils.clamp(playerPos.z + fz * step, -6.8, 8.4);
      recordingBooth.clampWalkWorld(playerPos, 0.28);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let lastScreenStep = 0;
    let screenTurn = 0;
    let lastDistortDraw = 0;
    let lastShadowUpdate = 0;
    let prevCamAzimuth = 0;
    let swayVelocity = 0;
    const _beadPos = new THREE.Vector3();
    const _beadObj = new THREE.Object3D();
    const _deltaVec = new THREE.Vector3();
    const _stepVec = new THREE.Vector3();

    function stepVerletChain(
      nodes: THREE.Vector3[],
      prevNodes: THREE.Vector3[],
      restLen: number,
      pStart: THREE.Vector3,
      pEnd: THREE.Vector3,
      dt: number,
      swayImpulseX: number,
      beatKick: number,
      phaseOffset: number,
      tSec: number
    ) {
      const n = nodes.length;
      const damp = 0.92;
      const gravityStep = -6.2 * dt * dt;
      const swayStep = swayImpulseX * dt * 0.45;
      const waveSwing = Math.sin(tSec * 2.2 + phaseOffset) * 0.0007;

      for (let i = 1; i < n - 1; i++) {
        const cur = nodes[i];
        const prev = prevNodes[i];
        const vx = (cur.x - prev.x) * damp;
        const vy = (cur.y - prev.y) * damp;
        const vz = (cur.z - prev.z) * damp;

        prev.copy(cur);
        cur.x += vx + swayStep + waveSwing;
        cur.y += vy + gravityStep;
        cur.z += vz - beatKick * dt * 0.25;
      }

      nodes[0].copy(pStart);
      prevNodes[0].copy(pStart);
      nodes[n - 1].copy(pEnd);
      prevNodes[n - 1].copy(pEnd);

      for (let iter = 0; iter < 6; iter++) {
        for (let i = 0; i < n - 1; i++) {
          const a = nodes[i];
          const b = nodes[i + 1];
          _deltaVec.subVectors(b, a);
          const d = _deltaVec.length();
          if (d < 0.0001) continue;
          const diff = (d - restLen) / d;
          _stepVec.copy(_deltaVec).multiplyScalar(diff);
          if (i === 0) {
            b.sub(_stepVec);
          } else if (i + 1 === n - 1) {
            a.add(_stepVec);
          } else {
            a.addScaledVector(_stepVec, 0.5);
            b.addScaledVector(_stepVec, -0.5);
          }
        }

        for (let i = 1; i < n - 1; i++) {
          if (nodes[i].y < 0.08) {
            nodes[i].y = 0.08;
          }
        }
        nodes[0].copy(pStart);
        nodes[n - 1].copy(pEnd);
      }
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function shortestAngleLerp(cur: number, target: number, lambda: number, dt: number): number {
      let diff = ((target - cur + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      return cur + diff * (1 - Math.exp(-lambda * dt));
    }

    let prevInsideBooth = false;
    function tick(now: number) {
      if (disposed) return;
      const dt = Math.min(0.035, Math.max(0.001, (now - lastTime) * 0.001));
      lastTime = now;
      const tSec = now * 0.001;

      const curParams = paramsRef.current;
      const curCables = cablesRef.current;
      const telem = telemetryRef.current;

      const sig = curCables.map((c) => `${c.id}:${c.from}>${c.to}:${c.tone}`).join('|');
      if (sig !== lastCableSig) {
        lastCableSig = sig;
        rebuildCableMeshes(curCables);
      }

      // Highlight entire rack cabinet when inspecting a cabinet (0..3) across Left & Right 2+2 Wings
      const curRackIdx = focusedRackIndexRef.current;
      const isRackFocused = curRackIdx !== null && curRackIdx >= 0 && curRackIdx <= 3;
      if (isRackFocused) {
        const targetWing = curRackIdx! < 2 ? leftWingGroup : rightWingGroup;
        if (focusHighlightGroup.parent !== targetWing) {
          targetWing.add(focusHighlightGroup);
        }
        const fCabX = curRackIdx! % 2 === 0 ? -1.42 : 1.42;
        focusHighlightGroup.visible = true;
        focusHighlightGroup.position.set(fCabX, RACK_H * 0.5 + 0.08, 0.02);
        focusHighlightGroup.scale.set(1, RACK_H + 0.14, 1);
      } else {
        focusHighlightGroup.visible = false;
      }

      // --- FPS / Seated Cockpit / Whole-Rack / Recording Booth Camera Controller ---
      const extFps = externalFpsInputRef.current?.current;
      const lookX = extFps?.lookX ?? 0;
      const lookY = extFps?.lookY ?? 0;
      const moveStickX = extFps?.moveX ?? 0;
      const moveStickY = extFps?.moveY ?? 0;

      if (!isRackFocused && (Math.abs(lookX) > 0.04 || Math.abs(lookY) > 0.04)) {
        camGoal.active = false;
        camYawTarget -= lookX * 1.95 * dt;
        camPitchTarget = THREE.MathUtils.clamp(camPitchTarget + lookY * 1.35 * dt, -0.82, 0.72);
      }

      if ((seatModeRef.current === 'seated' || seatModeRef.current === 'couch') && !isRackFocused) {
        const anchorPos =
          seatModeRef.current === 'couch' ? honeycombEnv.couchCamPosWorld : seatedAnchorPos;
        if (camGoal.active) {
          playerPos.x = THREE.MathUtils.damp(playerPos.x, camGoal.pos.x, 7.5, dt);
          playerPos.y = THREE.MathUtils.damp(playerPos.y, camGoal.pos.y, 7.5, dt);
          playerPos.z = THREE.MathUtils.damp(playerPos.z, camGoal.pos.z, 7.5, dt);
          camYawTarget = shortestAngleLerp(camYawTarget, camGoal.yaw, 7.5, dt);
          camPitchTarget = THREE.MathUtils.damp(camPitchTarget, camGoal.pitch, 7.5, dt);
          if (
            playerPos.distanceTo(camGoal.pos) < 0.02 &&
            Math.abs(camYawTarget - camGoal.yaw) < 0.015
          ) {
            camGoal.active = false;
          }
        } else {
          playerPos.x = THREE.MathUtils.damp(playerPos.x, anchorPos.x, 7.5, dt);
          playerPos.y = THREE.MathUtils.damp(playerPos.y, anchorPos.y, 7.5, dt);
          playerPos.z = THREE.MathUtils.damp(playerPos.z, anchorPos.z, 7.5, dt);
        }
      } else if (isRackFocused) {
        if (camGoal.active) {
          playerPos.x = THREE.MathUtils.damp(playerPos.x, camGoal.pos.x, 7.2, dt);
          playerPos.y = THREE.MathUtils.damp(playerPos.y, camGoal.pos.y, 7.2, dt);
          playerPos.z = THREE.MathUtils.damp(playerPos.z, camGoal.pos.z, 7.2, dt);
          camYawTarget = shortestAngleLerp(camYawTarget, camGoal.yaw, 7.2, dt);
          camPitchTarget = THREE.MathUtils.damp(camPitchTarget, camGoal.pitch, 7.2, dt);
        }
      } else {
        // Free-Walk FPS Mode: Keyboard WASD/Arrows + Left Thumbstick
        let keyFwd = 0;
        let keyStrafe = 0;
        if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) keyFwd += 1;
        if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) keyFwd -= 1;
        if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) keyStrafe += 1;
        if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) keyStrafe -= 1;

        const inFwd = THREE.MathUtils.clamp(keyFwd + moveStickY, -1, 1);
        const inStrafe = THREE.MathUtils.clamp(keyStrafe + moveStickX, -1, 1);

        if (Math.abs(inFwd) > 0.04 || Math.abs(inStrafe) > 0.04) {
          camGoal.active = false;
          const speed = 4.4;
          const fwdX = -Math.sin(camYaw);
          const fwdZ = -Math.cos(camYaw);
          const rightX = Math.cos(camYaw);
          const rightZ = -Math.sin(camYaw);

          const vx = (fwdX * inFwd + rightX * inStrafe) * speed;
          const vz = (fwdZ * inFwd + rightZ * inStrafe) * speed;

          playerPos.x += vx * dt;
          playerPos.z += vz * dt;
          playerPos.y = THREE.MathUtils.damp(playerPos.y, 1.68, 6.5, dt);

          // Chair bump collision & spin physics!
          const dxC = playerPos.x - chair.position.x;
          const dzC = playerPos.z - chair.position.z;
          const distC = Math.hypot(dxC, dzC);
          if (distC < chair.radius && distC > 0.001) {
            const pushX = (dxC / distC) * chair.radius;
            const pushZ = (dzC / distC) * chair.radius;
            playerPos.x = chair.position.x + pushX;
            playerPos.z = chair.position.z + pushZ;
            const torque = chair.applyBumpImpulse(playerPos, vx, vz);
            if (torque > 0.45 && now - lastChairBumpEmit > 550) {
              lastChairBumpEmit = now;
              callbacksRef.current.onChairBumpSpin?.(chair.spinVelocity);
            }
          }

          // Center 7.2m Table Collision Guard
          if (
            playerPos.x > -3.75 &&
            playerPos.x < 3.75 &&
            playerPos.z > -2.75 &&
            playerPos.z < -0.55
          ) {
            const penLeft = Math.abs(playerPos.x - -3.75);
            const penRight = Math.abs(3.75 - playerPos.x);
            const penFront = Math.abs(-0.55 - playerPos.z);
            const penBack = Math.abs(playerPos.z - -2.75);
            const minPen = Math.min(penLeft, penRight, penFront, penBack);
            if (minPen === penFront) playerPos.z = -0.55;
            else if (minPen === penBack) playerPos.z = -2.75;
            else if (minPen === penLeft) playerPos.x = -3.75;
            else playerPos.x = 3.75;
          }

          playerPos.x = THREE.MathUtils.clamp(playerPos.x, -11.6, 11.6);
          playerPos.z = THREE.MathUtils.clamp(playerPos.z, -6.8, 8.4);
          recordingBooth.clampWalkWorld(playerPos, 0.28);
        } else if (camGoal.active) {
          playerPos.x = THREE.MathUtils.damp(playerPos.x, camGoal.pos.x, 6.8, dt);
          playerPos.y = THREE.MathUtils.damp(playerPos.y, camGoal.pos.y, 6.8, dt);
          playerPos.z = THREE.MathUtils.damp(playerPos.z, camGoal.pos.z, 6.8, dt);
          camYawTarget = shortestAngleLerp(camYawTarget, camGoal.yaw, 6.8, dt);
          camPitchTarget = THREE.MathUtils.damp(camPitchTarget, camGoal.pitch, 6.8, dt);
          if (
            playerPos.distanceTo(camGoal.pos) < 0.03 &&
            Math.abs(camYawTarget - camGoal.yaw) < 0.015
          ) {
            camGoal.active = false;
          }
        } else if (
          autoRotateRef.current &&
          !isLooking &&
          !activeDragKnob &&
          !activeDragSslKnob &&
          !activeDragSslSlider &&
          !activeCableDrag
        ) {
          camYawTarget += 0.18 * dt;
        }
      }

      camYaw = shortestAngleLerp(camYaw, camYawTarget, 12, dt);
      camPitch = THREE.MathUtils.damp(camPitch, camPitchTarget, 12, dt);
      camera.position.copy(playerPos);
      camera.rotation.set(camPitch, camYaw, 0, 'YXZ');

      // Update AIM Racing Chair Spin / Swivel, Lighting Dimmers, Toronto Skyline & Sky, Honeycomb Stage, Glass Piano & Ceiling Visibility
      chair.setFirstPersonClearance(seatModeRef.current === 'seated' && !isRackFocused);
      chair.update(dt, seatModeRef.current, SIDE_YAW[activeSideRef.current].yaw);

      const lit = curParams.lighting;
      const master = lit.masterDimmer;
      const amb = lit.ambientLevel;
      hemiLight.intensity = 0.14 + 0.68 * master * amb;
      keyLight.intensity = 0.18 + 1.38 * master * (0.35 + 0.65 * amb);
      rimLight.intensity = 0.18 + 0.62 * master;
      _litTmp.copy(coolLightColor).lerp(warmLightColor, lit.warmth);
      keyLight.color.copy(_litTmp);
      hemiLight.color.copy(_litTmp);

      if (!isSoftwareGl && (now - lastShadowUpdate >= 250 || Math.abs(chair.spinVelocity) > 0.25)) {
        lastShadowUpdate = now;
        renderer.shadowMap.needsUpdate = true;
      }

      torontoSkyline.update(dt, tSec, lit);
      honeycombEnv.applyLighting(lit, telem.bass);
      honeycombEnv.update(tSec, telem.rms);
      honeycombEnv.ceilingGroup.visible = !(
        cameraPresetRef.current === 'top_angle' || camera.position.y > 5.8
      );
      cableGroup.visible = Boolean(showCablesRef.current);
      glassPiano.update(dt);
      const nowInsideBooth = recordingBooth.isInsideBoothWorld(playerPos);
      if (nowInsideBooth !== prevInsideBooth) {
        prevInsideBooth = nowInsideBooth;
        callbacksRef.current.onBoothPresenceChange?.(nowInsideBooth);
      }

      // Animate Hardware Knobs, Switches, Pads, Jacks & Full 3D SSL 9000 Console
      const srcStatus = sourceStatusRef.current;
      recordingBooth.updateState(
        dt,
        tSec,
        srcStatus.isMicActive,
        Boolean(srcStatus.isRecordingBus || srcStatus.isRecordingWebm),
        telem.rms
      );
      for (const item of interactives) {
        if (item.kind === 'knob') {
          const val = item.getValue(curParams);
          const norm = THREE.MathUtils.clamp((val - item.min) / (item.max - item.min), 0, 1);
          const targetAngle = THREE.MathUtils.lerp(Math.PI * 0.75, -Math.PI * 0.75, norm);
          item.group.rotation.z = THREE.MathUtils.damp(item.group.rotation.z, targetAngle, 16, dt);
        } else if (item.kind === 'switch') {
          const on = item.getValue(curParams);
          const targetX = Math.PI / 2 + (on ? -0.42 : 0.42);
          item.leverPivot.rotation.x = THREE.MathUtils.damp(item.leverPivot.rotation.x, targetX, 18, dt);
          item.ledMat.emissiveIntensity = on ? 1.35 : 0.06;
        } else if (item.kind === 'pad') {
          let active = false;
          if (item.action === 'open_mp3') active = srcStatus.hasLoadedFile;
          else if (item.action === 'play_pause') active = srcStatus.isFilePlaying;
          else if (item.action === 'drone') active = srcStatus.isDronePlaying;
          else if (item.action === 'mic') active = srcStatus.isMicActive;
          item.ledMat.emissiveIntensity = active ? 1.05 : 0.16;
          item.ledMat.color.setHex(active ? item.activeColor : item.idleColor);
        } else if (item.kind === 'jack') {
          const armed = pendingJackRef.current;
          const isPending = armed === item.jackId;
          const isSnapTarget = activeCableDrag?.hoveredSnapJack?.jackId === item.jackId;
          const isValidClickTarget = Boolean(armed && item.direction === 'in');
          const isValidDragTarget = Boolean(
            activeCableDrag &&
              activeCableDrag.hasMoved &&
              ((activeCableDrag.mode === 'new_from_in' && item.direction === 'out') ||
                (activeCableDrag.mode !== 'new_from_in' && item.direction === 'in'))
          );
          item.collarMat.emissiveIntensity =
            isPending || isSnapTarget
              ? 1.5
              : isValidClickTarget || isValidDragTarget
              ? 0.55 + 0.35 * Math.sin(tSec * 7)
              : 0.12;
        } else if (item.kind === 'ssl_slider') {
          const val = item.getValue(curParams);
          const norm = THREE.MathUtils.clamp((val - item.min) / (item.max - item.min), 0, 1);
          const targetZ = THREE.MathUtils.lerp(item.maxZ, item.minZ, norm);
          item.capMesh.position.z = THREE.MathUtils.damp(item.capMesh.position.z, targetZ, 18, dt);
          item.hitMesh.position.z = item.capMesh.position.z;
        } else if (item.kind === 'ssl_knob') {
          const val = item.getValue(curParams);
          const norm = THREE.MathUtils.clamp((val - item.min) / (item.max - item.min), 0, 1);
          const targetRotY = THREE.MathUtils.lerp(Math.PI * 0.75, -Math.PI * 0.75, norm);
          item.group.rotation.y = THREE.MathUtils.damp(item.group.rotation.y, targetRotY, 16, dt);
        } else if (item.kind === 'ssl_switch') {
          const on = item.getValue(curParams);
          item.mat.emissiveIntensity = on ? 1.35 : 0.08;
          item.mat.color.setHex(on ? item.activeColor : item.idleColor);
        }
      }

      // SSL Meter Bridge Per-Cabinet LED Strips
      const sslCh = curParams.sslConsole.channels;
      const cabMeterLevels: Record<SslChannelKey | 'master', number> = {
        cab1: (telem.moduleLevels.eq + telem.moduleLevels.amp) * 0.5 * (sslCh.cab1.enabled && !sslCh.cab1.mute ? sslCh.cab1.fader : 0),
        cab2: telem.moduleLevels.zeroDbBus * (sslCh.cab2.enabled && !sslCh.cab2.mute ? sslCh.cab2.fader : 0),
        cab3: telem.moduleLevels.luxuryMaster * (sslCh.cab3.enabled && !sslCh.cab3.mute ? sslCh.cab3.fader : 0),
        cab4: telem.moduleLevels.autoGuard * (sslCh.cab4.enabled && !sslCh.cab4.mute ? sslCh.cab4.fader : 0),
        master: telem.rms * curParams.sslConsole.masterFader * (curParams.sslConsole.dim ? 0.35 : 1),
      };
      (['cab1', 'cab2', 'cab3', 'cab4', 'master'] as const).forEach((k) => {
        const leds = channelMeterMats[k];
        const lvl = cabMeterLevels[k] ?? 0;
        for (let i = 0; i < leds.length; i++) {
          const thresh = (i + 1) / leds.length;
          leds[i].mat.emissiveIntensity = lvl >= thresh * 0.68 ? 1.55 : 0.07;
        }
      });

      // SSL 9000 G-Bus Analog VU Needle
      const targetBusNeedle = THREE.MathUtils.lerp(
        0.65,
        -0.65,
        Math.min(1, cabMeterLevels.master * 1.65)
      );
      busVuNeedlePivot.rotation.z = THREE.MathUtils.damp(
        busVuNeedlePivot.rotation.z,
        targetBusNeedle,
        14,
        dt
      );

      // Cabinet I Live Meters
      if (ampVuNeedlePivot) {
        const ampLvl = curParams.amp.power ? telem.moduleLevels.amp : 0;
        const targetNeedle = THREE.MathUtils.lerp(0.68, -0.68, Math.min(1, ampLvl * 1.4));
        ampVuNeedlePivot.rotation.z = THREE.MathUtils.damp(
          ampVuNeedlePivot.rotation.z,
          targetNeedle,
          14,
          dt
        );
      }
      if (tubeGlowMat) {
        tubeGlowMat.emissiveIntensity = curParams.amp.power
          ? 0.45 + curParams.amp.drive * 0.95 + telem.moduleLevels.amp * 0.7
          : 0.04;
      }
      for (let i = 0; i < oledBarMeshes.length; i++) {
        const bm = oledBarMeshes[i];
        const bin = telem.freqBins[i * 2] ?? 0;
        const scaleY = Math.max(0.08, bin * 1.15);
        bm.scale.y = THREE.MathUtils.damp(bm.scale.y, scaleY, 18, dt);
      }
      for (let i = 0; i < cmpLadderMats.length; i++) {
        const thresh = (i + 1) / cmpLadderMats.length;
        const active = curParams.compressor.power && telem.moduleLevels.compressor >= thresh * 0.72;
        cmpLadderMats[i].mat.emissiveIntensity = active ? 1.4 : 0.08;
      }
      for (let i = 0; i < expMeterMats.length; i++) {
        const thresh = (i + 1) / expMeterMats.length;
        const active = telem.moduleLevels.exporter >= thresh * 0.75;
        expMeterMats[i].mat.emissiveIntensity = active ? 1.5 : 0.07;
      }

      // Cabinet II Live Meters
      for (let i = 0; i < nullBarMeshes.length; i++) {
        const bm = nullBarMeshes[i];
        const lvl = curParams.phaseNull.power
          ? telem.moduleLevels.phaseNull * (0.65 + (i % 2) * 0.35) + telem.trueZeroProximity * 0.3
          : 0.08;
        bm.scale.y = THREE.MathUtils.damp(bm.scale.y, THREE.MathUtils.clamp(lvl * 1.25, 0.08, 1.2), 16, dt);
      }
      for (let i = 0; i < spcBandMeshes.length; i++) {
        const bm = spcBandMeshes[i];
        const bandVal = curParams.acousticSpace.power ? (telem.bandSpaceLevels[i] ?? 0) : 0.05;
        bm.scale.y = THREE.MathUtils.damp(bm.scale.y, THREE.MathUtils.clamp(0.1 + bandVal * 1.2, 0.08, 1.25), 16, dt);
      }
      if (revVuNeedlePivot) {
        const liftNorm = curParams.revAmp.power
          ? THREE.MathUtils.clamp(telem.trueZeroProximity * 0.85 + telem.moduleLevels.revAmp * 0.35, 0, 1)
          : 0;
        const targetRevNeedle = THREE.MathUtils.lerp(0.68, -0.68, liftNorm);
        revVuNeedlePivot.rotation.z = THREE.MathUtils.damp(
          revVuNeedlePivot.rotation.z,
          targetRevNeedle,
          14,
          dt
        );
      }
      if (cryoTubeGlowMat) {
        cryoTubeGlowMat.emissiveIntensity = curParams.revAmp.power
          ? 0.48 + (telem.negLiftDb / 24) * 1.1 + telem.trueZeroProximity * 0.65
          : 0.04;
      }
      for (let i = 0; i < nclLadderMats.length; i++) {
        const thresh = (i + 1) / nclLadderMats.length;
        const active =
          curParams.negMaster.power &&
          (telem.moduleLevels.negMaster >= thresh * 0.72 || telem.trueZeroProximity >= thresh * 0.85);
        nclLadderMats[i].mat.emissiveIntensity = active ? 1.45 : 0.08;
      }
      for (let i = 0; i < zdbMeterMats.length; i++) {
        const thresh = (i + 1) / zdbMeterMats.length;
        const active = curParams.zeroDbBus.power && telem.trueZeroProximity >= thresh * 0.78;
        zdbMeterMats[i].mat.emissiveIntensity = active ? 1.55 : 0.08;
      }

      // Cabinet III Live Meters & Reels
      const tapeActive = curParams.tapeSat.power && telem.hasActiveAudio;
      const reelSpeed = tapeActive ? (curParams.tapeSat.ips30 ? 3.2 : 1.7) : 0.08;
      if (tapeReelLeft) tapeReelLeft.rotation.z -= reelSpeed * dt;
      if (tapeReelRight) tapeReelRight.rotation.z -= reelSpeed * dt;

      for (let i = 0; i < luxBarMeshes.length; i++) {
        const bm = luxBarMeshes[i];
        const hallVal = curParams.luxuryVerb.power
          ? (telem.luxRoomLevel ?? 0) * (0.7 + ((i % 3) * 0.18)) + telem.bass * 0.25
          : 0.05;
        bm.scale.y = THREE.MathUtils.damp(bm.scale.y, THREE.MathUtils.clamp(0.08 + hallVal * 1.15, 0.08, 1.25), 14, dt);
      }
      if (excTubeGlowMat) {
        excTubeGlowMat.emissiveIntensity = curParams.harmonicExciter.power
          ? 0.45 + curParams.harmonicExciter.harmonics * 0.9 + (telem.moduleLevels.harmonicExciter ?? 0) * 0.75
          : 0.04;
      }
      for (let i = 0; i < imgCorrMats.length; i++) {
        const thresh = (i + 1) / imgCorrMats.length;
        const corrNorm = THREE.MathUtils.clamp(((telem.stereoCorrelation ?? 1) + 1) * 0.5, 0, 1);
        const active = curParams.stereoImager.power && corrNorm >= thresh * 0.65;
        imgCorrMats[i].mat.emissiveIntensity = active ? 1.35 : 0.08;
      }
      for (let i = 0; i < finMeterMats.length; i++) {
        const thresh = (i + 1) / finMeterMats.length;
        const active = curParams.luxuryMaster.power && (telem.moduleLevels.luxuryMaster ?? 0) >= thresh * 0.72;
        finMeterMats[i].mat.emissiveIntensity = active ? 1.55 : 0.07;
      }
      for (const wMat of honeycombEnv.monitorWooferMats) {
        wMat.emissiveIntensity = 0.06 + telem.bass * 0.55;
      }

      // Cabinet IV Live Meters (PKD-17, DST-18, AGD-19)
      for (let i = 0; i < pkdBarMeshes.length; i++) {
        const bm = pkdBarMeshes[i];
        const dens = curParams.peakDensity.power ? (telem.bandPeakDensity?.[i] ?? 0) / 100 : 0.05;
        bm.scale.y = THREE.MathUtils.damp(bm.scale.y, THREE.MathUtils.clamp(0.08 + dens * 1.18, 0.08, 1.25), 16, dt);
      }
      const dstMechs = [
        telem.distortionMechanisms?.harmonicPct ?? 0,
        telem.distortionMechanisms?.eqShiftPct ?? 0,
        telem.distortionMechanisms?.dynamicsPct ?? 0,
        telem.distortionMechanisms?.phaseSpatialPct ?? 0,
      ];
      for (let i = 0; i < dstMatrixMats.length; i++) {
        const cell = dstMatrixMats[i];
        const mechVal = curParams.distortionMatrix.power ? (dstMechs[cell.row] ?? 0) / 100 : 0;
        const active = mechVal >= (cell.col + 0.5) / 4;
        cell.mat.emissiveIntensity = active ? 0.85 + mechVal * 0.9 : 0.07;
      }
      for (let i = 0; i < agdLadderMats.length; i++) {
        const thresh = (i + 1) / agdLadderMats.length;
        const grNorm = Math.min(1, ((telem.autoLimitGrDb ?? 0) + (telem.autoGateGrDb ?? 0) * 0.5) / 14);
        const active = curParams.autoGuard.power && (grNorm >= thresh * 0.65 || (telem.moduleLevels.autoGuard ?? 0) >= thresh * 0.85);
        agdLadderMats[i].mat.emissiveIntensity = active ? 1.45 : 0.08;
      }

      // Monochrome Neon Fractal + Dual 3D Reference Screens + DAC Stereoscope + Left Wing Distortion Layers
      fractalPortalGroup.visible = showFractalRef.current;
      fractalUniforms.uTime.value = tSec;
      fractalUniforms.uBass.value = THREE.MathUtils.damp(fractalUniforms.uBass.value, telem.bass, 10, dt);
      fractalUniforms.uMid.value = THREE.MathUtils.damp(fractalUniforms.uMid.value, telem.mid, 10, dt);
      fractalUniforms.uTreble.value = THREE.MathUtils.damp(fractalUniforms.uTreble.value, telem.treble, 10, dt);
      fractalUniforms.uBeat.value = THREE.MathUtils.damp(
        fractalUniforms.uBeat.value,
        telem.isBeatTriggered ? 1.0 : 0.0,
        12,
        dt
      );

      distortionLayersGroup.visible = curParams.distortionMatrix.showSignalLayers3D;

      const eng = audioEngineRef.current;

      // Round-robin CanvasTexture uploads (max 1 GPU upload per frame >=16ms apart for smooth 120 FPS)
      if (now - lastScreenStep >= 16) {
        lastScreenStep = now;
        const turn = screenTurn;
        screenTurn = (screenTurn + 1) % 4;
        const w = 1024;
        const h = 512;
        const plotW = w - 44;

        if (turn === 0) {
          screenCtx.fillStyle = '#07090e';
          screenCtx.fillRect(0, 0, w, h);

          screenCtx.fillStyle = '#111520';
          screenCtx.fillRect(0, 0, w, 46);
          screenCtx.fillStyle = '#f59e0b';
          screenCtx.font = '700 18px "IBM Plex Mono", monospace';
          screenCtx.textAlign = 'left';
          screenCtx.textBaseline = 'middle';
          const trackTitle = srcStatus.loadedFileName
            ? srcStatus.loadedFileName
            : srcStatus.isDronePlaying
            ? '432Hz HARMONIC DRONE'
            : srcStatus.isMicActive
            ? 'LIVE MIC INPUT'
            : 'AIM MASTER REFERENCE DISPLAY · CLICK TO EXPAND';
          screenCtx.fillText(trackTitle.slice(0, 48), 22, 23);

          const prog = playbackProgressRef.current;
          screenCtx.textAlign = 'right';
          screenCtx.fillStyle = '#cbd5e1';
          const curM = Math.floor((prog.currentSec || 0) / 60);
          const curS = Math.floor((prog.currentSec || 0) % 60);
          const durM = Math.floor((prog.durationSec || 0) / 60);
          const durS = Math.floor((prog.durationSec || 0) % 60);
          const timeStr = `${String(curM).padStart(2, '0')}:${String(curS).padStart(2, '0')} / ${String(durM).padStart(2, '0')}:${String(durS).padStart(2, '0')}`;
          screenCtx.fillText(timeStr, w - 22, 23);

          const eqTop = 62;
          const eqH = 290;
          screenCtx.strokeStyle = 'rgba(148,163,184,0.14)';
          screenCtx.lineWidth = 1;
          for (let r = 0; r <= 4; r++) {
            const gy = eqTop + (r / 4) * eqH;
            screenCtx.beginPath();
            screenCtx.moveTo(22, gy);
            screenCtx.lineTo(w - 22, gy);
            screenCtx.stroke();
          }
          for (let c = 0; c <= 8; c++) {
            const gx = 22 + (c / 8) * plotW;
            screenCtx.beginPath();
            screenCtx.moveTo(gx, eqTop);
            screenCtx.lineTo(gx, eqTop + eqH);
            screenCtx.stroke();
          }

          const barStep = plotW / 32;
          for (let b = 0; b < 32; b++) {
            const lvl = Math.min(1, Math.max(0.03, telem.freqBins[b] || 0));
            const bh = lvl * (eqH - 18);
            screenCtx.fillStyle = lvl > 0.8 ? '#fbbf24' : 'rgba(245, 158, 11, 0.42)';
            screenCtx.fillRect(24 + b * barStep, eqTop + eqH - bh, barStep - 4, bh);
          }

          const eq = curParams.eq;
          const eqMul = eq.power ? 1 : 0;
          screenCtx.beginPath();
          for (let s = 0; s <= 64; s++) {
            const u = s / 64;
            const x = 22 + u * plotW;
            const f = 20 * Math.pow(1000, u);
            const db =
              eqMul *
              ((eq.hpfEnabled && f < (eq.hpfFreq ?? 30) * 1.4 ? -12 * (1 - f / ((eq.hpfFreq ?? 30) * 1.4)) : 0) +
                (eq.lpfEnabled && f > (eq.lpfFreq ?? 18500) * 0.72 ? -12 * ((f - (eq.lpfFreq ?? 18500) * 0.72) / ((eq.lpfFreq ?? 18500) * 0.5)) : 0) +
                eq.lowGain * Math.exp(-Math.pow(Math.log2(f / (eq.lowFreq ?? 60)), 2) * 0.85) +
                eq.lowMidGain * Math.exp(-Math.pow(Math.log2(f / (eq.lowMidFreq ?? 350)), 2) * 1.3) +
                (eq.midGain ?? 0) * Math.exp(-Math.pow(Math.log2(f / (eq.midFreq ?? 1000)), 2) * 1.4) +
                eq.highMidGain * Math.exp(-Math.pow(Math.log2(f / (eq.highMidFreq ?? 2400)), 2) * 1.4) +
                eq.highGain * Math.exp(-Math.pow(Math.log2(f / (eq.highFreq ?? 10000)), 2) * 0.9));
            const y = eqTop + eqH * 0.5 - Math.max(-14, Math.min(14, db)) * (eqH / 32);
            if (s === 0) screenCtx.moveTo(x, y);
            else screenCtx.lineTo(x, y);
          }
          screenCtx.strokeStyle = eq.power ? '#fef3c7' : '#52525b';
          screenCtx.lineWidth = 3.2;
          screenCtx.stroke();

          const sbTop = 372;
          const sbH = 118;
          const sbMidY = sbTop + sbH * 0.5;
          screenCtx.fillStyle = '#0c0f17';
          screenCtx.fillRect(22, sbTop, plotW, sbH);
          screenCtx.strokeStyle = '#27272a';
          screenCtx.lineWidth = 1.5;
          screenCtx.strokeRect(22, sbTop, plotW, sbH);

          const traceLen = Math.min(64, telem.envTrace.length || 64);
          const sbStep = plotW / traceLen;
          for (let i = 0; i < traceLen; i++) {
            const val = Math.min(1, Math.max(0.04, (telem.envTrace[i] || 0) * 1.4 + (telem.freqBins[i % 32] || 0) * 0.35));
            const half = val * (sbH * 0.42);
            screenCtx.fillStyle = val > 0.85 ? '#38bdf8' : '#22d3ee';
            screenCtx.fillRect(24 + i * sbStep, sbMidY - half, sbStep - 3, half * 2);
          }
          screenTex.needsUpdate = true;
        } else if (turn === 1) {
          peakScreenCtx.fillStyle = '#07090e';
          peakScreenCtx.fillRect(0, 0, w, h);
          peakScreenCtx.fillStyle = '#111520';
          peakScreenCtx.fillRect(0, 0, w, 46);
          peakScreenCtx.fillStyle = '#06b6d4';
          peakScreenCtx.font = '700 18px "IBM Plex Mono", monospace';
          peakScreenCtx.textAlign = 'left';
          peakScreenCtx.textBaseline = 'middle';
          peakScreenCtx.fillText('PEAK EQ DENSITY & AUTO-GATE / LIMIT · CLICK TO EXPAND', 22, 23);

          peakScreenCtx.textAlign = 'right';
          peakScreenCtx.fillStyle = '#e2e8f0';
          peakScreenCtx.fillText(
            `DENS ${telem.peakDensityPct ?? 0}% · CREST ${(telem.crestFactorDb ?? 12).toFixed(1)}dB · DIST ${telem.distortionAffectedPct ?? 0}%`,
            w - 22,
            23
          );

          const pPlotY = 66;
          const pPlotH = 330;
          const pkSnap = eng ? eng.getPeakDensitySnapshot() : null;
          const bins48 = pkSnap ? pkSnap.bins48 : [];
          const hold48 = pkSnap ? pkSnap.peakHold48 : [];
          const pStep = plotW / 48;
          for (let b = 0; b < 48; b++) {
            const bv = Math.min(1, Math.max(0.02, bins48[b] ?? (telem.freqBins[Math.floor((b / 48) * 32)] || 0)));
            const bh = bv * (pPlotH - 16);
            const hot = bv * 100 >= curParams.peakDensity.densityTargetPct;
            peakScreenCtx.fillStyle = hot ? '#f43f5e' : '#06b6d4';
            peakScreenCtx.fillRect(24 + b * pStep, pPlotY + pPlotH - bh, pStep - 4, bh);
            const hv = Math.min(1, Math.max(bv, hold48[b] ?? bv));
            peakScreenCtx.fillStyle = '#fef08a';
            peakScreenCtx.fillRect(24 + b * pStep, pPlotY + pPlotH - hv * (pPlotH - 16) - 3, pStep - 4, 3);
          }

          const limY = pPlotY + ((-curParams.peakDensity.limitCeilingDb) / 72) * pPlotH;
          peakScreenCtx.strokeStyle = curParams.peakDensity.autoLimitEnabled ? '#f43f5e' : '#52525b';
          peakScreenCtx.lineWidth = 2.5;
          peakScreenCtx.beginPath();
          peakScreenCtx.moveTo(22, limY);
          peakScreenCtx.lineTo(w - 22, limY);
          peakScreenCtx.stroke();

          const gateY = pPlotY + ((-curParams.peakDensity.gateThresholdDb) / 72) * pPlotH;
          peakScreenCtx.strokeStyle = curParams.peakDensity.autoGateEnabled ? '#34d399' : '#52525b';
          peakScreenCtx.lineWidth = 2.5;
          peakScreenCtx.beginPath();
          peakScreenCtx.moveTo(22, gateY);
          peakScreenCtx.lineTo(w - 22, gateY);
          peakScreenCtx.stroke();

          peakScreenCtx.fillStyle = '#0c0f17';
          peakScreenCtx.fillRect(22, 412, plotW, 80);
          peakScreenCtx.font = '700 17px "IBM Plex Mono", monospace';
          peakScreenCtx.textAlign = 'left';
          peakScreenCtx.fillStyle = telem.autoGateActive ? '#34d399' : '#94a3b8';
          peakScreenCtx.fillText(
            `AUTO-GATE: ${curParams.peakDensity.autoGateEnabled ? (telem.autoGateActive ? 'ATTEN' : 'OPEN') : 'OFF'} (-${(telem.autoGateGrDb ?? 0).toFixed(1)}dB)`,
            40,
            452
          );
          peakScreenCtx.fillStyle = telem.autoLimitActive ? '#f43f5e' : '#94a3b8';
          peakScreenCtx.fillText(
            `AUTO-LIMIT: ${curParams.peakDensity.autoLimitEnabled ? (telem.autoLimitActive ? 'CLAMP' : 'ARMED') : 'OFF'} (-${(telem.autoLimitGrDb ?? 0).toFixed(1)}dB)`,
            420,
            452
          );
          peakScreenCtx.fillStyle = '#e8c488';
          peakScreenCtx.textAlign = 'right';
          peakScreenCtx.fillText(
            `MP3 AFFECTED: ${telem.distortionAffectedPct ?? 0}%`,
            w - 40,
            452
          );
          peakScreenTex.needsUpdate = true;
        } else if (turn === 2) {
          // Center Desk Monitor: Activated Modules & Signal Flow State
          flowScreenCtx.fillStyle = '#07090e';
          flowScreenCtx.fillRect(0, 0, w, h);
          flowScreenCtx.fillStyle = '#111520';
          flowScreenCtx.fillRect(0, 0, w, 46);
          flowScreenCtx.fillStyle = '#e8c488';
          flowScreenCtx.font = '700 18px "IBM Plex Mono", monospace';
          flowScreenCtx.textAlign = 'left';
          flowScreenCtx.textBaseline = 'middle';
          flowScreenCtx.fillText('AIM SIGNAL FLOW & ACTIVATED MODULES · CLICK FOR FULL SCOPE', 22, 23);

          const activeModules: Array<{ tag: string; on: boolean; color: string }> = [
            { tag: 'MP3-01', on: !curParams.player.muted && srcStatus.hasLoadedFile, color: '#f59e0b' },
            { tag: 'AMP-02', on: curParams.amp.power, color: '#f59e0b' },
            { tag: 'CMP-03', on: curParams.compressor.power, color: '#f59e0b' },
            { tag: 'EQ-04', on: curParams.eq.power, color: '#f59e0b' },
            { tag: 'EXP-05', on: curParams.masterPower, color: '#f59e0b' },
            { tag: 'INV-06', on: curParams.phaseNull.power, color: '#22d3ee' },
            { tag: 'SPC-07', on: curParams.acousticSpace.power, color: '#22d3ee' },
            { tag: 'REV-08', on: curParams.revAmp.power, color: '#22d3ee' },
            { tag: 'NCL-09', on: curParams.negMaster.power, color: '#22d3ee' },
            { tag: 'ZDB-10', on: curParams.zeroDbBus.power, color: '#22d3ee' },
            { tag: 'TAP-11', on: curParams.tapeSat.power, color: '#e8c488' },
            { tag: 'LUX-12', on: curParams.luxuryVerb.power, color: '#e8c488' },
            { tag: 'EXC-13', on: curParams.harmonicExciter.power, color: '#e8c488' },
            { tag: 'IMG-14', on: curParams.stereoImager.power, color: '#e8c488' },
            { tag: 'FIN-15', on: curParams.luxuryMaster.power, color: '#e8c488' },
            { tag: 'DAC-16', on: curParams.dacStereoscope.power, color: '#38bdf8' },
            { tag: 'PKD-17', on: curParams.peakDensity.power, color: '#38bdf8' },
            { tag: 'DST-18', on: curParams.distortionMatrix.power, color: '#fb7185' },
            { tag: 'AGD-19', on: curParams.autoGuard.power, color: '#38bdf8' },
          ];
          const activeCount = activeModules.filter((m) => m.on).length;
          flowScreenCtx.textAlign = 'right';
          flowScreenCtx.fillStyle = activeCount > 0 ? '#34d399' : '#e2e8f0';
          flowScreenCtx.fillText(
            `ACTIVE: ${activeCount}/19 · MP3 AFFECTED: ${telem.distortionAffectedPct ?? 0}%`,
            w - 22,
            23
          );

          const chainNodes = [
            {
              label: srcStatus.isMicActive
                ? srcStatus.isMicMuted
                  ? 'MIC (MUTED)'
                  : 'MIC LIVE'
                : srcStatus.loadedFileName
                ? 'MP3 SRC'
                : 'IDLE SRC',
              sub: 'GLASS PIANO -> SSL',
              color: srcStatus.isMicActive && !srcStatus.isMicMuted ? '#34d399' : '#f59e0b',
            },
            { label: 'CAB I', sub: 'MP3..EXP', color: activeModules.slice(0, 5).some((m) => m.on) ? '#f59e0b' : '#52525b' },
            { label: 'CAB II', sub: 'INV..ZDB', color: activeModules.slice(5, 10).some((m) => m.on) ? '#22d3ee' : '#52525b' },
            { label: 'CAB III', sub: 'TAP..FIN', color: activeModules.slice(10, 15).some((m) => m.on) ? '#e8c488' : '#52525b' },
            { label: 'CAB IV', sub: 'DAC..AGD', color: activeModules.slice(15, 19).some((m) => m.on) ? '#38bdf8' : '#52525b' },
            { label: 'SSL 9000', sub: 'G-BUS SUM', color: curParams.sslConsole.power ? '#f59e0b' : '#52525b' },
            { label: 'WALLS', sub: 'TWIN MON', color: telem.rms > 0.01 ? '#34d399' : '#52525b' },
          ];
          const nodeW = 122;
          const nodeGap = 19;
          for (let ci = 0; ci < chainNodes.length; ci++) {
            const nx = 26 + ci * (nodeW + nodeGap);
            const ny = 66;
            const cn = chainNodes[ci];
            flowScreenCtx.fillStyle = '#0c1018';
            flowScreenCtx.fillRect(nx, ny, nodeW, 74);
            flowScreenCtx.strokeStyle = cn.color;
            flowScreenCtx.lineWidth = 2;
            flowScreenCtx.strokeRect(nx, ny, nodeW, 74);
            flowScreenCtx.fillStyle = cn.color;
            flowScreenCtx.font = '700 15px "IBM Plex Mono", monospace';
            flowScreenCtx.textAlign = 'center';
            flowScreenCtx.fillText(cn.label, nx + nodeW * 0.5, ny + 26);
            flowScreenCtx.fillStyle = '#94a3b8';
            flowScreenCtx.font = '500 12px "IBM Plex Mono", monospace';
            flowScreenCtx.fillText(cn.sub, nx + nodeW * 0.5, ny + 52);

            if (ci < chainNodes.length - 1) {
              const ax = nx + nodeW + 3;
              const ay = ny + 37;
              flowScreenCtx.strokeStyle = telem.hasActiveAudio ? '#f59e0b' : '#475569';
              flowScreenCtx.beginPath();
              flowScreenCtx.moveTo(ax, ay);
              flowScreenCtx.lineTo(ax + nodeGap - 6, ay);
              flowScreenCtx.stroke();
            }
          }

          const cols = 5;
          const cardW = 186;
          const cardH = 54;
          const cardGapX = 12;
          const cardGapY = 12;
          for (let mi = 0; mi < activeModules.length; mi++) {
            const m = activeModules[mi];
            const col = mi % cols;
            const row = Math.floor(mi / cols);
            const cx = 24 + col * (cardW + cardGapX);
            const cy = 160 + row * (cardH + cardGapY);
            flowScreenCtx.fillStyle = m.on ? 'rgba(16, 185, 129, 0.14)' : '#0c0f17';
            flowScreenCtx.fillRect(cx, cy, cardW, cardH);
            flowScreenCtx.strokeStyle = m.on ? m.color : '#27272a';
            flowScreenCtx.lineWidth = m.on ? 2 : 1;
            flowScreenCtx.strokeRect(cx, cy, cardW, cardH);
            flowScreenCtx.textAlign = 'left';
            flowScreenCtx.font = '700 15px "IBM Plex Mono", monospace';
            flowScreenCtx.fillStyle = m.on ? m.color : '#71717a';
            flowScreenCtx.fillText(m.tag, cx + 12, cy + 27);
            flowScreenCtx.textAlign = 'right';
            flowScreenCtx.font = '600 13px "IBM Plex Mono", monospace';
            flowScreenCtx.fillStyle = m.on ? '#34d399' : '#64748b';
            flowScreenCtx.fillText(m.on ? 'ACTIVE' : 'NEUTRAL', cx + cardW - 12, cy + 27);
          }

          {
            const cx = 24 + 4 * (cardW + cardGapX);
            const cy = 160 + 3 * (cardH + cardGapY);
            const pianoHot = lastPianoNoteInfo !== null && now - lastPianoNoteInfo.atMs < 3500;
            flowScreenCtx.fillStyle = pianoHot ? 'rgba(56, 189, 248, 0.22)' : '#0c0f17';
            flowScreenCtx.fillRect(cx, cy, cardW, cardH);
            flowScreenCtx.strokeStyle = pianoHot ? '#38bdf8' : '#334155';
            flowScreenCtx.lineWidth = pianoHot ? 2 : 1.5;
            flowScreenCtx.strokeRect(cx, cy, cardW, cardH);
            flowScreenCtx.textAlign = 'left';
            flowScreenCtx.font = '700 14px "IBM Plex Mono", monospace';
            flowScreenCtx.fillStyle = '#38bdf8';
            flowScreenCtx.fillText('PIANO->SSL', cx + 10, cy + 27);
            flowScreenCtx.textAlign = 'right';
            flowScreenCtx.fillStyle = pianoHot ? '#f8fafc' : '#94a3b8';
            flowScreenCtx.fillText(
              pianoHot && lastPianoNoteInfo ? lastPianoNoteInfo.note : 'READY',
              cx + cardW - 10,
              cy + 27
            );
          }

          flowScreenCtx.fillStyle = '#0c0f17';
          flowScreenCtx.fillRect(22, 430, plotW, 62);
          flowScreenCtx.font = '600 16px "IBM Plex Mono", monospace';
          flowScreenCtx.textAlign = 'left';
          flowScreenCtx.fillStyle = activeCount === 0 ? '#34d399' : '#fbbf24';
          flowScreenCtx.fillText(
            activeCount === 0
              ? 'NEUTRAL BYPASS · 100% ORIGINAL SOURCE TRANSPARENCY'
              : `SIGNAL MODIFIED BY ${activeCount} ACTIVE MODULES · CABLES: ${cablesRef.current.length}`,
            38,
            461
          );
          flowScreenCtx.textAlign = 'right';
          flowScreenCtx.fillStyle = '#cbd5e1';
          flowScreenCtx.fillText(
            `RMS ${Math.round(telem.rms * 100)}% · PEAK ${Math.round(telem.peak * 100)}%`,
            w - 38,
            461
          );
          flowScreenTex.needsUpdate = true;
        } else if (turn === 3 && dacScopeCtx && dacScopeTex) {
          const sw = 512;
          const sh = 256;
          dacScopeCtx.fillStyle = '#04120c';
          dacScopeCtx.fillRect(0, 0, sw, sh);
          dacScopeCtx.strokeStyle = 'rgba(34,197,94,0.22)';
          dacScopeCtx.lineWidth = 1;
          dacScopeCtx.beginPath();
          dacScopeCtx.moveTo(sw * 0.5, 0);
          dacScopeCtx.lineTo(sw * 0.5, sh);
          dacScopeCtx.moveTo(0, sh * 0.5);
          dacScopeCtx.lineTo(sw, sh * 0.5);
          dacScopeCtx.stroke();

          if (eng) {
            const xy = eng.getStereoscopeXY(dacLBuf, dacRBuf);
            dacScopeCtx.strokeStyle = curParams.dacStereoscope.power ? '#4ade80' : '#52525b';
            dacScopeCtx.lineWidth = 2.4;
            dacScopeCtx.beginPath();
            for (let i = 0; i < xy.count; i++) {
              const l = dacLBuf[i];
              const r = dacRBuf[i];
              const mid = (l + r) * 0.707;
              const side = (l - r) * 0.707;
              const px = sw * 0.34 + side * 120;
              const py = sh * 0.5 - mid * 105;
              if (i === 0) dacScopeCtx.moveTo(px, py);
              else dacScopeCtx.lineTo(px, py);
            }
            dacScopeCtx.stroke();
          }

          const steps = Math.max(4, curParams.dacStereoscope.oversampleFactor * 4);
          dacScopeCtx.strokeStyle = '#22d3ee';
          dacScopeCtx.lineWidth = 2;
          dacScopeCtx.beginPath();
          for (let i = 0; i < 40; i++) {
            const u = i / 39;
            const raw = Math.sin(u * Math.PI * 2);
            const q = Math.round(raw * steps) / steps;
            const px = 310 + u * 180;
            const py = sh * 0.5 - q * 75;
            if (i === 0) dacScopeCtx.moveTo(px, py);
            else dacScopeCtx.lineTo(px, py);
          }
          dacScopeCtx.stroke();

          dacScopeCtx.fillStyle = '#bbf7d0';
          dacScopeCtx.font = '700 18px "IBM Plex Mono", monospace';
          dacScopeCtx.textAlign = 'left';
          dacScopeCtx.fillText(
            `${curParams.dacStereoscope.oversampleFactor}x DAC · CORR ${(telem.dacPhaseCorrelation ?? 1).toFixed(2)}`,
            14,
            24
          );
          dacScopeTex.needsUpdate = true;
        }
      }

      if (distortionLayersGroup.visible && now - lastDistortDraw >= 33) {
        lastDistortDraw = now;
        const matData = eng ? eng.getDistortionMatrixData() : null;
        const harmRatio = (telem.distortionMechanisms?.harmonicPct ?? 0) / 100;
        const eqRatio = (telem.distortionMechanisms?.eqShiftPct ?? 0) / 100;
        const dynRatio = (telem.distortionMechanisms?.dynamicsPct ?? 0) / 100;
        for (let li = 0; li < distortionLayerGeos.length; li++) {
          const { ribbonGeo, lineGeo } = distortionLayerGeos[li];
          const posAttr = ribbonGeo.getAttribute('position') as THREE.BufferAttribute;
          const lineAttr = lineGeo.getAttribute('position') as THREE.BufferAttribute;
          const rArr = posAttr.array as Float32Array;
          const lArr = lineAttr.array as Float32Array;
          for (let x = 0; x < 64; x++) {
            const dryBin = matData ? matData.dryBins64[x] : (telem.freqBins[x >> 1] || 0);
            const wetBin = matData ? matData.wetBins64[x] : (telem.freqBins[x >> 1] || 0);
            const bandIdx = Math.min(7, Math.floor((x / 64) * 8));
            const bandAff = ((telem.bandAffectedPct?.[bandIdx] ?? 0) / 100);
            let disp = 0;
            if (li === 0) disp = dryBin * 0.85;
            else if (li === 1) disp = Math.min(1.0, Math.abs(wetBin - dryBin) * 1.8 + eqRatio * 0.45 * (0.4 + bandAff));
            else if (li === 2) disp = Math.min(1.0, harmRatio * 0.72 * (0.35 + bandAff) + wetBin * 0.25);
            else disp = Math.min(1.0, dynRatio * 0.78 + ((telem.autoLimitGrDb ?? 0) / 12) * 0.5);

            const yVal = disp * 0.68;
            rArr[x * 3 + 1] = -0.36 + yVal;
            rArr[(64 + x) * 3 + 1] = -0.36;
            lArr[x * 3 + 1] = -0.36 + yVal;
          }
          posAttr.needsUpdate = true;
          lineAttr.needsUpdate = true;
        }
      }

      // X-Ray See-Through Honeycomb Walls & Behind-Rack Transparency (check both Split Wings)
      _camLocal.copy(camera.position);
      leftWingGroup.worldToLocal(_camLocal);
      const behindLeftWing = _camLocal.z < -0.55 && Math.abs(_camLocal.x) < 3.6;
      _camLocal.copy(camera.position);
      rightWingGroup.worldToLocal(_camLocal);
      const behindRightWing = _camLocal.z < -0.55 && Math.abs(_camLocal.x) < 3.6;
      const isBehindRack = behindLeftWing || behindRightWing || cameraPresetRef.current === 'rear';
      const wantXRay = xRayWallsRef.current || isBehindRack;
      const targetWallOpacity = wantXRay ? 0.09 : 1.0;
      const targetWireOpacity = wantXRay ? 0.42 : 0.0;

      for (const wm of honeycombEnv.wallMats) {
        wm.opacity = THREE.MathUtils.damp(wm.opacity, targetWallOpacity, 10, dt);
        wm.depthWrite = wm.opacity > 0.72;
      }
      honeycombEnv.wireMat.opacity = THREE.MathUtils.damp(
        honeycombEnv.wireMat.opacity,
        targetWireOpacity,
        10,
        dt
      );

      const rackShellOpacity = abstractRacksRef.current ? 0.22 : 1.0;
      const rackShellDepth = !abstractRacksRef.current;
      [
        sideCheekCab1Mat,
        sideCheekCab2Mat,
        sideCheekCab3Mat,
        sideCheekCab4Mat,
        chassisMat,
        trimRailMat,
      ].forEach((m) => {
        m.opacity = THREE.MathUtils.damp(m.opacity, rackShellOpacity, 10, dt);
        m.depthWrite = rackShellDepth;
      });

      // Compute angular sway impulse for real moving Verlet cables
      const curAzimuth = camYaw;
      let dAz = curAzimuth - prevCamAzimuth;
      if (dAz > Math.PI) dAz -= Math.PI * 2;
      if (dAz < -Math.PI) dAz += Math.PI * 2;
      prevCamAzimuth = curAzimuth;

      swayVelocity = THREE.MathUtils.damp(
        swayVelocity + THREE.MathUtils.clamp(dAz, -0.15, 0.15) * 4.5,
        0,
        5.0,
        dt
      );
      const beatKick = telem.isBeatTriggered ? 0.55 + telem.bass * 0.9 : 0;

      if (cableGroup.visible) {
        for (const cm of activeCableMeshes) {
        const jA = jackMap.get(cm.from);
        const jB = jackMap.get(cm.to);
        if (!jA || !jB) continue;

        const pStart = jA.worldAnchorLocal;
        const pEnd =
          cm.isDetachedTail && activeCableDrag && activeCableDrag.hasMoved
            ? activeCableDrag.loosePos
            : jB.worldAnchorLocal;

        stepVerletChain(
          cm.nodes,
          cm.prevNodes,
          cm.restLen,
          pStart,
          pEnd,
          dt,
          swayVelocity,
          beatKick,
          cm.phaseOffset,
          tSec
        );

        updateDynamicCableGeometry(cm.tubeGeo, cm.curve, 0.020);
        cm.plugA.position.copy(cm.nodes[0]);
        cm.plugB.position.copy(cm.nodes[cm.nodes.length - 1]);

        const energy = telem.cableEnergy[cm.cableId] ?? 0;
        const activeFlow = energy > 0.012 || telem.hasActiveAudio;
        const speed = 0.28 + energy * 1.65;
        const beadScale = activeFlow ? 0.55 + energy * 1.15 : 0.25;
        cm.beadMat.opacity = activeFlow ? Math.min(1, 0.4 + energy * 0.9) : 0.18;

        for (let b = 0; b < BEADS_PER_CABLE; b++) {
          const u = ((tSec * speed + b / BEADS_PER_CABLE + cm.phaseOffset) % 1 + 1) % 1;
          cm.curve.getPointAt(u, _beadPos);
          _beadObj.position.copy(_beadPos);
          _beadObj.scale.setScalar(beadScale);
          _beadObj.updateMatrix();
          cm.beads.setMatrixAt(b, _beadObj.matrix);
        }
        cm.beads.instanceMatrix.needsUpdate = true;
        }
      }

      if (
        cableGroup.visible &&
        activeCableDrag &&
        activeCableDrag.hasMoved &&
        activeCableDrag.mode !== 'rewire_existing'
      ) {
        const dist = activeCableDrag.fixedPos.distanceTo(activeCableDrag.loosePos);
        const restLen = Math.max(dist * 1.18 + 0.18, 0.35) / (CABLE_NODE_COUNT - 1);
        stepVerletChain(
          dragNodes,
          dragPrevNodes,
          restLen,
          activeCableDrag.fixedPos,
          activeCableDrag.loosePos,
          dt,
          swayVelocity,
          0,
          0,
          tSec
        );
        updateDynamicCableGeometry(dragTubeGeo, dragCurve, 0.021);
        dragPlugLoose.position.copy(activeCableDrag.loosePos);
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) {
        afterDraw(() => tick(performance.now()));
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    frameId = requestAnimationFrame(tick);

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const aspect = w / h;
      camera.aspect = aspect;
      camera.fov = aspect < 0.78 ? 68 : 48;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
      if (focusedRackIndexRef.current !== null) {
        const target = computeWholeRackCameraTarget(focusedRackIndexRef.current);
        camGoal.pos.copy(target.pos);
        camGoal.yaw = target.yaw;
        camGoal.pitch = target.pitch;
        camGoal.mode = 'rack';
        camGoal.active = true;
      } else if (seatModeRef.current === 'seated') {
        const seated = computeSeatedSideGoal(activeSideRef.current);
        seatedAnchorPos.copy(seated.pos);
        setCameraGoalPoint(seated.pos, seated.look, 'side');
      } else if (seatModeRef.current === 'couch') {
        applyCouchGoal(couchFocusTargetRef.current);
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      disposed = true;
      sceneActionsRef.current = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      torontoSkyline.dispose();
      honeycombEnv.dispose();
      recordingBooth.dispose();
      centerDeskSsl.dispose();
      chair.dispose();
      glassPiano.dispose();
      for (const cm of activeCableMeshes) {
        cm.tubeGeo.dispose();
        cm.tubeMat.dispose();
        cm.plugMat.dispose();
        cm.beadMat.dispose();
      }
      for (const d of disposables) {
        d.dispose();
      }
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [telemetryRef]);

  return <div ref={mountRef} className="w-full h-full relative" />;
};
