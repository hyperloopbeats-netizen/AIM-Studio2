import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Pause,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { StudioAudioEngine } from '../engine/audioEngine';
import {
  AudioTelemetry,
  PeakDensitySnapshot,
  RackModuleId,
  RackParameters,
} from '../types/studio';

interface PeakDensityScreenProps {
  open: boolean;
  onClose: () => void;
  audioEngine: StudioAudioEngine;
  params: RackParameters;
  telemetryRef: React.MutableRefObject<AudioTelemetry>;
  sourceStatus: {
    isFilePlaying: boolean;
    hasLoadedFile: boolean;
    loadedFileName: string | null;
    isDronePlaying: boolean;
    isMicActive: boolean;
  };
  onPlayPauseFile: () => void;
  onUpdateParam: (
    moduleId: RackModuleId,
    controlId: string,
    value: number | boolean | string
  ) => void;
}

const FREQ_MARKS = [20, 60, 180, 450, 1200, 3500, 8000, 14000, 20000];
const DB_MARKS = [0, -12, -24, -36, -48, -60, -72];
const MIN_F = 20;
const MAX_F = 20000;
const LOG_SPAN = Math.log10(MAX_F / MIN_F);

function freqToNorm(f: number): number {
  return Math.log10(Math.max(MIN_F, Math.min(MAX_F, f)) / MIN_F) / LOG_SPAN;
}

export const PeakDensityScreen: React.FC<PeakDensityScreenProps> = ({
  open,
  onClose,
  audioEngine,
  params,
  telemetryRef,
  sourceStatus,
  onPlayPauseFile,
  onUpdateParam,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const paramsRef = useRef(params);
  const dragModeRef = useRef<'limit' | 'gate' | null>(null);

  const [snapshot, setSnapshot] = useState<PeakDensitySnapshot>(() =>
    audioEngine.getPeakDensitySnapshot()
  );

  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let raf = 0;
    let lastSnapUi = 0;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const snap = audioEngine.getPeakDensitySnapshot();
      const p = paramsRef.current;
      const pkd = p.peakDensity;

      if (now - lastSnapUi > 70) {
        lastSnapUi = now;
        setSnapshot(snap);
      }

      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(320, wrap.clientWidth);
      const h = Math.max(220, wrap.clientHeight);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);

      const padL = 48;
      const padR = 22;
      const padT = 18;
      const padB = 28;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const dbToY = (db: number) =>
        padT + ((0 - Math.max(-72, Math.min(0, db))) / 72) * plotH;

      ctx.fillStyle = '#07090f';
      ctx.fillRect(0, 0, w, h);

      // Horizontal dBFS grid
      ctx.font = '500 10px "IBM Plex Mono", monospace';
      ctx.textBaseline = 'middle';
      for (const db of DB_MARKS) {
        const y = dbToY(db);
        ctx.strokeStyle = db === 0 ? 'rgba(244,63,94,0.3)' : 'rgba(148,163,184,0.1)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();

        ctx.fillStyle = db === 0 ? '#fda4af' : '#64748b';
        ctx.textAlign = 'right';
        ctx.fillText(`${db}`, padL - 8, y);
      }

      // Vertical frequency grid
      ctx.textBaseline = 'top';
      for (const ft of FREQ_MARKS) {
        const x = padL + freqToNorm(ft) * plotW;
        ctx.strokeStyle = 'rgba(148,163,184,0.1)';
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, padT + plotH);
        ctx.stroke();

        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'center';
        ctx.fillText(ft >= 1000 ? `${ft / 1000}k` : `${ft}`, x, padT + plotH + 7);
      }

      // Target Density Zone Highlight
      const targetNorm = Math.max(0.1, Math.min(0.98, pkd.densityTargetPct / 100));
      const targetY = padT + (1 - targetNorm) * plotH;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.05)';
      ctx.fillRect(padL, targetY, plotW, padT + plotH - targetY);

      // 48-Band Peak EQ Density Heatmap Columns
      const count = snap.bins48.length || 48;
      const step = plotW / count;
      for (let i = 0; i < count; i++) {
        const val = snap.bins48[i] ?? 0;
        const hold = snap.peakHold48[i] ?? 0;
        const bh = val * plotH;
        const x = padL + i * step;
        const bw = Math.max(2, step - 2.5);

        const isOverDensity = val * 100 >= pkd.densityTargetPct;
        const grad = ctx.createLinearGradient(0, padT + plotH, 0, padT + plotH - Math.max(8, bh));
        grad.addColorStop(0, '#0891b2');
        grad.addColorStop(0.55, isOverDensity ? '#f59e0b' : '#10b981');
        grad.addColorStop(1, isOverDensity ? '#f43f5e' : '#34d399');

        ctx.fillStyle = grad;
        ctx.fillRect(x + 1, padT + plotH - bh, bw, bh);

        // Peak hold cap
        const holdY = padT + plotH * (1 - hold);
        ctx.fillStyle = hold * 100 >= pkd.densityTargetPct ? '#fda4af' : '#a7f3d0';
        ctx.fillRect(x + 1, holdY - 2, bw, 2);
      }

      // Peak Hold Envelope Line
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const x = padL + (i + 0.5) * step;
        const y = padT + plotH * (1 - (snap.peakHold48[i] ?? 0));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Auto-Limit Ceiling Line (top interactive handle)
      const limY = dbToY(pkd.limitCeilingDb);
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = pkd.autoLimitEnabled ? '#fb7185' : '#52525b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padL, limY);
      ctx.lineTo(padL + plotW, limY);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = pkd.autoLimitEnabled ? '#fb7185' : '#71717a';
      ctx.font = '700 10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        `AUTO-LIMIT CEIL ${pkd.limitCeilingDb.toFixed(1)} dBFS`,
        padL + plotW - 6,
        Math.max(padT + 10, limY - 6)
      );

      // Auto-Gate Threshold Line (bottom interactive handle)
      const gateY = dbToY(pkd.gateThresholdDb);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = pkd.autoGateEnabled ? '#22d3ee' : '#52525b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padL, gateY);
      ctx.lineTo(padL + plotW, gateY);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = pkd.autoGateEnabled ? '#22d3ee' : '#71717a';
      ctx.textAlign = 'left';
      ctx.fillText(
        `AUTO-GATE THRESH ${pkd.gateThresholdDb.toFixed(0)} dBFS`,
        padL + 8,
        Math.min(padT + plotH - 6, gateY - 6)
      );

      // Density Target Line
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(padL, targetY);
      ctx.lineTo(padL + plotW, targetY);
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [audioEngine, open]);

  const yToDb = (clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return -24;
    const rect = canvas.getBoundingClientRect();
    const padT = 18;
    const padB = 28;
    const plotH = Math.max(10, rect.height - padT - padB);
    const norm = Math.max(0, Math.min(1, (clientY - rect.top - padT) / plotH));
    return -norm * 72;
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const db = yToDb(e.clientY);
    const dLimit = Math.abs(db - params.peakDensity.limitCeilingDb);
    const dGate = Math.abs(db - params.peakDensity.gateThresholdDb);
    dragModeRef.current = dLimit <= dGate ? 'limit' : 'gate';
    e.currentTarget.setPointerCapture(e.pointerId);
    onUpdateParam('peakDensity', 'power', true);
    if (dragModeRef.current === 'limit') {
      onUpdateParam('peakDensity', 'autoLimitEnabled', true);
      onUpdateParam(
        'peakDensity',
        'limitCeilingDb',
        Number(Math.max(-6, Math.min(0, db)).toFixed(1))
      );
    } else {
      onUpdateParam('peakDensity', 'autoGateEnabled', true);
      onUpdateParam(
        'peakDensity',
        'gateThresholdDb',
        Math.round(Math.max(-68, Math.min(-18, db)))
      );
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragModeRef.current) return;
    const db = yToDb(e.clientY);
    if (dragModeRef.current === 'limit') {
      onUpdateParam(
        'peakDensity',
        'limitCeilingDb',
        Number(Math.max(-6, Math.min(0, db)).toFixed(1))
      );
    } else {
      onUpdateParam(
        'peakDensity',
        'gateThresholdDb',
        Math.round(Math.max(-68, Math.min(-18, db)))
      );
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragModeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const applyDensityPreset = (kind: 'tight_gate' | 'broadcast' | 'dynamic' | 'bypass') => {
    if (kind === 'bypass') {
      onUpdateParam('peakDensity', 'autoGateEnabled', false);
      onUpdateParam('peakDensity', 'autoLimitEnabled', false);
      return;
    }
    onUpdateParam('peakDensity', 'power', true);
    if (kind === 'tight_gate') {
      onUpdateParam('peakDensity', 'autoGateEnabled', true);
      onUpdateParam('peakDensity', 'gateThresholdDb', -42);
      onUpdateParam('peakDensity', 'gateHoldMs', 85);
      onUpdateParam('peakDensity', 'autoLimitEnabled', true);
      onUpdateParam('peakDensity', 'limitCeilingDb', -0.8);
      onUpdateParam('peakDensity', 'densityTargetPct', 68);
    } else if (kind === 'broadcast') {
      onUpdateParam('peakDensity', 'autoGateEnabled', true);
      onUpdateParam('peakDensity', 'gateThresholdDb', -50);
      onUpdateParam('peakDensity', 'gateHoldMs', 140);
      onUpdateParam('peakDensity', 'autoLimitEnabled', true);
      onUpdateParam('peakDensity', 'limitCeilingDb', -1.0);
      onUpdateParam('peakDensity', 'densityTargetPct', 74);
      onUpdateParam('autoGuard', 'power', true);
      onUpdateParam('autoGuard', 'clampCeilingDb', -1.0);
    } else {
      onUpdateParam('peakDensity', 'autoGateEnabled', false);
      onUpdateParam('peakDensity', 'autoLimitEnabled', true);
      onUpdateParam('peakDensity', 'limitCeilingDb', -0.3);
      onUpdateParam('peakDensity', 'densityTargetPct', 84);
    }
  };

  if (!open) return null;

  const pkd = params.peakDensity;
  const agd = params.autoGuard;
  const telem = telemetryRef.current;

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-1.5 sm:p-5"
      role="dialog"
      aria-label="Peak EQ Density Analyzer & Auto-Gate / Auto-Limiter Screen"
    >
      <div className="w-full max-w-[1280px] h-[min(94dvh,880px)] bg-[#0b0d14] border border-zinc-700/90 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Bar */}
        <div className="px-3 sm:px-4 py-2 sm:py-2.5 bg-[#10141f] border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2 sm:gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
            <Activity className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="text-xs sm:text-sm font-bold tracking-wider font-cinzel text-zinc-100">
              PEAK EQ DENSITY &amp; AUTO-DYNAMICS
            </span>
            <span className="text-[10px] sm:text-[11px] font-mono-tabular text-zinc-400 truncate">
              PKD-17 + AGD-19 · Auto-Gate &amp; Auto-Limit
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 max-w-full">
            <div className="flex items-center gap-1 bg-zinc-900/90 border border-zinc-800 rounded-md p-0.5 overflow-x-auto max-w-full">
              {(
                [
                  ['tight_gate', 'Tight Gate'],
                  ['broadcast', 'Broadcast -1dB'],
                  ['dynamic', 'Dynamic Peak'],
                  ['bypass', 'Bypass'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => applyDensityPreset(id)}
                  className="px-2 py-1 text-[11px] text-zinc-300 hover:text-white hover:bg-zinc-800 rounded transition-colors whitespace-nowrap shrink-0"
                >
                  {label}
                </button>
              ))}
            </div>

            {sourceStatus.hasLoadedFile && (
              <button
                type="button"
                onClick={onPlayPauseFile}
                className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-500 text-zinc-950 hover:bg-emerald-400 rounded-md flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                {sourceStatus.isFilePlaying ? (
                  <>
                    <Pause className="w-3 h-3" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" />
                    <span>Play</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => onUpdateParam('peakDensity', 'power', !pkd.power)}
              className={`px-2.5 py-1 text-[11px] font-mono-tabular font-semibold rounded-md border whitespace-nowrap shrink-0 ${
                pkd.power
                  ? 'bg-emerald-500 text-zinc-950 border-emerald-400'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-700'
              }`}
            >
              PKD-17 {pkd.power ? 'ACTIVE' : 'BYPASS'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-white bg-zinc-900 border border-zinc-700 rounded-md"
              aria-label="Close Peak Density Screen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Body */}
        <div className="flex-1 p-2.5 sm:p-3.5 flex flex-col gap-2.5 sm:gap-3 min-h-0 overflow-y-auto studio-scroll lg:overflow-hidden">
          {/* Canvas + Side Telemetry Meters */}
          <div className="lg:flex-1 min-h-[210px] grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-3 shrink-0 lg:shrink">
            <div
              ref={wrapRef}
              className="relative min-h-[210px] rounded-lg border border-zinc-800 bg-[#07090f] overflow-hidden"
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                className="w-full h-full block cursor-ns-resize touch-none"
              />
              <div className="absolute top-2 left-14 pointer-events-none text-[10px] font-mono-tabular text-zinc-500">
                DRAG VERTICAL LINES TO SET AUTO-LIMIT CEILING (TOP) OR AUTO-GATE THRESHOLD (BOTTOM)
              </div>
            </div>

            {/* Real-Time Auto-Gate & Auto-Limit Status Column */}
            <div className="bg-[#10141f] border border-zinc-800 rounded-lg p-3 flex flex-col justify-between gap-2.5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-semibold text-zinc-200">
                  <span>Real-Time Peak Guard</span>
                  <span className="font-mono-tabular text-[11px] text-emerald-300">
                    {snapshot.peakDensityPct}% DENS
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono-tabular">
                  <div className="p-2 rounded bg-zinc-900/90 border border-zinc-800">
                    <div className="text-[10px] text-zinc-500">CREST FACTOR</div>
                    <div className="text-sm font-semibold text-zinc-100">
                      {snapshot.crestFactorDb.toFixed(1)} dB
                    </div>
                  </div>
                  <div className="p-2 rounded bg-zinc-900/90 border border-zinc-800">
                    <div className="text-[10px] text-zinc-500">DAC CORR</div>
                    <div className="text-sm font-semibold text-cyan-300">
                      {telem.dacPhaseCorrelation.toFixed(2)}
                    </div>
                  </div>
                </div>

                {/* Live GR Bars */}
                <div className="space-y-2 pt-1">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                      <span className={snapshot.autoGateActive ? 'text-cyan-300 font-semibold' : 'text-zinc-400'}>
                        AUTO-GATE GR
                      </span>
                      <span className="text-cyan-200">-{snapshot.autoGateGrDb.toFixed(1)} dB</span>
                    </div>
                    <div className="h-2.5 bg-zinc-950 border border-zinc-800 rounded overflow-hidden">
                      <div
                        className="h-full bg-cyan-400 transition-all duration-75"
                        style={{ width: `${Math.min(100, (snapshot.autoGateGrDb / 24) * 100)}%` }}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono-tabular">
                      <span className={snapshot.autoLimitActive ? 'text-rose-300 font-semibold' : 'text-zinc-400'}>
                        AUTO-LIMIT GR
                      </span>
                      <span className="text-rose-200">-{snapshot.autoLimitGrDb.toFixed(1)} dB</span>
                    </div>
                    <div className="h-2.5 bg-zinc-950 border border-zinc-800 rounded overflow-hidden">
                      <div
                        className="h-full bg-rose-500 transition-all duration-75"
                        style={{ width: `${Math.min(100, (snapshot.autoLimitGrDb / 18) * 100)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Toggles */}
              <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateParam('peakDensity', 'power', true);
                    onUpdateParam('peakDensity', 'autoGateEnabled', !pkd.autoGateEnabled);
                  }}
                  className={`w-full py-2 px-3 rounded-md border text-xs font-semibold flex items-center justify-between transition-colors ${
                    pkd.autoGateEnabled
                      ? 'bg-cyan-400 text-zinc-950 border-cyan-300'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-cyan-500/60'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Auto-Gate</span>
                  </span>
                  <span className="font-mono-tabular text-[11px]">
                    {pkd.autoGateEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onUpdateParam('peakDensity', 'power', true);
                    onUpdateParam('peakDensity', 'autoLimitEnabled', !pkd.autoLimitEnabled);
                  }}
                  className={`w-full py-2 px-3 rounded-md border text-xs font-semibold flex items-center justify-between transition-colors ${
                    pkd.autoLimitEnabled
                      ? 'bg-rose-500 text-white border-rose-400'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-rose-500/60'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5" />
                    <span>Auto-Limiter</span>
                  </span>
                  <span className="font-mono-tabular text-[11px]">
                    {pkd.autoLimitEnabled ? 'ON' : 'OFF'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateParam('autoGuard', 'power', !agd.power)}
                  className={`w-full py-1.5 px-3 rounded-md border text-[11px] font-semibold flex items-center justify-between transition-colors ${
                    agd.power
                      ? 'bg-amber-500/20 text-amber-200 border-amber-400/70'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>AGD-19 Quad Guard</span>
                  </span>
                  <span className="font-mono-tabular">{agd.power ? 'ARMED' : 'OFF'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* 8-Band Peak EQ Density Readout Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 shrink-0">
            {snapshot.bands.map((b) => (
              <div
                key={b.id}
                className={`p-2 rounded-lg border font-mono-tabular transition-colors ${
                  b.isHot
                    ? 'bg-rose-950/35 border-rose-500/60'
                    : 'bg-[#10141f] border-zinc-800'
                }`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-zinc-200">{b.label}</span>
                  <span
                    className={`px-1 rounded text-[9px] ${
                      b.isHot
                        ? 'bg-rose-500/25 text-rose-300'
                        : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {b.isHot ? 'HOT' : 'OK'}
                  </span>
                </div>
                <div className="text-[10px] text-zinc-500 mt-0.5">{b.rangeLabel}</div>
                <div className="mt-1.5 flex items-baseline justify-between">
                  <span className="text-xs font-semibold text-zinc-100">{b.densityPct}%</span>
                  <span className="text-[10px] text-zinc-400">{b.peakDb.toFixed(0)} dB</span>
                </div>
                <div className="mt-1 h-1.5 bg-zinc-950 rounded overflow-hidden">
                  <div
                    className={`h-full ${b.isHot ? 'bg-rose-400' : 'bg-emerald-400'}`}
                    style={{ width: `${Math.min(100, b.densityPct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Precision Controls Footer */}
          <div className="p-3 bg-[#10141f] border border-zinc-800 rounded-lg grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 shrink-0 font-mono-tabular text-[11px]">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-cyan-300 flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3" /> Gate Thresh
                </span>
                <span className="text-zinc-200">{pkd.gateThresholdDb} dBFS</span>
              </div>
              <input
                type="range"
                min={-68}
                max={-18}
                step={1}
                value={pkd.gateThresholdDb}
                onChange={(e) =>
                  onUpdateParam('peakDensity', 'gateThresholdDb', parseFloat(e.target.value))
                }
                className="studio-slider w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-cyan-300">Gate Hold</span>
                <span className="text-zinc-200">{Math.round(pkd.gateHoldMs)} ms</span>
              </div>
              <input
                type="range"
                min={15}
                max={500}
                step={5}
                value={pkd.gateHoldMs}
                onChange={(e) =>
                  onUpdateParam('peakDensity', 'gateHoldMs', parseFloat(e.target.value))
                }
                className="studio-slider w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-rose-300">Limit Ceiling</span>
                <span className="text-zinc-200">{pkd.limitCeilingDb.toFixed(1)} dBFS</span>
              </div>
              <input
                type="range"
                min={-6}
                max={0}
                step={0.1}
                value={pkd.limitCeilingDb}
                onChange={(e) =>
                  onUpdateParam('peakDensity', 'limitCeilingDb', parseFloat(e.target.value))
                }
                className="studio-slider w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-amber-300">Density Target</span>
                <span className="text-zinc-200">{Math.round(pkd.densityTargetPct)}%</span>
              </div>
              <input
                type="range"
                min={25}
                max={95}
                step={1}
                value={pkd.densityTargetPct}
                onChange={(e) =>
                  onUpdateParam('peakDensity', 'densityTargetPct', parseFloat(e.target.value))
                }
                className="studio-slider w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span className="text-emerald-300">AGD-19 Clamp</span>
                <span className="text-zinc-200">{agd.clampCeilingDb.toFixed(1)} dBFS</span>
              </div>
              <input
                type="range"
                min={-6}
                max={0}
                step={0.1}
                value={agd.clampCeilingDb}
                onChange={(e) =>
                  onUpdateParam('autoGuard', 'clampCeilingDb', parseFloat(e.target.value))
                }
                className="studio-slider w-full"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
