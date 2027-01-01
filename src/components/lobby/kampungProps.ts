import type { AdBannerConfig } from '../../types/mabar';
import * as THREE from 'three';
import {
  createBambooLeafTexture,
  createBananaLeafTexture,
  createAdBannerTexture,
  createBarkTextureSet,
  createGrassTuftTexture,
  createGroundTextureSet,
  createHazeBandTexture,
  createNetTexture,
  createPalmFrondTexture,
  createPitchTextureSet,
  createRoofTileTextureSet,
  createSunHaloTexture,
  createTreeCanopyClusterTexture,
  createWarungSignTexture,
  createWeatheredWallTextureSet,
  createZincRoofTextureSet,
  type ArenaSurfaceKind,
  type PBRTextureSet,
  type SurfaceTheme,
} from './arenaTextures';

export interface GoalNetHandle {
  triggerRipple: (strength: number) => void;
  update: (elapsed: number, dt: number) => void;
}

export interface KampungWorldResult {
  group: THREE.Group;
  netLeft: GoalNetHandle | null;
  netRight: GoalNetHandle | null;
  flags: THREE.Mesh[];
  birds: THREE.Group[];
  dustPoints: THREE.Points;
  sunGroup: THREE.Group;
  goalHalfW: number;
  goalHeight: number;
  updateAmbient: (
    elapsed: number,
    dt: number,
    ballX: number,
    ballZ: number,
    isCelebrating: boolean,
  ) => void;
}

interface CrowdMember {
  x: number;
  y: number;
  z: number;
  baseYaw: number;
  scale: number;
  seated: boolean;
  phase: number;
  cheerBias: number;
  headgear: 'hair' | 'peci' | 'cap' | 'hijab';
  shirtHex: number;
  pantsHex: number;
  skinHex: number;
  hatHex: number;
}

/**
 * /procedural geometry: Membuat tabung melengkung yang meruncing alami
 * lengkap dengan cincin ruas batang (untuk pohon kelapa & cabang pohon tropis).
 */
function createTaperedCurvedTube(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusFn: (t: number) => number,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= tubularSegments; i += 1) {
    const t = i / tubularSegments;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = Math.max(0.015, radiusFn(t));

    for (let j = 0; j <= radialSegments; j += 1) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);

      const vx = p.x + r * (cos * N.x + sin * B.x);
      const vy = p.y + r * (cos * N.y + sin * B.y);
      const vz = p.z + r * (cos * N.z + sin * B.z);
      positions.push(vx, vy, vz);
      uvs.push(u, t);
    }
  }

  const row = radialSegments + 1;
  for (let i = 0; i < tubularSegments; i += 1) {
    for (let j = 0; j < radialSegments; j += 1) {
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
 * /procedural geometry: Pelepah daun kelapa melengkung parabola + tekukan V
 * supaya menangkap cahaya matahari sore di dua sisi helaian secara realistis.
 */
function createArchedFrondGeometry(length: number, width: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 2, 8);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, length / 2);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, z / length));
    const archY = Math.sin(t * Math.PI * 0.68) * 0.85 - Math.pow(t, 2.05) * 2.15;
    const vFold = -Math.abs(x) * 0.36 * (0.4 + 0.6 * t);
    pos.setY(i, archY + vFold);
  }
  geo.computeVertexNormals();
  return geo;
}

function createGoalAssembly(
  side: -1 | 1,
  halfW: number,
  goalHalfW: number,
  goalHeight: number,
  goalDepth: number,
  netTexture: THREE.CanvasTexture,
  castShadows: boolean,
): { group: THREE.Group; handle: GoalNetHandle } {
  const group = new THREE.Group();
  const xLine = side * halfW;
  const xBack = side * (halfW + goalDepth);
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.42,
    metalness: 0.2,
  });

  const makePost = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number) => {
    const start = new THREE.Vector3(x1, y1, z1);
    const end = new THREE.Vector3(x2, y2, z2);
    const dir = end.clone().sub(start);
    const len = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, len, 10), poleMat);
    mesh.position.copy(start.clone().add(end).multiplyScalar(0.5));
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = castShadows;
    group.add(mesh);
  };

  makePost(xLine, 0, -goalHalfW, xLine, goalHeight, -goalHalfW);
  makePost(xLine, 0, goalHalfW, xLine, goalHeight, goalHalfW);
  makePost(xLine, goalHeight, -goalHalfW, xLine, goalHeight, goalHalfW);
  makePost(xLine, goalHeight, -goalHalfW, xBack, goalHeight * 0.94, -goalHalfW);
  makePost(xLine, goalHeight, goalHalfW, xBack, goalHeight * 0.94, goalHalfW);
  makePost(xBack, 0, -goalHalfW, xBack, goalHeight * 0.94, -goalHalfW);
  makePost(xBack, 0, goalHalfW, xBack, goalHeight * 0.94, goalHalfW);
  makePost(xBack, 0, -goalHalfW, xBack, 0, goalHalfW);
  makePost(xBack, goalHeight * 0.94, -goalHalfW, xBack, goalHeight * 0.94, goalHalfW);

  const netMat = new THREE.MeshBasicMaterial({
    map: netTexture,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const backGeo = new THREE.PlaneGeometry(goalHalfW * 2, goalHeight, 10, 5);
  const backMesh = new THREE.Mesh(backGeo, netMat);
  backMesh.position.set(xBack, goalHeight * 0.47, 0);
  backMesh.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
  group.add(backMesh);

  const sideGeo = new THREE.PlaneGeometry(goalDepth, goalHeight);
  const leftSide = new THREE.Mesh(sideGeo, netMat);
  leftSide.position.set(side * (halfW + goalDepth / 2), goalHeight * 0.47, -goalHalfW);
  group.add(leftSide);

  const rightSide = new THREE.Mesh(sideGeo, netMat);
  rightSide.position.set(side * (halfW + goalDepth / 2), goalHeight * 0.47, goalHalfW);
  group.add(rightSide);

  const topNet = new THREE.Mesh(new THREE.PlaneGeometry(goalDepth, goalHalfW * 2), netMat);
  topNet.rotation.x = -Math.PI / 2;
  topNet.position.set(side * (halfW + goalDepth / 2), goalHeight * 0.97, 0);
  group.add(topNet);

  const posAttr = backGeo.attributes.position as THREE.BufferAttribute;
  const baseZ = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i += 1) {
    baseZ[i] = posAttr.getZ(i);
  }

  let ripple = 0;
  return {
    group,
    handle: {
      triggerRipple: (strength: number) => {
        ripple = Math.max(ripple, strength);
      },
      update: (elapsed: number, dt: number) => {
        if (ripple <= 0.005) return;
        ripple = Math.max(0, ripple - dt * 0.72);
        for (let i = 0; i < posAttr.count; i += 1) {
          const vx = posAttr.getX(i);
          const vy = posAttr.getY(i);
          const edgeFade =
            (1 - Math.abs(vx) / Math.max(0.1, goalHalfW + 0.1)) *
            (1 - Math.abs(vy) / Math.max(0.1, goalHeight / 2 + 0.1));
          const wave = Math.sin(elapsed * 26 + vx * 2.1 + vy * 2.5) * ripple * 0.52;
          posAttr.setZ(i, baseZ[i] - Math.max(0, edgeFade) * (wave + ripple * 0.35));
        }
        posAttr.needsUpdate = true;
      },
    },
  };
}

function createCoconutTreeRealistic(
  x: number,
  z: number,
  height: number,
  lean: number,
  rotY: number,
  barkMat: THREE.MeshStandardMaterial,
  frondGeo: THREE.BufferGeometry,
  frondMat: THREE.MeshStandardMaterial,
  dryFrondMat: THREE.MeshStandardMaterial,
  castShadows: boolean,
  crownList: THREE.Group[],
): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.rotation.y = rotY;

  const bend = Math.sin(lean) * height * 0.3;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.1, 0),
    new THREE.Vector3(bend * 0.25, height * 0.3, 0),
    new THREE.Vector3(bend * 0.78, height * 0.68, 0.25),
    new THREE.Vector3(bend, height, 0.15),
  ]);

  // Batang beruas kelapa meruncing dengan pangkal melebar alami
  const trunkGeo = createTaperedCurvedTube(
    curve,
    24,
    9,
    (t) => {
      const baseFlare = Math.pow(Math.max(0, 1 - t * 3.8), 2) * 0.24;
      const taper = 0.29 * (1 - t * 0.44);
      const rings = Math.sin(t * 72) * 0.022;
      return taper + baseFlare + rings;
    },
  );
  const trunk = new THREE.Mesh(trunkGeo, barkMat);
  trunk.castShadow = castShadows;
  trunk.receiveShadow = true;
  tree.add(trunk);

  const crown = new THREE.Group();
  crown.position.set(bend, height, 0.15);

  // Tandan buah kelapa muda & tua
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x5c7224, roughness: 0.65 });
  for (let c = 0; c < 6; c += 1) {
    const a = (c / 6) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), nutMat);
    nut.scale.set(1, 1.15, 1);
    nut.position.set(Math.cos(a) * 0.38, -0.32 - (c % 2) * 0.14, Math.sin(a) * 0.38);
    crown.add(nut);
  }

  // Pelepah kering menggantung di bawah mahkota (/weathering alami)
  for (let d = 0; d < 3; d += 1) {
    const piv = new THREE.Group();
    piv.rotation.y = (d / 3) * Math.PI * 2 + 0.4;
    const dry = new THREE.Mesh(frondGeo, dryFrondMat);
    dry.scale.set(0.85, 0.9, 0.85);
    dry.rotation.x = 0.58;
    piv.add(dry);
    crown.add(piv);
  }

  // 13 pelepah hijau berlapis (atas tegak muda, tengah melengkung anggun)
  const count = 13;
  for (let i = 0; i < count; i += 1) {
    const layer = i < 5 ? 0 : 1;
    const yaw = (i / count) * Math.PI * 2 + layer * 0.28;
    const piv = new THREE.Group();
    piv.rotation.y = yaw;
    const frond = new THREE.Mesh(frondGeo, frondMat);
    const sc = layer === 0 ? 0.86 : 1.05 + (i % 2) * 0.08;
    frond.scale.set(sc, sc, sc);
    frond.rotation.x = layer === 0 ? -0.45 + (i % 2) * 0.1 : 0.04 + (i % 3) * 0.12;
    frond.castShadow = castShadows;
    piv.add(frond);
    crown.add(piv);
  }

  tree.add(crown);
  crownList.push(crown);
  return tree;
}

/**
 * /procedural geometry: Pohon rindang tropis (beringin/mangga) dengan
 * akar banir, percabangan 2-3 tingkat, dan koordinat ujung ranting
 * untuk diisi ribuan lembar daun alpha-cutout via InstancedMesh!
 */
function createShadeTreeBranching(
  x: number,
  z: number,
  scale: number,
  barkMat: THREE.MeshStandardMaterial,
  castShadows: boolean,
  canopyAnchors: Array<{ pos: THREE.Vector3; radius: number }>,
): THREE.Group {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);

  // Akar banir melengkung mencengkeram tanah
  for (let r = 0; r < 4; r += 1) {
    const ang = (r / 4) * Math.PI * 2 + 0.35;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * 0.32 * scale, 1.05 * scale, Math.sin(ang) * 0.32 * scale),
      new THREE.Vector3(Math.cos(ang) * 0.72 * scale, 0.36 * scale, Math.sin(ang) * 0.72 * scale),
      new THREE.Vector3(Math.cos(ang) * 1.15 * scale, -0.05, Math.sin(ang) * 1.15 * scale),
    ]);
    const rootMesh = new THREE.Mesh(
      createTaperedCurvedTube(rootCurve, 8, 6, (t) => (0.24 - t * 0.14) * scale),
      barkMat,
    );
    rootMesh.castShadow = castShadows;
    tree.add(rootMesh);
  }

  // Batang utama meliuk natural
  const mainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.05, 0),
    new THREE.Vector3(0.18 * scale, 1.6 * scale, -0.1 * scale),
    new THREE.Vector3(-0.08 * scale, 3.3 * scale, 0.12 * scale),
    new THREE.Vector3(0.05 * scale, 4.35 * scale, 0),
  ]);
  const trunk = new THREE.Mesh(
    createTaperedCurvedTube(mainCurve, 12, 8, (t) => (0.56 - t * 0.24) * scale),
    barkMat,
  );
  trunk.castShadow = castShadows;
  trunk.receiveShadow = true;
  tree.add(trunk);

  // Cabang utama (primary) & ranting (secondary)
  const limbCount = 5;
  const forkTop = new THREE.Vector3(0.05 * scale, 4.15 * scale, 0);
  for (let i = 0; i < limbCount; i += 1) {
    const yaw = (i / limbCount) * Math.PI * 2 + (x * 0.13);
    const reach = (2.6 + (i % 2) * 0.75) * scale;
    const midY = (5.3 + (i % 3) * 0.45) * scale;
    const endPos = new THREE.Vector3(
      forkTop.x + Math.cos(yaw) * reach,
      midY + 0.55 * scale,
      forkTop.z + Math.sin(yaw) * reach,
    );
    const limbCurve = new THREE.CatmullRomCurve3([
      forkTop,
      new THREE.Vector3(
        forkTop.x + Math.cos(yaw) * reach * 0.52,
        midY,
        forkTop.z + Math.sin(yaw) * reach * 0.52,
      ),
      endPos,
    ]);
    const limb = new THREE.Mesh(
      createTaperedCurvedTube(limbCurve, 9, 6, (t) => (0.24 - t * 0.15) * scale),
      barkMat,
    );
    limb.castShadow = castShadows;
    tree.add(limb);

    canopyAnchors.push({
      pos: new THREE.Vector3(x + endPos.x, endPos.y + 0.35 * scale, z + endPos.z),
      radius: 2.15 * scale,
    });

    // Sub-cabang menyebar supaya siluet tajuk tidak bundar simetris
    for (let s = -1; s <= 1; s += 2) {
      const subYaw = yaw + s * 0.55;
      const subEnd = new THREE.Vector3(
        endPos.x + Math.cos(subYaw) * 1.45 * scale,
        endPos.y + (0.65 + (s === 1 ? 0.35 : 0)) * scale,
        endPos.z + Math.sin(subYaw) * 1.45 * scale,
      );
      const subCurve = new THREE.CatmullRomCurve3([
        limbCurve.getPointAt(0.66),
        subEnd,
      ]);
      const twig = new THREE.Mesh(
        createTaperedCurvedTube(subCurve, 5, 5, (t) => (0.11 - t * 0.07) * scale),
        barkMat,
      );
      twig.castShadow = castShadows;
      tree.add(twig);

      canopyAnchors.push({
        pos: new THREE.Vector3(x + subEnd.x, subEnd.y + 0.25 * scale, z + subEnd.z),
        radius: 1.75 * scale,
      });
    }
  }

  // Puncak tajuk tengah
  canopyAnchors.push({
    pos: new THREE.Vector3(x, 6.7 * scale, z),
    radius: 2.65 * scale,
  });

  return tree;
}

function createBananaTree(
  x: number,
  z: number,
  scale: number,
  rotY: number,
  leafMat: THREE.MeshStandardMaterial,
  castShadows: boolean,
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14 * scale, 0.22 * scale, 2.3 * scale, 7),
    new THREE.MeshStandardMaterial({ color: 0x627c32, roughness: 0.8 }),
  );
  stem.position.y = 1.15 * scale;
  stem.castShadow = castShadows;
  g.add(stem);

  const leafGeo = new THREE.PlaneGeometry(2.6 * scale, 1.05 * scale, 4, 1);
  leafGeo.translate(1.3 * scale, 0, 0);
  const pos = leafGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const lx = pos.getX(i);
    const t = lx / (2.6 * scale);
    pos.setY(i, Math.sin(t * Math.PI * 0.72) * 0.45 * scale - t * t * 0.9 * scale);
  }
  leafGeo.computeVertexNormals();

  for (let i = 0; i < 6; i += 1) {
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.y = 2.15 * scale + (i % 2) * 0.14;
    leaf.rotation.y = (i / 6) * Math.PI * 2;
    leaf.rotation.z = 0.22 - (i % 2) * 0.15;
    leaf.castShadow = castShadows;
    g.add(leaf);
  }

  return g;
}

function createWarungStall(
  x: number,
  z: number,
  zincSet: PBRTextureSet,
  castShadows: boolean,
): THREE.Group {
  const stall = new THREE.Group();
  stall.position.set(x, 0, z);

  const redWood = new THREE.MeshStandardMaterial({ color: 0x8d1f1f, roughness: 0.78 });
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x4b2e1e, roughness: 0.88 });
  const zincMat = new THREE.MeshStandardMaterial({
    map: zincSet.map,
    normalMap: zincSet.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.58,
    metalness: 0.42,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.2, 2.05), redWood);
  base.position.y = 0.6;
  base.castShadow = castShadows;
  base.receiveShadow = true;
  stall.add(base);

  const counterTop = new THREE.Mesh(
    new THREE.BoxGeometry(4.75, 0.12, 2.3),
    new THREE.MeshStandardMaterial({ color: 0xd6bfa2, roughness: 0.68 }),
  );
  counterTop.position.y = 1.24;
  stall.add(counterTop);

  const backWall = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.75, 0.14), redWood);
  backWall.position.set(0, 2.05, -0.94);
  stall.add(backWall);

  for (const px of [-2.12, 2.12]) {
    for (const pz of [-0.92, 0.92]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.15, 0.14), darkWood);
      post.position.set(px, 2.15, pz);
      stall.add(post);
    }
  }

  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 0.9, 0.78),
    new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.44,
      roughness: 0.14,
    }),
  );
  glass.position.set(0.95, 1.72, 0.25);
  stall.add(glass);

  const steamer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.72, 12),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.72, roughness: 0.24 }),
  );
  steamer.position.set(-0.95, 1.65, 0.2);
  stall.add(steamer);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe4a1 }),
  );
  bulb.position.set(0, 2.76, 0.1);
  stall.add(bulb);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 3.05), zincMat);
  roof.position.set(0, 3.2, 0.08);
  roof.rotation.x = 0.15;
  roof.castShadow = castShadows;
  stall.add(roof);

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(3.9, 1.15, 0.14),
    new THREE.MeshStandardMaterial({
      map: createWarungSignTexture('WARUNG MABAR', 'Dimsum • Kopi • Gorengan'),
      roughness: 0.62,
    }),
  );
  sign.position.set(0, 3.2, 1.58);
  sign.castShadow = castShadows;
  stall.add(sign);

  // Bangku kayu & galon air
  const bench = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.12, 0.48), darkWood);
  bench.position.set(0, 0.5, 1.52);
  stall.add(bench);
  const galon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.22, 0.56, 10),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85, roughness: 0.2 }),
  );
  galon.position.set(2.55, 0.28, 0.6);
  stall.add(galon);

  return stall;
}

function createKampungHouse(
  x: number,
  z: number,
  rotY: number,
  width: number,
  depth: number,
  wallHex: string,
  roofSet: PBRTextureSet,
  castShadows: boolean,
): THREE.Group {
  const house = new THREE.Group();
  house.position.set(x, 0, z);
  house.rotation.y = rotY;

  const wallSet = createWeatheredWallTextureSet(wallHex);
  const wallH = 3.4;
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, wallH, depth),
    new THREE.MeshStandardMaterial({
      map: wallSet.map,
      normalMap: wallSet.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
    }),
  );
  body.position.y = wallH / 2;
  body.castShadow = castShadows;
  body.receiveShadow = true;
  house.add(body);

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(Math.max(width, depth) * 0.83, 2.75, 4),
    new THREE.MeshStandardMaterial({
      map: roofSet.map,
      normalMap: roofSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.86,
    }),
  );
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(
    width / Math.max(width, depth) + 0.26,
    1,
    depth / Math.max(width, depth) + 0.26,
  );
  roof.position.y = wallH + 1.2;
  roof.castShadow = castShadows;
  house.add(roof);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x4b2e1e, roughness: 0.88 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.15, 0.14), woodMat);
  door.position.set(0, 1.07, depth / 2 + 0.04);
  house.add(door);

  const step = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.96, 0.22, 0.95),
    new THREE.MeshStandardMaterial({ color: 0x8b7e6b, roughness: 0.95 }),
  );
  step.position.set(0, 0.11, depth / 2 + 0.45);
  house.add(step);

  const winGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffd58a,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  for (const wx of [-width * 0.29, width * 0.29]) {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.18, 0.14), woodMat);
    frame.position.set(wx, 1.88, depth / 2 + 0.04);
    house.add(frame);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.88, 0.16), winGlowMat);
    pane.position.set(wx, 1.88, depth / 2 + 0.05);
    house.add(pane);
  }

  return house;
}

function createLaundryLine(
  x: number,
  z: number,
  length: number,
  clothesOut: THREE.Mesh[],
): THREE.Group {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x6b4e38, roughness: 0.9 });
  for (const px of [-length / 2, length / 2]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 2.4, 6), poleMat);
    p.position.set(px, 1.2, 0);
    group.add(p);
  }
  const rope = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, length, 5),
    new THREE.MeshBasicMaterial({ color: 0x1e293b }),
  );
  rope.rotation.z = Math.PI / 2;
  rope.position.y = 2.15;
  group.add(rope);

  const colors = [0xef4444, 0xfbbf24, 0x3b82f6, 0xf8fafc, 0xa855f7, 0x10b981];
  for (let i = 0; i < 6; i += 1) {
    const cx = -length / 2 + 0.65 + (i / 5) * (length - 1.3);
    const h = i % 2 === 0 ? 1.05 : 0.78;
    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, h),
      new THREE.MeshStandardMaterial({
        color: colors[i % colors.length],
        roughness: 0.85,
        side: THREE.DoubleSide,
      }),
    );
    cloth.position.set(cx, 2.15 - h / 2, 0);
    group.add(cloth);
    clothesOut.push(cloth);
  }
  return group;
}

function createBuntingStrand(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  sag: number,
  flagsOut: THREE.Mesh[],
): THREE.Group {
  const group = new THREE.Group();
  const mid = p1.clone().add(p2).multiplyScalar(0.5);
  mid.y -= sag;
  const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
  group.add(
    new THREE.Mesh(
      new THREE.TubeGeometry(curve, 16, 0.025, 4, false),
      new THREE.MeshBasicMaterial({ color: 0x3f2e21 }),
    ),
  );
  const triShape = new THREE.Shape();
  triShape.moveTo(-0.24, 0);
  triShape.lineTo(0.24, 0);
  triShape.lineTo(0, -0.52);
  triShape.closePath();
  const triGeo = new THREE.ShapeGeometry(triShape);
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65, side: THREE.DoubleSide });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65, side: THREE.DoubleSide });

  const count = Math.max(8, Math.floor(p1.distanceTo(p2) * 1.1));
  for (let i = 1; i < count; i += 1) {
    const pt = curve.getPoint(i / count);
    const tri = new THREE.Mesh(triGeo, i % 2 === 0 ? redMat : whiteMat);
    tri.position.copy(pt);
    tri.lookAt(pt.x, pt.y, pt.z + 10);
    group.add(tri);
    flagsOut.push(tri);
  }
  return group;
}

function createUtilityPoleAndWires(halfW: number, farZ: number): THREE.Group {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });
  const wireMat = new THREE.MeshBasicMaterial({ color: 0x18181b });
  const poleXs = [-halfW - 4, -8, 12, halfW + 4];
  const poleTopY = 9.9;

  for (const px of poleXs) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, poleTopY, 7), poleMat);
    pole.position.set(px, poleTopY / 2, farZ);
    group.add(pole);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 0.14), poleMat);
    bar.position.set(px, poleTopY - 0.55, farZ);
    group.add(bar);
  }
  for (let i = 0; i < poleXs.length - 1; i += 1) {
    const x1 = poleXs[i];
    const x2 = poleXs[i + 1];
    for (const yOff of [0, -0.5, -1.1]) {
      const p1 = new THREE.Vector3(x1, poleTopY - 0.5 + yOff, farZ + (yOff === 0 ? 0.3 : -0.25));
      const p2 = new THREE.Vector3(x2, poleTopY - 0.5 + yOff, farZ + (yOff === 0 ? 0.3 : -0.25));
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      mid.y -= 0.72 + Math.abs(yOff) * 0.25;
      const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.032, 4, false), wireMat));
    }
  }
  return group;
}

function createBicycle(x: number, z: number, rotY: number): THREE.Group {
  const bike = new THREE.Group();
  bike.position.set(x, 0, z);
  bike.rotation.y = rotY;
  bike.rotation.z = 0.14;
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.45 });
  for (const wx of [-0.58, 0.58]) {
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 7, 14), darkMat);
    wheel.position.set(wx, 0.38, 0);
    bike.add(wheel);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 0.06), frameMat);
  bar.position.set(0, 0.72, 0);
  bike.add(bar);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.06, 0.14), darkMat);
  seat.position.set(-0.22, 0.96, 0);
  bike.add(seat);
  const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.48), darkMat);
  handlebar.position.set(0.45, 1.02, 0);
  bike.add(handlebar);
  return bike;
}

function createChicken(x: number, z: number, rotY: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.85 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.19, 8, 8), bodyMat);
  body.scale.set(1.2, 0.9, 0.85);
  body.position.y = 0.25;
  g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 7, 7), bodyMat);
  head.position.set(0.18, 0.4, 0);
  g.add(head);
  const comb = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.06, 0.03),
    new THREE.MeshBasicMaterial({ color: 0xdc2626 }),
  );
  comb.position.set(0.2, 0.5, 0);
  g.add(comb);
  return g;
}

/**
 * /instancing + /procedural geometry: Membangun 60–116 penonton memenuhi
 * pinggir lapangan dengan variasi tinggi, kostum, peci/topi/hijab, bangku duduk,
 * serta animasi menoleh ke bola & sorak angkat tangan saat gol!
 */
function buildInstancedSpectators(params: {
  halfW: number;
  halfD: number;
  farRailZ: number;
  isStandardQuality: boolean;
}) {
  const { halfW, halfD, farRailZ, isStandardQuality } = params;
  const group = new THREE.Group();
  const members: CrowdMember[] = [];

  const shirtPalette = [
    0xdc2626, 0x2563eb, 0xf97316, 0xeab308, 0x10b981, 0xa855f7,
    0xf8fafc, 0xec4899, 0x0f766e, 0x475569, 0xbe123c, 0x84cc16,
  ];
  const pantsPalette = [0x1e293b, 0x334155, 0x1d4ed8, 0x422006, 0x3f3f46];
  const skinPalette = [0xc9966f, 0xb58058, 0xd8a982, 0x9c6b49, 0xe0b48d];
  const hatPalette = [0x18181b, 0xd97706, 0x1e3a8a, 0xbe123c, 0xf8fafc, 0x065f46];
  const headgearTypes: Array<'hair' | 'peci' | 'cap' | 'hijab'> = [
    'hair', 'hair', 'hijab', 'cap', 'peci', 'hair',
  ];

  const pushPerson = (x: number, z: number, yaw: number, seated: boolean, idx: number) => {
    const isKid = idx % 7 === 2 && !seated;
    members.push({
      x,
      y: 0,
      z,
      baseYaw: yaw,
      scale: isKid ? 0.68 + (idx % 3) * 0.04 : 0.9 + ((idx * 17) % 10) * 0.022,
      seated,
      phase: idx * 0.77,
      cheerBias: (idx % 5) * 0.14,
      headgear: headgearTypes[idx % headgearTypes.length],
      shirtHex: shirtPalette[(idx * 3) % shirtPalette.length],
      pantsHex: pantsPalette[(idx * 2) % pantsPalette.length],
      skinHex: skinPalette[idx % skinPalette.length],
      hatHex: hatPalette[(idx * 5) % hatPalette.length],
    });
  };

  let seq = 0;
  // Bangku bambu panjang di sisi jauh kiri & kanan untuk penonton baris depan duduk
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x7c5838, roughness: 0.92 });
  for (const bx of [-12.5, 12.5]) {
    if (Math.abs(bx) > halfW - 1) continue;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.12, 0.56), benchMat);
    seat.position.set(bx, 0.44, farRailZ - 0.85);
    seat.castShadow = isStandardQuality;
    seat.receiveShadow = true;
    group.add(seat);
    for (const lx of [-4.8, 0, 4.8]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.45), benchMat);
      leg.position.set(bx + lx, 0.22, farRailZ - 0.85);
      group.add(leg);
    }
  }

  // Baris 1–3 sisi jauh (-z): padat meriah sepanjang pagar!
  const farSpan = halfW * 2 + 6;
  const row1Count = isStandardQuality ? 36 : 20;
  for (let i = 0; i < row1Count; i += 1) {
    const px = -halfW - 3 + (i / Math.max(1, row1Count - 1)) * farSpan + Math.sin(i * 1.9) * 0.25;
    if (Math.abs(px) < 2.2) continue; // Area antre tepat di depan Warung Mabar
    const onBench = Math.abs(px + 12.5) < 5.3 || Math.abs(px - 12.5) < 5.3;
    const pz = farRailZ - (onBench ? 0.9 : 0.65) + Math.sin(i * 2.7) * 0.15;
    pushPerson(px, pz, 0, onBench, seq++);
  }

  const row2Count = isStandardQuality ? 30 : 14;
  for (let i = 0; i < row2Count; i += 1) {
    const px = -halfW - 2 + (i / Math.max(1, row2Count - 1)) * (farSpan - 2) + Math.cos(i * 2.1) * 0.3;
    if (Math.abs(px) < 3.4) continue;
    const pz = farRailZ - 1.95 - (i % 2) * 0.35;
    pushPerson(px, pz, 0, false, seq++);
  }

  // Baris 3 ekstra di belakang pagar jauh (sisi kiri & kanan warung)
  if (isStandardQuality) {
    for (let i = 0; i < 16; i += 1) {
      const px = i < 8 ? -halfW + 1 + i * 2.0 : 5.5 + (i - 8) * 2.0;
      if (Math.abs(px) > halfW + 1) continue;
      pushPerson(px, farRailZ - 2.95 - (i % 2) * 0.3, 0, false, seq++);
    }
  }

  // Penonton pinggir belakang-kiri (-x) & belakang-kanan (+x) dekat gawang
  const sideStep = isStandardQuality ? 2.1 : 3.6;
  for (const side of [-1, 1]) {
    const sxBase = side * (halfW + 4.4);
    for (let z = -halfD - 1.5; z <= halfD * 0.72; z += sideStep) {
      // Jarak aman tepat di belakang garis gawang supaya net terlihat utuh
      const backPush = Math.abs(z) < 4.5 ? 1.55 : 0;
      const sx = sxBase + side * (backPush + Math.abs(Math.sin(z)) * 0.45);
      pushPerson(sx, z, side === -1 ? Math.PI / 2 : -Math.PI / 2, false, seq++);
      if (isStandardQuality && Math.abs(z) > 4.5) {
        pushPerson(sx + side * 1.1, z + 0.55, side === -1 ? Math.PI / 2 : -Math.PI / 2, false, seq++);
      }
    }
  }

  // Penonton di sudut luar depan (+z) — jauh dari tengah agar kamera bebas!
  for (const side of [-1, 1]) {
    const countCorner = isStandardQuality ? 4 : 2;
    for (let c = 0; c < countCorner; c += 1) {
      const px = side * (halfW - 1.5 - c * 1.65);
      const pz = halfD + 2.8 + (c % 2) * 0.65;
      pushPerson(px, pz, side === -1 ? Math.PI * 0.85 : -Math.PI * 0.85, false, seq++);
    }
  }

  const total = members.length;

  // Geometri InstancedMesh (semua pivot diatur cerdas agar animasi 1-pass ultra ringan!)
  const legGeo = new THREE.CapsuleGeometry(0.088, 0.48, 4, 7);
  legGeo.translate(0, 0.34, 0);

  const torsoGeo = new THREE.CapsuleGeometry(0.205, 0.38, 4, 8);
  torsoGeo.scale(1.08, 1, 0.76);

  const headGeo = new THREE.SphereGeometry(0.185, 10, 8);
  headGeo.scale(0.95, 1.05, 0.96);

  const hairGeo = new THREE.SphereGeometry(0.195, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.62);

  const peciGeo = new THREE.CylinderGeometry(0.165, 0.175, 0.15, 10);
  const capGeo = new THREE.SphereGeometry(0.192, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const hijabGeo = new THREE.SphereGeometry(0.235, 10, 8);
  hijabGeo.scale(1, 1.18, 1.02);

  // Pivot lengan tepat di bahu (y=0 pada geometri lokal -> menggantung ke bawah -Y)
  const armGeo = new THREE.CapsuleGeometry(0.068, 0.36, 4, 6);
  armGeo.translate(0, -0.21, 0);

  const clothMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72 });

  const legL = new THREE.InstancedMesh(legGeo, clothMat, total);
  const legR = new THREE.InstancedMesh(legGeo, clothMat, total);
  const torso = new THREE.InstancedMesh(torsoGeo, clothMat, total);
  const head = new THREE.InstancedMesh(headGeo, skinMat, total);
  const armL = new THREE.InstancedMesh(armGeo, skinMat, total);
  const armR = new THREE.InstancedMesh(armGeo, skinMat, total);

  const hairIdx: number[] = [];
  const peciIdx: number[] = [];
  const capIdx: number[] = [];
  const hijabIdx: number[] = [];
  members.forEach((m, i) => {
    if (m.headgear === 'peci') peciIdx.push(i);
    else if (m.headgear === 'cap') capIdx.push(i);
    else if (m.headgear === 'hijab') hijabIdx.push(i);
    else hairIdx.push(i);
  });

  const hairInst = new THREE.InstancedMesh(hairGeo, hatMat, Math.max(1, hairIdx.length));
  const peciInst = new THREE.InstancedMesh(peciGeo, hatMat, Math.max(1, peciIdx.length));
  const capInst = new THREE.InstancedMesh(capGeo, hatMat, Math.max(1, capIdx.length));
  const hijabInst = new THREE.InstancedMesh(hijabGeo, hatMat, Math.max(1, hijabIdx.length));

  torso.castShadow = isStandardQuality;
  torso.receiveShadow = true;
  head.castShadow = isStandardQuality;
  legL.castShadow = isStandardQuality;
  legR.castShadow = isStandardQuality;

  const col = new THREE.Color();
  for (let i = 0; i < total; i += 1) {
    const m = members[i];
    col.setHex(m.pantsHex);
    legL.setColorAt(i, col);
    legR.setColorAt(i, col);
    col.setHex(m.shirtHex);
    torso.setColorAt(i, col);
    col.setHex(m.skinHex);
    head.setColorAt(i, col);
    armL.setColorAt(i, col);
    armR.setColorAt(i, col);
  }
  hairIdx.forEach((mi, k) => hairInst.setColorAt(k, col.setHex(members[mi].headgear === 'hair' ? 0x1c1411 : 0x2f2119)));
  peciIdx.forEach((mi, k) => peciInst.setColorAt(k, col.setHex(members[mi].hatHex === 0xf8fafc ? 0x18181b : 0x1c1917)));
  capIdx.forEach((mi, k) => capInst.setColorAt(k, col.setHex(members[mi].hatHex)));
  hijabIdx.forEach((mi, k) => hijabInst.setColorAt(k, col.setHex(members[mi].shirtHex === 0xf8fafc ? 0x0f766e : members[mi].hatHex)));

  [legL, legR, torso, head, armL, armR, hairInst, peciInst, capInst, hijabInst].forEach((im) => {
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    group.add(im);
  });

  // Reusable Object3D untuk zero-GC update setiap frame
  const dummy = new THREE.Object3D();
  const armDummy = new THREE.Object3D();
  const headDummy = new THREE.Object3D();
  const qYaw = new THREE.Quaternion();
  const vecOffset = new THREE.Vector3();

  const updateCrowd = (elapsed: number, ballX: number, ballZ: number, celebrating: boolean) => {
    let hCount = 0;
    let pCount = 0;
    let cCount = 0;
    let hjCount = 0;

    for (let i = 0; i < total; i += 1) {
      const m = members[i];
      const sc = m.scale;

      // Penonton menoleh perlahan mengikuti arah bola
      const lookYaw = Math.atan2(ballX - m.x, ballZ - m.z);
      let dYaw = lookYaw - m.baseYaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      const yaw = m.baseYaw + Math.max(-0.55, Math.min(0.55, dYaw));
      qYaw.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);

      const bounce = celebrating
        ? Math.abs(Math.sin(elapsed * 9.2 + m.phase)) * (m.seated ? 0.18 : 0.42) * sc
        : Math.max(0, Math.sin(elapsed * 2.1 + m.phase)) * 0.03 * sc;
      const baseH = m.seated ? -0.18 * sc + bounce : bounce;

      // Kaki
      const legPitch = m.seated ? -1.05 : 0;
      for (const side of [-1, 1]) {
        vecOffset.set(side * 0.115 * sc, m.seated ? 0.48 * sc + bounce : baseH, m.seated ? 0.16 * sc : 0).applyQuaternion(qYaw);
        dummy.position.set(m.x + vecOffset.x, vecOffset.y, m.z + vecOffset.z);
        dummy.rotation.set(legPitch, yaw, 0);
        dummy.scale.set(sc, m.seated ? sc * 0.72 : sc, sc);
        dummy.updateMatrix();
        if (side === -1) legL.setMatrixAt(i, dummy.matrix);
        else legR.setMatrixAt(i, dummy.matrix);
      }

      // Badan
      const bodyY = (m.seated ? 0.78 : 0.98) * sc + bounce;
      dummy.position.set(m.x, bodyY, m.z);
      dummy.rotation.set(celebrating ? -0.06 : Math.sin(elapsed * 1.4 + m.phase) * 0.03, yaw, Math.sin(elapsed * 1.7 + m.phase) * 0.035);
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      torso.setMatrixAt(i, dummy.matrix);

      // Kepala & rambut/peci/topi/hijab
      const headY = bodyY + 0.48 * sc;
      headDummy.position.set(m.x, headY, m.z);
      headDummy.rotation.set(Math.sin(elapsed * 2.3 + m.phase) * 0.04, yaw, 0);
      headDummy.scale.setScalar(sc);
      headDummy.updateMatrix();
      head.setMatrixAt(i, headDummy.matrix);

      if (m.headgear === 'peci') {
        headDummy.position.y = headY + 0.17 * sc;
        headDummy.updateMatrix();
        peciInst.setMatrixAt(pCount++, headDummy.matrix);
      } else if (m.headgear === 'cap') {
        headDummy.position.y = headY + 0.04 * sc;
        headDummy.updateMatrix();
        capInst.setMatrixAt(cCount++, headDummy.matrix);
      } else if (m.headgear === 'hijab') {
        headDummy.position.y = headY - 0.03 * sc;
        headDummy.updateMatrix();
        hijabInst.setMatrixAt(hjCount++, headDummy.matrix);
      } else {
        headDummy.position.y = headY + 0.03 * sc;
        headDummy.updateMatrix();
        hairInst.setMatrixAt(hCount++, headDummy.matrix);
      }

      // Lengan (sorak naik saat gol atau sesekali melambai santai)
      const excitement = celebrating
        ? 1
        : Math.sin(elapsed * 0.8 + m.phase * 1.7) > 0.72 + m.cheerBias * 0.2
          ? 0.65
          : 0;
      const wave = Math.sin(elapsed * (celebrating ? 12 : 5.5) + m.phase) * 0.18;

      for (const side of [-1, 1]) {
        vecOffset.set(side * 0.26 * sc, bodyY + 0.24 * sc, 0).applyQuaternion(qYaw);
        armDummy.position.set(m.x + vecOffset.x, vecOffset.y, m.z + vecOffset.z);
        const raiseX = excitement > 0.8 ? -2.65 + wave : excitement > 0.4 ? -2.15 * (side === 1 ? 1 : 0.15) : -0.14;
        const flareZ = side * (celebrating ? 0.34 : 0.1);
        armDummy.rotation.set(raiseX, yaw, flareZ);
        armDummy.scale.setScalar(sc);
        armDummy.updateMatrix();
        if (side === -1) armL.setMatrixAt(i, armDummy.matrix);
        else armR.setMatrixAt(i, armDummy.matrix);
      }
    }

    legL.instanceMatrix.needsUpdate = true;
    legR.instanceMatrix.needsUpdate = true;
    torso.instanceMatrix.needsUpdate = true;
    head.instanceMatrix.needsUpdate = true;
    armL.instanceMatrix.needsUpdate = true;
    armR.instanceMatrix.needsUpdate = true;
    if (hairIdx.length > 0) hairInst.instanceMatrix.needsUpdate = true;
    if (peciIdx.length > 0) peciInst.instanceMatrix.needsUpdate = true;
    if (capIdx.length > 0) capInst.instanceMatrix.needsUpdate = true;
    if (hijabIdx.length > 0) hijabInst.instanceMatrix.needsUpdate = true;
  };

  // Inisialisasi pose awal sebelum frame pertama
  updateCrowd(0, 0, 0, false);

  return { group, updateCrowd };
}

export function buildKampungWorld(config: {
  halfW: number;
  halfD: number;
  kind: ArenaSurfaceKind;
  surfaceTheme?: SurfaceTheme;
  isStandardQuality: boolean;
  adBanner?: AdBannerConfig;
}): KampungWorldResult {
  const {
    halfW,
    halfD,
    kind,
    surfaceTheme = 'tanah-merah',
    isStandardQuality,
    adBanner,
  } = config;
  const group = new THREE.Group();
  const dummy = new THREE.Object3D();

  // Tanah kampung luas + normal map
  const groundSet = createGroundTextureSet(surfaceTheme);
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(240, halfW * 7.8), Math.max(240, halfD * 11)),
    new THREE.MeshStandardMaterial({
      map: groundSet.map,
      normalMap: groundSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.98,
    }),
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.05;
  outerGround.receiveShadow = true;
  group.add(outerGround);

  // Permukaan lapangan utama (Tanah Merah / Rumput + normal map + weathering)
  const pitchSet = createPitchTextureSet(kind, surfaceTheme, halfW, halfD);
  const pitchMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(halfW * 2 + 4.8, halfD * 2 + 4.8),
    new THREE.MeshStandardMaterial({
      map: pitchSet.map,
      normalMap: pitchSet.normalMap,
      normalScale: new THREE.Vector2(
        surfaceTheme === 'tanah-merah' ? 0.95 : 0.65,
        surfaceTheme === 'tanah-merah' ? 0.95 : 0.65,
      ),
      roughnessMap: kind === 'football' ? pitchSet.roughnessMap : undefined,
      roughness: kind === 'court' ? 0.68 : surfaceTheme === 'tanah-merah' ? 0.95 : 0.9,
      metalness: 0.01,
    }),
  );
  pitchMesh.rotation.x = -Math.PI / 2;
  pitchMesh.position.y = 0;
  pitchMesh.receiveShadow = true;
  group.add(pitchMesh);

  // Kerikil halus (/instancing)
  if (kind === 'football' && surfaceTheme === 'tanah-merah') {
    const pebbleCount = isStandardQuality ? 175 : 65;
    const pebbles = new THREE.InstancedMesh(
      new THREE.DodecahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 }),
      pebbleCount,
    );
    const col = new THREE.Color();
    for (let i = 0; i < pebbleCount; i += 1) {
      const sc = 0.5 + Math.random() * 1.15;
      dummy.position.set(
        (Math.random() - 0.5) * (halfW * 2 + 4),
        0.03,
        (Math.random() - 0.5) * (halfD * 2 + 4),
      );
      dummy.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      dummy.scale.set(sc * 1.35, sc * 0.45, sc);
      dummy.updateMatrix();
      pebbles.setMatrixAt(i, dummy.matrix);
      pebbles.setColorAt(i, col.setHex(i % 2 === 0 ? 0x6b472b : 0x8b6844));
    }
    pebbles.instanceMatrix.needsUpdate = true;
    if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
    group.add(pebbles);
  }

  // Sabuk rumput liar tinggi di sepanjang pagar jauh & samping (/instancing)
  const grassTex = createGrassTuftTexture();
  const farLineZ = -halfD - 2.35;
  const tuftCount = isStandardQuality ? 130 : 56;
  const tufts = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.5, 1.12),
    new THREE.MeshStandardMaterial({
      map: grassTex,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.92,
    }),
    tuftCount,
  );
  for (let i = 0; i < tuftCount; i += 1) {
    const onFar = i < tuftCount * 0.72;
    const gx = onFar
      ? -halfW - 4.5 + (i / (tuftCount * 0.72)) * (halfW * 2 + 9)
      : (i % 2 === 0 ? -1 : 1) * (halfW + 2.4 + Math.random() * 1.2);
    const gz = onFar
      ? farLineZ - Math.random() * 2.1
      : -halfD + Math.random() * (halfD * 1.85);
    const sc = 0.72 + Math.random() * 0.68;
    dummy.position.set(gx, 0.42 * sc, gz);
    dummy.rotation.set(0, (Math.random() - 0.5) * 1.1, 0);
    dummy.scale.setScalar(sc);
    dummy.updateMatrix();
    tufts.setMatrixAt(i, dummy.matrix);
  }
  tufts.instanceMatrix.needsUpdate = true;
  group.add(tufts);

  // Perbukitan jauh & lapisan kabut cakrawala (/atmospheric fog layering)
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x3f5830, roughness: 1 });
  for (const [hx, hz, hr, hh] of [
    [-65, -75, 42, 11],
    [-12, -88, 52, 13],
    [45, -78, 46, 12],
    [88, -45, 38, 10],
    [-92, -32, 36, 9],
  ]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(hr, 12, 8), hillMat);
    hill.position.set(hx, -hr * 0.72 + hh * 0.55, hz);
    hill.scale.set(1.4, 0.42, 0.85);
    group.add(hill);
  }

  const hazeMat = new THREE.MeshBasicMaterial({
    map: createHazeBandTexture(surfaceTheme === 'tanah-merah' ? '#f2c88d' : '#f0b17f'),
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  const hazeWall = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(175, halfW * 5.2), Math.max(16, halfW * 0.45)), hazeMat);
  hazeWall.position.set(0, 5.2, -halfD - 18.5);
  group.add(hazeWall);

  // Halo matahari sore hangat
  const sunGroup = new THREE.Group();
  const sunSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: createSunHaloTexture(),
      transparent: true,
      depthWrite: false,
      fog: false,
      opacity: 0.74,
    }),
  );
  sunSprite.scale.set(36, 36, 1);
  sunGroup.position.set(-54, 24, -44);
  sunGroup.add(sunSprite);
  group.add(sunGroup);

  // Gawang / Net
  const netTex = createNetTexture();
  const goalHalfW = kind === 'football' ? 3.66 : 1.5;
  const goalHeight = kind === 'football' ? 2.44 : 2.0;
  const goalDepth = kind === 'football' ? 1.85 : 1.3;
  let netLeft: GoalNetHandle | null = null;
  let netRight: GoalNetHandle | null = null;

  if (kind === 'football' || kind === 'futsal') {
    const leftGoal = createGoalAssembly(-1, halfW - 0.1, goalHalfW, goalHeight, goalDepth, netTex, isStandardQuality);
    const rightGoal = createGoalAssembly(1, halfW - 0.1, goalHalfW, goalHeight, goalDepth, netTex, isStandardQuality);
    group.add(leftGoal.group, rightGoal.group);
    netLeft = leftGoal.handle;
    netRight = rightGoal.handle;
  } else if (kind === 'court') {
    const postMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    for (const pz of [-halfD + 0.5, halfD - 0.5]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.35, 8), postMat);
      p.position.set(0, 1.18, pz);
      group.add(p);
    }
    const netPlane = new THREE.Mesh(
      new THREE.PlaneGeometry((halfD - 0.5) * 2, 1.0),
      new THREE.MeshBasicMaterial({ map: netTex, transparent: true, opacity: 0.8, side: THREE.DoubleSide }),
    );
    netPlane.rotation.y = Math.PI / 2;
    netPlane.position.set(0, 1.85, 0);
    group.add(netPlane);
  }

  // Bendera sudut & bendera Merah-Putih + bunting
  const flags: THREE.Mesh[] = [];
  const buntingFlags: THREE.Mesh[] = [];
  const hangingClothes: THREE.Mesh[] = [];
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0x7c5838, roughness: 0.82 });

  if (kind === 'football' || kind === 'futsal') {
    for (const [cx, cz] of [
      [-halfW, -halfD],
      [halfW, -halfD],
      [-halfW, halfD],
      [halfW, halfD],
    ]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6), flagPoleMat);
      pole.position.set(cx, 0.72, cz);
      group.add(pole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.55, 0.36),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, side: THREE.DoubleSide }),
      );
      flag.position.set(cx + 0.27, 1.25, cz);
      group.add(flag);
      flags.push(flag);
    }
  }

  for (const fx of [-9.5, 11.5]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 5.2, 6), flagPoleMat);
    pole.position.set(fx, 2.6, farLineZ - 2.4);
    group.add(pole);
    const fRed = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.28), new THREE.MeshStandardMaterial({ color: 0xdc2626, side: THREE.DoubleSide }));
    fRed.position.set(fx + 0.46, 4.95, farLineZ - 2.4);
    const fWhite = new THREE.Mesh(new THREE.PlaneGeometry(0.92, 0.28), new THREE.MeshStandardMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
    fWhite.position.set(fx + 0.46, 4.67, farLineZ - 2.4);
    group.add(fRed, fWhite);
    flags.push(fRed, fWhite);
  }

  group.add(
    createBuntingStrand(new THREE.Vector3(-22, 4.8, farLineZ - 2.8), new THREE.Vector3(-2.6, 3.85, farLineZ - 2.4), 0.7, buntingFlags),
    createBuntingStrand(new THREE.Vector3(2.6, 3.85, farLineZ - 2.4), new THREE.Vector3(22, 4.7, farLineZ - 2.8), 0.65, buntingFlags),
  );

  // Pagar bambu rendah + spanduk weathered
  const bambooSet = createBarkTextureSet('bamboo');
  const railMat = new THREE.MeshStandardMaterial({
    map: bambooSet.map,
    normalMap: bambooSet.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.8,
  });
  const farRailZ = -halfD - 3.7;
  const topRail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, halfW * 2 + 10, 7), railMat);
  topRail.rotation.z = Math.PI / 2;
  topRail.position.set(0, 0.96, farRailZ);
  group.add(topRail);

  for (let px = -halfW - 4; px <= halfW + 4; px += 4) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.08, 1.15, 7), railMat);
    post.position.set(px, 0.57, farRailZ);
    post.rotation.z = Math.sin(px) * 0.04;
    group.add(post);
  }

  const adMain = (adBanner?.mainText ?? '').trim() || 'SPACE IKLAN';
  const adSub = (adBanner?.subText ?? '').trim() || 'PASANG IKLAN / LOGO DI ADMIN';
  const adLogo = (adBanner?.logoUrl ?? '').trim() || undefined;
  const adThemes = [
    { bg: '#131a26', ac: '#f97316' },
    { bg: '#0f172a', ac: '#facc15' },
    { bg: '#14532d', ac: '#22c55e' },
  ];
  const adEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.65,
    metalness: 0.35,
  });
  // Pakai 3 tekstur bersama supaya ringan di HP walau papan banyak
  const adFrontMats = adThemes.map(
    (t) =>
      new THREE.MeshStandardMaterial({
        map: createAdBannerTexture({
          mainText: adMain,
          subText: adSub,
          bgColor: t.bg,
          accentColor: t.ac,
          logoUrl: adLogo,
        }),
        roughness: 0.72,
      }),
  );
  const adBoardH = kind === 'football' ? 1.08 : 0.98;
  const adLegGeo = new THREE.BoxGeometry(0.42, adBoardH * 0.58, 0.1);
  const addAdBoard = (
    x: number,
    z: number,
    width: number,
    rotY: number,
    themeIdx: number,
    withLegs: boolean,
  ) => {
    const fMat = adFrontMats[themeIdx % adFrontMats.length];
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(width, adBoardH, 0.14),
      [adEdgeMat, adEdgeMat, adEdgeMat, adEdgeMat, fMat, fMat],
    );
    board.position.set(x, adBoardH / 2 + 0.04, z);
    board.rotation.y = rotY;
    board.castShadow = isStandardQuality;
    board.receiveShadow = true;
    group.add(board);
    if (withLegs) {
      if (Math.abs(Math.sin(rotY)) < 0.5) {
        // Papan memanjang sepanjang sumbu X (sisi utara/selatan)
        const outDir = z < 0 ? -1 : 1;
        for (const frac of [-0.36, 0.36]) {
          const leg = new THREE.Mesh(adLegGeo, adEdgeMat);
          leg.rotation.y = Math.PI / 2;
          leg.position.set(x + width * frac, adBoardH * 0.29, z + outDir * 0.22);
          group.add(leg);
        }
      } else {
        // Papan memanjang sepanjang sumbu Z (samping kiri/kanan gawang)
        const outDir = x < 0 ? -1 : 1;
        for (const frac of [-0.36, 0.36]) {
          const leg = new THREE.Mesh(adLegGeo, adEdgeMat);
          leg.position.set(x + outDir * 0.22, adBoardH * 0.29, z + width * frac);
          group.add(leg);
        }
      }
    }
  };

  // 1) Sepanjang sisi utara / jauh lapangan (-Z, di depan pagar bambu)
  const northGap = 0.55;
  const northSpan = halfW * 2 + 2.6;
  let northCount = Math.max(3, Math.ceil((northSpan + northGap) / 9.4));
  if (northCount % 2 === 0) northCount += 1;
  const northW = (northSpan - (northCount - 1) * northGap) / northCount;
  const northStartX = -northSpan / 2 + northW / 2;
  for (let i = 0; i < northCount; i += 1) {
    const bx = northStartX + i * (northW + northGap);
    addAdBoard(bx, farRailZ + 0.14, northW, 0, i, false);
  }

  // 2) Samping kiri & kanan kedua gawang (luar garis gawang, depan penonton)
  if (kind === 'football' || kind === 'futsal') {
    const sideBoardX = halfW + 2.35;
    const clearFromPost = goalHalfW + 1.4;
    const sideEdgeMargin = 0.55;
    const sideSpan = halfD - sideEdgeMargin - clearFromPost;
    if (sideSpan >= 2.6) {
      const sideGap = 0.55;
      const sideCount = Math.max(1, Math.ceil((sideSpan + sideGap) / 9.75));
      const sideW = (sideSpan - (sideCount - 1) * sideGap) / sideCount;
      let colorIdx = 0;
      for (const side of [-1, 1]) {
        const bx = side * sideBoardX;
        const rotY = side === -1 ? Math.PI / 2 : -Math.PI / 2;
        for (const zSign of [-1, 1]) {
          for (let i = 0; i < sideCount; i += 1) {
            const distFromGoal = clearFromPost + sideW / 2 + i * (sideW + sideGap);
            addAdBoard(bx, zSign * distFromGoal, sideW, rotY, colorIdx++, true);
          }
        }
      }
    }
  }


  // 3) Sepanjang sisi selatan lapangan (+Z, sejajar dengan jarak papan samping gawang)
  if (kind === 'football' || kind === 'futsal') {
    const southBoardZ = halfD + 2.35;
    const southGap = 0.55;
    const southSpan = halfW * 2 + 2.6;
    let southCount = Math.max(3, Math.ceil((southSpan + southGap) / 9.4));
    if (southCount % 2 === 0) southCount += 1;
    const southW = (southSpan - (southCount - 1) * southGap) / southCount;
    const southStartX = -southSpan / 2 + southW / 2;
    for (let i = 0; i < southCount; i += 1) {
      const bx = southStartX + i * (southW + southGap);
      addAdBoard(bx, southBoardZ, southW, Math.PI, i, true);
    }
  }
  // Penonton Realistik Memenuhi Pinggir Lapangan (/instancing)
  const crowd = buildInstancedSpectators({
    halfW,
    halfD,
    farRailZ,
    isStandardQuality,
  });
  group.add(crowd.group);

  // Warung Mabar + Rumah Kampung + Detail (/weathering + /normal mapping)
  const zincSet = createZincRoofTextureSet();
  const roofSet = createRoofTileTextureSet();
  group.add(createWarungStall(0, -halfD - 5.9, zincSet, isStandardQuality));

  group.add(
    createKampungHouse(-20.5 * Math.max(1, halfW / 24), -halfD - 11.4, 0.12, 8.6, 6.2, '#e8dcc2', roofSet, isStandardQuality),
    createKampungHouse(-9.6 * Math.max(1, halfW / 24), -halfD - 11.0, -0.04, 8.8, 6.4, '#efe4cb', roofSet, isStandardQuality),
    createKampungHouse(15.5 * Math.max(1, halfW / 24), -halfD - 11.2, -0.06, 8.2, 6.0, '#d8e3e8', roofSet, isStandardQuality),
    createKampungHouse(27.5 * Math.max(1, halfW / 24), -halfD - 10.6, -0.22, 7.6, 5.8, '#e6d8c5', roofSet, isStandardQuality),
    createKampungHouse(-halfW - 14.5, -6, Math.PI / 2 - 0.1, 8.0, 6.0, '#ebe0c9', roofSet, isStandardQuality),
    createKampungHouse(halfW + 14.5, -5, -Math.PI / 2 + 0.12, 8.2, 6.0, '#dde6d4', roofSet, isStandardQuality),
  );

  group.add(createLaundryLine(-10.5, -halfD - 7.1, 5.2, hangingClothes));
  group.add(createUtilityPoleAndWires(halfW, -halfD - 4.7));
  group.add(createBicycle(7.8, -halfD - 5.3, 0.42));

  const chickens: THREE.Group[] = [
    createChicken(-4.2, -halfD - 3.0, 0.6),
    createChicken(-3.4, -halfD - 2.9, -0.9),
  ];
  for (const ch of chickens) group.add(ch);

  // ===== POHON REALISTIS: KELAPA, RINDANG BERCABANG, PISANG & BAMBU =====
  const cocoBarkSet = createBarkTextureSet('coconut');
  const cocoBarkMat = new THREE.MeshStandardMaterial({
    map: cocoBarkSet.map,
    normalMap: cocoBarkSet.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughness: 0.94,
  });

  const frondGeo = createArchedFrondGeometry(4.45, 1.75);
  const frondTex = createPalmFrondTexture();
  const frondMat = new THREE.MeshStandardMaterial({
    map: frondTex,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.78,
  });
  const dryFrondMat = new THREE.MeshStandardMaterial({
    map: frondTex,
    color: 0xa17c42,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.92,
  });

  const palmCrowns: THREE.Group[] = [];
  for (const [px, pz, ph, lean, rot] of [
    [-21, -halfD - 8.2, 13.8, 0.42, 0.55],
    [-12.5, -halfD - 9.0, 14.5, 0.34, 1.9],
    [13.5, -halfD - 9.2, 13.2, 0.44, 2.8],
    [halfW + 7.5, -halfD - 7.5, 14.2, 0.38, 3.6],
    [-halfW - 10, 4.5, 12.6, 0.4, 1.1],
    [halfW + 10.5, 4.0, 13.4, 0.42, 2.4],
  ]) {
    group.add(
      createCoconutTreeRealistic(
        px, pz, ph, lean, rot,
        cocoBarkMat, frondGeo, frondMat, dryFrondMat,
        isStandardQuality, palmCrowns,
      ),
    );
  }

  // Pohon rindang tropis bercabang organik + tajuk InstancedMesh daun alpha-cutout
  const shadeBarkSet = createBarkTextureSet('shade');
  const shadeBarkMat = new THREE.MeshStandardMaterial({
    map: shadeBarkSet.map,
    normalMap: shadeBarkSet.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.96,
  });

  const canopyAnchors: Array<{ pos: THREE.Vector3; radius: number }> = [];
  group.add(
    createShadeTreeBranching(7.2 * Math.max(1, halfW / 24), -halfD - 8.2, 1.18, shadeBarkMat, isStandardQuality, canopyAnchors),
    createShadeTreeBranching(-halfW - 9.2, -halfD - 5.8, 1.12, shadeBarkMat, isStandardQuality, canopyAnchors),
    createShadeTreeBranching(halfW + 9.2, -halfD - 5.2, 1.16, shadeBarkMat, isStandardQuality, canopyAnchors),
    createShadeTreeBranching(-26.5 * Math.max(1, halfW / 24), -halfD - 9.5, 1.05, shadeBarkMat, isStandardQuality, canopyAnchors),
  );

  // Semua lembar daun alpha-cutout dari seluruh pohon rindang dalam 1 InstancedMesh (/instancing!)
  const cardsPerAnchor = isStandardQuality ? 10 : 6;
  const totalCanopyCards = canopyAnchors.length * cardsPerAnchor;
  const canopyLeafMat = new THREE.MeshStandardMaterial({
    map: createTreeCanopyClusterTexture(),
    color: 0xffffff,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.82,
  });
  const canopyInst = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(3.1, 2.95),
    canopyLeafMat,
    totalCanopyCards,
  );
  canopyInst.castShadow = isStandardQuality;
  canopyInst.receiveShadow = true;

  const leafCol = new THREE.Color();
  let cIdx = 0;
  for (const anchor of canopyAnchors) {
    for (let k = 0; k < cardsPerAnchor; k += 1) {
      const theta = (k / cardsPerAnchor) * Math.PI * 2 + Math.random() * 0.5;
      const elev = (Math.random() - 0.35) * 1.1;
      const dist = (0.35 + Math.random() * 0.65) * anchor.radius * 0.72;
      const ly = anchor.pos.y + elev * anchor.radius * 0.45;
      dummy.position.set(
        anchor.pos.x + Math.cos(theta) * dist,
        ly,
        anchor.pos.z + Math.sin(theta) * dist,
      );
      dummy.rotation.set(
        (Math.random() - 0.5) * 1.1,
        Math.random() * Math.PI * 2,
        (Math.random() - 0.5) * 0.9,
      );
      const sc = 0.75 + Math.random() * 0.6;
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      canopyInst.setMatrixAt(cIdx, dummy.matrix);

      // Daun bawah lebih teduh, daun atas tersinari emas matahari sore
      const sunFactor = Math.max(0, Math.min(1, (ly - 4.0) / 5.5));
      leafCol.setRGB(
        0.72 + sunFactor * 0.36,
        0.84 + sunFactor * 0.22,
        0.65 + sunFactor * 0.18,
      );
      canopyInst.setColorAt(cIdx, leafCol);
      cIdx += 1;
    }
  }
  canopyInst.instanceMatrix.needsUpdate = true;
  if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
  group.add(canopyInst);

  // Pohon pisang khas kampung dekat rumah & belakang warung
  const bananaLeafMat = new THREE.MeshStandardMaterial({
    map: createBananaLeafTexture(),
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.72,
  });
  group.add(
    createBananaTree(-4.8, -halfD - 7.8, 1.05, 0.4, bananaLeafMat, isStandardQuality),
    createBananaTree(-6.2, -halfD - 8.2, 0.85, 2.2, bananaLeafMat, isStandardQuality),
    createBananaTree(4.8, -halfD - 7.6, 0.95, 1.1, bananaLeafMat, isStandardQuality),
    createBananaTree(halfW + 8.0, -halfD - 1.5, 1.0, 2.8, bananaLeafMat, isStandardQuality),
  );

  // Rumpun bambu beruas dengan normal map (/instancing)
  const bambooLeafTex = createBambooLeafTexture();
  const stalkData: Array<{ x: number; z: number; h: number; rx: number; rz: number; c: number }> = [];
  const bambooCenters: Array<[number, number]> = [
    [-28, -halfD - 8.4],
    [-16.5, -halfD - 9.2],
    [10.8, -halfD - 9.5],
    [12.8, -halfD - 8.8],
    [22.5, -halfD - 8.8],
    [28.0, -halfD - 7.4],
    [-halfW - 9.2, -4],
    [halfW + 9.2, -4],
  ];
  const stalksPerCluster = isStandardQuality ? 10 : 6;
  for (const [cx, cz] of bambooCenters) {
    for (let s = 0; s < stalksPerCluster; s += 1) {
      stalkData.push({
        x: cx + (Math.random() - 0.5) * 3.8,
        z: cz + (Math.random() - 0.5) * 2.4,
        h: 8.8 + Math.random() * 6.4,
        rx: (Math.random() - 0.5) * 0.14,
        rz: (Math.random() - 0.5) * 0.18,
        c: s % 3 === 0 ? 0xdde8a4 : s % 3 === 1 ? 0xc2d488 : 0xeff2b4,
      });
    }
  }
  const stalkMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.075, 0.115, 1, 7),
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bambooSet.map,
      normalMap: bambooSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.72,
    }),
    stalkData.length,
  );
  const bLeaves = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(3.6, 3.3),
    new THREE.MeshStandardMaterial({
      map: bambooLeafTex,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      roughness: 0.85,
    }),
    stalkData.length * 2,
  );
  stalkMesh.castShadow = isStandardQuality;
  const bCol = new THREE.Color();
  for (let i = 0; i < stalkData.length; i += 1) {
    const st = stalkData[i];
    dummy.position.set(st.x, st.h / 2, st.z);
    dummy.rotation.set(st.rx, Math.random() * Math.PI, st.rz);
    dummy.scale.set(1, st.h, 1);
    dummy.updateMatrix();
    stalkMesh.setMatrixAt(i, dummy.matrix);
    stalkMesh.setColorAt(i, bCol.setHex(st.c));

    for (let k = 0; k < 2; k += 1) {
      const ly = st.h * (k === 0 ? 0.62 : 0.9);
      dummy.position.set(st.x + st.rz * ly * 0.5, ly, st.z + (k === 0 ? 0.4 : -0.4));
      dummy.rotation.set((Math.random() - 0.5) * 0.4, k * 1.4 + Math.random(), 0);
      dummy.scale.setScalar(0.88 + Math.random() * 0.55);
      dummy.updateMatrix();
      bLeaves.setMatrixAt(i * 2 + k, dummy.matrix);
    }
  }
  stalkMesh.instanceMatrix.needsUpdate = true;
  if (stalkMesh.instanceColor) stalkMesh.instanceColor.needsUpdate = true;
  bLeaves.instanceMatrix.needsUpdate = true;
  group.add(stalkMesh, bLeaves);

  // Burung sore
  const birds: THREE.Group[] = [];
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x27272a, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i += 1) {
    const bGroup = new THREE.Group();
    const lw = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.14), birdMat);
    lw.position.x = -0.3;
    lw.rotation.x = Math.PI / 2;
    const rw = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.14), birdMat);
    rw.position.x = 0.3;
    rw.rotation.x = Math.PI / 2;
    bGroup.add(lw, rw);
    bGroup.position.set(-28 + i * 18, 15 + (i % 2) * 3, -24 - i * 4);
    group.add(bGroup);
    birds.push(bGroup);
  }

  // Debu emas melayang halus
  const dustCount = isStandardQuality ? 85 : 32;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i += 1) {
    dustPositions[i * 3] = (Math.random() - 0.5) * (halfW * 2 + 12);
    dustPositions[i * 3 + 1] = 0.4 + Math.random() * 4.8;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * (halfD * 2 + 8);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustPoints = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      color: 0xffdfab,
      size: 0.16,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    }),
  );
  group.add(dustPoints);

  const updateAmbient = (
    elapsed: number,
    dt: number,
    ballX: number,
    ballZ: number,
    isCelebrating: boolean,
  ) => {
    crowd.updateCrowd(elapsed, ballX, ballZ, isCelebrating);

    for (let i = 0; i < palmCrowns.length; i += 1) {
      palmCrowns[i].rotation.z = Math.sin(elapsed * 1.1 + i * 1.3) * 0.032;
      palmCrowns[i].rotation.x = Math.cos(elapsed * 0.85 + i * 0.9) * 0.024;
    }
    for (let i = 0; i < hangingClothes.length; i += 1) {
      hangingClothes[i].rotation.x = Math.sin(elapsed * 2.2 + i * 0.9) * 0.16;
    }
    for (let i = 0; i < buntingFlags.length; i += 1) {
      buntingFlags[i].rotation.x = Math.sin(elapsed * 4.1 + i * 0.45) * 0.18;
    }
    for (let i = 0; i < chickens.length; i += 1) {
      chickens[i].rotation.z = Math.max(0, Math.sin(elapsed * 3.8 + i * 2.1)) * -0.45;
      chickens[i].position.x += Math.sin(elapsed * 0.6 + i) * dt * 0.12;
    }
  };

  return {
    group,
    netLeft,
    netRight,
    flags,
    birds,
    dustPoints,
    sunGroup,
    goalHalfW,
    goalHeight,
    updateAmbient,
  };
}