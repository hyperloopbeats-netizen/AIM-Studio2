import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { StudioAudioEngine } from '../engine/audioEngine';
import { AbLoopState, AudioTelemetry, Mp3TrackEntry, RackModuleId, RackParameters } from '../types/studio';
import { WaveformSeekbar } from './WaveformSeekbar';

type AnalyzerMode = 'bars_curve' | 'filled' | 'pre_post';
type DisplayTheme = 'amber' | 'cyan' | 'noir';
type EqBandId = 'hpf' | 'low' | 'lowMid' | 'mid' | 'highMid' | 'high' | 'lpf';

interface MasterDisplayScreenProps {
  open: boolean;
  onClose: () => void;
  audioEngine: StudioAudioEngine;
  params: RackParameters;
  telemetryRef: React.MutableRefObject<AudioTelemetry>;
  tracks: Mp3TrackEntry[];
  activeTrackId: string | null;
  sourceStatus: {
    isFilePlaying: boolean;
    hasLoadedFile: boolean;
    loadedFileName: string | null;
    isDronePlaying: boolean;
    isMicActive: boolean;
    isTestTonePlaying: boolean;
  };
  playbackProgress: { currentSec: number; durationSec: number };
  abLoop: AbLoopState;
  onUpdateParam: (
    moduleId: RackModuleId,
    controlId: string,
    value: number | boolean | string
  ) => void;
  onOpenFilePicker: () => void;
  onSelectTrack: (trackId: string) => void;
  onPlayPauseFile: () => void;
  onStopFile: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onSkipBy: (sec: number) => void;
  onSeekFile: (normPos: number) => void;
  onSetAbPoint: (point: 'a' | 'b' | 'clear') => void;
}

interface BandDescriptor {
  id: EqBandId;
  short: string;
  label: string;
  color: string;
  minFreq: number;
  maxFreq: number;
  hasGain: boolean;
  hasQ: boolean;
  freqKey: string;
  gainKey?: string;
  qKey?: string;
  enableKey?: string;
}

const BANDS: BandDescriptor[] = [
  {
    id: 'hpf',
    short: 'HPF',
    label: 'High-Pass Cut',
    color: '#94a3b8',
    minFreq: 20,
    maxFreq: 250,
    hasGain: false,
    hasQ: false,
    freqKey: 'hpfFreq',
    enableKey: 'hpfEnabled',
  },
  {
    id: 'low',
    short: 'LF',
    label: 'Low Shelf',
    color: '#f59e0b',
    minFreq: 25,
    maxFreq: 300,
    hasGain: true,
    hasQ: true,
    freqKey: 'lowFreq',
    gainKey: 'lowGain',
    qKey: 'lowQ',
  },
  {
    id: 'lowMid',
    short: 'LMF',
    label: 'Low-Mid Bell',
    color: '#22d3ee',
    minFreq: 80,
    maxFreq: 1200,
    hasGain: true,
    hasQ: true,
    freqKey: 'lowMidFreq',
    gainKey: 'lowMidGain',
    qKey: 'lowMidQ',
  },
  {
    id: 'mid',
    short: 'MF',
    label: 'Center Mid Bell',
    color: '#34d399',
    minFreq: 250,
    maxFreq: 4000,
    hasGain: true,
    hasQ: true,
    freqKey: 'midFreq',
    gainKey: 'midGain',
    qKey: 'midQ',
  },
  {
    id: 'highMid',
    short: 'HMF',
    label: 'Presence Bell',
    color: '#a78bfa',
    minFreq: 800,
    maxFreq: 9000,
    hasGain: true,
    hasQ: true,
    freqKey: 'highMidFreq',
    gainKey: 'highMidGain',
    qKey: 'presenceQ',
  },
  {
    id: 'high',
    short: 'HF',
    label: 'High Air Shelf',
    color: '#fb7185',
    minFreq: 3000,
    maxFreq: 18000,
    hasGain: true,
    hasQ: true,
    freqKey: 'highFreq',
    gainKey: 'highGain',
    qKey: 'highQ',
  },
  {
    id: 'lpf',
    short: 'LPF',
    label: 'Low-Pass Cut',
    color: '#cbd5e1',
    minFreq: 4000,
    maxFreq: 20000,
    hasGain: false,
    hasQ: false,
    freqKey: 'lpfFreq',
    enableKey: 'lpfEnabled',
  },
];

const FREQ_TICKS = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const DB_TICKS = [18, 12, 6, 0, -6, -12, -18];
const MIN_F = 20;
const MAX_F = 20000;
const LOG_SPAN = Math.log10(MAX_F / MIN_F);

function freqToNorm(f: number): number {
  const clamped = Math.max(MIN_F, Math.min(MAX_F, f));
  return Math.log10(clamped / MIN_F) / LOG_SPAN;
}

function normToFreq(u: number): number {
  const clamped = Math.max(0, Math.min(1, u));
  return MIN_F * Math.pow(MAX_F / MIN_F, clamped);
}

function formatHz(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${Math.round(hz)} Hz`;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Exact second-order Audio EQ Cookbook digital biquad magnitude response (dB) at frequency f.
 */
function biquadMagDb(
  type: 'highpass' | 'lowpass' | 'lowshelf' | 'highshelf' | 'peaking',
  f: number,
  fc: number,
  q: number,
  gainDb: number,
  fs: number
): number {
  const w0 = (2 * Math.PI * Math.min(fs * 0.48, Math.max(10, fc))) / fs;
  const w = (2 * Math.PI * Math.min(fs * 0.49, Math.max(5, f))) / fs;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * Math.max(0.25, q));
  const A = Math.pow(10, gainDb / 40);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (type === 'highpass') {
    b0 = (1 + cosW0) / 2;
    b1 = -(1 + cosW0);
    b2 = (1 + cosW0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (type === 'lowpass') {
    b0 = (1 - cosW0) / 2;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (type === 'peaking') {
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW0;
    a2 = 1 - alpha / A;
  } else if (type === 'lowshelf') {
    const beta = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - (A - 1) * cosW0 + beta);
    b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
    b2 = A * (A + 1 - (A - 1) * cosW0 - beta);
    a0 = A + 1 + (A - 1) * cosW0 + beta;
    a1 = -2 * (A - 1 + (A + 1) * cosW0);
    a2 = A + 1 + (A - 1) * cosW0 - beta;
  } else if (type === 'highshelf') {
    const beta = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 + (A - 1) * cosW0 + beta);
    b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
    b2 = A * (A + 1 + (A - 1) * cosW0 - beta);
    a0 = A + 1 - (A - 1) * cosW0 + beta;
    a1 = 2 * (A - 1 - (A + 1) * cosW0);
    a2 = A + 1 - (A - 1) * cosW0 - beta;
  }

  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = Math.cos(2 * w);
  const sin2W = Math.sin(2 * w);

  const numRe = b0 + b1 * cosW + b2 * cos2W;
  const numIm = -(b1 * sinW + b2 * sin2W);
  const denRe = a0 + a1 * cosW + a2 * cos2W;
  const denIm = -(a1 * sinW + a2 * sin2W);

  const magSq = (numRe * numRe + numIm * numIm) / Math.max(1e-12, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-6, magSq));
}

export const MasterDisplayScreen: React.FC<MasterDisplayScreenProps> = ({
  open,
  onClose,
  audioEngine,
  params,
  telemetryRef,
  tracks,
  activeTrackId,
  sourceStatus,
  playbackProgress,
  abLoop,
  onUpdateParam,
  onOpenFilePicker,
  onSelectTrack,
  onPlayPauseFile,
  onStopFile,
  onNextTrack,
  onPrevTrack,
  onSkipBy,
  onSeekFile,
  onSetAbPoint,
}) => {
  const [selectedBand, setSelectedBand] = useState<EqBandId>('lowMid');
  const [analyzerMode, setAnalyzerMode] = useState<AnalyzerMode>('bars_curve');
  const [theme, setTheme] = useState<DisplayTheme>('amber');

  const eqCanvasRef = useRef<HTMLCanvasElement>(null);
  const eqWrapRef = useRef<HTMLDivElement>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement>(null);
  const waveWrapRef = useRef<HTMLDivElement>(null);

  const paramsRef = useRef(params);
  const selectedBandRef = useRef(selectedBand);
  const analyzerModeRef = useRef(analyzerMode);
  const themeRef = useRef(theme);
  const dragBandRef = useRef<EqBandId | null>(null);
  const peakHoldRef = useRef<Float32Array>(new Float32Array(96));
  const soundbarHoldRef = useRef<Float32Array>(new Float32Array(48));

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);
  useEffect(() => {
    selectedBandRef.current = selectedBand;
  }, [selectedBand]);
  useEffect(() => {
    analyzerModeRef.current = analyzerMode;
  }, [analyzerMode]);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const eqValues = useMemo(() => {
    const eq = params.eq;
    return {
      power: eq.power,
      hpfEnabled: Boolean(eq.hpfEnabled),
      hpfFreq: eq.hpfFreq ?? 30,
      lpfEnabled: Boolean(eq.lpfEnabled),
      lpfFreq: eq.lpfFreq ?? 18500,
      lowFreq: eq.lowFreq ?? 60,
      lowGain: eq.lowGain,
      lowQ: eq.lowQ ?? 0.71,
      lowMidFreq: eq.lowMidFreq ?? 350,
      lowMidGain: eq.lowMidGain,
      lowMidQ: eq.lowMidQ ?? 1.0,
      midFreq: eq.midFreq ?? 1000,
      midGain: eq.midGain ?? 0,
      midQ: eq.midQ ?? 1.0,
      highMidFreq: eq.highMidFreq ?? 2400,
      highMidGain: eq.highMidGain,
      presenceQ: eq.presenceQ ?? 1.2,
      highFreq: eq.highFreq ?? 10000,
      highGain: eq.highGain,
      highQ: eq.highQ ?? 0.71,
    };
  }, [params.eq]);

  const getBandState = useCallback(
    (id: EqBandId, p: RackParameters) => {
      const e = p.eq;
      switch (id) {
        case 'hpf':
          return { freq: e.hpfFreq ?? 30, gain: 0, q: 0.707, enabled: Boolean(e.hpfEnabled) };
        case 'low':
          return { freq: e.lowFreq ?? 60, gain: e.lowGain, q: e.lowQ ?? 0.71, enabled: true };
        case 'lowMid':
          return { freq: e.lowMidFreq ?? 350, gain: e.lowMidGain, q: e.lowMidQ ?? 1.0, enabled: true };
        case 'mid':
          return { freq: e.midFreq ?? 1000, gain: e.midGain ?? 0, q: e.midQ ?? 1.0, enabled: true };
        case 'highMid':
          return { freq: e.highMidFreq ?? 2400, gain: e.highMidGain, q: e.presenceQ ?? 1.2, enabled: true };
        case 'high':
          return { freq: e.highFreq ?? 10000, gain: e.highGain, q: e.highQ ?? 0.71, enabled: true };
        case 'lpf':
          return { freq: e.lpfFreq ?? 18500, gain: 0, q: 0.707, enabled: Boolean(e.lpfEnabled) };
      }
    },
    []
  );

  // High-FPS Render Loop for Parametric EQ + Spectrum Analyzer + Live Wave Soundbar
  useEffect(() => {
    if (!open) return;
    let raf = 0;

    const palette = {
      amber: {
        primary: '#f59e0b',
        primaryRgb: '245, 158, 11',
        secondary: '#fbbf24',
        curve: '#fef3c7',
        wave: '#fbbf24',
      },
      cyan: {
        primary: '#22d3ee',
        primaryRgb: '34, 211, 238',
        secondary: '#38bdf8',
        curve: '#e0f2fe',
        wave: '#38bdf8',
      },
      noir: {
        primary: '#e4e4e7',
        primaryRgb: '228, 228, 231',
        secondary: '#a1a1aa',
        curve: '#ffffff',
        wave: '#f4f4f5',
      },
    };

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const specData = audioEngine.getSpectrumAndWaveData();
      const telem = telemetryRef.current;
      const p = paramsRef.current;
      const eq = p.eq;
      const pal = palette[themeRef.current];
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      // --- 1. PARAMETRIC EQ + SPECTRUM ANALYZER CANVAS ---
      const eqCanvas = eqCanvasRef.current;
      const eqWrap = eqWrapRef.current;
      if (eqCanvas && eqWrap) {
        const w = Math.max(320, eqWrap.clientWidth);
        const h = Math.max(220, eqWrap.clientHeight);
        if (eqCanvas.width !== Math.round(w * dpr) || eqCanvas.height !== Math.round(h * dpr)) {
          eqCanvas.width = Math.round(w * dpr);
          eqCanvas.height = Math.round(h * dpr);
        }
        const ctx = eqCanvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          const padL = 42;
          const padR = 16;
          const padT = 16;
          const padB = 26;
          const plotW = w - padL - padR;
          const plotH = h - padT - padB;
          const midY = padT + plotH * 0.5;
          const dbToY = (db: number) => padT + ((18 - Math.max(-18, Math.min(18, db))) / 36) * plotH;

          ctx.fillStyle = '#07090e';
          ctx.fillRect(0, 0, w, h);

          // dB horizontal grid
          ctx.font = '500 10px "IBM Plex Mono", monospace';
          ctx.textBaseline = 'middle';
          for (const db of DB_TICKS) {
            const y = dbToY(db);
            ctx.strokeStyle = db === 0 ? 'rgba(226, 232, 240, 0.25)' : 'rgba(148, 163, 184, 0.1)';
            ctx.lineWidth = db === 0 ? 1.2 : 1;
            ctx.beginPath();
            ctx.moveTo(padL, y);
            ctx.lineTo(padL + plotW, y);
            ctx.stroke();

            ctx.fillStyle = db === 0 ? '#cbd5e1' : '#64748b';
            ctx.textAlign = 'right';
            ctx.fillText(`${db > 0 ? '+' : ''}${db}`, padL - 6, y);
          }

          // Frequency vertical log grid
          ctx.textBaseline = 'top';
          for (const ft of FREQ_TICKS) {
            const x = padL + freqToNorm(ft) * plotW;
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, padT);
            ctx.lineTo(x, padT + plotH);
            ctx.stroke();

            ctx.fillStyle = '#64748b';
            ctx.textAlign = 'center';
            ctx.fillText(ft >= 1000 ? `${ft / 1000}k` : `${ft}`, x, padT + plotH + 7);
          }

          // Spectrum Analyzer (96 logarithmic bands 20Hz..20kHz)
          const SPEC_BANDS = 96;
          const nyq = specData.sampleRate * 0.5;
          const binCount = specData.postBins.length;
          const barW = plotW / SPEC_BANDS;
          const peakHold = peakHoldRef.current;

          if (analyzerModeRef.current === 'pre_post') {
            ctx.beginPath();
            ctx.moveTo(padL, padT + plotH);
            for (let b = 0; b < SPEC_BANDS; b++) {
              const f0 = MIN_F * Math.pow(MAX_F / MIN_F, b / SPEC_BANDS);
              const f1 = MIN_F * Math.pow(MAX_F / MIN_F, (b + 1) / SPEC_BANDS);
              const i0 = Math.max(0, Math.min(binCount - 1, Math.round((f0 / nyq) * binCount)));
              const i1 = Math.max(i0, Math.min(binCount - 1, Math.round((f1 / nyq) * binCount)));
              let mx = 0;
              for (let k = i0; k <= i1; k++) {
                if (specData.preBins[k] > mx) mx = specData.preBins[k];
              }
              const norm = mx / 255;
              const y = padT + plotH * (1 - norm * 0.92);
              ctx.lineTo(padL + (b + 0.5) * barW, y);
            }
            ctx.lineTo(padL + plotW, padT + plotH);
            ctx.closePath();
            ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          if (analyzerModeRef.current === 'filled' || analyzerModeRef.current === 'pre_post') {
            ctx.beginPath();
            ctx.moveTo(padL, padT + plotH);
            for (let b = 0; b < SPEC_BANDS; b++) {
              const f0 = MIN_F * Math.pow(MAX_F / MIN_F, b / SPEC_BANDS);
              const f1 = MIN_F * Math.pow(MAX_F / MIN_F, (b + 1) / SPEC_BANDS);
              const i0 = Math.max(0, Math.min(binCount - 1, Math.round((f0 / nyq) * binCount)));
              const i1 = Math.max(i0, Math.min(binCount - 1, Math.round((f1 / nyq) * binCount)));
              let mx = 0;
              for (let k = i0; k <= i1; k++) {
                if (specData.postBins[k] > mx) mx = specData.postBins[k];
              }
              const norm = mx / 255;
              peakHold[b] = Math.max(norm, peakHold[b] * 0.978);
              const y = padT + plotH * (1 - norm * 0.92);
              ctx.lineTo(padL + (b + 0.5) * barW, y);
            }
            ctx.lineTo(padL + plotW, padT + plotH);
            ctx.closePath();
            ctx.fillStyle = `rgba(${pal.primaryRgb}, 0.22)`;
            ctx.fill();
            ctx.strokeStyle = pal.primary;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          } else {
            for (let b = 0; b < SPEC_BANDS; b++) {
              const f0 = MIN_F * Math.pow(MAX_F / MIN_F, b / SPEC_BANDS);
              const f1 = MIN_F * Math.pow(MAX_F / MIN_F, (b + 1) / SPEC_BANDS);
              const i0 = Math.max(0, Math.min(binCount - 1, Math.round((f0 / nyq) * binCount)));
              const i1 = Math.max(i0, Math.min(binCount - 1, Math.round((f1 / nyq) * binCount)));
              let mx = 0;
              for (let k = i0; k <= i1; k++) {
                if (specData.postBins[k] > mx) mx = specData.postBins[k];
              }
              const norm = mx / 255;
              peakHold[b] = Math.max(norm, peakHold[b] * 0.978);
              const bh = norm * plotH * 0.92;
              const x = padL + b * barW;
              ctx.fillStyle = `rgba(${pal.primaryRgb}, ${0.22 + norm * 0.45})`;
              ctx.fillRect(x + 0.6, padT + plotH - bh, Math.max(1.2, barW - 1.2), bh);
            }
          }

          // Peak Hold Ghost Line
          ctx.beginPath();
          for (let b = 0; b < SPEC_BANDS; b++) {
            const x = padL + (b + 0.5) * barW;
            const y = padT + plotH * (1 - peakHold[b] * 0.92);
            if (b === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(${pal.primaryRgb}, 0.55)`;
          ctx.lineWidth = 1;
          ctx.stroke();

          // Parametric EQ Combined Curve + Selected Band Shaded Contribution
          const fs = specData.sampleRate;
          const mul = eq.power ? 1 : 0;
          const sel = selectedBandRef.current;
          const CURVE_PTS = 140;

          const evalBandDb = (bandId: EqBandId, f: number): number => {
            if (!eq.power) return 0;
            if (bandId === 'hpf') {
              return eq.hpfEnabled ? biquadMagDb('highpass', f, eq.hpfFreq ?? 30, 0.707, 0, fs) : 0;
            }
            if (bandId === 'lpf') {
              return eq.lpfEnabled ? biquadMagDb('lowpass', f, eq.lpfFreq ?? 18500, 0.707, 0, fs) : 0;
            }
            if (bandId === 'low') {
              return biquadMagDb('lowshelf', f, eq.lowFreq ?? 60, eq.lowQ ?? 0.71, eq.lowGain * mul, fs);
            }
            if (bandId === 'lowMid') {
              return biquadMagDb('peaking', f, eq.lowMidFreq ?? 350, eq.lowMidQ ?? 1.0, eq.lowMidGain * mul, fs);
            }
            if (bandId === 'mid') {
              return biquadMagDb('peaking', f, eq.midFreq ?? 1000, eq.midQ ?? 1.0, (eq.midGain ?? 0) * mul, fs);
            }
            if (bandId === 'highMid') {
              return biquadMagDb('peaking', f, eq.highMidFreq ?? 2400, eq.presenceQ ?? 1.2, eq.highMidGain * mul, fs);
            }
            return biquadMagDb('highshelf', f, eq.highFreq ?? 10000, eq.highQ ?? 0.71, eq.highGain * mul, fs);
          };

          // Fill selected band curve
          const selMeta = BANDS.find((b) => b.id === sel);
          if (selMeta && eq.power) {
            ctx.beginPath();
            ctx.moveTo(padL, midY);
            for (let i = 0; i <= CURVE_PTS; i++) {
              const u = i / CURVE_PTS;
              const f = normToFreq(u);
              const x = padL + u * plotW;
              const y = dbToY(evalBandDb(sel, f));
              ctx.lineTo(x, y);
            }
            ctx.lineTo(padL + plotW, midY);
            ctx.closePath();
            ctx.fillStyle = `${selMeta.color}24`;
            ctx.fill();
          }

          // Master Summed EQ Curve
          ctx.beginPath();
          for (let i = 0; i <= CURVE_PTS; i++) {
            const u = i / CURVE_PTS;
            const f = normToFreq(u);
            const totalDb = eq.power
              ? evalBandDb('hpf', f) +
                evalBandDb('low', f) +
                evalBandDb('lowMid', f) +
                evalBandDb('mid', f) +
                evalBandDb('highMid', f) +
                evalBandDb('high', f) +
                evalBandDb('lpf', f)
              : 0;
            const x = padL + u * plotW;
            const y = dbToY(totalDb);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = eq.power ? pal.curve : '#52525b';
          ctx.lineWidth = 2.4;
          ctx.stroke();

          // Draggable Band Control Nodes
          for (const b of BANDS) {
            const st = getBandState(b.id, p);
            const x = padL + freqToNorm(st.freq) * plotW;
            const y = b.hasGain ? dbToY(eq.power ? st.gain : 0) : midY;
            const isSel = sel === b.id;
            const radius = isSel ? 9 : 7;

            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fillStyle = st.enabled && eq.power ? b.color : '#27272a';
            ctx.fill();
            ctx.lineWidth = isSel ? 2.5 : 1.5;
            ctx.strokeStyle = isSel ? '#ffffff' : '#090b10';
            ctx.stroke();

            ctx.fillStyle = '#090b10';
            ctx.font = '700 8px "IBM Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(b.short === 'hpf' ? 'HP' : b.short.slice(0, 2), x, y + 0.5);
          }

          ctx.restore();
        }
      }

      // --- 2. LIVE WAVE SOUNDBAR CANVAS ---
      const waveCanvas = waveCanvasRef.current;
      const waveWrap = waveWrapRef.current;
      if (waveCanvas && waveWrap) {
        const w = Math.max(320, waveWrap.clientWidth);
        const h = Math.max(88, waveWrap.clientHeight);
        if (waveCanvas.width !== Math.round(w * dpr) || waveCanvas.height !== Math.round(h * dpr)) {
          waveCanvas.width = Math.round(w * dpr);
          waveCanvas.height = Math.round(h * dpr);
        }
        const ctx = waveCanvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          ctx.fillStyle = '#07090e';
          ctx.fillRect(0, 0, w, h);

          const splitX = Math.floor(w * 0.58);
          const sbX = splitX + 12;
          const sbW = w - sbX - 10;

          // Divider
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(splitX + 6, 8);
          ctx.lineTo(splitX + 6, h - 8);
          ctx.stroke();

          // Left Zone: Live Oscilloscope Wave
          const midWaveY = h * 0.5;
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
          ctx.beginPath();
          ctx.moveTo(10, midWaveY);
          ctx.lineTo(splitX - 4, midWaveY);
          ctx.stroke();

          const samples = specData.waveSamples;
          const step = Math.max(1, Math.floor(samples.length / 240));
          const wavePlotW = splitX - 18;
          ctx.beginPath();
          for (let i = 0; i < 240; i++) {
            const idx = Math.min(samples.length - 1, i * step);
            const amp = Math.max(-1, Math.min(1, samples[idx] * 1.45));
            const x = 10 + (i / 239) * wavePlotW;
            const y = midWaveY - amp * (h * 0.42);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = pal.wave;
          ctx.lineWidth = 2;
          ctx.stroke();

          // Labels on Left Wave Zone
          ctx.fillStyle = '#71717a';
          ctx.font = '600 9px "IBM Plex Mono", monospace';
          ctx.textAlign = 'left';
          ctx.fillText('LIVE WAVE OSCILLOSCOPE', 12, 14);
          ctx.textAlign = 'right';
          ctx.fillStyle = telem.hasActiveAudio ? pal.secondary : '#52525b';
          ctx.fillText(
            `RMS ${(telem.rms * 100).toFixed(0)}% · CORR ${telem.stereoCorrelation.toFixed(2)}`,
            splitX - 6,
            14
          );

          // Right Zone: Mirrored 48-Band Live Soundbar Array
          const SB_BARS = 48;
          const sbStep = sbW / SB_BARS;
          const sbHold = soundbarHoldRef.current;
          const nyq = specData.sampleRate * 0.5;
          const binCount = specData.postBins.length;
          const sbMidY = h * 0.56;

          ctx.fillStyle = '#71717a';
          ctx.textAlign = 'left';
          ctx.fillText('LIVE WAVE SOUNDBAR (20Hz–20kHz)', sbX, 14);

          for (let i = 0; i < SB_BARS; i++) {
            const f0 = MIN_F * Math.pow(MAX_F / MIN_F, i / SB_BARS);
            const f1 = MIN_F * Math.pow(MAX_F / MIN_F, (i + 1) / SB_BARS);
            const i0 = Math.max(0, Math.min(binCount - 1, Math.round((f0 / nyq) * binCount)));
            const i1 = Math.max(i0, Math.min(binCount - 1, Math.round((f1 / nyq) * binCount)));
            let mx = 0;
            for (let k = i0; k <= i1; k++) {
              if (specData.postBins[k] > mx) mx = specData.postBins[k];
            }
            const lvl = mx / 255;
            sbHold[i] = Math.max(lvl, sbHold[i] * 0.94);

            const halfH = Math.max(2, sbHold[i] * (h * 0.34));
            const x = sbX + i * sbStep;
            const bw = Math.max(1.5, sbStep - 1.5);
            ctx.fillStyle = lvl > 0.86 ? '#f43f5e' : pal.primary;
            ctx.fillRect(x, sbMidY - halfH, bw, halfH * 2);
          }

          ctx.restore();
        }
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [audioEngine, getBandState, open, telemetryRef]);

  // Pointer Editing on Parametric EQ Canvas
  const pointerToBandAndValues = useCallback(
    (clientX: number, clientY: number) => {
      const canvas = eqCanvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const padL = 42;
      const padR = 16;
      const padT = 16;
      const padB = 26;
      const plotW = Math.max(10, rect.width - padL - padR);
      const plotH = Math.max(10, rect.height - padT - padB);
      const x = clientX - rect.left;
      const y = clientY - rect.top;

      const u = Math.max(0, Math.min(1, (x - padL) / plotW));
      const freq = normToFreq(u);
      const gainDb = Math.max(-18, Math.min(18, 18 - ((y - padT) / plotH) * 36));
      return { x, y, freq, gainDb, plotW, plotH, padL, padT };
    },
    []
  );

  const handleEqPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = pointerToBandAndValues(e.clientX, e.clientY);
    if (!pt) return;

    let closest: EqBandId = selectedBand;
    let closestDist = 26;
    const midY = pt.padT + pt.plotH * 0.5;
    const dbToY = (db: number) => pt.padT + ((18 - Math.max(-18, Math.min(18, db))) / 36) * pt.plotH;

    for (const b of BANDS) {
      const st = getBandState(b.id, params);
      const bx = pt.padL + freqToNorm(st.freq) * pt.plotW;
      const by = b.hasGain ? dbToY(params.eq.power ? st.gain : 0) : midY;
      const d = Math.hypot(pt.x - bx, pt.y - by);
      if (d < closestDist) {
        closestDist = d;
        closest = b.id;
      }
    }

    setSelectedBand(closest);
    dragBandRef.current = closest;
    e.currentTarget.setPointerCapture(e.pointerId);

    const bandMeta = BANDS.find((b) => b.id === closest)!;
    if (bandMeta.enableKey) {
      onUpdateParam('eq', bandMeta.enableKey, true);
    }
  };

  const handleEqPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const activeId = dragBandRef.current;
    if (!activeId) return;
    const pt = pointerToBandAndValues(e.clientX, e.clientY);
    if (!pt) return;
    const meta = BANDS.find((b) => b.id === activeId);
    if (!meta) return;

    const clampedFreq = Math.round(Math.max(meta.minFreq, Math.min(meta.maxFreq, pt.freq)));
    onUpdateParam('eq', meta.freqKey, clampedFreq);

    if (meta.hasGain && meta.gainKey) {
      const clampedGain = Number(Math.max(-12, Math.min(12, pt.gainDb)).toFixed(1));
      onUpdateParam('eq', meta.gainKey, clampedGain);
    }
  };

  const handleEqPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragBandRef.current) {
      dragBandRef.current = null;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleEqDoubleClick = () => {
    const meta = BANDS.find((b) => b.id === selectedBand);
    if (!meta) return;
    if (meta.hasGain && meta.gainKey) {
      onUpdateParam('eq', meta.gainKey, 0);
    } else if (meta.enableKey) {
      onUpdateParam('eq', meta.enableKey, !getBandState(meta.id, params).enabled);
    }
  };

  const handleEqWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const meta = BANDS.find((b) => b.id === selectedBand);
    if (!meta || !meta.hasQ || !meta.qKey) return;
    const curQ = getBandState(meta.id, params).q;
    const maxQ = meta.id === 'low' || meta.id === 'high' ? 3.0 : 6.0;
    const nextQ = Number(Math.max(0.3, Math.min(maxQ, curQ + (e.deltaY < 0 ? 0.15 : -0.15))).toFixed(2));
    onUpdateParam('eq', meta.qKey, nextQ);
  };

  const applyEqCurvePreset = (kind: 'flat' | 'warm' | 'vocal' | 'club') => {
    onUpdateParam('eq', 'power', true);
    if (kind === 'flat') {
      onUpdateParam('eq', 'hpfEnabled', false);
      onUpdateParam('eq', 'lpfEnabled', false);
      onUpdateParam('eq', 'lowGain', 0);
      onUpdateParam('eq', 'lowMidGain', 0);
      onUpdateParam('eq', 'midGain', 0);
      onUpdateParam('eq', 'highMidGain', 0);
      onUpdateParam('eq', 'highGain', 0);
    } else if (kind === 'warm') {
      onUpdateParam('eq', 'hpfEnabled', true);
      onUpdateParam('eq', 'hpfFreq', 32);
      onUpdateParam('eq', 'lowFreq', 70);
      onUpdateParam('eq', 'lowGain', 2.8);
      onUpdateParam('eq', 'lowMidFreq', 310);
      onUpdateParam('eq', 'lowMidGain', -1.8);
      onUpdateParam('eq', 'midFreq', 950);
      onUpdateParam('eq', 'midGain', 0.8);
      onUpdateParam('eq', 'highMidFreq', 2800);
      onUpdateParam('eq', 'highMidGain', 1.6);
      onUpdateParam('eq', 'highFreq', 10500);
      onUpdateParam('eq', 'highGain', 2.4);
    } else if (kind === 'vocal') {
      onUpdateParam('eq', 'hpfEnabled', true);
      onUpdateParam('eq', 'hpfFreq', 82);
      onUpdateParam('eq', 'lowGain', -1.5);
      onUpdateParam('eq', 'lowMidFreq', 280);
      onUpdateParam('eq', 'lowMidGain', -2.6);
      onUpdateParam('eq', 'midFreq', 1350);
      onUpdateParam('eq', 'midGain', 1.4);
      onUpdateParam('eq', 'highMidFreq', 3400);
      onUpdateParam('eq', 'highMidGain', 3.4);
      onUpdateParam('eq', 'highFreq', 11500);
      onUpdateParam('eq', 'highGain', 2.8);
    } else {
      onUpdateParam('eq', 'hpfEnabled', true);
      onUpdateParam('eq', 'hpfFreq', 28);
      onUpdateParam('eq', 'lowFreq', 58);
      onUpdateParam('eq', 'lowGain', 4.6);
      onUpdateParam('eq', 'lowMidFreq', 240);
      onUpdateParam('eq', 'lowMidGain', -2.4);
      onUpdateParam('eq', 'midFreq', 1000);
      onUpdateParam('eq', 'midGain', -0.8);
      onUpdateParam('eq', 'highMidFreq', 2900);
      onUpdateParam('eq', 'highMidGain', 2.2);
      onUpdateParam('eq', 'highFreq', 11000);
      onUpdateParam('eq', 'highGain', 3.5);
    }
  };

  if (!open) return null;

  const activeTrack = tracks.find((t) => t.id === activeTrackId) ?? null;
  const activeBandMeta = BANDS.find((b) => b.id === selectedBand)!;
  const activeBandState = getBandState(selectedBand, params);
  const accentHex = theme === 'cyan' ? '#22d3ee' : theme === 'noir' ? '#e4e4e7' : '#f59e0b';

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-1.5 sm:p-5"
      role="dialog"
      aria-label="Master Parametric EQ, Sound Spectrum Analyzer & Live Wave Soundbar"
    >
      <div className="w-full max-w-[1280px] h-[min(94dvh,880px)] bg-[#0b0d13] border border-zinc-700/90 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Screen Header */}
        <div className="px-3 sm:px-4 py-2 sm:py-2.5 bg-[#10131b] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 min-w-0">
            <span className="text-xs sm:text-sm font-bold tracking-wider font-cinzel text-zinc-100">
              AIM MASTER REFERENCE SCREEN
            </span>
            <span className="text-[10px] sm:text-[11px] font-mono-tabular text-zinc-400 truncate">
              7-Stage Parametric EQ · 2048-FFT · Soundbar
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
            {/* EQ Quick Curve Presets */}
            <div className="flex items-center gap-1 bg-zinc-900/90 border border-zinc-800 rounded-md p-0.5 overflow-x-auto max-w-full">
              {(
                [
                  ['flat', 'Flat'],
                  ['warm', 'Warm Master'],
                  ['vocal', 'Vocal Air'],
                  ['club', 'Club Sub'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyEqCurvePreset(id)}
                  className="px-2 py-1 text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 rounded transition-colors whitespace-nowrap shrink-0"
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Spectrum Display Mode */}
            <select
              aria-label="Spectrum Analyzer Mode"
              value={analyzerMode}
              onChange={(e) => setAnalyzerMode(e.target.value as AnalyzerMode)}
              className="px-2 py-1 text-[11px] font-mono-tabular bg-zinc-900 border border-zinc-700 text-zinc-200 rounded-md"
            >
              <option value="bars_curve">FFT Bars + Peak</option>
              <option value="filled">Filled Spectrum</option>
              <option value="pre_post">Pre vs Post EQ</option>
            </select>

            {/* Color Palette */}
            <select
              aria-label="Display Theme"
              value={theme}
              onChange={(e) => setTheme(e.target.value as DisplayTheme)}
              className="px-2 py-1 text-[11px] font-mono-tabular bg-zinc-900 border border-zinc-700 text-zinc-200 rounded-md"
            >
              <option value="amber">Amber Gold</option>
              <option value="cyan">Cyan Precision</option>
              <option value="noir">Monochrome Noir</option>
            </select>

            <button
              type="button"
              onClick={() => onUpdateParam('eq', 'power', !eqValues.power)}
              className={`px-2.5 py-1 text-[11px] font-mono-tabular font-semibold rounded-md border ${
                eqValues.power
                  ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-700'
              }`}
            >
              EQ {eqValues.power ? 'ACTIVE' : 'BYPASS'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white bg-zinc-900 border border-zinc-700 rounded-md"
              aria-label="Close Master Screen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean Integrated MP3 Transport + Waveform Seekbar */}
        <div className="px-3 sm:px-4 py-2 bg-[#0e1118] border-b border-zinc-800/90 flex flex-col lg:flex-row items-stretch lg:items-center gap-2 sm:gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenFilePicker}
              className="px-2.5 py-1.5 text-xs font-semibold bg-amber-500/15 border border-amber-500/50 hover:border-amber-400 text-amber-200 rounded-md flex items-center gap-1.5"
            >
              <Upload className="w-3.5 h-3.5 text-amber-400" />
              <span>Add MP3</span>
            </button>

            <button
              type="button"
              disabled={tracks.length < 2}
              onClick={onPrevTrack}
              className="p-1.5 bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 rounded-md disabled:opacity-35"
              title="Previous track"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={!sourceStatus.hasLoadedFile}
              onClick={onPlayPauseFile}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 ${
                sourceStatus.hasLoadedFile
                  ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                  : 'bg-zinc-900 text-zinc-600 border border-zinc-800'
              }`}
            >
              {sourceStatus.isFilePlaying ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  <span>Play</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={!sourceStatus.hasLoadedFile}
              onClick={onStopFile}
              className="p-1.5 bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 rounded-md disabled:opacity-35"
              title="Stop"
            >
              <Square className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={tracks.length < 2}
              onClick={onNextTrack}
              className="p-1.5 bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 rounded-md disabled:opacity-35"
              title="Next track"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              disabled={!sourceStatus.hasLoadedFile}
              onClick={() => onSkipBy(-10)}
              className="px-2 py-1 text-[11px] font-mono-tabular bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 rounded-md disabled:opacity-35"
            >
              -10s
            </button>
            <button
              type="button"
              disabled={!sourceStatus.hasLoadedFile}
              onClick={() => onSkipBy(10)}
              className="px-2 py-1 text-[11px] font-mono-tabular bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 rounded-md disabled:opacity-35"
            >
              +10s
            </button>

            <button
              type="button"
              onClick={() => onUpdateParam('player', 'loop', !params.player.loop)}
              className={`p-1.5 rounded-md border ${
                params.player.loop
                  ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-400'
              }`}
              title="Loop Track"
            >
              <Repeat className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onUpdateParam('player', 'muted', !params.player.muted)}
              className={`p-1.5 rounded-md border ${
                params.player.muted
                  ? 'bg-red-500/25 border-red-400 text-red-300'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-300'
              }`}
              title="Mute Input Deck"
            >
              {params.player.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>

            {/* A-B Loop */}
            <div className="flex items-center gap-1 ml-1">
              <button
                type="button"
                disabled={!sourceStatus.hasLoadedFile}
                onClick={() => onSetAbPoint('a')}
                className={`px-1.5 py-1 text-[10px] font-mono-tabular rounded border disabled:opacity-35 ${
                  abLoop.aSec !== null
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                }`}
              >
                A
              </button>
              <button
                type="button"
                disabled={!sourceStatus.hasLoadedFile}
                onClick={() => onSetAbPoint('b')}
                className={`px-1.5 py-1 text-[10px] font-mono-tabular rounded border disabled:opacity-35 ${
                  abLoop.bSec !== null
                    ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                    : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                }`}
              >
                B
              </button>
              {(abLoop.aSec !== null || abLoop.bSec !== null) && (
                <button
                  type="button"
                  onClick={() => onSetAbPoint('clear')}
                  className="px-1.5 py-1 text-[10px] font-mono-tabular rounded border bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white"
                >
                  Clr
                </button>
              )}
            </div>
          </div>

          {/* Center Waveform Seekbar */}
          <div className="flex-1 flex items-center gap-2.5 min-w-0">
            <span className="text-[11px] font-mono-tabular text-zinc-300 w-11 shrink-0">
              {formatClock(playbackProgress.currentSec)}
            </span>
            <div className="flex-1 min-w-[140px]">
              <WaveformSeekbar
                peaks={activeTrack?.peaks ?? []}
                currentSec={playbackProgress.currentSec}
                durationSec={playbackProgress.durationSec}
                disabled={!sourceStatus.hasLoadedFile}
                abLoop={abLoop}
                height={38}
                accentColor={accentHex}
                onSeek={onSeekFile}
              />
            </div>
            <span className="text-[11px] font-mono-tabular text-zinc-400 w-11 text-right shrink-0">
              {formatClock(playbackProgress.durationSec)}
            </span>
          </div>

          {/* Right Track Selector + Speed */}
          <div className="flex items-center gap-2 shrink-0">
            {tracks.length > 0 ? (
              <select
                aria-label="Active MP3 Queue Track"
                value={activeTrackId ?? ''}
                onChange={(e) => onSelectTrack(e.target.value)}
                className="max-w-[190px] px-2 py-1.5 text-[11px] font-mono-tabular bg-zinc-900 border border-zinc-700 text-zinc-200 rounded-md truncate"
              >
                {tracks.map((t, idx) => (
                  <option key={t.id} value={t.id}>
                    {idx + 1}. {t.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-[11px] font-mono-tabular text-zinc-500">
                {sourceStatus.isDronePlaying
                  ? '432Hz Harmonic Drone'
                  : sourceStatus.isTestTonePlaying
                  ? '110Hz Reference Tone'
                  : sourceStatus.isMicActive
                  ? 'Live Mic Feed'
                  : 'No MP3 Loaded'}
              </span>
            )}
            <span className="px-2 py-1 text-[11px] font-mono-tabular bg-zinc-900 border border-zinc-800 rounded text-zinc-300">
              {(params.player.playbackRate ?? 1).toFixed(2)}x
            </span>
          </div>
        </div>

        {/* Main Screen Workspace */}
        <div className="flex-1 p-2.5 sm:p-3.5 flex flex-col gap-2.5 sm:gap-3 min-h-0 overflow-y-auto studio-scroll lg:overflow-hidden">
          {/* Interactive Parametric EQ & Spectrum Analyzer */}
          <div
            ref={eqWrapRef}
            className="relative lg:flex-[1.55] min-h-[210px] sm:min-h-[230px] rounded-lg border border-zinc-800 bg-[#07090e] overflow-hidden shrink-0 lg:shrink"
          >
            <canvas
              ref={eqCanvasRef}
              onPointerDown={handleEqPointerDown}
              onPointerMove={handleEqPointerMove}
              onPointerUp={handleEqPointerUp}
              onDoubleClick={handleEqDoubleClick}
              onWheel={handleEqWheel}
              className="w-full h-full block cursor-crosshair touch-none"
            />
            <div className="absolute top-2.5 left-12 pointer-events-none text-[10px] font-mono-tabular text-zinc-500">
              DRAG NODES: FREQ &amp; GAIN · SCROLL: Q · DOUBLE-CLICK NODE: RESET
            </div>
          </div>

          {/* Parametric Band Inspector Strip */}
          <div className="px-3 py-2 bg-[#10131b] border border-zinc-800 rounded-lg flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {BANDS.map((b) => {
                const st = getBandState(b.id, params);
                const isSel = selectedBand === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBand(b.id)}
                    className={`px-2.5 py-1 text-[11px] font-mono-tabular rounded border flex items-center gap-1.5 transition-colors ${
                      isSel
                        ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-semibold'
                        : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: st.enabled ? b.color : '#52525b' }}
                    />
                    <span>{b.short}</span>
                    {b.hasGain && (
                      <span className={isSel ? 'text-zinc-700' : 'text-zinc-400'}>
                        {st.gain >= 0 ? '+' : ''}
                        {st.gain.toFixed(1)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Active Band Precision Controls */}
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-tabular">
              <div className="flex items-center gap-2">
                <span className="text-zinc-400">{activeBandMeta.label}</span>
                {activeBandMeta.enableKey && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateParam('eq', activeBandMeta.enableKey!, !activeBandState.enabled)
                    }
                    className={`px-2 py-0.5 rounded border text-[10px] ${
                      activeBandState.enabled
                        ? 'bg-cyan-400 text-zinc-950 border-cyan-300 font-semibold'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                    }`}
                  >
                    {activeBandState.enabled ? 'ON' : 'OFF'}
                  </button>
                )}
              </div>

              <label className="flex items-center gap-2">
                <span className="text-zinc-500">FREQ</span>
                <input
                  type="range"
                  min={activeBandMeta.minFreq}
                  max={activeBandMeta.maxFreq}
                  step={activeBandMeta.minFreq < 100 ? 1 : 10}
                  value={activeBandState.freq}
                  onChange={(e) => onUpdateParam('eq', activeBandMeta.freqKey, parseFloat(e.target.value))}
                  className="studio-slider w-24"
                />
                <span className="text-zinc-200 w-16 text-right">{formatHz(activeBandState.freq)}</span>
              </label>

              {activeBandMeta.hasGain && activeBandMeta.gainKey && (
                <label className="flex items-center gap-2">
                  <span className="text-zinc-500">GAIN</span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.1}
                    value={activeBandState.gain}
                    onChange={(e) =>
                      onUpdateParam('eq', activeBandMeta.gainKey!, parseFloat(e.target.value))
                    }
                    className="studio-slider w-24"
                  />
                  <span className="text-amber-300 w-14 text-right">
                    {activeBandState.gain >= 0 ? '+' : ''}
                    {activeBandState.gain.toFixed(1)} dB
                  </span>
                </label>
              )}

              {activeBandMeta.hasQ && activeBandMeta.qKey && (
                <label className="flex items-center gap-2">
                  <span className="text-zinc-500">Q</span>
                  <input
                    type="range"
                    min={0.3}
                    max={activeBandMeta.id === 'low' || activeBandMeta.id === 'high' ? 3.0 : 6.0}
                    step={0.05}
                    value={activeBandState.q}
                    onChange={(e) => onUpdateParam('eq', activeBandMeta.qKey!, parseFloat(e.target.value))}
                    className="studio-slider w-20"
                  />
                  <span className="text-zinc-200 w-9 text-right">{activeBandState.q.toFixed(2)}</span>
                </label>
              )}

              <button
                type="button"
                onClick={() => applyEqCurvePreset('flat')}
                className="px-2 py-0.5 bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 rounded flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Flat</span>
              </button>
            </div>
          </div>

          {/* Live Wave Soundbar */}
          <div
            ref={waveWrapRef}
            className="h-[108px] rounded-lg border border-zinc-800 bg-[#07090e] overflow-hidden shrink-0"
          >
            <canvas ref={waveCanvasRef} className="w-full h-full block" />
          </div>
        </div>
      </div>
    </div>
  );
};
