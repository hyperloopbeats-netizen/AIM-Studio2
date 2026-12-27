import React, { useRef, useState } from 'react';
import {
  Armchair,
  DoorOpen,
  Download,
  Eye,
  Footprints,
  Lightbulb,
  Mic,
  Pause,
  Play,
  Radio,
  RotateCw,
  SlidersHorizontal,
  Sofa,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CouchFocusTarget,
  FpsInputState,
  SeatMode,
  StudioLightingState,
  StudioSide,
} from '../types/studio';

export interface LightingPresetOption {
  id: string;
  label: string;
  state: StudioLightingState;
}

export const STUDIO_LIGHTING_PRESETS: LightingPresetOption[] = [
  {
    id: 'master_dark',
    label: 'Master Dark',
    state: { masterDimmer: 0.32, ambientLevel: 0.25, accentGlow: 1.05, warmth: 0.68, skyMood: 0.1 },
  },
  {
    id: 'warm_session',
    label: 'Warm Session',
    state: { masterDimmer: 0.88, ambientLevel: 0.72, accentGlow: 0.9, warmth: 0.78, skyMood: 0.42 },
  },
  {
    id: 'bright_studio',
    label: 'Bright Studio',
    state: { masterDimmer: 1.32, ambientLevel: 1.25, accentGlow: 0.95, warmth: 0.35, skyMood: 0.65 },
  },
  {
    id: 'skyline_dusk',
    label: 'Skyline Dusk',
    state: { masterDimmer: 0.64, ambientLevel: 0.55, accentGlow: 1.15, warmth: 0.6, skyMood: 0.92 },
  },
];

interface MobileFpsControlsProps {
  fpsInputRef: React.MutableRefObject<FpsInputState>;
  seatMode: SeatMode;
  activeSide: StudioSide;
  couchFocusTarget?: CouchFocusTarget;
  lighting: StudioLightingState;
  inBooth: boolean;
  isMicActive: boolean;
  isMicMuted: boolean;
  isRecording: boolean;
  busElapsedSec?: number;
  hasRecordedClip?: boolean;
  recordedClipSec?: number;
  isPlayingRecordedClip?: boolean;
  isExporting?: boolean;
  activeCameraPreset?: string;
  chairSpinSpeed: number;
  visible: boolean;
  onToggleSeatMode: () => void;
  onToggleCouchMode: () => void;
  onSelectCouchFocus?: (target: CouchFocusTarget) => void;
  onSelectSide: (side: StudioSide) => void;
  onUpdateLighting: (key: keyof StudioLightingState, value: number) => void;
  onApplyLightingPreset: (state: StudioLightingState, label: string) => void;
  onSpinChair: () => void;
  onToggleBooth: () => void;
  onToggleMic: () => void;
  onToggleMicMute: () => void;
  onToggleRecord: () => void;
  onTogglePlayRecordedClip?: () => void;
  onExportRecordedTake?: () => void;
  onSslZoom?: () => void;
  onTopView?: () => void;
  onWalkLookEngage?: () => void;
}

function formatClockSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

interface ThumbStickProps {
  label: string;
  sublabel: string;
  accentClass: string;
  onMove: (x: number, y: number) => void;
  onEngage?: () => void;
}

const VirtualThumbStick: React.FC<ThumbStickProps> = ({
  label,
  sublabel,
  accentClass,
  onMove,
  onEngage,
}) => {
  const padRef = useRef<HTMLDivElement>(null);
  const pointerIdRef = useRef<number | null>(null);
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const maxRadius = 32;

  const updateFromPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    setKnobOffset({ x: dx, y: dy });
    onMove(dx / maxRadius, -dy / maxRadius);
  };

  const resetStick = () => {
    pointerIdRef.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div className="flex flex-col items-center gap-1 select-none pointer-events-auto">
      <div
        ref={padRef}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          pointerIdRef.current = e.pointerId;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          onEngage?.();
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          e.preventDefault();
          updateFromPointer(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (pointerIdRef.current !== e.pointerId) return;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          resetStick();
        }}
        onPointerCancel={resetStick}
        className="relative w-22 h-22 sm:w-24 sm:h-24 rounded-full bg-[#101218]/90 border border-amber-500/45 shadow-lg flex items-center justify-center touch-none cursor-grab active:cursor-grabbing select-none"
      >
        <div className="absolute inset-2.5 rounded-full border border-zinc-700/60 pointer-events-none" />
        <div
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full border shadow-md pointer-events-none flex items-center justify-center text-[10px] font-mono-tabular font-bold select-none ${accentClass}`}
          style={{
            transform: `translate3d(${knobOffset.x}px, ${knobOffset.y}px, 0)`,
          }}
        >
          {label}
        </div>
      </div>
      <span className="text-[10px] font-mono-tabular text-zinc-400 tracking-wide select-none">
        {sublabel}
      </span>
    </div>
  );
};

export const MobileFpsControls: React.FC<MobileFpsControlsProps> = ({
  fpsInputRef,
  seatMode,
  activeSide,
  couchFocusTarget = 'studio',
  lighting,
  inBooth,
  isMicActive,
  isMicMuted,
  isRecording,
  busElapsedSec = 0,
  hasRecordedClip = false,
  recordedClipSec = 0,
  isPlayingRecordedClip = false,
  isExporting = false,
  activeCameraPreset,
  visible,
  onToggleSeatMode,
  onToggleCouchMode,
  onSelectCouchFocus,
  onSelectSide,
  onUpdateLighting,
  onApplyLightingPreset,
  onSpinChair,
  onToggleBooth,
  onToggleMic,
  onToggleMicMute,
  onToggleRecord,
  onTogglePlayRecordedClip,
  onExportRecordedTake,
  onSslZoom,
  onTopView,
  onWalkLookEngage,
}) => {
  const [dimmerOpen, setDimmerOpen] = useState(false);

  if (!visible) return null;

  return (
    <>
      {/* Slim Single-Line Top Cockpit & Booth Strip (kept ultra-compact so desk screens stay visible) */}
      <div className="fixed top-[50px] left-1/2 -translate-x-1/2 z-20 max-w-[97vw] flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#101217]/95 border border-zinc-800 shadow-xl overflow-x-auto no-scrollbar select-none">
        <button
          type="button"
          onClick={onToggleSeatMode}
          className={`min-h-[34px] px-2 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 select-none ${
            seatMode === 'seated'
              ? 'bg-amber-500 text-zinc-950 border-amber-400'
              : 'bg-zinc-900 text-zinc-200 border-zinc-700 hover:border-amber-500/60'
          }`}
        >
          {seatMode === 'seated' ? (
            <>
              <Footprints className="w-3.5 h-3.5" />
              <span>Stand</span>
            </>
          ) : (
            <>
              <Armchair className="w-3.5 h-3.5 text-amber-400" />
              <span>Sit SSL</span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleCouchMode}
          title="Sit on Client Lounge Couch & Watch Studio"
          className={`min-h-[34px] px-2 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 select-none ${
            seatMode === 'couch'
              ? 'bg-cyan-400 text-zinc-950 border-cyan-300'
              : 'bg-zinc-900 text-zinc-200 border-zinc-700 hover:border-cyan-400/60'
          }`}
        >
          {seatMode === 'couch' ? (
            <>
              <Footprints className="w-3.5 h-3.5" />
              <span>Stand</span>
            </>
          ) : (
            <>
              <Sofa className="w-3.5 h-3.5 text-cyan-300" />
              <span>Couch</span>
            </>
          )}
        </button>

        {/* 3-Side Studio Selector */}
        <div className="flex items-center gap-0.5 bg-zinc-900/95 border border-zinc-800 rounded p-0.5 shrink-0 select-none">
          {(
            [
              ['left', 'Left'],
              ['center', 'SSL'],
              ['right', 'Racks'],
            ] as const
          ).map(([side, label]) => (
            <button
              key={side}
              type="button"
              onClick={() => onSelectSide(side)}
              className={`min-h-[30px] px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 select-none ${
                activeSide === side && !inBooth && seatMode !== 'couch'
                  ? 'bg-amber-500/25 text-amber-200 border border-amber-500/50'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {onSslZoom && (
          <button
            type="button"
            onClick={onSslZoom}
            title="Close-up SSL 9000 Console Strips"
            className={`min-h-[34px] px-2 py-1 text-[11px] font-medium rounded border flex items-center gap-1 whitespace-nowrap shrink-0 select-none ${
              activeCameraPreset === 'ssl_zoom'
                ? 'bg-cyan-500/25 text-cyan-200 border-cyan-400/60'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-300'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-300" />
            <span>SSL Zoom</span>
          </button>
        )}

        {onTopView && (
          <button
            type="button"
            onClick={onTopView}
            title="Architectural Top-Down Studio View"
            className={`min-h-[34px] px-2 py-1 text-[11px] font-medium rounded border flex items-center gap-1 whitespace-nowrap shrink-0 select-none ${
              activeCameraPreset === 'top_angle'
                ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-300'
            }`}
          >
            <Eye className="w-3.5 h-3.5 text-amber-400" />
            <span>Top</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleBooth}
          className={`min-h-[34px] px-2 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 select-none ${
            inBooth
              ? 'bg-emerald-500/25 text-emerald-200 border-emerald-500/60'
              : 'bg-zinc-900 text-zinc-200 border-zinc-700 hover:border-amber-500/60'
          }`}
        >
          <DoorOpen className="w-3.5 h-3.5 text-amber-400" />
          <span>{inBooth ? 'Exit Booth' : 'Booth'}</span>
        </button>

        <button
          type="button"
          onClick={() => setDimmerOpen((o) => !o)}
          title="Studio Ambient Lighting Dimmers"
          className={`min-h-[34px] px-2 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 select-none ${
            dimmerOpen
              ? 'bg-amber-400 text-zinc-950 border-amber-300'
              : 'bg-zinc-900 text-zinc-200 border-zinc-700 hover:border-amber-400/60'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
          <span>Lights</span>
        </button>

        <button
          type="button"
          onClick={onSpinChair}
          title="Bump & Spin AIM Camo Chair"
          className="min-h-[34px] px-2 py-1 text-[11px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 rounded flex items-center gap-1 whitespace-nowrap shrink-0 select-none"
        >
          <RotateCw className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">Spin</span>
        </button>

        {isMicActive && (
          <button
            type="button"
            onClick={onToggleMicMute}
            title={isMicMuted ? 'Unmute Live Microphone' : 'Mute Live Microphone'}
            className={`min-h-[34px] px-2 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 whitespace-nowrap shrink-0 select-none ${
              isMicMuted
                ? 'bg-red-600 text-white border-red-400'
                : 'bg-zinc-900 text-emerald-300 border-emerald-500/50 hover:border-emerald-400'
            }`}
          >
            {isMicMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span>{isMicMuted ? 'Muted' : 'Mute'}</span>
          </button>
        )}
      </div>

      {/* Couch Watch Camera Angle Bar */}
      {seatMode === 'couch' && onSelectCouchFocus && (
        <div className="fixed top-[94px] left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 px-2 py-1 rounded-lg bg-[#101217]/95 border border-cyan-500/50 shadow-lg select-none">
          <span className="text-[10px] font-mono-tabular text-cyan-300 font-semibold pr-1 whitespace-nowrap">
            LOUNGE VIEW:
          </span>
          {(
            [
              ['studio', 'Studio'],
              ['spectral', 'Spectral'],
              ['skyline', 'Skyline'],
            ] as Array<[CouchFocusTarget, string]>
          ).map(([target, label]) => (
            <button
              key={target}
              type="button"
              onClick={() => onSelectCouchFocus(target)}
              className={`min-h-[28px] px-2.5 py-0.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                couchFocusTarget === target
                  ? 'bg-cyan-400 text-zinc-950 border-cyan-300 font-semibold'
                  : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-cyan-400/60'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Compact Studio Ambient Lighting Dimmers Popover */}
      {dimmerOpen && (
        <div className="fixed top-[94px] right-3 z-30 w-[min(280px,92vw)] p-3 rounded-xl bg-[#101217]/95 border border-amber-500/50 shadow-2xl space-y-2.5 select-none">
          <div className="flex items-center justify-between border-b border-zinc-800 pb-1.5">
            <span className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Studio Dimmers</span>
            </span>
            <button
              type="button"
              onClick={() => setDimmerOpen(false)}
              className="px-1.5 py-0.5 text-[10px] bg-zinc-900 border border-zinc-700 text-zinc-300 rounded hover:text-white"
            >
              Close
            </button>
          </div>

          <div className="space-y-2 text-[11px] font-mono-tabular">
            <label className="block space-y-1">
              <div className="flex justify-between text-zinc-300">
                <span>Master Dimmer</span>
                <span>{Math.round(lighting.masterDimmer * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.08}
                max={1.5}
                step={0.02}
                value={lighting.masterDimmer}
                onChange={(e) => onUpdateLighting('masterDimmer', parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-zinc-300">
                <span>Neon / Accent</span>
                <span>{Math.round(lighting.accentGlow * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.02}
                value={lighting.accentGlow}
                onChange={(e) => onUpdateLighting('accentGlow', parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-zinc-300">
                <span>Warmth (Cool / Amber)</span>
                <span>{Math.round(lighting.warmth * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={lighting.warmth}
                onChange={(e) => onUpdateLighting('warmth', parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-zinc-300">
                <span>Toronto Sky Mood</span>
                <span>{lighting.skyMood < 0.35 ? 'Midnight' : lighting.skyMood > 0.68 ? 'Dusk' : 'Twilight'}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={lighting.skyMood}
                onChange={(e) => onUpdateLighting('skyMood', parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-zinc-800">
            {STUDIO_LIGHTING_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyLightingPreset(preset.state, preset.label)}
                className="px-2 py-1 text-[10px] font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 hover:border-amber-400/60 text-zinc-200 rounded transition-colors whitespace-nowrap truncate"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* In-Booth Live Vocal Recording Session Strip */}
      {inBooth && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-20 max-w-[94vw] flex flex-wrap items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#101217]/95 border border-amber-500/50 shadow-xl select-none">
          {isRecording && (
            <span className="px-2 py-0.5 text-[10px] font-mono-tabular font-bold bg-red-600/90 text-white rounded flex items-center gap-1 whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-white" />
              <span>ON AIR {formatClockSec(busElapsedSec)}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onToggleMic}
            className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 whitespace-nowrap shrink-0 select-none ${
              isMicActive
                ? 'bg-amber-500 text-zinc-950 border-amber-400'
                : 'bg-zinc-900 text-zinc-200 border-zinc-700'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>{isMicActive ? 'Mic Live' : 'Arm Mic'}</span>
          </button>
          {isMicActive && (
            <button
              type="button"
              onClick={onToggleMicMute}
              className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 whitespace-nowrap shrink-0 select-none ${
                isMicMuted
                  ? 'bg-red-600 text-white border-red-400'
                  : 'bg-zinc-900 text-emerald-300 border-emerald-500/50'
              }`}
            >
              {isMicMuted ? (
                <VolumeX className="w-3.5 h-3.5" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
              <span>{isMicMuted ? 'Unmute' : 'Mute Mic'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleRecord}
            className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 whitespace-nowrap shrink-0 select-none ${
              isRecording
                ? 'bg-red-600 text-white border-red-400'
                : 'bg-zinc-900 text-red-300 border-red-500/50 hover:bg-red-950/50'
            }`}
          >
            {isRecording ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop Rec</span>
              </>
            ) : (
              <>
                <Radio className="w-3.5 h-3.5" />
                <span>Rec Booth</span>
              </>
            )}
          </button>
          {!isRecording && hasRecordedClip && onTogglePlayRecordedClip && (
            <button
              type="button"
              onClick={onTogglePlayRecordedClip}
              className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded border flex items-center gap-1 whitespace-nowrap shrink-0 select-none ${
                isPlayingRecordedClip
                  ? 'bg-cyan-500 text-zinc-950 border-cyan-300'
                  : 'bg-zinc-900 text-cyan-300 border-cyan-500/50 hover:border-cyan-400'
              }`}
            >
              {isPlayingRecordedClip ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Play className="w-3.5 h-3.5" />
              )}
              <span>Play Take ({formatClockSec(recordedClipSec)})</span>
            </button>
          )}
          {!isRecording && hasRecordedClip && onExportRecordedTake && (
            <button
              type="button"
              disabled={isExporting}
              onClick={onExportRecordedTake}
              className="min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded border bg-emerald-500 text-zinc-950 border-emerald-400 hover:bg-emerald-400 disabled:opacity-50 flex items-center gap-1 whitespace-nowrap shrink-0 select-none"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isExporting ? 'Rendering...' : '24b/192k Take'}</span>
            </button>
          )}
        </div>
      )}

      {/* Dual FPS Virtual Thumbsticks */}
      <div className="fixed inset-x-3 bottom-14 z-20 flex items-end justify-between pointer-events-none select-none">
        {seatMode === 'fps' ? (
          <VirtualThumbStick
            label="MOVE"
            sublabel={inBooth ? 'WALK BOOTH' : 'WALK / BUMP'}
            accentClass="bg-amber-500/90 border-amber-300 text-zinc-950"
            onEngage={onWalkLookEngage}
            onMove={(x, y) => {
              fpsInputRef.current.moveX = x;
              fpsInputRef.current.moveY = y;
            }}
          />
        ) : (
          <div className="w-2" />
        )}

        <VirtualThumbStick
          label="LOOK"
          sublabel={
            seatMode === 'seated'
              ? 'COCKPIT LOOK'
              : seatMode === 'couch'
              ? 'COUCH LOOK'
              : 'AIM VIEW'
          }
          accentClass="bg-zinc-800 border-amber-400/70 text-amber-300"
          onEngage={onWalkLookEngage}
          onMove={(x, y) => {
            fpsInputRef.current.lookX = x;
            fpsInputRef.current.lookY = y;
          }}
        />
      </div>
    </>
  );
};
