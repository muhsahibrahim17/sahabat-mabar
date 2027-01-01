import * as THREE from 'three';

export type ArenaSurfaceKind = 'football' | 'futsal' | 'court' | 'community';
export type SurfaceTheme = 'tanah-merah' | 'rumput';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function makeCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

/**
 * /normal mapping: Mengubah grayscale heightmap kanvas menjadi tangent-space normal map
 * dengan filter Sobel 3x3 (wrapping seamless) di ruang warna linear (THREE.NoColorSpace).
 */
export function createNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number = 1,
  repeatY: number = 1,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d');
  const { canvas: outCanvas, ctx: outCtx } = makeCanvas(w, h);

  if (hCtx && outCtx) {
    const src = hCtx.getImageData(0, 0, w, h).data;
    const dst = outCtx.createImageData(w, h);
    const d = dst.data;

    const sample = (x: number, y: number): number => {
      const wx = ((x % w) + w) % w;
      const wy = ((y % h) + h) % h;
      return src[(wy * w + wx) * 4] / 255;
    };

    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const tl = sample(x - 1, y - 1);
        const t = sample(x, y - 1);
        const tr = sample(x + 1, y - 1);
        const l = sample(x - 1, y);
        const r = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const b = sample(x, y + 1);
        const br = sample(x + 1, y + 1);

        const dx = (tr + 2 * r + br - tl - 2 * l - bl) * strength;
        const dy = (bl + 2 * b + br - tl - 2 * t - tr) * strength;
        const nx = -dx;
        const ny = -dy;
        const nz = 1.0;
        const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);

        const idx = (y * w + x) * 4;
        d[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
        d[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
        d[idx + 3] = 255;
      }
    }
    outCtx.putImageData(dst, 0, 0);
  }

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

export function createSkyTexture(theme: SurfaceTheme = 'tanah-merah'): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(1024, 512);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    if (theme === 'tanah-merah') {
      grad.addColorStop(0.0, '#4171a6');
      grad.addColorStop(0.24, '#79a1c1');
      grad.addColorStop(0.45, '#d6b992');
      grad.addColorStop(0.6, '#f4c579');
      grad.addColorStop(0.74, '#eab068');
      grad.addColorStop(1.0, '#af7e4f');
    } else {
      grad.addColorStop(0.0, '#2a4168');
      grad.addColorStop(0.24, '#4e6386');
      grad.addColorStop(0.42, '#9a6e7c');
      grad.addColorStop(0.55, '#dc865a');
      grad.addColorStop(0.65, '#f6b16a');
      grad.addColorStop(0.75, '#ffd08f');
      grad.addColorStop(1.0, '#c88c63');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 512);

    const sunGlow = ctx.createRadialGradient(250, 272, 16, 250, 272, 320);
    sunGlow.addColorStop(0.0, 'rgba(255, 250, 224, 0.94)');
    sunGlow.addColorStop(0.22, 'rgba(255, 222, 146, 0.62)');
    sunGlow.addColorStop(0.6, 'rgba(244, 168, 92, 0.24)');
    sunGlow.addColorStop(1.0, 'rgba(244, 168, 92, 0.0)');
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, 1024, 512);

    const rand = mulberry32(421);
    for (let i = 0; i < 38; i += 1) {
      const cx = rand() * 1024;
      const cy = 92 + rand() * 195;
      const rw = 44 + rand() * 98;
      const rh = 9 + rand() * 19;
      ctx.fillStyle = 'rgba(255, 245, 224, 0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 210, 152, 0.16)';
      ctx.beginPath();
      ctx.ellipse(cx - rw * 0.12, cy + rh * 0.3, rw * 0.72, rh * 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

export function createSunHaloTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 128);
    grad.addColorStop(0.0, 'rgba(255, 252, 232, 0.98)');
    grad.addColorStop(0.2, 'rgba(255, 234, 174, 0.78)');
    grad.addColorStop(0.5, 'rgba(255, 184, 96, 0.28)');
    grad.addColorStop(1.0, 'rgba(255, 150, 60, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createHazeBandTexture(hexColor: string): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 128);
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, `${hexColor}00`);
    grad.addColorStop(0.55, `${hexColor}52`);
    grad.addColorStop(0.85, `${hexColor}2c`);
    grad.addColorStop(1.0, `${hexColor}00`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * /procedural texture + /normal mapping + /weathering untuk permukaan lapangan
 */
export function createPitchTextureSet(
  kind: ArenaSurfaceKind,
  theme: SurfaceTheme = 'tanah-merah',
  halfW?: number,
  halfD?: number,
): PBRTextureSet {
  const effHalfW =
    halfW ??
    (kind === 'football' ? 52.5 : kind === 'futsal' ? 20 : kind === 'court' ? 13.5 : 14);
  const effHalfD =
    halfD ??
    (kind === 'football' ? 34 : kind === 'futsal' ? 10 : kind === 'court' ? 8.5 : 10);

  // Cocokkan persis dengan PlaneGeometry(halfW * 2 + 4.8, halfD * 2 + 4.8) di kampungProps.ts
  const apronM = 2.4;
  const meshW = effHalfW * 2 + apronM * 2;
  const meshD = effHalfD * 2 + apronM * 2;

  const W = kind === 'football' ? 1536 : 1024;
  const H = Math.max(512, Math.round((W * meshD) / meshW));
  const HW = Math.round(W / 2);
  const HH = Math.round(H / 2);

  const mx = (apronM / meshW) * W;
  const my = (apronM / meshD) * H;
  const pxPerM = (W - mx * 2) / (effHalfW * 2);
  const fieldW = W - mx * 2;
  const fieldH = H - my * 2;

  const { canvas, ctx } = makeCanvas(W, H);
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(HW, HH);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(HW, HH);

  const rand = mulberry32(kind === 'football' ? 102 : 204);

  if (hCtx) {
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, HW, HH);
    for (let i = 0; i < 8500; i += 1) {
      const v = Math.floor(96 + rand() * 68);
      hCtx.fillStyle = `rgb(${v},${v},${v})`;
      hCtx.fillRect(rand() * HW, rand() * HH, 2 + rand() * 2, 1.5 + rand() * 1.5);
    }
    for (let i = 0; i < 240; i += 1) {
      const gx = rand() * HW;
      const gy = 30 + rand() * (HH - 60);
      hCtx.fillStyle = rand() > 0.5 ? 'rgba(42,42,42,0.38)' : 'rgba(205,205,205,0.28)';
      hCtx.beginPath();
      hCtx.ellipse(gx, gy, 3 + rand() * 8, 1.5 + rand() * 3, rand() * Math.PI, 0, Math.PI * 2);
      hCtx.fill();
    }
  }

  if (rCtx) {
    rCtx.fillStyle = theme === 'tanah-merah' ? '#e2e2e2' : '#d2d2d2';
    rCtx.fillRect(0, 0, HW, HH);
    for (let i = 0; i < 10500; i += 1) {
      const v = Math.floor(178 + rand() * 75);
      rCtx.fillStyle = `rgb(${v},${v},${v})`;
      rCtx.fillRect(rand() * HW, rand() * HH, 2, 2);
    }
  }

  const drawCornerArcs = (c: CanvasRenderingContext2D, r: number) => {
    c.beginPath();
    c.arc(mx, my, r, 0, Math.PI / 2);
    c.stroke();
    c.beginPath();
    c.arc(W - mx, my, r, Math.PI / 2, Math.PI);
    c.stroke();
    c.beginPath();
    c.arc(W - mx, H - my, r, Math.PI, Math.PI * 1.5);
    c.stroke();
    c.beginPath();
    c.arc(mx, H - my, r, Math.PI * 1.5, Math.PI * 2);
    c.stroke();
  };

  const drawFootballLines = (c: CanvasRenderingContext2D, color: string, lineW: number) => {
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = lineW;

    // Garis luar (105m x 68m tepat di ±halfW, ±halfD)
    c.strokeRect(mx, my, fieldW, fieldH);

    // Garis tengah & lingkaran tengah (R = 9.15m)
    c.beginPath();
    c.moveTo(W / 2, my);
    c.lineTo(W / 2, H - my);
    c.stroke();

    c.beginPath();
    c.arc(W / 2, H / 2, 9.15 * pxPerM, 0, Math.PI * 2);
    c.stroke();

    c.beginPath();
    c.arc(W / 2, H / 2, Math.max(4.5, 0.35 * pxPerM), 0, Math.PI * 2);
    c.fill();

    // Kotak penalti (16.5m x 40.32m)
    const boxW = Math.min(fieldW * 0.34, 16.5 * pxPerM);
    const boxH = Math.min(fieldH * 0.86, 40.32 * pxPerM);
    c.strokeRect(mx, H / 2 - boxH / 2, boxW, boxH);
    c.strokeRect(W - mx - boxW, H / 2 - boxH / 2, boxW, boxH);

    // Kotak kiper / 6-yard (5.5m x 18.32m)
    const sixW = Math.min(boxW * 0.45, 5.5 * pxPerM);
    const sixH = Math.min(boxH * 0.62, 18.32 * pxPerM);
    c.strokeRect(mx, H / 2 - sixH / 2, sixW, sixH);
    c.strokeRect(W - mx - sixW, H / 2 - sixH / 2, sixW, sixH);

    // Titik penalti (11m) & busur penalti (R = 9.15m di luar kotak penalti)
    const penDist = Math.min(boxW * 0.72, 11.0 * pxPerM);
    const arcR = 9.15 * pxPerM;
    const spotR = Math.max(4.2, 0.32 * pxPerM);
    const ratio = Math.max(0, Math.min(0.95, (boxW - penDist) / arcR));
    const arcHalfAngle = Math.acos(ratio);

    c.beginPath();
    c.arc(mx + penDist, H / 2, spotR, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(W - mx - penDist, H / 2, spotR, 0, Math.PI * 2);
    c.fill();

    c.beginPath();
    c.arc(mx + penDist, H / 2, arcR, -arcHalfAngle, arcHalfAngle);
    c.stroke();
    c.beginPath();
    c.arc(W - mx - penDist, H / 2, arcR, Math.PI - arcHalfAngle, Math.PI + arcHalfAngle);
    c.stroke();

    // Busur sudut (1m)
    drawCornerArcs(c, Math.max(11, 1.15 * pxPerM));
  };

  const drawFutsalLines = (c: CanvasRenderingContext2D, color: string, lineW: number) => {
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineWidth = lineW;

    c.strokeRect(mx, my, fieldW, fieldH);
    c.beginPath();
    c.moveTo(W / 2, my);
    c.lineTo(W / 2, H - my);
    c.stroke();

    // Lingkaran tengah R = 3m
    c.beginPath();
    c.arc(W / 2, H / 2, 3.0 * pxPerM, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(W / 2, H / 2, Math.max(4.2, 0.2 * pxPerM), 0, Math.PI * 2);
    c.fill();

    // Area penalti D futsal (R = 6m dari masing-masing tiang gawang ±1.5m)
    const goalHalfPx = 1.5 * pxPerM;
    const dRad = Math.min(fieldH * 0.42, 6.0 * pxPerM);

    // Kiri
    c.beginPath();
    c.arc(mx, H / 2 - goalHalfPx, dRad, -Math.PI / 2, 0);
    c.lineTo(mx + dRad, H / 2 + goalHalfPx);
    c.arc(mx, H / 2 + goalHalfPx, dRad, 0, Math.PI / 2);
    c.stroke();

    // Kanan
    c.beginPath();
    c.arc(W - mx, H / 2 + goalHalfPx, dRad, Math.PI / 2, Math.PI);
    c.lineTo(W - mx - dRad, H / 2 - goalHalfPx);
    c.arc(W - mx, H / 2 - goalHalfPx, dRad, Math.PI, Math.PI * 1.5);
    c.stroke();

    // Titik penalti 6m & 10m
    const spotR = Math.max(4, 0.16 * pxPerM);
    for (const dM of [6.0, 10.0]) {
      c.beginPath();
      c.arc(mx + dM * pxPerM, H / 2, spotR, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.arc(W - mx - dM * pxPerM, H / 2, spotR, 0, Math.PI * 2);
      c.fill();
    }

    drawCornerArcs(c, Math.max(8, 0.35 * pxPerM));
  };

  if (ctx) {
    if (kind === 'football' && theme === 'tanah-merah') {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0.0, '#8d5b32');
      bg.addColorStop(0.14, '#bf7138');
      bg.addColorStop(0.5, '#c97b3f');
      bg.addColorStop(0.86, '#b96c34');
      bg.addColorStop(1.0, '#8a5830');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Tambalan tanah padat, pasir kering & bekas terinjak (/weathering)
      for (let i = 0; i < 190; i += 1) {
        const cx = rand() * W;
        const cy = rand() * H;
        const rx = 38 + rand() * 145;
        const ry = 22 + rand() * 72;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(1, ry / rx);
        const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
        const pick = rand();
        if (pick < 0.36) g.addColorStop(0, 'rgba(224, 152, 88, 0.24)');
        else if (pick < 0.72) g.addColorStop(0, 'rgba(132, 72, 34, 0.25)');
        else g.addColorStop(0, 'rgba(242, 182, 118, 0.18)');
        g.addColorStop(1, 'rgba(195, 118, 60, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Pinggiran rumput liar tipis merambat di tepi luar garis lapangan
      for (let i = 0; i < 360; i += 1) {
        const side = i % 4;
        const gx = side < 2 ? rand() * W : side === 2 ? rand() * (mx + 34) : W - rand() * (mx + 34);
        const gy = side >= 2 ? rand() * H : side === 0 ? rand() * (my + 32) : H - rand() * (my + 32);
        const r = 10 + rand() * 30;
        const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
        g.addColorStop(0, 'rgba(78, 102, 40, 0.62)');
        g.addColorStop(1, 'rgba(148, 102, 54, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gx, gy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Detail butiran kerikil & goresan seret kaki
      for (let i = 0; i < 42000; i += 1) {
        const x = rand() * W;
        const y = rand() * H;
        const pick = rand();
        ctx.fillStyle =
          pick < 0.42
            ? 'rgba(104, 54, 24, 0.17)'
            : pick < 0.8
              ? 'rgba(240, 178, 114, 0.16)'
              : 'rgba(76, 44, 22, 0.24)';
        ctx.fillRect(x, y, 2, rand() > 0.85 ? 3 : 1.5);
      }

      for (let i = 0; i < 340; i += 1) {
        const sx = rand() * W;
        const sy = my + rand() * fieldH;
        const len = 10 + rand() * 28;
        ctx.strokeStyle =
          rand() > 0.5 ? 'rgba(118, 64, 28, 0.18)' : 'rgba(235, 175, 112, 0.16)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + len, sy + (rand() - 0.5) * 7);
        ctx.stroke();
      }

      drawFootballLines(ctx, 'rgba(248, 240, 224, 0.84)', Math.max(4.4, pxPerM * 0.34));

      // Bintik aus kapur tipis
      for (let i = 0; i < 2400; i += 1) {
        ctx.fillStyle = 'rgba(194, 114, 56, 0.5)';
        ctx.fillRect(rand() * W, rand() * H, 2.5 + rand() * 4.5, 2 + rand() * 3.5);
      }
    } else if (kind === 'football' || kind === 'futsal') {
      const stripeCount = kind === 'football' ? 18 : 10;
      const stripeW = W / stripeCount;
      for (let i = 0; i < stripeCount; i += 1) {
        ctx.fillStyle =
          kind === 'futsal'
            ? i % 2 === 0 ? '#1e6e50' : '#257c5b'
            : i % 2 === 0 ? '#316c2f' : '#3d7d37';
        ctx.fillRect(i * stripeW, 0, stripeW + 1, H);
      }

      if (kind === 'football') {
        for (let i = 0; i < 38000; i += 1) {
          ctx.fillStyle =
            rand() > 0.48 ? 'rgba(138, 184, 92, 0.14)' : 'rgba(26, 54, 20, 0.18)';
          ctx.fillRect(rand() * W, rand() * H, 1.5, 3.0);
        }

        const drawDirtPatch = (cx: number, cy: number, rx: number, ry: number, alpha: number) => {
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(1, ry / rx);
          const g = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
          g.addColorStop(0, `rgba(148, 102, 58, ${alpha})`);
          g.addColorStop(0.55, `rgba(132, 92, 50, ${alpha * 0.55})`);
          g.addColorStop(1, 'rgba(70, 96, 48, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };
        drawDirtPatch(mx + 3.2 * pxPerM, H / 2, 5.2 * pxPerM, 4.4 * pxPerM, 0.62);
        drawDirtPatch(W - mx - 3.2 * pxPerM, H / 2, 5.2 * pxPerM, 4.4 * pxPerM, 0.62);
        drawDirtPatch(W / 2, H / 2, 4.0 * pxPerM, 3.4 * pxPerM, 0.24);

        drawFootballLines(ctx, 'rgba(248, 245, 232, 0.88)', Math.max(4.2, pxPerM * 0.32));
      } else {
        drawFutsalLines(ctx, 'rgba(248, 250, 252, 0.88)', Math.max(3.8, pxPerM * 0.2));
      }
    } else if (kind === 'court') {
      ctx.fillStyle = '#2d4b5a';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#1b5f7a';
      ctx.fillRect(72, 64, W - 144, H - 128);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.lineWidth = 6;
      ctx.strokeRect(72, 64, W - 144, H - 128);
      ctx.beginPath();
      ctx.moveTo(W / 2, 64);
      ctx.lineTo(W / 2, H - 64);
      ctx.stroke();
    } else {
      ctx.fillStyle = '#b48a5b';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255, 245, 224, 0.72)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = createNormalMapFromHeightCanvas(
    hCanvas,
    theme === 'tanah-merah' ? 2.4 : 1.7,
    1,
    1,
  );
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.needsUpdate = true;

  return { map, normalMap, roughnessMap };
}

export function createGroundTextureSet(theme: SurfaceTheme = 'tanah-merah'): PBRTextureSet {
  const { canvas, ctx } = makeCanvas(512, 512);
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(256, 256);
  const rand = mulberry32(317);

  if (ctx) {
    ctx.fillStyle = theme === 'tanah-merah' ? '#636a30' : '#4e5d32';
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 110; i += 1) {
      const x = rand() * 512;
      const y = rand() * 512;
      const r = 18 + rand() * 56;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(
        0,
        rand() > 0.45 ? 'rgba(148, 98, 56, 0.48)' : 'rgba(66, 98, 34, 0.5)',
      );
      g.addColorStop(1, 'rgba(84, 92, 46, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (hCtx) {
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i += 1) {
      const v = Math.floor(88 + rand() * 88);
      hCtx.fillStyle = `rgb(${v},${v},${v})`;
      hCtx.fillRect(rand() * 256, rand() * 256, 3, 3);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 9);

  const normalMap = createNormalMapFromHeightCanvas(hCanvas, 2.0, 9, 9);
  return { map, normalMap };
}

/**
 * /procedural texture + /normal mapping + /weathering untuk kulit pohon & ruas bambu
 */
export function createBarkTextureSet(
  kind: 'coconut' | 'shade' | 'bamboo',
): PBRTextureSet {
  const { canvas, ctx } = makeCanvas(256, 256);
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(256, 256);
  const rand = mulberry32(kind === 'coconut' ? 71 : kind === 'shade' ? 83 : 97);

  if (ctx && hCtx) {
    if (kind === 'coconut') {
      ctx.fillStyle = '#7e654b';
      ctx.fillRect(0, 0, 256, 256);
      hCtx.fillStyle = '#808080';
      hCtx.fillRect(0, 0, 256, 256);

      // Cincin ruas batang kelapa horizontal + serat vertikal halus
      for (let y = 0; y < 256; y += 16) {
        const gCol = ctx.createLinearGradient(0, y, 0, y + 16);
        gCol.addColorStop(0, '#5a432f');
        gCol.addColorStop(0.28, '#93785a');
        gCol.addColorStop(0.75, '#765c43');
        gCol.addColorStop(1, '#4c3827');
        ctx.fillStyle = gCol;
        ctx.fillRect(0, y, 256, 16);

        hCtx.fillStyle = '#303030';
        hCtx.fillRect(0, y, 256, 3);
        hCtx.fillStyle = '#d8d8d8';
        hCtx.fillRect(0, y + 3, 256, 4);
      }

      for (let i = 0; i < 650; i += 1) {
        const x = rand() * 256;
        const y = rand() * 256;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(42,28,16,0.22)' : 'rgba(170,148,118,0.16)';
        ctx.fillRect(x, y, 2, 10 + rand() * 14);
      }
      // Sedikit lumut weathered di sisi teduh
      for (let i = 0; i < 18; i += 1) {
        ctx.fillStyle = 'rgba(72, 96, 42, 0.22)';
        ctx.beginPath();
        ctx.ellipse(rand() * 256, rand() * 256, 14 + rand() * 20, 8 + rand() * 10, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'shade') {
      ctx.fillStyle = '#5a4431';
      ctx.fillRect(0, 0, 256, 256);
      hCtx.fillStyle = '#808080';
      hCtx.fillRect(0, 0, 256, 256);

      // Alur retakan kulit kayu tropis vertikal
      for (let i = 0; i < 95; i += 1) {
        const x = rand() * 256;
        const w = 3 + rand() * 8;
        ctx.fillStyle = rand() > 0.45 ? '#3d2c1e' : '#735840';
        ctx.fillRect(x, 0, w, 256);

        const hv = rand() > 0.45 ? '#262626' : '#c8c8c8';
        hCtx.fillStyle = hv;
        hCtx.fillRect(x, 0, w, 256);
      }
      // Bercak lumut & kerak kayu (/weathering)
      for (let i = 0; i < 28; i += 1) {
        ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 114, 52, 0.25)' : 'rgba(130, 116, 94, 0.2)';
        ctx.beginPath();
        ctx.arc(rand() * 256, rand() * 256, 10 + rand() * 18, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Bamboo culm: hijau-kuning tua dengan cincin ruas gelap-krem
      const grad = ctx.createLinearGradient(0, 0, 256, 0);
      grad.addColorStop(0.0, '#6c8432');
      grad.addColorStop(0.5, '#899f44');
      grad.addColorStop(1.0, '#5e7328');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      hCtx.fillStyle = '#808080';
      hCtx.fillRect(0, 0, 256, 256);

      for (let y = 0; y < 256; y += 64) {
        ctx.fillStyle = '#d4c88b';
        ctx.fillRect(0, y, 256, 4);
        ctx.fillStyle = '#3f4e1c';
        ctx.fillRect(0, y + 4, 256, 3);
        hCtx.fillStyle = '#ffffff';
        hCtx.fillRect(0, y, 256, 5);
        hCtx.fillStyle = '#202020';
        hCtx.fillRect(0, y + 5, 256, 3);
      }
    }
  }

  const repeatY = kind === 'coconut' ? 4 : kind === 'bamboo' ? 3 : 2;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, repeatY);

  const normalMap = createNormalMapFromHeightCanvas(
    hCanvas,
    kind === 'shade' ? 3.2 : 2.6,
    1,
    repeatY,
  );
  return { map, normalMap };
}

export function createPalmFrondTexture(): THREE.CanvasTexture {
  const W = 256;
  const H = 512;
  const { canvas, ctx } = makeCanvas(W, H);
  if (ctx) {
    ctx.clearRect(0, 0, W, H);
    // Tulang tengah pelepah (midrib)
    ctx.strokeStyle = '#687e2e';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(W / 2, H);
    ctx.lineTo(W / 2, 18);
    ctx.stroke();

    const rand = mulberry32(414);
    const pairs = 28;
    for (let i = 0; i < pairs; i += 1) {
      const t = i / (pairs - 1);
      const y = H - 22 - t * (H - 46);
      // Bentuk daun meruncing halus di pangkal dan ujung
      const profile = Math.sin(Math.pow(t, 0.72) * Math.PI);
      const len = 24 + profile * 102;
      for (const side of [-1, 1]) {
        const tipX = W / 2 + side * len;
        const tipY = y - 16 - (1 - t) * 14 + (rand() - 0.5) * 6;
        const tone = rand();
        ctx.fillStyle =
          tone < 0.3 ? '#3b6422' : tone < 0.72 ? '#547e2c' : '#7ea03a';
        ctx.beginPath();
        ctx.moveTo(W / 2, y + 3);
        ctx.quadraticCurveTo(
          W / 2 + side * len * 0.55,
          y - 12,
          tipX,
          tipY,
        );
        ctx.quadraticCurveTo(
          W / 2 + side * len * 0.52,
          y + 2,
          W / 2,
          y - 3,
        );
        ctx.closePath();
        ctx.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTreeCanopyClusterTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const rand = mulberry32(920);
    // Ranting halus penopang daun
    ctx.strokeStyle = '#3b2b1d';
    ctx.lineWidth = 5;
    for (let b = 0; b < 5; b += 1) {
      const ang = (b / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(128, 128);
      ctx.lineTo(128 + Math.cos(ang) * 70, 128 + Math.sin(ang) * 70);
      ctx.stroke();
    }

    // Lapisan daun shadow dalam -> daun luar hangat terkena sinar sore
    for (let i = 0; i < 64; i += 1) {
      const rad = Math.sqrt(rand()) * 98;
      const theta = rand() * Math.PI * 2;
      const cx = 128 + Math.cos(theta) * rad;
      const cy = 128 + Math.sin(theta) * rad;
      const lw = 16 + rand() * 14;
      const lh = 9 + rand() * 8;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rand() * Math.PI * 2);
      const shade = rad / 98 + (rand() - 0.5) * 0.35;
      ctx.fillStyle =
        shade < 0.35
          ? '#264419'
          : shade < 0.65
            ? '#3f6825'
            : shade < 0.85
              ? '#5d862f'
              : '#87a43c';
      ctx.beginPath();
      ctx.ellipse(0, 0, lw, lh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBananaLeafTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 128);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 128);
    const grad = ctx.createLinearGradient(0, 0, 256, 0);
    grad.addColorStop(0, '#4f7c27');
    grad.addColorStop(0.7, '#6d9b32');
    grad.addColorStop(1, '#8ea941');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(8, 64);
    ctx.quadraticCurveTo(95, 6, 248, 56);
    ctx.quadraticCurveTo(105, 122, 8, 64);
    ctx.closePath();
    ctx.fill();

    // Sobekan alami angin khas daun pisang
    ctx.globalCompositeOperation = 'destination-out';
    for (const sx of [68, 122, 168, 206]) {
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + 5, 48);
      ctx.lineTo(sx + 10, 0);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx + 18, 128);
      ctx.lineTo(sx + 21, 78);
      ctx.lineTo(sx + 26, 128);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#97b44b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(4, 64);
    ctx.lineTo(246, 58);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createGrassTuftTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128);
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const rand = mulberry32(512);
    for (let i = 0; i < 22; i += 1) {
      const bx = 14 + rand() * 100;
      const h = 52 + rand() * 68;
      const lean = (rand() - 0.5) * 38;
      const grad = ctx.createLinearGradient(bx, 128, bx + lean, 128 - h);
      grad.addColorStop(0, '#324a1e');
      grad.addColorStop(0.55, '#597c2f');
      grad.addColorStop(1, rand() > 0.4 ? '#9ab049' : '#739436');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3.5 + rand() * 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, 128);
      ctx.quadraticCurveTo(bx + lean * 0.4, 128 - h * 0.55, bx + lean, 128 - h);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBambooLeafTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const rand = mulberry32(808);
    for (let i = 0; i < 52; i += 1) {
      const cx = 32 + rand() * 192;
      const cy = 24 + rand() * 200;
      const angle = (rand() - 0.5) * 2.4;
      const len = 36 + rand() * 40;
      const wid = 5 + rand() * 5.5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angle);
      const tone = rand();
      ctx.fillStyle =
        tone < 0.32 ? '#3e6222' : tone < 0.7 ? '#5a802f' : '#85a641';
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createDustCloudTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128);
  if (ctx) {
    ctx.clearRect(0, 0, 128, 128);
    const rand = mulberry32(604);
    for (let i = 0; i < 6; i += 1) {
      const cx = 44 + rand() * 40;
      const cy = 44 + rand() * 40;
      const r = 28 + rand() * 24;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      g.addColorStop(0.0, 'rgba(232, 190, 138, 0.58)');
      g.addColorStop(0.55, 'rgba(216, 168, 114, 0.25)');
      g.addColorStop(1.0, 'rgba(216, 168, 114, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoofTileTextureSet(): PBRTextureSet {
  const { canvas, ctx } = makeCanvas(256, 256);
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(256, 256);
  const rand = mulberry32(77);
  if (ctx && hCtx) {
    ctx.fillStyle = '#7e3f25';
    ctx.fillRect(0, 0, 256, 256);
    hCtx.fillStyle = '#505050';
    hCtx.fillRect(0, 0, 256, 256);

    const rows = 10;
    const cols = 10;
    const cw = 256 / cols;
    const ch = 256 / rows;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const shade = Math.floor((rand() - 0.5) * 34);
        ctx.fillStyle = `rgb(${132 + shade}, ${66 + Math.floor(shade * 0.5)}, ${38 + Math.floor(shade * 0.4)})`;
        ctx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
        ctx.fillStyle = 'rgba(28, 14, 8, 0.36)';
        ctx.fillRect(c * cw, r * ch + ch - 4, cw, 4);

        const gH = hCtx.createLinearGradient(c * cw, 0, (c + 1) * cw, 0);
        gH.addColorStop(0, '#444444');
        gH.addColorStop(0.5, '#e8e8e8');
        gH.addColorStop(1, '#444444');
        hCtx.fillStyle = gH;
        hCtx.fillRect(c * cw, r * ch, cw, ch - 3);
      }
    }
    // Bercak jelaga & lumut genteng tua (/weathering)
    for (let i = 0; i < 24; i += 1) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(42, 34, 24, 0.25)' : 'rgba(66, 86, 36, 0.2)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 8 + rand() * 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  const normalMap = createNormalMapFromHeightCanvas(hCanvas, 2.8, 2, 2);
  return { map, normalMap };
}

export function createZincRoofTextureSet(): PBRTextureSet {
  const { canvas, ctx } = makeCanvas(256, 256);
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(256, 256);
  const rand = mulberry32(155);
  if (ctx && hCtx) {
    ctx.fillStyle = '#6c7a89';
    ctx.fillRect(0, 0, 256, 256);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, 256, 256);

    for (let x = 0; x < 256; x += 16) {
      const g = ctx.createLinearGradient(x, 0, x + 16, 0);
      g.addColorStop(0, '#505b66');
      g.addColorStop(0.5, '#8996a4');
      g.addColorStop(1, '#505b66');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 16, 256);

      const hg = hCtx.createLinearGradient(x, 0, x + 16, 0);
      hg.addColorStop(0, '#222222');
      hg.addColorStop(0.5, '#efefef');
      hg.addColorStop(1, '#222222');
      hCtx.fillStyle = hg;
      hCtx.fillRect(x, 0, 16, 256);
    }
    // Karat & lelehan air hujan (/weathering)
    for (let i = 0; i < 42; i += 1) {
      ctx.fillStyle = 'rgba(138, 62, 28, 0.34)';
      ctx.fillRect(rand() * 256, rand() * 190, 4 + rand() * 14, 18 + rand() * 68);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  const normalMap = createNormalMapFromHeightCanvas(hCanvas, 2.4, 1, 1);
  return { map, normalMap };
}

export function createWeatheredWallTextureSet(baseHex: string): PBRTextureSet {
  const { canvas, ctx } = makeCanvas(256, 256);
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(256, 256);
  const rand = mulberry32(baseHex.charCodeAt(1) * 19 + 5);

  if (ctx && hCtx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, 256, 256);

    // Plester kasar & cat sedikit mengelupas
    for (let i = 0; i < 950; i += 1) {
      const v = Math.floor(110 + rand() * 40);
      hCtx.fillStyle = `rgb(${v},${v},${v})`;
      hCtx.fillRect(rand() * 256, rand() * 256, 3, 3);
    }

    // Jejak lembap & percikan tanah hujan di bawah dinding (/weathering)
    const grad = ctx.createLinearGradient(0, 125, 0, 256);
    grad.addColorStop(0, 'rgba(84, 72, 48, 0)');
    grad.addColorStop(0.65, 'rgba(82, 72, 46, 0.34)');
    grad.addColorStop(1, 'rgba(66, 62, 34, 0.62)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 125, 256, 131);

    // Garis rembesan air dari atap
    for (let i = 0; i < 16; i += 1) {
      ctx.fillStyle = 'rgba(72, 62, 44, 0.14)';
      ctx.fillRect(rand() * 256, 0, 2 + rand() * 6, 40 + rand() * 110);
    }

    for (let i = 0; i < 55; i += 1) {
      ctx.fillStyle =
        rand() > 0.5 ? 'rgba(92, 78, 56, 0.09)' : 'rgba(255, 250, 236, 0.09)';
      ctx.beginPath();
      ctx.arc(rand() * 256, rand() * 256, 8 + rand() * 24, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = createNormalMapFromHeightCanvas(hCanvas, 1.4, 1, 1);
  return { map, normalMap };
}

export function createWarungSignTexture(
  title: string,
  subtitle: string,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 160);
  if (ctx) {
    ctx.fillStyle = '#4c2614';
    ctx.fillRect(0, 0, 512, 160);
    drawRoundedRect(ctx, 10, 10, 492, 140, 14);
    ctx.fillStyle = '#5e2e16';
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#f59e0b';
    ctx.stroke();

    ctx.fillStyle = '#fef08a';
    ctx.font = '900 50px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 62);

    ctx.fillStyle = '#fde68a';
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(subtitle, 256, 114);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createJerseyTexture(
  mainHex: string,
  trimHex: string,
  numberText: string,
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  if (ctx) {
    ctx.fillStyle = mainHex;
    ctx.fillRect(0, 0, W, H);

    for (let y = 0; y < H; y += 6) {
      ctx.fillStyle = y % 12 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)';
      ctx.fillRect(0, y, W, 3);
    }

    ctx.fillStyle = trimHex;
    ctx.fillRect(0, 0, 14, H);
    ctx.fillRect(244, 0, 24, H);
    ctx.fillRect(498, 0, 14, H);
    ctx.fillRect(0, H - 18, W, 18);

    ctx.beginPath();
    ctx.moveTo(98, 0);
    ctx.lineTo(128, 48);
    ctx.lineTo(158, 0);
    ctx.closePath();
    ctx.fillStyle = trimHex;
    ctx.fill();

    ctx.fillStyle = trimHex;
    ctx.font = '900 72px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(numberText, 128, 128);
    ctx.font = '900 108px system-ui, -apple-system, sans-serif';
    ctx.fillText(numberText, 384, 124);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFaceTexture(
  skinHex: string,
  eyeHex: string,
  variant: number,
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  if (ctx) {
    ctx.fillStyle = skinHex;
    ctx.fillRect(0, 0, W, H);

    const cx = 256;
    const eyeY = 126;
    const eyeOffset = 22;

    const drawBlush = (bx: number) => {
      const g = ctx.createRadialGradient(bx, 148, 2, bx, 148, 14);
      g.addColorStop(0, 'rgba(232, 108, 92, 0.34)');
      g.addColorStop(1, 'rgba(232, 108, 92, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, 148, 14, 0, Math.PI * 2);
      ctx.fill();
    };
    drawBlush(cx - 28);
    drawBlush(cx + 28);

    for (const side of [-1, 1]) {
      const ex = cx + side * eyeOffset;
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 10.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = eyeHex;
      ctx.beginPath();
      ctx.ellipse(ex - side * 1, eyeY + 1, 7.2, 8.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.ellipse(ex - side * 1, eyeY + 1.5, 3.8, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 2.6, eyeY - 3.2, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + 2.8, eyeY + 4, 1.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(ex, eyeY + 1.5, 11.5, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();

      ctx.strokeStyle = '#291e16';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      const browTilt = variant % 2 === 0 ? side * 2.5 : -side * 1.5;
      ctx.moveTo(ex - 9, eyeY - 17 + browTilt);
      ctx.lineTo(ex + 9, eyeY - 18 - browTilt);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(130, 72, 44, 0.35)';
    ctx.beginPath();
    ctx.arc(cx, 144, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    if (variant % 3 === 0) {
      ctx.fillStyle = '#be123c';
      ctx.beginPath();
      ctx.arc(cx, 156, 7.5, 0, Math.PI);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cx, 154, 8, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNetTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
    ctx.lineWidth = 3;
    const step = 24;
    for (let x = 0; x <= 256; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(256, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 1.3);
  return tex;
}

export function createBallTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 256);
  if (ctx) {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 512, 256);

    ctx.fillStyle = '#18181b';
    const spots = [
      [64, 64],
      [192, 64],
      [320, 64],
      [448, 64],
      [128, 128],
      [256, 128],
      [384, 128],
      [0, 128],
      [512, 128],
      [64, 192],
      [192, 192],
      [320, 192],
      [448, 192],
    ];
    for (const [cx, cy] of spots) {
      ctx.beginPath();
      for (let k = 0; k < 5; k += 1) {
        const ang = (k / 5) * Math.PI * 2 - Math.PI / 2;
        const px = cx + Math.cos(ang) * 26;
        const py = cy + Math.sin(ang) * 24;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(100,116,139,0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(512, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBannerTexture(
  mainText: string,
  subText: string,
  bgColor: string,
  accentColor: string,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 128);
  if (ctx) {
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = accentColor;
    ctx.fillRect(0, 0, 18, 128);
    ctx.fillRect(494, 0, 18, 128);
    ctx.fillRect(0, 108, 512, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 42px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mainText, 256, 52);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(subText, 256, 90);
    // Percikan debu bawah spanduk (/weathering)
    const rand = mulberry32(mainText.length * 13);
    for (let i = 0; i < 45; i += 1) {
      ctx.fillStyle = 'rgba(148, 104, 56, 0.28)';
      ctx.beginPath();
      ctx.arc(rand() * 512, 102 + rand() * 26, 4 + rand() * 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAdBannerTexture(params: {
  mainText: string;
  subText: string;
  bgColor: string;
  accentColor: string;
  logoUrl?: string;
}): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 128);
  const drawBase = (logoImg?: HTMLImageElement | null) => {
    if (!ctx) return;
    ctx.clearRect(0, 0, 512, 128);
    ctx.fillStyle = params.bgColor || '#131a26';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = params.accentColor || '#f97316';
    ctx.fillRect(0, 0, 16, 128);
    ctx.fillRect(496, 0, 16, 128);
    ctx.fillRect(0, 110, 512, 18);

    const mainLabel = (params.mainText || 'SPACE IKLAN').trim().slice(0, 28);
    const subLabel = (params.subText || 'HUBUNGI ADMIN SAHABAT MABAR').trim().slice(0, 42);

    const hasLogo = Boolean(logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0);
    const textCenterX = hasLogo ? 302 : 256;
    const maxTextW = hasLogo ? 330 : 440;

    if (hasLogo && logoImg) {
      const boxX = 32;
      const boxY = 16;
      const boxW = 92;
      const boxH = 82;
      ctx.fillStyle = 'rgba(255,255,255,0.95)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      const ratio = Math.min(boxW / logoImg.naturalWidth, boxH / logoImg.naturalHeight);
      const drawW = logoImg.naturalWidth * ratio;
      const drawH = logoImg.naturalHeight * ratio;
      ctx.drawImage(
        logoImg,
        boxX + (boxW - drawW) * 0.5,
        boxY + (boxH - drawH) * 0.5,
        drawW,
        drawH,
      );
    }

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mainLabel, textCenterX, 46, maxTextW);

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(subLabel, textCenterX, 84, maxTextW);

    const rand = mulberry32(Math.max(1, mainLabel.length) * 17);
    for (let i = 0; i < 36; i += 1) {
      ctx.fillStyle = 'rgba(148, 104, 56, 0.24)';
      ctx.beginPath();
      ctx.arc(rand() * 512, 104 + rand() * 24, 3 + rand() * 10, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  drawBase(null);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;

  const cleanLogo = (params.logoUrl ?? '').trim();
  if (cleanLogo && typeof Image !== 'undefined') {
    const img = new Image();
    if (/^https?:\/\//i.test(cleanLogo)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      drawBase(img);
      tex.needsUpdate = true;
    };
    img.src = cleanLogo;
  }

  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128);
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    g.addColorStop(0, 'rgba(32, 16, 6, 0.58)');
    g.addColorStop(0.55, 'rgba(32, 16, 6, 0.24)');
    g.addColorStop(1, 'rgba(32, 16, 6, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

export function createNameplateTexture(
  label: string,
  variant: 'me' | 'teamA' | 'teamB' | 'bot' | 'ref',
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(280, 64);
  if (ctx) {
    ctx.clearRect(0, 0, 280, 64);
    const bgMap = {
      me: 'rgba(16, 185, 129, 0.94)',
      teamA: 'rgba(185, 28, 28, 0.9)',
      teamB: 'rgba(29, 78, 216, 0.9)',
      bot: 'rgba(30, 41, 59, 0.80)',
      ref: 'rgba(24, 24, 27, 0.90)',
    };
    const borderMap = {
      me: '#d1fae5',
      teamA: '#fca5a5',
      teamB: '#93c5fd',
      bot: '#94a3b8',
      ref: '#facc15',
    };

    drawRoundedRect(ctx, 10, 10, 260, 44, 22);
    ctx.fillStyle = bgMap[variant];
    ctx.fill();
    ctx.lineWidth = variant === 'me' ? 4 : 2.5;
    ctx.strokeStyle = borderMap[variant];
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const trimmed = label.length > 14 ? `${label.slice(0, 13)}..` : label;
    ctx.fillText(trimmed, 140, 33);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}