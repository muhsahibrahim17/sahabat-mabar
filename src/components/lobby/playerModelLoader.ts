import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

/**
 * Ubah ke `true` setelah Anda menaruh file karakter 3D `.glb` modular di:
 *   public/models/player.glb
 *
 * Catatan: tambahkan ?v=2 saat mengganti file model agar cache PWA (sw.js) ikut diperbarui.
 * Jika nanti memakai kompresi Meshopt/Draco, daftarkan decoder lokal di dalam loadCustomPlayerTemplate().
 */
export const ENABLE_CUSTOM_GLB = false;
export const CUSTOM_GLB_PATH = '/models/player.glb?v=1';
export const TARGET_PLAYER_HEIGHT = 1.78; // Proporsi semua umur (~1,70 - 1,80 m)
export const MAX_PLAYER_TRIANGLES = 12000; // Batas keras per pemain (14 pemain = maks 168k tris)
const WARN_PLAYER_TRIANGLES = 6000; // Target ideal mobile 7v7: 1.500 - 4.000 tris
const REQUIRED_ANIM_CLIPS: PlayerAnimName[] = ['idle', 'run', 'kick', 'celebrate'];

export type PlayerAnimName =
  | 'idle'
  | 'jog'
  | 'run'
  | 'sprint'
  | 'kick'
  | 'pass'
  | 'slide'
  | 'throw_in'
  | 'gk_dive_l'
  | 'gk_dive_r'
  | 'celebrate'
  | 'disappoint';

export type PlayerAnimActions = Partial<Record<PlayerAnimName, THREE.AnimationAction>>;

export type HairStyleVariant = 'spiky' | 'afro' | 'wavy' | 'bandana';

export interface ModularPlayerOptions {
  team: 'A' | 'B' | 'REF';
  role: 'kiper' | 'inti' | 'cadangan' | 'ref';
  jerseyHex: number;
  shortsHex?: number;
  accentHex?: number;
  skinHex: number;
  hairHex?: number;
  hairStyle?: HairStyleVariant;
  styleVariant?: number;
  barefoot?: boolean;
  shoeHex?: number;
  jerseyNumber?: number | string;
  playerName?: string;
  castShadows?: boolean;
  useDynamicJerseyTexture?: boolean;
  materialCache?: Map<string, THREE.Material>;
}

export interface LoadedPlayerTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  nonInPlaceClips?: string[];
  normalizedScale?: number;
  normalizedOffsetY?: number;
  normalizedHeight?: number;
  triangleCount?: number;
  hasSkeleton?: boolean;
  missingRequiredClips?: PlayerAnimName[];
}

export interface ClonedPlayerInstance {
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: PlayerAnimActions;
  height: number;
  hasModularNodes: boolean;
}

const ONE_SHOT_ANIMS = new Set<PlayerAnimName>([
  'kick',
  'pass',
  'slide',
  'throw_in',
  'gk_dive_l',
  'gk_dive_r',
]);

const jerseyTexCache = new Map<string, THREE.CanvasTexture>();
const MAX_JERSEY_CACHE = 64;

export function clearJerseyTextureCache() {
  jerseyTexCache.forEach((tex) => tex.dispose());
  jerseyTexCache.clear();
}

function hexToCss(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

function tuneMatteMaterial(mat: THREE.MeshStandardMaterial) {
  mat.metalness = Math.min(mat.metalness, 0.06);
  mat.roughness = Math.max(mat.roughness, 0.82);
}

function applyMaterialUpdate(
  mesh: THREE.Mesh,
  updater: (mat: THREE.Material) => THREE.Material,
) {
  if (Array.isArray(mesh.material)) {
    mesh.material = mesh.material.map(updater);
  } else {
    mesh.material = updater(mesh.material);
  }
}

function cloneStandardMatteClean(srcMat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const cloned = srcMat.clone();
  cloned.userData = { ...srcMat.userData };
  delete cloned.userData.__glbTemplateMat;
  tuneMatteMaterial(cloned);
  return cloned;
}

function cloneAndTintMaterial(
  srcMat: THREE.Material,
  hexColor: number,
  overrideMap?: THREE.Texture | null,
): THREE.Material {
  if (srcMat instanceof THREE.MeshStandardMaterial) {
    const cloned = cloneStandardMatteClean(srcMat);
    if (overrideMap) {
      cloned.map = overrideMap;
      cloned.color.setHex(0xffffff);
    } else {
      cloned.color.setHex(hexColor);
    }
    cloned.needsUpdate = true;
    return cloned;
  }

  const fallback = new THREE.MeshStandardMaterial({
    color: overrideMap ? 0xffffff : hexColor,
    map: overrideMap ?? undefined,
    roughness: 0.86,
    metalness: 0.0,
  });
  return fallback;
}

function inspectAndTagTemplate(root: THREE.Object3D): { triangles: number; hasSkeleton: boolean } {
  let triangles = 0;
  let hasSkeleton = false;
  root.traverse((obj) => {
    if (obj instanceof THREE.SkinnedMesh) hasSkeleton = true;
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) {
        obj.geometry.userData.__glbTemplateGeo = true;
        if (obj.geometry.index) {
          triangles += obj.geometry.index.count / 3;
        } else {
          const pos = obj.geometry.getAttribute('position');
          if (pos) triangles += pos.count / 3;
        }
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) m.userData.__glbTemplateMat = true;
      }
    }
  });
  return { triangles: Math.round(triangles), hasSkeleton };
}

function disposeObjectTree(root: THREE.Object3D) {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  const texs = new Set<THREE.Texture>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry) geos.add(obj.geometry);
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of list) {
        if (!m) continue;
        mats.add(m);
        const std = m as THREE.MeshStandardMaterial;
        if (std.map) texs.add(std.map);
        if (std.normalMap) texs.add(std.normalMap);
        if (std.roughnessMap) texs.add(std.roughnessMap);
        if (std.metalnessMap) texs.add(std.metalnessMap);
        if (std.emissiveMap) texs.add(std.emissiveMap);
      }
    }
  });
  texs.forEach((t) => t.dispose());
  mats.forEach((m) => m.dispose());
  geos.forEach((g) => g.dispose());
}

export function disposeCustomPlayerTemplate(template: LoadedPlayerTemplate | null) {
  if (!template) return;
  disposeObjectTree(template.scene);
}

/**
 * Tekstur dinamis khusus mesh `Kit_Jersey` dengan UV non-mirror:
 * sisi kiri (0..256) = bagian depan (kerah + garis aksen + nomor kecil),
 * sisi kanan (256..512) = bagian belakang (nama + nomor punggung besar).
 */
function getOrCreateJerseyTexture(params: {
  team: 'A' | 'B' | 'REF';
  jerseyHex: number;
  accentHex: number;
  jerseyNumber: string;
  playerName: string;
}): THREE.CanvasTexture {
  const { team, jerseyHex, accentHex, jerseyNumber, playerName } = params;
  const cleanName = playerName.trim().toUpperCase().slice(0, 10);
  const cleanNum = jerseyNumber.trim().slice(0, 3);
  const key = `${team}:${jerseyHex}:${accentHex}:${cleanNum}:${cleanName}`;

  const existing = jerseyTexCache.get(key);
  if (existing) return existing;

  if (jerseyTexCache.size >= MAX_JERSEY_CACHE) {
    const oldestKey = jerseyTexCache.keys().next().value;
    if (oldestKey) {
      jerseyTexCache.get(oldestKey)?.dispose();
      jerseyTexCache.delete(oldestKey);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const mainCss = hexToCss(jerseyHex);
    const accentCss = hexToCss(accentHex);

    ctx.fillStyle = mainCss;
    ctx.fillRect(0, 0, 512, 512);

    // Garis samping halus + kerah putih matte
    ctx.fillStyle = accentCss;
    ctx.fillRect(0, 0, 14, 512);
    ctx.fillRect(242, 0, 28, 512);
    ctx.fillRect(498, 0, 14, 512);

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, 512, 34);
    ctx.fillStyle = accentCss;
    ctx.fillRect(0, 34, 512, 10);

    // Dada depan (kiri)
    ctx.fillStyle = accentCss;
    ctx.beginPath();
    ctx.arc(82, 154, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(team === 'REF' ? 'R' : 'SM', 82, 155);

    if (cleanNum) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(15,23,42,0.55)';
      ctx.lineWidth = 4;
      ctx.font = '900 54px system-ui, sans-serif';
      ctx.strokeText(cleanNum, 168, 162);
      ctx.fillText(cleanNum, 168, 162);
    }

    // Punggung belakang (kanan)
    if (cleanName) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(15,23,42,0.6)';
      ctx.lineWidth = 6;
      ctx.font = '900 40px system-ui, sans-serif';
      ctx.strokeText(cleanName, 384, 134);
      ctx.fillText(cleanName, 384, 134);
    }

    if (cleanNum) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(15,23,42,0.65)';
      ctx.lineWidth = 10;
      ctx.font = '900 176px system-ui, sans-serif';
      ctx.strokeText(cleanNum, 384, 290);
      ctx.fillText(cleanNum, 384, 290);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false; // Standar orientasi UV glTF 2.0
  tex.needsUpdate = true;
  jerseyTexCache.set(key, tex);
  return tex;
}

function detectNonInPlaceClips(clips: THREE.AnimationClip[]): string[] {
  const flagged: string[] = [];
  for (const clip of clips) {
    for (const track of clip.tracks) {
      if (!track.name.endsWith('.position')) continue;
      const lower = track.name.toLowerCase();
      if (!lower.includes('hip') && !lower.includes('root') && !lower.includes('pelvis')) {
        continue;
      }
      const vals = track.values;
      if (vals.length < 6) continue;
      const dx = vals[vals.length - 3] - vals[0];
      const dz = vals[vals.length - 1] - vals[2];
      if (Math.hypot(dx, dz) > 0.8) {
        flagged.push(clip.name);
        break;
      }
    }
  }
  return flagged;
}

function matchClipName(rawName: string): PlayerAnimName | null {
  const lower = rawName.toLowerCase().replace(/[\s-]+/g, '_');
  if (lower.includes('dive_l') || lower.includes('diveleft')) return 'gk_dive_l';
  if (lower.includes('dive_r') || lower.includes('diveright')) return 'gk_dive_r';
  if (lower.includes('throw_in') || lower.includes('throwin') || lower.includes('throw')) return 'throw_in';
  if (lower.includes('disappoint') || lower.includes('defeat') || lower.includes('sad') || lower.includes('kecewa')) return 'disappoint';
  if (lower.includes('slide') || lower.includes('tackle') || lower.includes('tekel')) return 'slide';
  if (lower.includes('pass') || lower.includes('oper')) return 'pass';
  if (lower.includes('sprint') || lower.includes('fast_run')) return 'sprint';
  if (lower.includes('jog') || lower.includes('trot')) return 'jog';
  if (lower.includes('kick') || lower.includes('shoot') || lower.includes('tendang')) return 'kick';
  if (lower.includes('celeb') || lower.includes('win') || lower.includes('gol') || lower.includes('cheer')) return 'celebrate';
  if (lower.includes('run')) return 'run';
  if (lower.includes('idle') || lower.includes('stand') || lower.includes('breath')) return 'idle';
  return null;
}

function isDescendantOf(obj: THREE.Object3D, ancestors: Set<THREE.Object3D>): boolean {
  let curr: THREE.Object3D | null = obj;
  while (curr) {
    if (ancestors.has(curr)) return true;
    curr = curr.parent;
  }
  return false;
}

export async function loadCustomPlayerTemplate(
  url: string = CUSTOM_GLB_PATH,
): Promise<LoadedPlayerTemplate | null> {
  if (!ENABLE_CUSTOM_GLB) return null;
  const loader = new GLTFLoader();
  try {
    const gltf = await loader.loadAsync(url);
    const clips = gltf.animations ?? [];
    const { triangles, hasSkeleton } = inspectAndTagTemplate(gltf.scene);

    if (triangles > MAX_PLAYER_TRIANGLES) {
      console.warn(
        `[playerModelLoader] Model ditolak karena terlalu berat untuk 7v7 (${triangles} tris > batas ${MAX_PLAYER_TRIANGLES}). Memakai karakter prosedural.`,
      );
      disposeObjectTree(gltf.scene);
      return null;
    }

    if (!hasSkeleton && clips.length === 0) {
      console.warn(
        '[playerModelLoader] Model ditolak karena statis (tanpa tulang & tanpa animasi). Memakai karakter prosedural.',
      );
      disposeObjectTree(gltf.scene);
      return null;
    }

    if (triangles > WARN_PLAYER_TRIANGLES) {
      console.warn(
        `[playerModelLoader] Peringatan performa: ${triangles} tris/pemain (~14 pemain = ${triangles * 14} tris). Ideal mobile: 1.500 - 4.000 tris.`,
      );
    }

    const foundKeys = new Set<PlayerAnimName>();
    for (const clip of clips) {
      const k = matchClipName(clip.name);
      if (k) foundKeys.add(k);
    }
    const missingRequiredClips = REQUIRED_ANIM_CLIPS.filter((k) => !foundKeys.has(k));
    if (missingRequiredClips.length > 0) {
      console.warn(
        '[playerModelLoader] Klip wajib belum lengkap di player.glb:',
        missingRequiredClips,
      );
    }

    const nonInPlaceClips = detectNonInPlaceClips(clips);
    if (nonInPlaceClips.length > 0) {
      console.warn(
        '[playerModelLoader] Klip berikut terdeteksi bergerak maju (bukan in-place), ekspor ulang dengan opsi In-Place:',
        nonInPlaceClips,
      );
    }

    // Normalisasi tinggi & offset kaki dihitung sekali untuk seluruh clone
    gltf.scene.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(gltf.scene);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    let normalizedScale = 1;
    let normalizedOffsetY = 0;
    let normalizedHeight = TARGET_PLAYER_HEIGHT;
    if (Number.isFinite(rawSize.y) && rawSize.y > 0.05) {
      normalizedScale =
        rawSize.y > 10 || rawSize.y < 1.15 || rawSize.y > 2.25
          ? TARGET_PLAYER_HEIGHT / rawSize.y
          : 1;
      const origScale = gltf.scene.scale.clone();
      if (normalizedScale !== 1) {
        gltf.scene.scale.multiplyScalar(normalizedScale);
        gltf.scene.updateMatrixWorld(true);
      }
      const fittedBox = new THREE.Box3().setFromObject(gltf.scene);
      if (Number.isFinite(fittedBox.min.y) && Math.abs(fittedBox.min.y) > 0.005) {
        normalizedOffsetY = -fittedBox.min.y;
      }
      const fittedSize = new THREE.Vector3();
      fittedBox.getSize(fittedSize);
      if (Number.isFinite(fittedSize.y) && fittedSize.y > 0.5) {
        normalizedHeight = fittedSize.y;
      }
      gltf.scene.scale.copy(origScale);
      gltf.scene.updateMatrixWorld(true);
    }

    return {
      scene: gltf.scene,
      animations: clips,
      nonInPlaceClips,
      normalizedScale,
      normalizedOffsetY,
      normalizedHeight,
      triangleCount: triangles,
      hasSkeleton,
      missingRequiredClips,
    };
  } catch (err) {
    console.warn('Model .glb belum tersedia, memakai karakter prosedural:', err);
    return null;
  }
}

export function cloneStyledPlayer(
  template: LoadedPlayerTemplate,
  jerseyHexOrOptions: number | ModularPlayerOptions,
  skinHexFallback?: number,
): ClonedPlayerInstance {
  const options: ModularPlayerOptions =
    typeof jerseyHexOrOptions === 'number'
      ? {
          team: 'A',
          role: 'inti',
          jerseyHex: jerseyHexOrOptions,
          skinHex: skinHexFallback ?? 0xd69d75,
        }
      : jerseyHexOrOptions;

  const {
    team,
    role,
    jerseyHex,
    shortsHex = team === 'REF' ? 0x111827 : team === 'A' ? 0xf8fafc : 0x0f172a,
    accentHex = team === 'A' ? 0xfacc15 : 0x38bdf8,
    skinHex,
    hairHex = 0x1e1816,
    hairStyle,
    styleVariant = 0,
    barefoot = false,
    shoeHex = team === 'A' ? 0xf97316 : 0x38bdf8,
    jerseyNumber = '',
    playerName = '',
    castShadows = true,
    useDynamicJerseyTexture = true,
    materialCache,
  } = options;

  const cloned = cloneSkinned(template.scene);

  // Gunakan hasil normalisasi dari loadCustomPlayerTemplate (fallback Box3 jika template manual)
  let finalHeight = TARGET_PLAYER_HEIGHT;
  if (typeof template.normalizedHeight === 'number') {
    const scaleFactor = template.normalizedScale ?? 1;
    const offsetY = template.normalizedOffsetY ?? 0;
    if (scaleFactor !== 1) cloned.scale.multiplyScalar(scaleFactor);
    if (offsetY !== 0) cloned.position.y += offsetY;
    finalHeight = template.normalizedHeight;
  } else {
    const rawBox = new THREE.Box3().setFromObject(cloned);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    if (Number.isFinite(rawSize.y) && rawSize.y > 0.05) {
      const scaleFactor =
        rawSize.y > 10 || rawSize.y < 1.15 || rawSize.y > 2.25
          ? TARGET_PLAYER_HEIGHT / rawSize.y
          : 1;
      if (scaleFactor !== 1) {
        cloned.scale.multiplyScalar(scaleFactor);
        cloned.updateMatrixWorld(true);
      }
      const fittedBox = new THREE.Box3().setFromObject(cloned);
      if (Number.isFinite(fittedBox.min.y) && Math.abs(fittedBox.min.y) > 0.005) {
        cloned.position.y -= fittedBox.min.y;
      }
      const fittedSize = new THREE.Vector3();
      fittedBox.getSize(fittedSize);
      if (Number.isFinite(fittedSize.y) && fittedSize.y > 0.5) {
        finalHeight = fittedSize.y;
      }
    }
  }

  // 1 pass traversal: kumpulkan varian rambut, flag alas kaki, dan daftar mesh
  const hairVariantNodes: THREE.Object3D[] = [];
  const hairVariantSet = new Set<THREE.Object3D>();
  const allMeshes: THREE.Mesh[] = [];
  let hasBareNode = false;
  let hasShoeNode = false;

  cloned.traverse((obj) => {
    const n = obj.name.toLowerCase();
    if (
      n.startsWith('hair_') ||
      n.includes('hair_spiky') ||
      n.includes('hair_afro') ||
      n.includes('hair_wavy') ||
      n.includes('hair_bandana')
    ) {
      if (!isDescendantOf(obj.parent ?? obj, hairVariantSet)) {
        hairVariantNodes.push(obj);
        hairVariantSet.add(obj);
      }
    }
    if (n.includes('feet_bare') || n.includes('barefoot') || n.includes('nyeker')) hasBareNode = true;
    if (n.includes('feet_shoe') || n.includes('shoe') || n.includes('boot') || n.includes('cleat')) hasShoeNode = true;
    if (obj instanceof THREE.Mesh) allMeshes.push(obj);
  });

  let selectedHairNode: THREE.Object3D | null = null;
  if (hairVariantNodes.length > 0) {
    if (hairStyle) {
      selectedHairNode =
        hairVariantNodes.find((n) => n.name.toLowerCase().includes(hairStyle)) ?? null;
    }
    if (!selectedHairNode) {
      selectedHairNode =
        hairVariantNodes[Math.abs(styleVariant) % hairVariantNodes.length];
    }
    for (const node of hairVariantNodes) {
      node.visible = node === selectedHairNode;
    }
  }
  const selectedHairSet = selectedHairNode ? new Set<THREE.Object3D>([selectedHairNode]) : null;
  let hasModularNodes = hairVariantNodes.length > 0;

  const dynamicJerseyTex =
    useDynamicJerseyTexture && (jerseyNumber !== '' || playerName !== '')
      ? getOrCreateJerseyTexture({
          team,
          jerseyHex,
          accentHex,
          jerseyNumber: String(jerseyNumber),
          playerName,
        })
      : null;

  const getCachedMat = (
    srcMat: THREE.Material,
    hexColor: number | null,
    overrideMap?: THREE.Texture | null,
  ): THREE.Material => {
    const key = `${srcMat.uuid}:${hexColor === null ? 'orig' : hexColor}:${overrideMap ? overrideMap.uuid : 'nomap'}`;
    if (materialCache) {
      const hit = materialCache.get(key);
      if (hit) return hit;
    }
    const created =
      hexColor === null
        ? srcMat instanceof THREE.MeshStandardMaterial
          ? cloneStandardMatteClean(srcMat)
          : srcMat
        : cloneAndTintMaterial(srcMat, hexColor, overrideMap);
    if (materialCache) materialCache.set(key, created);
    return created;
  };

  for (const obj of allMeshes) {
    obj.castShadow = castShadows;
    obj.receiveShadow = false;

    const objName = obj.name.toLowerCase();

    // Toggle alas kaki (sepatu vs nyeker)
    const isBareMesh =
      objName.includes('feet_bare') || objName.includes('barefoot') || objName.includes('nyeker') || objName.includes('telapak');
    const isShoeMesh =
      objName.includes('feet_shoe') || objName.includes('shoes') || objName.includes('boot') || objName.includes('cleat') || objName.includes('sepatu');
    if (hasBareNode && hasShoeNode) {
      if (isBareMesh) {
        obj.visible = barefoot;
        hasModularNodes = true;
      } else if (isShoeMesh) {
        obj.visible = !barefoot;
        hasModularNodes = true;
      }
    }

    // Toggle sarung tangan khusus kiper
    const isGloveMesh =
      objName.includes('gk_glove') || objName.includes('accessory_gk_gloves') || objName.includes('glove') || objName.includes('sarung');
    if (isGloveMesh) {
      obj.visible = role === 'kiper';
      hasModularNodes = true;
    }

    // Abaikan pewarnaan untuk varian rambut yang sedang disembunyikan
    if (hairVariantNodes.length > 0 && isDescendantOf(obj, hairVariantSet)) {
      if (selectedHairSet && isDescendantOf(obj, selectedHairSet)) {
        applyMaterialUpdate(obj, (m) => {
          const ml = m.name.toLowerCase();
          if (ml.includes('band') || ml.includes('headband')) {
            return getCachedMat(m, jerseyHex);
          }
          return getCachedMat(m, hairHex);
        });
      }
      continue;
    }

    applyMaterialUpdate(obj, (m) => {
      const matName = m.name.toLowerCase();

      if (isGloveMesh || matName.includes('glove') || matName.includes('sarung')) {
        return getCachedMat(m, 0xf8fafc);
      }

      if (matName.includes('hair') || matName.includes('rambut')) {
        return getCachedMat(m, hairHex);
      }

      if (isBareMesh || matName.includes('barefoot') || matName.includes('nyeker')) {
        return getCachedMat(m, skinHex);
      }

      if (isShoeMesh || matName.includes('shoe') || matName.includes('boot') || matName.includes('sepatu')) {
        if (matName.includes('sole') || matName.includes('sol') || matName.includes('white') || matName.includes('putih')) {
          return getCachedMat(m, 0xf8fafc);
        }
        return getCachedMat(m, shoeHex);
      }

      if (objName.includes('kit_shorts') || objName.includes('shorts') || matName.includes('short') || matName.includes('celana')) {
        hasModularNodes = true;
        if (matName.includes('stripe') || matName.includes('trim') || matName.includes('garis')) {
          return getCachedMat(m, accentHex);
        }
        return getCachedMat(m, shortsHex);
      }

      if (
        objName.includes('kit_jersey') ||
        matName.includes('kit_jersey') ||
        matName.includes('jersey') ||
        matName.includes('shirt') ||
        matName.includes('baju')
      ) {
        const isSpecJersey = objName.includes('kit_jersey') || matName.includes('kit_jersey');
        if (isSpecJersey) hasModularNodes = true;
        return getCachedMat(
          m,
          jerseyHex,
          isSpecJersey && dynamicJerseyTex ? dynamicJerseyTex : null,
        );
      }

      if (objName.includes('body_base') || matName.includes('skin') || matName.includes('kulit')) {
        if (objName.includes('body_base')) hasModularNodes = true;
        return getCachedMat(m, skinHex);
      }

      return getCachedMat(m, null);
    });
  }

  const mixer = new THREE.AnimationMixer(cloned);
  const actions: PlayerAnimActions = {};
  for (const clip of template.animations) {
    const key = matchClipName(clip.name);
    if (!key || actions[key]) continue;
    const action = mixer.clipAction(clip);
    if (ONE_SHOT_ANIMS.has(key)) {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    } else {
      action.setLoop(THREE.LoopRepeat, Infinity);
    }
    actions[key] = action;
  }

  actions.idle?.play();

  return {
    model: cloned,
    mixer,
    actions,
    height: finalHeight,
    hasModularNodes,
  };
}