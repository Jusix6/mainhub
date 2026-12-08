/**
 * The 3D corner on /tv (phase 4 of JXSI TV): the TV and its corner as Blender
 * rendered them, in the browser, the same way as the listening room on /music
 * (music-room.ts). Whatever stands still carries its light baked into a texture
 * (scripts/tv/export_tv_web.py); the glass, the knobs, the power button and the
 * antenna keep their own material and reflect env.hdr.
 *
 * The picture is not drawn in WebGL: the page's own screen element (the YouTube
 * iframe) is laid over the canvas and bent onto the tube with a CSS matrix3d, a
 * projective map from its rectangle to where the four corners of TV_ScreenRect
 * land on the canvas. So the player is a normal iframe, nothing is drawn over it,
 * and it gets clicks as usual.
 *
 * Switched on, the camera moves in front of the set until the picture fills most
 * of the canvas (and the player is big enough for YouTube's 200 px rule); on
 * wide canvases it keeps the control panel in view.
 *
 * Phase 5: the channel knob clicks round to the channel, the volume knob follows
 * the volume, the power button goes in when pressed, and all three can be clicked.
 */
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import glbUrl from '@/assets/tv/room/room.glb?url';
import envUrl from '@/assets/tv/room/env.hdr?url';

const BAKES = import.meta.glob('../assets/tv/room/bake-*.webp', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const GROUPS = ['floor', 'walls', 'bench', 'vcr', 'decor', 'tv'];
/** Radiance was stored divided by this (8 bits, sRGB). */
const BAKE_SCALE = 2;
/** Roughness the exporter could not read (it sits behind node trees in Blender). */
const ROUGHNESS: Record<string, number> = { TV_BenchWalnutH: 0.4, TV_BenchWalnutV: 0.4, TV_WalnutSide: 0.4, TV_WalnutTop: 0.4, OakFloor: 0.42, PanelAlu: 0.32, TV_Grille: 0.5, Brass: 0.3 };
/** Metals that stay metal even where they were baked (their look is the reflection); every other baked metal (the VCR's body, the grille) keeps its bake. */
const METAL = new Set(['Brass', 'Chrome', 'PanelAlu', 'TV_Grille', 'BlackMetal', 'AluPolished', 'AluKnurled', 'BlackKnurled']);
/** How much of the room a baked surface mirrors on top of its baked light. */
const SHEEN: Record<string, number> = { Plaster: 0.25, Rug: 0, SnakeLeaf: 0.6, Soil: 0, TV_Grille: 0.3 };
/** The picture fills this much of the canvas when watching (height, and width on narrow screens). */
const FILL = { h: 0.8, w: 0.92 };
const WATCH_FOV = 28;
const MOVE_MS = 1100;
/** Knob angles in degrees, clockwise from up (as build_tv.py made them). */
const CHANNEL_ANGLES = [-45, 0, 45];
const CHANNEL_REST = -45;
const VOLUME_ANGLES = [-135, 135];
const VOLUME_REST = -60;
/** With the panel in view the picture must still fill this much of the height. */
const PANEL_MIN_FILL = 0.62;

export interface TvRoomOptions {
  /** The page's screen element (holds the player): placed onto the tube every frame. */
  screen: HTMLElement;
  reducedMotion: boolean;
  /** 0..1 while the model and the light load. */
  onProgress?: (f: number) => void;
  /** The set itself was clicked (glass or power button): switch on or off. */
  onPower?: () => void;
  /** The channel knob was clicked: the next channel. */
  onChannel?: () => void;
  /** The volume knob was clicked: left of its middle down (-1), right up (+1). */
  onVolume?: (step: -1 | 1) => void;
}

export interface TvRoom {
  /** On: the camera goes to the screen and the LED lights up. Off: back to the corner. */
  setOn(on: boolean): void;
  /** Turns the channel knob to channel `i` (0-based). */
  setChannel(i: number): void;
  /** Turns the volume knob (0..100). */
  setVolume(v: number): void;
  /** The power button goes in and springs back. */
  press(): void;
  dispose(): void;
}

interface View {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  /** Vertical field of view (degrees). */
  fov: number;
}

const baseName = (m: THREE.Material) => m.name.replace(/\.\d+$/, '').replace(/^TT_/, '');

function bakeUrl(group: string) {
  return Object.entries(BAKES).find(([k]) => k.endsWith(`/bake-${group}.webp`))?.[1];
}

/** Every material in the file is replaced: the exporter only knows plain factors. */
function material(src: THREE.MeshStandardMaterial, bake: THREE.Texture | undefined): THREE.Material {
  const name = baseName(src);
  const roughness = ROUGHNESS[name] ?? src.roughness;
  if (name === 'TV_Glass') {
    // a switched-off tube: dark grey-green glass, a mirror of the room
    return new THREE.MeshPhysicalMaterial({ name, color: 0x0d100f, roughness: 0.16, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.12, envMapIntensity: 1.1 });
  }
  if (name === 'TV_Led') return new THREE.MeshBasicMaterial({ name, color: 0x3a0806 });
  if (name === 'LampShade') return new THREE.MeshBasicMaterial({ name, color: 0xffffff, vertexColors: true, side: THREE.DoubleSide });
  if (src.metalness >= 0.5 && (!bake || METAL.has(name))) return new THREE.MeshStandardMaterial({ name, color: src.color, metalness: src.metalness, roughness });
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
  return new THREE.MeshStandardMaterial({ name, color: src.color, roughness, metalness: src.metalness });
}

/** The floor lamp's fabric shade, lit from inside (as on /music): vertex colours worked out once for the camera. */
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

/**
 * The CSS matrix3d that maps a W × H element (transform-origin 0 0) onto the
 * quad p (top-left, top-right, bottom-right, bottom-left, in pixels): the
 * square-to-quad projective map (Heckbert), scaled to the element.
 */
export function quadMatrix(W: number, H: number, p: [number, number][]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  let a, b, d, e, g, h;
  if (Math.abs(sx) < 1e-9 && Math.abs(sy) < 1e-9) {
    [a, b, d, e, g, h] = [x1 - x0, x2 - x1, y1 - y0, y2 - y1, 0, 0];
  } else {
    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
    a = x1 - x0 + g * x1;
    b = x3 - x0 + h * x3;
    d = y1 - y0 + g * y1;
    e = y3 - y0 + h * y3;
  }
  const m = [a / W, d / W, 0, g / W, b / H, e / H, 0, h / H, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${m.map((v) => +v.toFixed(9)).join(',')})`;
}

export async function startTvRoom(canvas: HTMLCanvasElement, opts: TvRoomOptions): Promise<TvRoom> {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;
  // AgX "Medium High Contrast" in Blender: the missing contrast is a CSS filter on the canvas (tv.astro)
  renderer.toneMappingExposure = 0.9;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  // ---- load: model + light (progress by bytes), then the textures ----------
  const done = { glb: 0, env: 0 };
  const progress = (k: keyof typeof done) => (e: ProgressEvent) => {
    if (e.lengthComputable) done[k] = e.loaded / e.total;
    opts.onProgress?.(Math.min(1, done.glb * 0.6 + done.env * 0.3));
  };
  const [gltf, envTex] = await Promise.all([
    new GLTFLoader().loadAsync(glbUrl, progress('glb')) as Promise<GLTF>,
    new HDRLoader().loadAsync(envUrl, progress('env')),
  ]);
  const texLoader = new THREE.TextureLoader();
  const bakes = new Map<string, THREE.Texture>();
  await Promise.all(
    GROUPS.map(async (g) => {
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
  let led: THREE.MeshBasicMaterial | undefined;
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
    if ((mesh.material as THREE.Material).name === 'TV_Led') led = mesh.material as THREE.MeshBasicMaterial;
    src.dispose();
  });
  root.updateMatrixWorld(true);

  // ---- the picture: TV_ScreenRect (width/height in its extras), facing +z ----
  const rect = root.getObjectByName('TV_ScreenRect')!;
  const rw = Number(rect.userData.width) || 0.42;
  const rh = Number(rect.userData.height) || 0.315;
  const rr = Number(rect.userData.radius) || 0;
  const corners = [
    [-rw / 2, rh / 2],
    [rw / 2, rh / 2],
    [rw / 2, -rh / 2],
    [-rw / 2, -rh / 2],
  ].map(([x, y]) => rect.localToWorld(new THREE.Vector3(x, y, 0)));
  const screenAt = rect.getWorldPosition(new THREE.Vector3());
  const screenNormal = new THREE.Vector3(0, 0, 1).transformDirection(rect.matrixWorld);
  const set = root.getObjectByName('TV')!;
  const power = root.getObjectByName('TV_PowerButton');
  const knobCh = root.getObjectByName('TV_KnobChannel');
  const knobVol = root.getObjectByName('TV_KnobVolume');
  // a knob turns about its axis, the TV's z (towards the viewer): clockwise from the front is −z
  const Z = new THREE.Vector3(0, 0, 1);
  const knobRest = { ch: knobCh?.quaternion.clone(), vol: knobVol?.quaternion.clone() };
  const knob = { ch: 0, chTo: 0, vol: 0, volTo: 0 }; // degrees away from the rest angle
  const powerRest = power?.position.clone();
  const pressDepth = Number(power?.userData.press) || 0.005;
  let pressT0 = -2;
  const qk = new THREE.Quaternion();
  function poseKnobs() {
    if (knobCh && knobRest.ch) knobCh.quaternion.copy(qk.setFromAxisAngle(Z, -THREE.MathUtils.degToRad(knob.ch))).multiply(knobRest.ch);
    if (knobVol && knobRest.vol) knobVol.quaternion.copy(qk.setFromAxisAngle(Z, -THREE.MathUtils.degToRad(knob.vol))).multiply(knobRest.vol);
  }

  // ---- the two views --------------------------------------------------------
  const shot = root.getObjectByName('TVCam_main') as THREE.PerspectiveCamera | undefined;
  const shotPos = new THREE.Vector3();
  const shotQuat = new THREE.Quaternion();
  shot?.matrixWorld.decompose(shotPos, shotQuat, new THREE.Vector3());
  // Blender keeps the horizontal angle; the glb states it for its own 16:9, the poster is 16:10
  const shotHfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(shot?.fov ?? 40) / 2) * (shot?.aspect || 1.6));
  const shotAspect = 1.6;
  const shotVfov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(shotHfov / 2) / shotAspect));
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && (mesh.material as THREE.Material).name === 'LampShade') glowShade(mesh, shotPos);
  });

  const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 30);
  const views: { main: View; watch: View } = { main: { pos: shotPos, quat: shotQuat, fov: shotVfov }, watch: { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: WATCH_FOV } };
  let aspect = 1.6;
  /** The panel's right edge in the picture's own space (x, metres), from the channel knob. */
  const panelRight = knobCh ? rect.worldToLocal(knobCh.getWorldPosition(new THREE.Vector3())).x + 0.055 : 0;
  /** The element's own size: the picture's size on the canvas while watching (the iframe renders at that size). */
  let elW = 640;
  let elH = 480;

  function fitViews() {
    // the corner: like the poster (object-fit: cover): the shot's width on wide canvases, its height on narrow ones
    views.main.fov = aspect >= shotAspect ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(shotHfov / 2) / aspect)) : shotVfov;
    // watching: straight in front of the picture, as close as the canvas allows
    const t = Math.tan(THREE.MathUtils.degToRad(WATCH_FOV) / 2);
    let dist = Math.max(rh / FILL.h / (2 * t), rw / FILL.w / (2 * t * aspect));
    let centre = screenAt.clone();
    // on a wide canvas: the picture and the panel beside it, if the picture stays big
    if (panelRight > 0) {
      const left = -rw / 2 - 0.03;
      const right = panelRight + 0.03;
      const d = Math.max((rh + 0.06) / (2 * t), (right - left) / (2 * t * aspect));
      if (rh / (2 * t * d) >= PANEL_MIN_FILL) {
        dist = d;
        centre = rect.localToWorld(new THREE.Vector3((left + right) / 2, 0, 0));
      }
    }
    views.watch.pos.copy(centre).addScaledVector(screenNormal, dist);
    const m = new THREE.Matrix4().lookAt(views.watch.pos, centre, new THREE.Vector3(0, 1, 0));
    views.watch.quat.setFromRotationMatrix(m);
    const ch = canvas.clientHeight;
    elH = Math.round((rh / (2 * t * dist)) * ch);
    elW = Math.round((elH * rw) / rh);
  }

  // ---- the camera: between the views, plus a little parallax in the corner --
  let from: View = views.main;
  let to: View = views.main;
  let moveT0 = -1;
  let moveK = 1;
  let on = false;
  const pointer = new THREE.Vector2();
  const eased = new THREE.Vector2();
  const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);

  function place() {
    const e = ease(moveK);
    camera.position.lerpVectors(from.pos, to.pos, e);
    camera.quaternion.slerpQuaternions(from.quat, to.quat, e);
    camera.fov = THREE.MathUtils.lerp(from.fov, to.fov, e);
    // parallax only in the corner: the picture holds still while watching
    const sway = 1 - THREE.MathUtils.lerp(from === views.watch ? 1 : 0, to === views.watch ? 1 : 0, e);
    if (sway > 0) {
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(right, eased.x * 0.05 * sway).addScaledVector(up, eased.y * 0.025 * sway);
    }
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  const v = new THREE.Vector3();
  let lastTransform = '';
  function placeScreen() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const pts = corners.map((c) => {
      v.copy(c).project(camera);
      return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h] as [number, number];
    });
    const t = quadMatrix(elW, elH, pts);
    if (t === lastTransform) return;
    lastTransform = t;
    const s = opts.screen.style;
    s.width = `${elW}px`;
    s.height = `${elH}px`;
    s.borderRadius = `${((rr / rw) * elW).toFixed(1)}px`;
    s.transform = t;
  }

  // ---- the loop: runs while something moves ---------------------------------
  let running = false;
  let visible = true;
  let last = 0;
  function frame(now: number) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
    last = now;
    if (moveT0 < 0 && moveK < 1) moveT0 = now;
    if (moveK < 1) moveK = Math.min(1, (now - moveT0) / MOVE_MS);
    if (!opts.reducedMotion) eased.lerp(pointer, 1 - Math.exp(-dt * 4));
    // the knobs follow their targets (a quick snap into the detent)
    const kk = opts.reducedMotion ? 1 : 1 - Math.exp(-dt * 18);
    knob.ch += (knob.chTo - knob.ch) * kk;
    knob.vol += (knob.volTo - knob.vol) * kk;
    if (Math.abs(knob.chTo - knob.ch) < 0.05) knob.ch = knob.chTo;
    if (Math.abs(knob.volTo - knob.vol) < 0.05) knob.vol = knob.volTo;
    poseKnobs();
    // the power button: 70 ms in, 180 ms back out
    const pk = (now - pressT0) / 1000;
    if (power && powerRest) power.position.z = powerRest.z - pressDepth * (pk < 0.07 ? pk / 0.07 : pk < 0.25 ? 1 - (pk - 0.07) / 0.18 : 0);
    const pressing = pk < 0.25;
    place();
    renderer.render(scene, camera);
    placeScreen();
    const knobsStill = knob.ch === knob.chTo && knob.vol === knob.volTo;
    const settled = moveK >= 1 && knobsStill && !pressing && (opts.reducedMotion || to === views.watch || eased.distanceTo(pointer) < 0.002);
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
  function go(view: View) {
    if (view === to && moveK >= 1) return;
    // from wherever the camera is now
    from = { pos: camera.position.clone(), quat: camera.quaternion.clone(), fov: camera.fov };
    to = view;
    moveK = opts.reducedMotion || !visible ? 1 : 0;
    moveT0 = -1;
    wake();
  }

  function fit() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    aspect = w / h;
    fitViews();
    if (moveK >= 1) from = to = on ? views.watch : views.main;
    lastTransform = '';
    place();
    renderer.render(scene, camera);
    placeScreen();
    wake();
  }

  // ---- picking: the set switches on, the power button also off -------------
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function hit(e: { clientX: number; clientY: number }) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    const [first] = ray.intersectObject(set, true);
    if (!first) return null;
    for (let o: THREE.Object3D | null = first.object; o; o = o.parent) {
      if (o === power) return 'power';
      if (o === knobCh) return 'channel';
      if (o === knobVol) {
        // which side of the knob's middle, as seen on the canvas
        const mid = knobVol.getWorldPosition(new THREE.Vector3()).project(camera);
        return ndc.x < mid.x ? 'volume-' : 'volume+';
      }
    }
    return 'set';
  }
  const onPointer = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    const h = inside ? hit(e) : null;
    canvas.style.cursor = h && (h !== 'set' || !on) ? 'pointer' : '';
    if (e.pointerType !== 'mouse') return;
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1)).clampScalar(-1, 1);
    if (!on) wake();
  };
  const onClick = (e: MouseEvent) => {
    const h = hit(e);
    if (h === 'channel') opts.onChannel?.();
    else if (h === 'volume-' || h === 'volume+') opts.onVolume?.(h === 'volume-' ? -1 : 1);
    else if (h === 'power' || (h && !on)) opts.onPower?.();
  };
  const onLeave = () => {
    pointer.set(0, 0);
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
  };
  document.addEventListener('visibilitychange', onVisibility);
  const ro = new ResizeObserver(fit);
  ro.observe(canvas);
  fit();

  // compile every shader and upload every texture before the first visible frame
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);
  opts.onProgress?.(1);

  const api: TvRoom = {
    setOn(value) {
      on = value;
      led?.color.set(on ? 0xff2a14 : 0x3a0806);
      go(on ? views.watch : views.main);
    },
    setChannel(i) {
      const a = CHANNEL_ANGLES[i] ?? CHANNEL_ANGLES[0];
      knob.chTo = a - CHANNEL_REST;
      if (!visible) knob.ch = knob.chTo;
      wake();
    },
    setVolume(v) {
      const k = THREE.MathUtils.clamp(v, 0, 100) / 100;
      knob.volTo = THREE.MathUtils.lerp(VOLUME_ANGLES[0], VOLUME_ANGLES[1], k) - VOLUME_REST;
      if (!visible) knob.vol = knob.volTo;
      wake();
    },
    press() {
      pressT0 = opts.reducedMotion ? -2 : performance.now();
      wake();
    },
    dispose() {
      renderer.setAnimationLoop(null);
      window.removeEventListener('pointermove', onPointer);
      canvas.removeEventListener('click', onClick);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      document.removeEventListener('visibilitychange', onVisibility);
      io.disconnect();
      ro.disconnect();
      for (const k of ['width', 'height', 'borderRadius', 'transform'] as const) opts.screen.style[k] = '';
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const m = mesh.material as THREE.MeshStandardMaterial;
        m.emissiveMap?.dispose();
        m.dispose();
      });
      envRT.dispose();
      renderer.dispose();
    },
  };
  if (import.meta.env.DEV) Object.assign(window, { tvRoom: { scene, camera, views, api, corners, at: (n: string) => root.getObjectByName(n)?.getWorldPosition(new THREE.Vector3()).toArray() } });
  return api;
}
