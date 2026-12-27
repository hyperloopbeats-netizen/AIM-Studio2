import React, { useEffect, useRef, useState } from 'react';
import { AbLoopState } from '../types/studio';

interface WaveformSeekbarProps {
  peaks: number[];
  currentSec: number;
  durationSec: number;
  disabled?: boolean;
  abLoop?: AbLoopState;
  height?: number;
  accentColor?: string;
  onSeek: (normalizedPos: number) => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const WaveformSeekbar: React.FC<WaveformSeekbarProps> = ({
  peaks,
  currentSec,
  durationSec,
  disabled = false,
  abLoop,
  height = 44,
  accentColor = '#f59e0b',
  onSeek,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [hoverNorm, setHoverNorm] = useState<number | null>(null);

  const progress = durationSec > 0 ? Math.max(0, Math.min(1, currentSec / durationSec)) : 0;

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssW = Math.max(120, container.clientWidth);
    const cssH = height;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#080a0f';
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle center horizon line
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cssH * 0.5);
    ctx.lineTo(cssW, cssH * 0.5);
    ctx.stroke();

    // A-B Loop Region Highlight
    if (abLoop && durationSec > 0 && (abLoop.aSec !== null || abLoop.bSec !== null)) {
      const aNorm = abLoop.aSec !== null ? Math.max(0, Math.min(1, abLoop.aSec / durationSec)) : null;
      const bNorm = abLoop.bSec !== null ? Math.max(0, Math.min(1, abLoop.bSec / durationSec)) : null;

      if (aNorm !== null && bNorm !== null && bNorm > aNorm) {
        const x0 = aNorm * cssW;
        const x1 = bNorm * cssW;
        ctx.fillStyle = abLoop.enabled ? 'rgba(34, 211, 238, 0.14)' : 'rgba(148, 163, 184, 0.08)';
        ctx.fillRect(x0, 0, x1 - x0, cssH);
      }
      if (aNorm !== null) {
        const ax = aNorm * cssW;
        ctx.strokeStyle = '#22d3ee';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(ax, 0);
        ctx.lineTo(ax, cssH);
        ctx.stroke();
        ctx.fillStyle = '#22d3ee';
        ctx.font = '700 9px "IBM Plex Mono", monospace';
        ctx.fillText('A', Math.min(cssW - 10, ax + 3), 10);
      }
      if (bNorm !== null) {
        const bx = bNorm * cssW;
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(bx, 0);
        ctx.lineTo(bx, cssH);
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 9px "IBM Plex Mono", monospace';
        ctx.fillText('B', Math.max(2, bx - 10), 10);
      }
    }

    // Waveform bars
    const barCount = peaks.length > 0 ? peaks.length : 120;
    const step = cssW / barCount;
    const barW = Math.max(1.2, step - 1.0);
    const maxAmp = cssH * 0.42;

    for (let i = 0; i < barCount; i++) {
      const u = (i + 0.5) / barCount;
      const pk =
        peaks.length > 0
          ? peaks[i]
          : disabled
          ? 0.08
          : 0.16 + 0.08 * Math.sin(i * 0.45);
      const hHalf = Math.max(1.5, pk * maxAmp);
      const x = i * step;
      const played = !disabled && u <= progress;
      const hovered = hoverNorm !== null && !disabled && u <= hoverNorm;

      if (played) {
        ctx.fillStyle = accentColor;
      } else if (hovered) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.42)';
      } else {
        ctx.fillStyle = disabled ? 'rgba(63, 63, 70, 0.35)' : 'rgba(148, 163, 184, 0.32)';
      }
      ctx.fillRect(x, cssH * 0.5 - hHalf, barW, hHalf * 2);
    }

    // Playhead cursor
    if (!disabled && durationSec > 0) {
      const px = progress * cssW;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 2);
      ctx.lineTo(px, cssH - 2);
      ctx.stroke();
    }

    // Hover time badge
    if (hoverNorm !== null && !disabled && durationSec > 0) {
      const hx = hoverNorm * cssW;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, 0);
      ctx.lineTo(hx, cssH);
      ctx.stroke();

      const label = formatClock(hoverNorm * durationSec);
      ctx.font = '600 10px "IBM Plex Mono", monospace';
      const tw = ctx.measureText(label).width + 8;
      const bx = Math.max(2, Math.min(cssW - tw - 2, hx - tw * 0.5));
      ctx.fillStyle = 'rgba(15, 17, 23, 0.92)';
      ctx.fillRect(bx, 2, tw, 14);
      ctx.fillStyle = '#f4f4f5';
      ctx.fillText(label, bx + 4, 12);
    }

    ctx.restore();
  }, [peaks, currentSec, durationSec, disabled, abLoop, height, accentColor, progress, hoverNorm]);

  const computeNorm = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    return Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
  };

  return (
    <div
      ref={containerRef}
      onPointerDown={(e) => {
        if (disabled || durationSec <= 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        const norm = computeNorm(e.clientX);
        setHoverNorm(norm);
        onSeek(norm);
      }}
      onPointerMove={(e) => {
        if (disabled || durationSec <= 0) return;
        const norm = computeNorm(e.clientX);
        setHoverNorm(norm);
        if (dragging) onSeek(norm);
      }}
      onPointerUp={(e) => {
        if (dragging) {
          setDragging(false);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }
      }}
      onPointerLeave={() => {
        if (!dragging) setHoverNorm(null);
      }}
      className={`relative w-full rounded-lg border overflow-hidden select-none ${
        disabled || durationSec <= 0
          ? 'border-zinc-800/80 cursor-not-allowed opacity-60'
          : 'border-zinc-700/90 hover:border-amber-400/70 cursor-pointer'
      }`}
      style={{ height }}
      title={disabled ? 'Load an MP3 or audio file to scrub' : 'Click or drag to seek'}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
    </div>
  );
};
