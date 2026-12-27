import * as THREE from 'three';

function applyTextureDefaults(tex: THREE.CanvasTexture, maxAnisotropy: number, repeatX = 1, repeatY = 1) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, maxAnisotropy);
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Obsidian-black & warm-amber honeycomb hexagonal tile floor texture.
 */
export function createHoneycombFloorTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#09090c';
  ctx.fillRect(0, 0, size, size);

  const r = 42;
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);

  for (let col = -1; col < Math.ceil(size / dx) + 2; col++) {
    for (let row = -1; row < Math.ceil(size / dy) + 2; row++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 !== 0 ? dy * 0.5 : 0);
      const shade = 14 + (((col * 17 + row * 31) & 7) * 2);

      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const ang = (Math.PI / 3) * k;
        const px = cx + (r - 2.2) * Math.cos(ang);
        const py = cy + (r - 2.2) * Math.sin(ang);
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      grad.addColorStop(0, `rgb(${shade + 6}, ${shade + 4}, ${shade + 6})`);
      grad.addColorStop(1, `rgb(${shade - 4}, ${shade - 4}, ${shade - 2})`);
      ctx.fillStyle = grad;
      ctx.fill();

      // Thin amber seam highlight on select honeycomb cells + crisp dark carbon grout
      const isAmberTrace = ((col * 13 + row * 29) & 7) === 0;
      ctx.strokeStyle = isAmberTrace ? 'rgba(245, 158, 11, 0.52)' : 'rgba(217, 119, 6, 0.16)';
      ctx.lineWidth = isAmberTrace ? 2.1 : 1.25;
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  return applyTextureDefaults(tex, maxAnisotropy, 10, 10);
}

/**
 * Yellow & orange tactical camo leather texture for the AIM gaming racing chair.
 */
export function createCamoLeatherTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Warm burnt orange base
  ctx.fillStyle = '#c2410c';
  ctx.fillRect(0, 0, size, size);

  // Deterministic organic camo patches in rich amber, bright racing yellow, deep tangerine & charcoal accents
  const patches: Array<{ x: number; y: number; rx: number; ry: number; rot: number; color: string }> = [
    { x: 90, y: 80, rx: 95, ry: 55, rot: 0.4, color: '#facc15' },
    { x: 260, y: 120, rx: 110, ry: 60, rot: -0.35, color: '#f59e0b' },
    { x: 420, y: 70, rx: 85, ry: 50, rot: 0.7, color: '#fb923c' },
    { x: 60, y: 230, rx: 105, ry: 58, rot: -0.2, color: '#ea580c' },
    { x: 215, y: 260, rx: 95, ry: 68, rot: 0.55, color: '#fde047' },
    { x: 390, y: 240, rx: 115, ry: 62, rot: -0.5, color: '#f59e0b' },
    { x: 120, y: 400, rx: 120, ry: 64, rot: 0.25, color: '#facc15' },
    { x: 310, y: 410, rx: 105, ry: 58, rot: -0.42, color: '#ea580c' },
    { x: 455, y: 385, rx: 85, ry: 56, rot: 0.65, color: '#fbbf24' },
    { x: 165, y: 155, rx: 48, ry: 26, rot: 0.9, color: '#1c1917' },
    { x: 350, y: 315, rx: 52, ry: 28, rot: -0.8, color: '#292524' },
    { x: 75, y: 335, rx: 42, ry: 24, rot: 0.3, color: '#1c1917' },
  ];

  const drawBlob = (cx: number, cy: number, rx: number, ry: number, rot: number, color: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(rx, 0);
    for (let a = 0; a <= Math.PI * 2 + 0.2; a += Math.PI / 6) {
      const wobble = 0.82 + 0.24 * Math.sin(a * 3 + cx * 0.05);
      ctx.lineTo(Math.cos(a) * rx * wobble, Math.sin(a) * ry * wobble);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  for (const p of patches) {
    drawBlob(p.x, p.y, p.rx, p.ry, p.rot, p.color);
    // Tile seams smoothly across edges
    drawBlob(p.x + size, p.y, p.rx, p.ry, p.rot, p.color);
    drawBlob(p.x - size, p.y, p.rx, p.ry, p.rot, p.color);
    drawBlob(p.x, p.y + size, p.rx, p.ry, p.rot, p.color);
    drawBlob(p.x, p.y - size, p.rx, p.ry, p.rot, p.color);
  }

  // Fine perforated leather grain + subtle racing diamond quilting
  ctx.fillStyle = 'rgba(12, 10, 9, 0.14)';
  for (let y = 8; y < size; y += 16) {
    for (let x = (y % 32 === 0 ? 8 : 16); x < size; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 1.35, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.strokeStyle = 'rgba(255, 237, 213, 0.16)';
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  return applyTextureDefaults(tex, maxAnisotropy, 1.5, 1.5);
}

/**
 * Embroidered "AIM" headrest crest texture on dark carbon weave with amber stitching.
 */
export function createAimHeadrestLogoTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#111114';
  ctx.fillRect(0, 0, w, h);

  // Subtle amber-orange racing border stitching
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 5;
  ctx.setLineDash([10, 6]);
  ctx.strokeRect(14, 14, w - 28, h - 28);
  ctx.setLineDash([]);

  // Hexagonal emblem frame
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(100, 44);
  ctx.lineTo(412, 44);
  ctx.lineTo(446, 128);
  ctx.lineTo(412, 212);
  ctx.lineTo(100, 212);
  ctx.lineTo(66, 128);
  ctx.closePath();
  ctx.fillStyle = '#18181d';
  ctx.fill();
  ctx.stroke();

  const textGrad = ctx.createLinearGradient(0, 65, 0, 175);
  textGrad.addColorStop(0, '#fef08a');
  textGrad.addColorStop(0.5, '#f59e0b');
  textGrad.addColorStop(1, '#ea580c');
  ctx.fillStyle = textGrad;
  ctx.font = '900 94px "Archivo", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AIM', w * 0.5, 114);

  ctx.fillStyle = '#e4e4e7';
  ctx.font = '700 20px "IBM Plex Mono", monospace';
  ctx.fillText('RACING MASTERING SERIES', w * 0.5, 180);

  const tex = new THREE.CanvasTexture(canvas);
  return applyTextureDefaults(tex, maxAnisotropy);
}

/**
 * SSL 9000 Mixing & Routing Console brushed gunmetal surface texture (2048x640).
 */
export function createSslSurfaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 2048;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#222631');
  bg.addColorStop(0.5, '#191d26');
  bg.addColorStop(1, '#11141b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Fine horizontal brushed slate grain
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  for (let y = 0; y < h; y += 3) {
    ctx.fillRect(0, y, w, 1);
  }

  // Horizontal section divider rule separating upper British EQ/Dyn section & fader bay
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, 265);
  ctx.lineTo(w - 16, 265);
  ctx.stroke();

  const strips = [
    { label: 'CH 1 · CAB I', sub: 'TUBE / CMP / EQ', color: '#f59e0b' },
    { label: 'CH 2 · CAB II', sub: 'NULL / SPACE / 0dB', color: '#22d3ee' },
    { label: 'CH 3 · CAB III', sub: 'TAPE / LUX / M-S', color: '#fbbf24' },
    { label: 'CH 4 · CAB IV', sub: 'DAC / PKD / AGD', color: '#34d399' },
    { label: 'SSL 9000 · MASTER', sub: 'G-BUS COMP · DIM · MONO', color: '#f8fafc' },
  ];

  const colW = w / strips.length;
  const eqColors = ['#ef4444', '#22c55e', '#38bdf8', '#e4e4e7'];
  const eqLabels = ['TRIM / DRIVE', 'HF / HMF', 'LMF / LF', 'DYN / AUX'];

  strips.forEach((s, i) => {
    const x0 = i * colW;
    if (i > 0) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x0, 18);
      ctx.lineTo(x0, h - 18);
      ctx.stroke();
    }

    // Scribble top bar + SSL header
    ctx.fillStyle = s.color;
    ctx.fillRect(x0 + 22, 18, colW - 44, 10);

    ctx.fillStyle = '#f4f4f5';
    ctx.font = '700 32px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(s.label, x0 + colW * 0.5, 62);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 18px "IBM Plex Mono", monospace';
    ctx.fillText(s.sub, x0 + colW * 0.5, 92);

    // British color-coded rotary scale markings (4 dial arcs)
    const knobPositions = [
      { kx: x0 + colW * 0.28, ky: 146 },
      { kx: x0 + colW * 0.72, ky: 146 },
      { kx: x0 + colW * 0.28, ky: 222 },
      { kx: x0 + colW * 0.72, ky: 222 },
    ];
    knobPositions.forEach((kp, ki) => {
      for (let t = 0; t <= 10; t++) {
        const ang = Math.PI * 0.75 + (t / 10) * Math.PI * 1.5;
        ctx.strokeStyle = t === 5 ? eqColors[ki] : 'rgba(203, 213, 225, 0.45)';
        ctx.lineWidth = t === 5 ? 2.6 : 1.6;
        ctx.beginPath();
        ctx.moveTo(kp.kx + Math.cos(ang) * 24, kp.ky + Math.sin(ang) * 24);
        ctx.lineTo(kp.kx + Math.cos(ang) * 32, kp.ky + Math.sin(ang) * 32);
        ctx.stroke();
      }
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '600 13px "IBM Plex Mono", monospace';
      ctx.fillText(i === 4 ? ['RATIO', 'ATK', 'REL', 'MAKEUP'][ki] : eqLabels[ki], kp.kx, kp.ky + 41);
    });

    // Fader scale ticks + dB labels in lower bay
    const fx = x0 + colW * 0.36;
    const dbLabels = ['+10', '+5', '0', '-5', '-10', '-20', '-30', '-40', '-∞'];
    ctx.strokeStyle = 'rgba(228, 228, 231, 0.55)';
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '600 15px "IBM Plex Mono", monospace';
    ctx.lineWidth = 2;
    for (let t = 0; t <= 8; t++) {
      const ty = 318 + t * 34;
      const isZero = t === 2;
      ctx.strokeStyle = isZero ? '#f59e0b' : 'rgba(228, 228, 231, 0.45)';
      ctx.beginPath();
      ctx.moveTo(fx - 46, ty);
      ctx.lineTo(fx - 20, ty);
      ctx.moveTo(fx + 20, ty);
      ctx.lineTo(fx + 46, ty);
      ctx.stroke();
      ctx.fillStyle = isZero ? '#fbbf24' : '#94a3b8';
      ctx.fillText(dbLabels[t], fx - 64, ty + 5);
    }

    // Channel Switch Labels (Right side of fader bay)
    const sx = x0 + colW * 0.72;
    ctx.font = '700 16px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(i === 4 ? 'BUS PWR' : 'CH ON', sx, 342);
    ctx.fillText(i === 4 ? 'DIM -12' : 'SOLO', sx, 434);
    ctx.fillText(i === 4 ? 'MONO' : 'CUT', sx, 526);
  });

  const tex = new THREE.CanvasTexture(canvas);
  return applyTextureDefaults(tex, maxAnisotropy);
}
