export type RackModuleId =
  | 'player'
  | 'amp'
  | 'compressor'
  | 'eq'
  | 'exporter'
  | 'phaseNull'
  | 'acousticSpace'
  | 'revAmp'
  | 'negMaster'
  | 'zeroDbBus'
  | 'tapeSat'
  | 'luxuryVerb'
  | 'harmonicExciter'
  | 'stereoImager'
  | 'luxuryMaster'
  | 'dacStereoscope'
  | 'peakDensity'
  | 'distortionMatrix'
  | 'autoGuard';

export type SslChannelKey = 'cab1' | 'cab2' | 'cab3' | 'cab4';

export interface SslRackChannel {
  enabled: boolean;
  mute: boolean;
  solo: boolean;
  fader: number; // 0.0 .. 1.4 linear output multiplier
  pan: number; // -1.0 .. 1.0
  drive: number; // 0.0 .. 1.0 analog console trim color
}

export interface SslConsoleState {
  power: boolean;
  masterFader: number; // 0.0 .. 1.5
  dim: boolean;
  mono: boolean;
  channels: Record<SslChannelKey, SslRackChannel>;
}

export type StudioSide = 'left' | 'center' | 'right';
export type SeatMode = 'fps' | 'seated' | 'couch';
export type CouchFocusTarget = 'studio' | 'spectral' | 'skyline';

export interface StudioLightingState {
  masterDimmer: number; // 0.08 .. 1.5
  ambientLevel: number; // 0.0 .. 1.5
  accentGlow: number; // 0.0 .. 1.5
  warmth: number; // 0.0 (cool daylight) .. 1.0 (warm tungsten/amber)
  skyMood: number; // 0.0 (deep midnight stars) .. 1.0 (golden sunset dusk)
}

export interface FpsInputState {
  moveX: number; // -1 .. +1 (strafe left/right)
  moveY: number; // -1 .. +1 (forward/backward)
  lookX: number; // -1 .. +1 (yaw rate)
  lookY: number; // -1 .. +1 (pitch rate)
  walkSpeed?: number;
}

export type SovereignUnitId =
  | 'subGen'
  | 'tapeSat'
  | 'exciter'
  | 'transient'
  | 'vcaComp'
  | 'reverb'
  | 'limiter'
  | 'fft'
  | 'recorder';

export interface SovereignChainState {
  order: SovereignUnitId[];
  bypass: Record<SovereignUnitId, boolean>;
  subGen: {
    freqHz: number; // 35 .. 90 Hz
    drive: number; // 0 .. 1
  };
  transient: {
    attackDb: number; // -6 .. +6 dB
    sustainPct: number; // 50 .. 150 %
  };
  vcaComp: {
    threshold: number; // -30 .. 0 dB
    ratio: number; // 2 .. 10
    releaseMs: number; // 50 .. 1000 ms
    makeupGain: number; // 0.5 .. 2.0
  };
  limiter: {
    thresholdDb: number; // -12 .. 0 dB
    ceilingDb: number; // -3 .. 0 dB
  };
}

export type OutputJackId =
  | 'player_out'
  | 'amp_out'
  | 'cmp_out'
  | 'eq_out'
  | 'null_out'
  | 'spc_out'
  | 'rev_out'
  | 'ncl_out'
  | 'zdb_out'
  | 'tap_out'
  | 'lux_out'
  | 'exc_out'
  | 'img_out'
  | 'fin_out'
  | 'dac_out'
  | 'pkd_out'
  | 'dst_out'
  | 'agd_out';

export type InputJackId =
  | 'amp_in'
  | 'cmp_in'
  | 'eq_in'
  | 'exp_in'
  | 'null_in'
  | 'spc_in'
  | 'rev_in'
  | 'ncl_in'
  | 'zdb_in'
  | 'tap_in'
  | 'lux_in'
  | 'exc_in'
  | 'img_in'
  | 'fin_in'
  | 'dac_in'
  | 'pkd_in'
  | 'dst_in'
  | 'agd_in';

export type JackId = OutputJackId | InputJackId;

export type SensitivityPresetKey = 'bass' | 'vocal' | 'quiet';
export type WavExportFormat =
  | '128k_8khz_16bit'
  | '128k_16khz_8bit'
  | 'studio_44k_16bit'
  | 'studio_192k_24bit';

export type CableTone =
  | 'amber'
  | 'crimson'
  | 'cobalt'
  | 'emerald'
  | 'gold'
  | 'cyan'
  | 'violet'
  | 'magenta'
  | 'champagne'
  | 'copper'
  | 'platinum'
  | 'graphite'
  | 'ivory'
  | 'obsidian';

export interface PatchCable {
  id: string;
  from: OutputJackId;
  to: InputJackId;
  tone: CableTone;
}

export interface AcousticBandSpace {
  enabled: boolean;
  solo: boolean;
  pan: number; // -1.0 (left) .. +1.0 (right)
  spaceDepth: number; // 0.0 .. 1.0 (Haas / early reflection room separation)
  negGain: number; // -1.5 .. +1.5 (negative polarity / gain)
}

export interface Mp3TrackEntry {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate: number | null;
  channels: number | null;
  peaks: number[];
  decodingStatus: 'pending' | 'ready' | 'stream_only';
}

export interface AbLoopState {
  aSec: number | null;
  bSec: number | null;
  enabled: boolean;
}

export interface RackParameters {
  player: {
    inputTrim: number; // 0.2 .. 2.0
    loop: boolean;
    sourceMode: 'file' | 'drone' | 'mic';
    playbackRate?: number; // 0.5 .. 1.5
    preservePitch?: boolean;
    muted?: boolean;
  };
  amp: {
    power: boolean;
    drive: number; // 0 .. 1
    bias: number; // -0.5 .. 0.5
    outputGain: number; // 0.2 .. 2.0
    hpfEnabled: boolean;
  };
  compressor: {
    power: boolean;
    hyperEnabled: boolean;
    threshold: number; // -48 .. 0 dB
    ratio: number; // 1 .. 20
    attack: number; // 0.001 .. 0.25 s
    release: number; // 0.04 .. 1.0 s
    makeupGain: number; // 0.5 .. 2.5
    preset: SensitivityPresetKey;
    beatSensitivity: number; // 1.05 .. 2.5
    autoBeatShockwaves: boolean;
    // 4-Bank x 3-Slider Hyper-Compressor Matrix (12 parameters)
    s1Floor: number;
    s1Condense: number;
    s1Round: number;
    s2Floor: number;
    s2Condense: number;
    s2Round: number;
    s3Floor: number;
    s3Condense: number;
    s3Round: number;
    s4Density: number;
    s4WaveHz: number;
    s4SpliceRound: number;
  };
  eq: {
    power: boolean;
    lowGain: number; // -12 .. +12 dB
    lowMidGain: number; // -12 .. +12 dB
    highMidGain: number; // -12 .. +12 dB
    highGain: number; // -12 .. +12 dB
    presenceQ: number; // 0.3 .. 6.0
    // Parametric EQ extensions
    hpfEnabled?: boolean;
    hpfFreq?: number; // 20 .. 250 Hz
    lpfEnabled?: boolean;
    lpfFreq?: number; // 4000 .. 20000 Hz
    lowFreq?: number; // 25 .. 300 Hz
    lowQ?: number; // 0.3 .. 3.0
    lowMidFreq?: number; // 80 .. 1200 Hz
    lowMidQ?: number; // 0.3 .. 6.0
    midFreq?: number; // 250 .. 4000 Hz
    midGain?: number; // -12 .. +12 dB
    midQ?: number; // 0.3 .. 6.0
    highMidFreq?: number; // 800 .. 9000 Hz
    highFreq?: number; // 3000 .. 18000 Hz
    highQ?: number; // 0.3 .. 3.0
  };
  exporter: {
    format: WavExportFormat;
    normalize: boolean;
    dither: boolean;
    masterVolume: number; // 0.0 .. 1.5
  };
  // --- Cabinet II: Negative Cancellation, Acoustic Space Separation & True-0dB Silence Mastering ---
  phaseNull: {
    power: boolean;
    polarityInvert: boolean;
    cancelDepth: number; // 0.0 .. 1.0
    nullFloor: number; // 0.002 .. 0.25
    zeroDbFocus: number; // 0.0 .. 1.0
  };
  acousticSpace: {
    power: boolean;
    roomWidth: number; // 0.0 .. 1.5
    low: AcousticBandSpace; // < 180 Hz
    lowMid: AcousticBandSpace; // 180 - 900 Hz
    highMid: AcousticBandSpace; // 900 - 4200 Hz
    high: AcousticBandSpace; // > 4200 Hz
  };
  revAmp: {
    power: boolean;
    reverseFreq: number; // 0.0 .. 1.0
    negAmpGainDb: number; // 0.0 .. 24.0 dB
    mirrorPivotHz: number; // 200 .. 6000 Hz
    trueZeroClamp: boolean;
  };
  negMaster: {
    power: boolean;
    gateInvert: boolean;
    negThreshold: number; // -60 .. -3 dB
    invRatio: number; // 1.0 .. 20.0
    silenceLift: number; // 0.0 .. 1.0
    gateFloorDb: number; // -72 .. -12 dB
    limiterCeilingDb: number; // -3.0 .. 0.0 dB
  };
  zeroDbBus: {
    power: boolean;
    trueZeroLock: boolean;
    phaseCoherence: number; // -1.0 .. 1.0
    busTrim: number; // 0.2 .. 1.5
  };
  // --- Cabinet III: Luxury Analog Tape, Ambient Hall Reverb, Harmonic Exciter & M/S Reference ---
  tapeSat: {
    power: boolean;
    warmth: number; // 0.0 .. 1.0
    saturation: number; // 0.0 .. 1.0
    wowFlutter: number; // 0.0 .. 1.0
    ips30: boolean; // true = 30 IPS studio mastering speed, false = 15 IPS warm head bump
  };
  luxuryVerb: {
    power: boolean;
    mix: number; // 0.0 .. 0.85
    decaySec: number; // 0.5 .. 5.5 s
    preDelayMs: number; // 0 .. 100 ms
    shimmer: number; // 0.0 .. 1.0
    stereoSpread: boolean;
  };
  harmonicExciter: {
    power: boolean;
    tuneHz: number; // 1500 .. 8000 Hz
    harmonics: number; // 0.0 .. 1.0
    subPunch: number; // 0.0 .. 1.0
    airGainDb: number; // 0.0 .. 10.0 dB
    tubeOddEven: boolean;
  };
  stereoImager: {
    power: boolean;
    width: number; // 0.0 .. 2.0
    lowMonoHz: number; // 40 .. 240 Hz
    midGainDb: number; // -6.0 .. +6.0 dB
    sideGainDb: number; // -6.0 .. +6.0 dB
    msSolo: boolean;
  };
  luxuryMaster: {
    power: boolean;
    ceilingDb: number; // -3.0 .. 0.0 dB
    analogGlow: number; // 0.0 .. 1.0
    dimSwitch: boolean; // -12 dB reference dim
    monoCheck: boolean;
  };
  // --- Cabinet IV: Digital-to-Analog Stereoscope, Peak EQ Density Auto-Gate/Limit & Distortion Matrix ---
  dacStereoscope: {
    power: boolean;
    oversampleFactor: number; // 1 .. 8 (1x, 2x, 4x, 8x DAC reconstruction)
    reconstructCutoffHz: number; // 6000 .. 21000 Hz
    scopeGain: number; // 0.4 .. 2.5
    balance: number; // -1.0 .. +1.0
    phaseInvertR: boolean;
  };
  peakDensity: {
    power: boolean;
    autoGateEnabled: boolean;
    gateThresholdDb: number; // -68 .. -18 dBFS
    gateHoldMs: number; // 15 .. 500 ms
    autoLimitEnabled: boolean;
    limitCeilingDb: number; // -6.0 .. 0.0 dBFS
    densityTargetPct: number; // 25 .. 95 %
  };
  distortionMatrix: {
    power: boolean;
    auditSensitivity: number; // 0.3 .. 2.0
    dryBlend: number; // 0.0 .. 1.0 (0 = full processed wet, 1 = dry reference audit)
    outputTrim: number; // 0.5 .. 1.5
    showSignalLayers3D: boolean;
  };
  autoGuard: {
    power: boolean;
    clampCeilingDb: number; // -6.0 .. 0.0 dBFS
    crestTargetDb: number; // 4.0 .. 18.0 dB
    smartHold: boolean;
  };
  masterPower: boolean;
  sslConsole: SslConsoleState;
  sovereignChain: SovereignChainState;
  lighting: StudioLightingState;
}

export interface PeakDensityBandSnapshot {
  id: string;
  label: string;
  rangeLabel: string;
  peakDb: number; // -72 .. 0 dBFS
  densityPct: number; // 0 .. 100
  isHot: boolean;
}

export interface PeakDensitySnapshot {
  bands: PeakDensityBandSnapshot[];
  bins48: number[]; // 0..1 logarithmic peak density curve
  peakHold48: number[]; // 0..1 peak hold overlay
  peakDensityPct: number; // 0..100 overall spectral density
  crestFactorDb: number;
  autoGateActive: boolean;
  autoGateGrDb: number; // 0..24 dB gating attenuation
  autoLimitActive: boolean;
  autoLimitGrDb: number; // 0..18 dB peak limiting reduction
  hasActiveAudio: boolean;
}

export interface DistortionBandSnapshot {
  id: string;
  label: string;
  rangeLabel: string;
  dryDb: number;
  wetDb: number;
  eqShiftPct: number; // 0..100
  harmonicPct: number; // 0..100
  dynamicsPct: number; // 0..100
  phaseSpatialPct: number; // 0..100
  totalAffectedPct: number; // 0..100
}

export interface DistortionMatrixSnapshot {
  overallAffectedPct: number; // 0..100% of original MP3 altered
  mechanisms: {
    harmonicPct: number;
    eqShiftPct: number;
    dynamicsPct: number;
    phaseSpatialPct: number;
  };
  bands: DistortionBandSnapshot[];
  dryBins64: number[];
  wetBins64: number[];
  dryWave64: number[];
  wetWave64: number[];
  timelineImpact64: number[]; // 0..1 per temporal slice along MP3 track
  hasActiveAudio: boolean;
}

export interface AudioTelemetry {
  bass: number;
  mid: number;
  treble: number;
  rms: number;
  peak: number;
  isSilentGap: boolean;
  gapCondensePct: number;
  waveRoundVal: number;
  sonicSegmentCount: number;
  beatCount: number;
  beatEnergy: number;
  effectiveThreshold: number;
  isBeatTriggered: boolean;
  freqBins: number[]; // 32 normalized bins
  envTrace: number[]; // 64 samples
  cableEnergy: Record<string, number>; // cableId -> 0..1 normalized signal energy
  moduleLevels: Record<RackModuleId, number>; // 0..1 meter level
  hasActiveAudio: boolean;
  // Cabinet II Telemetry
  silenceAmpDb: number; // -72 .. 0.0 dBFS
  trueZeroProximity: number; // 0 .. 1
  negLiftDb: number; // 0 .. +24 dB active negative amplification
  bandSpaceLevels: [number, number, number, number]; // Low, LowMid, HighMid, High
  // Cabinet III Telemetry
  tapeSaturationPct: number; // 0 .. 100
  luxRoomLevel: number; // 0 .. 1
  stereoCorrelation: number; // -1 .. +1
  // AIM Sovereign Telemetry
  sslVcaGrDb: number; // 0 .. 18 dB reduction
  // Cabinet IV Telemetry
  peakDensityPct: number; // 0 .. 100
  crestFactorDb: number;
  autoGateActive: boolean;
  autoGateGrDb: number;
  autoLimitActive: boolean;
  autoLimitGrDb: number;
  dacPhaseCorrelation: number;
  distortionAffectedPct: number; // 0 .. 100
  bandPeakDensity: number[]; // 8 bands (0..100)
  bandAffectedPct: number[]; // 8 bands (0..100)
  distortionMechanisms: {
    harmonicPct: number;
    eqShiftPct: number;
    dynamicsPct: number;
    phaseSpatialPct: number;
  };
}

export type DragonflyDivision =
  | 'Signal Topology'
  | 'Harmonic Tube'
  | 'Hyper-Gap Dynamics'
  | 'Mastering EQ'
  | 'Codec & Telemetry';

export interface DragonflyArchitect {
  id: string;
  codename: string;
  division: DragonflyDivision;
  specialization: string;
  weight: number;
  status: 'active' | 'indexing' | 'calibrated';
}

export interface StudioPresetEntry {
  id: string;
  name: string;
  authorSquad: string;
  description: string;
  createdAt: string;
  cables: PatchCable[];
  params: RackParameters;
}

export interface StudioJsonLibrary {
  schemaVersion: string;
  libraryName: string;
  updatedAt: string;
  checksum: string;
  architectCount: number;
  architectManifest: {
    divisions: Record<DragonflyDivision, number>;
    indexLatencyMs: number;
  };
  presets: StudioPresetEntry[];
  activePresetId: string;
  routingTemplates: Array<{
    id: string;
    label: string;
    cables: PatchCable[];
  }>;
  driveSyncMeta: {
    fileId: string | null;
    fileName: string;
    lastSyncedAt: string | null;
  };
}

export type DaemonCategory =
  | 'Audio Transient'
  | 'Silence Condenser'
  | 'Gain Guard'
  | 'Cable Physics'
  | 'Drive Sync'
  | 'AI Bridge'
  | 'FPS Camera'
  | 'Chair Physics'
  | 'SSL Console'
  | 'Honeycomb Stage';

export interface EventDaemon {
  id: string;
  name: string;
  category: DaemonCategory;
  subscribedEvent: string;
  executions: number;
  active: boolean;
  lastTriggeredAt: number | null;
}

export interface StudioEvent {
  id: string;
  type: string;
  source: string;
  daemonId: string;
  summary: string;
  timestamp: number;
}

export interface AiEngineerHistoryEntry {
  role: 'user' | 'engineer';
  text: string;
}

export interface AiEngineerPassRecord {
  id: string;
  prompt: string;
  presetName: string;
  summary: string;
  signalChainRationale?: string;
  appliedElements: string[];
  timestamp: number;
}

export interface MainAiDirectiveResponse {
  summary: string;
  presetName: string;
  signalChainRationale?: string;
  appliedElements?: string[];
  daemonMode?: string;
  masterPower?: boolean;
  player?: Partial<RackParameters['player']>;
  amp?: Partial<RackParameters['amp']>;
  compressor?: {
    power?: boolean;
    hyperEnabled?: boolean;
    threshold?: number;
    ratio?: number;
    attack?: number;
    release?: number;
    makeupGain?: number;
    preset?: SensitivityPresetKey;
    beatSensitivity?: number;
    autoBeatShockwaves?: boolean;
    gapCondense?: number;
    waveRound?: number;
    silenceFloor?: number;
    dynamicDensity?: number;
    waveFreqHz?: number;
    s1Floor?: number;
    s1Condense?: number;
    s1Round?: number;
    s2Floor?: number;
    s2Condense?: number;
    s2Round?: number;
    s3Floor?: number;
    s3Condense?: number;
    s3Round?: number;
    s4Density?: number;
    s4WaveHz?: number;
    s4SpliceRound?: number;
  };
  eq?: Partial<RackParameters['eq']>;
  exporter?: {
    format?: WavExportFormat;
    normalize?: boolean;
    dither?: boolean;
    masterVolume?: number;
  };
  phaseNull?: Partial<RackParameters['phaseNull']>;
  acousticSpace?: {
    power?: boolean;
    roomWidth?: number;
    low?: Partial<AcousticBandSpace>;
    lowMid?: Partial<AcousticBandSpace>;
    highMid?: Partial<AcousticBandSpace>;
    high?: Partial<AcousticBandSpace>;
  };
  revAmp?: Partial<RackParameters['revAmp']>;
  negMaster?: Partial<RackParameters['negMaster']>;
  zeroDbBus?: Partial<RackParameters['zeroDbBus']>;
  tapeSat?: Partial<RackParameters['tapeSat']>;
  luxuryVerb?: Partial<RackParameters['luxuryVerb']>;
  harmonicExciter?: Partial<RackParameters['harmonicExciter']>;
  stereoImager?: Partial<RackParameters['stereoImager']>;
  luxuryMaster?: Partial<RackParameters['luxuryMaster']>;
  dacStereoscope?: Partial<RackParameters['dacStereoscope']>;
  peakDensity?: Partial<RackParameters['peakDensity']>;
  distortionMatrix?: Partial<RackParameters['distortionMatrix']>;
  autoGuard?: Partial<RackParameters['autoGuard']>;
  sovereignChain?: {
    order?: SovereignUnitId[];
    bypass?: Partial<Record<SovereignUnitId, boolean>>;
    subGen?: Partial<SovereignChainState['subGen']>;
    transient?: Partial<SovereignChainState['transient']>;
    vcaComp?: Partial<SovereignChainState['vcaComp']>;
    limiter?: Partial<SovereignChainState['limiter']>;
  };
  daemonAutomation?: {
    automationEnabled?: boolean;
    autoGainGuard?: boolean;
  };
  studioView?: {
    xRayWalls?: boolean;
    abstractRacks?: boolean;
    showFractal?: boolean;
  };
  sslConsole?: {
    power?: boolean;
    masterFader?: number;
    dim?: boolean;
    mono?: boolean;
    channels?: Partial<Record<SslChannelKey, Partial<SslRackChannel>>>;
  };
  lighting?: Partial<StudioLightingState>;
  cables?: Array<{ from: OutputJackId; to: InputJackId }>;
}

export interface SelectedControlInfo {
  moduleId: RackModuleId | 'sslConsole' | 'chair' | 'cockpit' | 'couch' | 'piano';
  controlId: string;
  label: string;
  formattedValue: string;
}

export interface NarrationInjectionStep {
  id: string;
  phase: string;
  title: string;
  targetModule: string;
  narration: string;
  codeSignature: string;
  status: 'pending' | 'injecting' | 'verified';
  verifiedAt: number | null;
}
