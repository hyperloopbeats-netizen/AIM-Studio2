import * as THREE from 'three';
import { RackParameters, SslChannelKey } from '../../types/studio';
import { createSslSurfaceTexture } from './textures';

export interface SslSliderBinding {
  kind: 'ssl_slider';
  channel: SslChannelKey | 'master';
  controlId: 'fader' | 'masterFader';
  label: string;
  min: number;
  max: number;
  step: number;
  getValue: (p: RackParameters) => number;
  capMesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  minZ: number;
  maxZ: number;
}

export interface SslKnobBinding {
  kind: 'ssl_knob';
  channel: SslChannelKey;
  controlId: 'pan' | 'drive';
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
  getValue: (p: RackParameters) => number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
}

export interface SslSwitchBinding {
  kind: 'ssl_switch';
  channel: SslChannelKey | 'master';
  controlId: 'enabled' | 'mute' | 'solo' | 'dim' | 'mono';
  label: string;
  getValue: (p: RackParameters) => boolean;
  capMesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  activeColor: number;
  idleColor: number;
  hitMesh: THREE.Mesh;
}

export type SslInteractiveBinding = SslSliderBinding | SslKnobBinding | SslSwitchBinding;

export interface ScreenHitBinding {
  kind: 'screen';
  screenType: 'master' | 'flow' | 'peak';
  label: string;
}

export interface CenterDeskAndSslHandle {
  deskGroup: THREE.Group;
  screenPlaneMesh: THREE.Mesh;
  flowScreenPlaneMesh: THREE.Mesh;
  peakScreenPlaneMesh: THREE.Mesh;
  screenCtx: CanvasRenderingContext2D;
  screenTex: THREE.CanvasTexture;
  flowScreenCtx: CanvasRenderingContext2D;
  flowScreenTex: THREE.CanvasTexture;
  peakScreenCtx: CanvasRenderingContext2D;
  peakScreenTex: THREE.CanvasTexture;
  busVuNeedlePivot: THREE.Group;
  sslBindings: SslInteractiveBinding[];
  hitMeshes: THREE.Mesh[];
  channelMeterMats: Record<SslChannelKey | 'master', Array<{ mat: THREE.MeshStandardMaterial }>>;
  dispose: () => void;
}

/**
 * Center Obsidian & Amber Studio Production Table with:
 * - Side-by-side Dual-Arm Articulated VESA Steel Mount securing both live screens on top of the table
 * - Full interactive 3D SSL Console in the center routing individually to Cab I-IV & Master Bus
 */
export function buildCenterDeskAndSsl(
  scene: THREE.Scene,
  maxAnisotropy: number
): CenterDeskAndSslHandle {
  const deskGroup = new THREE.Group();
  deskGroup.position.set(0, 0, -1.65);
  scene.add(deskGroup);

  const disposables: Array<{ dispose: () => void }> = [];

  // Materials
  const deskObsidianMat = new THREE.MeshStandardMaterial({
    color: 0x101218,
    roughness: 0.34,
    metalness: 0.42,
  });
  const deskAmberTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.32,
    roughness: 0.28,
    metalness: 0.85,
  });
  const mountSteelMat = new THREE.MeshStandardMaterial({
    color: 0x222631,
    roughness: 0.3,
    metalness: 0.88,
  });
  const chassisSlateMat = new THREE.MeshStandardMaterial({
    color: 0x181b22,
    roughness: 0.42,
    metalness: 0.65,
  });
  const knobCapMat = new THREE.MeshStandardMaterial({
    color: 0x16181f,
    roughness: 0.35,
    metalness: 0.72,
  });
  const faderCapMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.22,
    metalness: 0.86,
    clearcoat: 0.4,
  });
  const pointerAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const screenBezelMat = new THREE.MeshStandardMaterial({
    color: 0x0f1117,
    roughness: 0.36,
    metalness: 0.58,
  });
  const hitInvisibleMat = new THREE.MeshBasicMaterial({ visible: false });

  disposables.push(
    deskObsidianMat,
    deskAmberTrimMat,
    mountSteelMat,
    chassisSlateMat,
    knobCapMat,
    faderCapMat,
    pointerAmberMat,
    screenBezelMat,
    hitInvisibleMat
  );

  // --- 1. Sculpted Center Table (7.2m wide x 1.90m deep, surface at y = 0.80) ---
  const topSlabGeo = new THREE.BoxGeometry(7.2, 0.08, 1.9);
  const topSlab = new THREE.Mesh(topSlabGeo, deskObsidianMat);
  topSlab.position.set(0, 0.76, 0);
  topSlab.castShadow = true;
  topSlab.receiveShadow = true;
  deskGroup.add(topSlab);

  const wristRestGeo = new THREE.BoxGeometry(7.24, 0.045, 0.14);
  const wristRest = new THREE.Mesh(wristRestGeo, deskAmberTrimMat);
  wristRest.position.set(0, 0.785, 0.9);
  deskGroup.add(wristRest);

  const backTrimGeo = new THREE.BoxGeometry(7.24, 0.05, 0.06);
  const backTrim = new THREE.Mesh(backTrimGeo, deskAmberTrimMat);
  backTrim.position.set(0, 0.77, -0.94);
  deskGroup.add(backTrim);

  // Heavy Angled Dual A-Frame Side Legs + Modesty Spine
  const legFrameGeo = new THREE.BoxGeometry(0.16, 0.74, 1.6);
  [-3.25, 3.25].forEach((lx) => {
    const leg = new THREE.Mesh(legFrameGeo, mountSteelMat);
    leg.position.set(lx, 0.37, 0);
    leg.castShadow = true;
    leg.receiveShadow = true;
    deskGroup.add(leg);

    const accentBarGeo = new THREE.BoxGeometry(0.03, 0.64, 0.06);
    const bar = new THREE.Mesh(accentBarGeo, deskAmberTrimMat);
    bar.position.set(lx, 0.37, 0.8);
    deskGroup.add(bar);
    disposables.push(accentBarGeo);
  });

  const modestyGeo = new THREE.BoxGeometry(6.34, 0.42, 0.08);
  const modesty = new THREE.Mesh(modestyGeo, deskObsidianMat);
  modesty.position.set(0, 0.52, -0.58);
  deskGroup.add(modesty);
  disposables.push(topSlabGeo, wristRestGeo, backTrimGeo, legFrameGeo, modestyGeo);

  // --- 2. Heavy Tri-Arm Articulated Steel VESA Bridge Bolted to Tabletop ---
  const basePlateGeo = new THREE.BoxGeometry(1.55, 0.04, 0.44);
  const basePlate = new THREE.Mesh(basePlateGeo, mountSteelMat);
  basePlate.position.set(0, 0.82, -0.58);
  deskGroup.add(basePlate);

  // Instanced Hex Anchor Bolts (6 bolts clamping mount plate to table)
  const boltGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6);
  const boltInst = new THREE.InstancedMesh(boltGeo, deskAmberTrimMat, 6);
  const bDummy = new THREE.Object3D();
  let bIdx = 0;
  [-0.58, 0, 0.58].forEach((bx) => {
    [-0.42, -0.72].forEach((bz) => {
      bDummy.position.set(bx, 0.85, bz);
      bDummy.updateMatrix();
      boltInst.setMatrixAt(bIdx++, bDummy.matrix);
    });
  });
  boltInst.instanceMatrix.needsUpdate = true;
  boltInst.computeBoundingSphere();
  deskGroup.add(boltInst);

  // Central Spine Column + Tri-Screen Crossbar Bridge
  const spineGeo = new THREE.CylinderGeometry(0.08, 0.095, 1.05, 16);
  const spine = new THREE.Mesh(spineGeo, mountSteelMat);
  spine.position.set(0, 1.32, -0.58);
  spine.castShadow = true;
  deskGroup.add(spine);

  const armJointGeo = new THREE.CylinderGeometry(0.075, 0.075, 0.14, 16);
  const armJoint = new THREE.Mesh(armJointGeo, deskAmberTrimMat);
  armJoint.position.set(0, 1.72, -0.58);
  deskGroup.add(armJoint);

  const vesaArmGeo = new THREE.BoxGeometry(2.12, 0.07, 0.08);
  const vesaPlateGeo = new THREE.BoxGeometry(0.38, 0.34, 0.04);
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(vesaArmGeo, mountSteelMat);
    arm.position.set(side * 1.03, 1.72, -0.51);
    arm.rotation.y = side * -0.12;
    deskGroup.add(arm);

    const vesaPlate = new THREE.Mesh(vesaPlateGeo, mountSteelMat);
    vesaPlate.position.set(side * 2.06, 1.72, -0.42);
    vesaPlate.rotation.y = side * -0.1;
    deskGroup.add(vesaPlate);
  });
  const centerVesaPlate = new THREE.Mesh(vesaPlateGeo, mountSteelMat);
  centerVesaPlate.position.set(0, 1.72, -0.51);
  deskGroup.add(centerVesaPlate);

  disposables.push(basePlateGeo, boltGeo, spineGeo, armJointGeo, vesaArmGeo, vesaPlateGeo);

  // --- 3. Tri-Monitor Bridge: Left (Parametric EQ) · Center (Signal Flow & Active Modules) · Right (Peak Density) ---
  const scrChassisGeo = new THREE.BoxGeometry(2.04, 1.24, 0.09);
  const scrPlaneGeo = new THREE.PlaneGeometry(1.92, 1.12);
  const scrLipGeo = new THREE.BoxGeometry(2.06, 0.04, 0.11);

  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 512;
  const screenCtx = screenCanvas.getContext('2d')!;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  screenTex.anisotropy = maxAnisotropy;
  const screenPlaneMat = new THREE.MeshBasicMaterial({ map: screenTex });

  const masterMount = new THREE.Group();
  masterMount.position.set(-2.06, 1.72, -0.34);
  masterMount.rotation.y = 0.1;
  masterMount.rotation.x = -0.04;
  deskGroup.add(masterMount);

  const masterChassis = new THREE.Mesh(scrChassisGeo, screenBezelMat);
  masterChassis.castShadow = true;
  masterMount.add(masterChassis);
  const masterAmberLip = new THREE.Mesh(scrLipGeo, deskAmberTrimMat);
  masterAmberLip.position.set(0, -0.63, 0);
  masterMount.add(masterAmberLip);

  const screenPlaneMesh = new THREE.Mesh(scrPlaneGeo, screenPlaneMat);
  screenPlaneMesh.position.set(0, 0, 0.052);
  screenPlaneMesh.userData.binding = {
    kind: 'screen',
    screenType: 'master',
    label: 'Master Reference Screen (Parametric EQ & Spectrum)',
  } satisfies ScreenHitBinding;
  masterMount.add(screenPlaneMesh);

  // Center Monitor: Activated Modules & Signal Flow State
  const flowScreenCanvas = document.createElement('canvas');
  flowScreenCanvas.width = 1024;
  flowScreenCanvas.height = 512;
  const flowScreenCtx = flowScreenCanvas.getContext('2d')!;
  const flowScreenTex = new THREE.CanvasTexture(flowScreenCanvas);
  flowScreenTex.colorSpace = THREE.SRGBColorSpace;
  flowScreenTex.anisotropy = maxAnisotropy;
  const flowScreenPlaneMat = new THREE.MeshBasicMaterial({ map: flowScreenTex });

  const flowMount = new THREE.Group();
  flowMount.position.set(0, 1.72, -0.44);
  flowMount.rotation.x = -0.04;
  deskGroup.add(flowMount);

  const flowChassis = new THREE.Mesh(scrChassisGeo, screenBezelMat);
  flowChassis.castShadow = true;
  flowMount.add(flowChassis);
  const flowAmberLip = new THREE.Mesh(scrLipGeo, deskAmberTrimMat);
  flowAmberLip.position.set(0, -0.63, 0);
  flowMount.add(flowAmberLip);

  const flowScreenPlaneMesh = new THREE.Mesh(scrPlaneGeo, flowScreenPlaneMat);
  flowScreenPlaneMesh.position.set(0, 0, 0.052);
  flowScreenPlaneMesh.userData.binding = {
    kind: 'screen',
    screenType: 'flow',
    label: 'Active Modules & Signal Flow Monitor',
  } satisfies ScreenHitBinding;
  flowMount.add(flowScreenPlaneMesh);

  // Right Monitor: Peak Density & Auto-Gate / Limit
  const peakScreenCanvas = document.createElement('canvas');
  peakScreenCanvas.width = 1024;
  peakScreenCanvas.height = 512;
  const peakScreenCtx = peakScreenCanvas.getContext('2d')!;
  const peakScreenTex = new THREE.CanvasTexture(peakScreenCanvas);
  peakScreenTex.colorSpace = THREE.SRGBColorSpace;
  peakScreenTex.anisotropy = maxAnisotropy;
  const peakScreenPlaneMat = new THREE.MeshBasicMaterial({ map: peakScreenTex });

  const peakMount = new THREE.Group();
  peakMount.position.set(2.06, 1.72, -0.34);
  peakMount.rotation.y = -0.1;
  peakMount.rotation.x = -0.04;
  deskGroup.add(peakMount);

  const peakChassis = new THREE.Mesh(scrChassisGeo, screenBezelMat);
  peakChassis.castShadow = true;
  peakMount.add(peakChassis);
  const peakAmberLip = new THREE.Mesh(scrLipGeo, deskAmberTrimMat);
  peakAmberLip.position.set(0, -0.63, 0);
  peakMount.add(peakAmberLip);

  const peakScreenPlaneMesh = new THREE.Mesh(scrPlaneGeo, peakScreenPlaneMat);
  peakScreenPlaneMesh.position.set(0, 0, 0.052);
  peakScreenPlaneMesh.userData.binding = {
    kind: 'screen',
    screenType: 'peak',
    label: 'Peak EQ Density & Auto-Gate / Limit Screen',
  } satisfies ScreenHitBinding;
  peakMount.add(peakScreenPlaneMesh);

  disposables.push(
    scrChassisGeo,
    scrPlaneGeo,
    scrLipGeo,
    screenTex,
    screenPlaneMat,
    flowScreenTex,
    flowScreenPlaneMat,
    peakScreenTex,
    peakScreenPlaneMat
  );

  // --- 4. Upgraded SSL 9000 Production Console in Center of Table ---
  const sslGroup = new THREE.Group();
  sslGroup.position.set(0, 0.81, 0.34);
  sslGroup.rotation.x = 0.16;
  deskGroup.add(sslGroup);

  const sslW = 3.85;
  const sslD = 1.02;
  const sslBaseGeo = new THREE.BoxGeometry(sslW, 0.13, sslD);
  const sslBase = new THREE.Mesh(sslBaseGeo, chassisSlateMat);
  sslBase.position.set(0, 0.065, 0);
  sslBase.castShadow = true;
  sslBase.receiveShadow = true;
  sslGroup.add(sslBase);

  const sslCheekGeo = new THREE.BoxGeometry(0.12, 0.18, sslD + 0.04);
  [-sslW * 0.5 - 0.06, sslW * 0.5 + 0.06].forEach((cx) => {
    const cheek = new THREE.Mesh(sslCheekGeo, deskAmberTrimMat);
    cheek.position.set(cx, 0.09, 0);
    sslGroup.add(cheek);
  });

  // Stitched Padded Dark Leather Console Bolster Wrist Rest along front edge
  const sslBolsterGeo = new THREE.BoxGeometry(sslW + 0.22, 0.068, 0.12);
  const sslBolsterMat = new THREE.MeshStandardMaterial({
    color: 0x0e0f14,
    roughness: 0.72,
    metalness: 0.08,
  });
  const sslBolster = new THREE.Mesh(sslBolsterGeo, sslBolsterMat);
  sslBolster.position.set(0, 0.075, sslD * 0.5 + 0.05);
  sslGroup.add(sslBolster);

  // Top face markings plane
  const sslFaceTex = createSslSurfaceTexture(maxAnisotropy);
  const sslFaceMat = new THREE.MeshStandardMaterial({
    map: sslFaceTex,
    roughness: 0.44,
    metalness: 0.58,
  });
  const sslFaceGeo = new THREE.PlaneGeometry(sslW - 0.08, sslD - 0.06);
  const sslFace = new THREE.Mesh(sslFaceGeo, sslFaceMat);
  sslFace.rotation.x = -Math.PI / 2;
  sslFace.position.set(0, 0.132, 0);
  sslGroup.add(sslFace);

  // Taller Slanted Meter Bridge housing + SSL 9000 Badge + Center G-Bus Analog VU Meter
  const bridgeGeo = new THREE.BoxGeometry(sslW, 0.22, 0.18);
  const bridge = new THREE.Mesh(bridgeGeo, deskObsidianMat);
  bridge.position.set(0, 0.21, -sslD * 0.5 + 0.09);
  bridge.rotation.x = 0.28;
  sslGroup.add(bridge);

  const gBusBezelGeo = new THREE.BoxGeometry(0.42, 0.14, 0.03);
  const gBusFaceMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.24,
    roughness: 0.42,
  });
  const gBusWindow = new THREE.Mesh(gBusBezelGeo, gBusFaceMat);
  gBusWindow.position.set(1.18, 0.215, -sslD * 0.5 + 0.175);
  gBusWindow.rotation.x = 0.28;
  sslGroup.add(gBusWindow);

  const busVuNeedlePivot = new THREE.Group();
  busVuNeedlePivot.position.set(1.18, 0.165, -sslD * 0.5 + 0.19);
  busVuNeedlePivot.rotation.x = 0.28;
  const busNeedleGeo = new THREE.BoxGeometry(0.008, 0.105, 0.005);
  busNeedleGeo.translate(0, 0.052, 0);
  const busNeedleMat = new THREE.MeshBasicMaterial({ color: 0x991b1b });
  busVuNeedlePivot.add(new THREE.Mesh(busNeedleGeo, busNeedleMat));
  sslGroup.add(busVuNeedlePivot);

  const sslBindings: SslInteractiveBinding[] = [];
  const hitMeshes: THREE.Mesh[] = [
    screenPlaneMesh,
    flowScreenPlaneMesh,
    peakScreenPlaneMesh,
  ];
  disposables.push(
    sslBaseGeo,
    sslCheekGeo,
    sslBolsterGeo,
    sslBolsterMat,
    sslFaceTex,
    sslFaceMat,
    sslFaceGeo,
    bridgeGeo,
    gBusBezelGeo,
    gBusFaceMat,
    busNeedleGeo,
    busNeedleMat
  );
  const channelMeterMats = {
    cab1: [],
    cab2: [],
    cab3: [],
    cab4: [],
    master: [],
  } as Record<SslChannelKey | 'master', Array<{ mat: THREE.MeshStandardMaterial }>>;

  const sslChannels: Array<{
    key: SslChannelKey;
    label: string;
    accent: number;
  }> = [
    { key: 'cab1', label: 'SSL CH1 Cab I', accent: 0xf59e0b },
    { key: 'cab2', label: 'SSL CH2 Cab II', accent: 0x22d3ee },
    { key: 'cab3', label: 'SSL CH3 Cab III', accent: 0xfbbf24 },
    { key: 'cab4', label: 'SSL CH4 Cab IV', accent: 0x34d399 },
  ];

  const colWidth = (sslW - 0.16) / 5;
  const faderSlotGeo = new THREE.BoxGeometry(0.022, 0.012, 0.34);
  const faderCapGeo = new THREE.BoxGeometry(0.085, 0.036, 0.055);
  const faderHitGeo = new THREE.BoxGeometry(0.18, 0.12, 0.38);
  const sslKnobGeo = new THREE.CylinderGeometry(0.032, 0.036, 0.038, 18);
  const sslPointerGeo = new THREE.BoxGeometry(0.006, 0.012, 0.022);
  const sslKnobHitGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.07, 12);
  const btnGeo = new THREE.BoxGeometry(0.078, 0.022, 0.044);
  const btnHitGeo = new THREE.BoxGeometry(0.11, 0.06, 0.08);
  const meterLedGeo = new THREE.BoxGeometry(0.042, 0.014, 0.022);

  disposables.push(faderSlotGeo, faderCapGeo, faderHitGeo, sslKnobGeo, sslPointerGeo, sslKnobHitGeo, btnGeo, btnHitGeo, meterLedGeo);

  const addSslButton = (
    x: number,
    z: number,
    channel: SslChannelKey | 'master',
    controlId: 'enabled' | 'mute' | 'solo' | 'dim' | 'mono',
    label: string,
    activeColor: number,
    idleColor: number,
    getValue: (p: RackParameters) => boolean
  ) => {
    const mat = new THREE.MeshStandardMaterial({
      color: idleColor,
      emissive: activeColor,
      emissiveIntensity: 0.2,
      roughness: 0.35,
      metalness: 0.3,
    });
    const capMesh = new THREE.Mesh(btnGeo, mat);
    capMesh.position.set(x, 0.14, z);
    sslGroup.add(capMesh);

    const hitMesh = new THREE.Mesh(btnHitGeo, hitInvisibleMat);
    hitMesh.position.set(x, 0.15, z);
    const binding: SslSwitchBinding = {
      kind: 'ssl_switch',
      channel,
      controlId,
      label,
      getValue,
      capMesh,
      mat,
      activeColor,
      idleColor,
      hitMesh,
    };
    hitMesh.userData.binding = binding;
    sslGroup.add(hitMesh);
    sslBindings.push(binding);
    hitMeshes.push(hitMesh);
    disposables.push(mat);
  };

  const eqPotColors = [0xef4444, 0x22c55e, 0x38bdf8, 0xe2e8f0];
  const eqPotMats = eqPotColors.map(
    (col) =>
      new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.32,
        metalness: 0.45,
      })
  );
  const smallPotGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.028, 14);
  disposables.push(...eqPotMats, smallPotGeo);

  sslChannels.forEach((ch, idx) => {
    const cx = -((sslW - 0.16) * 0.5) + colWidth * (idx + 0.5);

    // Bridge LED meter column (6 segments)
    for (let seg = 0; seg < 6; seg++) {
      const mMat = new THREE.MeshStandardMaterial({
        color: seg >= 5 ? 0xef4444 : ch.accent,
        emissive: seg >= 5 ? 0xef4444 : ch.accent,
        emissiveIntensity: 0.08,
        roughness: 0.25,
      });
      const led = new THREE.Mesh(meterLedGeo, mMat);
      led.position.set(cx + 0.16, 0.18 + seg * 0.021, -sslD * 0.5 + 0.165);
      sslGroup.add(led);
      channelMeterMats[ch.key].push({ mat: mMat });
      disposables.push(mMat);
    }

    // 4 British Color-Coded EQ / Dyn / Aux Rotary Pots in upper bay
    [
      [-0.14, -0.34, eqPotMats[0]],
      [0.14, -0.34, eqPotMats[1]],
      [-0.14, -0.25, eqPotMats[2]],
      [0.14, -0.25, eqPotMats[3]],
    ].forEach(([px, pz, mat]) => {
      const pot = new THREE.Mesh(smallPotGeo, mat as THREE.MeshStandardMaterial);
      pot.position.set(cx + (px as number), 0.145, pz as number);
      sslGroup.add(pot);
    });

    // Two Interactive Rotary Pots: DRIVE & PAN
    const addSslPot = (
      px: number,
      pz: number,
      controlId: 'drive' | 'pan',
      label: string,
      min: number,
      max: number,
      step: number,
      unit: string,
      getValue: (p: RackParameters) => number
    ) => {
      const kGroup = new THREE.Group();
      kGroup.position.set(px, 0.15, pz);
      const body = new THREE.Mesh(sslKnobGeo, knobCapMat);
      kGroup.add(body);
      const ptr = new THREE.Mesh(sslPointerGeo, pointerAmberMat);
      ptr.position.set(0, 0.018, -0.014);
      kGroup.add(ptr);
      sslGroup.add(kGroup);

      const hMesh = new THREE.Mesh(sslKnobHitGeo, hitInvisibleMat);
      hMesh.position.set(px, 0.16, pz);
      const kb: SslKnobBinding = {
        kind: 'ssl_knob',
        channel: ch.key,
        controlId,
        label,
        min,
        max,
        step,
        unit,
        getValue,
        group: kGroup,
        hitMesh: hMesh,
      };
      hMesh.userData.binding = kb;
      sslGroup.add(hMesh);
      sslBindings.push(kb);
      hitMeshes.push(hMesh);
    };

    addSslPot(
      cx - 0.14,
      -0.13,
      'drive',
      `${ch.label} Trim Drive`,
      0,
      1,
      0.02,
      '%',
      (p) => p.sslConsole.channels[ch.key].drive
    );
    addSslPot(
      cx + 0.14,
      -0.13,
      'pan',
      `${ch.label} Stereo Pan`,
      -1,
      1,
      0.05,
      '',
      (p) => p.sslConsole.channels[ch.key].pan
    );

    // Motorized 3D Fader Track & Draggable Cap
    const fx = cx - 0.08;
    const minZ = 0.04; // Top (+1.4 gain)
    const maxZ = 0.36; // Bottom (0.0 gain)
    const slot = new THREE.Mesh(faderSlotGeo, deskObsidianMat);
    slot.position.set(fx, 0.135, (minZ + maxZ) * 0.5);
    sslGroup.add(slot);

    const cap = new THREE.Mesh(faderCapGeo, faderCapMat);
    cap.position.set(fx, 0.152, (minZ + maxZ) * 0.5);
    cap.castShadow = true;
    sslGroup.add(cap);

    const fHit = new THREE.Mesh(faderHitGeo, hitInvisibleMat);
    fHit.position.set(fx, 0.17, (minZ + maxZ) * 0.5);
    const sb: SslSliderBinding = {
      kind: 'ssl_slider',
      channel: ch.key,
      controlId: 'fader',
      label: `${ch.label} Fader`,
      min: 0,
      max: 1.4,
      step: 0.02,
      getValue: (p) => p.sslConsole.channels[ch.key].fader,
      capMesh: cap,
      hitMesh: fHit,
      minZ,
      maxZ,
    };
    fHit.userData.binding = sb;
    sslGroup.add(fHit);
    sslBindings.push(sb);
    hitMeshes.push(fHit);

    // Channel Switches (ROUTE ON / SOLO / MUTE) next to fader
    const sx = cx + 0.14;
    addSslButton(
      sx,
      0.05,
      ch.key,
      'enabled',
      `${ch.label} Route`,
      0x10b981,
      0x27272a,
      (p) => p.sslConsole.channels[ch.key].enabled
    );
    addSslButton(
      sx,
      0.18,
      ch.key,
      'solo',
      `${ch.label} Solo`,
      0xfbbf24,
      0x27272a,
      (p) => p.sslConsole.channels[ch.key].solo
    );
    addSslButton(
      sx,
      0.31,
      ch.key,
      'mute',
      `${ch.label} Mute`,
      0xef4444,
      0x27272a,
      (p) => p.sslConsole.channels[ch.key].mute
    );
  });

  // Master Bus Strip (Column 5)
  const mx = -((sslW - 0.16) * 0.5) + colWidth * 4.5;
  for (let seg = 0; seg < 6; seg++) {
    const mMat = new THREE.MeshStandardMaterial({
      color: seg >= 5 ? 0xef4444 : 0xf59e0b,
      emissive: seg >= 5 ? 0xef4444 : 0xf59e0b,
      emissiveIntensity: 0.08,
      roughness: 0.25,
    });
    const led = new THREE.Mesh(meterLedGeo, mMat);
    led.position.set(mx, 0.16 + seg * 0.017, -sslD * 0.5 + 0.155);
    sslGroup.add(led);
    channelMeterMats.master.push({ mat: mMat });
    disposables.push(mMat);
  }

  const mMinZ = 0.04;
  const mMaxZ = 0.36;
  const mSlot = new THREE.Mesh(faderSlotGeo, deskObsidianMat);
  mSlot.position.set(mx - 0.08, 0.135, (mMinZ + mMaxZ) * 0.5);
  sslGroup.add(mSlot);

  const mCap = new THREE.Mesh(faderCapGeo, deskAmberTrimMat);
  mCap.position.set(mx - 0.08, 0.152, (mMinZ + mMaxZ) * 0.5);
  sslGroup.add(mCap);

  const mHit = new THREE.Mesh(faderHitGeo, hitInvisibleMat);
  mHit.position.set(mx - 0.08, 0.17, (mMinZ + mMaxZ) * 0.5);
  const mb: SslSliderBinding = {
    kind: 'ssl_slider',
    channel: 'master',
    controlId: 'masterFader',
    label: 'SSL Master Bus Fader',
    min: 0,
    max: 1.5,
    step: 0.02,
    getValue: (p) => p.sslConsole.masterFader,
    capMesh: mCap,
    hitMesh: mHit,
    minZ: mMinZ,
    maxZ: mMaxZ,
  };
  mHit.userData.binding = mb;
  sslGroup.add(mHit);
  sslBindings.push(mb);
  hitMeshes.push(mHit);

  addSslButton(
    mx + 0.14,
    0.1,
    'master',
    'dim',
    'SSL Master DIM (-12dB)',
    0xf59e0b,
    0x27272a,
    (p) => p.sslConsole.dim
  );
  addSslButton(
    mx + 0.14,
    0.26,
    'master',
    'mono',
    'SSL Master MONO Sum',
    0x22d3ee,
    0x27272a,
    (p) => p.sslConsole.mono
  );

  // --- 5. Nearfield Reference Studio Monitors on Isolation Foam Pads + Cue/Talkback Hardware ---
  const isoPadGeo = new THREE.BoxGeometry(0.42, 0.055, 0.38);
  const isoPadMat = new THREE.MeshStandardMaterial({
    color: 0x16181f,
    roughness: 0.94,
    metalness: 0.04,
  });
  const monCabGeo = new THREE.BoxGeometry(0.36, 0.52, 0.34);
  const monBaffleGeo = new THREE.BoxGeometry(0.32, 0.48, 0.02);
  const wooferRingGeo = new THREE.TorusGeometry(0.108, 0.012, 10, 24);
  const wooferConeGeo = new THREE.CylinderGeometry(0.098, 0.045, 0.035, 24);
  wooferConeGeo.rotateX(Math.PI / 2);
  const tweeterWaveGeo = new THREE.CylinderGeometry(0.048, 0.036, 0.02, 20);
  tweeterWaveGeo.rotateX(Math.PI / 2);
  const monLedGeo = new THREE.SphereGeometry(0.008, 8, 8);
  const monLedMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const monConeMat = new THREE.MeshStandardMaterial({
    color: 0x20232b,
    roughness: 0.45,
    metalness: 0.3,
  });
  disposables.push(
    isoPadGeo,
    isoPadMat,
    monCabGeo,
    monBaffleGeo,
    wooferRingGeo,
    wooferConeGeo,
    tweeterWaveGeo,
    monLedGeo,
    monLedMat,
    monConeMat
  );

  [-3.12, 3.12].forEach((mxPos) => {
    const monGroup = new THREE.Group();
    monGroup.position.set(mxPos, 0.81, -0.18);
    monGroup.rotation.y = mxPos < 0 ? 0.34 : -0.34;
    deskGroup.add(monGroup);

    const pad = new THREE.Mesh(isoPadGeo, isoPadMat);
    pad.position.set(0, 0.028, 0);
    monGroup.add(pad);

    const cab = new THREE.Mesh(monCabGeo, deskObsidianMat);
    cab.position.set(0, 0.31, 0);
    cab.castShadow = true;
    monGroup.add(cab);

    const baffle = new THREE.Mesh(monBaffleGeo, chassisSlateMat);
    baffle.position.set(0, 0.31, 0.168);
    monGroup.add(baffle);

    const wRing = new THREE.Mesh(wooferRingGeo, deskAmberTrimMat);
    wRing.position.set(0, 0.22, 0.18);
    const wCone = new THREE.Mesh(wooferConeGeo, monConeMat);
    wCone.position.set(0, 0.22, 0.172);
    const tw = new THREE.Mesh(tweeterWaveGeo, mountSteelMat);
    tw.position.set(0, 0.43, 0.18);
    const led = new THREE.Mesh(monLedGeo, monLedMat);
    led.position.set(0, 0.51, 0.182);
    monGroup.add(wRing, wCone, tw, led);
  });

  // Compact Cue Headphone / Talkback Controller on Left Wing & Studio Meter Puck on Right Wing
  const cueBoxGeo = new THREE.BoxGeometry(0.32, 0.065, 0.22);
  const cueDialGeo = new THREE.CylinderGeometry(0.028, 0.032, 0.025, 16);
  const cueBox = new THREE.Mesh(cueBoxGeo, chassisSlateMat);
  cueBox.position.set(-2.55, 0.84, 0.48);
  cueBox.rotation.y = 0.14;
  deskGroup.add(cueBox);
  const cueDial = new THREE.Mesh(cueDialGeo, deskAmberTrimMat);
  cueDial.position.set(-2.55, 0.885, 0.48);
  deskGroup.add(cueDial);

  const tbBox = new THREE.Mesh(cueBoxGeo, chassisSlateMat);
  tbBox.position.set(2.55, 0.84, 0.48);
  tbBox.rotation.y = -0.14;
  deskGroup.add(tbBox);
  const tbDial = new THREE.Mesh(cueDialGeo, mountSteelMat);
  tbDial.position.set(2.55, 0.885, 0.48);
  deskGroup.add(tbDial);
  disposables.push(cueBoxGeo, cueDialGeo);

  return {
    deskGroup,
    screenPlaneMesh,
    flowScreenPlaneMesh,
    peakScreenPlaneMesh,
    screenCtx,
    screenTex,
    flowScreenCtx,
    flowScreenTex,
    peakScreenCtx,
    peakScreenTex,
    busVuNeedlePivot,
    sslBindings,
    hitMeshes,
    channelMeterMats,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
