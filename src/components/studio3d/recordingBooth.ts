import * as THREE from 'three';

export interface BoothHitBinding {
  kind: 'booth_door' | 'booth_mic';
  label: string;
}

export interface RecordingBoothRig {
  group: THREE.Group;
  position: THREE.Vector3;
  rotationY: number;
  insideCamPosWorld: THREE.Vector3;
  insideLookAtWorld: THREE.Vector3;
  outsideCamPosWorld: THREE.Vector3;
  outsideLookAtWorld: THREE.Vector3;
  hitMeshes: THREE.Mesh[];
  isInsideBoothWorld: (worldPos: THREE.Vector3) => boolean;
  clampWalkWorld: (worldPos: THREE.Vector3, playerRadius?: number) => void;
  updateState: (
    dt: number,
    tSec: number,
    isMicActive: boolean,
    isRecording: boolean,
    vocalLevel: number
  ) => void;
  dispose: () => void;
}

export const BOOTH_WORLD_POS = new THREE.Vector3(-9.2, 0, 5.85);
export const BOOTH_ROT_Y = Math.PI * 0.18;

export function buildRecordingBooth(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): RecordingBoothRig {
  const boothGroup = new THREE.Group();
  boothGroup.position.copy(BOOTH_WORLD_POS);
  boothGroup.rotation.y = BOOTH_ROT_Y;
  scene.add(boothGroup);

  const W = 5.1; // local x: -2.55 .. +2.55
  const D = 4.15; // local z: -2.075 .. +2.075
  const H = 4.05; // height
  const wallThick = 0.12;

  const disposables: Array<{ dispose: () => void }> = [];

  // Materials
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x12141a,
    roughness: 0.38,
    metalness: 0.72,
  });
  const walnutMat = new THREE.MeshStandardMaterial({
    color: 0x3b2314,
    roughness: 0.56,
    metalness: 0.08,
  });
  const hardwoodMat = new THREE.MeshStandardMaterial({
    color: 0x26170e,
    roughness: 0.45,
    metalness: 0.08,
  });
  const acousticFoamMat = new THREE.MeshStandardMaterial({
    color: 0x16181f,
    roughness: 0.92,
    metalness: 0.04,
  });
  const amberTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xd97706,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.4,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.95,
    clearcoat: 0.5,
  });
  const brassMat = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    roughness: 0.24,
    metalness: 0.9,
    clearcoat: 0.4,
  });
  const darkIronMat = new THREE.MeshStandardMaterial({
    color: 0x0f1116,
    roughness: 0.52,
    metalness: 0.75,
  });
  const meshGrilleMat = new THREE.MeshStandardMaterial({
    color: 0xd4a359,
    roughness: 0.34,
    metalness: 0.85,
  });
  const glassMat = isSoftwareGl
    ? new THREE.MeshStandardMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0.14,
        roughness: 0.12,
        metalness: 0.12,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xdbeafe,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        reflectivity: 0.92,
        envMapIntensity: 1.4,
        roughness: 0.06,
        metalness: 0.08,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      });

  const invisibleHitMat = new THREE.MeshBasicMaterial({ visible: false });

  disposables.push(
    frameMat,
    walnutMat,
    hardwoodMat,
    acousticFoamMat,
    amberTrimMat,
    chromeMat,
    brassMat,
    darkIronMat,
    meshGrilleMat,
    glassMat,
    invisibleHitMat
  );

  // 1. Isolated Acoustic Plinth & Hardwood Floor
  const plinthGeo = new THREE.BoxGeometry(W + 0.18, 0.08, D + 0.18);
  const plinth = new THREE.Mesh(plinthGeo, frameMat);
  plinth.position.set(0, 0.04, 0);
  plinth.receiveShadow = true;
  boothGroup.add(plinth);

  const floorGeo = new THREE.BoxGeometry(W - 0.12, 0.03, D - 0.12);
  const floor = new THREE.Mesh(floorGeo, hardwoodMat);
  floor.position.set(0, 0.085, 0);
  floor.receiveShadow = true;
  boothGroup.add(floor);

  // Amber step threshold glow at Front Glass & Doorway
  const frontStepGeo = new THREE.BoxGeometry(W + 0.18, 0.018, 0.04);
  const frontStep = new THREE.Mesh(frontStepGeo, amberTrimMat);
  frontStep.position.set(0, 0.082, D / 2 + 0.08);
  boothGroup.add(frontStep);

  const doorStepGeo = new THREE.BoxGeometry(0.04, 0.018, 1.45);
  const doorStep = new THREE.Mesh(doorStepGeo, amberTrimMat);
  doorStep.position.set(W / 2 + 0.08, 0.082, 0.275);
  boothGroup.add(doorStep);
  disposables.push(plinthGeo, floorGeo, frontStepGeo, doorStepGeo);

  // 2. Corner Structural Pillars & Roof Soffit
  const postGeo = new THREE.BoxGeometry(0.16, H, 0.16);
  const corners: Array<[number, number]> = [
    [-W / 2, -D / 2],
    [W / 2, -D / 2],
    [-W / 2, D / 2],
    [W / 2, D / 2],
  ];
  corners.forEach(([cx, cz]) => {
    const post = new THREE.Mesh(postGeo, frameMat);
    post.position.set(cx, H / 2 + 0.08, cz);
    post.castShadow = true;
    post.receiveShadow = true;
    boothGroup.add(post);
  });

  const roofGeo = new THREE.BoxGeometry(W + 0.2, 0.18, D + 0.2);
  const roof = new THREE.Mesh(roofGeo, frameMat);
  roof.position.set(0, H + 0.09, 0);
  roof.castShadow = true;
  boothGroup.add(roof);

  // Acoustic ceiling baffle inside roof
  const ceilingFoamGeo = new THREE.BoxGeometry(W - 0.2, 0.05, D - 0.2);
  const ceilingFoam = new THREE.Mesh(ceilingFoamGeo, acousticFoamMat);
  ceilingFoam.position.set(0, H - 0.02, 0);
  boothGroup.add(ceilingFoam);
  disposables.push(postGeo, roofGeo, ceilingFoamGeo);

  // 3. Solid Back Wall, Left Wall, and Right Back Section (leaving open 1.18m doorway at +X)
  const backWallGeo = new THREE.BoxGeometry(W, H, wallThick);
  const backWall = new THREE.Mesh(backWallGeo, frameMat);
  backWall.position.set(0, H / 2 + 0.08, -D / 2);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  boothGroup.add(backWall);

  const leftWallGeo = new THREE.BoxGeometry(wallThick, H, D);
  const leftWall = new THREE.Mesh(leftWallGeo, frameMat);
  leftWall.position.set(-W / 2, H / 2 + 0.08, 0);
  leftWall.castShadow = true;
  leftWall.receiveShadow = true;
  boothGroup.add(leftWall);

  // Right Wall: Rear closed pier + Header above doorway + Swung-open Acoustic Glass/Wood Door
  // Door opening is z: -0.45 .. +1.00 (width = 1.45m)
  const rightRearLen = D / 2 - 0.45;
  const rightRearGeo = new THREE.BoxGeometry(wallThick, H, rightRearLen);
  const rightRearWall = new THREE.Mesh(rightRearGeo, frameMat);
  rightRearWall.position.set(W / 2, H / 2 + 0.08, -D / 2 + rightRearLen / 2);
  rightRearWall.castShadow = true;
  boothGroup.add(rightRearWall);

  const rightFrontLen = D / 2 - 1.0;
  const rightFrontGeo = new THREE.BoxGeometry(wallThick, H, rightFrontLen);
  const rightFrontWall = new THREE.Mesh(rightFrontGeo, frameMat);
  rightFrontWall.position.set(W / 2, H / 2 + 0.08, D / 2 - rightFrontLen / 2);
  rightFrontWall.castShadow = true;
  boothGroup.add(rightFrontWall);

  const doorHeaderGeo = new THREE.BoxGeometry(wallThick, H - 2.65, 1.47);
  const doorHeader = new THREE.Mesh(doorHeaderGeo, frameMat);
  doorHeader.position.set(W / 2, 2.65 + (H - 2.65) / 2 + 0.08, 0.275);
  boothGroup.add(doorHeader);

  // Open Acoustic Door Panel hinged at front jamb (z = 1.00), swung outward inviting entry
  const doorPanelPivot = new THREE.Group();
  doorPanelPivot.position.set(W / 2, 0.09, 1.0);
  doorPanelPivot.rotation.y = Math.PI * 0.44;
  boothGroup.add(doorPanelPivot);

  const doorLeafGeo = new THREE.BoxGeometry(0.06, 2.58, 1.25);
  const doorLeaf = new THREE.Mesh(doorLeafGeo, walnutMat);
  doorLeaf.position.set(0, 1.29, -0.63);
  doorPanelPivot.add(doorLeaf);

  const doorHandleGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.34, 12);
  const doorHandle = new THREE.Mesh(doorHandleGeo, chromeMat);
  doorHandle.position.set(-0.06, 1.12, -1.14);
  doorPanelPivot.add(doorHandle);

  disposables.push(
    backWallGeo,
    leftWallGeo,
    rightRearGeo,
    rightFrontGeo,
    doorHeaderGeo,
    doorLeafGeo,
    doorHandleGeo
  );

  // 4. Acoustic Diffuser Slats & Wedge Foam inside Back & Left Walls (clearly visible through glass)
  const slatGeo = new THREE.BoxGeometry(0.09, 2.95, 0.045);
  const foamPanelGeo = new THREE.BoxGeometry(0.46, 0.46, 0.055);
  disposables.push(slatGeo, foamPanelGeo);

  // Back wall vertical walnut acoustic diffuser slats + charcoal foam blocks
  for (let i = 0; i < 15; i++) {
    const sx = -2.1 + i * 0.3;
    const slat = new THREE.Mesh(slatGeo, walnutMat);
    slat.position.set(sx, 1.75, -D / 2 + 0.085);
    boothGroup.add(slat);
  }
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 7; col++) {
      const foam = new THREE.Mesh(foamPanelGeo, acousticFoamMat);
      foam.position.set(
        -1.62 + col * 0.54,
        0.78 + row * 0.58,
        -D / 2 + 0.11
      );
      foam.rotation.z = ((row + col) % 2) * (Math.PI * 0.5);
      boothGroup.add(foam);
    }
  }
  // Left wall acoustic panels
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      const foam = new THREE.Mesh(foamPanelGeo, acousticFoamMat);
      foam.rotation.y = Math.PI * 0.5;
      foam.position.set(
        -W / 2 + 0.09,
        0.78 + row * 0.58,
        -1.16 + col * 0.58
      );
      boothGroup.add(foam);
    }
  }

  // 5. Full-Size Acoustic Tempered Glass Front Window (+Z facing studio)
  const glassW = W - 0.36;
  const glassBottomH = 0.26; // Low studio knee-wall under the floor-to-ceiling window
  const glassH = 3.08;
  const glassCenterY = glassBottomH + glassH * 0.5 + 0.08;

  const kneeWallGeo = new THREE.BoxGeometry(W - 0.16, glassBottomH, wallThick);
  const kneeWall = new THREE.Mesh(kneeWallGeo, frameMat);
  kneeWall.position.set(0, glassBottomH / 2 + 0.08, D / 2);
  boothGroup.add(kneeWall);

  const upperHeaderGeo = new THREE.BoxGeometry(
    W - 0.16,
    H - (glassBottomH + glassH),
    wallThick
  );
  const upperHeader = new THREE.Mesh(upperHeaderGeo, frameMat);
  upperHeader.position.set(
    0,
    glassBottomH + glassH + (H - (glassBottomH + glassH)) / 2 + 0.08,
    D / 2
  );
  boothGroup.add(upperHeader);

  // Brushed mullions flanking window
  const hMullionGeo = new THREE.BoxGeometry(glassW + 0.14, 0.07, wallThick + 0.04);
  const botMullion = new THREE.Mesh(hMullionGeo, frameMat);
  botMullion.position.set(0, glassBottomH + 0.08, D / 2);
  const topMullion = new THREE.Mesh(hMullionGeo, frameMat);
  topMullion.position.set(0, glassBottomH + glassH + 0.08, D / 2);
  boothGroup.add(botMullion, topMullion);

  // Full-Size Glass Pane
  const glassPaneGeo = new THREE.PlaneGeometry(glassW, glassH);
  const glassPane = new THREE.Mesh(glassPaneGeo, glassMat);
  glassPane.position.set(0, glassCenterY, D / 2);
  glassPane.renderOrder = 4;
  boothGroup.add(glassPane);

  // Subtle etched safety-glass corner highlight strips so glass reads clearly
  const glassGlintMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const glintGeo = new THREE.BoxGeometry(0.015, glassH - 0.18, 0.008);
  const glintLeft = new THREE.Mesh(glintGeo, glassGlintMat);
  glintLeft.position.set(-glassW * 0.47, glassCenterY, D / 2 + 0.01);
  glintLeft.renderOrder = 5;
  const glintRight = new THREE.Mesh(glintGeo, glassGlintMat);
  glintRight.position.set(glassW * 0.47, glassCenterY, D / 2 + 0.01);
  glintRight.renderOrder = 5;
  boothGroup.add(glintLeft, glintRight);

  disposables.push(
    kneeWallGeo,
    upperHeaderGeo,
    hMullionGeo,
    glassPaneGeo,
    glassGlintMat,
    glintGeo
  );

  // 6. Wall-Mounted ON AIR / REC Studio Lightbox above Glass Lintel
  const signCanvas = document.createElement('canvas');
  signCanvas.width = 512;
  signCanvas.height = 128;
  const signCtx = signCanvas.getContext('2d')!;
  const signTex = new THREE.CanvasTexture(signCanvas);
  signTex.colorSpace = THREE.SRGBColorSpace;
  signTex.anisotropy = maxAnisotropy;

  const drawSignCanvas = (isMicActive: boolean, isRecording: boolean) => {
    signCtx.fillStyle = '#090a0e';
    signCtx.fillRect(0, 0, 512, 128);
    const activeRed = isRecording;
    const activeAmber = isMicActive && !isRecording;
    const borderCol = activeRed ? '#ef4444' : activeAmber ? '#f59e0b' : '#52525b';
    signCtx.strokeStyle = borderCol;
    signCtx.lineWidth = 5;
    signCtx.strokeRect(8, 8, 496, 112);

    signCtx.textAlign = 'center';
    signCtx.textBaseline = 'middle';
    if (activeRed) {
      signCtx.fillStyle = '#fecaca';
      signCtx.shadowColor = '#ef4444';
      signCtx.shadowBlur = 18;
      signCtx.font = '700 44px "IBM Plex Mono", monospace';
      signCtx.fillText('● ON AIR · REC', 256, 52);
      signCtx.shadowBlur = 0;
      signCtx.fillStyle = '#fca5a5';
      signCtx.font = '600 18px "IBM Plex Mono", monospace';
      signCtx.fillText('ISOLATION BOOTH LIVE CAPTURE', 256, 94);
    } else if (activeAmber) {
      signCtx.fillStyle = '#fef3c7';
      signCtx.shadowColor = '#f59e0b';
      signCtx.shadowBlur = 14;
      signCtx.font = '700 42px "IBM Plex Mono", monospace';
      signCtx.fillText('MIC ARMED', 256, 52);
      signCtx.shadowBlur = 0;
      signCtx.fillStyle = '#fbbf24';
      signCtx.font = '600 18px "IBM Plex Mono", monospace';
      signCtx.fillText('VOCAL CONDENSER HOT · READY TO REC', 256, 94);
    } else {
      signCtx.shadowBlur = 0;
      signCtx.fillStyle = '#e4e4e7';
      signCtx.font = '700 36px "IBM Plex Mono", monospace';
      signCtx.fillText('ISO BOOTH · STAND BY', 256, 50);
      signCtx.fillStyle = '#f59e0b';
      signCtx.font = '600 17px "IBM Plex Mono", monospace';
      signCtx.fillText('WALK OR TAP TO ENTER & RECORD', 256, 94);
    }
    signTex.needsUpdate = true;
  };
  drawSignCanvas(false, false);

  const onAirHousingGeo = new THREE.BoxGeometry(1.78, 0.38, 0.14);
  const onAirHousing = new THREE.Mesh(onAirHousingGeo, frameMat);
  onAirHousing.position.set(0, 3.68, D / 2 + 0.08);
  boothGroup.add(onAirHousing);

  const onAirFaceGeo = new THREE.PlaneGeometry(1.66, 0.32);
  const onAirFaceMat = new THREE.MeshBasicMaterial({ map: signTex });
  const onAirFace = new THREE.Mesh(onAirFaceGeo, onAirFaceMat);
  onAirFace.position.set(0, 3.68, D / 2 + 0.155);
  boothGroup.add(onAirFace);
  disposables.push(signTex, onAirHousingGeo, onAirFaceGeo, onAirFaceMat);

  // 7. Interior Condenser Mic Rig (Clearly visible through full-size glass window!)
  const micRigGroup = new THREE.Group();
  micRigGroup.position.set(-0.22, 0.1, 0.15);
  boothGroup.add(micRigGroup);

  // Tripod Base & Vertical Shaft
  const hubGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.08, 12);
  const hub = new THREE.Mesh(hubGeo, darkIronMat);
  hub.position.set(0, 0.1, 0);
  micRigGroup.add(hub);

  const legGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.44, 8);
  for (let l = 0; l < 3; l++) {
    const ang = (l / 3) * Math.PI * 2 + 0.25;
    const leg = new THREE.Mesh(legGeo, darkIronMat);
    leg.position.set(Math.sin(ang) * 0.18, 0.06, Math.cos(ang) * 0.18);
    leg.rotation.order = 'YXZ';
    leg.rotation.y = ang;
    leg.rotation.x = Math.PI * 0.41;
    micRigGroup.add(leg);
  }

  const lowerShaftGeo = new THREE.CylinderGeometry(0.018, 0.022, 1.05, 12);
  const lowerShaft = new THREE.Mesh(lowerShaftGeo, darkIronMat);
  lowerShaft.position.set(0, 0.62, 0);
  micRigGroup.add(lowerShaft);

  const upperShaftGeo = new THREE.CylinderGeometry(0.013, 0.014, 0.62, 12);
  const upperShaft = new THREE.Mesh(upperShaftGeo, chromeMat);
  upperShaft.position.set(0, 1.38, 0);
  micRigGroup.add(upperShaft);

  // Boom Swivel Clamp & Boom Arm angled toward center of booth
  const clampGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.075, 12);
  clampGeo.rotateZ(Math.PI / 2);
  const boomClamp = new THREE.Mesh(clampGeo, brassMat);
  boomClamp.position.set(0, 1.66, 0);
  micRigGroup.add(boomClamp);

  const boomArmGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.64, 10);
  const boomArm = new THREE.Mesh(boomArmGeo, chromeMat);
  boomArm.position.set(0.14, 1.68, 0.12);
  boomArm.rotation.z = -0.35;
  boomArm.rotation.x = 0.28;
  micRigGroup.add(boomArm);

  // Condenser Microphone Head (U87 Brass / Noir Studio Edition) hanging right at eye-level in glass window
  const micHeadGroup = new THREE.Group();
  micHeadGroup.position.set(0.24, 1.56, 0.22);
  micHeadGroup.rotation.y = -0.25;
  micRigGroup.add(micHeadGroup);

  // Outer Shockmount Ring + Spider Spokes
  const shockRingGeo = new THREE.TorusGeometry(0.088, 0.008, 10, 28);
  shockRingGeo.rotateX(Math.PI / 2);
  const shockTop = new THREE.Mesh(shockRingGeo, darkIronMat);
  shockTop.position.y = 0.03;
  const shockBot = new THREE.Mesh(shockRingGeo, darkIronMat);
  shockBot.position.y = -0.04;
  micHeadGroup.add(shockTop, shockBot);

  // Mic Body + Brass Mesh Grille Capsule
  const micBodyGeo = new THREE.CylinderGeometry(0.036, 0.034, 0.17, 18);
  const micBody = new THREE.Mesh(micBodyGeo, darkIronMat);
  micBody.position.y = -0.045;
  micHeadGroup.add(micBody);

  const micCollarGeo = new THREE.CylinderGeometry(0.039, 0.039, 0.016, 18);
  const micCollar = new THREE.Mesh(micCollarGeo, brassMat);
  micCollar.position.y = 0.042;
  micHeadGroup.add(micCollar);

  const micCapsuleGeo = new THREE.CylinderGeometry(0.037, 0.037, 0.095, 18);
  const micCapsule = new THREE.Mesh(micCapsuleGeo, meshGrilleMat);
  micCapsule.position.y = 0.098;
  micHeadGroup.add(micCapsule);

  const micDomeGeo = new THREE.SphereGeometry(0.037, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const micDome = new THREE.Mesh(micDomeGeo, meshGrilleMat);
  micDome.position.y = 0.145;
  micHeadGroup.add(micDome);

  // Mic Active Halo Ring / Status LED on Mic Collar
  const micLedMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  const micLedGeo = new THREE.SphereGeometry(0.01, 10, 10);
  const micLed = new THREE.Mesh(micLedGeo, micLedMat);
  micLed.position.set(0, 0.02, 0.038);
  micHeadGroup.add(micLed);

  // Circular Pop Filter Screen suspended just in front of condenser capsule (angled toward vocalist)
  const popFrameGeo = new THREE.TorusGeometry(0.095, 0.008, 10, 28);
  const popFrame = new THREE.Mesh(popFrameGeo, darkIronMat);
  popFrame.position.set(-0.02, 0.09, 0.115);
  popFrame.rotation.y = -0.25;
  micHeadGroup.add(popFrame);

  const popMeshGeo = new THREE.CircleGeometry(0.09, 24);
  const popMeshMat = new THREE.MeshStandardMaterial({
    color: 0x0d0f14,
    roughness: 0.9,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const popScreen = new THREE.Mesh(popMeshGeo, popMeshMat);
  popScreen.position.set(-0.02, 0.09, 0.115);
  popScreen.rotation.y = -0.25;
  micHeadGroup.add(popScreen);

  // Gooseneck arm for pop filter
  const gooseGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.05, 0),
      new THREE.Vector3(-0.08, -0.01, 0.07),
      new THREE.Vector3(-0.09, 0.07, 0.11),
    ]),
    14,
    0.006,
    8,
    false
  );
  const goose = new THREE.Mesh(gooseGeo, darkIronMat);
  micHeadGroup.add(goose);

  disposables.push(
    hubGeo,
    legGeo,
    lowerShaftGeo,
    upperShaftGeo,
    clampGeo,
    boomArmGeo,
    shockRingGeo,
    micBodyGeo,
    micCollarGeo,
    micCapsuleGeo,
    micDomeGeo,
    micLedMat,
    micLedGeo,
    popFrameGeo,
    popMeshGeo,
    popMeshMat,
    gooseGeo
  );

  // 8. Studio Cue Headphones on Side Rail + Music/Lyric Stand + Acoustic Stool
  const hpGroup = new THREE.Group();
  hpGroup.position.set(-W / 2 + 0.22, 1.56, -0.25);
  hpGroup.rotation.y = Math.PI * 0.5;
  boothGroup.add(hpGroup);

  const headbandGeo = new THREE.TorusGeometry(0.11, 0.014, 10, 24, Math.PI * 1.12);
  const headband = new THREE.Mesh(headbandGeo, darkIronMat);
  headband.rotation.z = -Math.PI * 0.06;
  hpGroup.add(headband);

  const earCupGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.042, 16);
  earCupGeo.rotateZ(Math.PI / 2);
  const earL = new THREE.Mesh(earCupGeo, darkIronMat);
  earL.position.set(-0.105, -0.03, 0);
  const earR = new THREE.Mesh(earCupGeo, darkIronMat);
  earR.position.set(0.105, -0.03, 0);
  const cupTrimGeo = new THREE.CylinderGeometry(0.054, 0.054, 0.008, 16);
  cupTrimGeo.rotateZ(Math.PI / 2);
  const trimL = new THREE.Mesh(cupTrimGeo, brassMat);
  trimL.position.set(-0.125, -0.03, 0);
  const trimR = new THREE.Mesh(cupTrimGeo, brassMat);
  trimR.position.set(0.125, -0.03, 0);
  hpGroup.add(earL, earR, trimL, trimR);

  // Acoustic Studio Stool tucked off to left rear inside booth
  const stoolGroup = new THREE.Group();
  stoolGroup.position.set(-1.65, 0.1, -1.1);
  boothGroup.add(stoolGroup);
  const stoolSeatGeo = new THREE.CylinderGeometry(0.21, 0.21, 0.07, 20);
  const stoolSeat = new THREE.Mesh(stoolSeatGeo, darkIronMat);
  stoolSeat.position.y = 0.66;
  const stoolPostGeo = new THREE.CylinderGeometry(0.025, 0.032, 0.62, 12);
  const stoolPost = new THREE.Mesh(stoolPostGeo, chromeMat);
  stoolPost.position.y = 0.34;
  const stoolFootGeo = new THREE.CylinderGeometry(0.22, 0.25, 0.04, 18);
  const stoolFoot = new THREE.Mesh(stoolFootGeo, darkIronMat);
  stoolFoot.position.y = 0.02;
  stoolGroup.add(stoolSeat, stoolPost, stoolFoot);

  // Subtle Warm Interior Vocal Downlight (illuminates mic clearly through full-size glass!)
  const boothSpot = new THREE.PointLight(0xffedd5, 2.4, 8.0, 1.45);
  boothSpot.position.set(0.0, 3.45, 0.35);
  boothGroup.add(boothSpot);

  const downlightFixtureGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.06, 16);
  const downlightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.72,
    roughness: 0.2,
  });
  const downlightFixture = new THREE.Mesh(downlightFixtureGeo, frameMat);
  downlightFixture.position.set(0, H - 0.06, 0.32);
  const downlightLens = new THREE.Mesh(
    new THREE.CircleGeometry(0.09, 16).rotateX(Math.PI / 2),
    downlightBulbMat
  );
  downlightLens.position.set(0, H - 0.095, 0.32);
  boothGroup.add(downlightFixture, downlightLens);

  disposables.push(
    headbandGeo,
    earCupGeo,
    cupTrimGeo,
    stoolSeatGeo,
    stoolPostGeo,
    stoolFootGeo,
    downlightFixtureGeo,
    downlightBulbMat,
    downlightLens.geometry
  );

  // 9. Interactive Hit Meshes (Booth Glass/Door Entry + Condenser Mic Trigger)
  const hitMeshes: THREE.Mesh[] = [];

  // Mic hit volume (reachable both from inside booth and through glass tap)
  const micHitGeo = new THREE.BoxGeometry(0.55, 0.85, 0.55);
  const micHit = new THREE.Mesh(micHitGeo, invisibleHitMat);
  micHit.position.set(0.02, 1.62, 0.38);
  micHit.userData.binding = {
    kind: 'booth_mic',
    label: 'Booth Condenser Mic · Record / Arm',
  } satisfies BoothHitBinding;
  boothGroup.add(micHit);
  hitMeshes.push(micHit);

  // Glass & Door Entry hit panels
  const glassHitGeo = new THREE.BoxGeometry(glassW, glassH, 0.14);
  const glassHit = new THREE.Mesh(glassHitGeo, invisibleHitMat);
  glassHit.position.set(0, glassCenterY, D / 2);
  glassHit.userData.binding = {
    kind: 'booth_door',
    label: 'Recording Booth Glass · Enter / Exit',
  } satisfies BoothHitBinding;
  boothGroup.add(glassHit);
  hitMeshes.push(glassHit);

  const doorHitGeo = new THREE.BoxGeometry(0.24, 2.58, 1.45);
  const doorHit = new THREE.Mesh(doorHitGeo, invisibleHitMat);
  doorHit.position.set(W / 2, 1.35, 0.275);
  doorHit.userData.binding = {
    kind: 'booth_door',
    label: 'Recording Booth Door · Enter / Exit',
  } satisfies BoothHitBinding;
  boothGroup.add(doorHit);
  hitMeshes.push(doorHit);
  disposables.push(micHitGeo, glassHitGeo, doorHitGeo);

  // Compute World-Space Anchor Positions
  boothGroup.updateMatrixWorld(true);
  // Inside booth: stand in front of vocal side looking at mic + through glass out at the SSL control room!
  const insideCamPosWorld = new THREE.Vector3(0.25, 1.66, -1.25);
  const insideLookAtWorld = new THREE.Vector3(0.05, 1.54, 1.65);
  boothGroup.localToWorld(insideCamPosWorld);
  boothGroup.localToWorld(insideLookAtWorld);

  // Outside booth: clear angle facing doorway & glass window
  const outsideCamPosWorld = new THREE.Vector3(3.85, 1.68, 2.25);
  const outsideLookAtWorld = new THREE.Vector3(0.0, 1.56, 0.15);
  boothGroup.localToWorld(outsideCamPosWorld);
  boothGroup.localToWorld(outsideLookAtWorld);

  const _localPt = new THREE.Vector3();

  const isInsideBoothWorld = (worldPos: THREE.Vector3): boolean => {
    _localPt.copy(worldPos);
    boothGroup.worldToLocal(_localPt);
    return (
      _localPt.x > -W / 2 + 0.14 &&
      _localPt.x < W / 2 - 0.14 &&
      _localPt.z > -D / 2 + 0.14 &&
      _localPt.z < D / 2 - 0.14
    );
  };

  // Solid wall collision around booth perimeter (while keeping right doorway z: -0.42..+0.96 open!)
  const clampWalkWorld = (worldPos: THREE.Vector3, playerRadius = 0.28) => {
    _localPt.copy(worldPos);
    boothGroup.worldToLocal(_localPt);

    const halfW = W / 2;
    const halfD = D / 2;
    const wallPad = wallThick * 0.5 + playerRadius;

    // Check if near/inside booth bounds
    if (
      _localPt.x > -halfW - wallPad &&
      _localPt.x < halfW + wallPad &&
      _localPt.z > -halfD - wallPad &&
      _localPt.z < halfD + wallPad
    ) {
      // 1. Back Wall (-D/2)
      if (Math.abs(_localPt.z - -halfD) < wallPad) {
        _localPt.z = _localPt.z < -halfD ? -halfD - wallPad : -halfD + wallPad;
      }
      // 2. Front Glass Wall (+D/2)
      if (Math.abs(_localPt.z - halfD) < wallPad) {
        _localPt.z = _localPt.z > halfD ? halfD + wallPad : halfD - wallPad;
      }
      // 3. Left Wall (-W/2)
      if (Math.abs(_localPt.x - -halfW) < wallPad) {
        _localPt.x = _localPt.x < -halfW ? -halfW - wallPad : -halfW + wallPad;
      }
      // 4. Right Wall (+W/2) except open doorway z in [-0.42, +0.96]
      const inDoorOpening = _localPt.z > -0.42 && _localPt.z < 0.96;
      if (!inDoorOpening && Math.abs(_localPt.x - halfW) < wallPad) {
        _localPt.x = _localPt.x > halfW ? halfW + wallPad : halfW - wallPad;
      }

      boothGroup.localToWorld(_localPt);
      worldPos.x = _localPt.x;
      worldPos.z = _localPt.z;
    }
  };

  let prevMic = false;
  let prevRec = false;

  const updateState = (
    _dt: number,
    tSec: number,
    isMicActive: boolean,
    isRecording: boolean,
    vocalLevel: number
  ) => {
    if (isMicActive !== prevMic || isRecording !== prevRec) {
      prevMic = isMicActive;
      prevRec = isRecording;
      drawSignCanvas(isMicActive, isRecording);
    }

    if (isRecording) {
      const pulse = 0.85 + 0.35 * Math.sin(tSec * 6.0);
      micLedMat.color.setHex(0xef4444);
      micLedMat.emissive.setHex(0xef4444);
      micLedMat.emissiveIntensity = 1.4 * pulse + vocalLevel * 0.6;
      amberTrimMat.emissive.setHex(0xef4444);
      amberTrimMat.emissiveIntensity = 0.72 + vocalLevel * 0.4;
      boothSpot.color.setHex(0xffedd5);
      boothSpot.intensity = 2.4 + vocalLevel * 0.6;
    } else if (isMicActive) {
      micLedMat.color.setHex(0xf59e0b);
      micLedMat.emissive.setHex(0xf59e0b);
      micLedMat.emissiveIntensity = 1.1 + vocalLevel * 0.7;
      amberTrimMat.emissive.setHex(0xd97706);
      amberTrimMat.emissiveIntensity = 0.55 + vocalLevel * 0.35;
      boothSpot.intensity = 2.35;
    } else {
      micLedMat.color.setHex(0xf59e0b);
      micLedMat.emissive.setHex(0xf59e0b);
      micLedMat.emissiveIntensity = 0.25;
      amberTrimMat.emissive.setHex(0xd97706);
      amberTrimMat.emissiveIntensity = 0.42;
      boothSpot.intensity = 2.15;
    }
  };

  return {
    group: boothGroup,
    position: BOOTH_WORLD_POS.clone(),
    rotationY: BOOTH_ROT_Y,
    insideCamPosWorld,
    insideLookAtWorld,
    outsideCamPosWorld,
    outsideLookAtWorld,
    hitMeshes,
    isInsideBoothWorld,
    clampWalkWorld,
    updateState,
    dispose: () => {
      scene.remove(boothGroup);
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
