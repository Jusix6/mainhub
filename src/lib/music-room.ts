/**
 * The 3D listening room on /music (phase D of the turntable plan): the room
 * Blender rendered, in the browser. Everything that stands still carries its
 * light baked into a texture (scripts/turntable/export_web.py), so it looks like
 * the Cycles renders at the cost of one texture lookup. Metal and everything that
 * moves (platter, record, tonearm, the sleeves on the ledge) reflects env.hdr, a
 * 360° picture of the room taken from the turntable.
 *
 * No UI and no audio here: the page tells the room what plays (setRecord,
 * setPlaying), the room only shows it. Loaded with import() so three.js costs
 * nothing until the room is wanted.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import glbUrl from '@/assets/music/room/room.glb?url';
import envUrl from '@/assets/music/room/env.hdr?url';

const BAKES = import.meta.glob('../assets/music/room/bake-*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
/** Radiance was stored divided by this (8 bits, sRGB). */
const BAKE_SCALE = 2;
/** 33⅓ rpm in radians per second. */
const SPIN = ((100 / 3 / 60) * Math.PI * 2) as number;
/** Roughness the exporter could not read (it sits behind node trees in Blender). */
const ROUGHNESS: Record<string, number> = { PlateAlu: 0.38, Walnut: 0.38, WalnutH: 0.38, WalnutV: 0.38, WalnutY: 0.38, OakFloor: 0.42, Soil: 1, Vinyl: 0.3 };
/** How much of the room a baked surface mirrors on top of its baked light. */
const SHEEN: Record<string, number> = { Plaster: 0.25, Ceiling: 0.25, Card: 0.4, Soil: 0, SnakeLeaf: 0.6 };

export interface RoomRecord {
  slug: string;
  /** Cover image URL (square). */
  cover: string;
  /** Track lengths in seconds per side: [side A, side B]. They lay out the grooves. */
  sides: number[][];
}

/** Where the needle should be: a track on a side of a record, and how far into it (0..1). */
export interface Needle {
  slug: string;
  /** 0 = side A, 1 = side B */
  side: number;
  /** Index of the track on that side. */
  track: number;
  frac: number;
}

export interface RoomOptions {
  reducedMotion: boolean;
  /** 0..1 while the model and the light load. */
  onProgress?: (f: number) => void;
  /** Where the needle is (the tonearm follows it while it is over the record). */
  progress?: () => Needle | null;
  /** A sleeve on the ledge was clicked. */
  onPick?: (slug: string) => void;
  /** The record on the platter (or its sleeve) was clicked. */
  onToggle?: () => void;
  /** The vinyl's own sound (music-sfx.ts): the room says when the needle lands, lifts and how fast it runs. */
  sound?: { drop(): void; lift(): void; groove(rate: number): void };
}

/**
 * Every method that moves something returns when the movement is done, so the
 * page can wait for the needle before it starts the sound.
 */
export interface Room {
  /**
   * Puts a record on the platter with `side` up (0 = A, 1 = B): the one there goes
   * back to the ledge first. The same record with the other side: it is turned over.
   */
  select(slug: string | null, side?: number): Promise<void>;
  /** Swings the arm over the groove (where the needle should be) and lowers it. */
  drop(): Promise<void>;
  /** Raises the arm (cue up); it stays over the record. */
  lift(): Promise<void>;
  /** Back to the arm rest. */
  park(): Promise<void>;
  /** Spins the platter up or lets it run down. */
  setPlaying(on: boolean): void;
  /** Jumps to a state without animation (the room came after the music). */
  sync(slug: string | null, side: number, armDown: boolean, playing: boolean): void;
  /** Something the room shows changed (e.g. the position after a seek). */
  nudge(): void;
  dispose(): void;
}

interface Pose {
  p: THREE.Vector3;
  q: THREE.Quaternion;
}

/** Groove radii in metres: lead-in and the end of the music (run-out starts at the label). */
const R_START = 0.146;
const R_END = 0.064;
/** The smooth band between two tracks (metres). */
const GAP = 0.0016;
/** The record's thickness (metres); turned over, it sits this much higher on its own origin. */
const THICK = 0.0021;
/** Heights of the groove surfaces in the record's space: side A on top, side B below. */
const FACE_Y = [0.00182, 0.00028];
/** The cue lever lifts the stylus this much (metres). */
const CUE = 0.012;
const SLEEVE = 0.314;

/** Each track's outer radius and the width its groove takes, for one side. */
function layout(durations: number[]) {
  const d = durations.length ? durations : [1];
  const total = d.reduce((s, x) => s + x, 0) || 1;
  const span = R_START - R_END - GAP * (d.length - 1);
  let r = R_START;
  return d.map((x) => {
    const t = { start: r, width: (span * x) / total };
    r -= t.width + GAP;
    return t;
  });
}

const baseName = (m: THREE.Material) => m.name.replace(/\.\d+$/, '').replace(/^TT_/, '');

function bakeUrl(group: string) {
  return Object.entries(BAKES).find(([k]) => k.endsWith(`/bake-${group}.webp`))?.[1];
}

/** Every material in the file is replaced: the exporter only knows plain factors. */
function material(src: THREE.MeshStandardMaterial, bake: THREE.Texture | undefined): THREE.Material {
  const name = baseName(src);
  const roughness = ROUGHNESS[name] ?? src.roughness;
  if (name === 'AmpDisplay') return new THREE.MeshBasicMaterial({ name, color: new THREE.Color(1, 0.55, 0.15).multiplyScalar(1.8) });
  if (name === 'LampShade') return new THREE.MeshBasicMaterial({ name, color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
  if (src.metalness >= 0.5) {
    return new THREE.MeshStandardMaterial({ name, color: src.color, metalness: src.metalness, roughness });
  }
  if (bake) {
    // the baked picture is the whole diffuse light; the black base only adds reflections
    return new THREE.MeshStandardMaterial({
      name,
      color: 0x000000,
      emissive: 0xffffff,
      emissiveMap: bake,
      emissiveIntensity: BAKE_SCALE,
      roughness,
      metalness: 0,
      envMapIntensity: SHEEN[name] ?? 1,
    });
  }
  if (name === 'Vinyl') return new THREE.MeshPhysicalMaterial({ name, color: src.color, roughness, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  return new THREE.MeshStandardMaterial({ name, color: src.color, roughness, metalness: src.metalness });
}

/**
 * A fabric shade lit from inside: brightest low down near the bulb (and at the
 * bottom rim) and where it faces the viewer, warmer and darker towards the top
 * and the silhouette, where the light crosses more cloth. Vertex colours, worked
 * out once for the camera.
 */
function glowShade(mesh: THREE.Mesh, eye: THREE.Vector3) {
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  mesh.updateWorldMatrix(true, false);
  const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  // matched to the Cycles render (poster.png): peach, bright, a little darker up top
  const warm = new THREE.Color(1, 0.56, 0.4);
  const light = new THREE.Color(1, 0.74, 0.6);
  const c = new THREE.Color();
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const h = (p.y - min.y) / (max.y - min.y || 1);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
    p.applyMatrix4(mesh.matrixWorld);
    const facing = Math.abs(n.dot(eye.clone().sub(p).normalize()));
    c.copy(warm).lerp(light, facing ** 0.8 * (1 - 0.4 * h));
    c.multiplyScalar((0.72 + 0.28 * facing) * (1.08 - 0.3 * h ** 1.3) * (h < 0.04 ? 1.15 : 1));
    c.toArray(out, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(out, 3));
}

function loadTexture(loader: THREE.TextureLoader, url: string, maxAniso: number) {
  return new Promise<THREE.Texture>((resolve, reject) =>
    loader.load(
      url,
      (t) => {
        t.flipY = false; // glTF UVs
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = maxAniso;
        resolve(t);
      },
      undefined,
      reject,
    ),
  );
}

interface View {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  /** Horizontal field of view (radians) the shot was framed for, and its aspect. */
  hfov: number;
  aspect: number;
}

export async function startRoom(canvas: HTMLCanvasElement, records: RoomRecord[], opts: RoomOptions): Promise<Room> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  // Blender rendered with AgX "Medium High Contrast"; three has plain AgX, the
  // missing contrast comes from a CSS filter on the canvas (see music.astro)
  renderer.toneMappingExposure = 0.9;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // ---- load: model + light (progress by bytes), then the textures ----------
  const done = { glb: 0, env: 0 };
  const report = () => opts.onProgress?.(Math.min(1, done.glb * 0.6 + done.env * 0.3));
  const progress = (k: keyof typeof done) => (e: ProgressEvent) => {
    if (e.lengthComputable) done[k] = e.loaded / e.total;
    report();
  };
  const [gltf, envTex] = await Promise.all([
    new GLTFLoader().loadAsync(glbUrl, progress('glb')) as Promise<GLTF>,
    new HDRLoader().loadAsync(envUrl, progress('env')),
  ]);
  const texLoader = new THREE.TextureLoader();
  const groups = ['floor', 'walls', 'sideboard', 'records', 'speakers', 'amp', 'ledge', 'decor', 'deck'];
  const bakes = new Map<string, THREE.Texture>();
  await Promise.all(
    groups.map(async (g) => {
      const url = bakeUrl(g);
      if (url) bakes.set(g, await loadTexture(texLoader, url, maxAniso));
    }),
  );
  opts.onProgress?.(0.95);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0c0b);
  const pmrem = new THREE.PMREMGenerator(renderer);
  envTex.mapping = THREE.EquirectangularReflectionMapping;
  const envRT = pmrem.fromEquirectangular(envTex);
  scene.environment = envRT.texture;
  envTex.dispose();
  pmrem.dispose();

  const root = gltf.scene;
  scene.add(root);

  // materials: baked groups by their node name, everything else plain
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    let group: string | undefined;
    for (let p: THREE.Object3D | null = mesh; p; p = p.parent) {
      if (bakes.has(p.name)) {
        group = p.name;
        break;
      }
    }
    const src = mesh.material as THREE.MeshStandardMaterial;
    mesh.material = material(src, group ? bakes.get(group) : undefined);
    src.dispose();
  });

  // ---- covers: the record's label and the sleeves on the ledge -------------
  const covers = new Map<string, Promise<THREE.Texture>>();
  const cover = (slug: string) => {
    const r = records.find((x) => x.slug === slug);
    if (!r) return undefined;
    if (!covers.has(slug)) covers.set(slug, loadTexture(texLoader, r.cover, maxAniso));
    return covers.get(slug);
  };
  // the sleeves on the ledge are slots: the newest record goes left
  const slots = root.children.filter((o) => o.name.startsWith('Sleeve_')).sort((a, b) => a.position.x - b.position.x);
  slots.forEach((slot, i) => {
    const rec = records[i];
    slot.visible = !!rec;
    slot.userData.slug = rec?.slug;
    slot.userData.home = { p: slot.position.clone(), q: slot.quaternion.clone() } satisfies Pose;
    slot.userData.pull = 0;
    if (!rec) return;
    slot.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = mesh.material as THREE.MeshStandardMaterial;
      if (!m.name.startsWith('Cover_')) return;
      m.color.set(0xffffff);
      void cover(rec.slug)?.then((t) => {
        m.map = t;
        m.needsUpdate = true;
        wake();
      });
    });
  });
  const slotOf = (slug: string) => slots.find((s) => s.userData.slug === slug);

  const platter = root.getObjectByName('Platter')!;
  const record = root.getObjectByName('Record')!;
  const tonearm = root.getObjectByName('Tonearm')!;
  const lift = root.getObjectByName('TonearmLift')!;
  const labelMat = (() => {
    let found: THREE.MeshStandardMaterial | undefined;
    record.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.name === 'Label') found = m;
    });
    return found;
  })();
  const platterRest = platter.quaternion.clone();
  const recordRest: Pose = { p: record.position.clone(), q: record.quaternion.clone() };
  const armRest = tonearm.quaternion.clone();
  const liftRest = lift.quaternion.clone();
  record.visible = false;

  // ---- camera: the Blender shots, refit to the canvas ----------------------
  const views: Record<string, View> = {};
  for (const name of ['room', 'setup']) {
    const cam = root.getObjectByName(`RoomCam_${name}`) as THREE.PerspectiveCamera | undefined;
    if (!cam) continue;
    cam.updateWorldMatrix(true, false);
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    cam.matrixWorld.decompose(pos, quat, new THREE.Vector3());
    const aspect = cam.aspect || 1.6;
    views[name] = { pos, quat, aspect, hfov: 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * aspect) };
  }
  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 30);
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).name === 'LampShade' && views.room) glowShade(mesh, views.room.pos);
  });
  let view = views.room;
  const target = new THREE.Vector3();
  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();

  function fit() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    const aspect = w / h;
    view = (aspect < 1.15 ? views.setup : views.room) ?? views.room;
    camera.aspect = aspect;
    // keep the shot's width; a narrower canvas shows more above and below
    const hfov = view.hfov;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / Math.min(aspect, view.aspect)));
    camera.updateProjectionMatrix();
    target.set(0, 0, -2).applyQuaternion(view.quat).add(view.pos);
    wake();
  }

  /** Dev only: a fixed camera for close-ups (window.musicRoom.look). */
  let debugLook: { pos: THREE.Vector3; target: THREE.Vector3; fov: number } | null = null;
  function place() {
    if (debugLook) {
      camera.position.copy(debugLook.pos);
      camera.fov = debugLook.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(debugLook.target);
      return;
    }
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(view.quat);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(view.quat);
    camera.position.copy(view.pos).addScaledVector(right, eased.x * 0.05).addScaledVector(up, eased.y * 0.025);
    camera.lookAt(target);
  }

  // ---- tweens: small, sequential, awaitable ---------------------------------
  interface Tween {
    t0: number;
    dur: number;
    fn: (e: number) => void;
    done: () => void;
  }
  const tweens: Tween[] = [];
  let instant = false;
  let visible = true;
  const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
  let slow = 1; // dev only: slow motion (window.musicRoom.slow)
  function tween(ms: number, fn: (e: number) => void) {
    ms *= slow;
    if (instant || opts.reducedMotion || ms <= 0 || !visible) {
      fn(1);
      wake();
      return Promise.resolve();
    }
    return new Promise<void>((done) => {
      tweens.push({ t0: -1, dur: ms, fn, done });
      wake();
    });
  }
  function finishTweens() {
    for (const t of tweens.splice(0)) {
      t.fn(1);
      t.done();
    }
  }
  const pose = (o: THREE.Object3D): Pose => ({ p: o.position.clone(), q: o.quaternion.clone() });
  function move(o: THREE.Object3D, from: Pose, to: Pose, ms: number, arc = 0) {
    return tween(ms, (e) => {
      o.position.lerpVectors(from.p, to.p, e);
      o.position.y += Math.sin(Math.PI * e) * arc;
      o.quaternion.slerpQuaternions(from.q, to.q, e);
    });
  }

  // ---- where things go ------------------------------------------------------
  const UP = new THREE.Vector3(0, 1, 0);
  const qX90 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
  root.updateMatrixWorld(true);
  const platterAt = platter.getWorldPosition(new THREE.Vector3());
  const deckAt = root.getObjectByName('Turntable')!.getWorldPosition(new THREE.Vector3());
  /** Held up in front of the turntable, facing the camera. */
  function holdPose(): Pose {
    const p = new THREE.Vector3(platterAt.x, platterAt.y + 0.3, platterAt.z + 0.1);
    const yaw = Math.atan2(camera.position.x - p.x, camera.position.z - p.z);
    return { p, q: new THREE.Quaternion().setFromAxisAngle(UP, yaw) };
  }
  /** The empty sleeve while its record plays: against the wall behind the turntable. */
  const npPose: Pose | undefined = (() => {
    const s = slots[0];
    if (!s) return undefined;
    const home = s.userData.home as Pose;
    const bottomY = home.p.y - new THREE.Vector3(0, SLEEVE / 2, 0).applyQuaternion(home.q).y;
    return { p: new THREE.Vector3(deckAt.x - 0.06, home.p.y - (bottomY - deckAt.y), home.p.z), q: home.q.clone() };
  })();
  const inSleeve = (s: Pose): Pose => ({ p: s.p.clone(), q: s.q.clone().multiply(qX90) });
  /** Just clear of the sleeve, out of its open (right) side: half the sleeve plus the record's radius. */
  const outOf = (s: Pose): Pose => ({
    p: s.p.clone().addScaledVector(new THREE.Vector3(1, 0, 0).applyQuaternion(s.q), SLEEVE / 2 + 0.1524 + 0.012),
    q: s.q.clone().multiply(qX90),
  });
  const qFlip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
  /** On the platter with side A or B up (in the platter's space). */
  const restFor = (side: number): Pose =>
    side ? { p: recordRest.p.clone().add(new THREE.Vector3(0, THICK, 0)), q: recordRest.q.clone().multiply(qFlip) } : recordRest;
  function landPose(side: number): Pose {
    platter.updateMatrixWorld(true);
    const rest = restFor(side);
    const m = new THREE.Matrix4().compose(rest.p, rest.q, new THREE.Vector3(1, 1, 1)).premultiply(platter.matrixWorld);
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    m.decompose(p, q, new THREE.Vector3());
    return { p, q };
  }
  const lifted = (x: Pose, h: number): Pose => ({ p: x.p.clone().add(new THREE.Vector3(0, h, 0)), q: x.q.clone() });

  // ---- the record: from the ledge to the platter and back -------------------
  let onPlatter: string | null = null;
  let onSide = 0;
  const sidesOf = (slug: string | null) => records.find((r) => r.slug === slug)?.sides ?? [];

  /** The label of one side: the cover, with the side and the speed printed on it. */
  const labels = new Map<string, Promise<THREE.Texture | undefined>>();
  function labelTex(slug: string, side: number) {
    const key = `${slug}/${side}`;
    if (!labels.has(key)) {
      labels.set(
        key,
        (cover(slug) ?? Promise.resolve(undefined)).then((t) => {
          const img = t?.image as CanvasImageSource | undefined;
          if (!img) return t;
          const c = document.createElement('canvas');
          c.width = c.height = 512;
          const g = c.getContext('2d')!;
          g.drawImage(img, 0, 0, 512, 512);
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.shadowColor = 'rgba(0, 0, 0, 0.7)';
          g.shadowBlur = 8;
          g.fillStyle = 'rgba(255, 255, 255, 0.92)';
          g.font = '600 34px system-ui, sans-serif';
          g.fillText(`SIDE ${'AB'[side]}`, 256, 432);
          g.font = '500 22px system-ui, sans-serif';
          g.fillText('33⅓ RPM', 256, 86);
          const tex = new THREE.CanvasTexture(c);
          tex.flipY = false; // like the glTF textures
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = maxAniso;
          return tex;
        }),
      );
    }
    return labels.get(key)!;
  }
  const showLabel = (tex: THREE.Texture | undefined) => {
    if (!labelMat || !tex) return;
    labelMat.map = tex;
    labelMat.color.set(0xffffff);
    labelMat.needsUpdate = true;
  };
  const label = (slug: string, side: number) => labelTex(slug, side).then(showLabel);

  // The bands between the tracks: no groove there, so they shine like a mirror.
  // Side A's on the top face, side B's on the bottom one; lead-in and run-out too.
  const bandMat = new THREE.MeshPhysicalMaterial({
    name: 'VinylBand',
    color: 0x0b0b0c,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });
  const bands = new THREE.Group();
  bands.name = 'Bands';
  record.add(bands);

  // Sliding out of (or into) its sleeve, the part of the record still inside is
  // cut away at the sleeve's open side. The plane is always set (far away when
  // not needed), so no shader has to be rebuilt in the middle of a move.
  renderer.localClippingEnabled = true;
  const sleeveCut = new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e4);
  const recordMats = new Set<THREE.Material>([bandMat]);
  record.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const x of [m].flat()) recordMats.add(x);
  });
  for (const m of recordMats) m.clippingPlanes = [sleeveCut];
  /** Cut at the open side of a sleeve held at `s`, or (null) nowhere. */
  function cutAt(s: Pose | null) {
    if (!s) return void sleeveCut.set(new THREE.Vector3(1, 0, 0), 1e4);
    const n = new THREE.Vector3(1, 0, 0).applyQuaternion(s.q);
    sleeveCut.setFromNormalAndCoplanarPoint(n, s.p.clone().addScaledVector(n, SLEEVE / 2 - 0.001));
  }
  function grooveBands(slug: string) {
    for (const m of bands.children.splice(0)) (m as THREE.Mesh).geometry.dispose();
    const sides = sidesOf(slug);
    FACE_Y.forEach((y, side) => {
      const rings: [number, number][] = [
        [R_START + 0.0006, 0.1475], // lead-in
        [0.0505, R_END - 0.0008], // run-out
      ];
      if (sides[side]?.length) for (const t of layout(sides[side]).slice(1)) rings.push([t.start + 0.0002, t.start + GAP - 0.0002]);
      for (const [a, b] of rings) {
        const g = new THREE.RingGeometry(a, b, 160, 1);
        g.rotateX(side ? Math.PI / 2 : -Math.PI / 2);
        g.translate(0, y, 0);
        const mesh = new THREE.Mesh(g, bandMat);
        mesh.raycast = () => {};
        bands.add(mesh);
      }
    });
  }

  function restOn(side: number) {
    platter.attach(record);
    const rest = restFor(side);
    record.position.copy(rest.p);
    record.quaternion.copy(rest.q);
  }

  async function bring(slug: string, side: number) {
    const s = slotOf(slug);
    const ready = label(slug, side);
    grooveBands(slug);
    onSide = side;
    if (!s || !npPose) {
      await ready;
      restOn(side);
      record.visible = true;
      onPlatter = slug;
      return;
    }
    s.userData.busy = true;
    const hold = holdPose();
    await move(s, pose(s), hold, 850, 0.08);
    await ready;
    root.attach(record);
    cutAt(hold);
    record.visible = true;
    const out = outOf(hold);
    await move(record, inSleeve(hold), out, 600);
    cutAt(null);
    const land = landPose(side);
    await Promise.all([move(record, out, lifted(land, 0.05), 700, 0.04), move(s, hold, npPose, 750, 0.05)]);
    await move(record, lifted(land, 0.05), land, 260);
    restOn(side);
    s.userData.busy = false;
    onPlatter = slug;
  }

  /** With `early`, returns as soon as the sleeve is on its way home (the next one can come meanwhile). */
  async function putBack(early = false) {
    const slug = onPlatter;
    if (!slug) return;
    const s = slotOf(slug);
    onPlatter = null;
    if (!s || !npPose) {
      record.visible = false;
      restOn(0);
      return;
    }
    s.userData.busy = true;
    const hold = holdPose();
    root.updateMatrixWorld(true);
    root.attach(record);
    const land = pose(record);
    await move(record, land, lifted(land, 0.05), 260);
    const out = outOf(hold);
    await Promise.all([move(record, lifted(land, 0.05), out, 700, 0.04), move(s, pose(s), hold, 750, 0.05)]);
    cutAt(hold);
    await move(record, out, inSleeve(hold), 520);
    record.visible = false;
    cutAt(null);
    restOn(0);
    const home = move(s, hold, s.userData.home as Pose, 800, 0.08).then(() => {
      s.userData.busy = false;
    });
    if (early) await Promise.race([home, new Promise((r) => setTimeout(r, 300))]);
    else await home;
  }

  /** Lifts the record, turns it over towards the camera and puts it back down. */
  async function flip(side: number) {
    if (!onPlatter || side === onSide) return;
    const tex = await labelTex(onPlatter, side);
    root.updateMatrixWorld(true);
    root.attach(record);
    const from = pose(record);
    // turning about its middle, the edge swings down by up to the radius: lift it clear first
    const up = lifted(from, 0.09);
    await move(record, from, up, 420);
    const axis = new THREE.Vector3(1, 0, 0); // the camera looks along −z: the face turns towards it
    const turn = new THREE.Quaternion();
    let swapped = false;
    await tween(850, (e) => {
      record.quaternion.copy(turn.setFromAxisAngle(axis, Math.PI * e)).multiply(up.q);
      record.position.copy(up.p);
      record.position.y += Math.sin(Math.PI * e) * 0.09;
      if (!swapped && e >= 0.5) {
        swapped = true; // edge-on: nobody sees the label change
        showLabel(tex);
      }
    });
    onSide = side;
    await move(record, pose(record), landPose(side), 420);
    restOn(side);
  }

  // ---- the tonearm -----------------------------------------------------------
  // measured on the model: yaw rotates about the arm's Y, pitch about the lift's X
  const flat = (v: THREE.Vector3) => new THREE.Vector2(v.x, -v.z);
  const stylus = root.getObjectByName('Stylus')!;
  const pivot2 = flat(tonearm.getWorldPosition(new THREE.Vector3()));
  const spindle2 = flat(root.getObjectByName('Spindle')!.getWorldPosition(new THREE.Vector3()));
  const tip2 = flat(stylus.getWorldPosition(new THREE.Vector3()));
  const armLen = tip2.distanceTo(pivot2);
  const toSpindle = spindle2.clone().sub(pivot2);
  const restAngle = Math.atan2(tip2.y - pivot2.y, tip2.x - pivot2.x);
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  /** The arm yaw that puts the stylus on a groove of radius r. */
  function yawFor(r: number) {
    const d = toSpindle.length();
    const c = THREE.MathUtils.clamp((d * d + armLen * armLen - r * r) / (2 * d * armLen), -1, 1);
    const base = Math.atan2(toSpindle.y, toSpindle.x);
    const options = [base + Math.acos(c), base - Math.acos(c)].map((a) => wrap(a - restAngle));
    return Math.abs(options[0]) < Math.abs(options[1]) ? options[0] : options[1];
  }
  // pitch: how far does the stylus tip move per radian, and how far down is the record?
  const tipY = () => new THREE.Box3().setFromObject(stylus).min.y;
  const y0 = tipY();
  lift.quaternion.copy(liftRest).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.01));
  root.updateMatrixWorld(true);
  const perRad = (tipY() - y0) / 0.01;
  lift.quaternion.copy(liftRest);
  record.visible = true;
  const recordTop = new THREE.Box3().setFromObject(record).max.y;
  record.visible = false;
  root.updateMatrixWorld(true);
  const pitchDown = (recordTop + 0.0002 - y0) / perRad;
  const pitchUp = (recordTop + CUE - y0) / perRad;

  type ArmState = 'rest' | 'moving' | 'up' | 'down';
  let arm: ArmState = 'rest';
  let armYaw = 0;
  let armPitch = 0;
  const qa = new THREE.Quaternion();
  const AY = new THREE.Vector3(0, 1, 0);
  const AX = new THREE.Vector3(1, 0, 0);
  /** Groove radius under the needle, or null while the music is not on the record that lies there. */
  function needleRadius() {
    const n = opts.progress?.();
    if (!n || n.slug !== onPlatter || n.side !== onSide) return null;
    const t = layout(sidesOf(onPlatter)[onSide] ?? [])[n.track];
    return t ? t.start - t.width * THREE.MathUtils.clamp(n.frac, 0, 1) : null;
  }
  /** The arm angle for the needle; without one, `fallback`. */
  const progressYaw = (fallback = armYaw) => {
    const r = needleRadius();
    return r === null ? fallback : yawFor(r);
  };

  async function drop() {
    if (!onPlatter || arm === 'down') return;
    if (arm === 'rest') {
      arm = 'moving';
      await tween(350, (e) => (armPitch = THREE.MathUtils.lerp(0, pitchUp, e)));
      const from = armYaw;
      const to = progressYaw(yawFor(R_START));
      await tween(900, (e) => (armYaw = THREE.MathUtils.lerp(from, to, e)));
    } else if (arm === 'up') {
      // cued to another track: swing over to it before the needle goes down
      arm = 'moving';
      const from = armYaw;
      const to = progressYaw();
      const far = Math.abs(to - from);
      if (far > 0.002) await tween(THREE.MathUtils.clamp(far * 1800, 250, 900), (e) => (armYaw = THREE.MathUtils.lerp(from, to, e)));
    }
    arm = 'moving';
    const from = armPitch;
    await tween(500, (e) => (armPitch = THREE.MathUtils.lerp(from, pitchDown, e)));
    arm = 'down';
    if (!instant) opts.sound?.drop();
  }

  async function raise() {
    if (arm !== 'down') return;
    arm = 'up';
    opts.sound?.groove(0);
    if (!instant) opts.sound?.lift();
    const from = armPitch;
    await tween(320, (e) => (armPitch = THREE.MathUtils.lerp(from, pitchUp, e)));
  }

  async function park() {
    if (arm === 'rest') return;
    await raise();
    arm = 'moving';
    const from = armYaw;
    await tween(750, (e) => (armYaw = THREE.MathUtils.lerp(from, 0, e)));
    const p0 = armPitch;
    await tween(300, (e) => (armPitch = THREE.MathUtils.lerp(p0, 0, e)));
    arm = 'rest';
  }

  // ---- the loop: runs while something moves, sleeps otherwise -------------
  let playing = false;
  let omega = 0;
  let angle = 0;
  let last = 0;
  let running = false;
  let hovered: THREE.Object3D | null = null;
  const spinAxis = new THREE.Vector3(0, 1, 0);
  const spinQ = new THREE.Quaternion();
  const front = new THREE.Vector3();

  function frame(now: number) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    for (const t of [...tweens]) {
      if (t.t0 < 0) t.t0 = now;
      const k = Math.min(1, (now - t.t0) / t.dur);
      t.fn(ease(k));
      if (k >= 1) {
        tweens.splice(tweens.indexOf(t), 1);
        t.done();
      }
    }
    // spin-up takes about a second, the run-down a little longer (direct drive)
    const want = playing && !opts.reducedMotion ? SPIN : 0;
    const k = 1 - Math.exp(-dt * (want > omega ? 3.2 : 2.2));
    omega += (want - omega) * k;
    if (Math.abs(want - omega) < 0.002) omega = want;
    angle = (angle - omega * dt) % (Math.PI * 2); // clockwise from above
    // reduced motion: the platter stands still in the picture, the record still sounds like one
    opts.sound?.groove(arm !== 'down' ? 0 : opts.reducedMotion ? +playing : omega / SPIN);
    platter.quaternion.copy(platterRest).multiply(spinQ.setFromAxisAngle(spinAxis, angle));
    // the arm follows the groove whenever it is over the record
    let armMoving = false;
    if (arm === 'down' || arm === 'up') {
      const target = progressYaw();
      const before = armYaw;
      armYaw += (target - armYaw) * (opts.reducedMotion ? 1 : 1 - Math.exp(-dt * 10));
      if (Math.abs(target - armYaw) < 1e-5) armYaw = target;
      armMoving = armYaw !== before;
    }
    tonearm.quaternion.copy(armRest).multiply(qa.setFromAxisAngle(AY, armYaw));
    lift.quaternion.copy(liftRest).multiply(qa.setFromAxisAngle(AX, armPitch));
    // a sleeve under the mouse slides forward a little
    let pulling = false;
    for (const s of slots) {
      if (s.userData.busy || s.userData.slug === onPlatter) continue;
      const want2 = s === hovered && !opts.reducedMotion ? 1 : 0;
      const pull = s.userData.pull as number;
      const next = Math.abs(want2 - pull) < 0.01 ? want2 : pull + (want2 - pull) * (1 - Math.exp(-dt * 12));
      s.userData.pull = next;
      pulling ||= next !== want2;
      const home = s.userData.home as Pose;
      front.set(0, 0.25, 1).applyQuaternion(home.q).normalize();
      s.position.copy(home.p).addScaledVector(front, next * 0.03);
    }
    if (!opts.reducedMotion) eased.lerp(pointer, 1 - Math.exp(-dt * 4));
    place();
    renderer.render(scene, camera);
    const settled = !tweens.length && omega === 0 && !playing && !armMoving && !pulling && (opts.reducedMotion || eased.distanceTo(pointer) < 0.002);
    if (!visible) finishTweens();
    if (settled || !visible) {
      renderer.setAnimationLoop(null);
      running = false;
      last = 0;
    }
  }

  function wake() {
    if (running || !visible) return;
    running = true;
    renderer.setAnimationLoop(frame);
  }

  // ---- picking: the sleeves, the record ------------------------------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hit(e: { clientX: number; clientY: number }) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    const targets = [...slots.filter((s) => s.visible), platter];
    const [first] = ray.intersectObjects(targets, true);
    if (!first) return null;
    for (let o: THREE.Object3D | null = first.object; o; o = o.parent) if (targets.includes(o)) return o;
    return null;
  }
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    pointer.clampScalar(-1, 1);
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    const h = inside ? hit(e) : null;
    const clickable = h && (h !== platter || onPlatter);
    canvas.style.cursor = clickable ? 'pointer' : '';
    hovered = h && h !== platter ? h : null;
    wake();
  };
  const onClick = (e: MouseEvent) => {
    const h = hit(e);
    if (!h) return;
    if (h === platter) {
      if (onPlatter) opts.onToggle?.();
    } else if (h.userData.slug === onPlatter) opts.onToggle?.();
    else if (h.userData.slug) opts.onPick?.(h.userData.slug as string);
  };
  const onLeave = () => {
    pointer.set(0, 0);
    hovered = null;
    wake();
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  canvas.addEventListener('click', onClick);
  document.documentElement.addEventListener('pointerleave', onLeave);
  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting && !document.hidden;
    if (visible) wake();
  });
  io.observe(canvas);
  const onVisibility = () => {
    visible = !document.hidden;
    if (visible) wake();
    else finishTweens();
  };
  document.addEventListener('visibilitychange', onVisibility);
  const ro = new ResizeObserver(fit);
  ro.observe(canvas);
  fit();
  place();

  // compile every shader and upload every texture before the first visible frame
  if (records[0]) grooveBands(records[0].slug);
  record.visible = true;
  await renderer.compileAsync(scene, camera);
  record.visible = false;
  renderer.render(scene, camera);
  opts.onProgress?.(1);

  if (import.meta.env.DEV) (window as unknown as { musicRoom: unknown }).musicRoom = {
      scene,
      camera,
      yawFor,
      pitchDown,
      pitchUp,
      perRad,
      look(pos?: number[], target?: number[], fov = 30) {
        debugLook = pos && target ? { pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target), fov } : null;
        if (!debugLook) fit();
        wake();
      },
      state: () => ({ arm, armYaw, armPitch, omega, onPlatter, onSide, tweens: tweens.length, running }),
      at: (name: string) => root.getObjectByName(name)?.getWorldPosition(new THREE.Vector3()).toArray(),
      slow: (k: number) => (slow = k),
      /** The record `k` (0..1) of the way out of the first sleeve, held still. */
      slide(k: number | null) {
        const s = slots[0];
        if (k === null || !s) {
          cutAt(null);
          if (s) s.userData.busy = false;
          s?.position.copy((s.userData.home as Pose).p);
          s?.quaternion.copy((s.userData.home as Pose).q);
          record.visible = false;
          return wake();
        }
        const hold = holdPose();
        s.userData.busy = true;
        s.position.copy(hold.p);
        s.quaternion.copy(hold.q);
        root.attach(record);
        const a = inSleeve(hold);
        const b = outOf(hold);
        record.position.lerpVectors(a.p, b.p, k);
        record.quaternion.copy(a.q);
        record.visible = true;
        cutAt(hold);
        wake();
      },
    };

  const api: Room = {
    async select(slug, side = 0) {
      if (slug === onPlatter && (!slug || side === onSide)) return;
      await park();
      if (slug && slug === onPlatter) return flip(side);
      if (onPlatter) await putBack(!!slug);
      if (slug) await bring(slug, side);
    },
    drop,
    lift: raise,
    park,
    setPlaying(on) {
      playing = on;
      // the loop (and with it the crackle's speed) sleeps while the room is out of sight
      if (!visible) opts.sound?.groove(on && arm === 'down' ? 1 : 0);
      wake();
    },
    sync(slug, side, armDown, on) {
      instant = true;
      void (async () => {
        if (slug !== onPlatter) {
          if (onPlatter) await putBack();
          if (slug) await bring(slug, side);
        } else if (slug) await flip(side);
        if (armDown) await drop();
        else await park();
        playing = on;
        instant = false;
        wake();
      })();
    },
    nudge() {
      wake();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      finishTweens();
      window.removeEventListener('pointermove', onPointer);
      canvas.removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      io.disconnect();
      ro.disconnect();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const m = mesh.material as THREE.MeshStandardMaterial;
        m.map?.dispose();
        m.emissiveMap?.dispose();
        m.dispose();
      });
      envRT.dispose();
      renderer.dispose();
    },
  };
  if (import.meta.env.DEV) (window as unknown as { musicRoom: { api?: Room } }).musicRoom.api = api;
  return api;
}
