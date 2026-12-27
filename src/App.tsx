import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AbLoopState,
  AiEngineerHistoryEntry,
  AiEngineerPassRecord,
  AudioTelemetry,
  CouchFocusTarget,
  FpsInputState,
  InputJackId,
  JackId,
  MainAiDirectiveResponse,
  Mp3TrackEntry,
  NarrationInjectionStep,
  OutputJackId,
  PatchCable,
  RackModuleId,
  RackParameters,
  SeatMode,
  SelectedControlInfo,
  SensitivityPresetKey,
  SovereignUnitId,
  SslChannelKey,
  StudioJsonLibrary,
  StudioLightingState,
  StudioSide,
  WavExportFormat,
} from './types/studio';
import {
  DEFAULT_CABLES,
  DEFAULT_RACK_PARAMETERS,
  DragonflySwarm,
  mergeWithDefaults,
} from './engine/dragonflySwarm';
import { DaemonNetwork } from './engine/daemonNetwork';
import { SENSITIVITY_PRESETS, StudioAudioEngine } from './engine/audioEngine';
import { SelfNarrationInjector } from './engine/selfNarrationInjector';
import {
  createStudioLibraryInDrive,
  deleteStudioLibraryInDrive,
  findStudioLibraryFiles,
  readStudioLibraryFromDrive,
  updateStudioLibraryInDrive,
} from './engine/driveLibrarySync';
import { getAccessToken, googleSignIn, initAuth, logout } from './lib/firebaseAuth';
import { CameraPreset, StudioRack3D } from './components/StudioRack3D';
import { DockTab, StudioDock } from './components/StudioDock';
import { OrchestratorDrawer } from './components/OrchestratorDrawer';
import { DriveConfirmModal } from './components/DriveConfirmModal';
import { MasterDisplayScreen } from './components/MasterDisplayScreen';
import { PeakDensityScreen } from './components/PeakDensityScreen';
import { DistortionMatrixModal } from './components/DistortionMatrixModal';
import { MobileFpsControls } from './components/MobileFpsControls';

const INITIAL_TELEMETRY: AudioTelemetry = {
  bass: 0,
  mid: 0,
  treble: 0,
  rms: 0,
  peak: 0,
  isSilentGap: true,
  gapCondensePct: 0,
  waveRoundVal: 0,
  sonicSegmentCount: 0,
  beatCount: 0,
  beatEnergy: 0,
  effectiveThreshold: 0.15,
  isBeatTriggered: false,
  freqBins: new Array(32).fill(0),
  envTrace: new Array(64).fill(0),
  cableEnergy: {},
  moduleLevels: {
    player: 0,
    amp: 0,
    compressor: 0,
    eq: 0,
    exporter: 0,
    phaseNull: 0,
    acousticSpace: 0,
    revAmp: 0,
    negMaster: 0,
    zeroDbBus: 0,
    tapeSat: 0,
    luxuryVerb: 0,
    harmonicExciter: 0,
    stereoImager: 0,
    luxuryMaster: 0,
    dacStereoscope: 0,
    peakDensity: 0,
    distortionMatrix: 0,
    autoGuard: 0,
  },
  hasActiveAudio: false,
  silenceAmpDb: -72,
  trueZeroProximity: 0,
  negLiftDb: 0,
  bandSpaceLevels: [0, 0, 0, 0],
  tapeSaturationPct: 0,
  luxRoomLevel: 0,
  stereoCorrelation: 1,
  sslVcaGrDb: 0,
  peakDensityPct: 0,
  crestFactorDb: 12,
  autoGateActive: false,
  autoGateGrDb: 0,
  autoLimitActive: false,
  autoLimitGrDb: 0,
  dacPhaseCorrelation: 1,
  distortionAffectedPct: 0,
  bandPeakDensity: new Array(8).fill(0),
  bandAffectedPct: new Array(8).fill(0),
  distortionMechanisms: {
    harmonicPct: 0,
    eqShiftPct: 0,
    dynamicsPct: 0,
    phaseSpatialPct: 0,
  },
};

const CABINETS_META = [
  { idx: 0, label: 'Cabinet I', modules: 'MP3-01 / AMP-02 / CMP-03 / EQ-04 / EXP-05' },
  { idx: 1, label: 'Cabinet II', modules: 'INV-06 / SPC-07 / REV-08 / NCL-09 / ZDB-10' },
  { idx: 2, label: 'Cabinet III', modules: 'TAP-11 / LUX-12 / EXC-13 / IMG-14 / FIN-15' },
  { idx: 3, label: 'Cabinet IV', modules: 'DAC-16 / PKD-17 / DST-18 / AGD-19' },
] as const;

function isOutputJack(jack: JackId): jack is OutputJackId {
  return jack.endsWith('_out');
}

export default function App() {
  const swarm = useMemo(() => new DragonflySwarm(), []);
  const daemonBus = useMemo(() => new DaemonNetwork(), []);
  const audioEngine = useMemo(() => new StudioAudioEngine(), []);
  const injector = useMemo(() => new SelfNarrationInjector(), []);

  const [library, setLibrary] = useState<StudioJsonLibrary>(() => swarm.getLibrary());
  const [params, setParams] = useState<RackParameters>(() =>
    JSON.parse(JSON.stringify(DEFAULT_RACK_PARAMETERS))
  );
  const [cables, setCables] = useState<PatchCable[]>(() =>
    DEFAULT_CABLES.map((c) => ({ ...c }))
  );

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('three_quarter');
  const [cameraPresetNonce, setCameraPresetNonce] = useState(0);
  const [autoRotate, setAutoRotate] = useState(false);
  const [xRayWalls, setXRayWalls] = useState(false);
  const [abstractRacks, setAbstractRacks] = useState(false);
  const [showFractal, setShowFractal] = useState(true);
  const [showCables3D, setShowCables3D] = useState(false);
  const [isBackView, setIsBackView] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedControl, setSelectedControl] = useState<SelectedControlInfo | null>(null);
  const [pendingJack, setPendingJack] = useState<OutputJackId | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [webmSummary, setWebmSummary] = useState<string | null>(null);
  const [narrationSteps, setNarrationSteps] = useState<NarrationInjectionStep[]>(() =>
    injector.getSteps()
  );
  const injectionTimersRef = useRef<number[]>([]);

  const [sourceStatus, setSourceStatus] = useState(() => audioEngine.getSourceStatus());
  const [playbackProgress, setPlaybackProgress] = useState({ currentSec: 0, durationSec: 0 });
  const [tracks, setTracks] = useState<Mp3TrackEntry[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [repeatMode, setRepeatMode] = useState<'off' | 'one' | 'all'>('one');
  const [shuffle, setShuffle] = useState(false);
  const [abLoop, setAbLoop] = useState<AbLoopState>({ aSec: null, bSec: null, enabled: false });
  const [largeScreenOpen, setLargeScreenOpen] = useState(false);
  const [peakScreenOpen, setPeakScreenOpen] = useState(false);
  const [distortionMatrixOpen, setDistortionMatrixOpen] = useState(false);
  const [requestedDockTab, setRequestedDockTab] = useState<{ tab: DockTab; nonce: number } | null>(null);
  const [focusedModuleId, setFocusedModuleId] = useState<RackModuleId | null>(null);
  const [focusedRackIndex, setFocusedRackIndex] = useState<number | null>(null);
  const [seatMode, setSeatMode] = useState<SeatMode>('fps');
  const [activeSide, setActiveSide] = useState<StudioSide>('center');
  const [sideChangeNonce, setSideChangeNonce] = useState(0);
  const [spinNonce, setSpinNonce] = useState(0);
  const [inBooth, setInBooth] = useState(false);
  const [boothTriggerNonce, setBoothTriggerNonce] = useState(0);
  const [couchFocusTarget, setCouchFocusTarget] = useState<CouchFocusTarget>('studio');
  const [couchFocusNonce, setCouchFocusNonce] = useState(0);
  const fpsInputRef = useRef<FpsInputState>({ moveX: 0, moveY: 0, lookX: 0, lookY: 0 });
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [lastExportSummary, setLastExportSummary] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const tracksRef = useRef(tracks);
  const activeTrackIdRef = useRef(activeTrackId);
  const repeatModeRef = useRef(repeatMode);
  const shuffleRef = useRef(shuffle);
  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);
  useEffect(() => {
    activeTrackIdRef.current = activeTrackId;
  }, [activeTrackId]);
  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);
  useEffect(() => {
    shuffleRef.current = shuffle;
  }, [shuffle]);
  useEffect(() => {
    audioEngine.setAbLoop(abLoop);
  }, [abLoop, audioEngine]);

  // Daemon UI Snapshot
  const [, setDaemonTick] = useState(0);
  const [automationEnabled, setAutomationEnabled] = useState(true);
  const [autoGainGuard, setAutoGainGuard] = useState(true);

  // Google Drive Auth & Sync State
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveStatus, setDriveStatus] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    action: (() => Promise<void>) | null;
  }>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Confirm',
    action: null,
  });

  // Main AI Sound Engineer State
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPassHistory, setAiPassHistory] = useState<AiEngineerPassRecord[]>([]);
  const [canUndoAiPass, setCanUndoAiPass] = useState(false);
  const aiUndoSnapshotRef = useRef<{
    params: RackParameters;
    cables: PatchCable[];
    automationEnabled: boolean;
    autoGainGuard: boolean;
    xRayWalls: boolean;
    abstractRacks: boolean;
    showFractal: boolean;
  } | null>(null);

  const telemetryRef = useRef<AudioTelemetry>(INITIAL_TELEMETRY);
  const noticeTimerRef = useRef<number | null>(null);
  const lastGuardTrimRef = useRef<number>(0);

  const notify = useCallback((msg: string) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice(null);
    }, 3400);
  }, []);

  // Subscribe to Daemon Bus updates
  useEffect(() => {
    const unsub = daemonBus.subscribe(() => {
      setDaemonTick((n) => n + 1);
    });
    daemonBus.emit(
      'library:read',
      'DragonflySwarm',
      `100 Dragonfly Architects indexed ${library.presets.length} rack presets (${library.checksum}).`
    );
    return unsub;
  }, [daemonBus, library.checksum, library.presets.length]);

  // Wire audio engine callbacks will attach after activateTrack helper is declared below
  useEffect(() => {
    audioEngine.setCallbacks({
      onBeat: () => {
        daemonBus.emit(
          'audio:transient',
          'CMP-03',
          'Transient beat locked across patchbay bus.'
        );
      },
      onSilenceGap: (isGap) => {
        if (isGap) {
          daemonBus.emit(
            'audio:silence_gap',
            'CMP-03',
            'Silence gap condensed with sinusoidal wave rounding.'
          );
        }
      },
      onPeaksDecoded: (file, peaks, sampleRate, channels, duration) => {
        setTracks((prev) =>
          prev.map((t) =>
            t.file === file
              ? {
                  ...t,
                  peaks,
                  sampleRate,
                  channels,
                  durationSec: duration > 0 ? duration : t.durationSec,
                  decodingStatus: 'ready',
                }
              : t
          )
        );
      },
      onTrackEnded: () => {
        const list = tracksRef.current;
        if (list.length === 0) return;
        const mode = repeatModeRef.current;
        if (mode === 'one') return;
        const curIdx = list.findIndex((t) => t.id === activeTrackIdRef.current);
        let nextTrack: Mp3TrackEntry | null = null;
        if (shuffleRef.current && list.length > 1) {
          const candidates = list.filter((t) => t.id !== activeTrackIdRef.current);
          nextTrack = candidates[Math.floor(Math.random() * candidates.length)] ?? null;
        } else if (curIdx >= 0 && curIdx + 1 < list.length) {
          nextTrack = list[curIdx + 1];
        } else if (mode === 'all') {
          nextTrack = list[0] ?? null;
        }
        if (nextTrack) {
          void activateTrackRef.current(nextTrack);
        }
      },
    });
  }, [audioEngine, daemonBus]);

  // Sync params & cables to Audio Engine
  useEffect(() => {
    audioEngine.applyParameters(params);
  }, [audioEngine, params]);

  useEffect(() => {
    audioEngine.rewirePatchbay(cables);
  }, [audioEngine, cables]);

  // Unlock suspended AudioContext cleanly on any user pointer/key gesture
  useEffect(() => {
    const unlock = () => audioEngine.unlockOnGesture();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [audioEngine]);

  // Global [Tab] flips Front/Back rack view; [Esc] exits Whole-Rack Inspection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (
          !largeScreenOpen &&
          !peakScreenOpen &&
          !distortionMatrixOpen &&
          (focusedRackIndex !== null || focusedModuleId !== null)
        ) {
          setFocusedRackIndex(null);
          setFocusedModuleId(null);
        }
        return;
      }
      if (e.key !== 'Tab') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      e.preventDefault();
      setFocusedRackIndex(null);
      setFocusedModuleId(null);
      setIsBackView((prev) => {
        const next = !prev;
        setCameraPreset(next ? 'rear' : 'front');
        setCameraPresetNonce((n) => n + 1);
        return next;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [distortionMatrixOpen, focusedModuleId, focusedRackIndex, largeScreenOpen, peakScreenOpen]);

  // Keep Self-Narration injection script telemetry aligned with live state
  useEffect(() => {
    setNarrationSteps(injector.evaluateAgainstState(params, xRayWalls));
  }, [injector, params, xRayWalls]);

  useEffect(() => {
    return () => {
      for (const t of injectionTimersRef.current) window.clearTimeout(t);
      injectionTimersRef.current = [];
    };
  }, []);

  // High-frequency telemetry sampling loop + Daemon Auto-Gain Guard
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const telem = audioEngine.sampleTelemetry((now - t0) * 0.001);
      telemetryRef.current = telem;

      if (
        daemonBus.isAutomationEnabled() &&
        daemonBus.isAutoGainGuardEnabled() &&
        telem.peak > 0.96 &&
        now - lastGuardTrimRef.current > 1200
      ) {
        lastGuardTrimRef.current = now;
        setParams((prev) => {
          if (prev.exporter.masterVolume <= 0.45) return prev;
          const nextVol = Number((prev.exporter.masterVolume - 0.05).toFixed(2));
          return {
            ...prev,
            exporter: { ...prev.exporter, masterVolume: nextVol },
          };
        });
        daemonBus.emit(
          'rack:dial_turn',
          'GainGuardDaemon',
          'Auto-Gain Guard trimmed Master Volume by -0.05 to preserve headroom.'
        );
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      audioEngine.dispose();
    };
  }, [audioEngine, daemonBus]);

  // Periodic MP3 track timecode & status sync (change-guarded so idle frames don't re-render)
  useEffect(() => {
    const id = window.setInterval(() => {
      const nextProg = audioEngine.getPlaybackProgress();
      setPlaybackProgress((prev) =>
        Math.abs(prev.currentSec - nextProg.currentSec) < 0.05 &&
        Math.abs(prev.durationSec - nextProg.durationSec) < 0.05
          ? prev
          : nextProg
      );
      const nextSrc = audioEngine.getSourceStatus();
      setSourceStatus((prev) =>
        prev.isDronePlaying === nextSrc.isDronePlaying &&
        prev.isTestTonePlaying === nextSrc.isTestTonePlaying &&
        prev.isMicActive === nextSrc.isMicActive &&
        prev.isMicMuted === nextSrc.isMicMuted &&
        prev.isFilePlaying === nextSrc.isFilePlaying &&
        prev.loadedFileName === nextSrc.loadedFileName &&
        prev.hasLoadedFile === nextSrc.hasLoadedFile &&
        prev.isRecordingBus === nextSrc.isRecordingBus &&
        Math.abs((prev.busElapsedSec ?? 0) - nextSrc.busElapsedSec) < 0.25 &&
        prev.hasRecordedClip === nextSrc.hasRecordedClip &&
        prev.recordedClipSec === nextSrc.recordedClipSec &&
        prev.isPlayingRecordedClip === nextSrc.isPlayingRecordedClip &&
        prev.isRecordingWebm === nextSrc.isRecordingWebm &&
        Math.abs(prev.webmElapsedSec - nextSrc.webmElapsedSec) < 0.25
          ? prev
          : nextSrc
      );
    }, 250);
    return () => window.clearInterval(id);
  }, [audioEngine]);

  // Firebase Auth listener for Google Drive
  useEffect(() => {
    const unsub = initAuth(
      (user) => {
        setIsSignedIn(true);
        setUserEmail(user.email || user.displayName || 'Google User');
      },
      () => {
        setIsSignedIn(false);
        setUserEmail(null);
      }
    );
    return () => unsub();
  }, []);

  const refreshSourceStatus = useCallback(() => {
    setSourceStatus(audioEngine.getSourceStatus());
    setPlaybackProgress(audioEngine.getPlaybackProgress());
  }, [audioEngine]);

  // Update individual dial / switch parameter
  const handleUpdateParam = useCallback(
    (moduleId: RackModuleId, controlId: string, value: number | boolean | string) => {
      setParams((prev) => {
        const next: RackParameters = JSON.parse(JSON.stringify(prev));
        if (moduleId === 'player') {
          if (controlId === 'inputTrim' && typeof value === 'number') {
            next.player.inputTrim = value;
          } else if (controlId === 'loop' && typeof value === 'boolean') {
            next.player.loop = value;
            setRepeatMode(value ? 'one' : 'off');
          } else if (controlId === 'playbackRate' && typeof value === 'number') {
            next.player.playbackRate = value;
          } else if (controlId === 'preservePitch' && typeof value === 'boolean') {
            next.player.preservePitch = value;
          } else if (controlId === 'muted' && typeof value === 'boolean') {
            next.player.muted = value;
          }
        } else if (moduleId === 'amp') {
          if (controlId === 'power' && typeof value === 'boolean') next.amp.power = value;
          if (controlId === 'hpfEnabled' && typeof value === 'boolean') next.amp.hpfEnabled = value;
          if (controlId === 'drive' && typeof value === 'number') next.amp.drive = value;
          if (controlId === 'bias' && typeof value === 'number') next.amp.bias = value;
          if (controlId === 'outputGain' && typeof value === 'number') next.amp.outputGain = value;
        } else if (moduleId === 'compressor') {
          if (controlId === 'power' && typeof value === 'boolean') next.compressor.power = value;
          if (controlId === 'hyperEnabled' && typeof value === 'boolean') {
            next.compressor.hyperEnabled = value;
          }
          if (controlId === 'autoBeatShockwaves' && typeof value === 'boolean') {
            next.compressor.autoBeatShockwaves = value;
          }
          if (controlId === 'threshold' && typeof value === 'number') next.compressor.threshold = value;
          if (controlId === 'ratio' && typeof value === 'number') next.compressor.ratio = value;
          if (controlId === 'attack' && typeof value === 'number') next.compressor.attack = value;
          if (controlId === 'release' && typeof value === 'number') next.compressor.release = value;
          if (controlId === 'makeupGain' && typeof value === 'number') {
            next.compressor.makeupGain = value;
          }
          if (controlId === 'gapCondenseMaster' && typeof value === 'number') {
            next.compressor.s1Condense = value;
            next.compressor.s2Condense = value;
            next.compressor.s3Condense = value;
          }
          if (controlId === 'waveRoundMaster' && typeof value === 'number') {
            next.compressor.s1Round = value;
            next.compressor.s2Round = value;
            next.compressor.s3Round = value;
            next.compressor.s4SpliceRound = value;
          }
          const matrixKeys = new Set([
            's1Floor',
            's1Condense',
            's1Round',
            's2Floor',
            's2Condense',
            's2Round',
            's3Floor',
            's3Condense',
            's3Round',
            's4Density',
            's4WaveHz',
            's4SpliceRound',
          ]);
          if (matrixKeys.has(controlId) && typeof value === 'number') {
            (next.compressor as unknown as Record<string, number>)[controlId] = value;
          }
        } else if (moduleId === 'eq') {
          if (controlId === 'power' && typeof value === 'boolean') next.eq.power = value;
          if (controlId === 'hpfEnabled' && typeof value === 'boolean') next.eq.hpfEnabled = value;
          if (controlId === 'lpfEnabled' && typeof value === 'boolean') next.eq.lpfEnabled = value;
          const eqNumKeys = new Set([
            'hpfFreq',
            'lpfFreq',
            'lowFreq',
            'lowGain',
            'lowQ',
            'lowMidFreq',
            'lowMidGain',
            'lowMidQ',
            'midFreq',
            'midGain',
            'midQ',
            'highMidFreq',
            'highMidGain',
            'presenceQ',
            'highFreq',
            'highGain',
            'highQ',
          ]);
          if (eqNumKeys.has(controlId) && typeof value === 'number') {
            (next.eq as unknown as Record<string, number>)[controlId] = value;
          }
        } else if (moduleId === 'exporter') {
          if (controlId === 'masterVolume' && typeof value === 'number') {
            next.exporter.masterVolume = value;
          } else if (controlId === 'normalize' && typeof value === 'boolean') {
            next.exporter.normalize = value;
          } else if (controlId === 'dither' && typeof value === 'boolean') {
            next.exporter.dither = value;
          } else if (controlId === 'format' && typeof value === 'string') {
            next.exporter.format = value as WavExportFormat;
          }
        } else if (moduleId === 'phaseNull') {
          if (controlId === 'power' && typeof value === 'boolean') next.phaseNull.power = value;
          if (controlId === 'polarityInvert' && typeof value === 'boolean') {
            next.phaseNull.polarityInvert = value;
          }
          if (controlId === 'cancelDepth' && typeof value === 'number') {
            next.phaseNull.cancelDepth = value;
          }
          if (controlId === 'nullFloor' && typeof value === 'number') {
            next.phaseNull.nullFloor = value;
          }
          if (controlId === 'zeroDbFocus' && typeof value === 'number') {
            next.phaseNull.zeroDbFocus = value;
          }
        } else if (moduleId === 'acousticSpace') {
          if (controlId === 'power' && typeof value === 'boolean') next.acousticSpace.power = value;
          if (controlId === 'roomWidth' && typeof value === 'number') {
            next.acousticSpace.roomWidth = value;
          }
          if (controlId.includes('.')) {
            const [bandKey, propKey] = controlId.split('.') as [
              'low' | 'lowMid' | 'highMid' | 'high',
              'enabled' | 'solo' | 'pan' | 'spaceDepth' | 'negGain'
            ];
            const band = next.acousticSpace[bandKey];
            if (band) {
              if ((propKey === 'enabled' || propKey === 'solo') && typeof value === 'boolean') {
                band[propKey] = value;
              } else if (
                (propKey === 'pan' || propKey === 'spaceDepth' || propKey === 'negGain') &&
                typeof value === 'number'
              ) {
                band[propKey] = value;
              }
            }
          }
        } else if (moduleId === 'revAmp') {
          if (controlId === 'power' && typeof value === 'boolean') next.revAmp.power = value;
          if (controlId === 'trueZeroClamp' && typeof value === 'boolean') {
            next.revAmp.trueZeroClamp = value;
          }
          if (controlId === 'reverseFreq' && typeof value === 'number') {
            next.revAmp.reverseFreq = value;
          }
          if (controlId === 'negAmpGainDb' && typeof value === 'number') {
            next.revAmp.negAmpGainDb = value;
          }
          if (controlId === 'mirrorPivotHz' && typeof value === 'number') {
            next.revAmp.mirrorPivotHz = value;
          }
        } else if (moduleId === 'negMaster') {
          if (controlId === 'power' && typeof value === 'boolean') next.negMaster.power = value;
          if (controlId === 'gateInvert' && typeof value === 'boolean') {
            next.negMaster.gateInvert = value;
          }
          if (controlId === 'negThreshold' && typeof value === 'number') {
            next.negMaster.negThreshold = value;
          }
          if (controlId === 'invRatio' && typeof value === 'number') {
            next.negMaster.invRatio = value;
          }
          if (controlId === 'silenceLift' && typeof value === 'number') {
            next.negMaster.silenceLift = value;
          }
          if (controlId === 'gateFloorDb' && typeof value === 'number') {
            next.negMaster.gateFloorDb = value;
          }
          if (controlId === 'limiterCeilingDb' && typeof value === 'number') {
            next.negMaster.limiterCeilingDb = value;
          }
        } else if (moduleId === 'zeroDbBus') {
          if (controlId === 'power' && typeof value === 'boolean') next.zeroDbBus.power = value;
          if (controlId === 'trueZeroLock' && typeof value === 'boolean') {
            next.zeroDbBus.trueZeroLock = value;
          }
          if (controlId === 'phaseCoherence' && typeof value === 'number') {
            next.zeroDbBus.phaseCoherence = value;
          }
          if (controlId === 'busTrim' && typeof value === 'number') {
            next.zeroDbBus.busTrim = value;
          }
        } else if (moduleId === 'tapeSat') {
          if (controlId === 'power' && typeof value === 'boolean') next.tapeSat.power = value;
          if (controlId === 'ips30' && typeof value === 'boolean') next.tapeSat.ips30 = value;
          if (controlId === 'warmth' && typeof value === 'number') next.tapeSat.warmth = value;
          if (controlId === 'saturation' && typeof value === 'number') next.tapeSat.saturation = value;
          if (controlId === 'wowFlutter' && typeof value === 'number') next.tapeSat.wowFlutter = value;
        } else if (moduleId === 'luxuryVerb') {
          if (controlId === 'power' && typeof value === 'boolean') next.luxuryVerb.power = value;
          if (controlId === 'stereoSpread' && typeof value === 'boolean') next.luxuryVerb.stereoSpread = value;
          if (controlId === 'mix' && typeof value === 'number') next.luxuryVerb.mix = value;
          if (controlId === 'decaySec' && typeof value === 'number') next.luxuryVerb.decaySec = value;
          if (controlId === 'preDelayMs' && typeof value === 'number') next.luxuryVerb.preDelayMs = value;
          if (controlId === 'shimmer' && typeof value === 'number') next.luxuryVerb.shimmer = value;
        } else if (moduleId === 'harmonicExciter') {
          if (controlId === 'power' && typeof value === 'boolean') next.harmonicExciter.power = value;
          if (controlId === 'tubeOddEven' && typeof value === 'boolean') next.harmonicExciter.tubeOddEven = value;
          if (controlId === 'tuneHz' && typeof value === 'number') next.harmonicExciter.tuneHz = value;
          if (controlId === 'harmonics' && typeof value === 'number') next.harmonicExciter.harmonics = value;
          if (controlId === 'subPunch' && typeof value === 'number') next.harmonicExciter.subPunch = value;
          if (controlId === 'airGainDb' && typeof value === 'number') next.harmonicExciter.airGainDb = value;
        } else if (moduleId === 'stereoImager') {
          if (controlId === 'power' && typeof value === 'boolean') next.stereoImager.power = value;
          if (controlId === 'msSolo' && typeof value === 'boolean') next.stereoImager.msSolo = value;
          if (controlId === 'width' && typeof value === 'number') next.stereoImager.width = value;
          if (controlId === 'lowMonoHz' && typeof value === 'number') next.stereoImager.lowMonoHz = value;
          if (controlId === 'midGainDb' && typeof value === 'number') next.stereoImager.midGainDb = value;
          if (controlId === 'sideGainDb' && typeof value === 'number') next.stereoImager.sideGainDb = value;
        } else if (moduleId === 'luxuryMaster') {
          if (controlId === 'power' && typeof value === 'boolean') next.luxuryMaster.power = value;
          if (controlId === 'dimSwitch' && typeof value === 'boolean') next.luxuryMaster.dimSwitch = value;
          if (controlId === 'monoCheck' && typeof value === 'boolean') next.luxuryMaster.monoCheck = value;
          if (controlId === 'ceilingDb' && typeof value === 'number') next.luxuryMaster.ceilingDb = value;
          if (controlId === 'analogGlow' && typeof value === 'number') next.luxuryMaster.analogGlow = value;
        } else if (moduleId === 'dacStereoscope') {
          if (controlId === 'power' && typeof value === 'boolean') next.dacStereoscope.power = value;
          if (controlId === 'phaseInvertR' && typeof value === 'boolean') next.dacStereoscope.phaseInvertR = value;
          if (controlId === 'oversampleFactor' && typeof value === 'number') {
            next.dacStereoscope.oversampleFactor = value;
          }
          if (controlId === 'reconstructCutoffHz' && typeof value === 'number') {
            next.dacStereoscope.reconstructCutoffHz = value;
          }
          if (controlId === 'scopeGain' && typeof value === 'number') next.dacStereoscope.scopeGain = value;
          if (controlId === 'balance' && typeof value === 'number') next.dacStereoscope.balance = value;
        } else if (moduleId === 'peakDensity') {
          if (controlId === 'power' && typeof value === 'boolean') next.peakDensity.power = value;
          if (controlId === 'autoGateEnabled' && typeof value === 'boolean') {
            next.peakDensity.autoGateEnabled = value;
          }
          if (controlId === 'autoLimitEnabled' && typeof value === 'boolean') {
            next.peakDensity.autoLimitEnabled = value;
          }
          if (controlId === 'gateThresholdDb' && typeof value === 'number') {
            next.peakDensity.gateThresholdDb = value;
          }
          if (controlId === 'gateHoldMs' && typeof value === 'number') next.peakDensity.gateHoldMs = value;
          if (controlId === 'limitCeilingDb' && typeof value === 'number') {
            next.peakDensity.limitCeilingDb = value;
          }
          if (controlId === 'densityTargetPct' && typeof value === 'number') {
            next.peakDensity.densityTargetPct = value;
          }
        } else if (moduleId === 'distortionMatrix') {
          if (controlId === 'power' && typeof value === 'boolean') next.distortionMatrix.power = value;
          if (controlId === 'showSignalLayers3D' && typeof value === 'boolean') {
            next.distortionMatrix.showSignalLayers3D = value;
          }
          if (controlId === 'auditSensitivity' && typeof value === 'number') {
            next.distortionMatrix.auditSensitivity = value;
          }
          if (controlId === 'dryBlend' && typeof value === 'number') next.distortionMatrix.dryBlend = value;
          if (controlId === 'outputTrim' && typeof value === 'number') {
            next.distortionMatrix.outputTrim = value;
          }
        } else if (moduleId === 'autoGuard') {
          if (controlId === 'power' && typeof value === 'boolean') next.autoGuard.power = value;
          if (controlId === 'smartHold' && typeof value === 'boolean') next.autoGuard.smartHold = value;
          if (controlId === 'clampCeilingDb' && typeof value === 'number') {
            next.autoGuard.clampCeilingDb = value;
          }
          if (controlId === 'crestTargetDb' && typeof value === 'number') {
            next.autoGuard.crestTargetDb = value;
          }
        }
        return next;
      });

      const evtType = typeof value === 'boolean' ? 'rack:switch_toggle' : 'rack:dial_turn';
      daemonBus.emit(evtType, moduleId.toUpperCase(), `${moduleId}.${controlId} -> ${String(value)}`);
    },
    [daemonBus]
  );

  // Update interactive Center SSL Console channel or master bus parameters
  const handleUpdateSslParam = useCallback(
    (channel: SslChannelKey | 'master', controlId: string, value: number | boolean) => {
      setParams((prev) => {
        const next: RackParameters = JSON.parse(JSON.stringify(prev));
        if (channel === 'master') {
          if (controlId === 'power' && typeof value === 'boolean') next.sslConsole.power = value;
          if (controlId === 'dim' && typeof value === 'boolean') next.sslConsole.dim = value;
          if (controlId === 'mono' && typeof value === 'boolean') next.sslConsole.mono = value;
          if (controlId === 'masterFader' && typeof value === 'number') {
            next.sslConsole.masterFader = value;
          }
        } else {
          const ch = next.sslConsole.channels[channel];
          if (ch) {
            if (controlId === 'enabled' && typeof value === 'boolean') ch.enabled = value;
            if (controlId === 'mute' && typeof value === 'boolean') ch.mute = value;
            if (controlId === 'solo' && typeof value === 'boolean') ch.solo = value;
            if (controlId === 'fader' && typeof value === 'number') ch.fader = value;
            if (controlId === 'pan' && typeof value === 'number') ch.pan = value;
            if (controlId === 'drive' && typeof value === 'number') ch.drive = value;
          }
        }
        return next;
      });
      daemonBus.emit(
        'ssl:channel_route',
        channel === 'master' ? 'SSL-MASTER' : `SSL-${channel.toUpperCase()}`,
        `${channel}.${controlId} -> ${String(value)}`
      );
    },
    [daemonBus]
  );

  // Update Studio Ambient Lighting Dimmers & Sky Mood
  const handleUpdateLighting = useCallback(
    (key: keyof StudioLightingState, value: number) => {
      setParams((prev) => ({
        ...prev,
        lighting: {
          ...prev.lighting,
          [key]: value,
        },
      }));
      daemonBus.emit(
        'rack:dial_turn',
        'StudioLights',
        `Dimmer ${key} -> ${Math.round(value * 100)}%`
      );
    },
    [daemonBus]
  );

  const handleApplyLightingPreset = useCallback(
    (state: StudioLightingState, label: string) => {
      setParams((prev) => ({
        ...prev,
        lighting: { ...state },
      }));
      daemonBus.emit('rack:switch_toggle', 'StudioLights', `Applied lighting scene: ${label}.`);
      notify(`Lighting: ${label}`);
    },
    [daemonBus, notify]
  );

  // Patchbay cable connect / disconnect
  const handleConnectCable = useCallback(
    (from: OutputJackId, to: InputJackId, replaceCableId?: string) => {
      setCables((prev) => {
        const filtered = prev.filter((c) => c.to !== to && c.id !== replaceCableId);
        const tones: PatchCable['tone'][] = [
          'amber',
          'crimson',
          'cobalt',
          'cyan',
          'violet',
          'emerald',
          'magenta',
          'gold',
          'champagne',
          'copper',
        ];
        const candidate: PatchCable = {
          id: `c-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          from,
          to,
          tone: tones[filtered.length % tones.length],
        };
        const proposed = [...filtered, candidate];
        if (audioEngine.wouldCreateCycle(proposed)) {
          notify('Blocked feedback loop: cable cycle not permitted.');
          return prev;
        }
        daemonBus.emit('cable:patch', 'Patchbay', `Connected ${from} -> ${to}`);
        notify(`Patched ${from} -> ${to}`);
        return proposed;
      });
    },
    [audioEngine, daemonBus, notify]
  );

  const handleRemoveCable = useCallback(
    (cableId: string) => {
      setCables((prev) => {
        const target = prev.find((c) => c.id === cableId);
        const next = prev.filter((c) => c.id !== cableId);
        if (target) {
          daemonBus.emit('cable:unpatch', 'Patchbay', `Unplugged ${target.from} -> ${target.to}`);
          notify(`Unplugged ${target.from} -> ${target.to}`);
        }
        return next;
      });
    },
    [daemonBus, notify]
  );

  const handleJackClick = useCallback(
    (jackId: JackId) => {
      if (isOutputJack(jackId)) {
        setPendingJack((prev) => (prev === jackId ? null : jackId));
        notify(`Output ${jackId} armed — click a destination Input jack or drag a cable.`);
        return;
      }

      const targetIn = jackId as InputJackId;
      if (pendingJack) {
        handleConnectCable(pendingJack, targetIn);
        setPendingJack(null);
      } else {
        const existing = cables.find((c) => c.to === targetIn);
        if (existing) {
          handleRemoveCable(existing.id);
        } else {
          notify(`Input ${targetIn} selected — click or drag from an Output jack to patch.`);
        }
      }
    },
    [cables, handleConnectCable, handleRemoveCable, notify, pendingJack]
  );

  const handleOpenFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  // Audio Transport & Multi-Track MP3 Queue Actions
  const activateTrack = useCallback(
    async (track: Mp3TrackEntry) => {
      setFileLoading(true);
      setFileError(null);
      setActiveTrackId(track.id);
      setAbLoop({ aSec: null, bSec: null, enabled: false });
      try {
        audioEngine.clearRecordedClip();
        const info = await audioEngine.loadAudioFile(track.file);
        if (info.duration > 0) {
          setTracks((prev) =>
            prev.map((t) =>
              t.id === track.id
                ? {
                    ...t,
                    durationSec: info.duration,
                    decodingStatus: t.peaks.length > 0 ? 'ready' : 'stream_only',
                  }
                : t
            )
          );
        }
        try {
          await audioEngine.playLoadedFile();
        } catch {
          // If autoplay policy blocked immediate start, file is loaded and ready for Play
        }
        refreshSourceStatus();
        daemonBus.emit('rack:switch_toggle', 'MP3-01', `Loaded ${info.name}`);
        notify(
          info.duration > 0
            ? `Playing ${info.name} (${info.duration.toFixed(1)}s)`
            : `Loaded ${info.name}`
        );
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : `Unable to open "${track.name}". Please choose a valid MP3, WAV, OGG, FLAC, or M4A file.`;
        setFileError(msg);
        notify(msg);
      } finally {
        setFileLoading(false);
      }
    },
    [audioEngine, daemonBus, notify, refreshSourceStatus]
  );

  const activateTrackRef = useRef(activateTrack);
  useEffect(() => {
    activateTrackRef.current = activateTrack;
  }, [activateTrack]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList).filter((f) => {
        if (f.type.startsWith('audio/')) return true;
        return /\.(mp3|wav|ogg|m4a|aac|flac|webm)$/i.test(f.name);
      });
      if (incoming.length === 0) {
        setFileError('No supported audio files selected (.mp3, .wav, .ogg, .m4a, .aac, .flac).');
        return;
      }

      const existing = tracksRef.current;
      const nextList = [...existing];
      let firstToActivate: Mp3TrackEntry | null = null;

      incoming.forEach((f, idx) => {
        const match = nextList.find((t) => t.name === f.name && t.sizeBytes === f.size);
        if (match) {
          if (!firstToActivate) firstToActivate = match;
        } else {
          const entry: Mp3TrackEntry = {
            id: `trk-${Date.now()}-${idx}-${Math.floor(Math.random() * 999)}`,
            file: f,
            name: f.name,
            sizeBytes: f.size,
            durationSec: 0,
            sampleRate: null,
            channels: null,
            peaks: [],
            decodingStatus: 'pending',
          };
          nextList.push(entry);
          if (!firstToActivate) firstToActivate = entry;
        }
      });

      setTracks(nextList);
      if (firstToActivate) {
        await activateTrack(firstToActivate);
      }
    },
    [activateTrack]
  );

  const handleSelectTrack = useCallback(
    async (trackId: string) => {
      const target = tracksRef.current.find((t) => t.id === trackId);
      if (target) await activateTrack(target);
    },
    [activateTrack]
  );

  const handleRemoveTrack = useCallback(
    async (trackId: string) => {
      const curList = tracksRef.current;
      const idx = curList.findIndex((t) => t.id === trackId);
      if (idx < 0) return;
      const nextList = curList.filter((t) => t.id !== trackId);
      setTracks(nextList);

      if (activeTrackIdRef.current === trackId) {
        if (nextList.length > 0) {
          const fallback = nextList[Math.min(idx, nextList.length - 1)];
          await activateTrack(fallback);
        } else {
          audioEngine.unloadAudioFile();
          setActiveTrackId(null);
          setAbLoop({ aSec: null, bSec: null, enabled: false });
          refreshSourceStatus();
          notify('MP3 queue cleared.');
        }
      }
    },
    [activateTrack, audioEngine, notify, refreshSourceStatus]
  );

  const handleNextTrack = useCallback(async () => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    if (shuffleRef.current && list.length > 1) {
      const candidates = list.filter((t) => t.id !== activeTrackIdRef.current);
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (pick) await activateTrack(pick);
      return;
    }
    const curIdx = list.findIndex((t) => t.id === activeTrackIdRef.current);
    const next = list[(curIdx + 1) % list.length];
    if (next) await activateTrack(next);
  }, [activateTrack]);

  const handlePrevTrack = useCallback(async () => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    const prog = audioEngine.getPlaybackProgress();
    if (prog.currentSec > 3) {
      await audioEngine.seekLoadedFile(0);
      refreshSourceStatus();
      return;
    }
    const curIdx = list.findIndex((t) => t.id === activeTrackIdRef.current);
    const prevIdx = curIdx <= 0 ? list.length - 1 : curIdx - 1;
    const prev = list[prevIdx];
    if (prev) await activateTrack(prev);
  }, [activateTrack, audioEngine, refreshSourceStatus]);

  const handlePlayPauseFile = useCallback(async () => {
    const st = audioEngine.getSourceStatus();
    if (!st.hasLoadedFile) {
      handleOpenFilePicker();
      return;
    }
    if (st.isFilePlaying) {
      audioEngine.pauseLoadedFile();
    } else {
      await audioEngine.playLoadedFile();
    }
    refreshSourceStatus();
  }, [audioEngine, handleOpenFilePicker, refreshSourceStatus]);

  const handleStopFile = useCallback(() => {
    audioEngine.stopLoadedFile(true);
    refreshSourceStatus();
  }, [audioEngine, refreshSourceStatus]);

  const handleSeekFile = useCallback(
    async (normPos: number) => {
      await audioEngine.seekLoadedFile(normPos);
      refreshSourceStatus();
    },
    [audioEngine, refreshSourceStatus]
  );

  const handleSkipBy = useCallback(
    async (deltaSec: number) => {
      await audioEngine.skipBy(deltaSec);
      refreshSourceStatus();
    },
    [audioEngine, refreshSourceStatus]
  );

  const handleCycleRepeat = useCallback(() => {
    setRepeatMode((prev) => {
      const next = prev === 'one' ? 'all' : prev === 'all' ? 'off' : 'one';
      setParams((p) => ({
        ...p,
        player: { ...p.player, loop: next === 'one' },
      }));
      notify(
        next === 'one'
          ? 'Repeat: Current Track'
          : next === 'all'
          ? 'Repeat: All Queue Tracks'
          : 'Repeat: Play Through Queue'
      );
      return next;
    });
  }, [notify]);

  const handleToggleShuffle = useCallback(() => {
    setShuffle((s) => {
      const next = !s;
      notify(next ? 'Queue Shuffle: ON' : 'Queue Shuffle: OFF');
      return next;
    });
  }, [notify]);

  const handleSetAbPoint = useCallback(
    (point: 'a' | 'b' | 'clear') => {
      if (point === 'clear') {
        setAbLoop({ aSec: null, bSec: null, enabled: false });
        notify('A-B Loop cleared.');
        return;
      }
      const { currentSec, durationSec } = audioEngine.getPlaybackProgress();
      if (durationSec <= 0) return;
      setAbLoop((prev) => {
        if (point === 'a') {
          const bSec = prev.bSec !== null && prev.bSec > currentSec + 0.15 ? prev.bSec : null;
          return { aSec: currentSec, bSec, enabled: bSec !== null };
        }
        const aSec = prev.aSec !== null && prev.aSec < currentSec - 0.15 ? prev.aSec : 0;
        return { aSec, bSec: currentSec, enabled: true };
      });
    },
    [audioEngine, notify]
  );

  const handleToggleDrone = useCallback(async () => {
    try {
      const active = await audioEngine.toggleDrone();
      refreshSourceStatus();
      notify(active ? '432Hz Harmonic Drone routed into rack.' : '432Hz Drone stopped.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Audio context error.');
    }
  }, [audioEngine, notify, refreshSourceStatus]);

  const handleToggleMic = useCallback(async () => {
    try {
      const active = await audioEngine.toggleMic();
      refreshSourceStatus();
      notify(active ? 'Live microphone routed into MP3-01 input.' : 'Microphone stopped.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  }, [audioEngine, notify, refreshSourceStatus]);

  const handleToggleMicMute = useCallback(() => {
    const muted = audioEngine.toggleMicMute();
    refreshSourceStatus();
    daemonBus.emit(
      'rack:switch_toggle',
      'MIC',
      muted ? 'Live microphone muted.' : 'Live microphone unmuted.'
    );
    notify(muted ? 'Microphone muted.' : 'Microphone unmuted.');
  }, [audioEngine, daemonBus, notify, refreshSourceStatus]);

  const handleToggleBusRecord = useCallback(async () => {
    try {
      const res = await audioEngine.toggleBusRecording();
      refreshSourceStatus();
      if (res.recording) {
        daemonBus.emit('rack:switch_toggle', 'EXP-05', 'Started live Master Bus capture.');
        notify('Recording live Master Bus audio for 128k WAV export...');
      } else {
        daemonBus.emit('export:wav', 'EXP-05', `Captured ${res.capturedSec}s live bus buffer.`);
        notify(`Captured ${res.capturedSec}s live bus audio — click Export 128k WAV.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bus capture error.');
    }
  }, [audioEngine, daemonBus, notify, refreshSourceStatus]);

  const handleExportWav = useCallback(
    async (format: WavExportFormat, preferRecordedTake = false) => {
      setIsExporting(true);
      try {
        const res = await audioEngine.exportSculptedWav(format, preferRecordedTake);
        const url = URL.createObjectURL(res.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);

        const summary = `${res.bitrateKbps} kbps · ${res.sampleRate}Hz ${res.bitsPerSample}-bit (${res.durationSec}s)`;
        setLastExportSummary(summary);
        daemonBus.emit('export:wav', 'EXP-05', `Exported ${res.filename} (${summary})`);
        notify(`Exported ${res.filename} (${summary})`);
      } catch (err) {
        notify(err instanceof Error ? err.message : 'WAV export failed.');
      } finally {
        setIsExporting(false);
      }
    },
    [audioEngine, daemonBus, notify]
  );

  const handleToggleBackView = useCallback(() => {
    setIsBackView((prev) => {
      const next = !prev;
      setCameraPreset(next ? 'rear' : 'front');
      setCameraPresetNonce((n) => n + 1);
      notify(next ? 'Flipped to Rear Cabling View [Tab].' : 'Flipped to Front Studio View [Tab].');
      return next;
    });
  }, [notify]);

  const handleToggleMasterPower = useCallback(() => {
    setParams((prev) => {
      const nextPower = !prev.masterPower;
      daemonBus.emit('rack:switch_toggle', 'AIM-PWR', `Master Power -> ${nextPower ? 'ON' : 'OFF'}`);
      notify(`AIM Studio Master Power: ${nextPower ? 'ON' : 'OFF'}`);
      return { ...prev, masterPower: nextPower };
    });
  }, [daemonBus, notify]);

  const handleToggleTestTone = useCallback(async () => {
    try {
      const active = await audioEngine.toggleTestTone();
      refreshSourceStatus();
      daemonBus.emit('rack:switch_toggle', 'OSC-110', active ? '110Hz Saw Tone ON' : '110Hz Saw Tone OFF');
      notify(active ? '110Hz Sawtooth Reference Oscillator active.' : '110Hz Reference Oscillator stopped.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Test oscillator error.');
    }
  }, [audioEngine, daemonBus, notify, refreshSourceStatus]);

  const handleToggleWebmRecord = useCallback(async () => {
    try {
      const res = await audioEngine.toggleWebmRecording();
      refreshSourceStatus();
      if (res.recording) {
        daemonBus.emit('rack:switch_toggle', 'REC-BUS', 'Started live .webm master capture.');
        notify('Recording live AIM Master Bus (.webm)...');
      } else if (res.blob && res.filename) {
        const url = URL.createObjectURL(res.blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = res.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
        const info = `Captured ${res.filename} (${res.durationSec ?? 0}s)`;
        setWebmSummary(info);
        daemonBus.emit('export:wav', 'REC-BUS', info);
        notify(info);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'WebM capture error.');
    }
  }, [audioEngine, daemonBus, notify, refreshSourceStatus]);

  const handleReorderSovereignChain = useCallback(
    (nextOrder: SovereignUnitId[]) => {
      setParams((prev) => ({
        ...prev,
        sovereignChain: { ...prev.sovereignChain, order: nextOrder },
      }));
      daemonBus.emit(
        'cable:patch',
        'SovereignDnD',
        `Reordered DSP chain: ${nextOrder.slice(0, 5).join(' -> ')}...`
      );
      notify(`Reordered Sovereign DSP chain (${nextOrder.length} modules).`);
    },
    [daemonBus, notify]
  );

  const handleToggleSovereignBypass = useCallback(
    (unitId: SovereignUnitId) => {
      setParams((prev) => {
        const nextBypass = !prev.sovereignChain.bypass[unitId];
        daemonBus.emit(
          'rack:switch_toggle',
          unitId.toUpperCase(),
          `${unitId} bypass -> ${nextBypass ? 'BYPASSED' : 'ACTIVE'}`
        );
        return {
          ...prev,
          sovereignChain: {
            ...prev.sovereignChain,
            bypass: { ...prev.sovereignChain.bypass, [unitId]: nextBypass },
          },
        };
      });
    },
    [daemonBus]
  );

  const handleUpdateSovereignParam = useCallback(
    (unitId: 'subGen' | 'transient' | 'vcaComp' | 'limiter', key: string, value: number) => {
      setParams((prev) => ({
        ...prev,
        sovereignChain: {
          ...prev.sovereignChain,
          [unitId]: {
            ...prev.sovereignChain[unitId],
            [key]: value,
          },
        },
      }));
      daemonBus.emit('rack:dial_turn', unitId.toUpperCase(), `${unitId}.${key} -> ${value}`);
    },
    [daemonBus]
  );

  const handleReplayNarration = useCallback(() => {
    for (const t of injectionTimersRef.current) window.clearTimeout(t);
    injectionTimersRef.current = [];
    setNarrationSteps(injector.beginSequence());
    notify('Running AIM Studio Self-Narration Code Injection Script...');
    for (let idx = 1; idx <= 5; idx++) {
      const id = window.setTimeout(() => {
        setNarrationSteps(injector.advanceStep(idx));
      }, idx * 420);
      injectionTimersRef.current.push(id);
    }
    const doneId = window.setTimeout(() => {
      injector.completeAll();
      setNarrationSteps(injector.evaluateAgainstState(params, xRayWalls));
      daemonBus.emit('ai:directive', 'SelfNarration', 'Completed 6-phase AIM Studio & Sovereign injection script.');
      notify('Self-Narration Injection Script verified across all 6 phases.');
    }, 6 * 420);
    injectionTimersRef.current.push(doneId);
  }, [daemonBus, injector, notify, params, xRayWalls]);

  const handleTransportAction = useCallback(
    (action: 'open_mp3' | 'play_pause' | 'drone' | 'mic' | 'export_wav') => {
      if (action === 'open_mp3') handleOpenFilePicker();
      else if (action === 'play_pause') handlePlayPauseFile();
      else if (action === 'drone') handleToggleDrone();
      else if (action === 'mic') handleToggleMic();
      else if (action === 'export_wav') handleExportWav(params.exporter.format);
    },
    [
      handleExportWav,
      handleOpenFilePicker,
      handlePlayPauseFile,
      handleToggleDrone,
      handleToggleMic,
      params.exporter.format,
    ]
  );

  const handleApplySensitivityPreset = useCallback(
    (preset: SensitivityPresetKey) => {
      const cfg = SENSITIVITY_PRESETS[preset];
      setParams((prev) => ({
        ...prev,
        compressor: {
          ...prev.compressor,
          preset,
          beatSensitivity: cfg.sensitivity,
        },
      }));
      daemonBus.emit('audio:beat_lock', 'CMP-03', `Applied ${cfg.label} sensitivity profile.`);
      notify(`Sensitivity: ${cfg.label} (${cfg.hint})`);
    },
    [daemonBus, notify]
  );

  // Dragonfly JSON Library Presets
  const handleLoadPreset = useCallback(
    (presetId: string) => {
      const preset = swarm.getPresetFast(presetId);
      if (!preset) return;
      swarm.setActivePresetId(preset.id);
      setLibrary({ ...swarm.getLibrary() });
      const hydrated = mergeWithDefaults(preset.params);
      setParams(hydrated);
      setCables(preset.cables.map((c) => ({ ...c })));
      daemonBus.emit('library:read', 'DragonflySwarm', `Loaded preset "${preset.name}" from JSON library.`);
      notify(`Loaded preset: ${preset.name}`);
    },
    [daemonBus, notify, swarm]
  );

  const handleDeletePreset = useCallback(
    (presetId: string) => {
      const updated = swarm.deletePreset(presetId);
      setLibrary({ ...updated });
      daemonBus.emit('library:read', 'DragonflySwarm', `Removed preset ${presetId} from JSON library.`);
      notify('Removed preset from JSON library.');
    },
    [daemonBus, notify, swarm]
  );

  const handleSaveCurrentAsPreset = useCallback(
    (name: string) => {
      const id =
        name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + Date.now().toString().slice(-4);
      const updated = swarm.upsertPreset({
        id,
        name,
        authorSquad: 'Studio User + DF-001..100',
        description: `Custom sculpted analog rack state with ${cables.length} active patch cables.`,
        createdAt: new Date().toISOString(),
        cables: cables.map((c) => ({ ...c })),
        params: JSON.parse(JSON.stringify(params)),
      });
      setLibrary({ ...updated });
      daemonBus.emit('library:read', 'DragonflySwarm', `Saved "${name}" to JSON library.`);
      notify(`Saved "${name}" to Dragonfly JSON library.`);
    },
    [cables, daemonBus, notify, params, swarm]
  );

  const handleRecalibrateSwarm = useCallback(() => {
    const updated = swarm.recalibrateSwarm();
    setLibrary({ ...updated });
    daemonBus.emit(
      'library:read',
      'DragonflySwarm',
      `All 100 Dragonfly Architects recalibrated index (${updated.checksum}) in ${updated.architectManifest.indexLatencyMs} ms.`
    );
    notify(`100 Dragonfly Architects recalibrated (${updated.checksum}).`);
  }, [daemonBus, notify, swarm]);

  // Google Drive Auth & Sync Flows (with mandatory user confirmation before updates or deletes)
  const handleGoogleSignIn = useCallback(async () => {
    try {
      const res = await googleSignIn();
      setIsSignedIn(true);
      setUserEmail(res.user.email || res.user.displayName || 'Google User');
      setDriveStatus('Signed in. Ready to load or sync JSON library.');
      daemonBus.emit('drive:sync', 'GoogleDrive', 'Authenticated with Google Drive.');
    } catch (err) {
      setDriveStatus(err instanceof Error ? err.message : 'Google sign-in cancelled or failed.');
    }
  }, [daemonBus]);

  const handleGoogleLogout = useCallback(async () => {
    await logout();
    setIsSignedIn(false);
    setUserEmail(null);
    setDriveStatus('Signed out.');
  }, []);

  const handleLoadFromDrive = useCallback(async () => {
    if (!getAccessToken()) {
      setDriveStatus('Please sign in with Google first.');
      return;
    }
    setDriveBusy(true);
    setDriveStatus('Searching Google Drive for monolith_studio_library.json...');
    try {
      const files = await findStudioLibraryFiles();
      if (files.length === 0) {
        setDriveStatus('No library file found in Google Drive yet. Use "Sync to Drive" to create it.');
        return;
      }
      const target = files[0];
      const remote = await readStudioLibraryFromDrive(target.id);
      const hydrated = swarm.hydrateFromDrive(remote, target.id);
      setLibrary({ ...hydrated });
      if (hydrated.activePresetId) {
        const active = swarm.getPresetFast(hydrated.activePresetId);
        if (active) {
          setParams(mergeWithDefaults(active.params));
          setCables(active.cables.map((c) => ({ ...c })));
        }
      }
      setDriveStatus(`Loaded ${target.name} from Google Drive (${hydrated.presets.length} presets).`);
      daemonBus.emit('drive:sync', 'GoogleDrive', `Hydrated JSON library from Drive (${target.id}).`);
      notify('Loaded JSON library from Google Drive.');
    } catch (err) {
      setDriveStatus(err instanceof Error ? err.message : 'Failed to load from Google Drive.');
    } finally {
      setDriveBusy(false);
    }
  }, [daemonBus, notify, swarm]);

  const executeDriveSync = useCallback(async () => {
    setDriveBusy(true);
    setDriveStatus('Syncing JSON library to Google Drive...');
    try {
      const existing = await findStudioLibraryFiles();
      const currentLib = swarm.getLibrary();
      if (existing.length > 0) {
        const updated = await updateStudioLibraryInDrive(existing[0].id, currentLib);
        const nextLib = swarm.markDriveSynced(updated.id);
        setLibrary({ ...nextLib });
        setDriveStatus(`Updated ${updated.name} in Google Drive.`);
        daemonBus.emit('drive:sync', 'GoogleDrive', `Updated ${updated.name} on Google Drive.`);
      } else {
        const created = await createStudioLibraryInDrive(currentLib);
        const nextLib = swarm.markDriveSynced(created.id);
        setLibrary({ ...nextLib });
        setDriveStatus(`Created ${created.name} in Google Drive.`);
        daemonBus.emit('drive:sync', 'GoogleDrive', `Created ${created.name} on Google Drive.`);
      }
      notify('JSON Library synced to Google Drive.');
    } catch (err) {
      setDriveStatus(err instanceof Error ? err.message : 'Google Drive sync failed.');
    } finally {
      setDriveBusy(false);
    }
  }, [daemonBus, notify, swarm]);

  const handleSyncToDrive = useCallback(async () => {
    if (!getAccessToken()) {
      setDriveStatus('Please sign in with Google first.');
      return;
    }
    setDriveBusy(true);
    try {
      const existing = await findStudioLibraryFiles();
      setDriveBusy(false);
      if (existing.length > 0) {
        setConfirmModal({
          open: true,
          title: 'Update Google Drive Library File?',
          description: `This will overwrite "${existing[0].name}" in your Google Drive with your current ${library.presets.length} Dragonfly JSON Library presets and checksum ${library.checksum}.`,
          confirmLabel: 'Confirm Update',
          action: executeDriveSync,
        });
      } else {
        await executeDriveSync();
      }
    } catch (err) {
      setDriveBusy(false);
      setDriveStatus(err instanceof Error ? err.message : 'Could not inspect Google Drive files.');
    }
  }, [executeDriveSync, library.checksum, library.presets.length]);

  const handleDeleteFromDrive = useCallback(() => {
    const fileId = library.driveSyncMeta.fileId;
    if (!fileId || !getAccessToken()) return;
    setConfirmModal({
      open: true,
      title: 'Delete Library File from Google Drive?',
      description: `This will permanently delete "${library.driveSyncMeta.fileName}" from your Google Drive. Your local studio session presets will remain intact.`,
      confirmLabel: 'Delete File',
      action: async () => {
        setDriveBusy(true);
        try {
          await deleteStudioLibraryInDrive(fileId);
          const lib = swarm.getLibrary();
          lib.driveSyncMeta = {
            fileId: null,
            fileName: lib.libraryName,
            lastSyncedAt: null,
          };
          setLibrary({ ...lib });
          setDriveStatus('Deleted library file from Google Drive.');
          daemonBus.emit('drive:sync', 'GoogleDrive', 'Deleted library file from Google Drive.');
          notify('Removed JSON library file from Google Drive.');
        } catch (err) {
          setDriveStatus(err instanceof Error ? err.message : 'Failed to delete Drive file.');
        } finally {
          setDriveBusy(false);
        }
      },
    });
  }, [daemonBus, library.driveSyncMeta.fileId, library.driveSyncMeta.fileName, notify, swarm]);

  const handleUndoAiPass = useCallback(() => {
    const snap = aiUndoSnapshotRef.current;
    if (!snap) return;
    setParams(JSON.parse(JSON.stringify(snap.params)));
    setCables(snap.cables.map((c) => ({ ...c })));
    setAutomationEnabled(snap.automationEnabled);
    daemonBus.setAutomationEnabled(snap.automationEnabled);
    setAutoGainGuard(snap.autoGainGuard);
    daemonBus.setAutoGainGuardEnabled(snap.autoGainGuard);
    setXRayWalls(snap.xRayWalls);
    setAbstractRacks(snap.abstractRacks);
    setShowFractal(snap.showFractal);
    aiUndoSnapshotRef.current = null;
    setCanUndoAiPass(false);
    daemonBus.emit('ai:directive', 'AISoundEngineer', 'Reverted studio state to pre-AI snapshot.');
    notify('Reverted to snapshot before last AI Sound Engineer pass.');
  }, [daemonBus, notify]);

  // Chief AI Sound Engineer Handler (sculpts every single element in the system)
  const handleRunAiDirective = useCallback(
    async (directive: string) => {
      setAiLoading(true);
      setAiError(null);
      setAiMessage(null);

      // Save A/B undo snapshot before applying AI calibration
      aiUndoSnapshotRef.current = {
        params: JSON.parse(JSON.stringify(params)),
        cables: cables.map((c) => ({ ...c })),
        automationEnabled,
        autoGainGuard,
        xRayWalls,
        abstractRacks,
        showFractal,
      };

      const historyPayload: AiEngineerHistoryEntry[] = aiPassHistory
        .slice(0, 3)
        .reverse()
        .flatMap((p) => [
          { role: 'user' as const, text: p.prompt },
          { role: 'engineer' as const, text: `${p.presetName}: ${p.summary}` },
        ]);

      try {
        const res = await fetch('/api/ai/sound-engineer', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            directive,
            history: historyPayload,
            currentParams: params,
            cables,
            telemetry: {
              bass: telemetryRef.current.bass,
              mid: telemetryRef.current.mid,
              treble: telemetryRef.current.treble,
              rms: telemetryRef.current.rms,
              peak: telemetryRef.current.peak,
              gapCondensePct: telemetryRef.current.gapCondensePct,
              sonicSegmentCount: telemetryRef.current.sonicSegmentCount,
              silenceAmpDb: telemetryRef.current.silenceAmpDb,
              negLiftDb: telemetryRef.current.negLiftDb,
              stereoCorrelation: telemetryRef.current.stereoCorrelation,
              sslVcaGrDb: telemetryRef.current.sslVcaGrDb,
              peakDensityPct: telemetryRef.current.peakDensityPct,
              crestFactorDb: telemetryRef.current.crestFactorDb,
              distortionAffectedPct: telemetryRef.current.distortionAffectedPct,
            },
            librarySummary: {
              checksum: library.checksum,
              presetCount: library.presets.length,
              architectCount: library.architectCount,
            },
          }),
        });
        const data = (await res.json()) as MainAiDirectiveResponse & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || `AI Sound Engineer failed (${res.status}).`);
        }

        const touched = new Set<string>(Array.isArray(data.appliedElements) ? data.appliedElements : []);
        const validSovUnits: SovereignUnitId[] = [
          'subGen',
          'tapeSat',
          'exciter',
          'transient',
          'vcaComp',
          'reverb',
          'limiter',
          'fft',
          'recorder',
        ];

        setParams((prev) => {
          const next: RackParameters = JSON.parse(JSON.stringify(prev));
          if (typeof data.masterPower === 'boolean') {
            next.masterPower = data.masterPower;
            touched.add('Master Power');
          }
          if (data.player) {
            if (typeof data.player.inputTrim === 'number') next.player.inputTrim = data.player.inputTrim;
            if (typeof data.player.loop === 'boolean') next.player.loop = data.player.loop;
            touched.add('MP3-01 Player');
          }
          if (data.amp) {
            Object.assign(next.amp, data.amp);
            touched.add('AMP-02 Tube');
          }
          if (data.compressor) {
            const c = data.compressor;
            if (typeof c.power === 'boolean') next.compressor.power = c.power;
            if (typeof c.hyperEnabled === 'boolean') next.compressor.hyperEnabled = c.hyperEnabled;
            if (typeof c.threshold === 'number') next.compressor.threshold = c.threshold;
            if (typeof c.ratio === 'number') next.compressor.ratio = c.ratio;
            if (typeof c.attack === 'number') next.compressor.attack = c.attack;
            if (typeof c.release === 'number') next.compressor.release = c.release;
            if (typeof c.makeupGain === 'number') next.compressor.makeupGain = c.makeupGain;
            if (c.preset === 'bass' || c.preset === 'vocal' || c.preset === 'quiet') {
              next.compressor.preset = c.preset;
            }
            if (typeof c.beatSensitivity === 'number') next.compressor.beatSensitivity = c.beatSensitivity;
            if (typeof c.autoBeatShockwaves === 'boolean') {
              next.compressor.autoBeatShockwaves = c.autoBeatShockwaves;
            }
            if (typeof c.gapCondense === 'number') {
              next.compressor.s1Condense = c.gapCondense;
              next.compressor.s2Condense = c.gapCondense;
              next.compressor.s3Condense = c.gapCondense;
            }
            if (typeof c.waveRound === 'number') {
              next.compressor.s1Round = c.waveRound;
              next.compressor.s2Round = c.waveRound;
              next.compressor.s3Round = c.waveRound;
              next.compressor.s4SpliceRound = c.waveRound;
            }
            if (typeof c.silenceFloor === 'number') {
              next.compressor.s1Floor = c.silenceFloor;
              next.compressor.s2Floor = c.silenceFloor;
              next.compressor.s3Floor = c.silenceFloor;
            }
            if (typeof c.dynamicDensity === 'number') next.compressor.s4Density = c.dynamicDensity;
            if (typeof c.waveFreqHz === 'number') next.compressor.s4WaveHz = c.waveFreqHz;
            // Explicit per-bank Hyper-Gap matrix overrides if provided
            const matrixKeys = [
              's1Floor',
              's1Condense',
              's1Round',
              's2Floor',
              's2Condense',
              's2Round',
              's3Floor',
              's3Condense',
              's3Round',
              's4Density',
              's4WaveHz',
              's4SpliceRound',
            ] as const;
            for (const mk of matrixKeys) {
              const mv = c[mk];
              if (typeof mv === 'number') next.compressor[mk] = mv;
            }
            touched.add('CMP-03 Hyper-Gap');
          }
          if (data.eq) {
            Object.assign(next.eq, data.eq);
            touched.add('EQ-04 Mastering');
          }
          if (data.exporter) {
            if (
              data.exporter.format === '128k_8khz_16bit' ||
              data.exporter.format === '128k_16khz_8bit' ||
              data.exporter.format === 'studio_44k_16bit' ||
              data.exporter.format === 'studio_192k_24bit'
            ) {
              next.exporter.format = data.exporter.format;
            }
            if (typeof data.exporter.normalize === 'boolean') {
              next.exporter.normalize = data.exporter.normalize;
            }
            if (typeof data.exporter.dither === 'boolean') {
              next.exporter.dither = data.exporter.dither;
            }
            if (typeof data.exporter.masterVolume === 'number') {
              next.exporter.masterVolume = data.exporter.masterVolume;
            }
            touched.add('EXP-05 Master Bus');
          }
          if (data.phaseNull) {
            Object.assign(next.phaseNull, data.phaseNull);
            touched.add('INV-06 Phase Null');
          }
          if (data.acousticSpace) {
            if (typeof data.acousticSpace.power === 'boolean') {
              next.acousticSpace.power = data.acousticSpace.power;
            }
            if (typeof data.acousticSpace.roomWidth === 'number') {
              next.acousticSpace.roomWidth = data.acousticSpace.roomWidth;
            }
            for (const bk of ['low', 'lowMid', 'highMid', 'high'] as const) {
              if (data.acousticSpace[bk]) {
                Object.assign(next.acousticSpace[bk], data.acousticSpace[bk]);
              }
            }
            touched.add('SPC-07 4-Band Space');
          }
          if (data.revAmp) {
            Object.assign(next.revAmp, data.revAmp);
            touched.add('REV-08 Silence Amp');
          }
          if (data.negMaster) {
            Object.assign(next.negMaster, data.negMaster);
            touched.add('NCL-09 Neg Master');
          }
          if (data.zeroDbBus) {
            Object.assign(next.zeroDbBus, data.zeroDbBus);
            touched.add('ZDB-10 True-0dB');
          }
          if (data.tapeSat) {
            Object.assign(next.tapeSat, data.tapeSat);
            touched.add('TAP-11 Analog Tape');
          }
          if (data.luxuryVerb) {
            Object.assign(next.luxuryVerb, data.luxuryVerb);
            touched.add('LUX-12 Luxury Hall');
          }
          if (data.harmonicExciter) {
            Object.assign(next.harmonicExciter, data.harmonicExciter);
            touched.add('EXC-13 Exciter');
          }
          if (data.stereoImager) {
            Object.assign(next.stereoImager, data.stereoImager);
            touched.add('IMG-14 M/S Imager');
          }
          if (data.luxuryMaster) {
            Object.assign(next.luxuryMaster, data.luxuryMaster);
            touched.add('FIN-15 Champagne');
          }
          if (data.dacStereoscope) {
            Object.assign(next.dacStereoscope, data.dacStereoscope);
            touched.add('DAC-16 Stereoscope');
          }
          if (data.peakDensity) {
            Object.assign(next.peakDensity, data.peakDensity);
            touched.add('PKD-17 Peak Density');
          }
          if (data.distortionMatrix) {
            Object.assign(next.distortionMatrix, data.distortionMatrix);
            touched.add('DST-18 Distortion Matrix');
          }
          if (data.autoGuard) {
            Object.assign(next.autoGuard, data.autoGuard);
            touched.add('AGD-19 Auto-Guard');
          }
          if (data.sovereignChain) {
            const sc = data.sovereignChain;
            if (Array.isArray(sc.order)) {
              const filtered = sc.order.filter((u): u is SovereignUnitId =>
                validSovUnits.includes(u as SovereignUnitId)
              );
              const missing = validSovUnits.filter((u) => !filtered.includes(u));
              const deduped = Array.from(new Set([...filtered, ...missing]));
              if (deduped.length === validSovUnits.length) {
                next.sovereignChain.order = deduped;
              }
            }
            if (sc.bypass) {
              for (const u of validSovUnits) {
                if (typeof sc.bypass[u] === 'boolean') {
                  next.sovereignChain.bypass[u] = Boolean(sc.bypass[u]);
                }
              }
            }
            if (sc.subGen) Object.assign(next.sovereignChain.subGen, sc.subGen);
            if (sc.transient) Object.assign(next.sovereignChain.transient, sc.transient);
            if (sc.vcaComp) Object.assign(next.sovereignChain.vcaComp, sc.vcaComp);
            if (sc.limiter) Object.assign(next.sovereignChain.limiter, sc.limiter);
            touched.add('Sovereign DnD & Bus VCA');
          }
          if (data.sslConsole) {
            const sc = data.sslConsole;
            if (typeof sc.power === 'boolean') next.sslConsole.power = sc.power;
            if (typeof sc.masterFader === 'number') next.sslConsole.masterFader = sc.masterFader;
            if (typeof sc.dim === 'boolean') next.sslConsole.dim = sc.dim;
            if (typeof sc.mono === 'boolean') next.sslConsole.mono = sc.mono;
            if (sc.channels) {
              for (const ck of ['cab1', 'cab2', 'cab3', 'cab4'] as const) {
                if (sc.channels[ck]) {
                  Object.assign(next.sslConsole.channels[ck], sc.channels[ck]);
                }
              }
            }
            touched.add('Center SSL Console');
          }
          if (data.lighting) {
            Object.assign(next.lighting, data.lighting);
            touched.add('Studio Lighting');
          }
          return next;
        });

        if (data.daemonAutomation) {
          if (typeof data.daemonAutomation.automationEnabled === 'boolean') {
            setAutomationEnabled(data.daemonAutomation.automationEnabled);
            daemonBus.setAutomationEnabled(data.daemonAutomation.automationEnabled);
          }
          if (typeof data.daemonAutomation.autoGainGuard === 'boolean') {
            setAutoGainGuard(data.daemonAutomation.autoGainGuard);
            daemonBus.setAutoGainGuardEnabled(data.daemonAutomation.autoGainGuard);
          }
          touched.add('120 Event Daemons');
        }

        if (data.studioView) {
          if (typeof data.studioView.xRayWalls === 'boolean') setXRayWalls(data.studioView.xRayWalls);
          if (typeof data.studioView.abstractRacks === 'boolean') {
            setAbstractRacks(data.studioView.abstractRacks);
          }
          if (typeof data.studioView.showFractal === 'boolean') {
            setShowFractal(data.studioView.showFractal);
          }
          touched.add('AIM Studio View');
        }

        if (Array.isArray(data.cables) && data.cables.length > 0) {
          const validOut = new Set([
            'player_out',
            'amp_out',
            'cmp_out',
            'eq_out',
            'null_out',
            'spc_out',
            'rev_out',
            'ncl_out',
            'zdb_out',
            'tap_out',
            'lux_out',
            'exc_out',
            'img_out',
            'fin_out',
            'dac_out',
            'pkd_out',
            'dst_out',
            'agd_out',
          ]);
          const validIn = new Set([
            'amp_in',
            'cmp_in',
            'eq_in',
            'exp_in',
            'null_in',
            'spc_in',
            'rev_in',
            'ncl_in',
            'zdb_in',
            'tap_in',
            'lux_in',
            'exc_in',
            'img_in',
            'fin_in',
            'dac_in',
            'pkd_in',
            'dst_in',
            'agd_in',
          ]);
          const tones: PatchCable['tone'][] = [
            'amber',
            'crimson',
            'cobalt',
            'cyan',
            'violet',
            'emerald',
            'magenta',
            'gold',
            'champagne',
            'copper',
            'platinum',
          ];
          const usedInputs = new Set<string>();
          const nextCables: PatchCable[] = data.cables
            .filter((c) => {
              if (!validOut.has(c.from) || !validIn.has(c.to)) return false;
              if (usedInputs.has(c.to)) return false;
              usedInputs.add(c.to);
              return true;
            })
            .map((c, idx) => ({
              id: `ai-c-${Date.now()}-${idx}`,
              from: c.from,
              to: c.to,
              tone: tones[idx % tones.length],
            }));
          if (nextCables.length > 0 && !audioEngine.wouldCreateCycle(nextCables)) {
            setCables(nextCables);
            touched.add(`Patchbay (${nextCables.length} cables)`);
          }
        }

        const elementsList = Array.from(touched);
        const passRecord: AiEngineerPassRecord = {
          id: `pass-${Date.now()}`,
          prompt: directive,
          presetName: data.presetName,
          summary: data.summary,
          signalChainRationale: data.signalChainRationale,
          appliedElements: elementsList,
          timestamp: Date.now(),
        };
        setAiPassHistory((prev) => [passRecord, ...prev].slice(0, 12));
        setCanUndoAiPass(true);
        setAiMessage(`${data.presetName}: ${data.summary}`);
        daemonBus.emit(
          'ai:directive',
          'AISoundEngineer',
          `Engineered "${data.presetName}" across ${elementsList.length} studio elements.`
        );
        notify(`AI Sound Engineer applied "${data.presetName}" (${elementsList.length} systems).`);
      } catch (err) {
        aiUndoSnapshotRef.current = null;
        setAiError(err instanceof Error ? err.message : 'AI Sound Engineer request failed.');
      } finally {
        setAiLoading(false);
      }
    },
    [
      abstractRacks,
      aiPassHistory,
      audioEngine,
      autoGainGuard,
      automationEnabled,
      cables,
      daemonBus,
      library.architectCount,
      library.checksum,
      library.presets.length,
      notify,
      params,
      showFractal,
      xRayWalls,
    ]
  );

  const daemonStats = daemonBus.getStats();

  const focusedCabinetMeta =
    focusedRackIndex !== null ? CABINETS_META[focusedRackIndex] ?? CABINETS_META[0] : null;

  const handleStepFocusedRack = useCallback(
    (dir: -1 | 1) => {
      setFocusedRackIndex((prev) => {
        const cur = prev ?? 0;
        const next = (cur + dir + CABINETS_META.length) % CABINETS_META.length;
        daemonBus.emit('rack:whole_fit', CABINETS_META[next].label, `Stepped whole-rack inspection to ${CABINETS_META[next].label}.`);
        return next;
      });
    },
    [daemonBus]
  );

  const handleSelectSide = useCallback(
    (side: StudioSide) => {
      setFocusedRackIndex(null);
      setFocusedModuleId(null);
      setIsBackView(false);
      setInBooth(false);
      if (seatMode === 'couch') {
        setSeatMode('seated');
      }
      setActiveSide(side);
      setSideChangeNonce((n) => n + 1);
      daemonBus.emit('chair:side_switch', 'Cockpit', `Swiveled AIM Studio view to ${side} wing.`);
    },
    [daemonBus, seatMode]
  );

  const handleToggleSeatMode = useCallback(() => {
    setFocusedRackIndex(null);
    setFocusedModuleId(null);
    setInBooth(false);
    const next: SeatMode = seatMode === 'seated' ? 'fps' : 'seated';
    setSeatMode(next);
    if (next === 'seated') {
      setSideChangeNonce((n) => n + 1);
    }
    daemonBus.emit(
      'chair:side_switch',
      'AIMChair',
      next === 'seated' ? 'Seated in AIM Camo Racing Chair cockpit.' : 'Stood up to free-walk FPS studio mode.'
    );
    notify(next === 'seated' ? 'Seated in AIM Chair · Top-down SSL view active.' : 'Free-Walk FPS Mode active.');
  }, [daemonBus, notify, seatMode]);

  const handleToggleCouchMode = useCallback(() => {
    setFocusedRackIndex(null);
    setFocusedModuleId(null);
    setIsBackView(false);
    setInBooth(false);
    const next: SeatMode = seatMode === 'couch' ? 'fps' : 'couch';
    setSeatMode(next);
    if (next === 'couch') {
      setCouchFocusNonce((n) => n + 1);
    }
    daemonBus.emit(
      'chair:side_switch',
      'StudioCouch',
      next === 'couch' ? 'Seated on AIM Lounge Couch overlooking the studio.' : 'Stood up from Lounge Couch to FPS mode.'
    );
    notify(
      next === 'couch'
        ? 'Lounge Couch Mode · Watch Studio, Spectral Core, or Toronto Skyline.'
        : 'Free-Walk FPS Mode active.'
    );
  }, [daemonBus, notify, seatMode]);

  const handleSelectCouchFocus = useCallback(
    (target: CouchFocusTarget) => {
      setFocusedRackIndex(null);
      setFocusedModuleId(null);
      setIsBackView(false);
      setInBooth(false);
      setSeatMode('couch');
      setCouchFocusTarget(target);
      setCouchFocusNonce((n) => n + 1);
      const label =
        target === 'spectral'
          ? 'Spectral Core'
          : target === 'skyline'
          ? 'Toronto 51st-Fl Skyline'
          : 'Main Studio';
      daemonBus.emit('chair:side_switch', 'StudioCouch', `Couch gaze locked to ${label}.`);
    },
    [daemonBus]
  );

  const handleSpinChair = useCallback(() => {
    setSpinNonce((n) => n + 1);
    daemonBus.emit('chair:bump_spin', 'AIMChair', 'Applied rotational impulse to AIM Camo Chair.');
  }, [daemonBus]);

  const handleToggleBooth = useCallback(() => {
    setFocusedRackIndex(null);
    setFocusedModuleId(null);
    setIsBackView(false);
    setSeatMode('fps');
    setInBooth((prev) => {
      const next = !prev;
      setBoothTriggerNonce((n) => n + 1);
      daemonBus.emit(
        'fps:move_look',
        'IsoBooth',
        next ? 'Entered glass-walled recording booth.' : 'Stepped out of recording booth.'
      );
      notify(
        next
          ? 'Inside Glass Recording Booth · Tap Mic or Rec Booth to record.'
          : 'Stepped back into AIM Control Room.'
      );
      return next;
    });
  }, [daemonBus, notify]);

  const handleBoothPresenceChange = useCallback(
    (inside: boolean) => {
      setInBooth(inside);
      if (inside) {
        daemonBus.emit('fps:move_look', 'IsoBooth', 'Walked inside glass recording booth.');
        notify('Entered Glass Recording Booth · Tap Rec Booth to capture vocals.');
      }
    },
    [daemonBus, notify]
  );

  const handleBoothRecordTake = useCallback(async () => {
    try {
      const curStatus = audioEngine.getSourceStatus();
      if (!curStatus.isMicActive) {
        await audioEngine.toggleMic();
      }
      const res = await audioEngine.toggleBusRecording();
      refreshSourceStatus();
      if (res.recording) {
        daemonBus.emit('rack:switch_toggle', 'IsoBooth', 'ON AIR · Recording Booth live mic take.');
        notify('ON AIR: Recording Booth microphone to Master Bus...');
      } else {
        daemonBus.emit('export:wav', 'IsoBooth', `Captured ${res.capturedSec}s vocal booth take.`);
        notify(`Captured ${res.capturedSec}s booth take — tap Play Take or 24b/192k Take to export.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Microphone permission required for booth recording.');
    }
  }, [audioEngine, daemonBus, notify, refreshSourceStatus]);

  const handleTogglePlayRecordedTake = useCallback(async () => {
    try {
      const playing = await audioEngine.togglePlayRecordedClip();
      refreshSourceStatus();
      notify(playing ? 'Playing back captured Booth Take...' : 'Paused Booth Take playback.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to play recorded booth take.');
    }
  }, [audioEngine, notify, refreshSourceStatus]);

  const handleExportRecordedTake = useCallback(() => {
    void handleExportWav('studio_192k_24bit', true);
  }, [handleExportWav]);

  const handleSslZoom = useCallback(() => {
    setFocusedRackIndex(null);
    setFocusedModuleId(null);
    setIsBackView(false);
    setInBooth(false);
    setSeatMode('fps');
    setActiveSide('center');
    setCameraPreset('ssl_zoom');
    setCameraPresetNonce((n) => n + 1);
    notify('SSL 9000 Close-Up View');
  }, [notify]);

  const handleTopView = useCallback(() => {
    setFocusedRackIndex(null);
    setFocusedModuleId(null);
    setIsBackView(false);
    setInBooth(false);
    setSeatMode('fps');
    setCameraPreset('top_angle');
    setCameraPresetNonce((n) => n + 1);
    notify('Architectural Top-Down Studio View (ceiling hidden)');
  }, [notify]);

  const handleFocusRack = useCallback(
    (cabIdx: number | null, moduleId?: RackModuleId | null) => {
      setFocusedRackIndex(cabIdx);
      setFocusedModuleId(moduleId ?? null);
      if (cabIdx !== null) {
        setIsBackView(false);
        setInBooth(false);
        const meta = CABINETS_META[cabIdx];
        if (meta) {
          daemonBus.emit('rack:whole_fit', meta.label, `Framed ${meta.label} in full-cabinet view.`);
        }
      }
    },
    [daemonBus]
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0d0e12] text-zinc-100 select-none [&_input]:select-text [&_textarea]:select-text">
      {/* Shared Hidden Multi-File MP3 / Audio File Picker */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".mp3,.wav,.ogg,.m4a,.aac,.flac,.webm,audio/mpeg,audio/mp3,audio/*"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleUploadFiles(e.target.files);
          }
          e.currentTarget.value = '';
        }}
      />

      {/* Top Bar (3-zone contract) */}
      <header className="fixed top-0 left-0 right-0 z-30 h-12 px-4 sm:px-5 flex items-center justify-between gap-4 bg-[#101217]/95 border-b border-zinc-800/90">
        {/* Zone 1: Brand Title */}
        <span className="text-sm font-bold tracking-wider text-zinc-100 font-cinzel whitespace-nowrap shrink-0">
          AIM Studio
        </span>

        {/* Zone 2: Camera View & Studio Navigation */}
        <nav className="hidden md:flex items-center gap-4 lg:gap-5 text-xs font-medium text-zinc-400 overflow-x-auto">
          <button
            type="button"
            onClick={() => {
              setFocusedRackIndex(null);
              setFocusedModuleId(null);
              setIsBackView(false);
              setActiveSide('right');
              setCameraPreset('front');
              setCameraPresetNonce((n) => n + 1);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              cameraPreset === 'front' && focusedRackIndex === null
                ? 'text-amber-400 underline underline-offset-4'
                : ''
            }`}
          >
            Front Racks
          </button>
          <button
            type="button"
            onClick={() => {
              setFocusedRackIndex(null);
              setFocusedModuleId(null);
              handleToggleBackView();
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              cameraPreset === 'rear' || isBackView
                ? 'text-cyan-400 underline underline-offset-4'
                : ''
            }`}
          >
            Rear Cables [Tab]
          </button>
          <button
            type="button"
            onClick={() => {
              setFocusedRackIndex(null);
              setFocusedModuleId(null);
              setIsBackView(false);
              setActiveSide('center');
              setCameraPreset('screen_overview');
              setCameraPresetNonce((n) => n + 1);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              cameraPreset === 'screen_overview' && focusedRackIndex === null
                ? 'text-amber-400 underline underline-offset-4'
                : ''
            }`}
          >
            Desk Screens
          </button>
          <button
            type="button"
            onClick={handleSslZoom}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              cameraPreset === 'ssl_zoom' && focusedRackIndex === null
                ? 'text-cyan-400 underline underline-offset-4'
                : ''
            }`}
          >
            SSL Zoom
          </button>
          <button
            type="button"
            onClick={handleTopView}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              cameraPreset === 'top_angle' && focusedRackIndex === null
                ? 'text-amber-400 underline underline-offset-4'
                : ''
            }`}
          >
            Top View
          </button>
          <button
            type="button"
            onClick={() => setLargeScreenOpen(true)}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              largeScreenOpen ? 'text-cyan-400 underline underline-offset-4' : ''
            }`}
          >
            EQ &amp; Spectrum
          </button>
          <button
            type="button"
            onClick={() => setPeakScreenOpen(true)}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              peakScreenOpen ? 'text-cyan-400 underline underline-offset-4' : ''
            }`}
          >
            Peak Density
          </button>
          <button
            type="button"
            onClick={() => setDistortionMatrixOpen(true)}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              distortionMatrixOpen ? 'text-rose-400 underline underline-offset-4' : ''
            }`}
          >
            Distortion Matrix
          </button>
          <button
            type="button"
            onClick={() => {
              setXRayWalls((v) => !v);
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              xRayWalls ? 'text-cyan-400 underline underline-offset-4' : ''
            }`}
          >
            X-Ray Walls
          </button>
          <button
            type="button"
            onClick={handleToggleBooth}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              inBooth ? 'text-emerald-400 underline underline-offset-4' : ''
            }`}
          >
            {inBooth ? 'Exit Booth' : 'Rec Booth'}
          </button>
          <button
            type="button"
            onClick={handleToggleCouchMode}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              seatMode === 'couch' ? 'text-cyan-400 underline underline-offset-4' : ''
            }`}
          >
            {seatMode === 'couch' ? 'Stand Up' : 'Couch'}
          </button>
          <button
            type="button"
            onClick={() => setAutoRotate((r) => !r)}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              autoRotate ? 'text-amber-400 underline underline-offset-4' : ''
            }`}
          >
            {autoRotate ? 'Stop Spin' : 'Auto Spin'}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            className="px-3.5 py-1.5 text-xs font-semibold bg-amber-500 text-zinc-950 hover:bg-amber-400 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {drawerOpen ? 'Close Systems' : 'AI & Systems'}
          </button>
        </div>
      </header>

      {/* Isolated 3D Honeycomb Studio Viewport */}
      <main className="w-full h-full pt-12">
        <StudioRack3D
          params={params}
          cables={cables}
          telemetryRef={telemetryRef}
          cameraPreset={cameraPreset}
          cameraPresetNonce={cameraPresetNonce}
          focusedModuleId={focusedModuleId}
          focusedRackIndex={focusedRackIndex}
          fpsInputRef={fpsInputRef}
          seatMode={seatMode}
          activeSide={activeSide}
          sideChangeNonce={sideChangeNonce}
          spinNonce={spinNonce}
          autoRotate={autoRotate}
          xRayWalls={xRayWalls}
          abstractRacks={abstractRacks}
          showFractal={showFractal}
          showCables3D={showCables3D}
          pendingJack={pendingJack}
          sourceStatus={sourceStatus}
          playbackProgress={playbackProgress}
          audioEngine={audioEngine}
          inBooth={inBooth}
          boothTriggerNonce={boothTriggerNonce}
          couchFocusTarget={couchFocusTarget}
          couchFocusNonce={couchFocusNonce}
          onSelectModule={(modId) => {
            setFocusedModuleId(modId);
            if (modId) setIsBackView(false);
          }}
          onSelectRack={handleFocusRack}
          onChairClick={handleToggleSeatMode}
          onCouchClick={handleToggleCouchMode}
          onChairBumpSpin={(speed) => {
            if (speed > 2.2) {
              daemonBus.emit('chair:bump_spin', 'AIMChair', `Chair spun (${speed.toFixed(1)} rad/s).`);
            }
          }}
          onSelectSide={handleSelectSide}
          onUpdateParam={handleUpdateParam}
          onUpdateSslParam={handleUpdateSslParam}
          onSelectControl={setSelectedControl}
          onJackClick={handleJackClick}
          onConnectCable={handleConnectCable}
          onRemoveCable={handleRemoveCable}
          onTransportAction={handleTransportAction}
          onOpenLargeScreen={() => setLargeScreenOpen(true)}
          onOpenFlowScreen={() =>
            setRequestedDockTab((prev) => ({ tab: 'scope', nonce: (prev?.nonce ?? 0) + 1 }))
          }
          onOpenPeakScreen={() => setPeakScreenOpen(true)}
          onToggleBoothRequest={handleToggleBooth}
          onBoothPresenceChange={handleBoothPresenceChange}
          onBoothMicAction={handleBoothRecordTake}
        />
      </main>

      {/* Dual Virtual Thumbsticks + 3-Side Cockpit / Booth Bar */}
      <MobileFpsControls
        fpsInputRef={fpsInputRef}
        seatMode={seatMode}
        activeSide={activeSide}
        couchFocusTarget={couchFocusTarget}
        lighting={params.lighting}
        inBooth={inBooth}
        isMicActive={sourceStatus.isMicActive}
        isMicMuted={Boolean(sourceStatus.isMicMuted)}
        isRecording={Boolean(sourceStatus.isRecordingBus || sourceStatus.isRecordingWebm)}
        busElapsedSec={sourceStatus.busElapsedSec}
        hasRecordedClip={sourceStatus.hasRecordedClip}
        recordedClipSec={sourceStatus.recordedClipSec}
        isPlayingRecordedClip={sourceStatus.isPlayingRecordedClip}
        isExporting={isExporting}
        activeCameraPreset={cameraPreset}
        chairSpinSpeed={0}
        visible={
          !drawerOpen &&
          !largeScreenOpen &&
          !peakScreenOpen &&
          !distortionMatrixOpen &&
          !confirmModal.open &&
          focusedRackIndex === null
        }
        onToggleSeatMode={handleToggleSeatMode}
        onToggleCouchMode={handleToggleCouchMode}
        onSelectCouchFocus={handleSelectCouchFocus}
        onSelectSide={handleSelectSide}
        onUpdateLighting={handleUpdateLighting}
        onApplyLightingPreset={handleApplyLightingPreset}
        onSpinChair={handleSpinChair}
        onToggleBooth={handleToggleBooth}
        onToggleMic={handleToggleMic}
        onToggleMicMute={handleToggleMicMute}
        onToggleRecord={handleBoothRecordTake}
        onTogglePlayRecordedClip={handleTogglePlayRecordedTake}
        onExportRecordedTake={handleExportRecordedTake}
        onSslZoom={handleSslZoom}
        onTopView={handleTopView}
        onWalkLookEngage={() => {
          daemonBus.emit('fps:move_look', 'FPSRig', 'Mobile thumbstick camera control active.');
        }}
      />

      {/* Slim Single-Row Whole-Rack Inspection HUD (kept compact at top edge so DAC-16..AGD-19 stay 100% unobstructed) */}
      {focusedCabinetMeta && (
        <div className="fixed top-[50px] left-1/2 -translate-x-1/2 z-30 max-w-[97vw] h-9 flex items-center gap-1.5 px-2 rounded-lg bg-[#101217]/95 border border-amber-500/60 shadow-xl overflow-x-auto no-scrollbar">
          <span className="px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded whitespace-nowrap shrink-0">
            {focusedCabinetMeta.label.toUpperCase()}
          </span>
          <span className="hidden sm:inline text-[11px] font-mono-tabular text-zinc-300 truncate max-w-[230px]">
            {focusedCabinetMeta.modules}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => handleStepFocusedRack(-1)}
              className="min-h-[28px] px-2 py-0.5 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 rounded whitespace-nowrap shrink-0"
            >
              Prev
            </button>
            <button
              type="button"
              onClick={() => handleStepFocusedRack(1)}
              className="min-h-[28px] px-2 py-0.5 text-[11px] bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 rounded whitespace-nowrap shrink-0"
            >
              Next
            </button>
            <button
              type="button"
              onClick={() => handleFocusRack(null)}
              className="min-h-[28px] px-2.5 py-0.5 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 rounded whitespace-nowrap shrink-0"
            >
              Exit Rack
            </button>
          </div>
        </div>
      )}

      {/* Quiet Hardware Parameter Readout (top-left cleanly below Cockpit / Rack HUD, non-blocking) */}
      <div className="fixed top-[94px] left-3 z-10 pointer-events-none space-y-1.5 max-w-[calc(100vw-24px)]">
        {selectedControl && (
          <div className="px-3 py-1.5 bg-[#14161c]/95 border border-zinc-700 rounded-md text-xs font-mono-tabular text-zinc-200">
            <span>{selectedControl.label}</span>
            <span className="text-zinc-500 mx-1.5">·</span>
            <span className="text-amber-400 font-semibold">{selectedControl.formattedValue}</span>
          </div>
        )}
        {pendingJack && (
          <div className="px-3 py-1.5 bg-amber-500 text-zinc-950 rounded-md text-xs font-mono-tabular font-semibold">
            Patching from {pendingJack} — click a Rear Input jack
          </div>
        )}
        {statusNotice && (
          <div className="px-3 py-1.5 bg-[#14161c]/95 border border-zinc-700 rounded-md text-xs text-zinc-200">
            {statusNotice}
          </div>
        )}
      </div>

      {/* Collapsible Bottom Studio Dock */}
      <StudioDock
        params={params}
        cables={cables}
        telemetryRef={telemetryRef}
        sourceStatus={sourceStatus}
        playbackProgress={playbackProgress}
        tracks={tracks}
        activeTrackId={activeTrackId}
        repeatMode={repeatMode}
        shuffle={shuffle}
        abLoop={abLoop}
        routingTemplates={library.routingTemplates}
        isExporting={isExporting}
        fileLoading={fileLoading}
        fileError={fileError}
        lastExportSummary={lastExportSummary}
        webmSummary={webmSummary}
        isBackView={isBackView}
        xRayWalls={xRayWalls}
        abstractRacks={abstractRacks}
        showFractal={showFractal}
        showCables3D={showCables3D}
        onToggleShowCables3D={() => setShowCables3D((v) => !v)}
        onOpenFilePicker={handleOpenFilePicker}
        onUploadFiles={handleUploadFiles}
        onSelectTrack={handleSelectTrack}
        onRemoveTrack={handleRemoveTrack}
        onNextTrack={handleNextTrack}
        onPrevTrack={handlePrevTrack}
        onSkipBy={handleSkipBy}
        onCycleRepeat={handleCycleRepeat}
        onToggleShuffle={handleToggleShuffle}
        onSetAbPoint={handleSetAbPoint}
        onOpenLargeScreen={() => setLargeScreenOpen(true)}
        onPlayPauseFile={handlePlayPauseFile}
        onStopFile={handleStopFile}
        onSeekFile={handleSeekFile}
        onToggleDrone={handleToggleDrone}
        onToggleTestTone={handleToggleTestTone}
        onToggleMic={handleToggleMic}
        onToggleMicMute={handleToggleMicMute}
        onToggleBusRecord={handleToggleBusRecord}
        onToggleWebmRecord={handleToggleWebmRecord}
        onToggleMasterPower={handleToggleMasterPower}
        onToggleBackView={() => {
          setFocusedRackIndex(null);
          setFocusedModuleId(null);
          handleToggleBackView();
        }}
        onToggleXRayWalls={() => setXRayWalls((v) => !v)}
        onToggleAbstractRacks={() => setAbstractRacks((v) => !v)}
        onToggleFractal={() => setShowFractal((v) => !v)}
        onReorderSovereignChain={handleReorderSovereignChain}
        onToggleSovereignBypass={handleToggleSovereignBypass}
        onUpdateSovereignParam={handleUpdateSovereignParam}
        onUpdateParam={handleUpdateParam}
        onUpdateSslParam={handleUpdateSslParam}
        onSelectSide={handleSelectSide}
        onFocusRack={(cabIdx) => handleFocusRack(cabIdx)}
        activeSide={activeSide}
        focusedRackIndex={focusedRackIndex}
        requestedTab={requestedDockTab}
        onApplySensitivityPreset={handleApplySensitivityPreset}
        onApplyRoutingTemplate={(tplCables) => {
          setCables(tplCables.map((c) => ({ ...c })));
          daemonBus.emit(
            'cable:patch',
            'Patchbay',
            `Applied routing template (${tplCables.length} cables).`
          );
          notify(`Applied ${tplCables.length}-cable routing template.`);
        }}
        onConnectCable={handleConnectCable}
        onRemoveCable={handleRemoveCable}
        onExportWav={handleExportWav}
        aiLoading={aiLoading}
        aiMessage={aiMessage}
        aiError={aiError}
        aiPassHistory={aiPassHistory}
        canUndoAiPass={canUndoAiPass}
        onRunAiDirective={handleRunAiDirective}
        onUndoAiPass={handleUndoAiPass}
        onSaveCurrentAsPreset={handleSaveCurrentAsPreset}
        audioEngine={audioEngine}
        onOpenPeakScreen={() => setPeakScreenOpen(true)}
        onOpenDistortionMatrix={() => setDistortionMatrixOpen(true)}
        onUpdateLighting={handleUpdateLighting}
        onApplyLightingPreset={handleApplyLightingPreset}
        onFocusModule={(modId) => {
          const cabIdx = modId === 'player' || modId === 'amp' || modId === 'compressor' || modId === 'eq' || modId === 'exporter'
            ? 0
            : modId === 'phaseNull' || modId === 'acousticSpace' || modId === 'revAmp' || modId === 'negMaster' || modId === 'zeroDbBus'
            ? 1
            : modId === 'tapeSat' || modId === 'luxuryVerb' || modId === 'harmonicExciter' || modId === 'stereoImager' || modId === 'luxuryMaster'
            ? 2
            : 3;
          handleFocusRack(cabIdx, modId);
        }}
      />

      {/* Interactive Large Master Display Screen (Parametric EQ, Spectrum Analyzer & Live Wave Soundbar) */}
      <MasterDisplayScreen
        open={largeScreenOpen}
        onClose={() => setLargeScreenOpen(false)}
        audioEngine={audioEngine}
        params={params}
        telemetryRef={telemetryRef}
        tracks={tracks}
        activeTrackId={activeTrackId}
        sourceStatus={sourceStatus}
        playbackProgress={playbackProgress}
        abLoop={abLoop}
        onUpdateParam={handleUpdateParam}
        onOpenFilePicker={handleOpenFilePicker}
        onSelectTrack={handleSelectTrack}
        onPlayPauseFile={handlePlayPauseFile}
        onStopFile={handleStopFile}
        onNextTrack={handleNextTrack}
        onPrevTrack={handlePrevTrack}
        onSkipBy={handleSkipBy}
        onSeekFile={handleSeekFile}
        onSetAbPoint={handleSetAbPoint}
      />

      {/* Peak EQ Density Auto-Gate / Auto-Limiter Screen */}
      <PeakDensityScreen
        open={peakScreenOpen}
        onClose={() => setPeakScreenOpen(false)}
        audioEngine={audioEngine}
        params={params}
        telemetryRef={telemetryRef}
        sourceStatus={sourceStatus}
        onPlayPauseFile={handlePlayPauseFile}
        onUpdateParam={handleUpdateParam}
      />

      {/* Sound Distortion Matrix Audit Modal */}
      <DistortionMatrixModal
        open={distortionMatrixOpen}
        onClose={() => setDistortionMatrixOpen(false)}
        audioEngine={audioEngine}
        params={params}
        onUpdateParam={handleUpdateParam}
      />

      {/* Right Slide-Over Drawer: Main AI + Dragonfly JSON Library + Google Drive + 120 Daemons */}
      <OrchestratorDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        library={library}
        architects={swarm.architects}
        daemons={daemonBus.daemons}
        eventLog={daemonBus.getEventLog()}
        daemonStats={daemonStats}
        automationEnabled={automationEnabled}
        autoGainGuard={autoGainGuard}
        onToggleAutomation={(en) => {
          setAutomationEnabled(en);
          daemonBus.setAutomationEnabled(en);
        }}
        onToggleAutoGainGuard={(en) => {
          setAutoGainGuard(en);
          daemonBus.setAutoGainGuardEnabled(en);
        }}
        onLoadPreset={handleLoadPreset}
        onDeletePreset={handleDeletePreset}
        onSaveCurrentAsPreset={handleSaveCurrentAsPreset}
        onRecalibrateSwarm={handleRecalibrateSwarm}
        onRunAiDirective={handleRunAiDirective}
        aiLoading={aiLoading}
        aiMessage={aiMessage}
        aiError={aiError}
        isSignedIn={isSignedIn}
        userEmail={userEmail}
        driveBusy={driveBusy}
        driveStatus={driveStatus}
        onGoogleSignIn={handleGoogleSignIn}
        onGoogleLogout={handleGoogleLogout}
        onLoadFromDrive={handleLoadFromDrive}
        onSyncToDrive={handleSyncToDrive}
        onDeleteFromDrive={handleDeleteFromDrive}
        narrationSteps={narrationSteps}
        onReplayNarration={handleReplayNarration}
        telemetryRef={telemetryRef}
        cablesCount={cables.length}
        aiPassHistory={aiPassHistory}
        canUndoAiPass={canUndoAiPass}
        onUndoAiPass={handleUndoAiPass}
      />

      {/* Mandatory Google Drive Mutation Confirmation Dialog */}
      <DriveConfirmModal
        open={confirmModal.open}
        title={confirmModal.title}
        description={confirmModal.description}
        confirmLabel={confirmModal.confirmLabel}
        onCancel={() =>
          setConfirmModal((m) => ({ ...m, open: false, action: null }))
        }
        onConfirm={async () => {
          const act = confirmModal.action;
          setConfirmModal((m) => ({ ...m, open: false, action: null }));
          if (act) await act();
        }}
      />
    </div>
  );
}
