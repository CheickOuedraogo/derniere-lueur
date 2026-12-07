import { BUILD_BY_ID, C, ENEMIES, MAP } from './config';
import { Game } from './game';

/**
 * Mini-carte isométrique (même orientation que la vue de jeu).
 * Le fond (terrain exploré, ressources, bâtiments) est un pixel par case, redessiné
 * quelques fois par seconde ; les points mobiles sont tracés à chaque image.
 */
const POI_COLOR: Record<string, string> = { chest: '#ffd23f', cache: '#ffb52e', shrine: '#c79bff', camp: '#7ad97a' };

export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private base = document.createElement('canvas');
  private bctx: CanvasRenderingContext2D;
  private img: ImageData;
  private t = 0;
  private s: number;
  // cadrage (en coordonnées iso u = x − y, v = x + y), lissé vers la zone explorée
  private uc = 0;
  private vc = MAP;
  private ts: number;
  private tuc = 0;
  private tvc = MAP;

  constructor(private canvas: HTMLCanvasElement) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 200;
    const h = canvas.clientHeight || 108;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(dpr, dpr);
    this.s = (w - 8) / (2 * MAP);
    this.ts = this.s;
    this.base.width = MAP;
    this.base.height = MAP;
    this.bctx = this.base.getContext('2d')!;
    this.img = this.bctx.createImageData(MAP, MAP);
  }

  private redrawBase(g: Game) {
    const d = this.img.data;
    const land = g.world.land;
    const put = (i: number, r: number, gr: number, b: number, a = 255) => {
      d[i * 4] = r;
      d[i * 4 + 1] = gr;
      d[i * 4 + 2] = b;
      d[i * 4 + 3] = a;
    };
    for (let i = 0; i < MAP * MAP; i++) {
      if (!g.explored[i]) put(i, 0, 0, 0, 0);
      else if (land[i] === 0) put(i, 52, 58, 132);
      else if (land[i] === 1) put(i, 222, 196, 140);
      else put(i, 104, 190, 96);
    }
    for (const n of g.nodes) {
      const i = n.y * MAP + n.x;
      if (!n.alive || !g.explored[i]) continue;
      if (n.kind === 'tree') put(i, 46, 120, 60);
      else if (n.kind === 'rock') put(i, 150, 156, 170);
      else if (n.kind === 'ore') put(i, 110, 225, 255);
      else put(i, 255, 170, 40);
    }
    for (const [i, b] of g.buildings) {
      const def = BUILD_BY_ID[b.type];
      if (b.type === 'torch') put(i, 255, 214, 90);
      else if (def.blocks) put(i, 245, 236, 214);
      else put(i, 200, 160, 120);
    }
    this.bctx.putImageData(this.img, 0, 0);
    // cadrage : la zone explorée (et le joueur) remplit la mini-carte
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let y = 0; y < MAP; y++)
      for (let x = 0; x < MAP; x++) {
        if (!g.explored[y * MAP + x]) continue;
        const u = x - y, v = x + y;
        if (u < u0) u0 = u;
        if (u > u1) u1 = u;
        if (v < v0) v0 = v;
        if (v > v1) v1 = v;
      }
    if (u0 === Infinity) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const pad = 4;
    const span = Math.max(u1 - u0 + pad, 18);
    const spanV = Math.max(v1 - v0 + pad, 18);
    this.ts = Math.min(w / span, (2 * h) / spanV, 6);
    this.tuc = (u0 + u1) / 2;
    this.tvc = (v0 + v1) / 2 + 1;
  }

  /** case (x, y) → point de la mini-carte */
  private pt(x: number, y: number): [number, number] {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    return [w / 2 + (x - y - this.uc) * this.s, h / 2 + (x + y - this.vc) * this.s * 0.5];
  }

  draw(g: Game, dt: number) {
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 0.4;
      this.redrawBase(g);
    }
    const ctx = this.ctx;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const k = Math.min(1, dt * 4);
    this.s += (this.ts - this.s) * k;
    this.uc += (this.tuc - this.uc) * k;
    this.vc += (this.tvc - this.vc) * k;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const s = this.s;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    // repère isométrique : x → (s, s/2), y → (-s, s/2)
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dpr = this.canvas.width / w;
    ctx.setTransform(s * dpr, s * 0.5 * dpr, -s * dpr, s * 0.5 * dpr, (w / 2 - this.uc * s) * dpr, (h / 2 - this.vc * s * 0.5) * dpr);
    ctx.drawImage(this.base, 0, 0);
    ctx.restore();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dot = (x: number, y: number, r: number, fill: string, stroke = 'rgba(20,12,40,0.9)') => {
      const [px, py] = this.pt(x, y);
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    };
    const pulse = 0.5 + 0.5 * Math.sin(g.time * 5);

    // portails des ombres
    for (const gt of g.world.gates) {
      if (!g.isExplored(gt.x, gt.y)) continue;
      dot(gt.x, gt.y, 3, '#7b4bd6', '#e3d2ff');
    }
    // lieux à visiter
    for (const p of g.pois) {
      if (p.used || !g.isExplored(p.x, p.y)) continue;
      dot(p.x + 0.5, p.y + 0.5, 2.6 + pulse * 0.6, POI_COLOR[p.kind] ?? '#fff');
    }
    // phare
    const [lx, ly] = this.pt(C, C);
    ctx.fillStyle = '#ff5a6e';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(lx, ly - 6);
    ctx.lineTo(lx + 4, ly + 2);
    ctx.lineTo(lx - 4, ly + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // survivants, monstres, joueur
    for (const v of g.villagers) if (!v.inside) dot(v.x, v.y, 1.8, v.job === 'follow' ? '#b4ffb4' : '#7ad97a');
    for (const e of g.enemies) {
      const boss = !!ENEMIES[e.type].boss;
      if (e.burrow && !boss) continue; // les creuseurs sous terre restent cachés
      dot(e.x, e.y, boss ? 3.4 : 2, boss ? '#ff2d55' : '#ff6b81');
    }
    const p = g.player;
    if (!p.dead && !p.inside) dot(p.x, p.y, 3.2, '#ffffff', '#2b2142');
  }
}
