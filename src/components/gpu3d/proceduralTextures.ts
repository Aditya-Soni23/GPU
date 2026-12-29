import * as THREE from 'three';

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createBrushedMetalTexture(baseHex = '#23272e', anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 256);
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle horizontal brushed streaks
  for (let y = 0; y < 256; y++) {
    const shade = (Math.random() - 0.5) * 18;
    const alpha = 0.04 + Math.random() * 0.08;
    ctx.fillStyle = shade > 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(0, y, 512, 1);
  }

  // Fine hairline grain variation
  for (let i = 0; i < 420; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    const len = 30 + Math.random() * 140;
    ctx.fillStyle = `rgba(255,255,255,${0.015 + Math.random() * 0.03})`;
    ctx.fillRect(x, y, len, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createPcbTextures(anisotropy = 4): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [canvas, ctx] = createCanvas(512, 256);
  const [rCanvas, rCtx] = createCanvas(512, 256);

  // Deep solder-mask charcoal-green base
  ctx.fillStyle = '#121815';
  ctx.fillRect(0, 0, 512, 256);

  rCtx.fillStyle = '#c8c8c8'; // matte fiberglass
  rCtx.fillRect(0, 0, 512, 256);

  // Trace routing buses
  ctx.strokeStyle = 'rgba(118, 185, 0, 0.14)';
  ctx.lineWidth = 1.4;
  rCtx.strokeStyle = '#707070';
  rCtx.lineWidth = 1.6;

  for (let i = 0; i < 42; i++) {
    const y = 18 + i * 5.2;
    const splitX = 70 + ((i * 37) % 190);
    const jog = (i % 2 === 0 ? 1 : -1) * 8;
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(splitX, y);
    ctx.lineTo(splitX + 14, y + jog);
    ctx.lineTo(485, y + jog);
    ctx.stroke();

    rCtx.beginPath();
    rCtx.moveTo(20, y);
    rCtx.lineTo(splitX, y);
    rCtx.lineTo(splitX + 14, y + jog);
    rCtx.lineTo(485, y + jog);
    rCtx.stroke();
  }

  // Subtle gold vias and SMD solder pads
  for (let i = 0; i < 160; i++) {
    const x = 24 + ((i * 83) % 460);
    const y = 20 + ((i * 53) % 210);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(196, 162, 82, 0.55)' : 'rgba(160, 172, 168, 0.25)';
    ctx.beginPath();
    ctx.arc(x, y, i % 5 === 0 ? 2.4 : 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Silkscreen markings
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(18, 16, 476, 224);

  ctx.fillStyle = 'rgba(235,240,238,0.45)';
  ctx.font = '600 11px monospace';
  ctx.fillText('TU117-300-A1', 198, 42);
  ctx.fillText('PG165 REV 1.0', 36, 228);
  ctx.fillText('DIAMOND SYSTEMS REF PCB', 320, 228);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.anisotropy = anisotropy;

  return { map, roughnessMap };
}

export function createFanHubTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 256);
  const cx = 128;
  const cy = 128;

  // Radial spun aluminum sheen
  const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 128);
  bg.addColorStop(0, '#3a3f47');
  bg.addColorStop(0.55, '#1d2026');
  bg.addColorStop(0.88, '#2d323a');
  bg.addColorStop(1, '#14171c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Concentric brushed grooves
  for (let r = 10; r < 126; r += 3) {
    ctx.strokeStyle = r % 6 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Outer chamfer highlight ring
  ctx.strokeStyle = 'rgba(118, 185, 0, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 98, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle geometric diamond emblem in center
  ctx.strokeStyle = 'rgba(243, 244, 246, 0.82)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - 42);
  ctx.lineTo(cx + 34, cy);
  ctx.lineTo(cx, cy + 42);
  ctx.lineTo(cx - 34, cy);
  ctx.closePath();
  ctx.stroke();

  ctx.fillStyle = 'rgba(118, 185, 0, 0.9)';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 16);
  ctx.lineTo(cx + 12, cy);
  ctx.lineTo(cx, cy + 16);
  ctx.lineTo(cx - 12, cy);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createSideBrandingTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(1024, 160);
  ctx.fillStyle = '#181b21';
  ctx.fillRect(0, 0, 1024, 160);

  // Subtle brushed metal sweep
  const grad = ctx.createLinearGradient(0, 0, 0, 160);
  grad.addColorStop(0, '#232830');
  grad.addColorStop(0.5, '#171a20');
  grad.addColorStop(1, '#101216');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 160);

  // Hairline horizontal trim
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(42, 22, 940, 2);
  ctx.fillRect(42, 136, 940, 2);

  // Crisp GEFORCE GTX branding
  ctx.fillStyle = '#e5e7eb';
  ctx.font = '700 54px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText('GEFORCE GTX', 68, 82);

  // Model suffix
  ctx.fillStyle = '#76b900';
  ctx.font = '600 44px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('1650', 954, 83);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createBackplateGraphicTexture(anisotropy = 4): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(1024, 512);
  ctx.fillStyle = '#16191f';
  ctx.fillRect(0, 0, 1024, 512);

  // Subtle diagonal brushed grain
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    ctx.fillStyle = `rgba(255,255,255,${0.012 + Math.random() * 0.025})`;
    ctx.fillRect(x, y, 80 + Math.random() * 180, 1);
  }

  // Architectural diagonal accent lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(640, 0);
  ctx.lineTo(900, 512);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(672, 0);
  ctx.lineTo(932, 512);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(118, 185, 0, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(656, 0);
  ctx.lineTo(916, 512);
  ctx.stroke();

  // Technical laser-etched backplate markings
  ctx.fillStyle = 'rgba(229, 231, 235, 0.55)';
  ctx.font = '700 42px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('GEFORCE GTX', 78, 420);

  ctx.fillStyle = 'rgba(156, 163, 175, 0.42)';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText('1650 · 4GB · TU117', 78, 460);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(156, 163, 175, 0.32)';
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('DIAMOND SYSTEMS', 948, 72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 512);
  const grad = ctx.createRadialGradient(256, 256, 18, 256, 256, 250);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.45, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(0.78, 'rgba(0, 0, 0, 0.08)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
