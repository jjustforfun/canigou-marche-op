import * as THREE from "three";

/* ------------------------------------------------------------------ */
/* Bruit déterministe                                                  */
/* ------------------------------------------------------------------ */

export function hash(x: number, y = 0, z = 0): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

export function noise2(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, y: number, oct = 4): number {
  let s = 0;
  let a = 0.5;
  let f = 1;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x * f + i * 17.3, y * f - i * 9.1);
    a *= 0.5;
    f *= 2.03;
  }
  return s;
}

/* ------------------------------------------------------------------ */
/* Couleurs                                                            */
/* ------------------------------------------------------------------ */

const linearCache = new Map<number, [number, number, number]>();
const tmpColor = new THREE.Color();
function linear(hex: number): [number, number, number] {
  let c = linearCache.get(hex);
  if (!c) {
    tmpColor.setHex(hex);
    c = [tmpColor.r, tmpColor.g, tmpColor.b];
    linearCache.set(hex, c);
  }
  return c;
}

/* ------------------------------------------------------------------ */
/* Grille de voxels                                                    */
/* ------------------------------------------------------------------ */

interface Cell {
  x: number;
  y: number;
  z: number;
  c: number;
  glow: number;
  snow: boolean;
}

const keyOf = (x: number, y: number, z: number) =>
  ((x + 512) * 1024 + (z + 512)) * 512 + (y + 32);

const FACES: { n: number[]; u: number[]; v: number[] }[] = [
  { n: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
  { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
  { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { n: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
];
const CORNERS = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
/**
 * Multiplicateurs d'occlusion ambiante par sommet (0 = coin très occlus).
 * Le contraste a été renforcé : l'AO est appliqué dans le shader du matériau
 * (voir plus bas), ce qui permet d'en régler l'intensité via `shared.uAO`.
 */
const AO = [0.4, 0.62, 0.84, 1];

export class Vox {
  cells = new Map<number, Cell>();

  set(x: number, y: number, z: number, c: number, glow = 0, snow = false) {
    x = Math.round(x);
    y = Math.round(y);
    z = Math.round(z);
    this.cells.set(keyOf(x, y, z), { x, y, z, c, glow, snow });
    return this;
  }
  has(x: number, y: number, z: number) {
    return this.cells.has(keyOf(x, y, z));
  }
  del(x: number, y: number, z: number) {
    this.cells.delete(keyOf(x, y, z));
  }
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    c: number | ((x: number, y: number, z: number) => number | null),
    glow = 0,
  ) {
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const col = typeof c === "function" ? c(x, y, z) : c;
          if (col !== null) this.set(x, y, z, col, glow);
        }
    return this;
  }
  disc(cx: number, y: number, cz: number, r: number, c: number, glow = 0) {
    const R = Math.ceil(r);
    for (let x = -R; x <= R; x++)
      for (let z = -R; z <= R; z++)
        if (x * x + z * z <= r * r + 0.3) this.set(cx + x, y, cz + z, c, glow);
    return this;
  }

  /** Dépose un voxel de neige sur les cellules à ciel ouvert. */
  snowfall(cover = 0.8, scale = 0.23, minY = 1) {
    const top = new Map<number, Cell>();
    for (const cell of this.cells.values()) {
      const k = (cell.x + 512) * 1024 + cell.z + 512;
      const t = top.get(k);
      if (!t || t.y < cell.y) top.set(k, cell);
    }
    for (const t of top.values()) {
      if (t.y < minY || t.glow > 0.5) continue;
      if (noise2(t.x * scale + 40, t.z * scale + t.y * 0.05 + 40) < cover)
        this.set(t.x, t.y + 1, t.z, 0xf4f9ff, 0, true);
    }
    return this;
  }

  build(opts: { assemble?: boolean; scale?: number; jitter?: number } = {}): THREE.BufferGeometry {
    const { assemble = false, scale = 1, jitter = 0.07 } = opts;
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const ext: number[] = []; // glow, snow
    const aoA: number[] = []; // occlusion ambiante par sommet (appliquée au shader)
    const voxA: number[] = []; // taille du voxel en unités d'objet (repérage des arêtes)
    const cellA: number[] = [];
    const idx: number[] = [];
    let n = 0;
    for (const cell of this.cells.values()) {
      const { x, y, z } = cell;
      const base = linear(cell.c);
      // Variation chromatique cohérente : basse fréquence (bruit continu,
      // « taches » douces) + très léger grain fin. L'ancien bruit blanc par
      // voxel donnait un aspect « sel et poivre » à distance.
      const coarse = (noise2(x * 0.33 + z * 0.21 + 13.7, y * 0.33 - z * 0.17 + 7.9) - 0.5) * 2 * jitter;
      const fine = (hash(x, y, z) - 0.5) * 2 * jitter * 0.3;
      const j = 1 + (coarse + fine) * (cell.snow ? 0.35 : 1);
      const rnd = hash(x + 91, y + 7, z + 33);
      for (const f of FACES) {
        const nx = x + f.n[0];
        const ny = y + f.n[1];
        const nz = z + f.n[2];
        if (!assemble && this.has(nx, ny, nz)) continue;
        const ao: number[] = [];
        for (const [su, sv] of CORNERS) {
          const s1 = this.has(nx + f.u[0] * su, ny + f.u[1] * su, nz + f.u[2] * su) ? 1 : 0;
          const s2 = this.has(nx + f.v[0] * sv, ny + f.v[1] * sv, nz + f.v[2] * sv) ? 1 : 0;
          const s3 = this.has(
            nx + f.u[0] * su + f.v[0] * sv,
            ny + f.u[1] * su + f.v[1] * sv,
            nz + f.u[2] * su + f.v[2] * sv,
          )
            ? 1
            : 0;
          const a = s1 && s2 ? 0 : 3 - s1 - s2 - s3;
          ao.push(a);
          const px = x + 0.5 * (f.n[0] + f.u[0] * su + f.v[0] * sv);
          const py = y + 0.5 + 0.5 * (f.n[1] + f.u[1] * su + f.v[1] * sv);
          const pz = z + 0.5 * (f.n[2] + f.u[2] * su + f.v[2] * sv);
          pos.push(px * scale, py * scale, pz * scale);
          nor.push(f.n[0], f.n[1], f.n[2]);
          col.push(base[0] * j, base[1] * j, base[2] * j);
          aoA.push(AO[a]);
          voxA.push(scale);
          ext.push(cell.glow, cell.snow && py > y + 0.5 ? scale : 0);
          if (assemble) cellA.push(x * scale, (y + 0.5) * scale, z * scale, rnd);
        }
        if (ao[0] + ao[2] > ao[1] + ao[3]) idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
        else idx.push(n + 1, n + 2, n + 3, n + 1, n + 3, n);
        n += 4;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("aExt", new THREE.Float32BufferAttribute(ext, 2));
    g.setAttribute("aAO", new THREE.Float32BufferAttribute(aoA, 1));
    g.setAttribute("aVoxS", new THREE.Float32BufferAttribute(voxA, 1));
    if (assemble) g.setAttribute("aCell", new THREE.Float32BufferAttribute(cellA, 4));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/* ------------------------------------------------------------------ */
/* Relief en colonnes (sol, montagne)                                  */
/* ------------------------------------------------------------------ */

export function heightfield(
  nx: number,
  nz: number,
  cell: number,
  height: (x: number, z: number) => number | null,
  color: (x: number, z: number, h: number, side: boolean) => number,
  floor = -4,
): THREE.BufferGeometry {
  const H = new Float32Array((nx + 2) * (nz + 2)).fill(floor);
  const at = (i: number, k: number) => H[(k + 1) * (nx + 2) + i + 1];
  const X = (i: number) => (i - nx / 2) * cell;
  const Z = (k: number) => (k - nz / 2) * cell;
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const h = height(X(i) + cell / 2, Z(k) + cell / 2);
      H[(k + 1) * (nx + 2) + i + 1] = h === null ? floor : h;
    }
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const aoA: number[] = [];
  const extA: number[] = [];
  const voxA: number[] = [];
  const idx: number[] = [];
  let n = 0;
  // `jit` module la couleur, `ao` l'occlusion par sommet (appliquée au shader).
  const quad = (p: number[][], nrm: number[], c: number, jit: number, ao: number[]) => {
    const l = linear(c);
    p.forEach((v, q) => {
      pos.push(v[0], v[1], v[2]);
      nor.push(nrm[0], nrm[1], nrm[2]);
      col.push(l[0] * jit, l[1] * jit, l[2] * jit);
      aoA.push(ao[q]);
      extA.push(0, 0);
      voxA.push(cell);
    });
    if (ao[0] + ao[2] > ao[1] + ao[3]) idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    else idx.push(n + 1, n + 2, n + 3, n + 1, n + 3, n);
    n += 4;
  };
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const h = at(i, k);
      if (h <= floor) continue;
      const x0 = X(i);
      const x1 = x0 + cell;
      const z0 = Z(k);
      const z1 = z0 + cell;
      const cx = x0 + cell / 2;
      const cz = z0 + cell / 2;
      // Variation cohérente à basse fréquence + grain fin (était : bruit blanc ±3,5 %)
      const j = 0.97 + noise2(i * 0.21 + 3.1, k * 0.19 + 9.4) * 0.055 + (hash(i, 3, k) - 0.5) * 0.02;
      const hi = (a: number, b: number) => (at(i + a, k + b) > h + 0.01 ? 1 : 0);
      const ao = (a: number, b: number) => {
        const s1 = hi(a, 0);
        const s2 = hi(0, b);
        return AO[s1 && s2 ? 0 : 3 - s1 - s2 - hi(a, b)];
      };
      quad(
        [
          [x0, h, z1],
          [x1, h, z1],
          [x1, h, z0],
          [x0, h, z0],
        ],
        [0, 1, 0],
        color(cx, cz, h, false),
        j,
        [ao(-1, 1), ao(1, 1), ao(1, -1), ao(-1, -1)],
      );
      const sc = color(cx, cz, h, true);
      const side = (nh: number, p: number[][], nrm: number[]) => {
        // pied de chaque strate assombri (coins bas à 0,62, haut libre)
        if (nh < h - 0.01) quad(p, nrm, sc, j, [0.62, 0.62, 1, 1]);
      };
      let b = at(i, k + 1);
      side(b, [[x0, b, z1], [x1, b, z1], [x1, h, z1], [x0, h, z1]], [0, 0, 1]);
      b = at(i, k - 1);
      side(b, [[x1, b, z0], [x0, b, z0], [x0, h, z0], [x1, h, z0]], [0, 0, -1]);
      b = at(i + 1, k);
      side(b, [[x1, b, z1], [x1, b, z0], [x1, h, z0], [x1, h, z1]], [1, 0, 0]);
      b = at(i - 1, k);
      side(b, [[x0, b, z0], [x0, b, z1], [x0, h, z1], [x0, h, z0]], [-1, 0, 0]);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute("aAO", new THREE.Float32BufferAttribute(aoA, 1));
  g.setAttribute("aExt", new THREE.Float32BufferAttribute(extA, 2));
  g.setAttribute("aVoxS", new THREE.Float32BufferAttribute(voxA, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/* ------------------------------------------------------------------ */
/* Matériaux                                                           */
/* ------------------------------------------------------------------ */

export const shared = {
  uGlow: { value: 1 },
  uSnow: { value: 1 },
  uTime: { value: 0 },
  /** Intensité de l'occlusion ambiante par sommet (0 = coupée, 1 = pleine) */
  uAO: { value: 0.92 },
};

type Mode = "static" | "assemble" | "dissolve";

const HEAD = /* glsl */ `
attribute vec2 aExt;
attribute float aAO;
attribute float aVoxS;
uniform float uSnow;
uniform float uBuild;
varying float vGlow;
varying float vAO;
varying float vVoxS;
varying vec3 vVoxObj;
varying vec3 vVoxNormO;
varying vec3 vVoxPosW;
varying vec3 vVoxNormW;
#ifdef VOX_CELL
attribute vec4 aCell;
#endif
`;

const BODY = /* glsl */ `
vec3 transformed = vec3(position);
vVoxObj = position;
vVoxNormO = normal;
vVoxS = aVoxS;
vAO = aAO;
transformed.y -= aExt.y * (1.0 - uSnow) * 0.86;
vGlow = aExt.x;
#ifdef VOX_ASSEMBLE
{
  float k = smoothstep(aCell.w * 0.68, aCell.w * 0.68 + 0.32, uBuild);
  float e = 1.0 - k;
  vec3 rel = transformed - aCell.xyz;
  float a = e * e * (aCell.w * 9.0 - 4.0);
  rel.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * rel.xz;
  vec3 away = vec3(sin(aCell.w * 61.0) * 16.0, 34.0 + aCell.w * 30.0, cos(aCell.w * 47.0) * 16.0);
  transformed = aCell.xyz + rel * min(k * 2.2, 1.004) + away * e * e;
}
#endif
#ifdef VOX_DISSOLVE
{
  float k = smoothstep(aCell.w * 0.55, aCell.w * 0.55 + 0.45, uBuild);
  vec3 rel = transformed - aCell.xyz;
  float a = k * (aCell.w * 14.0 - 7.0);
  rel.xy = mat2(cos(a), -sin(a), sin(a), cos(a)) * rel.xy;
  rel.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * rel.xz;
  vec3 away = vec3(sin(aCell.w * 61.0) * 70.0, -64.0 * k - 20.0 * aCell.w, 26.0 + cos(aCell.w * 47.0) * 60.0);
  transformed = aCell.xyz + rel * mix(1.0, 0.0, smoothstep(0.1, 1.0, k)) + away * k;
}
#endif
{
  // Position et normale monde (instancing compris) : servent au bruit
  // procédural et à la perturbation de normale dans le fragment shader.
  vec4 voxWP = vec4(transformed, 1.0);
  vec3 voxON = normal;
  #ifdef USE_INSTANCING
    voxWP = instanceMatrix * voxWP;
    voxON = mat3(instanceMatrix) * voxON;
  #endif
  vVoxPosW = (modelMatrix * voxWP).xyz;
  vVoxNormW = normalize(mat3(modelMatrix) * voxON);
}
`;

function patchVertex(shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, build: THREE.IUniform) {
  shader.uniforms.uSnow = shared.uSnow;
  shader.uniforms.uBuild = build;
  shader.uniforms.uAO = shared.uAO;
  shader.vertexShader = HEAD + shader.vertexShader.replace("#include <begin_vertex>", BODY);
}

/* ------------------------------------------------------------------ */
/* Détail de surface procédural (fragment)                              */
/* ------------------------------------------------------------------ */

/**
 * Injecté en tête du fragment shader couleur. Trois apports, tous deux
 * octaves de bruit de valeur (plan dominant selon la normale, façon
 * triplanaire simplifiée) :
 *  1. un albédo mottlé à basse fréquence + grain fin, qui casse les aplats ;
 *  2. un liseré clair sur les arêtes de voxels (le relief « usé » des bords,
 *     un chanfrein simulé), calculé dans l'espace voxel de l'objet ;
 *  3. des scintillements sur les surfaces claires peu saturées (la neige).
 * Tout est fondu selon la dérivée écran (`fwidth`) : à distance, le détail
 * s'éteint proprement au lieu de scintiller (anti-crénelage temporel).
 */
const FRAG_HEAD = /* glsl */ `
uniform float uGlow;
uniform float uAO;
varying float vGlow;
varying float vAO;
varying float vVoxS;
varying vec3 vVoxObj;
varying vec3 vVoxNormO;
varying vec3 vVoxPosW;
varying vec3 vVoxNormW;
float voxHash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float voxHash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float voxNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = voxHash2(i);
  float b = voxHash2(i + vec2(1.0, 0.0));
  float c = voxHash2(i + vec2(0.0, 1.0));
  float d = voxHash2(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
// Champ scalaire projeté sur le plan dominant de la normale n.
float voxField(vec3 p, vec3 n) {
  vec3 an = abs(n);
  vec2 q = (an.y >= an.x && an.y >= an.z) ? p.xz : (an.x >= an.z ? p.zy : p.xy);
  return voxNoise(q * 1.35) * 0.68 + voxNoise(q * 4.3 + 7.3) * 0.32;
}
`;

/** Après `color_fragment` : albédo, AO, arêtes usées, scintillement de neige. */
const DETAIL_ALBEDO = /* glsl */ `
  vec3 voxQ = vVoxObj / max(vVoxS, 1e-3);
  vec3 voxOPN = normalize(vVoxNormO);
  float voxFade = clamp(1.3 - length(fwidth(voxQ)) * 0.6, 0.0, 1.0);
  float voxN = voxField(voxQ * 0.9, voxOPN);
  float voxGrain = voxHash3(floor(voxQ * 2.0));
  float voxMottle = 1.0 + ((voxN - 0.5) * 0.17 + (voxGrain - 0.5) * 0.045) * voxFade;
  diffuseColor.rgb *= voxMottle;
  diffuseColor.rgb *= mix(1.0, vAO, uAO);
  // Liseré d'arête : clair sur le bord du voxel, comme un chanfrein usé.
  vec3 voxFd = abs(fract(voxQ + 0.5) - 0.5);
  float voxEX = smoothstep(0.17, 0.03, voxFd.x);
  float voxEY = smoothstep(0.17, 0.03, voxFd.y);
  float voxEZ = smoothstep(0.17, 0.03, voxFd.z);
  float voxEdge = max(voxEX * (1.0 - abs(voxOPN.x)), max(voxEY * (1.0 - abs(voxOPN.y)), voxEZ * (1.0 - abs(voxOPN.z))));
  diffuseColor.rgb *= 1.0 + voxEdge * 0.09 * voxFade;
  float voxLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  float voxSat = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)) - min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
  float voxSnow = smoothstep(0.6, 0.85, voxLum) * (1.0 - smoothstep(0.05, 0.22, voxSat));
  float voxSparkle = step(0.9985, voxHash3(floor(voxQ * 6.0))) * voxSnow * voxFade;
  diffuseColor.rgb += voxSparkle * 0.3;
`;

/**
 * Après `normal_fragment_begin` : micro-relief par perturbation de la
 * normale (bump procédural en espace monde). Le gradient est estimé par
 * deux échantillons le long des tangentes locales — pas de carte de
 * normales à charger, et le relief suit la géométrie existante.
 */
const DETAIL_NORMAL = /* glsl */ `
{
  vec3 voxWN = normalize(vVoxNormW);
  vec3 voxT1 = normalize(abs(voxWN.y) < 0.9 ? cross(voxWN, vec3(0.0, 1.0, 0.0)) : cross(voxWN, vec3(1.0, 0.0, 0.0)));
  vec3 voxT2 = cross(voxWN, voxT1);
  float voxEps = 0.16;
  float voxH0 = voxField(vVoxPosW * 1.35, voxWN);
  float voxHx = voxField((vVoxPosW + voxT1 * voxEps) * 1.35, voxWN);
  float voxHy = voxField((vVoxPosW + voxT2 * voxEps) * 1.35, voxWN);
  vec3 voxGrad = voxT1 * ((voxHx - voxH0) / voxEps) + voxT2 * ((voxHy - voxH0) / voxEps);
  vec3 voxWN2 = normalize(voxWN - voxGrad * 0.085 * voxFade);
  normal = normalize((viewMatrix * vec4(voxWN2, 0.0)).xyz);
}
`;

/** Après `roughnessmap_fragment` (PBR uniquement) : rugosité variée par le bruit. */
const DETAIL_ROUGHNESS = /* glsl */ `
  roughnessFactor = clamp(roughnessFactor + (voxN - 0.5) * 0.16 - voxSnow * 0.1 - voxEdge * 0.07, 0.3, 1.0);
`;

/** Après `emissivemap_fragment` : léger sheen rasant sur la neige. */
const DETAIL_SHEEN = /* glsl */ `
{
  vec3 voxV = normalize(vViewPosition);
  float voxFres = pow(1.0 - max(dot(normalize(normal), voxV), 0.0), 3.0);
  totalEmissiveRadiance += diffuseColor.rgb * voxSnow * voxFres * 0.09 * voxFade;
}
`;

export interface VoxMaterial {
  material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  depth?: THREE.MeshDepthMaterial;
  build: { value: number };
}

/**
 * Matériau voxel partagé par toute la scène.
 * - `pbr` (machines capables) : MeshStandardMaterial (roughness 0,92,
 *   metalness 0) + détail procédural complet (albedo mottlé, arêtes usées,
 *   micro-relief de normale, rugosité variée, sheen de neige).
 * - sinon : MeshLambertMaterial allégé, seule l'AO par sommet est appliquée
 *   au shader — le rendu reste proche pour un coût fragment très inférieur.
 * Dans les deux cas, l'AO n'est plus « cuite » dans la couleur des sommets :
 * elle est modulée par `shared.uAO`, donc réglable sans reconstruction.
 */
export function voxMaterial(mode: Mode = "static", pbr = true): VoxMaterial {
  const build = { value: 0 };
  const defines: Record<string, string> = {};
  if (mode !== "static") defines.VOX_CELL = "";
  if (mode === "assemble") defines.VOX_ASSEMBLE = "";
  if (mode === "dissolve") defines.VOX_DISSOLVE = "";

  const material: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial = pbr
    ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 })
    : new THREE.MeshLambertMaterial({ vertexColors: true });
  material.defines = { ...(material.defines ?? {}), ...defines };
  material.onBeforeCompile = (s) => {
    patchVertex(s, build);
    s.uniforms.uGlow = shared.uGlow;
    let frag = FRAG_HEAD + s.fragmentShader;
    if (pbr) {
      frag = frag
        .replace("#include <color_fragment>", "#include <color_fragment>\n" + DETAIL_ALBEDO)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n" + DETAIL_ROUGHNESS)
        .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n" + DETAIL_NORMAL)
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vGlow * uGlow;\n" + DETAIL_SHEEN,
        );
    } else {
      frag = frag
        .replace("#include <color_fragment>", "#include <color_fragment>\n diffuseColor.rgb *= mix(1.0, vAO, uAO);")
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vGlow * uGlow;",
        );
    }
    s.fragmentShader = frag;
  };
  material.customProgramCacheKey = () => `vox-${mode}-${pbr ? "pbr" : "lambert"}`;

  let depth: THREE.MeshDepthMaterial | undefined;
  if (mode !== "static") {
    depth = new THREE.MeshDepthMaterial();
    depth.defines = { ...(depth.defines ?? {}), ...defines };
    depth.onBeforeCompile = (s) => patchVertex(s, build);
    depth.customProgramCacheKey = () => `vox-depth-${mode}`;
  }
  return { material, depth, build };
}
