import * as THREE from 'three';

function makeCanvas(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

export interface AnimeToonKit {
  gradientMap: THREE.DataTexture;
  sunDirWorld: THREE.Vector3;
  rimColor: THREE.Color;
  headOutlineMat: THREE.ShaderMaterial | null;
  bodyOutlineMat: THREE.ShaderMaterial | null;
  hairOutlineMat: THREE.ShaderMaterial | null;
  createMaterial: (params: {
    color?: number | string;
    map?: THREE.Texture;
    rimStrength?: number;
    rimPower?: number;
    rimThreshold?: number;
  }) => THREE.MeshToonMaterial;
  dispose: () => void;
}

/**
 * 4-band gradient ramp untuk cel-shading ala anime sepak bola modern.
 * Pakai RGBAFormat agar kompatibel mulus di semua versi Three.js WebGL2.
 */
export function createToonGradientMap(): THREE.DataTexture {
  const bands = [88, 152, 214, 255];
  const data = new Uint8Array(bands.length * 4);
  for (let i = 0; i < bands.length; i += 1) {
    const v = bands[i];
    data[i * 4 + 0] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, bands.length, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Material outline inverted-hull (BackSide) berwarna cokelat-arang hangat
 * supaya menyatu alami dengan pencahayaan golden hour lapangan tanah merah.
 */
export function createToonOutlineMaterial(
  thickness: number,
  inkHex: number = 0x231510,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uThickness: { value: thickness },
        uInkColor: { value: new THREE.Color(inkHex) },
      },
    ]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float uThickness;
      void main() {
        vec3 displaced = position + normalize(normal) * uThickness;
        vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform vec3 uInkColor;
      void main() {
        gl_FragColor = vec4(uInkColor, 1.0);
        #include <fog_fragment>
      }
    `,
  });
}

export function attachOutline(
  mesh: THREE.Mesh,
  outlineMat: THREE.ShaderMaterial | null,
): void {
  if (!outlineMat) return;
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.matrixAutoUpdate = true;
  mesh.add(outline);
}

/**
 * Membuat paket material cel-shading + Fresnel rim-light golden hour
 * yang tetap menerima bayangan PCFShadowMap & kabut atmosfer Three.js.
 */
export function createAnimeToonKit(params: {
  enableOutline: boolean;
  sunPosition?: THREE.Vector3;
  rimHex?: number;
}): AnimeToonKit {
  const {
    enableOutline,
    sunPosition = new THREE.Vector3(-48, 17, 16),
    rimHex = 0xffcf7a,
  } = params;

  const gradientMap = createToonGradientMap();
  const sunDirWorld = sunPosition.clone().normalize();
  const rimColor = new THREE.Color(rimHex);

  const headOutlineMat = enableOutline ? createToonOutlineMaterial(0.015, 0x241510) : null;
  const bodyOutlineMat = enableOutline ? createToonOutlineMaterial(0.013, 0x211410) : null;
  const hairOutlineMat = enableOutline ? createToonOutlineMaterial(0.009, 0x1b1210) : null;

  const createMaterial = (opts: {
    color?: number | string;
    map?: THREE.Texture;
    rimStrength?: number;
    rimPower?: number;
    rimThreshold?: number;
  }): THREE.MeshToonMaterial => {
    const rimStrength = opts.rimStrength ?? 0.56;
    const rimPower = opts.rimPower ?? 2.35;
    const rimThreshold = opts.rimThreshold ?? 0.34;

    const mat = new THREE.MeshToonMaterial({
      color: opts.color ?? 0xffffff,
      map: opts.map,
      gradientMap,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uRimColor = { value: rimColor };
      shader.uniforms.uSunDirWorld = { value: sunDirWorld };
      shader.uniforms.uRimPower = { value: rimPower };
      shader.uniforms.uRimThreshold = { value: rimThreshold };
      shader.uniforms.uRimStrength = { value: rimStrength };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
varying vec3 vRimWorldNormal;
varying vec3 vRimViewDir;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec4 _rimWp = modelMatrix * vec4(transformed, 1.0);
vRimWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
vRimViewDir = normalize(cameraPosition - _rimWp.xyz);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uRimColor;
uniform vec3 uSunDirWorld;
uniform float uRimPower;
uniform float uRimThreshold;
uniform float uRimStrength;
varying vec3 vRimWorldNormal;
varying vec3 vRimViewDir;`,
        )
        .replace(
          '#include <tonemapping_fragment>',
          `vec3 _rN = normalize(vRimWorldNormal);
vec3 _rV = normalize(vRimViewDir);
float _fresnel = 1.0 - clamp(dot(_rN, _rV), 0.0, 1.0);
float _rimBand = smoothstep(uRimThreshold, uRimThreshold + 0.16, pow(_fresnel, uRimPower));
float _sunAlign = clamp(dot(_rN, normalize(uSunDirWorld)) * 0.55 + 0.62, 0.20, 1.0);
float _upMask = clamp(_rN.y * 0.45 + 0.72, 0.26, 1.0);
gl_FragColor.rgb += uRimColor * _rimBand * _sunAlign * _upMask * uRimStrength;
#include <tonemapping_fragment>`,
        );
    };

    mat.customProgramCacheKey = () => 'anime-toon-rim-v1';

    return mat;
  };

  return {
    gradientMap,
    sunDirWorld,
    rimColor,
    headOutlineMat,
    bodyOutlineMat,
    hairOutlineMat,
    createMaterial,
    dispose: () => {
      gradientMap.dispose();
      headOutlineMat?.dispose();
      bodyOutlineMat?.dispose();
      hairOutlineMat?.dispose();
    },
  };
}

/**
 * Geometri helai rambut anime pipih-melengkung-meruncing (curved blade spike).
 * Tumbuh dari (0,0,0) ke arah +Y sepanjang `length` dengan lengkungan `bendZ`.
 */
export function createCurvedHairSpikeGeometry(
  length: number,
  baseWidth: number,
  bendZ: number,
  bendX: number = 0,
  segLen: number = 6,
  segRad: number = 6,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(bendX * 0.28, length * 0.42, bendZ * 0.28),
    new THREE.Vector3(bendX * 0.72, length * 0.76, bendZ * 0.74),
    new THREE.Vector3(bendX, length, bendZ),
  ]);

  const frames = curve.computeFrenetFrames(segLen, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segLen; i += 1) {
    const t = i / segLen;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    // Lebar menggembung sedikit di pangkal lalu meruncing tajam ke ujung
    const taper = Math.max(0.012, Math.pow(1 - t, 0.85) * (0.88 + Math.sin(t * Math.PI) * 0.22));
    const rx = baseWidth * taper;
    const rz = baseWidth * 0.56 * taper;

    for (let j = 0; j <= segRad; j += 1) {
      const u = j / segRad;
      const theta = u * Math.PI * 2;
      const cx = Math.cos(theta) * rx;
      const cz = Math.sin(theta) * rz;
      positions.push(
        p.x + cx * N.x + cz * B.x,
        p.y + cx * N.y + cz * B.y,
        p.z + cx * N.z + cz * B.z,
      );
      uvs.push(u, t);
    }
  }

  const row = segRad + 1;
  for (let i = 0; i < segLen; i += 1) {
    for (let j = 0; j < segRad; j += 1) {
      const a = i * row + j;
      const b = (i + 1) * row + j;
      const c = (i + 1) * row + (j + 1);
      const d = i * row + (j + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Tekstur wajah anime tajam & bersemangat (ala karakter sepak bola shonen).
 * Berpusat di u=0.5 (x=256), diputar -Math.PI/2 pada SphereGeometry agar menghadap +Z.
 */
export function createAnimeFaceTexture(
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

    // Sedikit bayangan rahang cel lembut di bagian bawah kepala
    const chinGrad = ctx.createLinearGradient(0, 178, 0, 224);
    chinGrad.addColorStop(0, 'rgba(92, 42, 22, 0)');
    chinGrad.addColorStop(1, 'rgba(92, 42, 22, 0.22)');
    ctx.fillStyle = chinGrad;
    ctx.fillRect(0, 178, W, 46);

    const cx = 256;
    const eyeY = 128;
    const eyeOffset = 23;

    // Rona pipi sporty tipis
    for (const side of [-1, 1]) {
      const bx = cx + side * 32;
      const g = ctx.createRadialGradient(bx, 150, 2, bx, 150, 13);
      g.addColorStop(0, 'rgba(225, 96, 80, 0.26)');
      g.addColorStop(1, 'rgba(225, 96, 80, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(bx, 150, 13, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mata tajam anime (ekspresi fokus bertanding)
    for (const side of [-1, 1]) {
      const ex = cx + side * eyeOffset;
      ctx.save();
      ctx.translate(ex, eyeY);

      // Sclera mata bersudut tajam (bukan lingkaran datar)
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(-side * 10, 4);
      ctx.quadraticCurveTo(0, -13, side * 12, -3);
      ctx.quadraticCurveTo(side * 9, 11, -side * 8, 9);
      ctx.closePath();
      ctx.fill();

      // Iris bertingkat gelap-atas / terang-bawah ala anime modern
      const irisGrad = ctx.createLinearGradient(0, -8, 0, 9);
      irisGrad.addColorStop(0, '#0f172a');
      irisGrad.addColorStop(0.55, eyeHex);
      irisGrad.addColorStop(1, '#f59e0b');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.ellipse(-side * 0.5, 1.5, 6.8, 8.6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Pupil tajam
      ctx.fillStyle = '#09090b';
      ctx.beginPath();
      ctx.ellipse(-side * 0.5, 1.5, 3.3, 4.7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Kilau bintang anime ganda
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-2.6, -2.8, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(2.5, 4.2, 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Garis bulu mata atas tebal & tegas
      ctx.strokeStyle = '#18100d';
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-side * 10.5, 1);
      ctx.quadraticCurveTo(0, -13.5, side * 13.5, -4);
      ctx.stroke();

      // Garis kelopak bawah tipis
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(42, 22, 14, 0.72)';
      ctx.beginPath();
      ctx.moveTo(-side * 7, 8.5);
      ctx.quadraticCurveTo(0, 11.2, side * 7.5, 7);
      ctx.stroke();

      // Alis berapi-api miring tajam ke dalam
      ctx.strokeStyle = '#1f1512';
      ctx.lineWidth = 3.6;
      const innerDrop = variant % 3 === 1 ? 5.5 : 3.2;
      ctx.beginPath();
      ctx.moveTo(-side * 10, -14 + innerDrop);
      ctx.quadraticCurveTo(0, -18.5, side * 13, -19.5 - innerDrop * 0.35);
      ctx.stroke();

      ctx.restore();
    }

    // Hidung garis anime miring bersih
    ctx.strokeStyle = 'rgba(92, 42, 22, 0.65)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx + 1, 138);
    ctx.lineTo(cx - 2, 148);
    ctx.lineTo(cx + 1.5, 150);
    ctx.stroke();

    // Mulut: seringai percaya diri / teriak semangat / fokus
    ctx.strokeStyle = '#5f2012';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    if (variant % 4 === 0) {
      // Seringai miring striker
      ctx.beginPath();
      ctx.moveTo(cx - 7, 162);
      ctx.quadraticCurveTo(cx + 3, 165, cx + 11, 157);
      ctx.stroke();
    } else if (variant % 4 === 1) {
      // Teriak semangat gol / drive shot
      ctx.fillStyle = '#991b1b';
      ctx.beginPath();
      ctx.moveTo(cx - 9, 158);
      ctx.lineTo(cx + 9, 158);
      ctx.quadraticCurveTo(cx + 7, 169, cx, 169);
      ctx.quadraticCurveTo(cx - 7, 169, cx - 9, 158);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Gigi atas putih tipis
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 6.5, 159, 13, 3.2);
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 8, 160);
      ctx.quadraticCurveTo(cx, 164, cx + 8, 160);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur jersey sepak bola anime atletis: garis bahu, kerah V-neck tegas,
 * emblem dada kecil, motif diagonal sporty, dan nomor beroutline kontras depan-belakang.
 */
export function createAnimeJerseyTexture(
  mainHex: string,
  trimHex: string,
  accentHex: string,
  numberText: string,
): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const { canvas, ctx } = makeCanvas(W, H);
  if (ctx) {
    ctx.fillStyle = mainHex;
    ctx.fillRect(0, 0, W, H);

    // Motif pita diagonal halus bergaya jersey turnamen anime
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    for (let x = -120; x < W + 120; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 26, 0);
      ctx.lineTo(x - 38, H);
      ctx.lineTo(x - 64, H);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Panel samping & bahu atletis
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, 0, 16, H);
    ctx.fillRect(240, 0, 32, H);
    ctx.fillRect(496, 0, 16, H);

    // Lis aksen tipis samping & bawah
    ctx.fillStyle = accentHex;
    ctx.fillRect(16, 0, 6, H);
    ctx.fillRect(234, 0, 6, H);
    ctx.fillRect(272, 0, 6, H);
    ctx.fillRect(490, 0, 6, H);
    ctx.fillRect(0, H - 20, W, 12);
    ctx.fillStyle = trimHex;
    ctx.fillRect(0, H - 10, W, 10);

    // Kerah V-neck sporty (u=0.25 -> x=128)
    ctx.beginPath();
    ctx.moveTo(92, 0);
    ctx.lineTo(128, 56);
    ctx.lineTo(164, 0);
    ctx.lineTo(148, 0);
    ctx.lineTo(128, 36);
    ctx.lineTo(108, 0);
    ctx.closePath();
    ctx.fillStyle = trimHex;
    ctx.fill();

    // Emblem klub mini di dada kiri pemain (x=166, y=68)
    ctx.fillStyle = accentHex;
    ctx.beginPath();
    ctx.moveTo(156, 56);
    ctx.lineTo(176, 56);
    ctx.lineTo(174, 78);
    ctx.lineTo(166, 86);
    ctx.lineTo(158, 78);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = trimHex;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Nomor dada beroutline (x=128)
    ctx.font = '900 italic 76px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.strokeText(numberText, 128, 138);
    ctx.fillStyle = trimHex;
    ctx.fillText(numberText, 128, 138);

    // Nomor punggung besar tegas (u=0.75 -> x=384)
    ctx.font = '900 italic 114px system-ui, -apple-system, sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeText(numberText, 384, 132);
    ctx.fillText(numberText, 384, 132);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur cincin shockwave tendangan keras dengan garis ledakan radial anime.
 */
export function createShockwaveRingTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);
    const cx = 128;
    const cy = 128;

    const ring = ctx.createRadialGradient(cx, cy, 46, cx, cy, 124);
    ring.addColorStop(0.0, 'rgba(255,255,255,0)');
    ring.addColorStop(0.45, 'rgba(255,255,255,0.08)');
    ring.addColorStop(0.68, 'rgba(255,255,255,0.92)');
    ring.addColorStop(0.82, 'rgba(255,235,175,0.58)');
    ring.addColorStop(1.0, 'rgba(255,210,120,0)');
    ctx.fillStyle = ring;
    ctx.beginPath();
    ctx.arc(cx, cy, 124, 0, Math.PI * 2);
    ctx.fill();

    // Garis kejut radial anime
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    for (let i = 0; i < 16; i += 1) {
      const ang = (i / 16) * Math.PI * 2;
      const r1 = 62 + (i % 2) * 14;
      const r2 = 120 - (i % 3) * 8;
      ctx.lineWidth = i % 2 === 0 ? 4.5 : 2.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Tekstur pita trail cahaya/angin melengkung untuk bola tendangan keras.
 * u = 0 (ujung kepala bola) -> u = 1 (ekor memudar)
 * v = 0..1 (lebar pita dengan inti terang di tengah v = 0.5)
 */
export function createBallTrailTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 64);
  if (ctx) {
    ctx.clearRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 1) {
      const u = x / 255; // 0 = bola, 1 = ekor
      const fadeAlong = Math.pow(1 - u, 1.45);
      const streakWave = 0.78 + Math.sin(u * 26) * 0.22;
      const grad = ctx.createLinearGradient(0, 0, 0, 64);
      grad.addColorStop(0.0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.28, `rgba(255,255,255,${(fadeAlong * 0.5 * streakWave).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(255,255,255,${(fadeAlong * 0.98).toFixed(3)})`);
      grad.addColorStop(0.72, `rgba(255,255,255,${(fadeAlong * 0.5 * streakWave).toFixed(3)})`);
      grad.addColorStop(1.0, 'rgba(255,255,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(x, 0, 1, 64);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createAnimeGlowTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(128, 128);
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
    g.addColorStop(0.28, 'rgba(255, 240, 195, 0.65)');
    g.addColorStop(0.65, 'rgba(255, 195, 110, 0.18)');
    g.addColorStop(1.0, 'rgba(255, 170, 80, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}