import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { PRODUCTS, type PickId } from "../data/content";
import { fbm, hash, heightfield, noise2, shared, voxMaterial, type Vox, type VoxMaterial } from "./voxel";
import * as M from "./models";

export type SnowLevel = 0 | 1 | 2;

/* ------------------------------------------------------------------ */
/* Trajectoire de caméra                                               */
/* ------------------------------------------------------------------ */

interface CamKey {
  u: number;
  p: [number, number, number];
  t: [number, number, number];
  /** demi-largeur à garder visible à la distance de la cible */
  hw: number;
  fov?: number;
}

export const STALL_Z = [76, 57, 38, 19, 0];
/** Ordre de visite : gauche, droite, droite, gauche, gauche… */
export const STALL_POS = PRODUCTS.map((_, i) => {
  const row = Math.floor(i / 2);
  const first = row % 2 === 0 ? -1 : 1;
  return { side: i % 2 === 0 ? first : -first, z: STALL_Z[row] };
});

const KEYS: CamKey[] = [
  { u: 0, p: [0, 66, 252], t: [0, 65, 40], hw: 82, fov: 38 },
  { u: 0.55, p: [0, 58, 226], t: [0, 50, 30], hw: 70, fov: 38 },
  { u: 1.05, p: [22, 46, 156], t: [0, 19, 24], hw: 46 },
  { u: 1.8, p: [-18, 34, 134], t: [0, 17, 24], hw: 40 },
];
STALL_POS.forEach((s, i) => {
  for (const [q, dz, dy] of [
    [0.24, 21, 14.5],
    [0.78, 17.5, 13.2],
  ])
    KEYS.push({ u: 2 + (i + q) / 10, p: [-s.side * 8.5, dy, s.z + dz], t: [s.side * 15, 7.8, s.z], hw: 12 });
});
KEYS.push(
  { u: 3.15, p: [0, 17, 40], t: [0, 27, -40], hw: 24 },
  { u: 3.55, p: [-7, 15, 24], t: [3, 13, -16], hw: 19 },
  { u: 3.95, p: [10, 44, 26], t: [2, 30, -44], hw: 28 },
  { u: 4.3, p: [66, 21, 6], t: [38, 16, -54], hw: 26 },
  { u: 4.75, p: [58, 15, -8], t: [37, 14, -54], hw: 21 },
  { u: 5.15, p: [44, 74, 110], t: [10, 46, -120], hw: 70 },
  { u: 5.65, p: [-6, 118, 214], t: [24, 92, -300], hw: 180 },
  { u: 6.15, p: [150, 74, 138], t: [64, 2, 8], hw: 50 },
  { u: 6.95, p: [118, 112, 186], t: [18, 2, 0], hw: 70 },
);

const TIMES: [number, number][] = [
  [0, 6.5],
  [1, 7.25],
  [1.85, 8.05],
  [2.95, 9.8],
  [3.9, 10.6],
  [4.25, 11],
  [4.75, 11.1],
  [5.6, 12.1],
  [6.6, 13],
];

/** Interpolation cubique monotone : fluide, sans dépassement. */
function pchip(xs: number[], ys: number[], x: number): number {
  const n = xs.length;
  if (x <= xs[0]) return ys[0];
  if (x >= xs[n - 1]) return ys[n - 1];
  let i = 0;
  while (i < n - 2 && x > xs[i + 1]) i++;
  const d = (k: number) => (ys[k + 1] - ys[k]) / (xs[k + 1] - xs[k]);
  const slope = (k: number) => {
    if (k <= 0 || k >= n - 1) return 0;
    const a = d(k - 1);
    const b = d(k);
    if (a * b <= 0) return 0;
    const h0 = xs[k] - xs[k - 1];
    const h1 = xs[k + 1] - xs[k];
    const w1 = 2 * h1 + h0;
    const w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const h = xs[i + 1] - xs[i];
  const s = (x - xs[i]) / h;
  const s2 = s * s;
  const s3 = s2 * s;
  return (
    (2 * s3 - 3 * s2 + 1) * ys[i] + (s3 - 2 * s2 + s) * h * slope(i) + (-2 * s3 + 3 * s2) * ys[i + 1] + (s3 - s2) * h * slope(i + 1)
  );
}

const KU = KEYS.map((k) => k.u);
const track = (f: (k: CamKey) => number) => {
  const ys = KEYS.map(f);
  return (u: number) => pchip(KU, ys, u);
};
const TR = {
  px: track((k) => k.p[0]),
  py: track((k) => k.p[1]),
  pz: track((k) => k.p[2]),
  tx: track((k) => k.t[0]),
  ty: track((k) => k.t[1]),
  tz: track((k) => k.t[2]),
  hw: track((k) => k.hw),
  fov: track((k) => k.fov ?? 40),
};
export const timeAt = (u: number) => pchip(TIMES.map((t) => t[0]), TIMES.map((t) => t[1]), u);

/**
 * Détection de qualité, lue tôt : les matériaux sont créés dans les
 * initialiseurs de champs, avant le corps du constructeur.
 * `?qualite=haute` force le mode complet (PBR + post-processing).
 */
function detectQuality() {
  const forceHigh = new URLSearchParams(location.search).get("qualite") === "haute";
  const low = !forceHigh && (matchMedia("(pointer: coarse)").matches || (navigator.hardwareConcurrency ?? 8) <= 4);
  return { low, forceHigh };
}

/* ------------------------------------------------------------------ */
/* Lumières selon l'heure                                              */
/* ------------------------------------------------------------------ */

interface LightKey {
  h: number;
  top: number;
  mid: number;
  low: number;
  fog: number;
  /** Portée du brouillard : plus courte à l'aube / la nuit, plus ouverte le jour */
  fogNear: number;
  fogFar: number;
  sun: number;
  si: number;
  dir: [number, number, number];
  sky: number;
  ground: number;
  hi: number;
  night: number;
}
/**
 * Ambiances revues pour le contraste : hémisphérique abaissée, soleil
 * renforcé — les ombres et les faces non éclairées gagnent en profondeur
 * au lieu d'être lavées (l'ancien `hi` à 2,65 écrasait tout le relief).
 */
const LIGHT: LightKey[] = [
  { h: 6.5, top: 0x071a33, mid: 0x143a63, low: 0x3f6c9c, fog: 0x2b5180, fogNear: 170, fogFar: 1150, sun: 0xa9c4ff, si: 1.15, dir: [-0.55, 0.7, 0.55], sky: 0x6f9be0, ground: 0x2b3a58, hi: 0.95, night: 1 },
  { h: 7.3, top: 0x18365f, mid: 0x4f6ea3, low: 0xc79aa4, fog: 0x7a7fa6, fogNear: 190, fogFar: 1220, sun: 0xffb9a0, si: 0.75, dir: [0.4, 0.3, 1], sky: 0x8fa6dc, ground: 0x4a4a68, hi: 1.45, night: 0.85 },
  { h: 8.05, top: 0x4f7bb8, mid: 0xb9a3c4, low: 0xffc3a0, fog: 0xe3b7ae, fogNear: 220, fogFar: 1320, sun: 0xffb27c, si: 2.9, dir: [0.55, 0.42, 1], sky: 0xc9c3ee, ground: 0xa88a80, hi: 1.95, night: 0.3 },
  { h: 9.3, top: 0x4a93d1, mid: 0x9ccbea, low: 0xffe6d0, fog: 0xdfe0e6, fogNear: 250, fogFar: 1450, sun: 0xffdcae, si: 3.0, dir: [0.25, 0.62, 0.9], sky: 0xcfe4ff, ground: 0xbfab96, hi: 2.1, night: 0.1 },
  { h: 11, top: 0x3b8fd6, mid: 0x86c4ee, low: 0xe2f2fb, fog: 0xd6e8f3, fogNear: 260, fogFar: 1480, sun: 0xfff1d8, si: 3.05, dir: [-0.35, 0.85, 0.75], sky: 0xd6ebff, ground: 0xc4b59e, hi: 2.15, night: 0.05 },
  { h: 13, top: 0x3f97da, mid: 0x93ccf0, low: 0xeaf6fb, fog: 0xdcecf4, fogNear: 260, fogFar: 1480, sun: 0xfff3dc, si: 3.05, dir: [-0.8, 0.8, 0.5], sky: 0xd9edff, ground: 0xc8b89f, hi: 2.15, night: 0.03 },
];

/* ------------------------------------------------------------------ */

interface Walker {
  root: THREE.Group;
  legs: THREE.Mesh[];
  x: number;
  z: number;
  tx: number;
  tz: number;
  speed: number;
  wait: number;
  face: number;
  phase: number;
  from: number;
  ring?: number;
}

interface Hop {
  obj: THREE.Object3D;
  t: number;
  base: number;
}

export interface PinState {
  id: PickId;
  x: number;
  y: number;
  depth: number;
  visible: boolean;
}

export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 1, 2600);
  controls: OrbitControls;

  onPick: (id: PickId) => void = () => {};
  onFrame: (hours: number, u: number) => void = () => {};
  onPins: ((pins: PinState[]) => void) | null = null;

  private canvas: HTMLCanvasElement;
  private raf = 0;
  private frame = 0;
  private last = 0;
  private time = 0;
  private w = 1;
  private h = 1;
  private quality = detectQuality();
  private low = this.quality.low;
  private calm: boolean;
  private forceHigh = this.quality.forceHigh;
  private dpr: number;
  private slow = 0;

  private uGoal = 0;
  private u = 0;
  private lastU = 0;
  private hours = 6.5;
  private manualHours: number | null = null;
  private pos = new THREE.Vector3(0, 66, 252);
  private tgt = new THREE.Vector3(0, 65, 40);
  private hw = 82;
  private fov = 38;
  private shift = new THREE.Vector2();
  private shiftGoal = new THREE.Vector2();
  private pointer = new THREE.Vector2();
  private pointerS = new THREE.Vector2();
  private dragYaw = 0;
  private drag: { x: number; y: number; moved: number; on: boolean } = { x: 0, y: 0, moved: 0, on: false };

  private explore = false;
  private focused = -1;
  private flight: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; k: number; d: number } | null = null;

  private staticMat = voxMaterial("static", !this.low);
  private stallMats: VoxMaterial[] = [];
  private titleMat = voxMaterial("dissolve", !this.low);
  private titleGroup = new THREE.Group();
  private stalls: THREE.Mesh[] = [];
  private sellers: THREE.Mesh[] = [];
  private stallGlow: THREE.Points | null = null;

  private sun = new THREE.DirectionalLight(0xffffff, 1);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  /** Rebond chaud renvoyé par le sol, à l'opposé du soleil (sans ombre) */
  private bounce = new THREE.DirectionalLight(0xffe3c0, 0);
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private buntings: { m: THREE.Mesh; ph: number }[] = [];
  private lamps: THREE.PointLight[] = [];
  /** Lampe d'étal : elle suit le produit présenté */
  private keyLamp = new THREE.PointLight(0xffe2b8, 0, 34, 1.1);
  private fog = new THREE.Fog(0x2b5180, 170, 1150);
  private sky!: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private stars!: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private glowMat!: THREE.ShaderMaterial;
  private snowMat!: THREE.ShaderMaterial;
  private snowMeshes: THREE.Mesh[] = [];
  private fall = 0;
  private windX = 0;
  private wind = 0;
  private gust = 0;
  private density = 0.6;
  private snowLevel: SnowLevel = 1;

  private walkers: Walker[] = [];
  private movers: { obj: THREE.Object3D; v: number }[] = [];
  private sleigh!: THREE.Mesh;
  private hands: THREE.Mesh[] = [];
  private hops: Hop[] = [];
  private proxies: THREE.Mesh[] = [];
  private pickables = new Map<PickId, { obj: THREE.Object3D; anchor: THREE.Vector3; view: THREE.Vector3; look: THREE.Vector3; hw: number }>();
  private steam!: THREE.InstancedMesh;
  private bits!: THREE.InstancedMesh;
  private bitState: { p: THREE.Vector3; v: THREE.Vector3; life: number; s: number }[] = [];
  private bitNext = 0;
  private balls: { m: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; k: number; d: number; id: PickId | null }[] = [];
  private splats: THREE.InstancedMesh | null = null;
  private splatNext = 0;
  private ray = new THREE.Raycaster();
  private dummy = new THREE.Object3D();
  private c1 = new THREE.Color();
  private c2 = new THREE.Color();
  private v1 = new THREE.Vector3();
  private cleanups: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    // ACES remplace Neutral : les hautes lumières de neige roulent en douceur
    // au lieu d'être tronquées, les couleurs gardent leur saturation au soleil.
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.dpr = Math.min(devicePixelRatio || 1, this.low ? 1.4 : 1.75);
    this.renderer.setPixelRatio(this.dpr);

    this.scene.fog = this.fog;
    this.buildSky();
    this.buildLights();
    this.buildGround();
    this.buildTown();
    this.buildMarket();
    this.buildPeople();
    this.buildTraffic();
    this.buildTitle();
    this.buildSnow();
    this.buildParticles();
    this.buildPost();

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enabled = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 22;
    this.controls.maxDistance = 330;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.25;
    this.controls.zoomToCursor = false;
    canvas.style.touchAction = "pan-y";

    this.bind();
    this.resize();
    this.applyLight(this.hours);
  }

  /* ---------------------------------------------------------------- */
  /* Construction                                                      */
  /* ---------------------------------------------------------------- */

  private mesh(v: Vox | THREE.BufferGeometry, x = 0, y = 0, z = 0, ry = 0, shadow = true) {
    const g = v instanceof THREE.BufferGeometry ? v : v.build();
    const m = new THREE.Mesh(g, this.staticMat.material);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = shadow;
    m.receiveShadow = true;
    this.scene.add(m);
    return m;
  }

  private person(look: M.Look, x: number, y: number, z: number, ry: number, parent: THREE.Object3D = this.scene) {
    const m = new THREE.Mesh(M.personVox(look, true).build({ scale: 0.5 }), this.staticMat.material);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  private instanced(v: Vox, list: { x: number; y?: number; z: number; r?: number; s?: number }[], shadow = false) {
    const im = new THREE.InstancedMesh(v.build(), this.staticMat.material, list.length);
    list.forEach((o, i) => {
      this.dummy.position.set(o.x, o.y ?? 0, o.z);
      this.dummy.rotation.set(0, o.r ?? 0, 0);
      this.dummy.scale.setScalar(o.s ?? 1);
      this.dummy.updateMatrix();
      im.setMatrixAt(i, this.dummy.matrix);
    });
    im.castShadow = shadow;
    im.receiveShadow = shadow;
    im.computeBoundingSphere();
    this.scene.add(im);
    return im;
  }

  private buildSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        mid: { value: new THREE.Color() },
        low: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color(1, 1, 1) },
        uSunI: { value: 1 },
      },
      vertexShader: "varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
      fragmentShader: `varying vec3 d; uniform vec3 top; uniform vec3 mid; uniform vec3 low;
        uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uSunI;
        void main(){ float h = normalize(d).y;
          vec3 c = mix(low, mid, smoothstep(-0.02, 0.22, h)); c = mix(c, top, smoothstep(0.16, 0.62, h));
          // Halo solaire : disque net + diffusion large, pour raccrocher le ciel à la lumière de scène
          float s = max(dot(normalize(d), uSunDir), 0.0);
          c += uSunCol * (pow(s, 700.0) * 2.4 + pow(s, 24.0) * 0.22 + pow(s, 4.0) * 0.07) * uSunI;
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 20), mat);
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    const p: number[] = [];
    for (let i = 0; i < 420; i++) {
      const a = hash(i, 1) * Math.PI * 2;
      const e = 0.12 + hash(i, 2) * 1.2;
      p.push(Math.cos(a) * Math.cos(e) * 1800, Math.sin(e) * 1800, Math.sin(a) * Math.cos(e) * 1800);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    this.stars = new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: 0xe6f0ff, size: 2.2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }),
    );
    this.stars.renderOrder = -9;
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);
  }

  private buildLights() {
    this.scene.add(this.hemi, this.sun, this.sun.target);
    // Rebond au sol : direction opposée au soleil, teinte chaude du terrain
    this.scene.add(this.bounce, this.bounce.target);
    this.bounce.target.position.set(10, 0, 8);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.setScalar(this.low ? 1536 : 3072);
    s.camera.left = -135;
    s.camera.right = 135;
    s.camera.top = 120;
    s.camera.bottom = -120;
    s.camera.near = 10;
    s.camera.far = 620;
    s.bias = -0.0004;
    // 0,35 décollait les ombres des demi-voxels (personnes, étals) ; 0,18 les plaque au sol
    s.normalBias = 0.18;
    s.radius = this.low ? 2 : 4;
    this.sun.target.position.set(10, 0, 8);

    this.scene.add(this.keyLamp);
    const spots: [number, number, number, number, number][] = [
      [0, 13, 66, 0xffb968, 1],
      [0, 13, 28, 0xffb968, 1],
      [0, 15, -14, 0xffc27a, 1.1],
      [-44, 18, -44, 0xffd08a, 0.8],
      [44, 18, -36, 0xffa870, 0.8],
      [0, 20, 100, 0xffc27a, 0.8],
    ];
    for (const [x, y, z, c, k] of this.low ? spots.slice(0, 3) : spots) {
      const l = new THREE.PointLight(c, 0, 95, 1.35);
      l.position.set(x, y, z);
      l.userData.k = k;
      this.lamps.push(l);
      this.scene.add(l);
    }
  }

  private buildGround() {
    // Dalle, parking, boulevard
    const inner = heightfield(
      160,
      124,
      2,
      (x, z) => {
        const plaza = Math.abs(x) < 82 && z > -96 && z < 94;
        const road = z > 98 && z < 122;
        const park = x > 84 && x < 152 && z > -64 && z < 92;
        if (road) return Math.abs(z - 110) < 0.9 && Math.floor(x / 8) % 2 ? 0.12 : 0;
        const n = noise2(x * 0.09 + 5, z * 0.09);
        if (plaza || park) {
          const aisle = Math.abs(x) < 13 && z > -12;
          if (!aisle && n > 0.74) return 1;
          return 0.4;
        }
        return 1 + Math.floor(n * 3);
      },
      (x, z, h) => {
        const plaza = Math.abs(x) < 82 && z > -96 && z < 94;
        const road = z > 98 && z < 122;
        const park = x > 84 && x < 152 && z > -64 && z < 92;
        const n = noise2(x * 0.14 + 30, z * 0.14 + 9);
        if (road) {
          if (h > 0.05) return 0xf2f4f5;
          return n > 0.7 ? 0xb9c6d2 : hash(x, z) > 0.5 ? 0x58636f : 0x525c68;
        }
        if (h >= 1) return hash(x, 2, z) > 0.5 ? 0xf0f7ff : 0xe6f0fa;
        if (park) {
          const slot = Math.abs(((x - 88) % 16) - 1) < 1.1 && Math.abs((((z + 64) % 52) + 52) % 52 - 26) > 9;
          if (slot) return 0xf5f7f8;
          return n > 0.62 ? 0xc3cfda : 0x6d7884;
        }
        if (plaza) {
          // anneau de pavés autour du sapin (z local : le mesh est décalé de +14)
          const dTree = Math.hypot(x, z + 54);
          if (dTree > 20 && dTree < 21.6) return 0x8f8578;
          if (Math.hypot(x - 24, z - 36) < 1.7 || Math.hypot(x + 30, z - 18) < 1.7) return 0x4a5058;
          if (Math.abs(((x + 200) % 40) - 1) < 1.1 || Math.abs(((z + 200) % 40) - 1) < 1.1) return 0x99938a;
          if (n > 0.64) return 0xeaf1f7;
          return hash(x, 5, z) > 0.5 ? 0xdcc7a2 : 0xd3bd97;
        }
        return 0xeef5fc;
      },
    );
    const im = this.mesh(inner, 0, 0, 14, 0, false);
    im.receiveShadow = true;

    // Plaine enneigée
    const outer = heightfield(
      150,
      82,
      10,
      (x, z) => {
        const wz = z - 100;
        if (Math.abs(x) < 158 && wz > -108 && wz < 138) return null;
        const d = Math.min(1, Math.max(0, (Math.hypot(x, wz) - 180) / 300));
        return -1 + Math.floor(fbm(x * 0.006 + 3, wz * 0.006, 3) * 12 * d) * 1.5;
      },
      (x, z) => {
        const wz = z - 100;
        if (wz > 98 && wz < 122) return 0x5c6772;
        const n = noise2(x * 0.02 + 8, wz * 0.02);
        return n > 0.66 ? 0xd5e2d6 : hash(x, 1, z) > 0.5 ? 0xeef5fc : 0xe4eef8;
      },
      -14,
    );
    this.mesh(outer, 0, 0, -100, 0, false).receiveShadow = false;

    // Le massif du Canigou
    const peak = (x: number, z: number, cx: number, cz: number, h: number, w: number, d: number) => {
      const r = Math.hypot((x - cx) / w, (z - cz) / d);
      return h * Math.max(0, 1 - Math.pow(r, 0.82));
    };
    const relief = (x: number, z: number) => {
      const ridge = 1 - Math.abs(fbm(x * 0.011 + 7, z * 0.013 + 2, 4) - 0.47) * 2.6;
      const m = Math.max(
        peak(x, z, 70, -10, 268, 330, 190),
        peak(x, z, -10, 0, 214, 250, 170),
        peak(x, z, 170, 10, 196, 260, 160),
        peak(x, z, -190, 10, 150, 300, 150),
        peak(x, z, 350, 0, 142, 300, 150),
        peak(x, z, -420, 0, 104, 300, 150),
        peak(x, z, 560, 0, 92, 260, 150),
      );
      return m * (0.72 + 0.34 * ridge) + fbm(x * 0.03, z * 0.03, 3) * 16;
    };
    const massif = heightfield(
      200,
      44,
      8,
      (x, z) => {
        const h = relief(x, z);
        return h < 6 ? 2 : Math.round(h / 5) * 5;
      },
      (x, z, h, side) => {
        const line = 74 + fbm(x * 0.02, z * 0.02 + 5, 3) * 56;
        const r = hash(x, 4, z);
        if (h > line) return side ? (r > 0.8 ? 0xc6d5e3 : 0xeaf2fa) : r > 0.5 ? 0xf7fbff : 0xe9f2fb;
        // strates rocheuses : bandes alternées sur les flancs, surtout visibles de loin
        if (h > line - 24) return side ? (Math.floor(h / 7) % 2 ? 0x5f6f7e : 0x76879a) : r > 0.45 ? 0xdbe7f1 : 0x7d8b92;
        if (h > 22) return side ? (Math.floor(h / 15) % 2 ? 0x2e4f45 : 0x3c6156) : r > 0.5 ? 0x3c6156 : 0x33574f;
        return r > 0.5 ? 0x5c7f6c : 0x6d8d78;
      },
      -6,
    );
    const mm = this.mesh(massif, 0, 0, -640, 0, false);
    mm.receiveShadow = false;
    mm.name = "massif";
    this.addPick("canigou", mm, new THREE.Vector3(70, 262, -640), [0, 96, 190], [40, 104, -300], 150, null);

    // Vignes
    const rows: { x: number; z: number; r: number; s: number }[] = [];
    for (let i = 0; i < 12; i++)
      for (let k = 0; k < 22; k++) {
        rows.push({ x: -176 - i * 11, z: -80 + k * 8 + i * 2, r: hash(i, k) * 3, s: 1.25 });
        rows.push({ x: 178 + i * 11, z: -80 + k * 8 + i * 2, r: hash(k, i) * 3, s: 1.25 });
      }
    this.instanced(M.vine(), rows.map((r) => ({ ...r, y: 0 })));
    this.buildDressing();
  }

  /** Micro-décor instancié : congères contre les obstacles, herbes sèches, caisses. */
  private buildDressing() {
    const drifts: { x: number; z: number; r: number; s: number }[] = [];
    STALL_POS.forEach(({ side, z }, i) => {
      drifts.push({ x: side * 12.3, z: z - 8, r: i * 1.3, s: 0.8 + hash(i, 1) * 0.5 });
      drifts.push({ x: side * 12.3, z: z + 8, r: i * 2.1, s: 0.8 + hash(i, 2) * 0.5 });
    });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      drifts.push({ x: Math.cos(a) * 23.5, z: -40 + Math.sin(a) * 19, r: a, s: 0.85 + hash(i, 4) * 0.4 });
    }
    for (let i = 0; i < 9; i++) drifts.push({ x: -64 + i * 16, z: -74 + (hash(i, 6) - 0.5) * 2, r: i * 0.9, s: 0.8 + hash(i, 7) * 0.5 });
    drifts.push(
      { x: -20, z: -10, r: 2, s: 1 },
      { x: 14, z: -9, r: 4, s: 0.9 },
      { x: -34, z: -8, r: 1, s: 1.05 },
      { x: 38, z: -60, r: 3, s: 1 },
      { x: 60, z: -44, r: 5, s: 0.9 },
      { x: -49, z: -157, r: 2.4, s: 1.1 },
      { x: -63, z: -157, r: 0.7, s: 1 },
    );
    for (const [x, z] of [[-34, 66], [34, 66], [-34, 28], [34, 28], [-34, -4], [34, -4]])
      drifts.push({ x: x + 1.6, z: z + 1.2, r: x, s: 0.62 });
    for (let v = 0; v < 3; v++) this.instanced(M.snowDrift(v + 1), drifts.filter((_, i) => i % 3 === v), true);

    const tufts: { x: number; z: number; r: number; s: number }[] = [];
    for (const [x, z] of [[-72, 60], [-72, 22], [76, 74], [76, 34], [76, -4], [-40, 90], [48, 91]])
      for (let i = 0; i < 3; i++)
        tufts.push({ x: x + (hash(i, x, z) - 0.5) * 7, z: z + (hash(i, z, x) - 0.5) * 7, r: hash(i, 9, x) * 3, s: 0.32 + hash(i, 5, z) * 0.18 });
    for (let i = 0; i < 16; i++)
      tufts.push({ x: 92 + hash(i, 11) * 52, z: -48 + hash(i, 12) * 130, r: hash(i, 13) * 3, s: 0.32 + hash(i, 14) * 0.18 });
    for (let i = 0; i < 10; i++)
      tufts.push({ x: -70 + i * 14 + (hash(i, 15) - 0.5) * 4, z: -72.5, r: hash(i, 16) * 3, s: 0.3 + hash(i, 17) * 0.15 });
    for (let v = 0; v < 3; v++) this.instanced(M.grassTuft(v + 7), tufts.filter((_, i) => i % 3 === v));

    this.mesh(M.crateStack(), -30, 0.2, -73, 0.2);
    this.mesh(M.crateStack(), 34, 0.2, -73, -0.15);
    this.mesh(M.crateStack(), 88, 0.2, 24, 0.4);
    this.mesh(M.barrel(), -28, 0.2, 30, 0);
    this.mesh(M.barrel(), 62, 0.2, -44, 0.7);
    this.mesh(M.barrel(), 14.5, 0.2, -18, 0.3);
  }

  private buildTown() {
    // Clocher
    const tower = this.mesh(M.bellTower(), -56, 0, -168);
    const handMat = new THREE.MeshBasicMaterial({ color: 0x2b1d16 });
    const hand = (len: number, w: number) => {
      const g = new THREE.BoxGeometry(w, len, 0.6);
      g.translate(0, len / 2 - 0.4, 0);
      const m = new THREE.Mesh(g, handMat);
      m.position.set(0, 50.5, 9.9);
      tower.add(m);
      return m;
    };
    this.hands = [hand(3.4, 0.95), hand(5.2, 0.65)];
    this.addPick("clocher", tower, new THREE.Vector3(-56, 104, -168), [-38, 58, -66], [-56, 54, -168], 32, [22, 100, 22]);

    const geos = Array.from({ length: 5 }, (_, i) => M.house(i + 2).build());
    const spots: [number, number, number][] = [
      [-112, -150, 0.1],
      [-86, -128, 0],
      [-20, -142, -0.05],
      [10, -176, 0.1],
      [38, -140, 0],
      [70, -164, -0.12],
      [100, -136, 0.06],
      [136, -160, 0],
      [-146, -122, 0.2],
      [-180, -160, 0],
      [172, -124, -0.2],
      [-90, -206, 0.1],
      [28, -220, 0],
      [84, -214, 0.1],
      [-20, -204, 0],
      [-140, -40, Math.PI / 2],
      [-136, 6, Math.PI / 2],
      [-140, 54, Math.PI / 2],
      [210, -170, 0],
      [-216, -120, 0.3],
    ];
    spots.forEach(([x, z, r], i) => this.mesh(geos[i % 5], x, 0, z, r, false));

    // Arbres
    this.instanced(
      M.cypress(32),
      [
        [-28, -112],
        [-78, -112],
        [22, -112],
        [62, -112],
        [120, -112],
        [-118, -96],
        [-112, 30],
        [-112, 80],
        [156, -92],
        [-32, -176],
        [52, -190],
      ].map(([x, z], i) => ({ x, z, s: 0.95 + hash(i, 3) * 0.5, r: i })),
      true,
    );
    this.instanced(
      M.pine(24),
      [
        [-100, 92],
        [-122, 104],
        [-150, 96],
        [160, 60],
        [164, 20],
        [168, -20],
        [160, 100],
        [-166, 60],
        [-160, 20],
        [196, 134],
        [-196, 140],
        [-60, 134],
        [66, 136],
        [-108, 138],
        [116, 134],
        [150, 140],
        [250, -60],
        [-260, -50],
      ].map(([x, z], i) => ({ x, z, s: 0.95 + hash(i, 8) * 0.7, r: i * 1.3 })),
      true,
    );
    this.instanced(M.planeTree(3), [
      { x: -72, z: 60 },
      { x: -72, z: 22, r: 1.4 },
      { x: 76, z: 74, r: 2.2 },
      { x: 76, z: 34, r: 0.7 },
      { x: 76, z: -4, r: 3.4 },
      { x: -40, z: 90, r: 2 },
      { x: 48, z: 91, r: 4 },
    ], true);

    // Galerie commerciale en L et auvent rond
    this.mesh(M.gallery(150, 1), 0, 0, -84);
    this.mesh(M.gallery(96, 4), -84, 0, -26, Math.PI / 2);
    this.mesh(M.gallery(48, 2), 84, 0, -58, -Math.PI / 2);
    const can = this.mesh(M.canopy(), -46, 0, -46);
    this.addPick("auvent", can, new THREE.Vector3(-46, 34, -46), [-14, 40, 22], [-46, 14, -46], 26, [44, 30, 44]);
  }

  private bulbs: { x: number; y: number; z: number; c: number; s: number }[] = [];

  private buildMarket() {
    // Étals
    PRODUCTS.forEach((p, i) => {
      const { side, z } = STALL_POS[i];
      const mat = voxMaterial("assemble", !this.low);
      this.stallMats.push(mat);
      const m = new THREE.Mesh(M.stall(p.accent).build({ assemble: true }), mat.material);
      m.customDepthMaterial = mat.depth;
      m.position.set(side * 19, 0, z);
      m.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.scene.add(m);
      this.stalls.push(m);
      const g = new THREE.Mesh(M.goods(p.id, i).build({ assemble: true, scale: 0.5 }), mat.material);
      g.customDepthMaterial = mat.depth;
      g.castShadow = g.receiveShadow = true;
      g.frustumCulled = false;
      const seller = this.person(
        { ...M.randomLook(i * 13 + 4), apron: p.accent, bag: undefined, hat: i % 3 === 0 ? 0xc92f3a : M.randomLook(i + 1).hat },
        0,
        0,
        0,
        0,
        m,
      );
      seller.position.set(p.id === "paella" || p.id === "choucroute" ? 5 : p.id === "miel" ? -5 : 1, 0, -1.5);
      this.sellers.push(seller);
      m.add(g);
      const X = side * 19;
      this.addPick(p.id, m, new THREE.Vector3(X, 21, z), [-side * 9, 14, z + 19], [side * 15, 8, z], 12, [15, 19, 19]);
    });

    // Sapin
    const t = M.christmasTree();
    const tree = this.mesh(t.vox, 0, 0, -40);
    this.addPick("sapin", tree, new THREE.Vector3(0, 63, -40), [18, 28, 44], [0, 27, -40], 30, [30, 60, 30]);
    t.lights.forEach((l) => this.bulbs.push({ x: l.x, y: l.y, z: l.z - 40, c: l.c, s: 3.6 }));
    this.bulbs.push({ x: 0, y: 57.5, z: -38, c: 0xffd45a, s: 20 });

    const box = this.mesh(M.mailbox(), 9.5, 0, -14.5, -0.12);
    this.addPick("lettres", box, new THREE.Vector3(9.5, 17, -14.5), [-5, 12, 14], [6, 8, -15], 13, [11, 16, 9]);
    this.mesh(M.santa().build({ scale: 0.5 }), -2, 0.4, -13, 0.12);
    const man = this.mesh(M.snowman(), -27, 0, -15, 0.3);
    this.addPick("bonhomme", man, new THREE.Vector3(-27, 28, -15), [-8, 16, 18], [-27, 11, -15], 15, [16, 26, 14]);
    this.mesh(M.squirrel().build({ scale: 0.5 }), -11, 6, -28.5, 0.25);
    this.mesh(M.stage(), 46, 0, -52);
    // Les élus, en manteau et écharpe
    const gala = { bag: undefined, apron: undefined };
    this.person({ skin: 0xf0c4a0, coat: 0x27405c, pants: 0x27303d, hat: null, scarf: 0x7a2a3a, hair: 0xc4c4c8, ...gala }, 48, 3, -50.5, 0);
    this.person({ skin: 0xf0c4a0, coat: 0xcfc6b8, pants: 0x27303d, hat: null, scarf: 0x7d868e, hair: 0xe3dccb, ...gala }, 41, 3, -51.5, 0.15);
    this.person({ ...M.randomLook(77), ...gala }, 35.5, 3, -50.5, 0.25);
    this.person({ ...M.randomLook(41), ...gala }, 57.5, 3, -52, -0.3);

    // Réverbères
    const lamp = M.lampPost();
    const posts = [
      [-34, 66],
      [34, 66],
      [-34, 28],
      [34, 28],
      [-34, -4],
      [34, -4],
      [-24, 90],
      [24, 90],
      [82, 60],
      [82, 0],
      [-60, 104 - 12],
      [118, 94],
    ];
    this.instanced(lamp, posts.map(([x, z]) => ({ x, z })), true);
    posts.forEach(([x, z]) => this.bulbs.push({ x, y: 26.5, z, c: 0xffb45a, s: 15 }));

    // Fanions de l'entrée et de la place
    const flags = (x0: number, z0: number, x1: number, z1: number, y: number, sag: number) => {
      const L = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.7);
      const m = this.mesh(M.bunting(L, sag).build({ scale: 0.7 }), x0, y, z0, -Math.atan2(z1 - z0, x1 - x0));
      m.receiveShadow = false;
      this.buntings.push({ m, ph: this.buntings.length * 1.7 });
    };
    flags(-24, 90, 24, 90, 24, 3);
    flags(-34, -4, -26, -36, 23, 4);
    flags(-34, 28, -80, 10, 20, 7);
    flags(34, 66, 82, 60, 24, 5);

    // Guirlandes lumineuses au-dessus de l'allée
    const wire: number[] = [];
    const small: { p: THREE.Vector3; c: number }[] = [];
    const string = (a: number[], b: number[], sag: number, n: number) => {
      let prev: number[] | null = null;
      for (let i = 0; i <= n; i++) {
        const k = i / n;
        const q = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k - 4 * sag * k * (1 - k), a[2] + (b[2] - a[2]) * k];
        if (prev) wire.push(...prev, ...q);
        prev = q;
        if (i > 0 && i < n) {
          const c = M.BULBS[(i + small.length) % 5];
          small.push({ p: new THREE.Vector3(q[0], q[1] - 0.4, q[2]), c });
          this.bulbs.push({ x: q[0], y: q[1] - 0.4, z: q[2], c, s: 3.4 });
        }
      }
    };
    const zs = [84, 66, 47, 28, 9, -10];
    for (let i = 0; i < zs.length - 1; i++) {
      const s = i % 2 ? 1 : -1;
      string([s * 34, 25, zs[i]], [-s * 34, 25, zs[i + 1]], 3.6, 16);
    }
    string([-34, 25, 66], [-34, 25, 28], 3, 10);
    string([34, 25, 66], [34, 25, 28], 3, 10);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      string([0, 55, -40], [Math.cos(a) * 34, 17, -40 + Math.sin(a) * 34], 3, 12);
    }
    const wg = new THREE.BufferGeometry();
    wg.setAttribute("position", new THREE.Float32BufferAttribute(wire, 3));
    this.scene.add(new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x24333f })));
    const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.8, 0.6), new THREE.MeshBasicMaterial(), small.length);
    small.forEach((b, i) => {
      this.dummy.position.copy(b.p);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(1);
      this.dummy.updateMatrix();
      bm.setMatrixAt(i, this.dummy.matrix);
      bm.setColorAt(i, this.c1.setHex(b.c));
    });
    this.scene.add(bm);

    // Halos : guirlandes, réverbères, sapin
    this.glowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uK: { value: 1 }, uTime: shared.uTime, uH: { value: 800 } },
      vertexShader: `attribute float aS; attribute vec3 color; varying vec3 vC; uniform float uH; uniform float uTime; uniform float uK;
        void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * mv;
          float tw = .82 + .18*sin(uTime*2.1 + position.x*3.7 + position.y*5.1 + position.z*2.3);
          vC = color * tw; gl_PointSize = min(aS * uH * projectionMatrix[1][1] * .5 / -mv.z, 260.) * (.45+.55*uK); }`,
      fragmentShader: `varying vec3 vC; uniform float uK;
        void main(){ float d = length(gl_PointCoord-.5)*2.; float a = pow(max(0.,1.-d),2.6); gl_FragColor = vec4(vC*a*uK*.68, 1.);
          #include <colorspace_fragment>
        }`,
    });
    this.scene.add(this.glowPoints(this.bulbs));

    const sb: typeof this.bulbs = [];
    STALL_POS.forEach(({ side, z }, i) => {
      M.STALL_BULBS.forEach((b, k) => {
        // repère local -> monde (rotation de ±90°)
        const wx = side * 19 + (side < 0 ? b.z : -b.z);
        const wz = z + (side < 0 ? -b.x : b.x);
        sb.push({ x: wx, y: b.y, z: wz, c: M.BULBS[(k + i) % 5], s: 2.6 });
      });
    });
    this.stallGlow = this.glowPoints(sb);
    this.scene.add(this.stallGlow);
  }

  private glowPoints(list: { x: number; y: number; z: number; c: number; s: number }[]) {
    const g = new THREE.BufferGeometry();
    const p: number[] = [];
    const c: number[] = [];
    const s: number[] = [];
    list.forEach((b) => {
      p.push(b.x, b.y, b.z);
      this.c1.setHex(b.c);
      c.push(this.c1.r, this.c1.g, this.c1.b);
      s.push(b.s);
    });
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
    g.setAttribute("aS", new THREE.Float32BufferAttribute(s, 1));
    const pts = new THREE.Points(g, this.glowMat);
    pts.renderOrder = 5;
    return pts;
  }

  private buildPeople() {
    const count = this.low ? 14 : 26;
    const legCache = new Map<number, THREE.BufferGeometry>();
    const make = (seed: number, kid = false) => {
      const look = M.randomLook(seed + 100);
      if (kid) {
        look.hat = 0xd1293a;
        look.bag = undefined;
      }
      const root = new THREE.Group();
      const body = new THREE.Mesh(M.personVox(look).build({ scale: 0.5 }), this.staticMat.material);
      body.castShadow = true;
      body.receiveShadow = true;
      root.add(body);
      let lg = legCache.get(look.pants);
      if (!lg) {
        lg = M.leg(look.pants).build({ scale: 0.5 });
        legCache.set(look.pants, lg);
      }
      const legs = [-1, 1].map((x) => {
        const l = new THREE.Mesh(lg, this.staticMat.material);
        l.position.set(x, 3, 0);
        l.castShadow = true;
        root.add(l);
        return l;
      });
      root.scale.setScalar(kid ? 0.68 : 0.95 + hash(seed, 9) * 0.12);
      this.scene.add(root);
      return { root, legs };
    };
    for (let i = 0; i < count; i++) {
      const { root, legs } = make(i);
      const x = -8 + hash(i, 1) * 16;
      const z = 84 - hash(i, 2) * 100;
      this.walkers.push({
        root,
        legs,
        x,
        z,
        tx: x,
        tz: z,
        speed: 5.5 + hash(i, 3) * 4,
        wait: hash(i, 4) * 3,
        face: hash(i, 5) * 6,
        phase: hash(i, 6) * 6,
        from: 7.1 + (i / count) * 1.3,
      });
    }
    // La ronde des enfants autour du sapin
    for (let i = 0; i < 7; i++) {
      const { root, legs } = make(60 + i, true);
      this.walkers.push({ root, legs, x: 0, z: 0, tx: 0, tz: 0, speed: 0, wait: 0, face: 0, phase: i, from: 8.6, ring: (i / 7) * Math.PI * 2 });
    }
  }

  private buildTraffic() {
    const cols = [0xc92f3a, 0x2f6fb5, 0xe9e4da, 0x0e8a84, 0x3a3f4a, 0xf0b429];
    const geos = cols.map((c) => M.car(c).build());
    const slots: [number, number][] = [
      [97, -46],
      [113, -46],
      [145, -46],
      [97, -2],
      [129, -2],
      [145, -2],
      [113, 54],
      [129, 54],
      [97, 54],
      [145, 10 + 44],
      [129, -46],
    ];
    slots.forEach(([x, z], i) => this.mesh(geos[i % geos.length], x, 0.4, z, i % 3 === 0 ? Math.PI : 0));
    this.mesh(M.parkingSign(), 90, 0, 86, 0.72);

    const a = this.mesh(M.car(0xb8323c, true), -200, 0.2, 104, Math.PI / 2);
    const b = this.mesh(geos[1], 160, 0.2, 116, -Math.PI / 2);
    const c = this.mesh(geos[2], 20, 0.2, 116, -Math.PI / 2);
    this.movers.push({ obj: a, v: 24 }, { obj: b, v: -28 }, { obj: c, v: -28 });

    this.sleigh = this.mesh(M.sleigh(), 0, 160, -60, 0, false);
    this.sleigh.scale.setScalar(1.15);
  }

  private buildTitle() {
    const S = 2.4;
    const t = new THREE.Mesh(M.titleVox().build({ assemble: true, scale: S }), this.titleMat.material);
    const d = new THREE.Mesh(M.titleDu().build({ assemble: true, scale: 1.55 }), this.titleMat.material);
    t.frustumCulled = d.frustumCulled = false;
    d.position.set(-40, 24.8, 3);
    this.titleGroup.add(t, d);
    this.titleGroup.position.set(0, 66, 40);
    this.scene.add(this.titleGroup);
  }

  private buildSnow() {
    const n = this.low ? 1500 : 3400;
    this.snowMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uCam: { value: new THREE.Vector3() },
        uFall: { value: 0 },
        uWind: { value: 0 },
        uTime: shared.uTime,
        uDensity: { value: 0.6 },
        uStretch: { value: 0 },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: `
        attribute vec4 aSeed; attribute float aSize;
        uniform vec3 uCam; uniform float uFall; uniform float uWind; uniform float uTime; uniform float uDensity; uniform float uStretch;
        varying float vA; varying vec3 vN;
        mat3 rotX(float a){ float c=cos(a), s=sin(a); return mat3(1.,0.,0., 0.,c,s, 0.,-s,c); }
        mat3 rotY(float a){ float c=cos(a), s=sin(a); return mat3(c,0.,-s, 0.,1.,0., s,0.,c); }
        void main(){
          vec3 B = vec3(260., 170., 260.);
          vec3 p = aSeed.xyz * B;
          float sp = .55 + aSeed.w * .9;
          p.y -= uFall * sp;
          p.x += uWind * (.6 + aSeed.w) + sin(uTime*.7 + aSeed.x*50.) * 2.6;
          p.z += cos(uTime*.55 + aSeed.z*50.) * 2.6;
          vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
          vec3 c = uCam + fwd * 95.;
          p = mod(p - c + B*.5, B) - B*.5 + c;
          float on = step(fract(aSeed.w*7.13 + aSeed.x), uDensity);
          float dist = distance(p, uCam);
          float near = smoothstep(16., 52., dist);
          float a = uTime * (.6 + aSeed.w*1.6) + aSeed.y * 40.;
          vec3 q = rotY(a) * rotX(a*.8) * (position * aSize * on * near);
          q.y *= 1. + uStretch;
          vN = rotY(a) * rotX(a*.8) * normal;
          vec4 w = vec4(p + q, 1.);
          if (w.y < .3) w.y = -50.;
          vA = near * (1. - smoothstep(170., 235., dist));
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: `varying float vA; varying vec3 vN; uniform vec3 uTint;
        void main(){ float l = .82 + .18 * normalize(vN).y; gl_FragColor = vec4(uTint * l, vA * .94);
          #include <colorspace_fragment>
        }`,
    });
    const make = (base: THREE.BufferGeometry, count: number, s0: number, s1: number, seed: number) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      g.setAttribute("position", base.getAttribute("position"));
      g.setAttribute("normal", base.getAttribute("normal"));
      const sd = new Float32Array(count * 4);
      const sz = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 4; k++) sd[i * 4 + k] = hash(i, k, seed);
        sz[i] = s0 + hash(i, 9, seed) * (s1 - s0);
      }
      g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(sd, 4));
      g.setAttribute("aSize", new THREE.InstancedBufferAttribute(sz, 1));
      g.instanceCount = count;
      const m = new THREE.Mesh(g, this.snowMat);
      m.frustumCulled = false;
      m.renderOrder = 8;
      this.scene.add(m);
      this.snowMeshes.push(m);
    };
    make(new THREE.BoxGeometry(1, 1, 1), n, 0.3, 0.8, 1);
    // Cristaux à six branches
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 3; k++) {
      const bar = new THREE.BoxGeometry(2.2, 0.2, 0.2);
      bar.rotateZ((k * Math.PI) / 3);
      parts.push(bar);
      for (const s of [-1, 1])
        for (const r of [-1, 1]) {
          const twig = new THREE.BoxGeometry(0.55, 0.16, 0.16);
          twig.translate(0.27, 0, 0);
          twig.rotateZ((r * Math.PI) / 3);
          twig.translate(0.55, 0, 0);
          twig.rotateZ((k * Math.PI) / 3 + (s < 0 ? Math.PI : 0));
          parts.push(twig);
        }
    }
    make(mergeGeometries(parts), this.low ? 70 : 170, 0.7, 1.35, 2);
  }

  private buildParticles() {
    const mat = new THREE.MeshLambertMaterial();
    this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, 260);
    this.bits.frustumCulled = false;
    for (let i = 0; i < 260; i++) {
      this.bitState.push({ p: new THREE.Vector3(0, -99, 0), v: new THREE.Vector3(), life: 0, s: 0 });
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.bits.setMatrixAt(i, this.dummy.matrix);
      this.bits.setColorAt(i, this.c1.setHex(0xffffff));
    }
    this.scene.add(this.bits);

    this.splats = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xf4f9ff }), 48);
    this.splats.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < 48; i++) this.splats.setMatrixAt(i, this.dummy.matrix);
    this.scene.add(this.splats);

    this.steam = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }),
      26,
    );
    this.steam.frustumCulled = false;
    this.scene.add(this.steam);
  }

  /**
   * Chaîne de post-traitement (machines capables uniquement) :
   * rendu HDR dans un render-target MSAA ×4 (l'anti-crénelage qui manquait
   * le plus aux arêtes de voxels), bloom très léger réservé aux sources
   * lumineuses, étalonnage doux + vignette, puis OutputPass (ACES + sRGB).
   * En mode `low`, on garde le rendu direct (MSAA du canvas suffit).
   */
  private buildPost() {
    if (this.low) return;
    const w = this.canvas.clientWidth || window.innerWidth || 1;
    const h = this.canvas.clientHeight || window.innerHeight || 1;
    const rt = new THREE.WebGLRenderTarget(Math.round(w * this.dpr), Math.round(h * this.dpr), {
      type: THREE.HalfFloatType,
      samples: 4,
      colorSpace: THREE.LinearSRGBColorSpace,
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.32, 0.45, 1.05);
    this.composer.addPass(this.bloomPass);
    const grade = {
      uniforms: {
        tDiffuse: { value: null },
        uSat: { value: 1.07 },
        uVig: { value: 0.2 },
        uTint: { value: new THREE.Color(1, 1, 1) },
      },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat; uniform float uVig; uniform vec3 uTint; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uSat) * uTint;
          vec2 d = vUv - 0.5;
          c *= 1.0 - uVig * smoothstep(0.32, 0.98, dot(d, d) * 2.4);
          gl_FragColor = vec4(c, 1.0);
        }`,
    };
    this.gradePass = new ShaderPass(grade);
    this.composer.addPass(this.gradePass);
    this.composer.addPass(new OutputPass());
    this.composer.setPixelRatio(this.dpr);
    this.composer.setSize(w, h);
  }

  private addPick(
    id: PickId,
    obj: THREE.Object3D,
    anchor: THREE.Vector3,
    view: [number, number, number],
    look: [number, number, number],
    hw: number,
    size: [number, number, number] | null,
  ) {
    this.pickables.set(id, { obj, anchor, view: new THREE.Vector3(...view), look: new THREE.Vector3(...look), hw });
    if (!size) return;
    const p = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    p.position.set(obj.position.x, size[1] / 2, obj.position.z);
    p.visible = false;
    p.updateMatrixWorld();
    p.userData.id = id;
    this.proxies.push(p);
  }

  /* ---------------------------------------------------------------- */
  /* Entrées                                                           */
  /* ---------------------------------------------------------------- */

  private bind() {
    const c = this.canvas;
    const on = <K extends keyof WindowEventMap>(t: EventTarget, e: K | string, f: (ev: never) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(e, f as EventListener, o);
      this.cleanups.push(() => t.removeEventListener(e, f as EventListener, o));
    };
    on(window, "resize", () => this.resize());
    on(window, "pointermove", (e: PointerEvent) => {
      const nx = (e.clientX / this.w) * 2 - 1;
      const ny = (e.clientY / this.h) * 2 - 1;
      this.gust += (nx - this.pointer.x) * 26;
      this.pointer.set(nx, ny);
      if (this.drag.on) {
        const dx = e.clientX - this.drag.x;
        this.drag.moved += Math.abs(dx) + Math.abs(e.clientY - this.drag.y);
        this.drag.x = e.clientX;
        this.drag.y = e.clientY;
        if (!this.explore) this.dragYaw = THREE.MathUtils.clamp(this.dragYaw - dx * 0.0035, -0.9, 0.9);
      } else if (e.target === c && e.pointerType === "mouse") {
        c.style.cursor = this.hit(e.clientX, e.clientY) ? "pointer" : this.explore ? "grab" : "";
      }
    });
    on(c, "pointerdown", (e: PointerEvent) => {
      this.drag = { x: e.clientX, y: e.clientY, moved: 0, on: true };
      if (this.flight) this.flight = null;
    });
    on(window, "pointerup", (e: PointerEvent) => {
      const was = this.drag.on;
      this.drag.on = false;
      if (was && this.drag.moved < 8 && e.target === c && e.button === 0) this.tap(e.clientX, e.clientY);
    });
    on(window, "pointercancel", () => (this.drag.on = false));
    on(document, "visibilitychange", () => {
      if (document.hidden) this.stop();
      else this.start();
    });
  }

  private setRay(x: number, y: number) {
    this.ray.setFromCamera(new THREE.Vector2((x / this.w) * 2 - 1, -(y / this.h) * 2 + 1), this.camera);
  }

  private hit(x: number, y: number) {
    this.setRay(x, y);
    const r = this.ray.intersectObjects(this.proxies, false);
    // les volumes proches de la caméra (étal traversé) sont ignorés
    const f = r.find((k) => k.distance > 6);
    return f ? { id: f.object.userData.id as PickId, point: f.point } : null;
  }

  private tap(x: number, y: number) {
    const h = this.hit(x, y);
    let end: THREE.Vector3;
    if (h) end = h.point.clone();
    else {
      this.setRay(x, y);
      const d = this.ray.ray.direction;
      const o = this.ray.ray.origin;
      const k = d.y < -0.02 ? Math.min(-o.y / d.y, 260) : 220;
      end = o.clone().addScaledVector(d, k);
    }
    this.throwBall(end, h?.id ?? null);
    if (h) this.onPick(h.id);
  }

  private throwBall(end: THREE.Vector3, id: PickId | null) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.6, 1.6), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const start = this.camera.position.clone();
    start.y -= 4;
    m.position.copy(start);
    this.scene.add(m);
    this.balls.push({ m, a: start, b: end, k: 0, d: THREE.MathUtils.clamp(start.distanceTo(end) / 150, 0.28, 0.95), id });
  }

  /** Gerbe de petits cubes. */
  burst(at: THREE.Vector3, color: number, n = 16, power = 14) {
    for (let i = 0; i < n; i++) {
      const s = this.bitState[this.bitNext];
      s.p.copy(at);
      s.v.set((Math.random() - 0.5) * power, Math.random() * power * 1.1 + 4, (Math.random() - 0.5) * power);
      s.life = 0.9 + Math.random() * 0.6;
      s.s = 0.4 + Math.random() * 0.75;
      this.bits.setColorAt(this.bitNext, this.c1.setHex(i % 3 === 0 && color !== 0xffffff ? 0xffffff : color));
      this.bitNext = (this.bitNext + 1) % this.bitState.length;
    }
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
  }

  /** Fait bondir un étal et jaillir ses couleurs. */
  cheer(id: PickId) {
    const p = this.pickables.get(id);
    if (!p || id === "canigou") return;
    if (!this.hops.some((h) => h.obj === p.obj)) this.hops.push({ obj: p.obj, t: 0, base: p.obj.position.y });
    const product = PRODUCTS.find((q) => q.id === id);
    this.burst(p.anchor.clone().setY(Math.min(p.anchor.y, 40) - 6), product?.accent ?? 0xf0b429, 22, 18);
  }

  /* ---------------------------------------------------------------- */
  /* Commandes                                                         */
  /* ---------------------------------------------------------------- */

  setScroll(u: number) {
    this.uGoal = u;
  }
  /** Place la scène sans transition (premier affichage, ancre). */
  snap() {
    this.u = this.lastU = this.uGoal;
    this.goal(this.u, this.pos, this.tgt);
    this.hours = timeAt(this.u);
    this.shift.copy(this.shiftGoal);
  }
  setShift(x: number, y: number) {
    this.shiftGoal.set(x, y);
  }
  setHours(h: number | null) {
    this.manualHours = h;
  }
  getHours() {
    return this.hours;
  }
  setSnow(level: SnowLevel) {
    this.snowLevel = level;
  }
  setExplore(on: boolean) {
    if (on === this.explore) return;
    this.explore = on;
    this.canvas.style.touchAction = on ? "none" : "pan-y";
    this.canvas.style.cursor = on ? "grab" : "";
    if (on) {
      this.dragYaw = 0;
      const portrait = this.w / this.h < 0.9;
      this.fly(new THREE.Vector3(portrait ? 56 : 64, portrait ? 104 : 74, portrait ? 176 : 138), new THREE.Vector3(-2, 8, 10), 1.8);
    } else {
      this.flight = null;
      this.controls.enabled = false;
      this.manualHours = null;
      this.pos.copy(this.camera.position);
      this.tgt.copy(this.controls.target);
    }
  }
  focus(id: PickId) {
    const p = this.pickables.get(id);
    if (!p || !this.explore) return;
    this.focused = PRODUCTS.findIndex((q) => q.id === id);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.fov / 2)) * (this.w / this.h);
    const dir = p.view.clone().sub(p.look);
    const need = p.hw / tan;
    if (need > dir.length()) dir.setLength(Math.min(need, dir.length() * 1.9));
    this.fly(p.look.clone().add(dir), p.look.clone(), 1.5);
  }
  /** Déplacement au clavier en exploration. */
  nudge(yaw: number, zoom: number) {
    if (!this.explore || this.flight) return;
    const o = this.camera.position.clone().sub(this.controls.target);
    o.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    o.setLength(THREE.MathUtils.clamp(o.length() * zoom, 22, 330));
    this.camera.position.copy(this.controls.target).add(o);
  }
  private fly(p: THREE.Vector3, t: THREE.Vector3, d: number) {
    this.controls.enabled = false;
    this.flight = {
      p0: this.camera.position.clone(),
      t0: this.tgt.clone(),
      p1: p,
      t1: t,
      k: 0,
      d: this.calm ? 0.01 : d,
    };
  }

  capture(): HTMLCanvasElement {
    this.render(0);
    const out = document.createElement("canvas");
    out.width = this.canvas.width;
    out.height = this.canvas.height;
    out.getContext("2d")!.drawImage(this.canvas, 0, 0);
    return out;
  }

  resize() {
    this.w = window.innerWidth;
    // hauteur stable sur mobile malgré la barre d'adresse
    this.h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    if (this.composer) {
      this.composer.setPixelRatio(this.dpr);
      this.composer.setSize(this.w, this.h);
    }
    this.camera.aspect = this.w / this.h;
    if (this.glowMat) this.glowMat.uniforms.uH.value = this.h * this.dpr;
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      // le premier horodatage peut précéder start() : jamais de temps négatif
      const raw = Math.max(0, now - this.last);
      const dt = Math.min(0.06, raw / 1000);
      this.last = now;
      this.adapt(raw);
      this.step(dt);
      this.render(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  dispose() {
    this.stop();
    this.cleanups.forEach((f) => f());
    this.controls.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.renderer.dispose();
  }

  /** Baisse la résolution si la machine peine. */
  private adapt(ms: number) {
    if (this.forceHigh || ms > 400) return;
    this.slow = this.slow * 0.96 + (ms > 30 ? 1 : 0) * 0.04;
    if (this.slow > 0.75 && this.dpr > 0.8) {
      this.dpr = Math.max(0.8, this.dpr * 0.8);
      this.slow = 0;
      this.resize();
    }
  }

  /* ---------------------------------------------------------------- */
  /* Boucle                                                            */
  /* ---------------------------------------------------------------- */

  private goal(u: number, p: THREE.Vector3, t: THREE.Vector3) {
    p.set(TR.px(u), TR.py(u), TR.pz(u));
    t.set(TR.tx(u), TR.ty(u), TR.tz(u));
    this.hw = TR.hw(u);
    const base = TR.fov(u);
    // Cadre étroit : on élargit le champ, puis on recule.
    const aspect = this.w / this.h;
    const d = p.distanceTo(t);
    const need = Math.atan(this.hw / d / aspect);
    const half = THREE.MathUtils.degToRad(base / 2);
    const cap = THREE.MathUtils.degToRad(29);
    const useHalf = Math.min(cap, Math.max(half, need));
    const k = Math.tan(need) / Math.tan(useHalf);
    if (k > 1) {
      const x0 = p.x;
      const y0 = p.y;
      p.sub(t).multiplyScalar(k).add(t);
      // Entre les étals, on recule le long de l'allée plutôt qu'à travers les barnums.
      const w = THREE.MathUtils.smoothstep(u, 1.86, 2.02) * (1 - THREE.MathUtils.smoothstep(u, 3.62, 3.9));
      if (w > 0) {
        const x = THREE.MathUtils.clamp(x0, -8.5, 8.5);
        const y = y0 + (k - 1) * 3;
        const dz = Math.sqrt(Math.max(25, (d * k) ** 2 - (x - t.x) ** 2 - (y - t.y) ** 2));
        p.set(THREE.MathUtils.lerp(p.x, x, w), THREE.MathUtils.lerp(p.y, y, w), THREE.MathUtils.lerp(p.z, t.z + dz, w));
      }
    }
    this.fov = THREE.MathUtils.radToDeg(useHalf * 2);
  }

  private step(dt: number) {
    this.time += dt;
    shared.uTime.value = this.time;
    const ease = 1 - Math.exp(-dt * (this.calm ? 30 : 5.5));

    this.u += (this.uGoal - this.u) * ease;
    const du = this.u - this.lastU;
    this.lastU = this.u;

    // Heure
    const hTarget = this.manualHours ?? timeAt(this.u);
    this.hours += (hTarget - this.hours) * Math.min(1, ease * 1.2);
    const night = this.applyLight(this.hours);
    // Scintillement très léger de l'éclat des ampoules (calmé si reduced-motion)
    if (!this.calm) shared.uGlow.value *= 0.97 + 0.03 * Math.sin(this.time * 6.3) + 0.012 * Math.sin(this.time * 17.7);

    // Titre : les blocs fondent en neige
    const dis = THREE.MathUtils.clamp((this.u - 0.08) / 0.72, 0, 1);
    this.titleMat.build.value = dis;
    this.titleGroup.visible = dis < 0.995 && !this.explore;
    if (!this.calm) this.titleGroup.position.y = 66 + Math.sin(this.time * 0.7) * 0.9;

    // Étals : montage bloc par bloc
    const p = this.explore ? 1 : THREE.MathUtils.clamp((this.u - 0.72) / 1.0, 0, 1);
    this.stallMats.forEach((m, i) => {
      const k = THREE.MathUtils.clamp(p * 1.9 - (i / 10) * 0.9, 0, 1);
      m.build.value += (k - m.build.value) * (this.explore ? ease * 0.6 : 1);
      const vis = m.build.value > 0.001;
      this.stalls[i].visible = vis;
      const pop = THREE.MathUtils.clamp((m.build.value - 0.9) * 10, 0, 1);
      this.sellers[i].visible = pop > 0.01;
      this.sellers[i].scale.set(1, pop, 1);
      if (!this.calm) this.sellers[i].rotation.y = Math.sin(this.time * 0.9 + i * 1.7) * 0.32;
    });
    if (this.stallGlow) this.stallGlow.visible = p > 0.96;

    // Neige
    const L = this.snowLevel;
    const dens = [0.2, 0.6, 1][L];
    this.density += (dens - this.density) * ease * 0.6;
    const cover = [0.22, 0.85, 1.55][L];
    shared.uSnow.value += (cover - shared.uSnow.value) * Math.min(1, dt * 0.9);
    this.gust *= Math.exp(-dt * 2.2);
    this.wind += ((L === 2 ? 26 : 3) + this.gust - this.wind) * Math.min(1, dt * 2);
    this.windX += this.wind * dt * (this.calm ? 0.2 : 1);
    const speed = (this.calm ? 2.5 : [7, 9, 19][L]) + (this.calm ? 0 : Math.min(120, (Math.abs(du) / Math.max(dt, 0.001)) * 70));
    this.fall += speed * dt;
    const su = this.snowMat.uniforms;
    su.uFall.value = this.fall;
    su.uWind.value = this.windX;
    su.uDensity.value = this.density;
    su.uStretch.value += (Math.min(2.2, speed / 50) * (speed > 30 ? 1 : 0) - su.uStretch.value) * Math.min(1, dt * 5);

    // Lampe d'étal
    const at = Math.floor((this.u - 2) * 10 + 0.02);
    const lit = this.explore ? this.focused : at >= 0 && at < 10 ? at : -1;
    if (lit >= 0) {
      const s = STALL_POS[lit];
      this.v1.set(s.side * 6, 9, s.z + 3);
      if (this.keyLamp.intensity < 1) this.keyLamp.position.copy(this.v1);
      else this.keyLamp.position.lerp(this.v1, ease);
    }
    this.keyLamp.intensity += ((lit >= 0 ? 16 : 0) - this.keyLamp.intensity) * ease;

    this.movePeople(dt);
    this.moveThings(dt, night);
    this.moveBits(dt);
    this.moveCamera(dt, ease);
    this.onFrame(this.hours, this.u);
  }

  private applyLight(h: number) {
    let i = 0;
    while (i < LIGHT.length - 2 && h > LIGHT[i + 1].h) i++;
    const a = LIGHT[i];
    const b = LIGHT[i + 1];
    const k = THREE.MathUtils.clamp((h - a.h) / (b.h - a.h), 0, 1);
    const mix = (x: number, y: number) => x + (y - x) * k;
    const col = (x: number, y: number, out: THREE.Color) => out.copy(this.c1.setHex(x)).lerp(this.c2.setHex(y), k);
    const u = this.sky.material.uniforms;
    col(a.top, b.top, u.top.value);
    col(a.mid, b.mid, u.mid.value);
    col(a.low, b.low, u.low.value);
    col(a.fog, b.fog, this.fog.color);
    col(a.sun, b.sun, this.sun.color);
    col(a.sky, b.sky, this.hemi.color);
    col(a.ground, b.ground, this.hemi.groundColor);
    this.sun.intensity = mix(a.si, b.si);
    this.hemi.intensity = mix(a.hi, b.hi);
    this.v1.set(mix(a.dir[0], b.dir[0]), mix(a.dir[1], b.dir[1]), mix(a.dir[2], b.dir[2])).normalize();
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.v1, 300);
    this.fog.near = mix(a.fogNear, b.fogNear);
    this.fog.far = mix(a.fogFar, b.fogFar);
    const night = mix(a.night, b.night);
    // Rebond au sol : depuis l'opposé du soleil, teinte chaude du terrain
    this.bounce.color.copy(this.hemi.groundColor);
    this.bounce.intensity = this.sun.intensity * 0.16 * (1 - night * 0.55);
    this.bounce.position.set(10 - this.v1.x * 170, 38, 8 - this.v1.z * 170);
    // Halo solaire accroché au ciel
    u.uSunDir.value.copy(this.v1);
    u.uSunCol.value.copy(this.sun.color);
    u.uSunI.value = THREE.MathUtils.clamp(this.sun.intensity / 2.6, 0.06, 1.25) * (1 - night * 0.5);
    // Post-traitement : bloom pour les sources, teinte/vignette selon l'heure
    if (this.bloomPass) this.bloomPass.strength = 0.1 + night * 0.3;
    if (this.gradePass) {
      this.gradePass.uniforms.uTint.value.setRGB(1.04 - 0.09 * night, 1.0 - 0.01 * night, 0.96 + 0.09 * night);
      this.gradePass.uniforms.uVig.value = 0.15 + 0.13 * night;
    }
    shared.uGlow.value = 0.32 + night * 0.95;
    this.lamps.forEach((l) => (l.intensity = night * 105 * l.userData.k));
    this.glowMat.uniforms.uK.value = 0.12 + night * 0.88;
    this.stars.material.opacity = Math.max(0, night - 0.45) * 1.7;
    this.stars.visible = night > 0.46;
    this.snowMat?.uniforms.uTint.value.setRGB(1, 1, 1).lerp(this.c1.setHex(0xbfd6f5), night * 0.4);
    return night;
  }

  private movePeople(dt: number) {
    for (const w of this.walkers) {
      const target = this.hours > w.from ? 1 : 0;
      const g = w.root.userData;
      g.k = (g.k ?? 0) + (target - (g.k ?? 0)) * Math.min(1, dt * 5);
      if (g.s === undefined) g.s = w.root.scale.x;
      w.root.visible = g.k > 0.02;
      if (!w.root.visible) continue;
      // ceux qui passent entre l'objectif et l'étal présenté s'effacent
      const hide = !this.explore && this.blocks(w.x, w.z) ? 0 : 1;
      g.c = (g.c ?? hide) + (hide - (g.c ?? hide)) * Math.min(1, dt * 9);
      w.root.visible = g.c > 0.03;
      w.root.scale.setScalar(Math.max(0.001, g.s * g.k * g.c));
      let swing = 0;
      if (w.ring !== undefined) {
        w.ring += dt * (this.calm ? 0.06 : 0.32);
        const r = 25;
        w.x = Math.cos(w.ring) * r;
        w.z = -40 + Math.sin(w.ring) * r * 0.82;
        w.root.position.set(w.x, 0.4 + Math.abs(Math.sin(this.time * 5 + w.phase)) * (this.calm ? 0 : 1.1), w.z);
        w.root.rotation.y = -w.ring;
        swing = Math.sin(this.time * 9 + w.phase) * 0.6;
      } else {
        const dx = w.tx - w.x;
        const dz = w.tz - w.z;
        const d = Math.hypot(dx, dz);
        if (w.wait > 0) {
          w.wait -= dt;
          if (w.wait <= 0) {
            const s = STALL_POS[Math.floor(Math.random() * STALL_POS.length)];
            if (Math.random() < 0.66) {
              w.tx = s.side * (8.2 + Math.random() * 1.4);
              w.tz = s.z + (Math.random() - 0.5) * 13;
            } else {
              w.tx = (Math.random() - 0.5) * 12;
              w.tz = Math.random() < 0.5 ? 88 : -4 - Math.random() * 3;
            }
          }
        } else if (d < 0.5) {
          w.wait = 1.5 + Math.random() * 5;
          if (Math.abs(w.x) > 7) w.face = w.x > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          const v = Math.min(d, w.speed * dt);
          w.x += (dx / d) * v;
          w.z += (dz / d) * v;
          w.face = Math.atan2(dx, dz);
          swing = Math.sin(this.time * w.speed * 1.35 + w.phase) * 0.62;
        }
        let dr = w.face - w.root.rotation.y;
        dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        w.root.rotation.y += dr * Math.min(1, dt * 7);
        w.root.position.set(w.x, 0.4 + Math.abs(swing) * 0.5, w.z);
      }
      w.legs[0].rotation.x = swing;
      w.legs[1].rotation.x = -swing;
    }
  }

  /** Vrai si le passant se trouve dans le champ, devant l'étal présenté. */
  private blocks(x: number, z: number) {
    const cx = this.camera.position.x;
    const cz = this.camera.position.z;
    if (Math.hypot(x - cx, z - cz) < 10) return true;
    if (this.u < 1.97 || this.u > 3.95) return false;
    const i = THREE.MathUtils.clamp(Math.floor((this.u - 2) * 10), 0, 9);
    const s = STALL_POS[i];
    // étal présenté, puis le Père Noël au pied du sapin
    const tree = this.u > 3.02;
    const dx = (tree ? 3 : s.side * 14) - cx;
    const dz = (tree ? -14 : s.z) - cz;
    const L = Math.hypot(dx, dz) || 1;
    const t = ((x - cx) * dx + (z - cz) * dz) / (L * L);
    const off = Math.abs((x - cx) * dz - (z - cz) * dx) / L;
    return t > -0.3 && t < 1 && off < 5 + Math.max(0, t) * (tree ? 9 : 7);
  }

  private moveThings(dt: number, night: number) {
    // Fanions qui vibrent dans le vent (amplitude liée aux bourrasques)
    if (!this.calm) {
      const k = 0.35 + Math.min(1, Math.abs(this.wind) / 24);
      for (const b of this.buntings) {
        b.m.rotation.x = Math.sin(this.time * 1.7 + b.ph) * 0.045 * k;
        b.m.rotation.z = Math.sin(this.time * 1.13 + b.ph * 1.3) * 0.02 * k;
      }
    }
    if (!this.calm)
      for (const m of this.movers) {
        m.obj.position.x += m.v * dt;
        if (m.obj.position.x > 330) m.obj.position.x = -330;
        if (m.obj.position.x < -330) m.obj.position.x = 330;
      }
    const cyc = this.calm ? 0.42 : (this.time * 0.045 + 0.3) % 1;
    this.sleigh.visible = night > 0.55 && !this.explore ? true : night > 0.55;
    this.sleigh.position.set(-330 + cyc * 660, 130 + Math.sin(cyc * Math.PI) * 12 + Math.sin(this.time * 2) * 0.8, -70);
    this.sleigh.rotation.z = Math.cos(cyc * Math.PI) * 0.14;

    // Horloge du clocher
    this.hands[0].rotation.z = -((this.hours % 12) / 12) * Math.PI * 2;
    this.hands[1].rotation.z = -(this.hours % 1) * Math.PI * 2;

    // Vapeur : paëlla et choucroute
    const src = [4, 7].map((i) => this.stalls[i].position);
    const open = this.stallMats[7].build.value > 0.98;
    for (let i = 0; i < 26; i++) {
      const s = src[i % 2];
      const k = (this.time * 0.28 + hash(i, 3)) % 1;
      const side = Math.sign(s.x);
      this.dummy.position.set(
        s.x - side * 3.5 + Math.sin(k * 6 + i) * 1.2,
        7 + k * 11,
        s.z + (i % 2 ? 1 : -1) * side * 3 * (i % 2 ? -1 : 1) * 0.6 + (hash(i, 5) - 0.5) * 5,
      );
      this.dummy.rotation.set(0, k * 3, 0);
      this.dummy.scale.setScalar(open ? Math.sin(k * Math.PI) * (0.7 + hash(i, 7)) : 0);
      this.dummy.updateMatrix();
      this.steam.setMatrixAt(i, this.dummy.matrix);
    }
    this.steam.instanceMatrix.needsUpdate = true;

    // Bonds
    this.hops = this.hops.filter((h) => {
      h.t += dt * 1.9;
      const k = Math.min(1, h.t);
      h.obj.position.y = h.base + Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k) * 5;
      const q = Math.sin(k * Math.PI * 4) * (1 - k) * 0.09;
      h.obj.scale.set(1 - q, 1 + q, 1 - q);
      if (k >= 1) {
        h.obj.position.y = h.base;
        h.obj.scale.setScalar(1);
        return false;
      }
      return true;
    });
  }

  private moveBits(dt: number) {
    this.balls = this.balls.filter((b) => {
      b.k += dt / b.d;
      const k = Math.min(1, b.k);
      b.m.position.lerpVectors(b.a, b.b, k);
      b.m.position.y += Math.sin(k * Math.PI) * 9 * Math.min(1, b.d);
      b.m.rotation.set(k * 9, k * 7, 0);
      if (k < 1) return true;
      this.scene.remove(b.m);
      b.m.geometry.dispose();
      (b.m.material as THREE.Material).dispose();
      this.burst(b.b, 0xffffff, 18, 15);
      if (b.id) this.cheer(b.id);
      else if (b.b.y < 1 && this.splats) {
        this.dummy.position.set(b.b.x, 0.7, b.b.z);
        this.dummy.rotation.set(0, Math.random() * 3, 0);
        this.dummy.scale.set(2.6 + Math.random() * 1.6, 0.9, 2.6 + Math.random() * 1.6);
        this.dummy.updateMatrix();
        this.splats.setMatrixAt(this.splatNext, this.dummy.matrix);
        this.splats.instanceMatrix.needsUpdate = true;
        this.splatNext = (this.splatNext + 1) % 48;
      }
      return false;
    });
    let dirty = false;
    this.bitState.forEach((s, i) => {
      if (s.life <= 0) return;
      dirty = true;
      s.life -= dt;
      s.v.y -= 34 * dt;
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < 0.7) {
        s.p.y = 0.7;
        s.v.multiplyScalar(0.4);
        s.v.y = Math.abs(s.v.y) * 0.5;
      }
      this.dummy.position.copy(s.p);
      this.dummy.rotation.set(s.life * 6, s.life * 4, 0);
      this.dummy.scale.setScalar(Math.max(0, Math.min(1, s.life * 2.5)) * s.s);
      this.dummy.updateMatrix();
      this.bits.setMatrixAt(i, this.dummy.matrix);
    });
    if (dirty) this.bits.instanceMatrix.needsUpdate = true;
  }

  private moveCamera(dt: number, ease: number) {
    const cam = this.camera;
    this.shift.lerp(this.shiftGoal, ease * 0.7);
    if (this.explore) {
      this.fov += (42 - this.fov) * ease;
      if (this.flight) {
        const f = this.flight;
        f.k = Math.min(1, f.k + dt / f.d);
        const e = f.k < 0.5 ? 4 * f.k ** 3 : 1 - (-2 * f.k + 2) ** 3 / 2;
        cam.position.lerpVectors(f.p0, f.p1, e);
        cam.position.y += Math.sin(e * Math.PI) * 6;
        this.controls.target.lerpVectors(f.t0, f.t1, e);
        cam.lookAt(this.controls.target);
        this.tgt.copy(this.controls.target);
        if (f.k >= 1) {
          this.flight = null;
          this.controls.enabled = true;
        }
      } else {
        this.controls.enabled = true;
        this.controls.update();
        // garder la visite au-dessus de la place
        const t = this.controls.target;
        t.set(THREE.MathUtils.clamp(t.x, -130, 150), THREE.MathUtils.clamp(t.y, 2, 110), THREE.MathUtils.clamp(t.z, -300, 130));
        if (cam.position.y < 4) cam.position.y = 4;
        this.tgt.copy(t);
      }
      return;
    }
    const gp = this.v1;
    const gt = new THREE.Vector3();
    this.goal(this.u, gp, gt);
    const settle = this.calm ? 1 : 1 - Math.exp(-dt * 7);
    this.pos.lerp(gp, settle);
    this.tgt.lerp(gt, settle);
    if (!this.drag.on) this.dragYaw *= Math.exp(-dt * 2.4);
    this.pointerS.lerp(this.pointer, Math.min(1, dt * 3));
    const o = this.pos.clone().sub(this.tgt);
    const amp = this.calm || this.low ? 0 : 0.045;
    o.applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.dragYaw - this.pointerS.x * amp);
    o.y -= this.pointerS.y * o.length() * amp * 0.5;
    cam.position.copy(this.tgt).add(o);
    if (cam.position.y < 4) cam.position.y = 4;
    this.controls.target.copy(this.tgt);
    cam.lookAt(this.tgt);
  }

  private render(_dt: number) {
    const cam = this.camera;
    cam.fov = this.fov;
    cam.setViewOffset(this.w, this.h, -this.shift.x * this.w, this.shift.y * this.h, this.w, this.h);
    cam.updateMatrixWorld();
    this.sky.position.copy(cam.position);
    this.stars.position.copy(cam.position);
    this.snowMat.uniforms.uCam.value.copy(cam.position);
    this.frame++;
    // Ombres rafraîchies à chaque image sur machine capable (la version
    // toutes les 2 images faisait « marcher » les ombres des passants) ;
    // une image sur deux en mode low.
    if (!this.low || this.frame % 2 === 0 || this.frame < 4) this.renderer.shadowMap.needsUpdate = true;
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, cam);
    if (this.onPins) {
      const pins: PinState[] = [];
      this.pickables.forEach((p, id) => {
        const v = this.v1.copy(p.anchor).project(cam);
        pins.push({
          id,
          x: (v.x * 0.5 + 0.5) * this.w,
          y: (-v.y * 0.5 + 0.5) * this.h,
          depth: cam.position.distanceTo(p.anchor),
          visible: v.z < 1 && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.96,
        });
      });
      this.onPins(pins);
    }
  }
}
