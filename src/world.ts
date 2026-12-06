import { C, MAP, NodeKind } from './config';

export interface ResNode {
  id: number;
  kind: NodeKind;
  x: number; // tuile
  y: number;
  alive: boolean;
  prog: number; // progression de récolte 0..1
  variant: number; // 0..1
  shake: number;
  mimic: boolean; // faux arbre !
}

export type PoiKind = 'chest' | 'cache' | 'shrine' | 'camp';
export interface Poi {
  id: number;
  kind: PoiKind;
  x: number;
  y: number;
  used: boolean;
  variant: number;
}

export interface Gate {
  x: number;
  y: number;
  name: string;
}

export interface WorldData {
  land: Uint8Array; // 0 eau, 1 sable, 2 herbe
  nodes: ResNode[];
  gates: Gate[];
  pois: Poi[];
}

export function hash2(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function vnoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash2(xi, yi, seed), hash2(xi + 1, yi, seed), u),
    lerp(hash2(xi, yi + 1, seed), hash2(xi + 1, yi + 1, seed), u),
    v,
  );
}

/** case libre pour un lieu à découvrir */
export function poiSpotOk(w: { land: Uint8Array; gates: Gate[] }, pois: Poi[], x: number, y: number): boolean {
  if (x < 2 || y < 2 || x > MAP - 3 || y > MAP - 3) return false;
  if (w.land[y * MAP + x] !== 2) return false;
  const d = Math.hypot(x + 0.5 - C, y + 0.5 - C);
  if (d < 10) return false;
  if (w.gates.some((g) => Math.hypot(x + 0.5 - g.x, y + 0.5 - g.y) < 5)) return false;
  if (pois.some((p) => Math.hypot(p.x - x, p.y - y) < 6)) return false;
  return true;
}

export function generateWorld(seed: number): WorldData {
  const land = new Uint8Array(MAP * MAP);
  for (let y = 1; y < MAP - 1; y++) {
    for (let x = 1; x < MAP - 1; x++) {
      const d = Math.hypot(x + 0.5 - C, y + 0.5 - C);
      const edge = C - 4.6 + (vnoise(x * 0.13, y * 0.13, seed) - 0.5) * 8 + (vnoise(x * 0.4, y * 0.4, seed + 9) - 0.5) * 2;
      if (d < edge) land[y * MAP + x] = d > edge - 1.4 ? 1 : 2;
    }
  }

  const dirs = [
    { dx: -1, dy: -1, name: 'le Nord' },
    { dx: 1, dy: -1, name: "l'Est" },
    { dx: 1, dy: 1, name: 'le Sud' },
    { dx: -1, dy: 1, name: "l'Ouest" },
  ];
  const gates: Gate[] = dirs.map((dir) => {
    const n = Math.SQRT2;
    let gx = C + dir.dx * 8;
    let gy = C + dir.dy * 8;
    for (let d = 30; d > 6; d -= 0.5) {
      const x = C + (dir.dx / n) * d;
      const y = C + (dir.dy / n) * d;
      if (land[Math.floor(y) * MAP + Math.floor(x)] === 2) {
        gx = C + (dir.dx / n) * (d - 2);
        gy = C + (dir.dy / n) * (d - 2);
        break;
      }
    }
    return { x: gx, y: gy, name: dir.name };
  });

  // lieux à découvrir
  const rng = mulberry32(seed ^ 0x5eed);
  const pois: Poi[] = [];
  const want: [PoiKind, number][] = [['chest', 5], ['cache', 5], ['shrine', 2], ['camp', 3]];
  for (const [kind, n] of want) {
    let placed = 0;
    for (let tries = 0; tries < 600 && placed < n; tries++) {
      const x = Math.floor(rng() * MAP);
      const y = Math.floor(rng() * MAP);
      if (!poiSpotOk({ land, gates }, pois, x, y)) continue;
      pois.push({ id: pois.length, kind, x, y, used: false, variant: rng() });
      placed++;
    }
  }

  const nodes: ResNode[] = [];
  for (let y = 0; y < MAP; y++) {
    for (let x = 0; x < MAP; x++) {
      if (land[y * MAP + x] !== 2) continue;
      const d = Math.hypot(x + 0.5 - C, y + 0.5 - C);
      if (d < 7.5) continue;
      if (gates.some((g) => Math.hypot(x + 0.5 - g.x, y + 0.5 - g.y) < 3.5)) continue;
      if (pois.some((p) => Math.abs(p.x - x) <= 1 && Math.abs(p.y - y) <= 1)) continue;
      const h = hash2(x, y, seed + 3);
      const h2 = hash2(x, y, seed + 4);
      const tn = vnoise(x * 0.25, y * 0.25, seed + 1);
      const rn = vnoise(x * 0.3, y * 0.3, seed + 2);
      const on = vnoise(x * 0.35, y * 0.35, seed + 5);
      let kind: NodeKind | null = null;
      if (d > 11 && on > 0.8 && h < 0.3) kind = 'oil';
      else if (d > 14 && rn > 0.74 && h < 0.4) kind = 'ore';
      else if ((rn > 0.72 && h < 0.3) || h < 0.01) kind = 'rock';
      else if ((tn > 0.66 && h < 0.4) || (d < 12 && h < 0.05)) kind = 'tree';
      else if (d > 10 && h > 0.993) kind = 'oil';
      if (!kind) continue;
      nodes.push({ id: nodes.length, kind, x, y, alive: true, prog: 0, variant: h2, shake: 0, mimic: false });
    }
  }
  return { land, nodes, gates, pois };
}
