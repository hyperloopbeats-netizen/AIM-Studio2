import * as THREE from 'three';
import type { StudioLightingState } from '../../types/studio';

export interface TorontoSkylineHandle {
  group: THREE.Group;
  update: (dt: number, tSec: number, lighting?: StudioLightingState) => void;
  dispose: () => void;
}

interface TrafficCar {
  laneIdx: number;
  x: number;
  speed: number;
  dir: 1 | -1;
  laneZ: number;
  laneY: number;
  scaleX: number;
}

function createWindowFacadeTexture(
  variant: 'warm' | 'cool' | 'gold' | 'dark'
): THREE.CanvasTexture {
  const w = 512;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const baseFill =
    variant === 'gold'
      ? '#15120e'
      : variant === 'cool'
      ? '#081322'
      : variant === 'dark'
      ? '#070a10'
      : '#0f141e';
  ctx.fillStyle = baseFill;
  ctx.fillRect(0, 0, w, h);

  const cols = 16;
  const rows = 48;
  const cellW = w / cols;
  const cellH = h / rows;

  // Vertical glass curtain-wall mullions
  ctx.fillStyle = 'rgba(2, 6, 23, 0.68)';
  for (let c = 0; c < cols; c++) {
    ctx.fillRect(c * cellW, 0, 2, h);
  }

  for (let r = 0; r < rows; r++) {
    const isMechanicalFloor = r % 14 === 0;
    const floorLitProb = isMechanicalFloor ? 0.1 : r % 5 === 0 ? 0.68 : 0.44;
    for (let c = 0; c < cols; c++) {
      const rnd = ((r * 37 + c * 19 + (variant === 'gold' ? 7 : 3)) % 100) / 100;
      if (rnd > floorLitProb) continue;

      if (variant === 'gold') {
        ctx.fillStyle = rnd < 0.25 ? '#fef08a' : '#f59e0b';
      } else if (variant === 'cool') {
        ctx.fillStyle = rnd < 0.25 ? '#e0f2fe' : '#38bdf8';
      } else if (variant === 'dark') {
        ctx.fillStyle = rnd < 0.18 ? '#fde68a' : '#94a3b8';
      } else {
        ctx.fillStyle = rnd < 0.28 ? '#ffedd5' : '#cbd5e1';
      }
      ctx.globalAlpha = 0.58 + rnd * 0.42;
      ctx.fillRect(
        c * cellW + 4,
        r * cellH + 4,
        Math.max(3, cellW - 8),
        Math.max(3, cellH - 7)
      );
    }
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = '#03050a';
    ctx.fillRect(0, r * cellH, w, 3);
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSkyMood;
  uniform float uSkyBrightness;
  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise2(p);
      p = p * 2.04 + vec2(13.1, 7.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    float elev = clamp(dir.y, -0.25, 1.0);

    // Mood 0.0 = Deep Midnight Stars, 0.45 = Toronto Golden Dusk, 1.0 = Blue-Gold Twilight
    vec3 nightZenith = vec3(0.012, 0.024, 0.062);
    vec3 nightMid    = vec3(0.032, 0.065, 0.155);
    vec3 nightHoriz  = vec3(0.115, 0.092, 0.145);

    vec3 duskZenith  = vec3(0.024, 0.052, 0.145);
    vec3 duskMid     = vec3(0.125, 0.140, 0.295);
    vec3 duskHoriz   = vec3(0.720, 0.365, 0.135);

    vec3 dawnZenith  = vec3(0.055, 0.135, 0.320);
    vec3 dawnMid     = vec3(0.220, 0.340, 0.560);
    vec3 dawnHoriz   = vec3(0.920, 0.585, 0.290);

    float m1 = clamp(uSkyMood * 2.0, 0.0, 1.0);
    float m2 = clamp((uSkyMood - 0.5) * 2.0, 0.0, 1.0);

    vec3 zenithCol = mix(mix(nightZenith, duskZenith, m1), dawnZenith, m2);
    vec3 midCol    = mix(mix(nightMid, duskMid, m1), dawnMid, m2);
    vec3 horizCol  = mix(mix(nightHoriz, duskHoriz, m1), dawnHoriz, m2);

    vec3 sky = mix(horizCol, midCol, smoothstep(-0.04, 0.24, elev));
    sky = mix(sky, zenithCol, smoothstep(0.18, 0.72, elev));

    // Western Lake Ontario sunset/twilight scatter bloom near horizon
    vec3 sunDir = normalize(vec3(-0.34, 0.075 + uSkyMood * 0.08, -0.94));
    float sunAlign = max(dot(dir, sunDir), 0.0);
    vec3 glowTint = mix(vec3(0.95, 0.48, 0.14), vec3(1.0, 0.78, 0.42), uSkyMood);
    sky += glowTint * pow(sunAlign, 5.0) * (0.28 + uSkyMood * 0.55);
    sky += vec3(1.0, 0.88, 0.65) * pow(sunAlign, 28.0) * (0.16 + uSkyMood * 0.38);

    // Volumetric procedural sky cloud strata drifting across the 51st-floor vista
    if (dir.y > 0.015) {
      vec2 cloudUv = dir.xz / (dir.y + 0.24) * 0.62 + vec2(uTime * 0.0085, uTime * 0.003);
      float cBase = fbm(cloudUv);
      float cDetail = fbm(cloudUv * 2.3 - vec2(uTime * 0.004, 0.0));
      float cloudMask = smoothstep(0.46, 0.78, cBase * 0.72 + cDetail * 0.28);
      float horizonFade = smoothstep(0.015, 0.16, dir.y) * (1.0 - smoothstep(0.58, 0.92, dir.y));
      vec3 cloudLit = mix(vec3(0.10, 0.14, 0.24), vec3(0.88, 0.56, 0.34), pow(sunAlign, 2.2) * 0.8 + uSkyMood * 0.35);
      sky = mix(sky, cloudLit, cloudMask * horizonFade * 0.58);
    }

    // Crisp twinkling stars (stronger at midnight, fading naturally into twilight)
    float starFade = (1.0 - uSkyMood * 0.78) * smoothstep(0.08, 0.35, elev);
    if (starFade > 0.02) {
      vec2 sUv = dir.xz / (abs(dir.y) + 0.35) * 95.0;
      vec2 sCell = floor(sUv);
      vec2 sFrac = fract(sUv) - 0.5;
      float rnd = hash21(sCell);
      if (rnd > 0.968) {
        float dist = length(sFrac);
        float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + rnd * 62.8);
        float star = smoothstep(0.18, 0.0, dist) * twinkle * starFade;
        sky += mix(vec3(0.82, 0.92, 1.0), vec3(1.0, 0.92, 0.74), fract(rnd * 31.0)) * star * 1.15;
      }
    }

    // Crisp Moon & silver atmospheric corona in upper-right vista
    vec3 moonDir = normalize(vec3(0.42, 0.34, -0.84));
    float moonDot = max(dot(dir, moonDir), 0.0);
    float moonDisc = smoothstep(0.99935, 0.99962, moonDot);
    float moonCorona = pow(moonDot, 42.0) * 0.24 + pow(moonDot, 8.0) * 0.06;
    float moonVis = 1.0 - uSkyMood * 0.55;
    sky += vec3(0.88, 0.94, 1.0) * (moonDisc * 1.35 + moonCorona) * moonVis;

    // Subtle lower abyss fade below 51st-floor street horizon
    sky = mix(vec3(0.025, 0.032, 0.055), sky, smoothstep(0.18, 0.44, h));
    sky *= clamp(uSkyBrightness, 0.28, 1.35);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const _instObj = new THREE.Object3D();
const _carObj = new THREE.Object3D();
const _tmpCol = new THREE.Color();

export function buildTorontoSkyline(
  scene: THREE.Scene,
  maxAnisotropy: number
): TorontoSkylineHandle {
  const group = new THREE.Group();
  group.name = 'Toronto51stFloorSkyline';
  scene.add(group);

  const disposables: Array<{ dispose: () => void }> = [];

  const STREET_Y = -24;

  // 1. Real 3D Procedural Atmospheric Sky Dome (GLSL ShaderMaterial)
  const skyDomeGeo = new THREE.SphereGeometry(285, 32, 20);
  const skyDomeMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSkyMood: { value: 0.45 },
      uSkyBrightness: { value: 1.0 },
    },
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyDomeGeo, skyDomeMat);
  skyDome.renderOrder = -10;
  group.add(skyDome);
  disposables.push(skyDomeGeo, skyDomeMat);

  // Downtown Toronto street grid basin + Harbourfront Lake Ontario water
  const cityGroundGeo = new THREE.PlaneGeometry(380, 160);
  const cityGroundMat = new THREE.MeshStandardMaterial({
    color: 0x090c14,
    roughness: 0.88,
    metalness: 0.14,
  });
  const cityGround = new THREE.Mesh(cityGroundGeo, cityGroundMat);
  cityGround.rotation.x = -Math.PI / 2;
  cityGround.position.set(0, STREET_Y - 0.15, -75);
  group.add(cityGround);
  disposables.push(cityGroundGeo, cityGroundMat);

  const lakeGeo = new THREE.PlaneGeometry(420, 180);
  const lakeMat = new THREE.MeshStandardMaterial({
    color: 0x091a30,
    emissive: 0x081a34,
    emissiveIntensity: 0.58,
    roughness: 0.12,
    metalness: 0.9,
  });
  const lakeMesh = new THREE.Mesh(lakeGeo, lakeMat);
  lakeMesh.rotation.x = -Math.PI / 2;
  lakeMesh.position.set(0, STREET_Y - 0.25, -190);
  group.add(lakeMesh);
  disposables.push(lakeGeo, lakeMat);

  // Harbourfront glowing amber seawall lights
  const seawallGeo = new THREE.BoxGeometry(240, 0.26, 0.52);
  const seawallMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const seawall = new THREE.Mesh(seawallGeo, seawallMat);
  seawall.position.set(0, STREET_Y + 0.15, -112);
  group.add(seawall);
  disposables.push(seawallGeo, seawallMat);

  // 2. Illuminated Downtown Avenues + Elevated Gardiner Expressway (InstancedMesh batched!)
  const roadAsphaltMat = new THREE.MeshStandardMaterial({
    color: 0x151923,
    roughness: 0.74,
    metalness: 0.22,
  });
  const laneStripeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  const streetLampMat = new THREE.MeshBasicMaterial({ color: 0xfef3c7 });
  const lampPostMat = new THREE.MeshStandardMaterial({
    color: 0x27272a,
    roughness: 0.5,
    metalness: 0.7,
  });
  disposables.push(roadAsphaltMat, laneStripeMat, streetLampMat, lampPostMat);

  const roadDefs = [
    { z: -22, y: STREET_Y, width: 7.4, isExpressway: false },
    { z: -38, y: STREET_Y + 3.4, width: 10.2, isExpressway: true },
    { z: -56, y: STREET_Y, width: 7.6, isExpressway: false },
    { z: -84, y: STREET_Y, width: 6.8, isExpressway: false },
  ];

  const roadDeckGeo = new THREE.BoxGeometry(250, 0.45, 1);
  const dividerGeo = new THREE.BoxGeometry(250, 0.06, 0.2);
  const deckSupportGeo = new THREE.BoxGeometry(1.1, 3.8, 2.2);
  const lampPoleGeo = new THREE.CylinderGeometry(0.08, 0.11, 2.8, 6);
  const lampHeadGeo = new THREE.SphereGeometry(0.28, 6, 6);
  disposables.push(roadDeckGeo, dividerGeo, deckSupportGeo, lampPoleGeo, lampHeadGeo);

  const pierTransforms: Array<[number, number, number]> = [];
  const lampTransforms: Array<[number, number, number]> = [];

  for (const rd of roadDefs) {
    const roadMesh = new THREE.Mesh(roadDeckGeo, roadAsphaltMat);
    roadMesh.scale.z = rd.width;
    roadMesh.position.set(0, rd.y, rd.z);
    group.add(roadMesh);

    const stripe = new THREE.Mesh(dividerGeo, laneStripeMat);
    stripe.position.set(0, rd.y + 0.24, rd.z);
    group.add(stripe);

    if (rd.isExpressway) {
      for (let px = -95; px <= 95; px += 14) {
        pierTransforms.push([px, STREET_Y + 1.6, rd.z]);
      }
    }

    for (let lx = -100; lx <= 100; lx += 14) {
      lampTransforms.push([lx, rd.y, rd.z - rd.width * 0.46]);
    }
  }

  // Batch piers and streetlamps into 3 InstancedMeshes instead of 134 individual draw calls
  const pierInst = new THREE.InstancedMesh(deckSupportGeo, lampPostMat, pierTransforms.length);
  pierTransforms.forEach(([px, py, pz], idx) => {
    _instObj.position.set(px, py, pz);
    _instObj.scale.set(1, 1, 1);
    _instObj.rotation.set(0, 0, 0);
    _instObj.updateMatrix();
    pierInst.setMatrixAt(idx, _instObj.matrix);
  });
  pierInst.computeBoundingSphere();

  const poleInst = new THREE.InstancedMesh(lampPoleGeo, lampPostMat, lampTransforms.length);
  const bulbInst = new THREE.InstancedMesh(lampHeadGeo, streetLampMat, lampTransforms.length);
  lampTransforms.forEach(([lx, ry, lz], idx) => {
    _instObj.position.set(lx, ry + 1.4, lz);
    _instObj.scale.set(1, 1, 1);
    _instObj.rotation.set(0, 0, 0);
    _instObj.updateMatrix();
    poleInst.setMatrixAt(idx, _instObj.matrix);

    _instObj.position.set(lx, ry + 2.85, lz);
    _instObj.updateMatrix();
    bulbInst.setMatrixAt(idx, _instObj.matrix);
  });
  poleInst.computeBoundingSphere();
  bulbInst.computeBoundingSphere();
  group.add(pierInst, poleInst, bulbInst);
  disposables.push(pierInst, poleInst, bulbInst);

  // North-South Cross Avenues
  const crossX = [-52, -20, 12, 44];
  const crossGeo = new THREE.BoxGeometry(6.0, 0.35, 130);
  disposables.push(crossGeo);
  for (const cx of crossX) {
    const cs = new THREE.Mesh(crossGeo, roadAsphaltMat);
    cs.position.set(cx, STREET_Y - 0.04, -72);
    group.add(cs);
  }

  // 3. Detailed Multi-Tiered Downtown Toronto Skyscrapers (Podiums + Setbacks + Spires + Illuminated Fins)
  const texWarm = createWindowFacadeTexture('warm');
  const texCool = createWindowFacadeTexture('cool');
  const texGold = createWindowFacadeTexture('gold');
  const texDark = createWindowFacadeTexture('dark');
  [texWarm, texCool, texGold, texDark].forEach((t) => {
    t.anisotropy = maxAnisotropy;
    disposables.push(t);
  });

  const towerMats = [
    new THREE.MeshStandardMaterial({
      map: texWarm,
      emissiveMap: texWarm,
      emissive: 0xffedd5,
      emissiveIntensity: 0.9,
      roughness: 0.28,
      metalness: 0.65,
    }),
    new THREE.MeshStandardMaterial({
      map: texCool,
      emissiveMap: texCool,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.92,
      roughness: 0.2,
      metalness: 0.78,
    }),
    new THREE.MeshStandardMaterial({
      map: texGold,
      emissiveMap: texGold,
      emissive: 0xfef3c7,
      emissiveIntensity: 0.96,
      roughness: 0.18,
      metalness: 0.84,
    }),
    new THREE.MeshStandardMaterial({
      map: texDark,
      emissiveMap: texDark,
      emissive: 0xfde68a,
      emissiveIntensity: 0.84,
      roughness: 0.32,
      metalness: 0.72,
    }),
  ];
  const architecturalTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0b0f18,
    roughness: 0.42,
    metalness: 0.76,
  });
  const roofCrownMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.65,
  });
  const cyanCrownMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.55,
  });
  const emeraldCrownMat = new THREE.MeshStandardMaterial({
    color: 0x10b981,
    emissive: 0x10b981,
    emissiveIntensity: 1.45,
  });
  const faaBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  disposables.push(
    ...towerMats,
    architecturalTrimMat,
    roofCrownMat,
    cyanCrownMat,
    emeraldCrownMat,
    faaBeaconMat
  );

  type CrownTint = 'amber' | 'cyan' | 'emerald';
  type TowerStyle = 'setback' | 'chamfer' | 'sloped' | 'twin';
  interface TowerSpec {
    x: number;
    z: number;
    w: number;
    d: number;
    h: number;
    matIdx: number;
    crown?: CrownTint;
    spire?: boolean;
    style?: TowerStyle;
  }

  const towers: TowerSpec[] = [
    // Close Harbourfront & South Core podium towers
    { x: -34, z: -30, w: 5.8, d: 5.4, h: 21, matIdx: 1, crown: 'cyan', style: 'chamfer' },
    { x: -24, z: -29, w: 5.2, d: 4.8, h: 19, matIdx: 0, style: 'setback' },
    { x: 24, z: -29, w: 5.4, d: 5.0, h: 20, matIdx: 2, crown: 'amber', style: 'sloped' },
    { x: 36, z: -31, w: 6.0, d: 5.5, h: 23, matIdx: 1, crown: 'cyan', style: 'setback' },
    // Financial District core (TD Centre, Royal Bank Plaza, First Canadian Place, Scotia)
    { x: -38, z: -48, w: 6.4, d: 6.2, h: 29, matIdx: 0, crown: 'amber', style: 'setback' },
    { x: -26, z: -49, w: 5.8, d: 5.6, h: 26, matIdx: 3, crown: 'emerald', style: 'sloped' },
    { x: -10, z: -50, w: 6.8, d: 6.2, h: 34, matIdx: 3, crown: 'amber', spire: true, style: 'chamfer' },
    { x: 4, z: -48, w: 6.0, d: 6.0, h: 31, matIdx: 2, crown: 'amber', style: 'twin' },
    { x: 18, z: -50, w: 6.8, d: 5.8, h: 29, matIdx: 1, crown: 'cyan', style: 'sloped' },
    { x: 32, z: -48, w: 6.0, d: 5.8, h: 27, matIdx: 0, style: 'setback' },
    { x: 46, z: -50, w: 6.6, d: 6.4, h: 25, matIdx: 3, crown: 'amber', style: 'chamfer' },
    // Mid-depth skyline
    { x: -58, z: -70, w: 7.5, d: 7.0, h: 33, matIdx: 1, crown: 'cyan', style: 'setback' },
    { x: -42, z: -72, w: 6.8, d: 6.4, h: 30, matIdx: 0, style: 'sloped' },
    { x: -28, z: -70, w: 6.4, d: 6.2, h: 35, matIdx: 2, crown: 'amber', spire: true, style: 'chamfer' },
    { x: -2, z: -72, w: 7.4, d: 6.8, h: 41, matIdx: 3, crown: 'amber', spire: true, style: 'setback' },
    { x: 12, z: -70, w: 6.6, d: 6.4, h: 34, matIdx: 2, crown: 'amber', style: 'twin' },
    { x: 26, z: -72, w: 7.2, d: 6.6, h: 37, matIdx: 1, crown: 'cyan', spire: true, style: 'sloped' },
    { x: 40, z: -70, w: 6.5, d: 6.5, h: 31, matIdx: 0, crown: 'emerald', style: 'chamfer' },
    { x: 54, z: -72, w: 7.4, d: 7.0, h: 32, matIdx: 3, crown: 'amber', style: 'setback' },
    // Outer wide panorama
    { x: -72, z: -36, w: 6.2, d: 6.2, h: 24, matIdx: 0, style: 'setback' },
    { x: -54, z: -34, w: 5.8, d: 5.6, h: 22, matIdx: 1, crown: 'cyan', style: 'chamfer' },
    { x: 58, z: -35, w: 6.2, d: 5.8, h: 24, matIdx: 2, crown: 'amber', style: 'sloped' },
    { x: 72, z: -48, w: 6.8, d: 6.4, h: 27, matIdx: 0, style: 'setback' },
    { x: -74, z: -96, w: 8.5, d: 7.5, h: 36, matIdx: 3, style: 'chamfer' },
    { x: -50, z: -98, w: 7.5, d: 7.5, h: 34, matIdx: 1, style: 'setback' },
    { x: 2, z: -102, w: 8.2, d: 7.5, h: 42, matIdx: 0, crown: 'amber', spire: true, style: 'sloped' },
    { x: 18, z: -100, w: 7.4, d: 7.0, h: 37, matIdx: 2, style: 'twin' },
    { x: 38, z: -98, w: 8.0, d: 7.5, h: 35, matIdx: 1, crown: 'cyan', style: 'chamfer' },
    { x: 62, z: -96, w: 8.2, d: 7.5, h: 32, matIdx: 0, style: 'setback' },
  ];

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const octGeo = new THREE.CylinderGeometry(0.56, 0.62, 1, 8);
  const slopedRoofGeo = new THREE.CylinderGeometry(0.05, 0.72, 1, 4);
  slopedRoofGeo.rotateY(Math.PI * 0.25);
  const spireGeo = new THREE.CylinderGeometry(0.1, 0.24, 6.8, 6);
  const beaconGeo = new THREE.SphereGeometry(0.28, 6, 6);
  disposables.push(unitBoxGeo, octGeo, slopedRoofGeo, spireGeo, beaconGeo);

  // Batch tower tiers by material index into InstancedMesh for low draw calls
  const matBuckets: Array<Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; isOct?: boolean }>> = [
    [],
    [],
    [],
    [],
  ];
  const mechBelts: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
  const slopedCaps: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }> = [];
  const crownBuckets: Record<CrownTint, Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number }>> = {
    amber: [],
    cyan: [],
    emerald: [],
  };
  const spireList: Array<{ x: number; y: number; z: number }> = [];
  const beaconList: Array<{ x: number; y: number; z: number }> = [];

  for (const tw of towers) {
    const bucket = matBuckets[tw.matIdx];
    const style = tw.style ?? 'setback';

    // Lower podium plinth (ground anchor)
    const podH = 4.2;
    bucket.push({
      x: tw.x,
      y: STREET_Y + podH * 0.5,
      z: tw.z,
      sx: tw.w * 1.16,
      sy: podH,
      sz: tw.d * 1.16,
    });

    // Dark shadow mechanical transition collar above podium
    mechBelts.push({
      x: tw.x,
      y: STREET_Y + podH + 0.35,
      z: tw.z,
      sx: tw.w * 1.04,
      sy: 0.72,
      sz: tw.d * 1.04,
    });

    if (style === 'twin') {
      const gap = tw.w * 0.26;
      bucket.push({
        x: tw.x - gap,
        y: STREET_Y + tw.h * 0.5,
        z: tw.z,
        sx: tw.w * 0.44,
        sy: tw.h,
        sz: tw.d * 0.88,
      });
      bucket.push({
        x: tw.x + gap,
        y: STREET_Y + (tw.h - 2.4) * 0.5,
        z: tw.z,
        sx: tw.w * 0.44,
        sy: tw.h - 2.4,
        sz: tw.d * 0.88,
      });
    } else if (style === 'chamfer') {
      // Main core + chamfered upper tower shaft
      const mainH = tw.h * 0.76;
      const topH = tw.h * 0.26;
      bucket.push({
        x: tw.x,
        y: STREET_Y + mainH * 0.5,
        z: tw.z,
        sx: tw.w,
        sy: mainH,
        sz: tw.d,
      });
      bucket.push({
        x: tw.x,
        y: STREET_Y + mainH + topH * 0.5,
        z: tw.z,
        sx: tw.w * 0.84,
        sy: topH,
        sz: tw.d * 0.84,
        isOct: true,
      });
    } else {
      // Main tower shaft + mid mechanical shadow belt + stepped upper setback tier
      const lowerH = tw.h * 0.72;
      const upperH = tw.h * 0.28;
      bucket.push({
        x: tw.x,
        y: STREET_Y + lowerH * 0.5,
        z: tw.z,
        sx: tw.w,
        sy: lowerH,
        sz: tw.d,
      });
      mechBelts.push({
        x: tw.x,
        y: STREET_Y + lowerH + 0.35,
        z: tw.z,
        sx: tw.w * 0.94,
        sy: 0.78,
        sz: tw.d * 0.94,
      });
      bucket.push({
        x: tw.x,
        y: STREET_Y + lowerH + upperH * 0.5,
        z: tw.z,
        sx: tw.w * 0.82,
        sy: upperH,
        sz: tw.d * 0.82,
      });
    }

    // Penthouse mechanical housing / sloped glass crown
    let roofTopY = STREET_Y + tw.h;
    if (style === 'sloped') {
      const capH = 4.4;
      slopedCaps.push({
        x: tw.x,
        y: STREET_Y + tw.h + capH * 0.5,
        z: tw.z,
        sx: tw.w * 0.82,
        sy: capH,
        sz: tw.d * 0.82,
      });
      roofTopY = STREET_Y + tw.h + capH;
    } else {
      bucket.push({
        x: tw.x,
        y: STREET_Y + tw.h + 1.25,
        z: tw.z,
        sx: tw.w * 0.58,
        sy: 2.5,
        sz: tw.d * 0.58,
      });
      roofTopY = STREET_Y + tw.h + 2.5;
    }

    if (tw.crown) {
      crownBuckets[tw.crown].push({
        x: tw.x,
        y: STREET_Y + tw.h + 0.18,
        z: tw.z,
        sx: tw.w * 0.88,
        sy: 0.38,
        sz: tw.d * 0.88,
      });
      // Vertical architectural light fin
      crownBuckets[tw.crown].push({
        x: tw.x,
        y: STREET_Y + tw.h * 0.52,
        z: tw.z + tw.d * 0.5 + 0.08,
        sx: 0.22,
        sy: tw.h * 0.86,
        sz: 0.16,
      });
    }

    if (tw.spire) {
      spireList.push({ x: tw.x, y: roofTopY + 3.2, z: tw.z });
      beaconList.push({ x: tw.x, y: roofTopY + 6.7, z: tw.z });
    } else if (tw.h >= 30) {
      beaconList.push({ x: tw.x, y: roofTopY + 0.35, z: tw.z });
    }
  }

  matBuckets.forEach((items, matIdx) => {
    const boxes = items.filter((b) => !b.isOct);
    const octs = items.filter((b) => b.isOct);
    if (boxes.length > 0) {
      const inst = new THREE.InstancedMesh(unitBoxGeo, towerMats[matIdx], boxes.length);
      boxes.forEach((b, idx) => {
        _instObj.position.set(b.x, b.y, b.z);
        _instObj.scale.set(b.sx, b.sy, b.sz);
        _instObj.rotation.set(0, 0, 0);
        _instObj.updateMatrix();
        inst.setMatrixAt(idx, _instObj.matrix);
      });
      inst.computeBoundingSphere();
      group.add(inst);
      disposables.push(inst);
    }
    if (octs.length > 0) {
      const instOct = new THREE.InstancedMesh(octGeo, towerMats[matIdx], octs.length);
      octs.forEach((b, idx) => {
        _instObj.position.set(b.x, b.y, b.z);
        _instObj.scale.set(b.sx, b.sy, b.sz);
        _instObj.rotation.set(0, Math.PI / 8, 0);
        _instObj.updateMatrix();
        instOct.setMatrixAt(idx, _instObj.matrix);
      });
      instOct.computeBoundingSphere();
      group.add(instOct);
      disposables.push(instOct);
    }
  });

  if (mechBelts.length > 0) {
    const beltInst = new THREE.InstancedMesh(unitBoxGeo, architecturalTrimMat, mechBelts.length);
    mechBelts.forEach((b, idx) => {
      _instObj.position.set(b.x, b.y, b.z);
      _instObj.scale.set(b.sx, b.sy, b.sz);
      _instObj.rotation.set(0, 0, 0);
      _instObj.updateMatrix();
      beltInst.setMatrixAt(idx, _instObj.matrix);
    });
    beltInst.computeBoundingSphere();
    group.add(beltInst);
    disposables.push(beltInst);
  }

  if (slopedCaps.length > 0) {
    const capInst = new THREE.InstancedMesh(slopedRoofGeo, towerMats[1], slopedCaps.length);
    slopedCaps.forEach((b, idx) => {
      _instObj.position.set(b.x, b.y, b.z);
      _instObj.scale.set(b.sx, b.sy, b.sz);
      _instObj.rotation.set(0, 0, 0);
      _instObj.updateMatrix();
      capInst.setMatrixAt(idx, _instObj.matrix);
    });
    capInst.computeBoundingSphere();
    group.add(capInst);
    disposables.push(capInst);
  }

  (Object.keys(crownBuckets) as CrownTint[]).forEach((tint) => {
    const arr = crownBuckets[tint];
    if (arr.length === 0) return;
    const cMat =
      tint === 'amber' ? roofCrownMat : tint === 'emerald' ? emeraldCrownMat : cyanCrownMat;
    const cInst = new THREE.InstancedMesh(unitBoxGeo, cMat, arr.length);
    arr.forEach((b, idx) => {
      _instObj.position.set(b.x, b.y, b.z);
      _instObj.scale.set(b.sx, b.sy, b.sz);
      _instObj.rotation.set(0, 0, 0);
      _instObj.updateMatrix();
      cInst.setMatrixAt(idx, _instObj.matrix);
    });
    cInst.computeBoundingSphere();
    group.add(cInst);
    disposables.push(cInst);
  });

  if (spireList.length > 0) {
    const spireInst = new THREE.InstancedMesh(spireGeo, cyanCrownMat, spireList.length);
    spireList.forEach((s, idx) => {
      _instObj.position.set(s.x, s.y, s.z);
      _instObj.scale.set(1, 1, 1);
      _instObj.rotation.set(0, 0, 0);
      _instObj.updateMatrix();
      spireInst.setMatrixAt(idx, _instObj.matrix);
    });
    spireInst.computeBoundingSphere();
    group.add(spireInst);
    disposables.push(spireInst);
  }

  let faaBeaconInst: THREE.InstancedMesh | null = null;
  if (beaconList.length > 0) {
    faaBeaconInst = new THREE.InstancedMesh(beaconGeo, faaBeaconMat, beaconList.length);
    beaconList.forEach((b, idx) => {
      _instObj.position.set(b.x, b.y, b.z);
      _instObj.scale.set(1, 1, 1);
      _instObj.rotation.set(0, 0, 0);
      _instObj.updateMatrix();
      faaBeaconInst!.setMatrixAt(idx, _instObj.matrix);
    });
    faaBeaconInst.computeBoundingSphere();
    group.add(faaBeaconInst);
    disposables.push(faaBeaconInst);
  }

  // 4. CN Tower (Iconic Silhouette with Structural Fins + Glowing SkyPod)
  const cnGroup = new THREE.Group();
  cnGroup.position.set(-16, STREET_Y, -88);
  group.add(cnGroup);

  const cnConcreteMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.65,
    metalness: 0.24,
  });
  const cnPodGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfde68a,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.9,
    roughness: 0.18,
  });
  const cnCyanRingMat = new THREE.MeshStandardMaterial({
    color: 0x7dd3fc,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.6,
    roughness: 0.18,
  });
  const cnBeaconMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  disposables.push(cnConcreteMat, cnPodGlowMat, cnCyanRingMat, cnBeaconMat);

  const cnShaftGeo = new THREE.CylinderGeometry(1.15, 2.95, 36, 12);
  const cnShaft = new THREE.Mesh(cnShaftGeo, cnConcreteMat);
  cnShaft.position.y = 18;
  cnGroup.add(cnShaft);

  // 3 Structural Support Buttress Fins around base shaft
  const cnButtressGeo = new THREE.BoxGeometry(0.65, 24, 1.45);
  for (let b = 0; b < 3; b++) {
    const ang = (b * Math.PI * 2) / 3;
    const buttress = new THREE.Mesh(cnButtressGeo, cnConcreteMat);
    buttress.position.set(Math.sin(ang) * 2.1, 12, Math.cos(ang) * 2.1);
    buttress.rotation.y = ang;
    cnGroup.add(buttress);
  }

  const cnLiftGeo = new THREE.BoxGeometry(0.5, 34, 0.5);
  const cnLift = new THREE.Mesh(cnLiftGeo, cnCyanRingMat);
  cnLift.position.set(0, 17, 1.55);
  cnGroup.add(cnLift);

  const cnPodGeo = new THREE.CylinderGeometry(4.4, 3.6, 2.3, 24);
  const cnPod = new THREE.Mesh(cnPodGeo, cnConcreteMat);
  cnPod.position.y = 35.2;
  cnGroup.add(cnPod);

  const cnPodGlassGeo = new THREE.CylinderGeometry(4.54, 4.54, 0.88, 24);
  const cnPodGlass = new THREE.Mesh(cnPodGlassGeo, cnPodGlowMat);
  cnPodGlass.position.y = 35.3;
  cnGroup.add(cnPodGlass);

  const cnPodRimGeo = new THREE.TorusGeometry(4.56, 0.18, 8, 28);
  const cnPodRim = new THREE.Mesh(cnPodRimGeo, cnCyanRingMat);
  cnPodRim.rotation.x = Math.PI / 2;
  cnPodRim.position.y = 34.6;
  cnGroup.add(cnPodRim);

  const cnSkyPodGeo = new THREE.CylinderGeometry(2.1, 1.7, 1.8, 18);
  const cnSkyPod = new THREE.Mesh(cnSkyPodGeo, cnConcreteMat);
  cnSkyPod.position.y = 40.8;
  cnGroup.add(cnSkyPod);

  const cnSkyGlowGeo = new THREE.CylinderGeometry(2.2, 2.2, 0.58, 18);
  const cnSkyGlow = new THREE.Mesh(cnSkyGlowGeo, cnCyanRingMat);
  cnSkyGlow.position.y = 40.9;
  cnGroup.add(cnSkyGlow);

  const cnSpireGeo = new THREE.CylinderGeometry(0.14, 0.85, 13.5, 10);
  const cnSpire = new THREE.Mesh(cnSpireGeo, cnConcreteMat);
  cnSpire.position.y = 47.8;
  cnGroup.add(cnSpire);

  const cnBeaconGeo = new THREE.SphereGeometry(0.45, 10, 10);
  const cnBeacon = new THREE.Mesh(cnBeaconGeo, cnBeaconMat);
  cnBeacon.position.y = 54.6;
  cnGroup.add(cnBeacon);

  disposables.push(
    cnShaftGeo,
    cnButtressGeo,
    cnLiftGeo,
    cnPodGeo,
    cnPodGlassGeo,
    cnPodRimGeo,
    cnSkyPodGeo,
    cnSkyGlowGeo,
    cnSpireGeo,
    cnBeaconGeo
  );

  // Rogers Centre Dome next to CN Tower with Illuminated Stadium Collar
  const domeBaseGeo = new THREE.CylinderGeometry(9.5, 10.2, 4.2, 24);
  const domeRoofGeo = new THREE.SphereGeometry(9.5, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.45);
  const domeCollarGeo = new THREE.TorusGeometry(9.75, 0.24, 8, 32);
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.34,
    roughness: 0.34,
    metalness: 0.36,
  });
  const domeBase = new THREE.Mesh(domeBaseGeo, cnConcreteMat);
  domeBase.position.set(-34, STREET_Y + 2.1, -96);
  const domeRoof = new THREE.Mesh(domeRoofGeo, domeMat);
  domeRoof.position.set(-34, STREET_Y + 4.1, -96);
  const domeCollar = new THREE.Mesh(domeCollarGeo, cnPodGlowMat);
  domeCollar.rotation.x = Math.PI / 2;
  domeCollar.position.set(-34, STREET_Y + 4.15, -96);
  group.add(domeBase, domeRoof, domeCollar);
  disposables.push(domeBaseGeo, domeRoofGeo, domeCollarGeo, domeMat);

  // 5. Real Animated Toronto Traffic Below (180 InstancedMesh Vehicles)
  const TRAFFIC_COUNT = 180;
  const cars: TrafficCar[] = [];
  const laneSpecs = [
    { z: -20.5, y: STREET_Y + 0.44, dir: 1 as const, baseSpeed: 13.5 },
    { z: -23.5, y: STREET_Y + 0.44, dir: -1 as const, baseSpeed: 14.5 },
    { z: -35.2, y: STREET_Y + 3.85, dir: 1 as const, baseSpeed: 22.0 },
    { z: -37.0, y: STREET_Y + 3.85, dir: 1 as const, baseSpeed: 25.5 },
    { z: -39.0, y: STREET_Y + 3.85, dir: -1 as const, baseSpeed: 24.0 },
    { z: -40.8, y: STREET_Y + 3.85, dir: -1 as const, baseSpeed: 21.5 },
    { z: -54.5, y: STREET_Y + 0.44, dir: 1 as const, baseSpeed: 14.5 },
    { z: -57.5, y: STREET_Y + 0.44, dir: -1 as const, baseSpeed: 13.5 },
    { z: -82.8, y: STREET_Y + 0.44, dir: 1 as const, baseSpeed: 15.5 },
    { z: -85.2, y: STREET_Y + 0.44, dir: -1 as const, baseSpeed: 16.0 },
  ];

  for (let i = 0; i < TRAFFIC_COUNT; i++) {
    const laneIdx = i % laneSpecs.length;
    const lane = laneSpecs[laneIdx];
    cars.push({
      laneIdx,
      x: -112 + ((i * 17.7) % 224),
      speed: lane.baseSpeed * (0.85 + ((i * 13) % 30) * 0.01),
      dir: lane.dir,
      laneZ: lane.z,
      laneY: lane.y,
      scaleX: i % 8 === 0 ? 2.8 : 1.45,
    });
  }

  const carBodyGeo = new THREE.BoxGeometry(1.0, 0.48, 0.76);
  const carBodyMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.35,
    metalness: 0.75,
  });
  const headlightGeo = new THREE.BoxGeometry(0.32, 0.24, 0.66);
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  const taillightGeo = new THREE.BoxGeometry(0.28, 0.22, 0.66);
  const taillightMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });

  const carBodies = new THREE.InstancedMesh(carBodyGeo, carBodyMat, TRAFFIC_COUNT);
  const headlights = new THREE.InstancedMesh(headlightGeo, headlightMat, TRAFFIC_COUNT);
  const taillights = new THREE.InstancedMesh(taillightGeo, taillightMat, TRAFFIC_COUNT);
  carBodies.frustumCulled = false;
  headlights.frustumCulled = false;
  taillights.frustumCulled = false;

  group.add(carBodies, headlights, taillights);
  disposables.push(
    carBodyGeo,
    carBodyMat,
    headlightGeo,
    headlightMat,
    taillightGeo,
    taillightMat,
    carBodies,
    headlights,
    taillights
  );

  const syncTrafficInstances = () => {
    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const c = cars[i];
      _carObj.position.set(c.x, c.laneY, c.laneZ);
      _carObj.scale.set(c.scaleX, 1, 1);
      _carObj.updateMatrix();
      carBodies.setMatrixAt(i, _carObj.matrix);

      _carObj.position.set(c.x + c.dir * c.scaleX * 0.56, c.laneY - 0.04, c.laneZ);
      _carObj.scale.set(1, 1, 1);
      _carObj.updateMatrix();
      headlights.setMatrixAt(i, _carObj.matrix);

      _carObj.position.set(c.x - c.dir * c.scaleX * 0.54, c.laneY - 0.04, c.laneZ);
      _carObj.updateMatrix();
      taillights.setMatrixAt(i, _carObj.matrix);
    }
    carBodies.instanceMatrix.needsUpdate = true;
    headlights.instanceMatrix.needsUpdate = true;
    taillights.instanceMatrix.needsUpdate = true;
  };
  syncTrafficInstances();

  const update = (dt: number, tSec: number, lighting?: StudioLightingState) => {
    const safeDt = Math.min(dt, 0.05);
    for (let i = 0; i < TRAFFIC_COUNT; i++) {
      const c = cars[i];
      c.x += c.dir * c.speed * safeDt;
      if (c.dir > 0 && c.x > 114) c.x = -114;
      else if (c.dir < 0 && c.x < -114) c.x = 114;
    }
    syncTrafficInstances();

    const mood = lighting?.skyMood ?? 0.45;
    const master = lighting?.masterDimmer ?? 0.92;
    skyDomeMat.uniforms.uTime.value = tSec;
    skyDomeMat.uniforms.uSkyMood.value = mood;
    skyDomeMat.uniforms.uSkyBrightness.value = 0.78 + master * 0.34;

    // Reflect sky horizon mood gently into Lake Ontario water
    _tmpCol.setRGB(0.03 + mood * 0.14, 0.08 + mood * 0.1, 0.18 + mood * 0.08);
    lakeMat.emissive.copy(_tmpCol);

    const pulse = 0.5 + 0.5 * Math.sin(tSec * 2.2);
    cnPodGlowMat.emissiveIntensity = 1.5 + pulse * 0.65;
    cnCyanRingMat.emissiveIntensity = 1.25 + (1 - pulse) * 0.65;
    const beaconFlash = Math.sin(tSec * 3.1) > 0.25 ? 1 : 0.22;
    cnBeaconMat.color.setRGB(1.0 * beaconFlash, 0.14 * beaconFlash, 0.14 * beaconFlash);
    faaBeaconMat.color.setRGB(1.0 * beaconFlash, 0.14 * beaconFlash, 0.14 * beaconFlash);
  };

  const dispose = () => {
    scene.remove(group);
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    update,
    dispose,
  };
}
