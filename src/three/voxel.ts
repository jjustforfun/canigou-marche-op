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
const AO = [0.52, 0.7, 0.86, 1];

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
    const cellA: number[] = [];
    const idx: number[] = [];
    let n = 0;
    for (const cell of this.cells.values()) {
      const { x, y, z } = cell;
      const base = linear(cell.c);
      const j = 1 + (hash(x, y, z) - 0.5) * 2 * jitter * (cell.snow ? 0.35 : 1);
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
          const m = (cell.glow > 0.5 ? 1 : AO[a]) * j;
          col.push(base[0] * m, base[1] * m, base[2] * m);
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
  const idx: number[] = [];
  let n = 0;
  const quad = (p: number[][], nrm: number[], c: number, m: number[]) => {
    const l = linear(c);
    p.forEach((v, q) => {
      pos.push(v[0], v[1], v[2]);
      nor.push(nrm[0], nrm[1], nrm[2]);
      col.push(l[0] * m[q], l[1] * m[q], l[2] * m[q]);
    });
    if (m[0] + m[2] > m[1] + m[3]) idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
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
      const j = 0.965 + hash(i, 3, k) * 0.07;
      const hi = (a: number, b: number) => (at(i + a, k + b) > h + 0.01 ? 1 : 0);
      const ao = (a: number, b: number) => {
        const s1 = hi(a, 0);
        const s2 = hi(0, b);
        return AO[s1 && s2 ? 0 : 3 - s1 - s2 - hi(a, b)] * j;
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
        [ao(-1, 1), ao(1, 1), ao(1, -1), ao(-1, -1)],
      );
      const sc = color(cx, cz, h, true);
      const side = (nh: number, p: number[][], nrm: number[]) => {
        if (nh < h - 0.01) quad(p, nrm, sc, [0.72 * j, 0.72 * j, j, j]);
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
};

type Mode = "static" | "assemble" | "dissolve";

const HEAD = /* glsl */ `
attribute vec2 aExt;
uniform float uSnow;
uniform float uBuild;
varying float vGlow;
#ifdef VOX_CELL
attribute vec4 aCell;
#endif
`;

const BODY = /* glsl */ `
vec3 transformed = vec3(position);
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
`;

function patchVertex(shader: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, build: THREE.IUniform) {
  shader.uniforms.uSnow = shared.uSnow;
  shader.uniforms.uBuild = build;
  shader.vertexShader = HEAD + shader.vertexShader.replace("#include <begin_vertex>", BODY);
}

export interface VoxMaterial {
  material: THREE.MeshLambertMaterial;
  depth?: THREE.MeshDepthMaterial;
  build: { value: number };
}

export function voxMaterial(mode: Mode = "static"): VoxMaterial {
  const build = { value: mode === "assemble" ? 0 : 0 };
  const defines: Record<string, string> = {};
  if (mode !== "static") defines.VOX_CELL = "";
  if (mode === "assemble") defines.VOX_ASSEMBLE = "";
  if (mode === "dissolve") defines.VOX_DISSOLVE = "";

  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  material.defines = { ...(material.defines ?? {}), ...defines };
  material.onBeforeCompile = (s) => {
    patchVertex(s, build);
    s.uniforms.uGlow = shared.uGlow;
    s.fragmentShader =
      "uniform float uGlow;\nvarying float vGlow;\n" +
      s.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n totalEmissiveRadiance += vColor.rgb * vGlow * uGlow;",
      );
  };
  material.customProgramCacheKey = () => `vox-${mode}`;

  let depth: THREE.MeshDepthMaterial | undefined;
  if (mode !== "static") {
    depth = new THREE.MeshDepthMaterial();
    depth.defines = { ...(depth.defines ?? {}), ...defines };
    depth.onBeforeCompile = (s) => patchVertex(s, build);
    depth.customProgramCacheKey = () => `vox-depth-${mode}`;
  }
  return { material, depth, build };
}
