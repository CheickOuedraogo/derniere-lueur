// Champ de distance (Dijkstra depuis le phare) : les monstres le descendent.
// Les bâtiments ont un coût (pas infini) : un monstre préfère contourner un mur,
// mais s'il est enfermé il choisit le mur le plus faible et l'attaque.

class MinHeap {
  keys: number[] = [];
  vals: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(k: number, v: number) {
    const ks = this.keys;
    const vs = this.vals;
    let i = ks.length;
    ks.push(k);
    vs.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (ks[p] <= k) break;
      ks[i] = ks[p];
      vs[i] = vs[p];
      i = p;
    }
    ks[i] = k;
    vs[i] = v;
  }
  pop(): [number, number] {
    const ks = this.keys;
    const vs = this.vals;
    const topK = ks[0];
    const topV = vs[0];
    const lastK = ks.pop()!;
    const lastV = vs.pop()!;
    const n = ks.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && ks[c + 1] < ks[c]) c++;
        if (ks[c] >= lastK) break;
        ks[i] = ks[c];
        vs[i] = vs[c];
        i = c;
      }
      ks[i] = lastK;
      vs[i] = lastV;
    }
    return [topK, topV];
  }
}

const DIRS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414],
];
export const DIRS8 = DIRS;

/** block : cases (bâtiments) qu'on ne peut pas contourner en coupant le coin */
export function computeFlow(cost: Float32Array, goals: number[], size: number, block?: Uint8Array): Float32Array {
  const dist = new Float32Array(size * size).fill(Infinity);
  const heap = new MinHeap();
  for (const g of goals) {
    dist[g] = 0;
    heap.push(0, g);
  }
  while (heap.size) {
    const [d, i] = heap.pop();
    if (d > dist[i]) continue;
    const x = i % size;
    const y = (i / size) | 0;
    const enter = d === 0 ? 1 : cost[i]; // coût pour entrer dans la case i
    for (const [dx, dy, len] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
      const ni = ny * size + nx;
      if (cost[ni] === Infinity) continue;
      if (dx !== 0 && dy !== 0) {
        // pas de coupe de coin à travers un obstacle
        if (cost[y * size + nx] === Infinity && dist[y * size + nx] !== 0) continue;
        if (cost[ny * size + x] === Infinity && dist[ny * size + x] !== 0) continue;
        if (block && (block[y * size + nx] || block[ny * size + x])) continue;
      }
      const nd = d + enter * len;
      if (nd < dist[ni]) {
        dist[ni] = nd;
        heap.push(nd, ni);
      }
    }
  }
  return dist;
}
