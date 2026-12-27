import * as THREE from 'three';
import type { SeatMode } from '../../types/studio';
import { createAimHeadrestLogoTexture, createCamoLeatherTexture } from './textures';

export interface RacingChairHitBinding {
  kind: 'chair';
  label: string;
}

export interface RacingChairHandle {
  rootGroup: THREE.Group;
  swivelGroup: THREE.Group;
  hitMeshes: THREE.Mesh[];
  position: THREE.Vector3; // World center on studio floor
  radius: number;
  yaw: number;
  spinVelocity: number;
  setFirstPersonClearance: (hideBackrest: boolean) => void;
  update: (dt: number, seatMode: SeatMode, targetSeatYaw: number) => void;
  applyBumpImpulse: (playerPos: THREE.Vector3, playerVelX: number, playerVelZ: number) => number;
  dispose: () => void;
}

/**
 * Multi-part Yellow & Orange Camo Leather AIM Gaming Racing Chair.
 * Pivots smoothly at bottom center (y=0) with independent 5-star caster base
 * and free-spinning bucket seat assembly.
 */
export function buildAimRacingChair(
  scene: THREE.Scene,
  maxAnisotropy: number,
  chairPos: THREE.Vector3
): RacingChairHandle {
  const rootGroup = new THREE.Group();
  rootGroup.position.copy(chairPos);
  scene.add(rootGroup);

  const swivelGroup = new THREE.Group();
  rootGroup.add(swivelGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const camoTex = createCamoLeatherTexture(maxAnisotropy);
  const logoTex = createAimHeadrestLogoTexture(maxAnisotropy);

  const camoLeatherMat = new THREE.MeshStandardMaterial({
    map: camoTex,
    roughness: 0.44,
    metalness: 0.08,
  });
  const blackBolsterMat = new THREE.MeshStandardMaterial({
    color: 0x14151a,
    roughness: 0.56,
    metalness: 0.14,
  });
  const amberAccentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.25,
    roughness: 0.28,
    metalness: 0.72,
  });
  const baseMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e2028,
    roughness: 0.3,
    metalness: 0.88,
  });
  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xe4e4e7,
    roughness: 0.16,
    metalness: 0.94,
    clearcoat: 0.5,
  });
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTex });
  disposables.push(camoTex, logoTex, camoLeatherMat, blackBolsterMat, amberAccentMat, baseMetalMat, chromeMat, logoMat);

  // 1. 5-Star Die-Cast Base + Dual Casters (stationary on floor while top swivels)
  const hubGeo = new THREE.CylinderGeometry(0.09, 0.11, 0.1, 16);
  const hub = new THREE.Mesh(hubGeo, baseMetalMat);
  hub.position.y = 0.09;
  hub.castShadow = true;
  rootGroup.add(hub);

  const spokeGeo = new THREE.BoxGeometry(0.065, 0.045, 0.46);
  const wheelGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.052, 16);
  wheelGeo.rotateZ(Math.PI / 2);

  for (let i = 0; i < 5; i++) {
    const angle = (i * Math.PI * 2) / 5;
    const spoke = new THREE.Mesh(spokeGeo, baseMetalMat);
    spoke.position.set(Math.sin(angle) * 0.23, 0.078, Math.cos(angle) * 0.23);
    spoke.rotation.y = angle;
    spoke.rotation.x = 0.08;
    spoke.castShadow = true;
    rootGroup.add(spoke);

    const caster = new THREE.Mesh(wheelGeo, blackBolsterMat);
    caster.position.set(Math.sin(angle) * 0.43, 0.042, Math.cos(angle) * 0.43);
    caster.rotation.y = angle;
    rootGroup.add(caster);
  }

  // Pneumatic Gas Lift Column
  const liftOuterGeo = new THREE.CylinderGeometry(0.046, 0.052, 0.22, 16);
  const liftOuter = new THREE.Mesh(liftOuterGeo, blackBolsterMat);
  liftOuter.position.y = 0.22;
  rootGroup.add(liftOuter);

  const pistonGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.22, 16);
  const piston = new THREE.Mesh(pistonGeo, chromeMat);
  piston.position.y = 0.38;
  rootGroup.add(piston);
  disposables.push(hubGeo, spokeGeo, wheelGeo, liftOuterGeo, pistonGeo);

  // 2. Swivel Tilt Mechanism & Camo Seat Cushion + Side Thigh Bolsters
  const mechGeo = new THREE.BoxGeometry(0.28, 0.08, 0.3);
  const mech = new THREE.Mesh(mechGeo, baseMetalMat);
  mech.position.y = 0.47;
  swivelGroup.add(mech);

  // Note: chair "front" faces local -Z (towards center table at z=-1.65 when yaw=0!)
  const seatBaseGeo = new THREE.BoxGeometry(0.54, 0.11, 0.56);
  const seatBase = new THREE.Mesh(seatBaseGeo, camoLeatherMat);
  seatBase.position.set(0, 0.54, -0.02);
  seatBase.castShadow = true;
  seatBase.receiveShadow = true;
  swivelGroup.add(seatBase);

  const thighBolsterGeo = new THREE.BoxGeometry(0.11, 0.16, 0.58);
  [-1, 1].forEach((side) => {
    const tb = new THREE.Mesh(thighBolsterGeo, blackBolsterMat);
    tb.position.set(side * 0.295, 0.575, -0.02);
    tb.rotation.z = side * -0.14;
    tb.castShadow = true;
    swivelGroup.add(tb);

    const stripeGeo = new THREE.BoxGeometry(0.02, 0.12, 0.56);
    const stripe = new THREE.Mesh(stripeGeo, amberAccentMat);
    stripe.position.set(side * 0.24, 0.59, -0.02);
    swivelGroup.add(stripe);
    disposables.push(stripeGeo);
  });

  // 3. Recline Hinges + 4D Armrests
  const armStalkGeo = new THREE.BoxGeometry(0.045, 0.26, 0.055);
  const armPadGeo = new THREE.BoxGeometry(0.1, 0.045, 0.34);
  [-1, 1].forEach((side) => {
    const stalk = new THREE.Mesh(armStalkGeo, baseMetalMat);
    stalk.position.set(side * 0.365, 0.64, 0.04);
    swivelGroup.add(stalk);

    const pad = new THREE.Mesh(armPadGeo, blackBolsterMat);
    pad.position.set(side * 0.365, 0.77, -0.02);
    pad.castShadow = true;
    swivelGroup.add(pad);
  });

  // 4. Sculpted Racing Backrest (Camo center + Carbon Wing Bolsters + AIM Headrest)
  const backrestGroup = new THREE.Group();
  backrestGroup.position.set(0, 0.58, 0.25);
  backrestGroup.rotation.x = 0.14; // slight ergonomic recline backwards (+Z)
  swivelGroup.add(backrestGroup);

  const backCoreGeo = new THREE.BoxGeometry(0.5, 0.86, 0.11);
  const backCore = new THREE.Mesh(backCoreGeo, camoLeatherMat);
  backCore.position.set(0, 0.45, 0);
  backCore.castShadow = true;
  backrestGroup.add(backCore);

  // Rear protective carbon shell
  const backShellGeo = new THREE.BoxGeometry(0.56, 0.9, 0.04);
  const backShell = new THREE.Mesh(backShellGeo, blackBolsterMat);
  backShell.position.set(0, 0.46, 0.065);
  backrestGroup.add(backShell);

  // Racing shoulder bolsters
  const sideWingGeo = new THREE.BoxGeometry(0.11, 0.86, 0.15);
  [-1, 1].forEach((side) => {
    const wing = new THREE.Mesh(sideWingGeo, blackBolsterMat);
    wing.position.set(side * 0.285, 0.45, -0.025);
    wing.rotation.y = side * -0.22;
    wing.castShadow = true;
    backrestGroup.add(wing);

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.82, 0.04), amberAccentMat);
    trim.position.set(side * 0.235, 0.45, -0.07);
    backrestGroup.add(trim);
    disposables.push(trim.geometry);
  });

  // Lumbar Cushion in Camo Leather
  const lumbarGeo = new THREE.BoxGeometry(0.36, 0.16, 0.09);
  const lumbar = new THREE.Mesh(lumbarGeo, camoLeatherMat);
  lumbar.position.set(0, 0.19, -0.08);
  backrestGroup.add(lumbar);

  // Harness Pass-Through Bezels
  const slotGeo = new THREE.BoxGeometry(0.14, 0.06, 0.13);
  [-0.12, 0.12].forEach((sx) => {
    const slot = new THREE.Mesh(slotGeo, amberAccentMat);
    slot.position.set(sx, 0.72, -0.01);
    backrestGroup.add(slot);
  });

  // Top Racing Headrest Pillow + AIM Logo Plate (visible from front AND rear!)
  const headrestGeo = new THREE.BoxGeometry(0.36, 0.24, 0.13);
  const headrest = new THREE.Mesh(headrestGeo, blackBolsterMat);
  headrest.position.set(0, 0.98, -0.015);
  headrest.castShadow = true;
  backrestGroup.add(headrest);

  const logoPlateGeo = new THREE.PlaneGeometry(0.31, 0.155);
  const logoFront = new THREE.Mesh(logoPlateGeo, logoMat);
  logoFront.position.set(0, 0.98, -0.083);
  logoFront.rotation.y = Math.PI; // Faces -Z (forward)
  // Fix: PlaneGeometry front is +Z. To face -Z (front of chair), rotateY(Math.PI) mirrors X if UV wasn't flipped;
  // actually in Three.js rotating PlaneGeometry Y by Math.PI keeps text readable from -Z!
  backrestGroup.add(logoFront);

  const logoBack = new THREE.Mesh(logoPlateGeo, logoMat);
  logoBack.position.set(0, 0.98, 0.055); // Faces +Z (visible from FPS spawn!)
  backrestGroup.add(logoBack);

  // Invisible hit collider for easy tap-to-sit / bump selection on mobile & desktop
  const hitGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.55, 12);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, 0.8, 0.05);
  hitMesh.userData.binding = {
    kind: 'chair',
    label: 'AIM Camo Racing Chair',
  } satisfies RacingChairHitBinding;
  swivelGroup.add(hitMesh);

  disposables.push(
    mechGeo,
    seatBaseGeo,
    thighBolsterGeo,
    armStalkGeo,
    armPadGeo,
    backCoreGeo,
    backShellGeo,
    sideWingGeo,
    lumbarGeo,
    slotGeo,
    headrestGeo,
    logoPlateGeo,
    hitGeo,
    hitMat
  );

  const handle: RacingChairHandle = {
    rootGroup,
    swivelGroup,
    hitMeshes: [hitMesh],
    position: chairPos.clone(),
    radius: 0.88,
    yaw: 0,
    spinVelocity: 0,
    setFirstPersonClearance(hideBackrest: boolean) {
      backrestGroup.visible = !hideBackrest;
    },
    applyBumpImpulse(playerPos: THREE.Vector3, vx: number, vz: number) {
      const rx = playerPos.x - this.position.x;
      const rz = playerPos.z - this.position.z;
      const len = Math.hypot(rx, rz);
      if (len < 0.001) return 0;
      const nx = rx / len;
      const nz = rz / len;
      // 2D Cross product (r x v) gives spin direction & strength
      const cross = nx * vz - nz * vx;
      const speed = Math.hypot(vx, vz);
      const torque = (cross * 4.8 + (Math.abs(cross) < 0.15 ? 2.4 * speed : 0)) * (speed > 0.05 ? 1 : 0);
      this.spinVelocity = THREE.MathUtils.clamp(this.spinVelocity + torque, -14, 14);
      return Math.abs(torque);
    },
    update(dt: number, seatMode: SeatMode, targetSeatYaw: number) {
      if (Math.abs(this.spinVelocity) > 0.35) {
        this.yaw += this.spinVelocity * dt;
        this.spinVelocity *= Math.exp(-2.8 * dt);
      } else if (seatMode === 'seated') {
        let diff = ((targetSeatYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * (1 - Math.exp(-8.5 * dt));
        this.spinVelocity = THREE.MathUtils.damp(this.spinVelocity, 0, 7, dt);
      } else {
        this.yaw += this.spinVelocity * dt;
        this.spinVelocity *= Math.exp(-2.6 * dt);
        if (Math.abs(this.spinVelocity) < 0.01) this.spinVelocity = 0;
      }
      swivelGroup.rotation.y = this.yaw;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };

  return handle;
}
