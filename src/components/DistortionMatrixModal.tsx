import React, { useEffect, useRef, useState } from 'react';
import { Eye, Layers, Maximize2, X } from 'lucide-react';
import { StudioAudioEngine } from '../engine/audioEngine';
import { DistortionMatrixSnapshot, RackModuleId, RackParameters } from '../types/studio';

interface DistortionMatrixPanelProps {
  audioEngine: StudioAudioEngine;
  params: RackParameters;
  onUpdateParam: (
    moduleId: RackModuleId,
    controlId: string,
    value: number | boolean | string
  ) => void;
  compact?: boolean;
  onExpandModal?: () => void;
}

function heatCellClass(pct: number): string {
  if (pct >= 65) return 'bg-rose-500/30 text-rose-200 border-rose-500/50';
  if (pct >= 35) return 'bg-amber-500/25 text-amber-200 border-amber-500/40';
  if (pct >= 14) return 'bg-cyan-500/20 text-cyan-200 border-cyan-500/35';
  return 'bg-zinc-900/80 text-zinc-400 border-zinc-800';
}

export const DistortionMatrixPanel: React.FC<DistortionMatrixPanelProps> = ({
  audioEngine,
  params,
  onUpdateParam,
  compact = false,
  onExpandModal,
}) => {
  const diffCanvasRef = useRef<HTMLCanvasElement>(null);
  const diffWrapRef = useRef<HTMLDivElement>(null);
  const [matrix, setMatrix] = useState<DistortionMatrixSnapshot>(() =>
    audioEngine.getDistortionMatrixData()
  );

  useEffect(() => {
    let raf = 0;
    let lastUi = 0;

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const snap = audioEngine.getDistortionMatrixData();
      if (now - lastUi > 80) {
        lastUi = now;
        setMatrix(snap);
      }

      const canvas = diffCanvasRef.current;
      const wrap = diffWrapRef.current;
      if (!canvas || !wrap) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(260, wrap.clientWidth);
      const h = Math.max(120, wrap.clientHeight);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.fillStyle = '#07090e';
      ctx.fillRect(0, 0, w, h);

      const topH = h * 0.62;
      const botTop = topH + 10;
      const botH = h - botTop - 8;

      // Top Zone: Dry (Platinum) vs Wet (Amber/Crimson Delta) Spectrum
      const nBins = snap.dryBins64.length || 64;
      const stepX = (w - 20) / (nBins - 1);

      // Fill delta region between dry & wet
      for (let i = 0; i < nBins; i++) {
        const dryY = 12 + (1 - (snap.dryBins64[i] ?? 0)) * (topH - 18);
        const wetY = 12 + (1 - (snap.wetBins64[i] ?? 0)) * (topH - 18);
        const diff = (snap.wetBins64[i] ?? 0) - (snap.dryBins64[i] ?? 0);
        if (Math.abs(diff) > 0.015) {
          ctx.fillStyle = diff > 0 ? 'rgba(244, 63, 94, 0.36)' : 'rgba(34, 211, 238, 0.34)';
          const yTop = Math.min(dryY, wetY);
          const barH = Math.abs(wetY - dryY);
          ctx.fillRect(10 + i * stepX - 1.5, yTop, Math.max(2, stepX - 1), barH);
        }
      }

      // Dry curve
      ctx.beginPath();
      for (let i = 0; i < nBins; i++) {
        const x = 10 + i * stepX;
        const y = 12 + (1 - (snap.dryBins64[i] ?? 0)) * (topH - 18);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(228, 228, 231, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Wet curve
      ctx.beginPath();
      for (let i = 0; i < nBins; i++) {
        const x = 10 + i * stepX;
        const y = 12 + (1 - (snap.wetBins64[i] ?? 0)) * (topH - 18);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 9px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('DRY MP3 (WHITE) vs PROCESSED WET (GOLD) · RED/CYAN = AFFECTED', 12, 12);

      // Bottom Zone: MP3 Track Timeline Impact Map (Which segments of track modified)
      ctx.strokeStyle = 'rgba(148,163,184,0.16)';
      ctx.beginPath();
      ctx.moveTo(10, botTop - 4);
      ctx.lineTo(w - 10, botTop - 4);
      ctx.stroke();

      const tCount = snap.timelineImpact64.length || 64;
      const tStep = (w - 20) / tCount;
      for (let i = 0; i < tCount; i++) {
        const imp = Math.max(0.06, snap.timelineImpact64[i] ?? 0);
        const bh = imp * (botH - 12);
        ctx.fillStyle =
          imp > 0.6
            ? '#f43f5e'
            : imp > 0.3
            ? '#f59e0b'
            : 'rgba(56, 189, 248, 0.55)';
        ctx.fillRect(10 + i * tStep, botTop + botH - bh, Math.max(2, tStep - 1.5), bh);
      }
      ctx.fillStyle = '#64748b';
      ctx.fillText('TRACK TIMELINE IMPACT (0% → 100% DURATION)', 12, botTop + 8);

      ctx.restore();
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [audioEngine]);

  const dst = params.distortionMatrix;

  return (
    <div className="space-y-3">
      {/* Top KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono-tabular">
        <div className="p-2.5 rounded-lg bg-zinc-900/90 border border-rose-500/40">
          <div className="text-[10px] text-zinc-400">MP3 TRACK AFFECTED</div>
          <div className="text-lg font-bold text-rose-300">{matrix.overallAffectedPct}%</div>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-900/80 border border-zinc-800">
          <div className="text-[10px] text-zinc-400">HARMONIC / SAT</div>
          <div className="text-sm font-semibold text-amber-300">
            {matrix.mechanisms.harmonicPct}%
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-900/80 border border-zinc-800">
          <div className="text-[10px] text-zinc-400">EQ SPECTRAL SHIFT</div>
          <div className="text-sm font-semibold text-emerald-300">
            {matrix.mechanisms.eqShiftPct}%
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-900/80 border border-zinc-800">
          <div className="text-[10px] text-zinc-400">DYNAMICS / GATE</div>
          <div className="text-sm font-semibold text-cyan-300">
            {matrix.mechanisms.dynamicsPct}%
          </div>
        </div>
        <div className="p-2.5 rounded-lg bg-zinc-900/80 border border-zinc-800">
          <div className="text-[10px] text-zinc-400">PHASE &amp; SPACE</div>
          <div className="text-sm font-semibold text-violet-300">
            {matrix.mechanisms.phaseSpatialPct}%
          </div>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-zinc-900/60 border border-zinc-800 rounded-lg text-[11px] font-mono-tabular">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onUpdateParam('distortionMatrix', 'power', !dst.power)}
            className={`px-2.5 py-1 rounded border font-semibold whitespace-nowrap shrink-0 ${
              dst.power
                ? 'bg-rose-500 text-white border-rose-400'
                : 'bg-zinc-950 text-zinc-400 border-zinc-800'
            }`}
          >
            DST-18 {dst.power ? 'ACTIVE' : 'BYPASS'}
          </button>

          <button
            type="button"
            onClick={() =>
              onUpdateParam('distortionMatrix', 'showSignalLayers3D', !dst.showSignalLayers3D)
            }
            className={`px-2.5 py-1 rounded border font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              dst.showSignalLayers3D
                ? 'bg-amber-400 text-zinc-950 border-amber-300'
                : 'bg-zinc-950 text-zinc-300 border-zinc-700'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>3D Signal Layers: {dst.showSignalLayers3D ? 'ON' : 'OFF'}</span>
          </button>

          {onExpandModal && (
            <button
              type="button"
              onClick={onExpandModal}
              className="px-2.5 py-1 rounded border border-zinc-700 bg-zinc-950 text-zinc-200 hover:border-amber-400 flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Full Matrix</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2">
            <span className="text-zinc-400 flex items-center gap-1">
              <Eye className="w-3 h-3" /> Dry MP3 Audit
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={dst.dryBlend}
              onChange={(e) =>
                onUpdateParam('distortionMatrix', 'dryBlend', parseFloat(e.target.value))
              }
              className="studio-slider w-24"
            />
            <span className="text-zinc-200 w-10 text-right">
              {Math.round(dst.dryBlend * 100)}%
            </span>
          </label>

          <label className="flex items-center gap-2">
            <span className="text-zinc-400">Sensitivity</span>
            <input
              type="range"
              min={0.3}
              max={2.0}
              step={0.05}
              value={dst.auditSensitivity}
              onChange={(e) =>
                onUpdateParam('distortionMatrix', 'auditSensitivity', parseFloat(e.target.value))
              }
              className="studio-slider w-20"
            />
            <span className="text-zinc-200 w-9 text-right">
              {dst.auditSensitivity.toFixed(2)}x
            </span>
          </label>
        </div>
      </div>

      {/* Canvas + Matrix Table Split */}
      <div className={`grid grid-cols-1 ${compact ? 'lg:grid-cols-2' : 'lg:grid-cols-[1.15fr_1fr]'} gap-3`}>
        <div
          ref={diffWrapRef}
          className={`${compact ? 'h-48' : 'min-h-[260px]'} rounded-lg border border-zinc-800 bg-[#07090e] overflow-hidden`}
        >
          <canvas ref={diffCanvasRef} className="w-full h-full block" />
        </div>

        <div className="overflow-x-auto rounded-lg border border-zinc-800 bg-[#0c0f16]">
          <table className="w-full text-[11px] font-mono-tabular border-collapse">
            <thead>
              <tr className="bg-zinc-900/90 text-zinc-400 border-b border-zinc-800">
                <th className="py-1.5 px-2 text-left font-medium">Band</th>
                <th className="py-1.5 px-1.5 text-right font-medium">EQ</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Harm</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Dyn</th>
                <th className="py-1.5 px-1.5 text-right font-medium">Space</th>
                <th className="py-1.5 px-2 text-right font-medium">Affected</th>
              </tr>
            </thead>
            <tbody>
              {matrix.bands.map((b) => (
                <tr key={b.id} className="border-b border-zinc-800/60 last:border-b-0">
                  <td className="py-1.5 px-2">
                    <div className="text-zinc-200 font-medium">{b.label}</div>
                    <div className="text-[9px] text-zinc-500">{b.rangeLabel}</div>
                  </td>
                  <td className="py-1 px-1.5 text-right">
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] ${heatCellClass(b.eqShiftPct)}`}>
                      {b.eqShiftPct}%
                    </span>
                  </td>
                  <td className="py-1 px-1.5 text-right">
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] ${heatCellClass(b.harmonicPct)}`}>
                      {b.harmonicPct}%
                    </span>
                  </td>
                  <td className="py-1 px-1.5 text-right">
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] ${heatCellClass(b.dynamicsPct)}`}>
                      {b.dynamicsPct}%
                    </span>
                  </td>
                  <td className="py-1 px-1.5 text-right">
                    <span className={`px-1.5 py-0.5 rounded border text-[10px] ${heatCellClass(b.phaseSpatialPct)}`}>
                      {b.phaseSpatialPct}%
                    </span>
                  </td>
                  <td className="py-1 px-2 text-right">
                    <span className={`px-1.5 py-0.5 rounded border font-semibold ${heatCellClass(b.totalAffectedPct)}`}>
                      {b.totalAffectedPct}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

interface DistortionMatrixModalProps {
  open: boolean;
  onClose: () => void;
  audioEngine: StudioAudioEngine;
  params: RackParameters;
  onUpdateParam: (
    moduleId: RackModuleId,
    controlId: string,
    value: number | boolean | string
  ) => void;
}

export const DistortionMatrixModal: React.FC<DistortionMatrixModalProps> = ({
  open,
  onClose,
  audioEngine,
  params,
  onUpdateParam,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-40 bg-black/80 flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-label="Sound Distortion Matrix Audit"
    >
      <div className="w-full max-w-[1160px] max-h-[88vh] bg-[#0b0d13] border border-zinc-700/90 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 bg-[#10131b] border-b border-zinc-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-rose-400" />
            <span className="text-sm font-bold tracking-wider font-cinzel text-zinc-100">
              SOUND DISTORTION MATRIX · ORIGINAL MP3 AFFECTED AUDIT
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-900 border border-zinc-700 rounded-md"
            aria-label="Close Distortion Matrix"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto studio-scroll">
          <DistortionMatrixPanel
            audioEngine={audioEngine}
            params={params}
            onUpdateParam={onUpdateParam}
          />
        </div>
      </div>
    </div>
  );
};
