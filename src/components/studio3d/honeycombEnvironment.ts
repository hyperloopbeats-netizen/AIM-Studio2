import * as THREE from 'three';
import type { CouchFocusTarget, StudioLightingState } from '../../types/studio';

export interface CouchHitBinding {
  kind: 'couch';
  label: string;
}

export interface HoneycombStudioHandle {
  group: THREE.Group;
  ceilingGroup: THREE.Group;
  wallMats: THREE.MeshStandardMaterial[];
  wireMat: THREE.LineBasicMaterial;
  amberLedMat: THREE.MeshStandardMaterial;
  monitorWooferMats: THREE.MeshStandardMaterial[];
  couchHitMeshes: THREE.Mesh[];
  couchCamPosWorld: THREE.Vector3;
  couchLookTargets: Record<CouchFocusTarget, THREE.Vector3>;
  update: (tSec: number, audioLevel: number) => void;
  applyLighting: (lighting: StudioLightingState, bassLevel: number) => void;
  dispose: () => void;
}

/**
 * Sculpted 3D AIM Neon Logo Emblem (obsidian beveled hex plate + 3D neon tubes for A I M + wall wash).
 */
export function buildAimNeonEmblem(
  scale = 1,
  withPointLight = true
): { group: THREE.Group; disposables: Array<{ dispose: () => void }> } {
  const emblem = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Beveled Hexagonal Matte Obsidian Backplate
  const hexShape = new THREE.Shape();
  const hw = 2.05;
  const hh = 0.68;
  const cham = 0.34;
  hexShape.moveTo(-hw + cham, -hh);
  hexShape.lineTo(hw - cham, -hh);
  hexShape.lineTo(hw, 0);
  hexShape.lineTo(hw - cham, hh);
  hexShape.lineTo(-hw + cham, hh);
  hexShape.lineTo(-hw, 0);
  hexShape.closePath();

  const plateGeo = new THREE.ExtrudeGeometry(hexShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  const plateMat = new THREE.MeshStandardMaterial({
    color: 0x0b0c10,
    roughness: 0.42,
    metalness: 0.72,
  });
  const plateMesh = new THREE.Mesh(plateGeo, plateMat);
  plateMesh.position.z = -0.05;
  emblem.add(plateMesh);
  disposables.push(plateGeo, plateMat);

  // Thin Brushed Brass Inner Rim Ring
  const rimPts = hexShape.getPoints(6).map((p) => new THREE.Vector3(p.x * 0.94, p.y * 0.9, 0.065));
  rimPts.push(rimPts[0].clone());
  const rimCurve = new THREE.CatmullRomCurve3(rimPts, false, 'catmullrom', 0.02);
  const rimGeo = new THREE.TubeGeometry(rimCurve, 72, 0.014, 8, false);
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.55,
    roughness: 0.25,
    metalness: 0.8,
  });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  emblem.add(rimMesh);
  disposables.push(rimGeo, rimMat);

  // Brass Mounting Standoffs on 4 corners
  const standoffGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.09, 10);
  standoffGeo.rotateX(Math.PI / 2);
  const brassPinMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.28,
    metalness: 0.88,
  });
  disposables.push(standoffGeo, brassPinMat);
  [
    [-1.42, 0.48],
    [1.42, 0.48],
    [-1.42, -0.48],
    [1.42, -0.48],
  ].forEach(([sx, sy]) => {
    const pin = new THREE.Mesh(standoffGeo, brassPinMat);
    pin.position.set(sx, sy, 0.045);
    emblem.add(pin);
  });

  // 2. Neon Glass Letter Tubes ("A"  "I"  "M")
  const neonCoreMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfef08a,
    emissiveIntensity: 2.1,
    roughness: 0.12,
  });
  const neonHaloMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  const bracketMat = new THREE.MeshStandardMaterial({
    color: 0x181a20,
    roughness: 0.5,
    metalness: 0.7,
  });
  disposables.push(neonCoreMat, neonHaloMat, bracketMat);

  const strokes: Array<Array<[number, number]>> = [
    // Letter A (left)
    [
      [-1.32, -0.34],
      [-0.95, 0.36],
      [-0.58, -0.34],
    ],
    // A crossbar
    [
      [-1.16, -0.04],
      [-0.74, -0.04],
    ],
    // Letter I (center) + top/bottom serifs
    [
      [-0.18, 0.35],
      [0.18, 0.35],
    ],
    [
      [0.0, 0.35],
      [0.0, -0.34],
    ],
    [
      [-0.18, -0.34],
      [0.18, -0.34],
    ],
    // Letter M (right)
    [
      [0.56, -0.34],
      [0.56, 0.36],
      [0.95, -0.08],
      [1.34, 0.36],
      [1.34, -0.34],
    ],
  ];

  const capGeo = new THREE.CylinderGeometry(0.013, 0.013, 0.06, 8);
  capGeo.rotateX(Math.PI / 2);
  disposables.push(capGeo);

  strokes.forEach((pts) => {
    const vecs = pts.map(([x, y]) => new THREE.Vector3(x, y, 0.115));
    const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', 0.04);
    const tubeSegs = Math.max(18, pts.length * 14);
    const coreGeo = new THREE.TubeGeometry(curve, tubeSegs, 0.028, 10, false);
    const haloGeo = new THREE.TubeGeometry(curve, tubeSegs, 0.052, 10, false);
    const coreMesh = new THREE.Mesh(coreGeo, neonCoreMat);
    const haloMesh = new THREE.Mesh(haloGeo, neonHaloMat);
    emblem.add(coreMesh, haloMesh);
    disposables.push(coreGeo, haloGeo);

    // Silicone support standoffs back to obsidian plate
    pts.forEach(([px, py]) => {
      const cap = new THREE.Mesh(capGeo, bracketMat);
      cap.position.set(px, py, 0.08);
      emblem.add(cap);
    });
  });

  // Subtle decorative honeycomb crest diamond beneath I
  const jewelGeo = new THREE.OctahedronGeometry(0.055, 0);
  const jewel = new THREE.Mesh(jewelGeo, neonCoreMat);
  jewel.position.set(0, -0.5, 0.09);
  jewel.scale.set(1.2, 0.65, 0.5);
  emblem.add(jewel);
  disposables.push(jewelGeo);

  if (withPointLight) {
    const wash = new THREE.PointLight(0xf59e0b, 1.35, 7.5, 1.8);
    wash.position.set(0, 0, 0.65);
    emblem.add(wash);
  }

  emblem.scale.setScalar(scale);
  return { group: emblem, disposables };
}

export function buildHoneycombStudioEnvironment(
  scene: THREE.Scene,
  maxAnisotropy: number
): HoneycombStudioHandle {
  const group = new THREE.Group();
  scene.add(group);

  const disposables: Array<{ dispose: () => void }> = [];
  const wallMats: THREE.MeshStandardMaterial[] = [];
  const monitorWooferMats: THREE.MeshStandardMaterial[] = [];
  const couchHitMeshes: THREE.Mesh[] = [];
  const subCones: Array<{ mesh: THREE.Mesh; baseZ: number }> = [];
  const zoneLights: Array<{ light: THREE.PointLight; baseIntensity: number }> = [];
  const aimCoreMats: THREE.MeshStandardMaterial[] = [];
  const aimHaloMats: THREE.MeshBasicMaterial[] = [];
  const _warmCoolCol = new THREE.Color();
  const _coolBulbCol = new THREE.Color(0xdbeafe);
  const _warmBulbCol = new THREE.Color(0xffdca8);

  // Procedural Subtle Amber & Obsidian Honeycomb Wall Texture
  const hexCanvas = document.createElement('canvas');
  hexCanvas.width = 512;
  hexCanvas.height = 512;
  const hctx = hexCanvas.getContext('2d')!;
  hctx.fillStyle = '#090a0e';
  hctx.fillRect(0, 0, 512, 512);

  const hexR = 32;
  const dx = hexR * 1.732;
  const dy = hexR * 1.5;
  for (let row = -1; row < 14; row++) {
    for (let col = -1; col < 12; col++) {
      const cx = col * dx + (row % 2 === 0 ? 0 : dx * 0.5);
      const cy = row * dy;
      const hash = Math.abs(Math.sin(row * 17.3 + col * 31.7));

      hctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI / 3) * k + Math.PI / 6;
        const vx = cx + Math.cos(ang) * (hexR - 2.2);
        const vy = cy + Math.sin(ang) * (hexR - 2.2);
        if (k === 0) hctx.moveTo(vx, vy);
        else hctx.lineTo(vx, vy);
      }
      hctx.closePath();

      if (hash > 0.87) {
        hctx.fillStyle = '#92400e';
        hctx.fill();
        hctx.strokeStyle = 'rgba(245, 158, 11, 0.62)';
        hctx.lineWidth = 1.8;
        hctx.stroke();
      } else if (hash > 0.64) {
        hctx.fillStyle = '#12151d';
        hctx.fill();
        hctx.strokeStyle = 'rgba(217, 119, 6, 0.24)';
        hctx.lineWidth = 1.4;
        hctx.stroke();
      } else {
        hctx.fillStyle = '#0c0e13';
        hctx.fill();
        hctx.strokeStyle = 'rgba(63, 63, 70, 0.34)';
        hctx.lineWidth = 1.2;
        hctx.stroke();
      }
    }
  }

  const hexWallTex = new THREE.CanvasTexture(hexCanvas);
  hexWallTex.colorSpace = THREE.SRGBColorSpace;
  hexWallTex.wrapS = THREE.RepeatWrapping;
  hexWallTex.wrapT = THREE.RepeatWrapping;
  hexWallTex.repeat.set(5, 3);
  hexWallTex.anisotropy = maxAnisotropy;
  disposables.push(hexWallTex);

  // Subtle Acoustic Slate Honeycomb Floor Texture
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fctx = floorCanvas.getContext('2d')!;
  fctx.fillStyle = '#111319';
  fctx.fillRect(0, 0, 512, 512);
  for (let row = -1; row < 12; row++) {
    for (let col = -1; col < 10; col++) {
      const cx = col * 60 + (row % 2 === 0 ? 0 : 30);
      const cy = row * 52;
      fctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI / 3) * k + Math.PI / 6;
        const vx = cx + Math.cos(ang) * 28;
        const vy = cy + Math.sin(ang) * 28;
        if (k === 0) fctx.moveTo(vx, vy);
        else fctx.lineTo(vx, vy);
      }
      fctx.closePath();
      fctx.fillStyle = (row + col) % 3 === 0 ? '#161922' : '#12141b';
      fctx.fill();
      fctx.strokeStyle = 'rgba(217, 119, 6, 0.16)';
      fctx.lineWidth = 1.2;
      fctx.stroke();
    }
  }

  const floorTex = new THREE.CanvasTexture(floorCanvas);
  floorTex.colorSpace = THREE.SRGBColorSpace;
  floorTex.wrapS = THREE.RepeatWrapping;
  floorTex.wrapT = THREE.RepeatWrapping;
  floorTex.repeat.set(7, 7);
  floorTex.anisotropy = maxAnisotropy;
  disposables.push(floorTex);

  // Studio Floor Plane (trimmed strictly to interior bounds x: -12.8..+12.8, z: -7.8..+9.2 — no exterior balcony!)
  const floorGeo = new THREE.PlaneGeometry(25.6, 17.0);
  const floorMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughness: 0.72,
    metalness: 0.12,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, 0.7);
  floor.receiveShadow = true;
  group.add(floor);
  disposables.push(floorGeo, floorMat);

  // Raised Hexagonal Studio Center Mix Carpet / Island
  const mixPadGeo = new THREE.CylinderGeometry(3.25, 3.35, 0.03, 6);
  const mixPadMat = new THREE.MeshStandardMaterial({
    color: 0x0d0f15,
    roughness: 0.88,
    metalness: 0.08,
  });
  const mixPad = new THREE.Mesh(mixPadGeo, mixPadMat);
  mixPad.position.set(0, 0.015, 0.2);
  mixPad.receiveShadow = true;
  group.add(mixPad);

  const amberLedMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.48,
    roughness: 0.3,
  });
  const mixPadRimGeo = new THREE.CylinderGeometry(3.38, 3.38, 0.018, 6, 1, true);
  const mixPadRim = new THREE.Mesh(mixPadRimGeo, amberLedMat);
  mixPadRim.position.set(0, 0.022, 0.2);
  group.add(mixPadRim);
  disposables.push(mixPadGeo, mixPadMat, amberLedMat, mixPadRimGeo);

  // Subtle Ambient Acoustic Studio Side, Angled Front-Corner & Solid Back Walls (X-Ray Compatible; z=-7.8 is 51st-Floor Panoramic Glass!)
  const wireMat = new THREE.LineBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.0,
  });
  disposables.push(wireMat);

  const wallDefs = [
    { x: -12.8, y: 3.4, z: 2.0, w: 14.4, h: 6.8, d: 0.24, rotY: Math.PI / 2 },
    { x: 12.8, y: 3.4, z: 2.0, w: 14.4, h: 6.8, d: 0.24, rotY: -Math.PI / 2 },
    { x: -11.2, y: 3.4, z: -5.4, w: 5.4, h: 6.8, d: 0.24, rotY: Math.PI * 0.25 },
    { x: 11.2, y: 3.4, z: -5.4, w: 5.4, h: 6.8, d: 0.24, rotY: -Math.PI * 0.25 },
    { x: 0, y: 3.4, z: 9.2, w: 25.8, h: 6.8, d: 0.26, rotY: 0 },
  ];

  wallDefs.forEach((wd) => {
    const geo = new THREE.BoxGeometry(wd.w, wd.h, wd.d);
    const mat = new THREE.MeshStandardMaterial({
      map: hexWallTex,
      roughness: 0.78,
      metalness: 0.14,
      transparent: true,
      opacity: 1.0,
    });
    wallMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(wd.x, wd.y, wd.z);
    mesh.rotation.y = wd.rotY;
    mesh.receiveShadow = true;
    group.add(mesh);

    const eGeo = new THREE.EdgesGeometry(geo);
    const eLines = new THREE.LineSegments(eGeo, wireMat);
    eLines.position.copy(mesh.position);
    eLines.rotation.copy(mesh.rotation);
    group.add(eLines);

    disposables.push(geo, mat, eGeo);
  });

  // Back Wall -> 51st-Floor Floor-to-Ceiling Downtown Toronto Panoramic Glass Curtain Wall (z = -7.8)
  const steelFrameMat = new THREE.MeshStandardMaterial({
    color: 0x11131a,
    roughness: 0.36,
    metalness: 0.84,
  });
  const backWindowGlassMat = new THREE.MeshStandardMaterial({
    color: 0xbfdbfe,
    transparent: true,
    opacity: 0.08,
    roughness: 0.08,
    metalness: 0.15,
    depthWrite: false,
  });
  const kneeWallBackGeo = new THREE.BoxGeometry(18.2, 0.24, 0.24);
  const kneeWallBack = new THREE.Mesh(kneeWallBackGeo, steelFrameMat);
  kneeWallBack.position.set(0, 0.12, -7.8);
  group.add(kneeWallBack);

  const lintelGeo = new THREE.BoxGeometry(18.2, 0.58, 0.28);
  const lintel = new THREE.Mesh(lintelGeo, steelFrameMat);
  lintel.position.set(0, 6.71, -7.8);
  group.add(lintel);

  const pierGeo = new THREE.BoxGeometry(1.7, 6.8, 0.26);
  [-8.25, 8.25].forEach((px) => {
    const pier = new THREE.Mesh(pierGeo, steelFrameMat);
    pier.position.set(px, 3.4, -7.8);
    group.add(pier);
  });

  const mullionGeo = new THREE.BoxGeometry(0.11, 6.24, 0.18);
  [-3.6, 0, 3.6].forEach((mx) => {
    const mullion = new THREE.Mesh(mullionGeo, steelFrameMat);
    mullion.position.set(mx, 3.34, -7.8);
    group.add(mullion);
  });

  const windowGlassGeo = new THREE.PlaneGeometry(14.8, 6.2);
  const windowGlass = new THREE.Mesh(windowGlassGeo, backWindowGlassMat);
  windowGlass.position.set(0, 3.32, -7.78);
  windowGlass.renderOrder = 2;
  group.add(windowGlass);

  disposables.push(
    steelFrameMat,
    backWindowGlassMat,
    kneeWallBackGeo,
    lintelGeo,
    pierGeo,
    mullionGeo,
    windowGlassGeo
  );

  // Recessed Matte-Obsidian Wall-Wash Blades along widened side walls
  const bladeFrameGeo = new THREE.BoxGeometry(0.18, 4.1, 0.12);
  const bladeGlowGeo = new THREE.BoxGeometry(0.055, 3.85, 0.04);
  const bladeFrameMat = new THREE.MeshStandardMaterial({
    color: 0x0f1116,
    roughness: 0.45,
    metalness: 0.7,
  });
  const bladeWashMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    emissive: 0xb45309,
    emissiveIntensity: 0.42,
    roughness: 0.3,
  });
  disposables.push(bladeFrameGeo, bladeGlowGeo, bladeFrameMat, bladeWashMat);

  const wallBlades: Array<{ x: number; z: number; rotY: number }> = [
    { x: -12.6, z: -1.8, rotY: Math.PI / 2 },
    { x: -12.6, z: 3.6, rotY: Math.PI / 2 },
    { x: 12.6, z: -1.8, rotY: -Math.PI / 2 },
    { x: 12.6, z: 3.6, rotY: -Math.PI / 2 },
  ];
  wallBlades.forEach((wb) => {
    const bGroup = new THREE.Group();
    bGroup.position.set(wb.x, 2.35, wb.z);
    bGroup.rotation.y = wb.rotY;
    const frame = new THREE.Mesh(bladeFrameGeo, bladeFrameMat);
    const glow = new THREE.Mesh(bladeGlowGeo, bladeWashMat);
    glow.position.z = 0.055;
    bGroup.add(frame, glow);
    group.add(bGroup);
  });

  // Corner Acoustic Bass Traps (real recording control-room treatment)
  const trapGeo = new THREE.CylinderGeometry(0.68, 0.68, 4.6, 3);
  const trapMat = new THREE.MeshStandardMaterial({
    color: 0x15171e,
    roughness: 0.9,
    metalness: 0.05,
  });
  const trapTrimGeo = new THREE.BoxGeometry(0.14, 4.62, 0.04);
  const trapWalnutMat = new THREE.MeshStandardMaterial({
    color: 0x3b2314,
    roughness: 0.55,
    metalness: 0.08,
  });
  disposables.push(trapGeo, trapMat, trapTrimGeo, trapWalnutMat);
  [
    { x: 10.6, z: -4.9, rotY: -Math.PI * 0.75 },
    { x: 12.1, z: 7.9, rotY: Math.PI * 0.75 },
    { x: -12.1, z: 7.9, rotY: -Math.PI * 0.25 },
  ].forEach((bt) => {
    const trap = new THREE.Mesh(trapGeo, trapMat);
    trap.position.set(bt.x, 2.3, bt.z);
    trap.rotation.y = bt.rotY;
    group.add(trap);

    const trim = new THREE.Mesh(trapTrimGeo, trapWalnutMat);
    trim.position.set(bt.x, 2.3, bt.z);
    trim.rotation.y = bt.rotY;
    group.add(trim);
  });

  // Overhead Suspended Acoustic Cloud directly over Mix Position (subtle cove rim)
  const cloudGroup = new THREE.Group();
  cloudGroup.position.set(0, 5.2, -0.35);
  group.add(cloudGroup);

  const cloudBodyGeo = new THREE.CylinderGeometry(2.65, 2.8, 0.16, 6);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0x14171f,
    roughness: 0.88,
    metalness: 0.08,
  });
  const cloudMesh = new THREE.Mesh(cloudBodyGeo, cloudMat);
  cloudGroup.add(cloudMesh);

  const cloudRimGeo = new THREE.CylinderGeometry(2.83, 2.83, 0.03, 6, 1, true);
  const cloudRim = new THREE.Mesh(cloudRimGeo, bladeWashMat);
  cloudRim.position.y = -0.06;
  cloudGroup.add(cloudRim);
  disposables.push(cloudBodyGeo, cloudMat, cloudRimGeo);

  // Studio Acoustic Ceiling Group (hidden automatically in Top-Down view)
  const ceilingGroup = new THREE.Group();
  group.add(ceilingGroup);

  const ceilingGeo = new THREE.BoxGeometry(25.6, 0.16, 17.0);
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d12,
    roughness: 0.85,
    metalness: 0.12,
  });
  const ceilingMesh = new THREE.Mesh(ceilingGeo, ceilingMat);
  ceilingMesh.position.set(0, 6.85, 0.7);
  ceilingGroup.add(ceilingMesh);

  const slatGeo = new THREE.BoxGeometry(24.6, 0.06, 0.14);
  const slatMat = new THREE.MeshStandardMaterial({
    color: 0x2a1a10,
    roughness: 0.62,
    metalness: 0.1,
  });
  for (let sz = -6.8; sz <= 8.2; sz += 1.5) {
    const slat = new THREE.Mesh(slatGeo, slatMat);
    slat.position.set(0, 6.74, sz);
    ceilingGroup.add(slat);
  }

  // Subtle Perimeter Amber Ceiling Cove Strip
  const coveFrontGeo = new THREE.BoxGeometry(24.8, 0.03, 0.04);
  const coveSideGeo = new THREE.BoxGeometry(0.04, 0.03, 16.4);
  [-7.55, 8.95].forEach((cz) => {
    const cove = new THREE.Mesh(coveFrontGeo, amberLedMat);
    cove.position.set(0, 6.74, cz);
    ceilingGroup.add(cove);
  });
  [-12.55, 12.55].forEach((cx) => {
    const cove = new THREE.Mesh(coveSideGeo, amberLedMat);
    cove.position.set(cx, 6.74, 0.7);
    ceilingGroup.add(cove);
  });

  // Recessed Architectural Ceiling Can Downlights + Real Illumination
  const canHousingGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.08, 16);
  const canHousingMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.36,
    metalness: 0.76,
  });
  const canBulbGeo = new THREE.CircleGeometry(0.18, 16);
  canBulbGeo.rotateX(Math.PI / 2);
  const canBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: 0xfde68a,
    emissiveIntensity: 1.85,
    roughness: 0.15,
  });

  const downlightPositions: Array<[number, number, number]> = [
    [0, 6.73, -1.3], // SSL & Tri-Monitors
    [-5.2, 6.73, 0.9], // Left Racks + Glass Piano
    [5.2, 6.73, 0.9], // Right Racks
    [5.4, 6.73, 6.2], // Client Lounge Couch + Spectral Pedestal
    [-8.6, 6.73, 5.4], // Back-Left Recording Booth Corner
    [-2.2, 6.73, 7.6], // Entry Door + Walkway
  ];
  downlightPositions.forEach(([lx, ly, lz]) => {
    const housing = new THREE.Mesh(canHousingGeo, canHousingMat);
    housing.position.set(lx, ly, lz);
    const bulb = new THREE.Mesh(canBulbGeo, canBulbMat);
    bulb.position.set(lx, ly - 0.042, lz);
    ceilingGroup.add(housing, bulb);
  });

  // Consolidated 2 Studio Zone PointLights (keeps total scene lights at 6 for 120 FPS)
  const frontZoneLight = new THREE.PointLight(0xffedd5, 2.2, 18.5, 1.45);
  frontZoneLight.position.set(0, 6.35, -0.6);
  group.add(frontZoneLight);
  zoneLights.push({ light: frontZoneLight, baseIntensity: 2.2 });

  const loungeZoneLight = new THREE.PointLight(0xffe8c8, 1.85, 18.0, 1.45);
  loungeZoneLight.position.set(2.8, 6.35, 5.8);
  group.add(loungeZoneLight);
  zoneLights.push({ light: loungeZoneLight, baseIntensity: 1.85 });

  disposables.push(
    ceilingGeo,
    ceilingMat,
    slatGeo,
    slatMat,
    coveFrontGeo,
    coveSideGeo,
    canHousingGeo,
    canHousingMat,
    canBulbGeo,
    canBulbMat
  );

  // Acoustic Studio Entry Door on Back Wall (x = -2.2, z = 9.06)
  const doorGroup = new THREE.Group();
  doorGroup.position.set(-2.2, 0, 9.06);
  group.add(doorGroup);

  const doorFrameMat = new THREE.MeshStandardMaterial({
    color: 0x101218,
    roughness: 0.36,
    metalness: 0.8,
  });
  const doorSlabMat = new THREE.MeshStandardMaterial({
    color: 0x3b2314,
    roughness: 0.48,
    metalness: 0.1,
  });
  const doorHandleMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.22,
    metalness: 0.9,
  });
  const doorWindowMat = new THREE.MeshStandardMaterial({
    color: 0xbae6fd,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.18,
    transparent: true,
    opacity: 0.48,
    roughness: 0.16,
  });

  const dfLeftGeo = new THREE.BoxGeometry(0.14, 3.05, 0.18);
  const dfTopGeo = new THREE.BoxGeometry(1.76, 0.14, 0.18);
  const doorLeafGeo = new THREE.BoxGeometry(1.44, 2.9, 0.11);
  const doorGlassGeo = new THREE.BoxGeometry(0.24, 1.55, 0.13);
  const doorHandleGeo = new THREE.BoxGeometry(0.22, 0.04, 0.09);

  const dfLeft = new THREE.Mesh(dfLeftGeo, doorFrameMat);
  dfLeft.position.set(-0.81, 1.525, 0);
  const dfRight = new THREE.Mesh(dfLeftGeo, doorFrameMat);
  dfRight.position.set(0.81, 1.525, 0);
  const dfTop = new THREE.Mesh(dfTopGeo, doorFrameMat);
  dfTop.position.set(0, 3.05, 0);
  const doorLeaf = new THREE.Mesh(doorLeafGeo, doorSlabMat);
  doorLeaf.position.set(0, 1.45, 0);
  const doorVisionGlass = new THREE.Mesh(doorGlassGeo, doorWindowMat);
  doorVisionGlass.position.set(0.32, 1.72, -0.01);
  const doorHandle = new THREE.Mesh(doorHandleGeo, doorHandleMat);
  doorHandle.position.set(-0.5, 1.12, -0.09);

  const doorSignGeo = new THREE.BoxGeometry(0.76, 0.18, 0.06);
  const doorSign = new THREE.Mesh(doorSignGeo, doorFrameMat);
  doorSign.position.set(0, 3.28, -0.02);
  const doorLedGeo = new THREE.BoxGeometry(0.62, 0.055, 0.02);
  const doorLed = new THREE.Mesh(doorLedGeo, amberLedMat);
  doorLed.position.set(0, 3.28, -0.055);
  doorGroup.add(
    dfLeft,
    dfRight,
    dfTop,
    doorLeaf,
    doorVisionGlass,
    doorHandle,
    doorSign,
    doorLed
  );
  disposables.push(
    doorFrameMat,
    doorSlabMat,
    doorHandleMat,
    doorWindowMat,
    dfLeftGeo,
    dfTopGeo,
    doorLeafGeo,
    doorGlassGeo,
    doorHandleGeo,
    doorSignGeo,
    doorLedGeo
  );

  // Back-Right Client Lounge: Tufted Leather Couch + Smoked Glass Coffee Table (x = 5.4, z = 7.45)
  const loungeGroup = new THREE.Group();
  loungeGroup.position.set(5.4, 0, 7.45);
  group.add(loungeGroup);

  const couchLeatherMat = new THREE.MeshStandardMaterial({
    color: 0x181a21,
    roughness: 0.44,
    metalness: 0.14,
  });
  const couchAccentMat = new THREE.MeshStandardMaterial({
    color: 0x92400e,
    roughness: 0.48,
    metalness: 0.12,
  });
  const legChromeMat = new THREE.MeshStandardMaterial({
    color: 0xd4d4d8,
    roughness: 0.2,
    metalness: 0.9,
  });

  const couchPlinthGeo = new THREE.BoxGeometry(3.48, 0.22, 1.18);
  const couchSeatGeo = new THREE.BoxGeometry(0.98, 0.2, 0.94);
  const couchBackGeo = new THREE.BoxGeometry(3.48, 0.72, 0.26);
  const couchArmGeo = new THREE.BoxGeometry(0.24, 0.48, 1.18);
  const couchLegGeo = new THREE.CylinderGeometry(0.032, 0.024, 0.14, 10);

  const couchPlinth = new THREE.Mesh(couchPlinthGeo, couchAccentMat);
  couchPlinth.position.set(0, 0.25, 0);
  couchPlinth.castShadow = true;
  couchPlinth.receiveShadow = true;
  loungeGroup.add(couchPlinth);

  [-1.02, 0, 1.02].forEach((cx) => {
    const cushion = new THREE.Mesh(couchSeatGeo, couchLeatherMat);
    cushion.position.set(cx, 0.45, -0.05);
    cushion.castShadow = true;
    loungeGroup.add(cushion);
  });

  const couchBack = new THREE.Mesh(couchBackGeo, couchLeatherMat);
  couchBack.position.set(0, 0.72, 0.46);
  couchBack.castShadow = true;
  loungeGroup.add(couchBack);

  [-1.62, 1.62].forEach((ax) => {
    const arm = new THREE.Mesh(couchArmGeo, couchLeatherMat);
    arm.position.set(ax, 0.54, 0);
    arm.castShadow = true;
    loungeGroup.add(arm);
  });

  [
    [-1.6, 0.46],
    [1.6, 0.46],
    [-1.6, -0.46],
    [1.6, -0.46],
  ].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(couchLegGeo, legChromeMat);
    leg.position.set(lx, 0.07, lz);
    loungeGroup.add(leg);
  });

  // Low Smoked Glass Coffee Table right in front of couch (local z = -1.25 -> world z = 6.2)
  const coffeeFrameGeo = new THREE.BoxGeometry(1.88, 0.05, 0.86);
  const coffeeGlassGeo = new THREE.BoxGeometry(1.78, 0.03, 0.76);
  const coffeeLegGeo = new THREE.BoxGeometry(0.06, 0.36, 0.06);
  const coffeeGlassMat = new THREE.MeshStandardMaterial({
    color: 0x93c5fd,
    transparent: true,
    opacity: 0.34,
    roughness: 0.1,
    metalness: 0.25,
  });
  const coffeeFrame = new THREE.Mesh(coffeeFrameGeo, doorFrameMat);
  coffeeFrame.position.set(0, 0.36, -1.25);
  const coffeeGlass = new THREE.Mesh(coffeeGlassGeo, coffeeGlassMat);
  coffeeGlass.position.set(0, 0.39, -1.25);
  loungeGroup.add(coffeeFrame, coffeeGlass);
  [
    [-0.86, -1.62],
    [0.86, -1.62],
    [-0.86, -0.88],
    [0.86, -0.88],
  ].forEach(([tx, tz]) => {
    const leg = new THREE.Mesh(coffeeLegGeo, legChromeMat);
    leg.position.set(tx, 0.18, tz);
    loungeGroup.add(leg);
  });

  // Invisible tap-to-sit collider on the Client Lounge Leather Couch
  const couchHitGeo = new THREE.BoxGeometry(3.6, 1.25, 1.35);
  const couchHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const couchHit = new THREE.Mesh(couchHitGeo, couchHitMat);
  couchHit.position.set(0, 0.65, 0.02);
  couchHit.userData.binding = {
    kind: 'couch',
    label: 'Client Lounge Couch',
  } satisfies CouchHitBinding;
  loungeGroup.add(couchHit);
  couchHitMeshes.push(couchHit);
  disposables.push(couchHitGeo, couchHitMat);

  disposables.push(
    couchLeatherMat,
    couchAccentMat,
    legChromeMat,
    couchPlinthGeo,
    couchSeatGeo,
    couchBackGeo,
    couchArmGeo,
    couchLegGeo,
    coffeeFrameGeo,
    coffeeGlassGeo,
    coffeeLegGeo,
    coffeeGlassMat
  );

  // Neon-Framed Animated Holographic Painting mounted above Couch (x = 5.4, y = 3.15, z = 9.02)
  const holoCanvas = document.createElement('canvas');
  holoCanvas.width = 512;
  holoCanvas.height = 288;
  const holoCtx = holoCanvas.getContext('2d')!;
  const holoTex = new THREE.CanvasTexture(holoCanvas);
  holoTex.colorSpace = THREE.SRGBColorSpace;
  holoTex.anisotropy = maxAnisotropy;

  const paintGroup = new THREE.Group();
  paintGroup.position.set(5.4, 3.15, 9.02);
  paintGroup.rotation.y = Math.PI;
  group.add(paintGroup);

  const paintBackGeo = new THREE.BoxGeometry(3.48, 2.02, 0.08);
  const paintArtGeo = new THREE.PlaneGeometry(3.26, 1.82);
  const paintArtMat = new THREE.MeshStandardMaterial({
    map: holoTex,
    emissive: 0xffffff,
    emissiveMap: holoTex,
    emissiveIntensity: 0.92,
    roughness: 0.18,
    metalness: 0.25,
  });
  const neonHGeo = new THREE.BoxGeometry(3.46, 0.045, 0.05);
  const neonVGeo = new THREE.BoxGeometry(0.045, 1.98, 0.05);
  const holoCyanLedMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x06b6d4,
    emissiveIntensity: 1.55,
    roughness: 0.18,
  });

  const paintBack = new THREE.Mesh(paintBackGeo, doorFrameMat);
  const paintArt = new THREE.Mesh(paintArtGeo, paintArtMat);
  paintArt.position.z = 0.045;
  const neonTop = new THREE.Mesh(neonHGeo, amberLedMat);
  neonTop.position.set(0, 0.98, 0.055);
  const neonBot = new THREE.Mesh(neonHGeo, holoCyanLedMat);
  neonBot.position.set(0, -0.98, 0.055);
  const neonLeft = new THREE.Mesh(neonVGeo, amberLedMat);
  neonLeft.position.set(-1.71, 0, 0.055);
  const neonRight = new THREE.Mesh(neonVGeo, holoCyanLedMat);
  neonRight.position.set(1.71, 0, 0.055);
  paintGroup.add(paintBack, paintArt, neonTop, neonBot, neonLeft, neonRight);

  disposables.push(
    holoTex,
    paintBackGeo,
    paintArtGeo,
    paintArtMat,
    neonHGeo,
    neonVGeo,
    holoCyanLedMat
  );

  let lastHoloDraw = -10;
  const drawHoloPainting = (tSec: number, audioLevel: number) => {
    if (tSec - lastHoloDraw < 0.055) return;
    lastHoloDraw = tSec;
    const w = 512;
    const h = 288;
    const grad = holoCtx.createLinearGradient(0, 0, w, h);
    const shift = (Math.sin(tSec * 0.7) + 1) * 0.5;
    grad.addColorStop(0, '#070b14');
    grad.addColorStop(0.45, shift > 0.5 ? '#1e1b4b' : '#0f172a');
    grad.addColorStop(1, '#271206');
    holoCtx.fillStyle = grad;
    holoCtx.fillRect(0, 0, w, h);

    // Holographic perspective grid
    holoCtx.strokeStyle = 'rgba(34, 211, 238, 0.24)';
    holoCtx.lineWidth = 1;
    for (let r = 0; r <= 6; r++) {
      const y = 176 + Math.pow(r / 6, 1.55) * 108;
      holoCtx.beginPath();
      holoCtx.moveTo(0, y);
      holoCtx.lineTo(w, y);
      holoCtx.stroke();
    }
    for (let c = -6; c <= 6; c++) {
      holoCtx.beginPath();
      holoCtx.moveTo(w * 0.5 + c * 18, 176);
      holoCtx.lineTo(w * 0.5 + c * 68, h);
      holoCtx.stroke();
    }

    // Iridescent Holographic Prism Sun & Audio Waves
    const sunR = 52 + audioLevel * 18;
    const sunGrad = holoCtx.createRadialGradient(w * 0.5, 118, 8, w * 0.5, 118, sunR * 1.45);
    sunGrad.addColorStop(0, 'rgba(253, 224, 71, 0.92)');
    sunGrad.addColorStop(0.5, 'rgba(245, 158, 11, 0.52)');
    sunGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    holoCtx.fillStyle = sunGrad;
    holoCtx.beginPath();
    holoCtx.arc(w * 0.5, 118, sunR * 1.45, 0, Math.PI * 2);
    holoCtx.fill();

    for (let k = 0; k < 3; k++) {
      holoCtx.strokeStyle = k === 0 ? '#22d3ee' : k === 1 ? '#f59e0b' : '#f472b6';
      holoCtx.lineWidth = 2.4;
      holoCtx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const norm = x / w;
        const y =
          122 +
          Math.sin(norm * 10 + tSec * (1.8 + k * 0.4) + k * 1.5) *
            (18 + audioLevel * 28) *
            Math.sin(norm * Math.PI);
        if (x === 0) holoCtx.moveTo(x, y);
        else holoCtx.lineTo(x, y);
      }
      holoCtx.stroke();
    }
    holoCtx.fillStyle = 'rgba(226, 232, 240, 0.72)';
    holoCtx.font = '700 13px "IBM Plex Mono", monospace';
    holoCtx.textAlign = 'center';
    holoCtx.fillText('AIM TORONTO 51 · HOLOGRAM SERIES', w * 0.5, 28);
    holoTex.needsUpdate = true;
    paintArtMat.emissiveIntensity = 0.85 + audioLevel * 0.45;
  };
  drawHoloPainting(0, 0);

  // Sculpted 3D AIM Neon Logo Emblem crowning the top transom above Toronto Window
  const backWallAim = buildAimNeonEmblem(0.92, false);
  backWallAim.group.position.set(0, 6.68, -7.52);
  group.add(backWallAim.group);
  backWallAim.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mat = mesh.material;
    if (mat instanceof THREE.MeshStandardMaterial && mat.emissiveIntensity > 1.5) {
      if (!aimCoreMats.includes(mat)) aimCoreMats.push(mat);
    } else if (mat instanceof THREE.MeshBasicMaterial && mat.transparent) {
      if (!aimHaloMats.includes(mat)) aimHaloMats.push(mat);
    }
  });
  disposables.push(...backWallAim.disposables);

  // Twin Towering Live Main Monitor Speaker Walls flanking the Back Glass Window
  const wallCabGeo = new THREE.BoxGeometry(2.1, 4.75, 1.25);
  const wallBaffleGeo = new THREE.BoxGeometry(1.94, 4.55, 0.06);
  const wallCabMat = new THREE.MeshStandardMaterial({
    color: 0x0d0f15,
    roughness: 0.48,
    metalness: 0.36,
  });
  const wallBaffleMat = new THREE.MeshStandardMaterial({
    color: 0x161922,
    roughness: 0.55,
    metalness: 0.28,
  });
  const wallTrimGeo = new THREE.BoxGeometry(2.14, 0.045, 0.08);
  const sub18SurroundGeo = new THREE.TorusGeometry(0.42, 0.032, 12, 28);
  const sub18ConeGeo = new THREE.CylinderGeometry(0.39, 0.14, 0.12, 28);
  sub18ConeGeo.rotateX(Math.PI / 2);
  const mid10SurroundGeo = new THREE.TorusGeometry(0.24, 0.022, 10, 24);
  const mid10ConeGeo = new THREE.CylinderGeometry(0.22, 0.08, 0.08, 24);
  mid10ConeGeo.rotateX(Math.PI / 2);
  const hornMouthGeo = new THREE.BoxGeometry(0.56, 0.28, 0.12);
  const hornThroatMat = new THREE.MeshStandardMaterial({
    color: 0xd4a359,
    roughness: 0.24,
    metalness: 0.88,
  });

  disposables.push(
    wallCabGeo,
    wallBaffleGeo,
    wallCabMat,
    wallBaffleMat,
    wallTrimGeo,
    sub18SurroundGeo,
    sub18ConeGeo,
    mid10SurroundGeo,
    mid10ConeGeo,
    hornMouthGeo,
    hornThroatMat
  );

  [-8.55, 8.55].forEach((swx) => {
    const wallGroup = new THREE.Group();
    wallGroup.position.set(swx, 2.38, -6.75);
    wallGroup.rotation.y = swx < 0 ? 0.32 : -0.32;
    group.add(wallGroup);

    const cab = new THREE.Mesh(wallCabGeo, wallCabMat);
    cab.castShadow = true;
    cab.receiveShadow = true;
    wallGroup.add(cab);

    const baffle = new THREE.Mesh(wallBaffleGeo, wallBaffleMat);
    baffle.position.set(0, 0, 0.61);
    wallGroup.add(baffle);

    const topTrim = new THREE.Mesh(wallTrimGeo, amberLedMat);
    topTrim.position.set(0, 2.36, 0.61);
    const botTrim = new THREE.Mesh(wallTrimGeo, amberLedMat);
    botTrim.position.set(0, -2.36, 0.61);
    wallGroup.add(topTrim, botTrim);

    // Dual 18" Subwoofers (bottom stack)
    [-1.48, -0.35].forEach((sy) => {
      const surr = new THREE.Mesh(sub18SurroundGeo, amberLedMat);
      surr.position.set(0, sy, 0.65);
      const wMat = new THREE.MeshStandardMaterial({
        color: 0x1a1c24,
        emissive: 0xd97706,
        emissiveIntensity: 0.08,
        roughness: 0.42,
        metalness: 0.35,
      });
      monitorWooferMats.push(wMat);
      disposables.push(wMat);
      const cone = new THREE.Mesh(sub18ConeGeo, wMat);
      cone.position.set(0, sy, 0.62);
      subCones.push({ mesh: cone, baseZ: 0.62 });
      wallGroup.add(surr, cone);
    });

    // Dual 10" Kevlar Mids (middle stack)
    [-0.48, 0.48].forEach((mx) => {
      const mSurr = new THREE.Mesh(mid10SurroundGeo, hornThroatMat);
      mSurr.position.set(mx, 0.72, 0.65);
      const mMat = new THREE.MeshStandardMaterial({
        color: 0x26231a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.1,
        roughness: 0.38,
        metalness: 0.4,
      });
      monitorWooferMats.push(mMat);
      disposables.push(mMat);
      const mCone = new THREE.Mesh(mid10ConeGeo, mMat);
      mCone.position.set(mx, 0.72, 0.62);
      wallGroup.add(mSurr, mCone);
    });

    // Dual Brushed Aluminum Compression Horn Waveguides (top stack)
    [-0.45, 0.45].forEach((hx) => {
      const horn = new THREE.Mesh(hornMouthGeo, hornThroatMat);
      horn.position.set(hx, 1.56, 0.62);
      wallGroup.add(horn);
    });
  });

  // Compact Desk-Flanking Near Subwoofers
  const subCabGeo = new THREE.BoxGeometry(0.88, 0.95, 0.78);
  const subCabMat = new THREE.MeshStandardMaterial({
    color: 0x101218,
    roughness: 0.54,
    metalness: 0.35,
  });
  const wooferGeo = new THREE.CylinderGeometry(0.28, 0.2, 0.08, 24);
  wooferGeo.rotateX(Math.PI / 2);

  [-4.15, 4.15].forEach((sx) => {
    const sub = new THREE.Mesh(subCabGeo, subCabMat);
    sub.position.set(sx, 0.48, -2.1);
    sub.castShadow = true;
    sub.receiveShadow = true;
    group.add(sub);

    const wMat = new THREE.MeshStandardMaterial({
      color: 0x1c1e26,
      emissive: 0xd97706,
      emissiveIntensity: 0.08,
      roughness: 0.4,
      metalness: 0.35,
    });
    monitorWooferMats.push(wMat);
    disposables.push(wMat);

    const cone = new THREE.Mesh(wooferGeo, wMat);
    cone.position.set(sx, 0.5, -1.7);
    subCones.push({ mesh: cone, baseZ: -1.7 });
    group.add(cone);
  });
  disposables.push(subCabGeo, subCabMat, wooferGeo);

  let accentMultiplier = 0.85;
  const drawHoloPaintingWithDimmer = (tSec: number, audioLevel: number) => {
    drawHoloPainting(tSec, audioLevel);
    paintArtMat.emissiveIntensity = (0.72 + audioLevel * 0.45) * (0.2 + accentMultiplier * 0.85);
  };

  const applyLighting = (lighting: StudioLightingState, bassLevel: number) => {
    const master = Math.max(0.05, Math.min(1.5, lighting.masterDimmer));
    const amb = Math.max(0, Math.min(1.5, lighting.ambientLevel));
    const accent = Math.max(0, Math.min(1.5, lighting.accentGlow));
    const warmth = Math.max(0, Math.min(1, lighting.warmth));
    accentMultiplier = master * accent;

    _warmCoolCol.copy(_coolBulbCol).lerp(_warmBulbCol, warmth);

    for (let i = 0; i < zoneLights.length; i++) {
      zoneLights[i].light.intensity = zoneLights[i].baseIntensity * master * amb;
      zoneLights[i].light.color.copy(_warmCoolCol);
    }

    canBulbMat.emissive.copy(_warmCoolCol);
    canBulbMat.emissiveIntensity = (0.25 + 1.85 * amb) * master;

    amberLedMat.emissiveIntensity = (0.12 + 0.55 * accent) * master;
    bladeWashMat.emissiveIntensity = (0.1 + 0.48 * accent) * master;
    holoCyanLedMat.emissiveIntensity = (0.18 + 1.45 * accent) * master;

    for (let i = 0; i < aimCoreMats.length; i++) {
      aimCoreMats[i].emissiveIntensity = (0.35 + 1.85 * accent) * master;
    }
    for (let i = 0; i < aimHaloMats.length; i++) {
      aimHaloMats[i].opacity = 0.08 + 0.28 * accent * master;
    }

    // Physical Subwoofer Cone Excursion driven by real bass telemetry
    const excursion = Math.min(0.048, bassLevel * 0.058);
    for (let i = 0; i < subCones.length; i++) {
      subCones[i].mesh.position.z = subCones[i].baseZ + excursion;
    }
  };

  const couchCamPosWorld = new THREE.Vector3(5.4, 1.34, 7.18);
  const couchLookTargets: Record<CouchFocusTarget, THREE.Vector3> = {
    studio: new THREE.Vector3(0, 1.25, -1.65),
    spectral: new THREE.Vector3(5.4, 1.38, 4.45),
    skyline: new THREE.Vector3(-1.8, 2.0, -28.0),
  };

  return {
    group,
    ceilingGroup,
    wallMats,
    wireMat,
    amberLedMat,
    monitorWooferMats,
    couchHitMeshes,
    couchCamPosWorld,
    couchLookTargets,
    update: drawHoloPaintingWithDimmer,
    applyLighting,
    dispose: () => {
      scene.remove(group);
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
