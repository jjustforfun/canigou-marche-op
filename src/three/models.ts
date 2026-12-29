import { Vox, hash, noise2 } from "./voxel";
import type { ProductId } from "../data/content";

const WOOD = 0x9a6a3f;
const WOOD_D = 0x74492a;
const METAL = 0x8b959e;
const CANVAS = 0xf6efe2;
const SNOW = 0xf4f9ff;

export const BULBS = [0xffc862, 0xff6b5e, 0x5fd6c8, 0xffe9b0, 0x7db7ff];

/* ------------------------------------------------------------------ */
/* Personnages                                                         */
/* ------------------------------------------------------------------ */

export interface Look {
  skin: number;
  coat: number;
  pants: number;
  hat: number | null;
  scarf: number | null;
  hair: number;
  bag?: number;
  apron?: number;
}

const SKINS = [0xf0c4a0, 0xe0a67c, 0xc68a5e, 0x8d5a3b, 0xf5d0b3];
const COATS = [0x1f4e6b, 0xb8323c, 0x2f6b4f, 0xc98a2b, 0x5b4a7a, 0x3a3f4a, 0x0e8a84, 0x8a4b2f, 0xd8c7a8, 0x9c3f63];
const HATS = [0xc92f3a, 0x0e8a84, 0xf0b429, 0x2c4a6e, 0xe9e4da, 0x6d8b2f];
const HAIRS = [0x3a2518, 0x6b4226, 0xb98a4a, 0x1d1a1a, 0xb9b9bd];

export function randomLook(seed: number): Look {
  const r = (k: number) => hash(seed, k, 5);
  const pick = <T,>(a: T[], k: number) => a[Math.floor(r(k) * a.length)];
  return {
    skin: pick(SKINS, 1),
    coat: pick(COATS, 2),
    pants: pick([0x27303d, 0x3d3a45, 0x4a5a73, 0x5a4636], 3),
    hat: r(4) < 0.72 ? pick(HATS, 5) : null,
    scarf: r(6) < 0.7 ? pick(HATS, 7) : null,
    hair: pick(HAIRS, 8),
    bag: r(9) < 0.6 ? pick([0xc9a26a, 0xe8dcc3, 0x2f9e55, 0xb8323c], 10) : undefined,
  };
}

/** Personnage au demi-voxel (à construire avec scale 0.5). Pieds à y = 0, regard vers +z. */
export function personVox(p: Look, legs = false) {
  const v = new Vox();
  const shade = (c: number, k: number) => {
    const f = (s: number) => Math.min(255, Math.round(((c >> s) & 255) * k));
    return (f(16) << 16) | (f(8) << 8) | f(0);
  };
  if (legs)
    for (const x of [-3, 1]) {
      v.box(x, 0, -1, x + 2, 5, 1, p.pants);
      v.box(x, 0, -1, x + 2, 0, 2, 0x2a2320);
    }
  // manteau
  v.box(-4, 6, -2, 4, 14, 2, (x, y, z) => {
    if (z === 2 && x === 0) return y % 3 === 1 ? 0xf0dfb8 : shade(p.coat, 0.82);
    if (y === 6) return shade(p.coat, 0.8);
    return p.coat;
  });
  // bras
  for (const s of [-1, 1]) {
    v.box(s > 0 ? 5 : -6, 8, -1, s > 0 ? 6 : -5, 14, 1, shade(p.coat, 0.92));
    v.box(s > 0 ? 5 : -6, 7, -1, s > 0 ? 6 : -5, 7, 1, p.skin);
  }
  if (p.apron !== undefined) {
    v.box(-3, 5, 3, 3, 11, 3, p.apron);
    v.box(-2, 12, 3, 2, 13, 3, p.apron);
    v.box(-1, 7, 4, 1, 8, 4, shade(p.apron, 0.8));
  }
  if (p.bag !== undefined) {
    v.box(7, 1, -2, 8, 5, 3, p.bag);
    v.set(7, 6, -1, shade(p.bag, 0.7));
    v.set(7, 6, 1, shade(p.bag, 0.7));
    v.box(7, 6, 2, 8, 8, 2, 0x4d9a3a);
    v.box(7, 6, 0, 8, 6, 0, 0xe07a24);
  }
  // tête
  v.box(-3, 16, -3, 3, 21, 3, p.skin);
  v.box(-2, 15, -2, 2, 15, 2, p.skin);
  for (const x of [-2, 2]) v.box(x, 18, 3, x, 19, 3, 0x2a1c18);
  v.set(-3, 17, 3, shade(p.skin, 0.86) | 0x180000);
  v.set(3, 17, 3, shade(p.skin, 0.86) | 0x180000);
  v.box(-1, 17, 3, 1, 17, 3, 0xa8564a);
  v.set(0, 18, 4, shade(p.skin, 0.95));
  // cheveux
  v.box(-3, 17, -4, 3, 22, -4, p.hair);
  v.box(-4, 18, -4, -4, 21, 0, p.hair);
  v.box(4, 18, -4, 4, 21, 0, p.hair);
  if (p.hat !== null) {
    v.box(-4, 21, -4, 4, 22, 4, shade(p.hat, 0.78));
    v.box(-3, 23, -3, 3, 24, 3, (x, y, z) => ((x + z + y) % 4 === 0 ? 0xf6f1e6 : p.hat!));
    v.box(-2, 25, -2, 2, 25, 2, p.hat);
    v.box(-1, 26, -1, 1, 27, 1, 0xffffff);
  } else {
    v.box(-4, 21, -4, 4, 23, 2, p.hair);
    v.box(-3, 24, -3, 3, 24, 1, p.hair);
    v.box(-3, 21, 3, 1, 22, 3, p.hair);
  }
  if (p.scarf !== null) {
    v.box(-4, 14, -3, 4, 15, 3, (x) => (x % 3 === 0 ? shade(p.scarf!, 0.8) : p.scarf));
    v.box(1, 9, 3, 3, 13, 3, (_x, y) => (y === 9 ? 0xf6f1e6 : p.scarf));
  }
  return v;
}

export function leg(color: number) {
  const v = new Vox();
  v.box(-1, -6, -1, 1, -1, 1, color);
  v.box(-1, -6, -1, 1, -6, 2, 0x2a2320);
  return v;
}

/* ------------------------------------------------------------------ */
/* Étals                                                               */
/* ------------------------------------------------------------------ */

/** Produits de l'étal, au demi-voxel (scale 0.5). Plateau : x −16…16, z 4…10, y = 10. */
export function goods(id: ProductId, seed: number) {
  const v = new Vox();
  // guirlande sous le lambrequin
  for (let x = -17; x <= 17; x++) v.set(x, 22 - (x % 4 === 0 ? 0 : 1), 16, 0x274a38);
  for (let i = 0; i < 9; i++) {
    const x = -16 + i * 4;
    v.box(x, 20, 16, x, 21, 16, BULBS[(i + seed) % 5], 1);
  }
  const T = 10;
  const rnd = (a: number, b: number, c = 0) => hash(a + 11, b + 5, c + 3);
  const pick = (cols: number[], a: number, b: number, c = 0) => cols[Math.floor(rnd(a, b, c) * cols.length)];
  const wheel = (cx: number, y: number, cz: number, r: number, h: number, rind: number, paste: number, cut = false) => {
    for (let x = -r; x <= r; x++)
      for (let z = -r; z <= r; z++) {
        if (x * x + z * z > r * r + 1) continue;
        if (cut && x >= 0 && z >= 0) continue;
        for (let k = 0; k < h; k++) {
          const edge = x * x + z * z > (r - 1) * (r - 1);
          const face = cut && (x === -1 && z >= 0 || z === -1 && x >= 0);
          v.set(cx + x, y + k, cz + z, face ? (rnd(x, k, z) > 0.82 ? 0xd9a441 : paste) : edge || k === 0 ? rind : k === h - 1 ? rind : paste);
        }
      }
  };
  const tag = (x: number, z: number, y = T) => {
    v.set(x, y, z, 0x5a4a3a);
    v.box(x - 1, y + 1, z, x + 1, y + 2, z, (xx, yy) => (xx === x && yy === y + 1 ? 0x0c7c76 : 0xfff6e0));
  };
  const crate = (x0: number, z0: number, w: number, d: number, y: number) =>
    v.box(x0, y, z0, x0 + w - 1, y + 2, z0 + d - 1, (x, yy, z) => {
      const wall = x === x0 || x === x0 + w - 1 || z === z0 || z === z0 + d - 1;
      return wall ? (yy === y + 1 ? WOOD_D : 0xb98350) : 0x5f3f26;
    });
  /** Fruits ronds de 2×2×2 en pyramide */
  const pile = (x0: number, z0: number, w: number, d: number, y: number, cols: number[], leaf?: number) => {
    for (let lv = 0; lv < 3; lv++)
      for (let x = lv; x + 1 < w - lv; x += 2)
        for (let z = lv; z + 1 < d - lv; z += 2) {
          if (lv === 2 && rnd(x, z) < 0.35) continue;
          const c = pick(cols, x + x0, z, lv);
          v.box(x0 + x, y + lv * 2, z0 + z, x0 + x + 1, y + lv * 2 + 1, z0 + z + 1, c);
          if (leaf && rnd(z, x, lv) > 0.55) v.set(x0 + x, y + lv * 2 + 2, z0 + z, leaf);
        }
  };
  const bowl = (cx: number, cz: number, r: number, clay: number, cols: number[]) => {
    for (let x = -r; x <= r; x++)
      for (let z = -r; z <= r; z++) {
        const d = Math.hypot(x, z);
        if (d > r + 0.3) continue;
        const rim = d > r - 1;
        v.set(cx + x, T, cz + z, clay);
        v.set(cx + x, T + 1, cz + z, clay);
        if (rim) v.set(cx + x, T + 2, cz + z, clay);
        else {
          v.set(cx + x, T + 2, cz + z, pick(cols, x, z));
          if (d < r - 1.4) v.set(cx + x, T + 3, cz + z, pick(cols, z, x, 2));
          if (d < 1.2) v.set(cx + x, T + 4, cz + z, pick(cols, x, z, 4));
        }
      }
  };
  const plates = (x: number, z: number, n: number) => {
    for (let k = 0; k < n; k++) v.disc(x, T + k, z, 2, k % 2 ? 0xe3e9ee : 0xffffff);
  };
  switch (id) {
    case "fromage":
      wheel(-12, T, 7, 3, 3, 0xc98a2b, 0xf7dc8e);
      wheel(-12, T + 3, 7, 3, 3, 0xd9a441, 0xf9e6ab, true);
      wheel(-4, T, 6, 4, 4, 0xd9691c, 0xf2a33c, true);
      wheel(5, T, 7, 3, 2, 0xf4efe2, 0xfbf6e6);
      wheel(5, T + 2, 7, 3, 2, 0xf4efe2, 0xfbf6e6);
      wheel(5, T + 4, 7, 2, 2, 0xe6e1d2, 0xfbf6e6);
      wheel(13, T, 6, 3, 4, 0x6b5540, 0xf0d9a0, true);
      v.box(0, T, 9, 1, T + 1, 10, 0xb9cbd8);
      v.box(9, T, 9, 10, T + 1, 10, 0xf7dc8e);
      v.box(-8, T, 10, -7, T, 10, 0xf7dc8e);
      tag(-12, 11);
      tag(-4, 11);
      tag(5, 11);
      tag(13, 11);
      break;
    case "miel": {
      v.box(-16, T, 3, 16, T + 2, 6, WOOD);
      const jar = (x: number, y: number, z: number, c: number) => {
        v.box(x, y, z, x + 2, y + 3, z + 2, (a, b, d) => (b === y + 1 && d === z + 2 ? 0xfff3d0 : a === x && b === y + 3 ? 0xffe09a : c), 0.22);
        v.box(x, y + 4, z, x + 2, y + 4, z + 2, 0xf0e2b8);
      };
      for (let i = 0; i < 8; i++) jar(-16 + i * 4 + (i > 3 ? 1 : 0), T, 8, [0xf2a21c, 0xd9771a, 0xffb52e, 0xb85c14][i % 4]);
      for (let i = 0; i < 8; i++) if (i < 3 || i > 4) jar(-16 + i * 4 + (i > 3 ? 1 : 0), T + 3, 4, [0xb85c14, 0xffb52e, 0xf2a21c][i % 3]);
      for (let k = 0; k < 11; k++) {
        const r = [4, 4, 4, 4, 4, 4, 3, 3, 2, 1, 0][k];
        v.disc(0, T + 3 + k, 3, r, k % 2 ? 0xe8bb58 : 0xcf9434);
      }
      v.box(-1, T + 3, 7, 1, T + 4, 7, 0x3a2518);
      for (const [x, y, z] of [[5, 22, 8], [-6, 20, 9], [8, 18, 10]]) {
        v.set(x, y, z, 0xffc021);
        v.set(x + 1, y, z, 0x2a1c18);
        v.set(x, y + 1, z, 0xdff1fb);
      }
      break;
    }
    case "charcuterie":
      v.box(-16, 21, 9, 16, 21, 9, WOOD_D);
      for (let i = 0; i < 9; i++) {
        const x = -15 + i * 4 - (i > 4 ? 1 : 0);
        const len = 6 + Math.floor(rnd(i, 2) * 3);
        v.set(x, 20, 9, 0xe8d6b0);
        v.box(x, 20 - len, 9, x + 1, 19, 10, (a, y, z) => (rnd(a, y, z) > 0.6 ? 0xe0cbb9 : rnd(y, a, z) > 0.5 ? 0x9a3a32 : 0x842a27));
      }
      // panier de fuets
      v.box(-16, T, 4, -5, T + 2, 9, (x, y, z) => (x === -16 || x === -5 || z === 4 || z === 9 ? ((x + z + y) % 2 ? 0xc39a5e : 0x9a7340) : 0x6b4a2a));
      for (let z = 5; z <= 8; z++) for (let x = -15; x <= -6; x++) v.set(x, T + 2 + ((z >> 1) & 1), z, rnd(x, z) > 0.55 ? 0xe0cbb9 : 0x8e2f2b);
      // jambon
      v.box(-2, T, 5, 6, T, 8, WOOD);
      for (let x = -2; x <= 7; x++) {
        const r = x < 2 ? 2 : x < 5 ? 1.6 : 0.6;
        for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) if (Math.hypot(y, z) <= r + 0.2) v.set(x, T + 3 + y, 7 + z, x === -2 ? (Math.hypot(y, z) < 1.3 ? 0xd9584f : 0xf3dccb) : x > 5 ? 0xf3ead8 : 0x9c5a34);
      }
      wheel(12, T, 7, 3, 3, 0x9c3a34, 0xc4594f);
      v.box(9, T, 10, 14, T, 10, 0xf3dccb);
      tag(2, 11);
      tag(-10, 11);
      break;
    case "olives":
      [
        [0x9ab83f, 0x7d9c2e, 0xb1c85a],
        [0x2a2430, 0x3a3142, 0x1d1822],
        [0x7a3f68, 0x5c2f50, 0x8d5a78],
        [0x6f8f2f, 0xd8593a, 0xf0b429],
      ].forEach((c, i) => {
        bowl(-12 + i * 8, 8, 3, i % 2 ? 0xb9683f : 0xcf8250, c);
        tag(-12 + i * 8, 12, T);
      });
      v.box(-16, T, 3, 16, T + 1, 4, WOOD);
      for (let x = -15; x <= 13; x += 4) {
        v.box(x, T + 2, 3, x + 2, T + 5, 4, pick([0x8a9a3c, 0xe0b33c, 0x5c2f50, 0xc9583a], x, 1), 0.08);
        v.box(x, T + 6, 3, x + 2, T + 6, 4, 0xd9b45a);
      }
      break;
    case "paella": {
      const cx = -5;
      const cz = 5;
      for (let x = -9; x <= 9; x++)
        for (let z = -9; z <= 9; z++) {
          const d = Math.hypot(x, z);
          if (d > 8.6) continue;
          v.set(cx + x, T, cz + z, 0x33383f);
          if (d > 7.5) {
            v.set(cx + x, T + 1, cz + z, 0x4a525b);
            v.set(cx + x, T + 2, cz + z, 0x5d6771);
          } else {
            const r = rnd(x, z);
            v.set(cx + x, T + 1, cz + z, r < 0.1 ? 0x4d9a3a : r < 0.2 ? 0xd8402f : r < 0.6 ? 0xf2b52a : 0xe39c1e);
          }
        }
      v.box(cx - 11, T + 2, cz - 1, cx - 10, T + 2, cz + 1, 0xd9b45a);
      v.box(cx + 10, T + 2, cz - 1, cx + 11, T + 2, cz + 1, 0xd9b45a);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const x = Math.round(cx + Math.cos(a) * 5);
        const z = Math.round(cz + Math.sin(a) * 5);
        if (i % 2) {
          v.box(x, T + 2, z, x + 1, T + 2, z, 0xff8a5c);
          v.set(x + 1, T + 3, z, 0xff8a5c);
          v.set(x + 2, T + 2, z + 1, 0xe5593a);
        } else {
          v.box(x, T + 2, z, x + 1, T + 2, z + 1, 0x23252e);
          v.set(x, T + 3, z, 0xf0a04a);
        }
      }
      v.box(cx - 1, T + 2, cz - 1, cx + 1, T + 2, cz, 0xffe24a);
      plates(12, 7, 5);
      v.disc(12, T + 5, 7, 1, 0xf2b52a);
      v.set(13, T + 6, 7, 0xff8a5c);
      tag(8, 11);
      break;
    }
    case "oeufs": {
      const tray = (x0: number, y: number, z0: number, cols: number[]) => {
        v.box(x0, y, z0, x0 + 8, y, z0 + 5, 0x9d9486);
        for (let a = 0; a < 3; a++)
          for (let b = 0; b < 2; b++) {
            const c = pick(cols, a + x0, b, y);
            v.box(x0 + a * 3, y + 1, z0 + b * 3, x0 + a * 3 + 1, y + 2, z0 + b * 3 + 1, c);
          }
      };
      tray(-16, T, 5, [0xe8b48a, 0xf0c9a4]);
      tray(-16, T + 3, 5, [0xf7ead8, 0xffffff]);
      tray(-6, T, 5, [0xd9966a, 0xe8b48a]);
      // panier et poule
      v.box(4, T, 3, 15, T + 2, 10, (x, y, z) => (x === 4 || x === 15 || z === 3 || z === 10 ? ((x + y + z) % 2 ? 0xc39a5e : 0x9a7340) : 0xf0cf6a));
      for (const [x, z] of [[5, 9], [7, 9], [13, 9]]) v.box(x, T + 3, z, x + 1, T + 4, z, 0xf0c9a4);
      hen(v, 6, T + 3, 4);
      tag(-12, 12);
      break;
    }
    case "legumes":
      crate(-17, 4, 8, 7, T);
      pile(-16, 5, 6, 6, T + 2, [0xf08a1e, 0xff9f33, 0xe67a14], 0x3f8f3c);
      crate(-8, 4, 8, 7, T);
      for (const [x, z] of [[-7, 5], [-4, 5], [-7, 8], [-4, 8]])
        v.box(x, T + 2, z, x + 2, T + 4, z + 2, (a, y, b) => (y === T + 4 && a === x + 1 && b === z + 1 ? 0xd3e8a4 : (a + b + y) % 2 ? 0x7cb850 : 0x5b9a3c));
      crate(1, 4, 8, 7, T);
      pile(2, 5, 6, 6, T + 2, [0xd8263a, 0xe2483d, 0xc01f30], 0x4d9a3a);
      crate(10, 4, 8, 7, T);
      pile(11, 5, 6, 6, T + 2, [0xffd23c, 0xf6bd1f, 0xffe066]);
      // potirons au pied de l'étal
      for (const [x, r] of [[-11, 4], [-2, 3], [8, 4]]) {
        for (let a = -r; a <= r; a++)
          for (let y = 0; y < r + 2; y++)
            for (let b = -r; b <= r; b++) {
              const q = Math.hypot(a, (y - r / 2) * 1.2, b);
              if (q <= r + 0.2) v.set(x + a, y, 16 + b, Math.abs(a) % 2 ? 0xe06f1a : 0xf08a2a);
            }
        v.box(x, r + 1, 16, x, r + 3, 16, 0x5b7a3a);
      }
      tag(-13, 12);
      tag(5, 12);
      break;
    case "choucroute": {
      const cx = -7;
      const cz = 6;
      for (let y = 0; y < 7; y++)
        for (let x = -7; x <= 7; x++)
          for (let z = -7; z <= 7; z++) {
            const d = Math.hypot(x, z);
            if (d > 6.5) continue;
            if (d > 5.4 || y === 0) v.set(cx + x, T + y, cz + z, y === 6 ? 0xd5dde3 : y % 3 === 0 ? 0x8f9aa4 : 0xa9b4bd);
            else if (y === 5) v.set(cx + x, T + y, cz + z, rnd(x, z) > 0.5 ? 0xf6ebc0 : 0xe6d490);
            else if (y === 6 && d < 4.4 && rnd(z, x) > 0.35) v.set(cx + x, T + y, cz + z, rnd(x, z, 3) > 0.5 ? 0xf6ebc0 : 0xeadb9e);
          }
      v.box(cx - 4, T + 7, cz - 1, cx + 1, T + 8, cz, 0xc8543e);
      v.box(cx - 1, T + 7, cz + 2, cx + 3, T + 8, cz + 3, 0xdb7a5e);
      v.box(cx + 2, T + 7, cz - 3, cx + 3, T + 8, cz - 2, 0xf0d27a);
      v.box(cx - 3, T + 7, cz + 2, cx - 2, T + 7, cz + 3, 0xf3b9a6);
      plates(6, 7, 6);
      v.disc(6, T + 6, 7, 1, 0xf6ebc0);
      v.box(6, T + 7, 7, 7, T + 7, 7, 0xc8543e);
      v.box(12, T, 5, 14, T + 4, 7, 0xe8b93a);
      v.box(12, T + 5, 5, 14, T + 5, 7, 0xc92f3a);
      v.box(12, T + 1, 8, 14, T + 2, 8, 0xfff6e0);
      tag(1, 11);
      break;
    }
    case "bijoux":
      [
        [-12, 0xffd45a, 0xd8263a],
        [0, 0xe9eef7, 0x59d6d0],
        [12, 0xffd45a, 0x7db7ff],
      ].forEach(([x, metal, gem]) => {
        v.box(x - 3, T, 5, x + 3, T, 8, 0x3a2e4a);
        v.box(x - 2, T + 1, 5, x + 2, T + 6, 7, 0x2b2338);
        v.box(x - 1, T + 7, 5, x + 1, T + 9, 7, 0x2b2338);
        for (const [a, b] of [[-2, 5], [-1, 4], [0, 3], [1, 4], [2, 5]]) v.set(x + a, T + b, 8, metal, 0.55);
        v.box(x, T + 1, 8, x, T + 2, 8, gem, 0.9);
        v.box(x - 1, T + 2, 8, x + 1, T + 2, 8, gem, 0.9);
      });
      for (const x of [-7, 5]) {
        v.box(x - 1, T, 7, x + 3, T + 1, 10, 0x4a3a5e);
        for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) v.set(x - 1 + a * 2, T + 2, 8 + b * 2, [0xffd45a, 0xd8263a, 0x59d6d0, 0xe9eef7][(a + b * 2 + (x > 0 ? 1 : 0)) % 4], 0.85);
      }
      v.box(-16, 20, 9, 16, 20, 9, WOOD_D);
      for (let x = -15; x <= 15; x += 3) {
        v.set(x, 19, 9, 0xd9b45a, 0.3);
        v.set(x, 18, 9, [0x59d6d0, 0xffd45a, 0xd8263a, 0xe9eef7][Math.abs(x) % 4], 0.8);
      }
      break;
    case "vetements": {
      v.box(-17, 22, 8, 17, 22, 8, METAL);
      const pulls = [
        [0xc92f3a, 0xf6f1e6],
        [0x0e8a84, 0xf0b429],
        [0x2c4a6e, 0xdff1fb],
        [0xf0b429, 0xb8323c],
      ];
      pulls.forEach(([c, d], i) => {
        const x = -16 + i * 9;
        v.set(x + 2, 21, 8, METAL);
        v.box(x, 14, 8, x + 5, 20, 9, (a, y) => (y === 20 && (a === x + 2 || a === x + 3) ? null : y === 17 ? ((a + i) % 2 ? d : c) : y === 18 || y === 16 ? (a % 3 === 0 ? d : c) : c));
        v.box(x - 1, 16, 8, x - 1, 19, 9, c);
        v.box(x + 6, 16, 8, x + 6, 19, 9, c);
      });
      const piles = [0xb8323c, 0x2f6fb5, 0xe9e4da, 0x2f9e55, 0x7d5ba6, 0xe5593a, 0x27303d];
      for (let i = 0; i < 5; i++) for (let y = 0; y < 3; y++) v.box(-16 + i * 7, T + y, 6, -12 + i * 7, T + y, 10, piles[(i * 2 + y * 3) % 7]);
      // caleçon à pois, épinglé devant
      v.box(-3, 4, 12, 3, 8, 12, (x, y) => (y < 6 && x === 0 ? null : y === 8 ? 0xffffff : (x + y) % 3 === 0 ? 0xffffff : 0xd8263a));
      break;
    }
  }
  return v;
}

/** Poule au bandana, au demi-voxel, tournée vers −x */
export function hen(v: Vox, x: number, y: number, z: number) {
  const B = 0xd9883a;
  v.box(x + 1, y, z, x + 7, y + 3, z + 4, (a, b, c) => ((a + b + c) % 3 === 0 ? 0xe8a452 : B));
  v.box(x + 2, y + 4, z + 1, x + 6, y + 4, z + 3, B);
  v.box(x + 3, y + 1, z + 5, x + 6, y + 2, z + 5, 0xb86a28);
  v.box(x, y + 3, z + 1, x + 2, y + 7, z + 3, B);
  v.box(x - 2, y + 5, z + 2, x - 1, y + 5, z + 2, 0xf0b429);
  v.box(x - 1, y + 3, z + 2, x - 1, y + 4, z + 2, 0xd8263a);
  v.set(x, y + 6, z + 4, 0x231a18);
  v.set(x + 1, y + 6, z + 4, 0xf6f1e6);
  v.box(x, y + 7, z + 1, x + 2, y + 7, z + 3, (a) => (a % 2 ? 0xf0b429 : 0xd8263a));
  v.box(x, y + 8, z + 2, x + 2, y + 9, z + 2, 0xd8263a);
  v.box(x + 3, y + 6, z + 2, x + 4, y + 7, z + 2, 0xd8263a);
  for (let k = 0; k < 4; k++) v.box(x + 8, y + 2 + k, z + 1, x + 8 + Math.min(2, k), y + 3 + k, z + 3, k % 2 ? 0x2f6fb5 : 0x1f8f8a);
}

export function stall(accent: number) {
  const v = new Vox();
  // poteaux
  for (const x of [-8, 8]) for (const z of [-5, 5]) v.box(x, 0, z, x, 12, z, METAL);
  // comptoir et nappe
  v.box(-8, 0, 2, 8, 3, 5, (x, y, z) => {
    if (z !== 5 && x !== -8 && x !== 8) return y === 3 ? WOOD : null;
    if (y === 3) return CANVAS;
    if (y === 0) return accent;
    return (x + y) % 4 === 0 ? accent : CANVAS;
  });
  v.box(-8, 4, 2, 8, 4, 5, WOOD);
  // lèvre du comptoir : elle dépasse d'un voxel côté client, l'œil accroche dessus
  v.box(-9, 3, 6, 9, 3, 6, (x) => (Math.abs(x) % 4 === 0 ? accent : CANVAS));
  v.box(-9, 4, 6, 9, 4, 6, WOOD_D);
  // jupe d'ombre au pied, face client
  v.box(-9, 0, 6, 9, 1, 6, (x, y) => (y === 0 ? WOOD_D : (x + y) % 4 === 0 ? accent : CANVAS));
  // réserve
  v.box(-7, 0, -4, -4, 2, -2, (x, y) => ((x + y) & 1 ? WOOD : WOOD_D));
  v.box(4, 0, -4, 6, 1, -2, (x, y) => ((x + y) & 1 ? WOOD : WOOD_D));
  v.box(4, 2, -4, 5, 3, -3, accent);
  // toile
  for (let x = -9; x <= 9; x++)
    for (let z = -7; z <= 7; z++) {
      const d = Math.min(9 - Math.abs(x), 7 - Math.abs(z));
      const y = 13 + Math.min(4, Math.floor(d * 0.72));
      const c = Math.abs(x) % 6 === 3 || Math.abs(x) % 6 === 4 ? accent : CANVAS;
      v.set(x, y, z, c);
      if (d === 0) {
        v.set(x, 12, z, accent);
        if ((x + z + 40) % 3 !== 0) v.set(x, 11, z, (x + z + 40) % 3 === 1 ? accent : CANVAS);
      }
    }
  v.snowfall(0.63, 0.28, 12);
  return v;
}

/** Positions locales des ampoules, pour les halos */
export const STALL_BULBS = Array.from({ length: 9 }, (_, i) => ({ x: -8 + i * 2, y: 10.4, z: 8.4 }));

/* ------------------------------------------------------------------ */
/* Bâtiments                                                           */
/* ------------------------------------------------------------------ */

/** Galerie basse, façade tournée vers +z */
export function gallery(width: number, seed: number) {
  const v = new Vox();
  const W = Math.floor(width / 2);
  const D = 14;
  const H = 17;
  const shops = [
    { wall: 0x4fb39a, sign: 0xf3efe6 },
    { wall: 0xa87b52, sign: 0xfff4dc },
    { wall: 0x3b4046, sign: 0xf3e4c4 },
    { wall: 0xd9dde0, sign: 0x2f6fb5 },
    { wall: 0xb8323c, sign: 0xfff1d8 },
    { wall: 0x5d6b78, sign: 0x9fe3d6 },
  ];
  const SW = 20;
  for (let x = -W; x <= W; x++) {
    const i = Math.floor((x + W) / SW);
    const lx = (x + W) % SW;
    const s = shops[(i + seed) % shops.length];
    for (let y = 0; y <= H; y++) {
      let c = s.wall;
      let g = 0;
      if (y >= 13) c = 0xb9c0c6;
      else if (y >= 10 && lx > 2 && lx < SW - 3) {
        c = s.sign === 0xf3efe6 || s.sign === 0xfff4dc ? s.sign : 0x2c3138;
        if (y === 11 && lx > 4 && lx < SW - 5 && lx % 3 !== 0) {
          c = c === 0x2c3138 ? s.sign : 0x3a5a52;
          g = c === s.sign ? 0.8 : 0;
        }
      } else if (y >= 1 && y < 10 && lx > 1 && lx < SW - 2) {
        const door = lx >= 9 && lx <= 11;
        const frame = lx === 8 || lx === 12 || y === 9 || y === 1;
        c = frame && !door ? 0x4a525a : [0xffdf9e, 0xffd383, 0xffe8b8][Math.floor(hash(x, y, seed) * 3)];
        g = frame && !door ? 0 : 0.9;
        if (!frame && !door && y < 4 && hash(x, 2, seed) > 0.4) {
          c = [0xb8323c, 0x2f6fb5, 0x2f9e55, 0xf0b429][Math.floor(hash(x, 7, y) * 4)];
          g = 0.35;
        }
      }
      v.set(x, y, 0, c, g);
    }
    // auvent plat
    for (let z = 1; z <= 8; z++) {
      v.set(x, 14, z, 0xaab2b9);
      v.set(x, 15, z, 0xc6ccd1);
    }
    // glaçons accrochés au bord de l'auvent
    if (x % 4 === 0) v.set(x, 13, 8, 0xdff2fb);
    if (x % 9 === 0) v.set(x, 12, 8, 0xcfe9f7);
    for (let z = -D; z < 0; z++) v.set(x, H, z, 0xb9c0c6);
    for (let y = 0; y <= H; y++) v.set(x, y, -D, 0xc9cdd0);
  }
  for (const x of [-W, W]) v.box(x, 0, -D, x, H, 0, 0xc4c9cd);
  for (let x = -W + 4; x <= W; x += SW) v.box(x, 0, 7, x, 13, 7, 0x7d868e);
  // guirlande de façade
  for (let x = -W; x <= W; x += 3) v.set(x, 13, 9, BULBS[Math.abs(x + seed) % 5], 1);
  v.snowfall(0.72, 0.16, 12);
  return v;
}

/** Grand auvent rond sur poteaux, d'après la place du centre commercial */
export function canopy(r = 22) {
  const v = new Vox();
  v.disc(0, 26, 0, r, 0xe6e9eb);
  v.disc(0, 27, 0, r - 1, 0xd3d8dc);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2;
    const x = Math.round(Math.cos(a) * (r - 6));
    const z = Math.round(Math.sin(a) * (r - 6));
    v.box(x, 0, z, x + 1, 25, z + 1, 0x7d868e);
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    v.set(Math.round(Math.cos(a) * (r - 1)), 25, Math.round(Math.sin(a) * (r - 1)), BULBS[i % 5], 1);
    // glaçons au bord du disque
    if (i % 3 === 0) v.set(Math.round(Math.cos(a) * (r - 1)), 24, Math.round(Math.sin(a) * (r - 1)), 0xdff2fb);
    if (i % 9 === 0) v.set(Math.round(Math.cos(a) * (r - 1)), 23, Math.round(Math.sin(a) * (r - 1)), 0xcfe9f7);
  }
  // terrasse
  for (const [x, z] of [
    [-8, 2],
    [6, 6],
    [2, -8],
  ]) {
    v.box(x - 1, 4, z - 1, x + 1, 4, z + 1, 0x33383f);
    v.box(x, 0, z, x, 3, z, 0x33383f);
    v.set(x, 5, z, 0xffc862, 1);
    for (const s of [-4, 4]) {
      v.box(x + s, 2, z, x + s + (s > 0 ? 1 : -1), 2, z + 1, 0x33383f);
      v.box(x + s + (s > 0 ? 1 : -1), 3, z, x + s + (s > 0 ? 1 : -1), 5, z + 1, 0x33383f);
      v.set(x + s, 0, z, 0x33383f);
      v.set(x + s, 1, z, 0x33383f);
    }
  }
  v.snowfall(0.75, 0.18, 20);
  return v;
}

/** Clocher de brique et campanile ouvragé, d'après l'affiche officielle */
export function bellTower() {
  const v = new Vox();
  const brick = (x: number, y: number, z: number) =>
    [0xc0653f, 0xb4593a, 0xcb7349, 0xa94f33][Math.floor(hash(x >> 1, y, z >> 1) * 4)];
  const R = 8;
  for (let y = 0; y <= 62; y++)
    for (let x = -R; x <= R; x++)
      for (let z = -R; z <= R; z++) {
        if (Math.abs(x) !== R && Math.abs(z) !== R) continue;
        const band = y % 20 === 0 || y === 61;
        const corner = Math.abs(x) >= R - 1 && Math.abs(z) >= R - 1;
        v.set(x, y, z, band ? 0xe7c9a0 : corner && y % 4 < 2 ? 0xe0b98e : brick(x, y, z));
      }
  v.box(-R - 1, 62, -R - 1, R + 1, 63, R + 1, 0xe7c9a0);
  // baies
  for (const y0 of [8, 26])
    for (const s of [-1, 1]) {
      v.box(-1, y0, R * s, 1, y0 + 7, R * s, 0xffd383, 0.8);
      v.box(R * s, y0, -1, R * s, y0 + 7, 1, 0xffd383, 0.8);
    }
  // cadran de face
  for (let x = -6; x <= 6; x++)
    for (let y = -6; y <= 6; y++) {
      const d = Math.hypot(x, y);
      if (d <= 6.3) v.set(x, 50 + y, R + 1, d > 5.2 ? 0x5a3a28 : 0xfff6e0, d > 5.2 ? 0 : 0.55);
    }
  for (const [x, y] of [
    [0, 5],
    [5, 0],
    [0, -5],
    [-5, 0],
  ])
    v.set(x, 50 + y, R + 1, 0x5a3a28);
  // clocheton
  v.box(-R + 1, 64, -R + 1, R - 1, 76, R - 1, (x, y, z) => {
    const e = Math.abs(x) === R - 1 && Math.abs(z) === R - 1;
    const edge = Math.abs(x) === R - 1 || Math.abs(z) === R - 1;
    if (y === 76) return edge ? 0xe7c9a0 : null;
    if (e || (edge && (Math.abs(x) >= R - 2 && Math.abs(z) >= R - 2))) return brick(x, y, z);
    if (edge && y < 66) return brick(x, y, z);
    return null;
  });
  v.box(-2, 67, -2, 2, 71, 2, 0xd9a441);
  v.box(-1, 72, -1, 1, 72, 1, 0xb8842f);
  // campanile en fer forgé
  const iron = 0x46525c;
  for (let y = 77; y <= 92; y++) {
    const r = Math.max(0, Math.round((R - 1) * Math.sqrt(Math.max(0, 1 - (y - 77) / 16))));
    for (const [sx, sz] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ])
      v.set(sx * r, y, sz * r, iron);
    if (y % 5 === 1)
      for (let k = -r; k <= r; k++) {
        v.set(k, y, r, iron);
        v.set(k, y, -r, iron);
        v.set(r, y, k, iron);
        v.set(-r, y, k, iron);
      }
  }
  v.box(0, 92, 0, 0, 98, 0, iron);
  v.box(-2, 96, 0, 2, 96, 0, 0xf0b429, 0.5);
  v.snowfall(0.7, 0.3, 60);
  return v;
}

export function house(seed: number) {
  const v = new Vox();
  const W = 9 + Math.floor(hash(seed, 1) * 5);
  const D = 8 + Math.floor(hash(seed, 2) * 3);
  const H = 13 + Math.floor(hash(seed, 3) * 9);
  const wall = [0xf0d9b5, 0xe9bf94, 0xf4e6cc, 0xdca27c, 0xf2cfa8][seed % 5];
  const shutter = [0x3f7f8a, 0x4f7a56, 0x8a4b3a, 0x2f5f8a][seed % 4];
  for (let y = 0; y <= H; y++)
    for (let x = -W; x <= W; x++)
      for (let z = -D; z <= D; z++) {
        if (Math.abs(x) !== W && Math.abs(z) !== D) continue;
        let c = wall;
        let g = 0;
        const k = Math.abs(z) === D ? x + 30 : z + 30;
        const fy = y % 9;
        if (fy >= 3 && fy <= 6) {
          if (k % 7 === 2 || k % 7 === 3) {
            const lit = hash(Math.floor(k / 7), Math.floor(y / 9), seed) > 0.35;
            c = lit ? 0xffd27a : 0x50687c;
            g = lit ? 0.95 : 0;
          } else if (k % 7 === 1 || k % 7 === 4) c = shutter;
        }
        v.set(x, y, z, c, g);
      }
  const roof = D + 1;
  for (let i = 0; i <= roof; i++) {
    const y = H + 1 + Math.floor(i * 0.55);
    for (let x = -W - 1; x <= W + 1; x++) {
      const c = [0xc9643c, 0xb9552f, 0xd6754a][Math.floor(hash(x, i, seed) * 3)];
      v.set(x, y, roof - i, c);
      v.set(x, y, -(roof - i), c);
      if (Math.abs(x) === W) for (let yy = H + 1; yy < y; yy++) v.set(x, yy, roof - i, wall), v.set(x, yy, -(roof - i), wall);
    }
  }
  v.box(W - 3, H + 3, -2, W - 1, H + 10, 0, 0xc98a6a);
  v.snowfall(0.7, 0.2, H);
  return v;
}

/* ------------------------------------------------------------------ */
/* Végétation                                                          */
/* ------------------------------------------------------------------ */

export interface TreeResult {
  vox: Vox;
  lights: { x: number; y: number; z: number; c: number }[];
}

/** Le grand sapin du centre commercial */
export function christmasTree(): TreeResult {
  const v = new Vox();
  const lights: TreeResult["lights"] = [];
  v.box(-1, 0, -1, 1, 7, 1, WOOD_D);
  v.box(-3, 0, -3, 3, 2, 3, (x, y, z) => (Math.abs(x) === 3 || Math.abs(z) === 3 ? ((y === 1 ? 0xf6efe2 : 0xb8323c)) : WOOD_D));
  const H = 54;
  const tiers = 6;
  for (let y = 7; y < H; y++) {
    const t = (y - 7) / (H - 7);
    const inTier = (t * tiers) % 1;
    const R = 17 * (1 - t) * (1.12 - inTier * 0.42) + 0.8;
    const RR = Math.ceil(R);
    for (let x = -RR; x <= RR; x++)
      for (let z = -RR; z <= RR; z++) {
        const d = Math.hypot(x, z);
        const wob = (hash(x, y, z) - 0.5) * 1.8;
        if (d > R + wob || d < R - 4) continue;
        const g = hash(x + 5, y, z + 9);
        v.set(x, y, z, g < 0.33 ? 0x1f5b3a : g < 0.7 ? 0x27704a : 0x184a31);
      }
  }
  // guirlande en spirale
  for (let i = 0; i < 210; i++) {
    const t = i / 210;
    const y = Math.round(9 + t * (H - 14));
    const a = t * Math.PI * 2 * 7;
    const tt = (y - 7) / (H - 7);
    const inTier = (tt * tiers) % 1;
    const R = 17 * (1 - tt) * (1.12 - inTier * 0.42) + 1.6;
    const x = Math.round(Math.cos(a) * R);
    const z = Math.round(Math.sin(a) * R);
    const c = BULBS[i % 5];
    v.set(x, y, z, c, 1);
    if (i % 2 === 0) lights.push({ x, y: y + 0.5, z, c });
  }
  // boules
  for (let i = 0; i < 46; i++) {
    const t = 0.03 + hash(i, 2) * 0.82;
    const y = Math.round(7 + t * (H - 7));
    const inTier = (t * tiers) % 1;
    const R = 17 * (1 - t) * (1.12 - inTier * 0.42) + 0.6;
    const a = i * 2.399;
    const x = Math.round(Math.cos(a) * R);
    const z = Math.round(Math.sin(a) * R);
    const c = [0xd8263a, 0xf0b429, 0xe9eef7, 0x14a098][i % 4];
    v.box(x, y, z, x + 1, y + 1, z + 1, c, 0.22);
  }
  // étoile
  const star = 0xffd45a;
  for (let k = -3; k <= 3; k++) {
    v.set(k, H + 3, 0, star, 1);
    v.set(0, H + 3 + k, 0, star, 1);
  }
  v.box(-1, H + 2, 0, 1, H + 4, 0, star, 1);
  lights.push({ x: 0, y: H + 3.5, z: 1, c: star }, { x: 0, y: H + 3.5, z: -1, c: star });
  // neige sur les branches
  const add: [number, number, number][] = [];
  for (const c of v.cells.values())
    if (c.y > 8 && c.glow === 0 && !v.has(c.x, c.y + 1, c.z) && !v.has(c.x, c.y + 2, c.z) && noise2(c.x * 0.4 + 9, c.z * 0.4 + c.y * 0.3) < 0.4)
      add.push([c.x, c.y + 1, c.z]);
  for (const [x, y, z] of add) v.set(x, y, z, SNOW, 0, true);
  // cadeaux
  const gifts: [number, number, number, number, number, number][] = [
    [9, 9, 5, 4, 0xd8263a, 0xf6efe2],
    [-13, 9, 4, 5, 0x14a098, 0xf0b429],
    [2, 13, 4, 3, 0xf0b429, 0xb8323c],
    [-6, 14, 3, 4, 0x2f6fb5, 0xf6efe2],
    [14, 2, 4, 5, 0x7d5ba6, 0xf0b429],
  ];
  for (const [x, z, w, h, c, r] of gifts)
    v.box(x, 0, z, x + w, h, z + w, (a, y, b) =>
      a - x === Math.floor(w / 2) || b - z === Math.floor(w / 2) || (y === h && a - x === 0 && b - z === 0) ? r : c,
    );
  return { vox: v, lights };
}

export function cypress(h = 30) {
  const v = new Vox();
  v.box(0, 0, 0, 0, 3, 0, WOOD_D);
  for (let y = 3; y < h; y++) {
    const t = (y - 3) / (h - 3);
    const R = 3.4 * Math.sin(Math.min(1, t * 1.6 + 0.35) * Math.PI * 0.55) * (1 - t * t * t);
    const RR = Math.ceil(R);
    for (let x = -RR; x <= RR; x++)
      for (let z = -RR; z <= RR; z++)
        if (Math.hypot(x, z) <= R + (hash(x, y, z) - 0.5) * 0.9)
          v.set(x, y, z, hash(x, y + 3, z) > 0.5 ? 0x24523a : 0x1b4230);
  }
  v.snowfall(0.55, 0.5, 8);
  return v;
}

export function pine(h = 24) {
  const v = new Vox();
  v.box(0, 0, 0, 1, 5, 1, WOOD_D);
  for (let y = 4; y < h; y++) {
    const t = (y - 4) / (h - 4);
    const R = 7 * (1 - t) * (1.15 - ((t * 4) % 1) * 0.5) + 0.6;
    const RR = Math.ceil(R);
    for (let x = -RR; x <= RR; x++)
      for (let z = -RR; z <= RR; z++) {
        const d = Math.hypot(x, z);
        if (d <= R + (hash(x, y, z) - 0.5) && d > R - 3) v.set(x, y, z, hash(x, y + 1, z) > 0.5 ? 0x2a6145 : 0x204d38);
      }
  }
  const add: [number, number, number][] = [];
  for (const c of v.cells.values())
    if (c.y > 6 && !v.has(c.x, c.y + 1, c.z) && hash(c.x, c.y, c.z + 3) < 0.7) add.push([c.x, c.y + 1, c.z]);
  for (const [x, y, z] of add) v.set(x, y, z, SNOW, 0, true);
  return v;
}

/** Platane nu, branches givrées */
export function planeTree(seed: number) {
  const v = new Vox();
  const bark = (x: number, y: number, z: number) => (hash(x, y, z + seed) > 0.4 ? 0x8d7a66 : 0xb7a68f);
  for (let y = 0; y < 14; y++) for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) v.set(a, y, b, bark(a, y, b));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + hash(seed, i) * 0.6;
    let x = 0.5;
    let y = 10 + hash(i, seed) * 4;
    let z = 0.5;
    const len = 9 + hash(i, seed, 2) * 6;
    for (let k = 0; k < len; k++) {
      x += Math.cos(a) * 0.72;
      z += Math.sin(a) * 0.72;
      y += 0.95 - k * 0.03;
      v.set(x, y, z, bark(Math.round(x), Math.round(y), Math.round(z)));
      if (k > 4 && k % 3 === 0) {
        const b = a + (k % 2 ? 1 : -1);
        for (let q = 1; q < 4; q++) v.set(x + Math.cos(b) * q, y + q * 0.8, z + Math.sin(b) * q, 0x8d7a66);
      }
    }
  }
  v.snowfall(0.8, 0.6, 10);
  return v;
}

export function vine() {
  const v = new Vox();
  v.box(0, 0, 0, 0, 2, 0, 0x4a3328);
  v.set(1, 3, 0, 0x4a3328);
  v.set(-1, 3, 0, 0x4a3328);
  v.set(0, 3, 0, SNOW);
  v.set(1, 4, 0, SNOW);
  return v;
}

/* ------------------------------------------------------------------ */
/* Accessoires                                                         */
/* ------------------------------------------------------------------ */

export function mailbox() {
  const v = new Vox();
  v.box(-1, 0, -1, 1, 3, 1, WOOD_D);
  v.box(-4, 4, -3, 4, 12, 3, 0xd1293a);
  v.box(-4, 4, 3, 4, 4, 3, 0xf0b429);
  v.box(-3, 10, 4, 3, 10, 4, 0xf0b429);
  v.box(-2, 9, 3, 2, 9, 3, 0x2a1518);
  v.box(-1, 9, 4, 2, 9, 5, 0xffffff);
  v.box(-2, 5, 4, 2, 7, 4, 0xf6efe2);
  v.set(0, 6, 4, 0xd1293a);
  for (let x = -5; x <= 5; x++) for (let z = -4; z <= 4; z++) v.set(x, 13 + (Math.abs(x) < 3 ? 1 : 0), z, 0xa81e2d);
  v.snowfall(0.95, 0.3, 10);
  return v;
}

/** Père Noël, au demi-voxel */
export function santa() {
  const v = new Vox();
  const R = 0xd1293a;
  const W = 0xffffff;
  for (const x of [-4, 1]) v.box(x, 0, -2, x + 3, 5, 3, 0x2a2320);
  v.box(-6, 6, -4, 6, 19, 4, (x, y, z) => {
    if (y <= 7) return W;
    if (y === 11 || y === 12) return z === 4 && Math.abs(x) <= 1 ? 0xf0b429 : 0x2a2320;
    if (z === 4 && Math.abs(x) <= 1) return W;
    if ((Math.abs(x) === 6 && Math.abs(z) === 4) || (y === 19 && Math.abs(x) === 6)) return null;
    return R;
  });
  v.box(-4, 9, 5, 4, 14, 5, (x, y) => (y === 11 || y === 12 ? (Math.abs(x) <= 1 ? 0xf0b429 : 0x2a2320) : Math.abs(x) <= 1 ? W : R));
  // bras gauche baissé, bras droit levé
  v.box(-9, 10, -1, -7, 18, 2, R);
  v.box(-9, 9, -1, -7, 9, 2, W);
  v.box(-9, 7, -1, -7, 8, 2, 0x2f6b4f);
  v.box(7, 15, -1, 9, 23, 2, R);
  v.box(7, 24, -1, 9, 24, 2, W);
  v.box(7, 25, -1, 9, 27, 2, 0x2f6b4f);
  // tête et barbe
  v.box(-4, 20, -4, 4, 27, 4, 0xf0c4a0);
  v.box(-4, 20, -5, 4, 27, -5, W);
  v.box(-5, 20, -4, -5, 26, 2, W);
  v.box(5, 20, -4, 5, 26, 2, W);
  v.box(-4, 17, 5, 4, 22, 6, (x, y) => (y < 19 && Math.abs(x) > 2 ? null : W));
  v.box(-3, 23, 5, 3, 23, 5, W);
  v.box(-1, 22, 6, 1, 22, 6, 0xb8493f);
  for (const x of [-2, 2]) {
    v.box(x, 24, 4, x, 25, 4, 0x2a1c18);
    v.box(x + (x > 0 ? 0 : -1), 26, 5, x + (x > 0 ? 1 : 0), 26, 5, W);
    v.set(x * 2 - Math.sign(x), 23, 5, 0xe58a72);
  }
  v.box(0, 24, 5, 0, 24, 5, 0xe59a7e);
  // bonnet
  v.box(-5, 28, -5, 5, 29, 5, W);
  v.box(-4, 30, -4, 4, 31, 4, R);
  v.box(-3, 32, -3, 4, 33, 3, R);
  v.box(-1, 34, -2, 5, 35, 2, R);
  v.box(3, 33, -1, 7, 34, 1, R);
  v.box(6, 30, -1, 8, 32, 1, W);
  return v;
}

export function snowman() {
  const v = new Vox();
  const ball = (cy: number, r: number) => {
    for (let x = -r; x <= r; x++)
      for (let y = -r; y <= r; y++)
        for (let z = -r; z <= r; z++)
          if (x * x + y * y + z * z <= r * r + 1) v.set(x, cy + y, z, 0xf2f8ff);
  };
  ball(4, 5);
  ball(11, 4);
  ball(17, 3);
  v.box(-3, 14, -3, 3, 14, 3, 0x0e8a84);
  v.box(2, 10, 4, 3, 13, 4, 0x0e8a84);
  v.set(-1, 18, 3, 0x231a18);
  v.set(1, 18, 3, 0x231a18);
  v.box(0, 17, 3, 0, 17, 6, 0xf08a2a);
  for (const y of [8, 11, 5]) v.set(0, y, y === 5 ? 5 : 4, 0x231a18);
  v.box(-3, 20, -3, 3, 20, 3, 0x27303d);
  v.box(-2, 21, -2, 2, 24, 2, (_x, y) => (y === 21 ? 0xb8323c : 0x27303d));
  for (let k = 0; k < 5; k++) {
    v.set(5 + k, 12 + Math.round(k * 0.7), 0, WOOD_D);
    v.set(-5 - k, 12 + Math.round(k * 0.4), 0, WOOD_D);
  }
  return v;
}

/** L'écureuil au bonnet, clin d'œil à l'affiche du Noël du centre commercial (demi-voxel) */
export function squirrel() {
  const v = new Vox();
  const F = 0xc75a24;
  const L = 0xe07b3c;
  v.box(-3, 0, -2, 3, 6, 3, (x, y, z) => (z === 3 && Math.abs(x) <= 1 ? 0xf6e2c8 : (x + y) % 4 === 0 ? L : F));
  v.box(-3, 0, 4, -2, 0, 5, L);
  v.box(2, 0, 4, 3, 0, 5, L);
  v.box(-3, 7, -1, 3, 12, 4, F);
  v.box(-2, 7, 5, 2, 9, 5, 0xf6e2c8);
  v.set(0, 9, 6, 0x2a1c18);
  for (const x of [-2, 2]) {
    v.box(x, 10, 5, x, 11, 5, 0x231a18);
    v.box(x > 0 ? 3 : -4, 12, 0, x > 0 ? 4 : -3, 14, 1, L);
  }
  v.box(-3, 13, -1, 3, 13, 4, 0xffffff);
  v.box(-2, 14, 0, 2, 15, 3, 0xd1293a);
  v.box(-1, 16, 0, 1, 17, 2, 0xd1293a);
  v.box(-1, 17, -2, 1, 18, 0, 0xffffff);
  // queue en panache
  for (let k = 0; k < 16; k++) {
    const z = -4 - Math.round(Math.sin((k / 15) * Math.PI) * 3.2) + (k > 12 ? -1 : 0);
    const r = k < 3 ? 1 : k > 13 ? 1 : 2;
    v.box(-r, k, z - r, r, k, z + r, (x, y, zz) => ((x + y + zz) % 3 === 0 ? 0xf0a060 : L));
  }
  // boule de Noël
  v.box(-2, 3, 4, 2, 6, 7, (x, y, z) => (Math.abs(x) === 2 && (y === 3 || y === 6) ? null : (x + y + z) % 4 === 0 ? 0xffffff : 0xd8263a), 0.18);
  v.set(0, 7, 6, 0xf0b429);
  return v;
}

export function stage() {
  const v = new Vox();
  v.box(-16, 0, -7, 16, 2, 7, (_x, y, z) => (y === 2 ? 0x6b7078 : z === 7 ? 0x0e8a84 : 0x4a4f56));
  // pupitre
  v.box(5, 3, 2, 8, 7, 4, 0x0d4460);
  v.box(5, 8, 2, 8, 8, 4, 0x14a098);
  v.box(6, 9, 4, 6, 10, 4, 0x231a18);
  // enceintes
  for (const x of [-15, 14]) v.box(x, 3, 3, x + 2, 9, 5, 0x24272c);
  // ruban
  v.box(-14, 6, 7, 14, 6, 7, 0xd8263a);
  v.box(-14, 3, 7, -14, 7, 7, 0xf0b429);
  v.box(14, 3, 7, 14, 7, 7, 0xf0b429);
  v.box(-2, 5, 8, 2, 7, 8, 0xd8263a);
  v.box(-1, 3, 8, -1, 4, 8, 0xd8263a);
  v.box(1, 3, 8, 1, 4, 8, 0xd8263a);
  // fond de scène : silhouette du Canigou sur fond nuit
  v.box(-16, 3, -7, 16, 19, -7, (x, y) => {
    if (y === 3 || y === 19 || Math.abs(x) === 16) return 0x0a3247;
    const ridge = 7 + 6 * Math.exp(-((x - 3) * (x - 3)) / 30) + 3.4 * Math.exp(-((x + 8) * (x + 8)) / 26);
    if (y < ridge - 3) return 0x14a098;
    if (y < ridge) return 0xf4f9ff;
    return 0x0d4460;
  });
  v.snowfall(0.6, 0.3, 18);
  return v;
}

export function car(color: number, tree = false) {
  const v = new Vox();
  v.box(-5, 1, -11, 5, 4, 11, color);
  v.box(-5, 4, -11, 5, 4, 11, color);
  v.box(-4, 5, -7, 4, 8, 6, (x, y, z) => {
    if (y === 8) return color;
    if (z === -7 || z === 6 || Math.abs(x) === 4) return z === -1 && Math.abs(x) === 4 ? color : 0x37506a;
    return null;
  });
  for (const x of [-5, 5]) for (const z of [-7, 6]) v.box(x, 0, z, x, 2, z + 2, 0x1d2126);
  for (const x of [-4, 4]) {
    v.box(x > 0 ? 3 : -4, 3, 12, x > 0 ? 4 : -3, 3, 12, 0xfff0c0, 1);
    v.box(x > 0 ? 3 : -4, 3, -12, x > 0 ? 4 : -3, 3, -12, 0xd8263a, 0.7);
  }
  if (tree) {
    for (let z = -8; z <= 9; z++) {
      const R = 3 * (1 - (z + 8) / 18) + 0.6;
      for (let x = -4; x <= 4; x++)
        for (let y = 0; y <= 6; y++) if (Math.hypot(x, y - 3) <= R) v.set(x, 9 + y, z, hash(x, y, z) > 0.5 ? 0x27704a : 0x1f5b3a);
    }
  } else v.snowfall(0.8, 0.25, 4);
  return v;
}

export function lampPost() {
  const v = new Vox();
  v.box(0, 0, 0, 0, 24, 0, 0x39444e);
  v.box(-1, 0, -1, 1, 1, 1, 0x39444e);
  v.box(-1, 25, -1, 1, 27, 1, 0xffd98a, 1);
  v.box(-1, 28, -1, 1, 28, 1, 0x39444e);
  v.set(0, 29, 0, SNOW, 0, true);
  // branche de Noël
  v.box(-3, 19, 0, 3, 19, 0, 0x27704a);
  v.set(-3, 18, 0, 0xd8263a);
  v.set(3, 18, 0, 0xd8263a);
  v.set(0, 18, 1, 0xf0b429);
  return v;
}

/** Congère basse : damier de neige tassée adossée au vent (quelques voxels) */
export function snowDrift(seed: number) {
  const v = new Vox();
  for (let x = -3; x <= 3; x++)
    for (let z = -2; z <= 2; z++) {
      const d = Math.hypot(x / 1.5, z) + (hash(x + seed, z, 3) - 0.5) * 0.9;
      if (d > 2.1) continue;
      v.set(x, 0, z, hash(x, 1, z + seed) > 0.45 ? 0xf2f8ff : 0xdfeaf6);
      if (d < 1.15) v.set(x, 1, z, 0xf7fbff, 0, true);
      if (d < 0.45 && hash(x, 5, z + seed) > 0.4) v.set(x, 2, z, 0xfbfdff, 0, true);
    }
  return v;
}

/** Touffe d'herbe sèche qui perce la neige : tiges jointes, pointes claires */
export function grassTuft(seed: number) {
  const v = new Vox();
  for (let i = 0; i < 7; i++) {
    const x0 = Math.round((hash(i, 1, seed) - 0.5) * 3);
    const z0 = Math.round((hash(i, 2, seed) - 0.5) * 3);
    const lean = hash(i, 3, seed) - 0.5;
    const h = 2 + Math.floor(hash(i, 4, seed) * 2);
    for (let y = 0; y <= h; y++) {
      const x = x0 + Math.round(lean * y * 0.7);
      v.set(x, y, z0, y === h ? 0xd8c98f : hash(x, y, z0 + seed) > 0.5 ? 0x8a7a48 : 0x5f7a44);
    }
  }
  v.set(0, 0, 0, SNOW, 0, true);
  return v;
}

/** Pile de cageots près des étals */
export function crateStack() {
  const v = new Vox();
  const crate = (x0: number, y0: number, z0: number, w: number) => {
    v.box(x0, y0, z0, x0 + w - 1, y0 + 2, z0 + w - 1, (x, y, z) => {
      const wall = x === x0 || x === x0 + w - 1 || z === z0 || z === z0 + w - 1;
      return wall ? (y === y0 + 1 ? WOOD_D : 0xb98350) : 0x5f3f26;
    });
  };
  crate(-3, 0, -2, 6);
  crate(-2, 3, -1, 5);
  crate(-1, 6, 0, 3);
  for (let x = -3; x <= 3; x++) for (let z = -2; z <= 3; z++) v.set(x, 3, z, SNOW, 0, true);
  return v;
}

/** Tonneau cerclé */
export function barrel() {
  const v = new Vox();
  for (let y = 0; y <= 5; y++) {
    const r = y === 0 || y === 5 ? 1.6 : 2;
    const iron = y === 1 || y === 4;
    for (let x = -2; x <= 2; x++)
      for (let z = -2; z <= 2; z++) {
        if (Math.hypot(x, z) > r + 0.25) continue;
        if (y === 5 && Math.hypot(x, z) > 1.3) continue;
        const c = y === 5 ? (Math.hypot(x, z) < 0.8 ? SNOW : WOOD) : iron ? 0x3a4149 : hash(x, y, z) > 0.5 ? 0x9a6a3f : 0x8a5a34;
        v.set(x, y, z, c, 0, c === SNOW);
      }
  }
  return v;
}

export function parkingSign() {
  const v = new Vox();
  v.box(0, 0, 0, 0, 14, 0, METAL);
  v.box(-5, 13, 0, 5, 24, 1, 0x1f6fc4);
  v.box(-3, 15, 2, -2, 22, 2, 0xffffff, 0.4);
  v.box(-1, 21, 2, 2, 22, 2, 0xffffff, 0.4);
  v.box(-1, 18, 2, 2, 18, 2, 0xffffff, 0.4);
  v.box(2, 19, 2, 2, 20, 2, 0xffffff, 0.4);
  v.snowfall(0.95, 0.3, 20);
  return v;
}

export function sleigh() {
  const v = new Vox();
  // traîneau et passager, orientés vers +x
  v.box(-8, 2, -3, 2, 3, 3, 0xb8242f);
  v.box(-9, 4, -3, -8, 8, 3, 0xb8242f);
  v.box(2, 4, -3, 3, 5, 3, 0xb8242f);
  v.box(-10, 0, -3, 4, 0, -3, 0xf0b429);
  v.box(-10, 0, 3, 4, 0, 3, 0xf0b429);
  for (const x of [-6, 1]) for (const z of [-3, 3]) v.set(x, 1, z, 0xf0b429);
  v.box(-7, 4, -2, -4, 9, 2, 0x8a5a34);
  v.set(-6, 10, 0, 0xf0b429);
  v.box(-2, 4, -2, 0, 7, 2, 0xd1293a);
  v.box(-2, 8, -1, 0, 10, 1, 0xf0c4a0);
  v.box(0, 7, -1, 1, 9, 1, 0xffffff);
  v.box(-2, 11, -1, 0, 12, 1, 0xd1293a);
  v.set(-3, 12, 0, 0xffffff);
  for (let i = 0; i < 3; i++)
    for (const z of [-3, 3]) {
      const x = 10 + i * 9;
      const b = 0x8a5a38;
      v.box(x, 4, z - 1, x + 5, 6, z, b);
      v.box(x, 1, z, x, 3, z, b);
      v.box(x + 5, 2, z, x + 5, 3, z, b);
      v.box(x + 5, 7, z - 1, x + 6, 9, z, b);
      v.set(x + 7, 8, z, i === 2 && z === 3 ? 0xff3a3a : 0x2a1a14, i === 2 && z === 3 ? 1 : 0);
      v.set(x + 5, 10, z - 1, 0xd9c09a);
      v.set(x + 5, 11, z - 2, 0xd9c09a);
      v.set(x + 5, 10, z, 0xd9c09a);
      v.set(x + 5, 11, z + 1, 0xd9c09a);
      v.set(x + 4, 7, z, 0xd1293a);
    }
  v.box(3, 5, 0, 34, 5, 0, (x) => (x % 2 ? 0xf0b429 : null));
  return v;
}

/** Fanions multicolores tendus entre deux points (repère : segment le long de x) */
export function bunting(length: number, sag: number) {
  const v = new Vox();
  const cols = [0xd8263a, 0x2f6fb5, 0xf0b429, 0x2f9e55, 0x7d5ba6, 0xe5593a];
  for (let i = 0; i <= length; i++) {
    const t = i / length;
    const y = -Math.round(4 * sag * t * (1 - t));
    v.set(i, y, 0, 0x4a525a);
    const k = i % 6;
    const c = cols[Math.floor(i / 6) % cols.length];
    if (k >= 1 && k <= 4) v.set(i, y - 1, 0, c);
    if (k >= 2 && k <= 3) v.set(i, y - 2, 0, c), v.set(i, y - 3, 0, c);
  }
  return v;
}

/* ------------------------------------------------------------------ */
/* Lettres du titre                                                    */
/* ------------------------------------------------------------------ */

const GLYPHS: Record<string, string[]> = {
  M: ["##.....##", "###...###", "####.####", "#########", "##.###.##", "##..#..##", "##.....##", "##.....##", "##.....##"],
  A: [".#####.", "#######", "##...##", "##...##", "#######", "#######", "##...##", "##...##", "##...##"],
  R: ["######.", "#######", "##...##", "##...##", "######.", "#####..", "##.##..", "##..##.", "##...##"],
  C: [".#####.", "#######", "##...##", "##.....", "##.....", "##.....", "##...##", "#######", ".#####."],
  H: ["##...##", "##...##", "##...##", "#######", "#######", "##...##", "##...##", "##...##", "##...##"],
  "É": ["#######", "#######", "##.....", "#####..", "#####..", "##.....", "##.....", "#######", "#######"],
  N: ["##...##", "###..##", "####.##", "#######", "##.####", "##..###", "##...##", "##...##", "##...##"],
  I: ["###", "###", "###", "###", "###", "###", "###", "###", "###"],
  G: [".#####.", "#######", "##.....", "##.....", "##.####", "##.####", "##...##", "#######", ".#####."],
  O: [".#####.", "#######", "##...##", "##...##", "##...##", "##...##", "##...##", "#######", ".#####."],
  U: ["##...##", "##...##", "##...##", "##...##", "##...##", "##...##", "##...##", "#######", ".#####."],
};
const SMALL: Record<string, string[]> = {
  D: ["####.", "##.##", "##.##", "##.##", "####."],
  U: ["##.##", "##.##", "##.##", "##.##", "#####"],
};

export function titleVox() {
  const v = new Vox();
  const word = (text: string, set: Record<string, string[]>, x0: number | null, yTop: number, depth: number, c: number, glow: number) => {
    const widths = [...text].map((ch) => set[ch][0].length);
    const total = widths.reduce((a, b) => a + b + 1, -1);
    let x = x0 ?? -Math.floor(total / 2);
    [...text].forEach((ch, i) => {
      set[ch].forEach((row, r) =>
        [...row].forEach((px, k) => {
          if (px === "#") for (let z = 0; z < depth; z++) v.set(x + k, yTop - r, z, z === depth - 1 ? c : 0x9fc3d4, z === depth - 1 ? glow : 0.05);
        }),
      );
      if (ch === "É") {
        for (let z = 0; z < depth; z++) {
          const cc = z === depth - 1 ? c : 0x9fc3d4;
          const g = z === depth - 1 ? glow : 0.05;
          v.set(x + 2, yTop + 2, z, cc, g);
          v.set(x + 3, yTop + 2, z, cc, g);
          v.set(x + 3, yTop + 3, z, cc, g);
          v.set(x + 4, yTop + 3, z, cc, g);
          v.set(x + 5, yTop + 3, z, cc, g);
        }
      }
      x += widths[i] + 1;
    });
  };
  word("MARCHÉ", GLYPHS, null, 22, 3, 0xffffff, 0.5);
  word("CANIGOU", GLYPHS, null, 8, 3, 0xffffff, 0.5);
  // chapeau de neige
  const add: [number, number, number][] = [];
  for (const c of v.cells.values())
    if (!v.has(c.x, c.y + 1, c.z) && !v.has(c.x, c.y + 2, c.z) && !v.has(c.x, c.y + 3, c.z) && noise2(c.x * 0.35 + 3, c.y) < 0.7)
      add.push([c.x, c.y + 1, c.z]);
  for (const [x, y, z] of add) v.set(x, y, z, 0xe8f5ff, 0.42, true);
  return v;
}

export function titleDu() {
  const v = new Vox();
  let x = -5;
  for (const ch of "DU") {
    SMALL[ch].forEach((row, r) =>
      [...row].forEach((px, k) => {
        if (px === "#") for (let z = 0; z < 2; z++) v.set(x + k, 4 - r, z, z ? 0xffc862 : 0xc98a2b, z ? 0.7 : 0.1);
      }),
    );
    x += 6;
  }
  return v;
}
