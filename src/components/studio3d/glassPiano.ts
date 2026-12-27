import * as THREE from 'three';

export interface PianoKeyHitBinding {
  kind: 'piano_key';
  midiNote: number;
  noteName: string;
  isBlack: boolean;
  label: string;
  keyGroup: THREE.Group;
  keyMat: THREE.MeshStandardMaterial;
  pressAmount: number;
  baseEmissive: number;
}

export interface GlassPianoHandle {
  group: THREE.Group;
  keyBindings: PianoKeyHitBinding[];
  hitMeshes: THREE.Mesh[];
  triggerVisualPress: (midiNote: number) => void;
  update: (dt: number) => void;
  dispose: () => void;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

export function formatMidiNote(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  const name = NOTE_NAMES[midi % 12];
  return `${name}${octave}`;
}

export function buildGlassPiano(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  position: THREE.Vector3,
  rotationY: number,
  _sslConnectLocalPos?: THREE.Vector3
): GlassPianoHandle {
  const group = new THREE.Group();
  group.name = 'CrystalGlassGrandPiano';
  group.position.copy(position);
  group.rotation.y = rotationY;
  scene.add(group);

  const disposables: Array<{ dispose: () => void }> = [];
  const keyBindings: PianoKeyHitBinding[] = [];
  const hitMeshes: THREE.Mesh[] = [];

  // Crisp Tempered Crystal Glass (fast clearcoat specular glass — zero multi-pass transmission bottleneck!)
  const crystalRimMat = isSoftwareGl
    ? new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.14,
        metalness: 0.45,
        transparent: true,
        opacity: 0.62,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xcbe7ff,
        roughness: 0.06,
        metalness: 0.12,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        reflectivity: 0.95,
        envMapIntensity: 1.5,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
        side: THREE.FrontSide,
      });

  const crystalLidMat = isSoftwareGl
    ? new THREE.MeshStandardMaterial({
        color: 0xdbeafe,
        roughness: 0.1,
        metalness: 0.18,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    : new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        roughness: 0.04,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        reflectivity: 0.96,
        envMapIntensity: 1.55,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: THREE.FrontSide,
      });

  const edgeLineMat = new THREE.LineBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.62,
  });

  const frameObsidianMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    roughness: 0.24,
    metalness: 0.72,
  });
  const soundboardSatinMat = new THREE.MeshStandardMaterial({
    color: 0x111520,
    roughness: 0.38,
    metalness: 0.48,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.14,
    metalness: 0.94,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    emissive: 0x78350f,
    emissiveIntensity: 0.22,
    roughness: 0.2,
    metalness: 0.9,
  });
  const amberEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.95,
    roughness: 0.2,
  });
  const cyanEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.85,
    roughness: 0.2,
  });
  const stringMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    roughness: 0.18,
    metalness: 0.94,
  });
  const darkFeltMat = new THREE.MeshStandardMaterial({
    color: 0x7f1d1d,
    roughness: 0.88,
  });

  disposables.push(
    crystalRimMat,
    crystalLidMat,
    edgeLineMat,
    frameObsidianMat,
    soundboardSatinMat,
    chromeMat,
    brassMat,
    amberEdgeMat,
    cyanEdgeMat,
    stringMat,
    darkFeltMat
  );

  // Grand Piano Silhouette Shape (XZ extruded along Y)
  const outerPts: Array<[number, number]> = [
    [-0.74, 0.32],
    [0.74, 0.32],
    [0.74, -0.22],
  ];
  const rimShape = new THREE.Shape();
  rimShape.moveTo(outerPts[0][0], outerPts[0][1]);
  rimShape.lineTo(outerPts[1][0], outerPts[1][1]);
  rimShape.lineTo(outerPts[2][0], outerPts[2][1]);
  rimShape.bezierCurveTo(0.72, -0.62, 0.32, -0.78, 0.28, -1.24);
  rimShape.bezierCurveTo(0.24, -1.68, -0.18, -1.86, -0.48, -1.78);
  rimShape.bezierCurveTo(-0.72, -1.70, -0.74, -1.22, -0.74, 0.32);

  // Clean outer silhouette copy BEFORE adding hole so solid plates don't invert!
  const solidSilhouette = new THREE.Shape(rimShape.getPoints(28));

  const rimHole = new THREE.Path();
  rimHole.moveTo(-0.67, 0.25);
  rimHole.lineTo(0.67, 0.25);
  rimHole.lineTo(0.67, -0.2);
  rimHole.bezierCurveTo(0.65, -0.56, 0.26, -0.72, 0.22, -1.18);
  rimHole.bezierCurveTo(0.18, -1.58, -0.18, -1.75, -0.45, -1.68);
  rimHole.bezierCurveTo(-0.66, -1.61, -0.67, -1.18, -0.67, 0.25);
  rimShape.holes.push(rimHole);

  const rimGeo = new THREE.ExtrudeGeometry(rimShape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 24,
  });
  rimGeo.rotateX(-Math.PI / 2);
  const rimMesh = new THREE.Mesh(rimGeo, crystalRimMat);
  rimMesh.position.y = 0.77;
  rimMesh.castShadow = true;
  rimMesh.renderOrder = 2;
  group.add(rimMesh);

  const rimEdgesGeo = new THREE.EdgesGeometry(rimGeo, 24);
  const rimEdges = new THREE.LineSegments(rimEdgesGeo, edgeLineMat);
  rimEdges.position.copy(rimMesh.position);
  group.add(rimEdges);
  disposables.push(rimGeo, rimEdgesGeo);

  // Satin Obsidian Interior Soundboard Floor (makes the brass harp & crystal rim gleam!)
  const soundboardGeo = new THREE.ExtrudeGeometry(solidSilhouette, {
    depth: 0.04,
    bevelEnabled: false,
    curveSegments: 24,
  });
  soundboardGeo.rotateX(-Math.PI / 2);
  const soundboardMesh = new THREE.Mesh(soundboardGeo, soundboardSatinMat);
  soundboardMesh.position.y = 0.75;
  soundboardMesh.receiveShadow = true;
  group.add(soundboardMesh);
  disposables.push(soundboardGeo);

  // Cast-Brass Harp Plate & 24 Precision Strings inside open grand body
  const harpBarGeo = new THREE.BoxGeometry(1.24, 0.024, 0.055);
  const harpBar = new THREE.Mesh(harpBarGeo, brassMat);
  harpBar.position.set(0, 0.815, 0.14);
  group.add(harpBar);

  const harpDiagGeo = new THREE.BoxGeometry(0.045, 0.024, 1.72);
  const harpDiag = new THREE.Mesh(harpDiagGeo, brassMat);
  harpDiag.position.set(-0.28, 0.815, -0.72);
  harpDiag.rotation.y = 0.24;
  group.add(harpDiag);

  const damperBarGeo = new THREE.BoxGeometry(1.22, 0.032, 0.042);
  const damperBar = new THREE.Mesh(damperBarGeo, darkFeltMat);
  damperBar.position.set(0, 0.84, -0.02);
  group.add(damperBar);

  const stringGeo = new THREE.CylinderGeometry(0.0026, 0.0026, 1.0, 5);
  disposables.push(harpBarGeo, harpDiagGeo, damperBarGeo, stringGeo);

  for (let s = 0; s < 24; s++) {
    const t = s / 23;
    const xStart = -0.60 + t * 1.20;
    const len = 1.66 - t * 1.08;
    const strMesh = new THREE.Mesh(stringGeo, stringMat);
    strMesh.scale.y = len;
    strMesh.rotation.x = Math.PI / 2;
    strMesh.rotation.z = -0.14 + t * 0.08;
    strMesh.position.set(xStart + 0.05, 0.822, 0.12 - len * 0.5);
    group.add(strMesh);
  }

  // Tempered Clear Crystal Lid (Propped cleanly at 25 deg on left spine w/ fine glowing rim line)
  const lidGeo = new THREE.ExtrudeGeometry(solidSilhouette, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 24,
  });
  lidGeo.rotateX(-Math.PI / 2);
  const lidEdgesGeo = new THREE.EdgesGeometry(lidGeo, 28);

  const lidPivot = new THREE.Group();
  lidPivot.position.set(-0.74, 1.02, 0);
  lidPivot.rotation.z = -0.42;
  const lidMesh = new THREE.Mesh(lidGeo, crystalLidMat);
  lidMesh.position.set(0.74, 0, 0);
  lidMesh.renderOrder = 4;
  const lidEdges = new THREE.LineSegments(lidEdgesGeo, edgeLineMat);
  lidEdges.position.copy(lidMesh.position);
  lidPivot.add(lidMesh, lidEdges);
  group.add(lidPivot);
  disposables.push(lidGeo, lidEdgesGeo);

  const propStickGeo = new THREE.CylinderGeometry(0.01, 0.012, 0.58, 8);
  const propStick = new THREE.Mesh(propStickGeo, brassMat);
  propStick.position.set(0.58, 1.26, -0.22);
  propStick.rotation.z = 0.24;
  group.add(propStick);
  disposables.push(propStickGeo);

  // 3 Sculpted Chrome-Core Crystal Legs w/ Brass Casters + Pedal Lyre
  const legOuterGeo = new THREE.CylinderGeometry(0.048, 0.028, 0.72, 12);
  const legCoreGeo = new THREE.CylinderGeometry(0.02, 0.014, 0.72, 10);
  const casterGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.03, 12);
  const legCoords = [
    [-0.64, 0.37, 0.34],
    [0.64, 0.37, 0.34],
    [-0.36, 0.37, -1.52],
  ];
  for (const [lx, ly, lz] of legCoords) {
    const legGlass = new THREE.Mesh(legOuterGeo, crystalRimMat);
    legGlass.position.set(lx, ly + 0.015, lz);
    const legCore = new THREE.Mesh(legCoreGeo, chromeMat);
    legCore.position.set(lx, ly + 0.015, lz);
    const caster = new THREE.Mesh(casterGeo, brassMat);
    caster.position.set(lx, 0.015, lz);
    group.add(legGlass, legCore, caster);
  }
  disposables.push(legOuterGeo, legCoreGeo, casterGeo);

  const lyreColGeo = new THREE.BoxGeometry(0.14, 0.70, 0.04);
  const lyreCol = new THREE.Mesh(lyreColGeo, frameObsidianMat);
  lyreCol.position.set(0, 0.37, 0.24);
  group.add(lyreCol);

  const pedalBoxGeo = new THREE.BoxGeometry(0.28, 0.045, 0.08);
  const pedalBox = new THREE.Mesh(pedalBoxGeo, frameObsidianMat);
  pedalBox.position.set(0, 0.055, 0.24);
  group.add(pedalBox);

  const pedalGeo = new THREE.BoxGeometry(0.036, 0.014, 0.09);
  for (let p = -1; p <= 1; p++) {
    const ped = new THREE.Mesh(pedalGeo, brassMat);
    ped.position.set(p * 0.075, 0.06, 0.31);
    group.add(ped);
  }
  disposables.push(lyreColGeo, pedalBoxGeo, pedalGeo);

  // Sleek Keybed Chassis, Cheek Blocks, Brass Fallboard Badge & Clear Music Desk
  const keybedGeo = new THREE.BoxGeometry(1.52, 0.075, 0.42);
  const keybed = new THREE.Mesh(keybedGeo, frameObsidianMat);
  keybed.position.set(0, 0.72, 0.48);
  group.add(keybed);

  const cheekGeo = new THREE.BoxGeometry(0.06, 0.13, 0.38);
  const leftCheek = new THREE.Mesh(cheekGeo, frameObsidianMat);
  leftCheek.position.set(-0.73, 0.79, 0.48);
  const rightCheek = new THREE.Mesh(cheekGeo, frameObsidianMat);
  rightCheek.position.set(0.73, 0.79, 0.48);
  group.add(leftCheek, rightCheek);

  const railGlowGeo = new THREE.BoxGeometry(1.48, 0.012, 0.014);
  const frontRailGlow = new THREE.Mesh(railGlowGeo, amberEdgeMat);
  frontRailGlow.position.set(0, 0.752, 0.692);
  group.add(frontRailGlow);

  const fallboardGeo = new THREE.BoxGeometry(1.40, 0.105, 0.06);
  const fallboard = new THREE.Mesh(fallboardGeo, frameObsidianMat);
  fallboard.position.set(0, 0.83, 0.30);
  group.add(fallboard);

  const musicDeskGeo = new THREE.BoxGeometry(0.78, 0.26, 0.012);
  const musicDesk = new THREE.Mesh(musicDeskGeo, crystalLidMat);
  musicDesk.position.set(0, 1.01, 0.22);
  musicDesk.rotation.x = -0.26;
  musicDesk.renderOrder = 3;
  group.add(musicDesk);
  disposables.push(keybedGeo, cheekGeo, railGlowGeo, fallboardGeo, musicDeskGeo);

  // Real Interactive 29-Key Keyboard (C3 MIDI 48 .. E5 MIDI 76)
  const WHITE_SEMITONES = new Set([0, 2, 4, 5, 7, 9, 11]);
  const WHITE_COUNT = 17;
  const keyboardWidth = 1.34;
  const whitePitch = keyboardWidth / WHITE_COUNT;
  const whiteKeyW = whitePitch * 0.89;
  const whiteKeyLen = 0.27;
  const whiteKeyH = 0.032;
  const blackKeyW = whitePitch * 0.56;
  const blackKeyLen = 0.175;
  const blackKeyH = 0.036;

  const whiteKeyGeo = new THREE.BoxGeometry(whiteKeyW, whiteKeyH, whiteKeyLen);
  const blackKeyGeo = new THREE.BoxGeometry(blackKeyW, blackKeyH, blackKeyLen);
  disposables.push(whiteKeyGeo, blackKeyGeo);

  let whiteIdx = 0;
  for (let midi = 48; midi <= 76; midi++) {
    const semi = midi % 12;
    const isWhite = WHITE_SEMITONES.has(semi);
    const noteName = formatMidiNote(midi);

    if (isWhite) {
      const kx = -keyboardWidth / 2 + (whiteIdx + 0.5) * whitePitch;
      const pivot = new THREE.Group();
      pivot.position.set(kx, 0.776, 0.335);

      const mat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.03,
        roughness: 0.14,
        metalness: 0.06,
      });
      disposables.push(mat);

      const mesh = new THREE.Mesh(whiteKeyGeo, mat);
      mesh.position.set(0, 0, whiteKeyLen * 0.5);
      const binding: PianoKeyHitBinding = {
        kind: 'piano_key',
        midiNote: midi,
        noteName,
        isBlack: false,
        label: `Glass Piano ${noteName}`,
        keyGroup: pivot,
        keyMat: mat,
        pressAmount: 0,
        baseEmissive: 0.03,
      };
      mesh.userData.binding = binding;
      pivot.add(mesh);
      group.add(pivot);
      keyBindings.push(binding);
      hitMeshes.push(mesh);
      whiteIdx += 1;
    } else {
      const kx = -keyboardWidth / 2 + whiteIdx * whitePitch;
      const pivot = new THREE.Group();
      pivot.position.set(kx, 0.802, 0.335);

      const mat = new THREE.MeshStandardMaterial({
        color: 0x090d16,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.05,
        roughness: 0.2,
        metalness: 0.4,
      });
      disposables.push(mat);

      const mesh = new THREE.Mesh(blackKeyGeo, mat);
      mesh.position.set(0, 0, blackKeyLen * 0.5);
      const binding: PianoKeyHitBinding = {
        kind: 'piano_key',
        midiNote: midi,
        noteName,
        isBlack: true,
        label: `Glass Piano ${noteName}`,
        keyGroup: pivot,
        keyMat: mat,
        pressAmount: 0,
        baseEmissive: 0.05,
      };
      mesh.userData.binding = binding;
      pivot.add(mesh);
      group.add(pivot);
      keyBindings.push(binding);
      hitMeshes.push(mesh);
    }
  }

  // Sleek Obsidian & Chrome Piano Bench
  const benchGroup = new THREE.Group();
  benchGroup.position.set(0, 0, 1.08);
  group.add(benchGroup);
  const benchPadGeo = new THREE.BoxGeometry(0.92, 0.075, 0.38);
  const benchPadMat = new THREE.MeshStandardMaterial({
    color: 0x16181f,
    roughness: 0.48,
    metalness: 0.16,
  });
  const benchPad = new THREE.Mesh(benchPadGeo, benchPadMat);
  benchPad.position.y = 0.49;
  benchGroup.add(benchPad);
  const benchLegGeo = new THREE.BoxGeometry(0.05, 0.46, 0.05);
  for (const bx of [-0.38, 0.38]) {
    for (const bz of [-0.13, 0.13]) {
      const bl = new THREE.Mesh(benchLegGeo, chromeMat);
      bl.position.set(bx, 0.23, bz);
      benchGroup.add(bl);
    }
  }
  disposables.push(benchPadGeo, benchPadMat, benchLegGeo);

  // Flush Under-Desk Wireless/Optical SSL Bridge Module (zero exposed cables!)
  const jackBoxGeo = new THREE.BoxGeometry(0.22, 0.05, 0.10);
  const jackBox = new THREE.Mesh(jackBoxGeo, frameObsidianMat);
  jackBox.position.set(0.42, 0.72, -0.35);
  group.add(jackBox);
  const jackLedGeo = new THREE.BoxGeometry(0.08, 0.015, 0.018);
  const jackLed = new THREE.Mesh(jackLedGeo, cyanEdgeMat);
  jackLed.position.set(0.42, 0.72, -0.405);
  group.add(jackLed);
  disposables.push(jackBoxGeo, jackLedGeo);

  const triggerVisualPress = (midiNote: number) => {
    const target = keyBindings.find((k) => k.midiNote === midiNote);
    if (!target) return;
    target.pressAmount = 1.0;
  };

  const update = (dt: number) => {
    const decay = Math.min(1, dt * 8.5);
    for (let i = 0; i < keyBindings.length; i++) {
      const kb = keyBindings[i];
      if (kb.pressAmount > 0.001) {
        kb.pressAmount = Math.max(0, kb.pressAmount - decay);
        kb.keyGroup.rotation.x = kb.pressAmount * 0.088;
        kb.keyMat.emissiveIntensity = kb.baseEmissive + kb.pressAmount * 1.15;
      } else if (kb.keyGroup.rotation.x !== 0) {
        kb.keyGroup.rotation.x = 0;
        kb.keyMat.emissiveIntensity = kb.baseEmissive;
      }
    }
  };

  const dispose = () => {
    scene.remove(group);
    for (const d of disposables) d.dispose();
  };

  return {
    group,
    keyBindings,
    hitMeshes,
    triggerVisualPress,
    update,
    dispose,
  };
}
