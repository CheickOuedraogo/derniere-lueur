import { BuildId, C, ENEMIES, EnemyId, LIGHT, MAP, PLAYER, TH, TW } from './config';
import { Enemy, Game, Villager } from './game';
import { hash2, Poi, ResNode } from './world';

const OUT = '#2b2142';
const GOX = MAP * (TW / 2);
const GOY = 110;
const LIGHT_SCALE = 0.5;
const FONT = '"Fredoka", "Trebuchet MS", system-ui, sans-serif';

const JOB_ICON: Record<string, string> = { wood: '🪓', stone: '⛏️', oil: '🛢️', keeper: '🔦', archer: '🏹', repair: '🔧', follow: '❗' };

export interface Ghost {
  tx: number;
  ty: number;
  id: BuildId;
  ok: boolean;
}

interface Item {
  d: number;
  f: () => void;
}

type Pt = { x: number; y: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  light: HTMLCanvasElement;
  lctx: CanvasRenderingContext2D;
  ground: HTMLCanvasElement | null = null;
  fog: HTMLCanvasElement | null = null;
  fctx: CanvasRenderingContext2D | null = null;
  worldSeed = -1;
  fogGame: Game | null = null;
  dpr = 1;
  zoom = 1;
  vw = 0;
  vh = 0;
  camX = 0;
  camY = 0;
  private eyes: { x: number; y: number; r: number }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.light = document.createElement('canvas');
    this.lctx = this.light.getContext('2d')!;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = window.innerWidth;
    const H = window.innerHeight;
    this.canvas.width = Math.floor(W * this.dpr);
    this.canvas.height = Math.floor(H * this.dpr);
    this.canvas.style.width = W + 'px';
    this.canvas.style.height = H + 'px';
    this.zoom = clamp(H / 760, 0.85, 1.5);
    this.vw = W / this.zoom;
    this.vh = H / this.zoom;
    // Le voile de nuit n'est fait que de dégradés doux : la demi-résolution suffit.
    this.light.width = Math.ceil(this.vw * LIGHT_SCALE);
    this.light.height = Math.ceil(this.vh * LIGHT_SCALE);
  }

  private camTarget(g: Game) {
    const p = g.player;
    const x = p.inside ? C + 0.6 : p.x;
    const y = p.inside ? C + 0.6 : p.y;
    return { x: (x - y) * (TW / 2), y: (x + y) * (TH / 2) - (p.inside ? 40 : 0) };
  }

  snapCamera(g: Game) {
    const t = this.camTarget(g);
    this.camX = t.x;
    this.camY = t.y;
  }

  follow(g: Game, dt: number) {
    const t = this.camTarget(g);
    const k = Math.min(1, dt * 6);
    this.camX += (t.x - this.camX) * k;
    this.camY += (t.y - this.camY) * k;
  }

  toWorld(mx: number, my: number): Pt {
    const ix = mx / this.zoom - this.vw / 2 + this.camX;
    const iy = my / this.zoom - this.vh / 2 + this.camY;
    return { x: (ix / (TW / 2) + iy / (TH / 2)) / 2, y: (iy / (TH / 2) - ix / (TW / 2)) / 2 };
  }

  private P(wx: number, wy: number, z = 0): Pt {
    return {
      x: (wx - wy) * (TW / 2) - this.camX + this.vw / 2,
      y: (wx + wy) * (TH / 2) - this.camY + this.vh / 2 - z,
    };
  }

  /* ------------------------------------------------------------------ */
  /* sol + brouillard pré-rendus                                         */
  /* ------------------------------------------------------------------ */

  private buildGround(g: Game) {
    const cv = document.createElement('canvas');
    cv.width = MAP * TW;
    cv.height = MAP * TH + GOY + 120;
    const c = cv.getContext('2d')!;
    const land = g.world.land;
    const isLand = (x: number, y: number) => x >= 0 && y >= 0 && x < MAP && y < MAP && land[y * MAP + x] !== 0;
    const grass = ['#79d65c', '#84dd63', '#70cf55', '#8be26b'];
    const sand = ['#f4dc90', '#efd384'];
    const SIDE = 20;
    const diamond = (cx: number, cy: number) => {
      c.beginPath();
      c.moveTo(cx, cy - TH / 2);
      c.lineTo(cx + TW / 2, cy);
      c.lineTo(cx, cy + TH / 2);
      c.lineTo(cx - TW / 2, cy);
      c.closePath();
    };
    for (let s = 0; s <= 2 * MAP - 2; s++) {
      for (let x = Math.max(0, s - MAP + 1); x <= Math.min(MAP - 1, s); x++) {
        const y = s - x;
        const kind = land[y * MAP + x];
        if (!kind) continue;
        const cx = (x - y) * (TW / 2) + GOX;
        const cy = (x + y + 1) * (TH / 2) + GOY;
        const sandy = kind === 1;
        if (!isLand(x + 1, y)) {
          c.fillStyle = sandy ? '#c9a05a' : '#9b693f';
          c.beginPath();
          c.moveTo(cx + TW / 2, cy);
          c.lineTo(cx, cy + TH / 2);
          c.lineTo(cx, cy + TH / 2 + SIDE);
          c.lineTo(cx + TW / 2, cy + SIDE);
          c.closePath();
          c.fill();
        }
        if (!isLand(x, y + 1)) {
          c.fillStyle = sandy ? '#dcb66d' : '#b57b4a';
          c.beginPath();
          c.moveTo(cx, cy + TH / 2);
          c.lineTo(cx - TW / 2, cy);
          c.lineTo(cx - TW / 2, cy + SIDE);
          c.lineTo(cx, cy + TH / 2 + SIDE);
          c.closePath();
          c.fill();
        }
        const h = hash2(x, y, g.seed);
        const dc = Math.hypot(x + 0.5 - C, y + 0.5 - C);
        const gateD = Math.min(...g.world.gates.map((q) => Math.hypot(x + 0.5 - q.x, y + 0.5 - q.y)));
        let col: string;
        if (dc < 3.2) col = (x + y) % 2 ? '#e7d6a8' : '#decc9b';
        else if (gateD < 3.4) col = (x + y) % 2 ? '#8a6bc2' : '#7f60b8';
        else if (sandy) col = sand[(h * 2) | 0];
        else col = grass[(h * 4) | 0];
        c.fillStyle = col;
        diamond(cx, cy);
        c.fill();
        if (dc < 3.2) {
          c.strokeStyle = 'rgba(120,95,60,0.35)';
          c.lineWidth = 1;
          c.stroke();
        } else if ((x + y) % 2 === 0 && !sandy) {
          c.fillStyle = 'rgba(255,255,255,0.045)';
          c.fill();
        }
        if (!sandy && dc >= 3.2 && gateD >= 3.4) {
          const h2 = hash2(x, y, g.seed + 77);
          if (h2 < 0.14) {
            const fx = cx + (hash2(x, y, 5) - 0.5) * 30;
            const fy = cy + (hash2(x, y, 6) - 0.5) * 12;
            c.fillStyle = '#4aa84a';
            c.fillRect(fx - 0.5, fy, 1.5, 5);
            c.fillStyle = ['#ff7eb6', '#ffe14d', '#ffffff', '#ff9a52'][(hash2(x, y, 7) * 4) | 0];
            c.beginPath();
            c.arc(fx, fy, 3, 0, 6.3);
            c.fill();
            c.fillStyle = '#ffd23f';
            c.beginPath();
            c.arc(fx, fy, 1.1, 0, 6.3);
            c.fill();
          } else if (h2 < 0.3) {
            const fx = cx + (hash2(x, y, 8) - 0.5) * 34;
            const fy = cy + (hash2(x, y, 9) - 0.5) * 14;
            c.strokeStyle = 'rgba(40,130,50,0.55)';
            c.lineWidth = 1.6;
            c.lineCap = 'round';
            c.beginPath();
            c.moveTo(fx - 3, fy);
            c.lineTo(fx - 4, fy - 5);
            c.moveTo(fx, fy);
            c.lineTo(fx, fy - 7);
            c.moveTo(fx + 3, fy);
            c.lineTo(fx + 4, fy - 5);
            c.stroke();
          }
        }
      }
    }
    this.ground = cv;
  }

  private buildFog(g: Game) {
    const cv = document.createElement('canvas');
    cv.width = MAP * TW;
    cv.height = MAP * TH + GOY + 160;
    const c = cv.getContext('2d')!;
    const land = g.world.land;
    for (let s = 0; s <= 2 * MAP - 2; s++) {
      for (let x = Math.max(0, s - MAP + 1); x <= Math.min(MAP - 1, s); x++) {
        const y = s - x;
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy++)
          for (let dx = -1; dx <= 1 && !near; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < MAP && ny < MAP && land[ny * MAP + nx]) near = true;
          }
        if (!near) continue;
        const cx = (x - y) * (TW / 2) + GOX;
        const cy = (x + y + 1) * (TH / 2) + GOY - 14;
        const h = hash2(x, y, 31);
        c.fillStyle = h < 0.5 ? '#3d3566' : '#433a6e';
        c.beginPath();
        c.ellipse(cx, cy, 50, 30, 0, 0, 6.3);
        c.fill();
        if (h > 0.6) {
          c.fillStyle = 'rgba(255,255,255,0.06)';
          c.beginPath();
          c.ellipse(cx - 8, cy - 10, 26, 14, 0, 0, 6.3);
          c.fill();
        }
      }
    }
    this.fog = cv;
    this.fctx = c;
    this.fogGame = g;
    for (let i = 0; i < g.explored.length; i++) if (g.explored[i]) this.clearFog(i);
    g.revealed.length = 0;
  }

  private clearFog(i: number) {
    const c = this.fctx!;
    const x = i % MAP;
    const y = (i / MAP) | 0;
    const cx = (x - y) * (TW / 2) + GOX;
    const cy = (x + y + 1) * (TH / 2) + GOY - 10;
    c.save();
    c.globalCompositeOperation = 'destination-out';
    c.translate(cx, cy);
    c.scale(1, 0.55);
    const gr = c.createRadialGradient(0, 0, 0, 0, 0, 74);
    gr.addColorStop(0, 'rgba(0,0,0,1)');
    gr.addColorStop(0.55, 'rgba(0,0,0,0.9)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = gr;
    c.fillRect(-74, -74, 148, 148);
    c.restore();
  }

  /* ------------------------------------------------------------------ */
  /* primitives                                                          */
  /* ------------------------------------------------------------------ */

  private shadow(x: number, y: number, rx: number, ry: number, a = 0.26) {
    const c = this.ctx;
    c.fillStyle = `rgba(30,20,60,${a})`;
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, 6.2832);
    c.fill();
  }

  private poly(pts: Pt[], fill: string, stroke = OUT, lw = 2.5) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i].x, pts[i].y);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    if (lw > 0) {
      c.strokeStyle = stroke;
      c.lineWidth = lw;
      c.lineJoin = 'round';
      c.stroke();
    }
  }

  private box(x0: number, y0: number, x1: number, y1: number, h: number, top: string, left: string, right: string, z0 = 0, flash = 0) {
    const a = this.P(x0, y0, z0);
    const b = this.P(x1, y0, z0);
    const c = this.P(x1, y1, z0);
    const d = this.P(x0, y1, z0);
    const up = (p: Pt) => ({ x: p.x, y: p.y - h });
    const f = flash > 0;
    this.poly([b, c, up(c), up(b)], f ? '#fff' : right);
    this.poly([d, c, up(c), up(d)], f ? '#fff' : left);
    this.poly([up(a), up(b), up(c), up(d)], f ? '#fff' : top);
  }

  private circle(x: number, y: number, r: number, fill: string, stroke = OUT, lw = 2.5) {
    const c = this.ctx;
    c.beginPath();
    c.arc(x, y, r, 0, 6.2832);
    c.fillStyle = fill;
    c.fill();
    if (lw > 0) {
      c.strokeStyle = stroke;
      c.lineWidth = lw;
      c.stroke();
    }
  }

  private ell(x: number, y: number, rx: number, ry: number, fill: string, stroke = OUT, lw = 2.5, rot = 0) {
    const c = this.ctx;
    c.beginPath();
    c.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, 6.2832);
    c.fillStyle = fill;
    c.fill();
    if (lw > 0) {
      c.strokeStyle = stroke;
      c.lineWidth = lw;
      c.stroke();
    }
  }

  private line(a: Pt, b: Pt, w: number, col: string, outline = true) {
    const c = this.ctx;
    c.lineCap = 'round';
    if (outline) {
      c.strokeStyle = OUT;
      c.lineWidth = w + 4;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }

  private bar(x: number, y: number, w: number, frac: number, col: string) {
    const c = this.ctx;
    c.fillStyle = 'rgba(20,12,40,0.7)';
    c.beginPath();
    c.roundRect(x - w / 2 - 2, y - 2, w + 4, 9, 4);
    c.fill();
    c.fillStyle = col;
    c.beginPath();
    c.roundRect(x - w / 2, y, Math.max(0, w * clamp(frac, 0, 1)), 5, 3);
    c.fill();
  }

  private ring(x: number, y: number, r: number, frac: number, col: string) {
    const c = this.ctx;
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(20,12,40,0.6)';
    c.lineWidth = 6;
    c.beginPath();
    c.arc(x, y, r, 0, 6.3);
    c.stroke();
    c.strokeStyle = col;
    c.lineWidth = 4;
    c.beginPath();
    c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(frac, 0, 1));
    c.stroke();
  }

  /* ------------------------------------------------------------------ */
  /* ressources                                                          */
  /* ------------------------------------------------------------------ */

  private drawTree(n: ResNode, t: number) {
    const c = this.ctx;
    const p = this.P(n.x + 0.5, n.y + 0.5);
    const sc = 0.92 + n.variant * 0.28;
    const sway = Math.sin(t * 1.6 + n.id) * 1.8 + (n.shake > 0 ? Math.sin(n.shake * 70) * 3 : 0);
    this.shadow(p.x, p.y + 2, 22 * sc, 10 * sc);
    c.beginPath();
    c.roundRect(p.x - 6 * sc, p.y - 32 * sc, 12 * sc, 34 * sc, 4);
    c.fillStyle = '#b5703f';
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 2.5;
    c.stroke();
    // faux arbre : des yeux qui clignent parfois sur le tronc
    if (n.mimic && Math.sin(t * 0.9 + n.id * 7) > 0.93) {
      this.ell(p.x - 3 * sc, p.y - 18 * sc, 2.2, 1.4, '#ffe14d', OUT, 1);
      this.ell(p.x + 3 * sc, p.y - 18 * sc, 2.2, 1.4, '#ffe14d', OUT, 1);
    }
    const pal = [['#46c05a', '#7ee27a'], ['#3aae56', '#6fd578'], ['#5ccf5e', '#97ec86'], ['#f0a03a', '#ffd070']][Math.floor(n.variant * 3.99)];
    const blobs: [number, number, number][] = [[-15, -42, 17], [16, -43, 18], [0, -60, 24], [-2, -40, 22]];
    for (const [bx, by, r] of blobs) this.circle(p.x + bx * sc + sway * (by / -60), p.y + by * sc, r * sc, pal[0]);
    this.circle(p.x - 6 * sc + sway, p.y - 66 * sc, 9 * sc, pal[1], pal[1], 0);
    this.circle(p.x - 17 * sc + sway * 0.7, p.y - 46 * sc, 5 * sc, pal[1], pal[1], 0);
  }

  private drawRock(n: ResNode, ore: boolean) {
    const c = this.ctx;
    const p = this.P(n.x + 0.5, n.y + 0.5);
    const sc = 0.9 + n.variant * 0.35;
    const x = p.x + (n.shake > 0 ? Math.sin(n.shake * 70) * 3 : 0);
    this.shadow(p.x, p.y + 2, 24 * sc, 11 * sc);
    const base = ore ? '#8f9bb3' : '#b4bfcc';
    const dark = ore ? '#6a7691' : '#8e9aaa';
    c.beginPath();
    c.moveTo(x - 24 * sc, p.y - 2);
    c.quadraticCurveTo(x - 28 * sc, p.y - 22 * sc, x - 10 * sc, p.y - 30 * sc);
    c.quadraticCurveTo(x + 6 * sc, p.y - 38 * sc, x + 20 * sc, p.y - 24 * sc);
    c.quadraticCurveTo(x + 30 * sc, p.y - 10 * sc, x + 24 * sc, p.y - 2);
    c.quadraticCurveTo(x, p.y + 6, x - 24 * sc, p.y - 2);
    c.closePath();
    c.fillStyle = base;
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 2.5;
    c.lineJoin = 'round';
    c.stroke();
    c.beginPath();
    c.moveTo(x + 4 * sc, p.y - 34 * sc);
    c.quadraticCurveTo(x + 24 * sc, p.y - 20 * sc, x + 24 * sc, p.y - 2);
    c.quadraticCurveTo(x + 10 * sc, p.y + 4, x + 2 * sc, p.y - 2);
    c.closePath();
    c.fillStyle = dark;
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath();
    c.ellipse(x - 10 * sc, p.y - 24 * sc, 7 * sc, 4 * sc, -0.5, 0, 6.3);
    c.fill();
    if (ore) {
      const crystals: [number, number, number, number][] = [[-8, -26, 8, 24], [6, -24, 7, 30], [14, -14, 6, 18]];
      for (const [cx, cy, w, h] of crystals) {
        this.poly([{ x: x + cx * sc - w * sc, y: p.y + cy * sc + 6 }, { x: x + cx * sc, y: p.y + cy * sc - h * sc }, { x: x + cx * sc + w * sc, y: p.y + cy * sc + 6 }], '#4fd8ff');
        this.poly([{ x: x + cx * sc, y: p.y + cy * sc - h * sc }, { x: x + cx * sc + w * sc, y: p.y + cy * sc + 6 }, { x: x + cx * sc + 1, y: p.y + cy * sc + 6 }], '#a6efff', OUT, 0);
      }
    }
  }

  private barrel(x: number, y: number) {
    const c = this.ctx;
    c.beginPath();
    c.roundRect(x - 9, y - 24, 18, 24, 5);
    c.fillStyle = '#b5703f';
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = '#ffb52e';
    c.fillRect(x - 9, y - 17, 18, 3);
    c.fillRect(x - 9, y - 8, 18, 3);
    this.ell(x, y - 24, 9, 3.5, '#8a5530', OUT, 2);
  }

  private drawOilNode(n: ResNode, t: number) {
    const c = this.ctx;
    const p = this.P(n.x + 0.5, n.y + 0.5);
    const sh = n.shake > 0 ? Math.sin(n.shake * 70) * 2 : 0;
    this.ell(p.x, p.y, 27, 13, '#2a1e16', OUT, 2.5);
    c.fillStyle = 'rgba(255,181,46,0.35)';
    c.beginPath();
    c.ellipse(p.x - 6, p.y - 3, 12, 4, -0.2, 0, 6.3);
    c.fill();
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.7 + i / 3 + n.variant) % 1;
      c.globalAlpha = 1 - k;
      this.circle(p.x + (i - 1) * 9, p.y - 2 - k * 10, 2 + k * 2, '#5a4030', '#ffb52e', 1);
    }
    c.globalAlpha = 1;
    this.barrel(p.x + 12 + sh, p.y - 4);
  }

  /* ------------------------------------------------------------------ */
  /* lieux à découvrir                                                   */
  /* ------------------------------------------------------------------ */

  private drawPoi(poi: Poi, t: number) {
    const c = this.ctx;
    const p = this.P(poi.x + 0.5, poi.y + 0.5);
    const glow = !poi.used ? 0.5 + Math.sin(t * 3 + poi.id) * 0.5 : 0;
    if (!poi.used) {
      c.fillStyle = `rgba(255,230,120,${0.15 + glow * 0.2})`;
      c.beginPath();
      c.ellipse(p.x, p.y, 40, 20, 0, 0, 6.3);
      c.fill();
    }
    switch (poi.kind) {
      case 'chest': {
        this.box(poi.x - 0.1, poi.y + 0.05, poi.x + 0.2, poi.y + 0.35, 34, '#d7d1c4', '#b3ab9b', '#8f8778');
        this.box(poi.x + 0.75, poi.y + 0.05, poi.x + 1.05, poi.y + 0.35, 22, '#d7d1c4', '#b3ab9b', '#8f8778');
        this.shadow(p.x, p.y + 2, 20, 9);
        this.box(poi.x + 0.25, poi.y + 0.3, poi.x + 0.75, poi.y + 0.7, 16, '#c98d52', '#a8703c', '#86552c');
        if (poi.used) {
          const a = this.P(poi.x + 0.25, poi.y + 0.3, 16);
          const b = this.P(poi.x + 0.75, poi.y + 0.3, 16);
          this.poly([a, b, { x: b.x, y: b.y - 14 }, { x: a.x, y: a.y - 14 }], '#a8703c');
        } else {
          this.box(poi.x + 0.23, poi.y + 0.28, poi.x + 0.77, poi.y + 0.72, 7, '#e0a35f', '#c98d52', '#a8703c', 16);
          const q = this.P(poi.x + 0.5, poi.y + 0.72, 15);
          this.circle(q.x, q.y, 3.5, '#ffd23f');
        }
        break;
      }
      case 'cache': {
        const spots: [number, number][] = [[0.3, 0.3], [0.7, 0.35], [0.45, 0.7]];
        for (const [sx, sy] of spots) {
          const q = this.P(poi.x + sx, poi.y + sy);
          this.shadow(q.x, q.y, 11, 5);
          if (poi.used) this.ell(q.x, q.y - 6, 10, 7, '#8a5530');
          else this.barrel(q.x, q.y);
        }
        if (!poi.used) {
          const q = this.P(poi.x + 0.5, poi.y + 0.5, 46 + Math.sin(t * 3) * 3);
          this.dropIcon(q.x, q.y, 7);
        }
        break;
      }
      case 'shrine': {
        this.box(poi.x + 0.2, poi.y + 0.2, poi.x + 0.8, poi.y + 0.8, 8, '#cfd6df', '#9aa5b3', '#76828f');
        const base = this.P(poi.x + 0.5, poi.y + 0.5, 8);
        this.poly(
          [{ x: base.x - 11, y: base.y }, { x: base.x - 7, y: base.y - 52 }, { x: base.x, y: base.y - 62 }, { x: base.x + 7, y: base.y - 52 }, { x: base.x + 11, y: base.y }],
          '#b9c3d9',
        );
        c.strokeStyle = poi.used ? '#6b6b8a' : '#c58bff';
        c.lineWidth = 3;
        c.beginPath();
        c.arc(base.x, base.y - 30, 6, 0, 6.3);
        c.moveTo(base.x, base.y - 44);
        c.lineTo(base.x, base.y - 18);
        c.stroke();
        if (!poi.used) {
          c.save();
          c.globalCompositeOperation = 'lighter';
          const gr = c.createRadialGradient(base.x, base.y - 30, 0, base.x, base.y - 30, 40);
          gr.addColorStop(0, `rgba(200,140,255,${0.4 + glow * 0.3})`);
          gr.addColorStop(1, 'rgba(200,140,255,0)');
          c.fillStyle = gr;
          c.fillRect(base.x - 40, base.y - 70, 80, 80);
          c.restore();
        }
        break;
      }
      case 'camp': {
        const a = this.P(poi.x + 0.05, poi.y + 0.1);
        const b = this.P(poi.x + 0.6, poi.y + 0.1);
        const d = this.P(poi.x + 0.05, poi.y + 0.55);
        const top = this.P(poi.x + 0.32, poi.y + 0.32, 38);
        this.poly([d, b, top], '#e86a5a');
        this.poly([a, d, top], '#ff8a75');
        const f = this.P(poi.x + 0.75, poi.y + 0.75);
        this.ell(f.x, f.y, 10, 5, '#6b5a4a');
        if (!poi.used) {
          const fl = 1 + Math.sin(t * 14 + poi.id) * 0.15;
          c.beginPath();
          c.moveTo(f.x, f.y - 18 * fl);
          c.bezierCurveTo(f.x + 8, f.y - 6, f.x + 6, f.y, f.x, f.y);
          c.bezierCurveTo(f.x - 6, f.y, f.x - 8, f.y - 6, f.x, f.y - 18 * fl);
          c.fillStyle = '#ff8a2b';
          c.fill();
          c.strokeStyle = OUT;
          c.lineWidth = 2;
          c.stroke();
          const s = this.P(poi.x + 0.9, poi.y + 0.3);
          this.drawPerson(s.x, s.y, '#7ad97a', null, Math.sin(t * 6) > 0 ? 1 : 0, t, false);
          c.font = `700 20px ${FONT}`;
          c.textAlign = 'center';
          c.fillStyle = '#ffd23f';
          c.strokeStyle = OUT;
          c.lineWidth = 4;
          const yy = s.y - 50 + Math.sin(t * 5) * 3;
          c.strokeText('!', s.x, yy);
          c.fillText('!', s.x, yy);
        }
        break;
      }
    }
  }

  private dropIcon(x: number, y: number, r: number) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x, y - r * 1.8);
    c.bezierCurveTo(x + r, y - r * 0.4, x + r, y + r, x, y + r);
    c.bezierCurveTo(x - r, y + r, x - r, y - r * 0.4, x, y - r * 1.8);
    c.fillStyle = '#ffb52e';
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 2.5;
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.beginPath();
    c.ellipse(x - r * 0.35, y - r * 0.1, r * 0.2, r * 0.35, 0.3, 0, 6.3);
    c.fill();
  }

  /* ------------------------------------------------------------------ */
  /* bâtiments                                                           */
  /* ------------------------------------------------------------------ */

  /** épines vertes sur le dessus d'un mur (bénédiction Ronces) */
  private thorns(x0: number, y0: number, x1: number, y1: number, h: number) {
    const c = this.ctx;
    c.fillStyle = '#5fbf4a';
    c.strokeStyle = OUT;
    c.lineWidth = 1.5;
    for (let i = 0; i < 4; i++) {
      const k = (i + 0.5) / 4;
      for (const [ax, ay] of [[x0 + (x1 - x0) * k, y1], [x1, y0 + (y1 - y0) * k]]) {
        const b = this.P(ax, ay, h);
        c.beginPath();
        c.moveTo(b.x - 3.5, b.y);
        c.lineTo(b.x, b.y - 9);
        c.lineTo(b.x + 3.5, b.y);
        c.closePath();
        c.fill();
        c.stroke();
      }
    }
  }

  drawBuilding(type: BuildId, tx: number, ty: number, o: { flash?: number; hp?: number; max?: number; aim?: number; age?: number; t: number; alpha?: number; out?: boolean; lvl?: number; thorns?: boolean }) {
    const c = this.ctx;
    const x0 = tx + 0.07;
    const y0 = ty + 0.07;
    const x1 = tx + 0.93;
    const y1 = ty + 0.93;
    const f = o.flash ?? 0;
    const pop = o.age !== undefined && o.age < 0.25 ? 1 - Math.pow(1 - o.age / 0.25, 2) * 0.5 : 1;
    const al = o.alpha ?? 1;
    c.globalAlpha = al;
    const cen = this.P(tx + 0.5, ty + 0.5);
    const planks = (h: number, ks: number[], col: string, w: number) => {
      c.strokeStyle = col;
      c.lineWidth = w;
      for (const k of ks) {
        const l1 = this.P(x0, y1, h * k);
        const l2 = this.P(x1, y1, h * k);
        const r2 = this.P(x1, y0, h * k);
        c.beginPath();
        c.moveTo(l1.x, l1.y);
        c.lineTo(l2.x, l2.y);
        c.lineTo(r2.x, r2.y);
        c.stroke();
      }
    };
    switch (type) {
      case 'wall': {
        const h = 30 * pop;
        this.box(x0, y0, x1, y1, h, '#efc27f', '#cf9455', '#a8703c', 0, f);
        planks(h, [0.33, 0.66], 'rgba(60,30,10,0.45)', 2);
        if (o.thorns) this.thorns(x0, y0, x1, y1, h);
        break;
      }
      case 'stonewall': {
        const h = 38 * pop;
        this.box(x0, y0, x1, y1, h, '#cfd6df', '#9aa5b3', '#76828f', 0, f);
        planks(h, [0.25, 0.5, 0.75], 'rgba(30,30,50,0.4)', 1.6);
        if (o.thorns) this.thorns(x0, y0, x1, y1, h);
        break;
      }
      case 'torch': {
        this.shadow(cen.x, cen.y + 2, 12, 6);
        this.box(tx + 0.4, ty + 0.4, tx + 0.6, ty + 0.6, 26 * pop, '#c98d52', '#a8703c', '#7d4f26', 0, f);
        const fy = cen.y - 26 * pop;
        this.ell(cen.x, fy, 7, 3.5, '#5a3b2a', OUT, 2);
        if (o.out) {
          for (let i = 0; i < 3; i++) {
            const k = (o.t * 0.6 + i / 3) % 1;
            c.globalAlpha = (1 - k) * 0.6 * al;
            this.circle(cen.x + Math.sin(k * 6 + i) * 4, fy - 6 - k * 26, 3 + k * 5, '#8a8a9a', OUT, 0);
          }
          c.globalAlpha = al;
          break;
        }
        const fl = 1 + Math.sin(o.t * 14 + tx * 3 + ty) * 0.12;
        c.beginPath();
        c.moveTo(cen.x, fy - 26 * fl);
        c.bezierCurveTo(cen.x + 12, fy - 10, cen.x + 9, fy + 2, cen.x, fy + 3);
        c.bezierCurveTo(cen.x - 9, fy + 2, cen.x - 12, fy - 10, cen.x, fy - 26 * fl);
        c.fillStyle = '#ff8a2b';
        c.fill();
        c.strokeStyle = OUT;
        c.lineWidth = 2;
        c.stroke();
        c.beginPath();
        c.moveTo(cen.x, fy - 15 * fl);
        c.bezierCurveTo(cen.x + 6, fy - 6, cen.x + 5, fy, cen.x, fy + 1);
        c.bezierCurveTo(cen.x - 5, fy, cen.x - 6, fy - 6, cen.x, fy - 15 * fl);
        c.fillStyle = '#ffe56b';
        c.fill();
        break;
      }
      case 'spikes': {
        const a = this.P(x0 + 0.05, y0 + 0.05);
        const b = this.P(x1 - 0.05, y0 + 0.05);
        const cc = this.P(x1 - 0.05, y1 - 0.05);
        const d = this.P(x0 + 0.05, y1 - 0.05);
        this.poly([a, b, cc, d], '#7c6a58');
        const spots: [number, number][] = [[0.3, 0.3], [0.7, 0.3], [0.5, 0.5], [0.3, 0.7], [0.7, 0.7]];
        for (const [sx, sy] of spots) {
          const q = this.P(tx + sx, ty + sy);
          const h = 20 * pop;
          this.poly([{ x: q.x - 6, y: q.y }, { x: q.x, y: q.y - h }, { x: q.x + 6, y: q.y }], f > 0 ? '#fff' : '#cfd8e3');
          this.poly([{ x: q.x, y: q.y - h }, { x: q.x + 6, y: q.y }, { x: q.x + 1, y: q.y }], '#8995a6', OUT, 0);
        }
        break;
      }
      case 'turret': {
        this.box(tx + 0.12, ty + 0.12, tx + 0.88, ty + 0.88, 18 * pop, '#c7ced8', '#9aa5b3', '#76828f', 0, f);
        const hz = 18 * pop;
        const head = this.P(tx + 0.5, ty + 0.5, hz + 12);
        const a = o.aim ?? 0.8;
        const tip = this.P(tx + 0.5 + Math.cos(a) * 0.75, ty + 0.5 + Math.sin(a) * 0.75, hz + 12);
        this.line(head, tip, 5, '#c98d52');
        this.circle(head.x, head.y, 11, f > 0 ? '#fff' : '#ff7a59');
        this.circle(head.x - 3, head.y - 3, 3, '#ffd0c2', OUT, 0);
        break;
      }
    }
    // pastilles de niveau (bâtiment amélioré)
    if ((o.lvl ?? 1) > 1) {
      const n = o.lvl ?? 1;
      const base = this.P(tx + 0.93, ty + 0.93, 4);
      for (let i = 0; i < n - 1; i++) {
        const px = base.x - (n - 2) * 6 + i * 12;
        const py = base.y - 2;
        this.poly([{ x: px, y: py - 6 }, { x: px + 5, y: py }, { x: px, y: py + 6 }, { x: px - 5, y: py }], '#ffd23f');
      }
    }
    c.globalAlpha = 1;
    if (o.hp !== undefined && o.max !== undefined && o.hp < o.max) {
      const p = this.P(tx + 0.5, ty + 0.5, type === 'spikes' ? 26 : type === 'stonewall' ? 50 : 44);
      const r = o.hp / o.max;
      this.bar(p.x, p.y, 30, r, r > 0.5 ? '#6fe86f' : r > 0.25 ? '#ffd23f' : '#ff5a5a');
    }
  }

  private drawLighthouse(g: Game) {
    const c = this.ctx;
    const cen = this.P(C, C);
    const flash = g.lhFlash > 0;
    this.shadow(cen.x, cen.y + 4, 62, 28, 0.3);
    this.box(C - 1.15, C - 1.15, C + 1.15, C + 1.15, 18, flash ? '#fff' : '#d8dee8', flash ? '#fff' : '#aab4c3', flash ? '#fff' : '#808c9c');
    const base = cen.y - 18;
    const cx = cen.x;
    const wAt = (z: number) => 30 - (z / 100) * 12;
    for (let i = 0; i < 5; i++) {
      const z0 = i * 20;
      const z1 = (i + 1) * 20;
      this.poly(
        [{ x: cx - wAt(z0), y: base - z0 }, { x: cx + wAt(z0), y: base - z0 }, { x: cx + wAt(z1), y: base - z1 }, { x: cx - wAt(z1), y: base - z1 }],
        flash ? '#fff' : i % 2 === 0 ? '#ff5d6c' : '#fffaf0',
      );
      c.fillStyle = 'rgba(40,20,80,0.14)';
      c.beginPath();
      c.moveTo(cx + wAt(z0) * 0.25, base - z0);
      c.lineTo(cx + wAt(z0), base - z0);
      c.lineTo(cx + wAt(z1), base - z1);
      c.lineTo(cx + wAt(z1) * 0.25, base - z1);
      c.closePath();
      c.fill();
    }
    c.beginPath();
    c.roundRect(cx - 7, base - 20, 14, 20, [7, 7, 0, 0]);
    c.fillStyle = '#7a4a2a';
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 2.5;
    c.stroke();
    c.beginPath();
    c.roundRect(cx - 5, base - 62, 10, 14, 5);
    c.fillStyle = '#7ec8ff';
    c.fill();
    c.stroke();
    const gy = base - 100;
    this.ell(cx, gy, 26, 9, '#4a4a68');
    const oilF = g.oil / g.oilMax;
    const pulse = 0.85 + Math.sin(g.time * 3) * 0.15;
    c.beginPath();
    c.roundRect(cx - 13, gy - 26, 26, 24, 4);
    c.fillStyle = g.oil > 0 ? `rgb(255,${(200 + pulse * 40 * oilF) | 0},${(80 + 40 * oilF) | 0})` : '#4a4560';
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 2.5;
    c.stroke();
    if (g.player.inside) {
      this.circle(cx + 3, gy - 11, 6, '#ffd9b0', OUT, 2);
      c.beginPath();
      c.arc(cx + 3, gy - 12, 6.5, Math.PI * 1.05, Math.PI * 1.95);
      c.fillStyle = '#ff7a59';
      c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,0.6)';
    c.fillRect(cx - 9, gy - 22, 4, 14);
    this.poly([{ x: cx - 18, y: gy - 26 }, { x: cx, y: gy - 50 }, { x: cx + 18, y: gy - 26 }], flash ? '#fff' : '#ff5d6c');
    this.circle(cx, gy - 52, 4, '#ffd23f');
  }

  /* ------------------------------------------------------------------ */
  /* personnages                                                         */
  /* ------------------------------------------------------------------ */

  private drawPerson(x: number, y: number, body: string, hat: string | null, wave: number, t: number, moving: boolean, flash = false) {
    const c = this.ctx;
    const bob = moving ? Math.abs(Math.sin(t * 10)) * 2 : 0;
    this.shadow(x, y, 9, 4.5);
    const st = moving ? Math.sin(t * 10) * 3 : 0;
    this.ell(x - 3.5, y - 2 + st * 0.3, 3.5, 3, '#5a3b2a', OUT, 2);
    this.ell(x + 3.5, y - 2 - st * 0.3, 3.5, 3, '#5a3b2a', OUT, 2);
    this.ell(x, y - 12 - bob, 7.5, 9, flash ? '#fff' : body, OUT, 2);
    const hy = y - 26 - bob;
    this.circle(x, hy, 7.5, flash ? '#fff' : '#ffd9b0', OUT, 2);
    this.circle(x - 2.5, hy + 1, 1.2, OUT, OUT, 0);
    this.circle(x + 2.5, hy + 1, 1.2, OUT, OUT, 0);
    if (hat) {
      c.beginPath();
      c.arc(x, hy - 1, 8, Math.PI * 1.05, Math.PI * 1.95);
      c.closePath();
      c.fillStyle = hat;
      c.fill();
      c.strokeStyle = OUT;
      c.lineWidth = 2;
      c.stroke();
    }
    if (wave) {
      c.strokeStyle = OUT;
      c.lineWidth = 3;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x + 6, y - 15 - bob);
      c.lineTo(x + 12, y - 28 - bob);
      c.stroke();
      this.circle(x + 12, y - 29 - bob, 2.6, '#ffd9b0', OUT, 1.5);
    }
  }

  private drawVillager(v: Villager) {
    const p = this.P(v.x, v.y);
    const hats: Record<string, string | null> = { oil: '#3a3040', wood: '#a0703f', stone: '#9aa5b3', archer: '#4fae4a', repair: '#ffd23f', keeper: '#ff5d6c', idle: null, follow: null };
    const bodies: Record<string, string> = { oil: '#ffb52e', wood: '#e07a4a', stone: '#6c7a96', archer: '#3f8f52', repair: '#e0a030', keeper: '#c04a5a', idle: '#8a7ad0', follow: '#7ad97a' };
    if (v.job === 'wood' || v.job === 'stone' || v.job === 'repair') {
      const sw = v.working > 0 ? Math.sin(v.t * 18) * 0.8 : 0.3;
      const hand = { x: p.x + 7, y: p.y - 14 };
      const tip = { x: hand.x + Math.cos(-1.2 + sw) * 12, y: hand.y + Math.sin(-1.2 + sw) * 12 };
      this.line(hand, tip, 2.5, '#a8703c');
      this.circle(tip.x, tip.y, 3.5, v.job === 'repair' ? '#9aa5b3' : '#cfd8e3', OUT, 1.5);
    }
    if (v.job === 'archer') {
      const c = this.ctx;
      c.strokeStyle = '#8a5530';
      c.lineWidth = 3;
      c.beginPath();
      c.arc(p.x + 9, p.y - 16, 9, -1.3, 1.3);
      c.stroke();
    }
    this.drawPerson(p.x, p.y, bodies[v.job], hats[v.job], v.job === 'follow' ? 1 : 0, v.t, v.moving, v.flash > 0);
    if (v.carry > 0) {
      if (v.carryKind === 'wood') this.line({ x: p.x - 10, y: p.y - 34 }, { x: p.x + 10, y: p.y - 38 }, 5, '#b5703f');
      else if (v.carryKind === 'oil') this.barrelAt(p.x, p.y - 34);
      else this.circle(p.x, p.y - 38, 6, '#b9c3cf');
    }
    // icône du métier au-dessus de la tête
    const icon = JOB_ICON[v.job];
    if (icon) {
      const c = this.ctx;
      const by = p.y - (v.carry > 0 ? 58 : 48) + Math.sin(v.t * 3) * 1.5;
      c.fillStyle = 'rgba(30,20,50,0.75)';
      c.beginPath();
      c.arc(p.x, by, 10, 0, Math.PI * 2);
      c.fill();
      c.font = '12px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(icon, p.x, by + 1);
    }
    if (v.hp < v.max) this.bar(p.x, p.y + 5, 22, v.hp / v.max, '#8dff9a');
  }

  private barrelAt(x: number, y: number) {
    this.ctx.fillStyle = '#b5703f';
    this.ctx.strokeStyle = OUT;
    this.ctx.lineWidth = 2;
    this.ctx.beginPath();
    this.ctx.roundRect(x - 6, y - 9, 12, 14, 3);
    this.ctx.fill();
    this.ctx.stroke();
    this.line({ x: x - 6, y: y - 3 }, { x: x + 6, y: y - 3 }, 2, OUT);
  }

  private eyesAt(cx: number, cy: number, sp: number, r: number, e: Enemy, angry: boolean, col = '#ffffff') {
    const c = this.ctx;
    const sdx = e.fx - e.fy;
    const sdy = (e.fx + e.fy) * 0.5;
    const l = Math.hypot(sdx, sdy) || 1;
    const ox = (sdx / l) * r * 0.4;
    const oy = (sdy / l) * r * 0.4;
    for (const s of [-1, 1]) {
      this.ell(cx + s * sp, cy, r, r * 1.15, col, OUT, 2);
      this.circle(cx + s * sp + ox, cy + oy, r * 0.55, OUT, OUT, 0);
      this.circle(cx + s * sp + ox - r * 0.2, cy + oy - r * 0.25, r * 0.2, '#fff', OUT, 0);
      this.eyes.push({ x: cx + s * sp + ox, y: cy + oy, r: r * 0.8 });
      if (angry) {
        c.strokeStyle = OUT;
        c.lineWidth = 3;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(cx + s * sp - s * r * 1.1, cy - r * 1.5);
        c.lineTo(cx + s * sp + s * r * 0.9, cy - r * 1.0);
        c.stroke();
      }
    }
  }

  private drawEnemy(g: Game, e: Enemy, t: number) {
    const c = this.ctx;
    const def = ENEMIES[e.type];
    const p = this.P(e.x, e.y);
    const R = def.radius * 50;

    if (e.burrow) {
      const k = Math.sin(e.t * 12) * 2;
      this.ell(p.x, p.y - 4, 18 + k, 9, '#a0703f');
      this.ell(p.x - 3, p.y - 8, 8, 4, '#c08a55', OUT, 0);
      return;
    }

    const fl = !!def.flying;
    const bob = Math.sin(e.t * 8 + e.wob);
    const z = fl ? 40 + Math.sin(e.t * 5 + e.wob) * 6 : 0;
    this.shadow(p.x, p.y, R * 1.05, R * 0.5, fl ? 0.2 : 0.28);
    if (e.elite) {
      // élite : halo doré pulsant au sol
      const k = 1 + Math.sin(t * 6 + e.wob) * 0.08;
      this.ctx.globalAlpha = 0.85;
      this.ell(p.x, p.y, R * 1.5 * k, R * 0.75 * k, 'rgba(255,210,63,0.25)', '#ffd23f', 3);
      this.ctx.globalAlpha = 1;
    }
    let lx = 0;
    let ly = 0;
    if (e.attacking > 0) {
      const sdx = e.fx - e.fy;
      const sdy = (e.fx + e.fy) * 0.5;
      const l = Math.hypot(sdx, sdy) || 1;
      lx = (sdx / l) * 7;
      ly = (sdy / l) * 7;
    }
    const rx = R * 1.1 * (1 - bob * 0.05);
    const ry = R * (e.type === 'spitter' ? 1.25 : 1) * (1 + bob * 0.07);
    const cx = p.x + lx;
    const cy = p.y - z - ry * 0.95 + ly;
    const fwhite = e.flash > 0;
    const body = fwhite ? '#ffffff' : def.color;
    const belly = fwhite ? '#ffffff' : def.color2;

    if (e.type === 'moth') {
      const flap = Math.sin(e.t * 26) * 0.8;
      for (const s of [-1, 1]) {
        this.ell(cx + s * (12 + flap * 3), cy - 6, 13, 9 + flap * 3, fwhite ? '#fff' : '#f4e3a0', OUT, 2, s * 0.5);
        this.circle(cx + s * (13 + flap * 3), cy - 7, 3.5, '#c58b3a', OUT, 0);
      }
      this.ell(cx, cy, 6, 10, body);
      this.eyesAt(cx, cy - 4, 3.5, 2.6, e, false, '#ff9a52');
    } else if (e.type === 'shade') {
      const lit = g.isLit(e.x, e.y);
      c.globalAlpha = lit ? 1 : 0.6;
      c.beginPath();
      c.moveTo(cx - rx, cy + ry * 0.4);
      c.quadraticCurveTo(cx - rx, cy - ry * 1.2, cx, cy - ry * 1.15);
      c.quadraticCurveTo(cx + rx, cy - ry * 1.2, cx + rx, cy + ry * 0.4);
      for (let i = 0; i < 4; i++) {
        const wx = cx + rx - ((i + 1) / 4) * rx * 2;
        c.quadraticCurveTo(wx + rx * 0.25, cy + ry * (1 + Math.sin(e.t * 9 + i) * 0.15), wx, cy + ry * 0.4);
      }
      c.closePath();
      c.fillStyle = fwhite ? '#fff' : def.color;
      c.fill();
      c.strokeStyle = lit ? '#ffe08a' : '#8f7ad6';
      c.lineWidth = lit ? 3.5 : 2;
      c.stroke();
      c.globalAlpha = 1;
      this.eyesAt(cx, cy - ry * 0.3, rx * 0.36, 4.2, e, true, '#e9e0ff');
    } else {
      if (!fl) {
        const st = Math.sin(e.t * 10 + e.wob) * 3;
        this.ell(cx - rx * 0.5, p.y - 2 + st * 0.3, R * 0.3, R * 0.18, def.color2);
        this.ell(cx + rx * 0.5, p.y - 2 - st * 0.3, R * 0.3, R * 0.18, def.color2);
      }
      if (e.type === 'brute' || e.type === 'ogre') {
        for (const s of [-1, 1]) this.poly([{ x: cx + s * rx * 0.55, y: cy - ry * 0.7 }, { x: cx + s * rx * 0.95, y: cy - ry * 1.5 }, { x: cx + s * rx * 0.2, y: cy - ry * 0.95 }], '#fff2c9');
      }
      if (e.type === 'digger') {
        for (const s of [-1, 1]) this.poly([{ x: cx + s * rx * 0.8, y: cy + ry * 0.2 }, { x: cx + s * rx * 1.25, y: cy + ry * 0.5 }, { x: cx + s * rx * 0.75, y: cy + ry * 0.6 }], '#fff2c9');
      }
      this.ell(cx, cy, rx, ry, body);
      if (e.type === 'mimic') {
        for (const [bx, by, r] of [[-12, -18, 14], [12, -18, 14], [0, -28, 17]] as [number, number, number][]) this.circle(cx + bx, cy + by, r, fwhite ? '#fff' : '#46c05a');
      }
      this.ell(cx, cy + ry * 0.28, rx * 0.65, ry * 0.5, belly, OUT, 0);
      c.fillStyle = 'rgba(255,255,255,0.35)';
      c.beginPath();
      c.ellipse(cx - rx * 0.4, cy - ry * 0.55, rx * 0.2, ry * 0.12, -0.6, 0, 6.3);
      c.fill();
      if (e.type === 'bomber') {
        const fx = cx + 4;
        const fy = cy - ry;
        c.strokeStyle = OUT;
        c.lineWidth = 3;
        c.beginPath();
        c.moveTo(fx, fy + 2);
        c.quadraticCurveTo(fx + 6, fy - 8, fx + 2, fy - 14);
        c.stroke();
        this.circle(fx + 2, fy - 15, 4 + Math.sin(t * 30) * 1.5, '#ffd23f', '#ff7a3d', 2);
      }
      if (e.type === 'king') {
        const ty = cy - ry * 0.95;
        this.poly([{ x: cx - 20, y: ty }, { x: cx - 22, y: ty - 22 }, { x: cx - 10, y: ty - 10 }, { x: cx, y: ty - 26 }, { x: cx + 10, y: ty - 10 }, { x: cx + 22, y: ty - 22 }, { x: cx + 20, y: ty }], '#ffd23f');
      }
      const er = e.type === 'brute' || def.boss ? 6.5 : 4.4;
      this.eyesAt(cx, cy - ry * 0.15, rx * 0.36, er, e, e.type !== 'spitter');
      c.strokeStyle = OUT;
      c.lineWidth = 2.5;
      c.lineCap = 'round';
      if (e.type === 'spitter' && e.attacking > 0) this.ell(cx, cy + ry * 0.35, rx * 0.25, ry * 0.2, '#5c1b4a');
      else if (e.type === 'brute' || def.boss || e.type === 'mimic') {
        c.beginPath();
        c.moveTo(cx - rx * 0.4, cy + ry * 0.42);
        c.lineTo(cx + rx * 0.4, cy + ry * 0.42);
        c.stroke();
        this.poly([{ x: cx - rx * 0.3, y: cy + ry * 0.42 }, { x: cx - rx * 0.22, y: cy + ry * 0.2 }, { x: cx - rx * 0.12, y: cy + ry * 0.42 }], '#fff', OUT, 1.5);
        this.poly([{ x: cx + rx * 0.3, y: cy + ry * 0.42 }, { x: cx + rx * 0.22, y: cy + ry * 0.2 }, { x: cx + rx * 0.12, y: cy + ry * 0.42 }], '#fff', OUT, 1.5);
      } else {
        c.beginPath();
        c.arc(cx, cy + ry * 0.32, rx * 0.2, 0.2, Math.PI - 0.2);
        c.stroke();
      }
      if (e.type === 'shield' && e.fx + e.fy > -0.2) {
        // bouclier tenu devant, dans la direction du regard
        const sx = cx + (e.fx - e.fy) * 15;
        const sy = cy + (e.fx + e.fy) * 7 + 4;
        c.beginPath();
        c.roundRect(sx - 13, sy - 18, 26, 32, [6, 6, 14, 14]);
        c.fillStyle = fwhite ? '#fff' : '#c98d52';
        c.fill();
        c.strokeStyle = OUT;
        c.lineWidth = 3;
        c.stroke();
        c.fillStyle = '#9aa5b3';
        c.fillRect(sx - 2, sy - 16, 4, 28);
        c.fillRect(sx - 11, sy - 4, 22, 4);
      }
    }
    if (e.burning > 0 && Math.random() < 0.6) {
      c.fillStyle = Math.random() < 0.5 ? '#ffd23f' : '#ff8a2b';
      c.beginPath();
      c.arc(cx + (Math.random() - 0.5) * rx * 1.6, cy - ry * Math.random(), 2 + Math.random() * 3, 0, 6.3);
      c.fill();
    }
    if (e.hp < e.max) {
      const w = Math.max(26, R * 1.8);
      const by = cy - ry - (def.boss ? 38 : 14) - (e.type === 'king' ? 12 : 0) - (e.type === 'mimic' ? 26 : 0);
      this.bar(cx, by, w, e.hp / e.max, '#ff5a6e');
    }
  }

  private drawPlayer(g: Game) {
    const c = this.ctx;
    const pl = g.player;
    if (pl.inside) return;
    const p = this.P(pl.x, pl.y);
    if (pl.dead) {
      this.shadow(p.x, p.y, 16, 7);
      c.beginPath();
      c.roundRect(p.x - 10, p.y - 26, 20, 28, [10, 10, 2, 2]);
      c.fillStyle = '#c7ced8';
      c.fill();
      c.strokeStyle = OUT;
      c.lineWidth = 2.5;
      c.stroke();
      return;
    }
    const bob = pl.moving ? Math.abs(Math.sin(pl.step)) * 3 : Math.sin(g.time * 2.4) * 1;
    if (pl.iframes > 0 && Math.floor(g.time * 22) % 2 === 0) c.globalAlpha = 0.5;
    this.shadow(p.x, p.y, 13, 6);
    if (pl.dashCd > 0) {
      const max = 1.6 * Math.pow(0.75, g.m('swift'));
      c.strokeStyle = 'rgba(120,210,255,0.85)';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(p.x, p.y, 20, 10, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - pl.dashCd / max));
      c.stroke();
    }
    const st = pl.moving ? Math.sin(pl.step) * 5 : 0;
    this.ell(p.x - 5, p.y - 3 + st * 0.4, 5, 4, '#5a3b2a');
    this.ell(p.x + 5, p.y - 3 - st * 0.4, 5, 4, '#5a3b2a');
    let a = pl.swing > 0 ? pl.aim - 1.3 + (1 - pl.swing) * 2.6 : pl.aim + 1.0;
    if (pl.gathering >= 0 && pl.swing <= 0) {
      const n = g.nodes[pl.gathering];
      a = Math.atan2(n.y + 0.5 - pl.y, n.x + 0.5 - pl.x) - 0.4 + Math.abs(Math.sin(g.time * 9)) * 1.2;
    }
    const hand = this.P(pl.x + Math.cos(a) * 0.15, pl.y + Math.sin(a) * 0.15, 20);
    const tip = this.P(pl.x + Math.cos(a) * 1.0, pl.y + Math.sin(a) * 1.0, 22);
    const drawSword = () => {
      this.line(hand, tip, 5, '#eef3fa');
      this.circle(hand.x, hand.y, 4, '#ffd23f');
    };
    const behind = tip.y < hand.y - 4;
    if (behind) drawSword();
    this.ell(p.x, p.y - 17 - bob, 11, 13, '#4d8bff');
    c.fillStyle = '#ffd23f';
    c.fillRect(p.x - 10, p.y - 18 - bob, 20, 3);
    this.circle(p.x - 10, p.y - 12 - bob, 4, '#ffe56b', OUT, 2);
    const hy = p.y - 36 - bob;
    this.circle(p.x, hy, 11, '#ffd9b0');
    c.beginPath();
    c.arc(p.x, hy - 1, 11.5, Math.PI * 1.05, Math.PI * 1.95);
    c.closePath();
    c.fillStyle = '#ff7a59';
    c.fill();
    c.strokeStyle = OUT;
    c.lineWidth = 2.5;
    c.stroke();
    this.circle(p.x, hy - 14, 3.5, '#ffe08a');
    const sdx = Math.cos(pl.aim) - Math.sin(pl.aim);
    const sdy = (Math.cos(pl.aim) + Math.sin(pl.aim)) * 0.5;
    const l = Math.hypot(sdx, sdy) || 1;
    const fx = (sdx / l) * 3.5;
    const fy = (sdy / l) * 2;
    for (const s of [-1, 1]) this.circle(p.x + s * 4 + fx, hy + 1 + fy, 1.9, OUT, OUT, 0);
    this.ell(p.x - 7 + fx, hy + 5 + fy, 2.5, 1.6, 'rgba(255,120,140,0.6)', OUT, 0);
    this.ell(p.x + 7 + fx, hy + 5 + fy, 2.5, 1.6, 'rgba(255,120,140,0.6)', OUT, 0);
    if (!behind) drawSword();
    c.globalAlpha = 1;
    if (pl.hp < g.playerMax) this.bar(p.x, p.y + 8, 34, pl.hp / g.playerMax, pl.hp / g.playerMax > 0.35 ? '#6fe86f' : '#ff5a5a');
  }

  /* ------------------------------------------------------------------ */
  /* effets                                                              */
  /* ------------------------------------------------------------------ */

  private drawGate(g: Game, i: number, t: number) {
    const c = this.ctx;
    const gt = g.world.gates[i];
    const active = (g.phase === 'dusk' || g.phase === 'night') && g.gates.includes(i);
    const p = this.P(gt.x, gt.y);
    if (!active) {
      c.strokeStyle = 'rgba(60,30,110,0.5)';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(p.x, p.y, 34, 17, 0, 0, 6.3);
      c.stroke();
      return;
    }
    for (let k = 0; k < 3; k++) {
      const r = 26 + k * 14 + Math.sin(t * 3 + k) * 3;
      c.strokeStyle = k === 1 ? '#ff6ad5' : '#b673ff';
      c.globalAlpha = 0.85 - k * 0.2;
      c.lineWidth = 5 - k;
      c.beginPath();
      c.ellipse(p.x, p.y, r * 1.4, r * 0.7, 0, 0, 6.3);
      c.stroke();
    }
    c.globalAlpha = 1;
    this.ell(p.x, p.y, 30, 15, '#2a0f55', '#ff6ad5', 3);
  }

  private drawSlashes(g: Game) {
    const c = this.ctx;
    const pl = g.player;
    for (const s of g.slashes) {
      const k = s.life / 0.16;
      const span = s.full ? Math.PI : 1.2;
      c.lineCap = 'round';
      for (const [w, a, rr] of [[12, 0.5, 1.35], [5, 0.95, 1.45]] as [number, number, number][]) {
        c.strokeStyle = `rgba(255,255,255,${a * k})`;
        c.lineWidth = w;
        c.beginPath();
        for (let i = 0; i <= 24; i++) {
          const an = s.a - span + (i / 24) * span * 2;
          const q = this.P(pl.x + Math.cos(an) * rr, pl.y + Math.sin(an) * rr, 18);
          if (i === 0) c.moveTo(q.x, q.y);
          else c.lineTo(q.x, q.y);
        }
        c.stroke();
      }
    }
  }

  private drawProjs(g: Game) {
    for (const p of g.projs) {
      if (p.kind === 'arrow') {
        const q = this.P(p.x, p.y, 22);
        const q2 = this.P(p.x - p.dx * 0.5, p.y - p.dy * 0.5, 22);
        this.line(q2, q, 2.5, '#ffe9a6');
        this.circle(q.x, q.y, 3.5, '#ff7a59', OUT, 1.5);
      } else {
        const frac = 1 - Math.hypot(p.tx - p.x, p.ty - p.y) / 6;
        const z = 18 + Math.sin(clamp(frac, 0, 1) * Math.PI) * 16;
        const q = this.P(p.x, p.y, z);
        const sh = this.P(p.x, p.y, 0);
        this.shadow(sh.x, sh.y, 6, 3, 0.2);
        this.circle(q.x, q.y, 7, '#9be85a');
        this.circle(q.x - 2, q.y - 2, 2, '#e4ffb8', OUT, 0);
      }
    }
  }

  private drawParts(g: Game) {
    const c = this.ctx;
    for (const p of g.parts) {
      const k = clamp(p.life / p.max, 0, 1);
      const q = this.P(p.x, p.y, p.z);
      c.globalAlpha = p.shape === 'ring' ? k : Math.min(1, k * 1.6);
      if (p.shape === 'ring') {
        const r = p.size * (1 - k);
        c.strokeStyle = p.color;
        c.lineWidth = 6 * k;
        c.beginPath();
        c.ellipse(q.x, q.y, r, r / 2, 0, 0, 6.3);
        c.stroke();
      } else if (p.shape === 'square') {
        c.fillStyle = p.color;
        c.fillRect(q.x - p.size / 2, q.y - p.size / 2, p.size, p.size);
      } else {
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(q.x, q.y, p.size * (0.4 + k * 0.6), 0, 6.3);
        c.fill();
      }
    }
    c.globalAlpha = 1;
    c.textAlign = 'center';
    c.lineJoin = 'round';
    for (const t of g.texts) {
      const q = this.P(t.x, t.y, t.z);
      const pop = t.life > 0.85 ? 1 + (t.life - 0.85) * 3 : 1;
      c.globalAlpha = clamp(t.life * 2.2, 0, 1);
      c.font = `700 ${Math.round((t.big ? 22 : 16) * pop)}px ${FONT}`;
      c.lineWidth = 5;
      c.strokeStyle = OUT;
      c.strokeText(t.text, q.x, q.y);
      c.fillStyle = t.color;
      c.fillText(t.text, q.x, q.y);
    }
    c.globalAlpha = 1;
  }

  private drawPrompt(g: Game) {
    const pr = g.prompt;
    if (!pr || g.player.dead) return;
    const c = this.ctx;
    const q = this.P(pr.x, pr.y, g.player.inside ? 190 : 72);
    const bob = Math.sin(g.time * 4) * 2;
    c.font = `600 15px ${FONT}`;
    const w = c.measureText(pr.label).width + 46;
    const x = q.x - w / 2;
    const y = q.y - 16 + bob;
    c.fillStyle = 'rgba(43,33,66,0.92)';
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(x, y, w, 30, 15);
    c.fill();
    c.stroke();
    c.fillStyle = '#ffd23f';
    c.beginPath();
    c.roundRect(x + 5, y + 4, 22, 22, 7);
    c.fill();
    c.fillStyle = OUT;
    c.textAlign = 'center';
    c.font = `700 15px ${FONT}`;
    c.fillText('E', x + 16, y + 20);
    c.fillStyle = '#fff';
    c.textAlign = 'left';
    c.font = `600 15px ${FONT}`;
    c.fillText(pr.label, x + 35, y + 20);
  }

  /* ------------------------------------------------------------------ */
  /* éclairage                                                           */
  /* ------------------------------------------------------------------ */

  /** Copie seulement la partie visible d'une grande toile pré-rendue (sol, brouillard) :
   *  ces toiles font toute l'île, soit plusieurs millions de pixels. */
  private blit(cv: HTMLCanvasElement, ox: number, oy: number) {
    const m = 40; // marge pour le tremblement de l'écran
    const sx = Math.max(0, Math.floor(-ox - m));
    const sy = Math.max(0, Math.floor(-oy - m));
    const sw = Math.min(cv.width, Math.ceil(-ox + this.vw + m)) - sx;
    const sh = Math.min(cv.height, Math.ceil(-oy + this.vh + m)) - sy;
    if (sw > 0 && sh > 0) this.ctx.drawImage(cv, sx, sy, sw, sh, ox + sx, oy + sy, sw, sh);
  }

  private beamPoints(g: Game, len: number, z: number): Pt[] {
    const half = g.beamHalf;
    const pts: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = g.beamA - half + (i / 8) * half * 2;
      pts.push(this.P(C + Math.cos(a) * len, C + Math.sin(a) * len, z));
    }
    return pts;
  }

  private drawLighting(g: Game, t: number) {
    const k = g.dark;
    if (k < 0.01) return;
    const l = this.lctx;
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.globalCompositeOperation = 'source-over';
    l.clearRect(0, 0, this.light.width, this.light.height);
    const mix = clamp((k - 0.25) / 0.6, 0, 1);
    let r = lerp(255, 12, mix) | 0;
    let gg = lerp(150, 14, mix) | 0;
    let b = lerp(90, 54, mix) | 0;
    let alpha = lerp(0, 0.84, Math.pow(k, 0.85));
    if (g.event === 'blood') {
      r = lerp(r, 80, mix) | 0;
      gg = lerp(gg, 6, mix) | 0;
      b = lerp(b, 28, mix) | 0;
    } else if (g.event === 'fog') {
      r = lerp(r, 70, mix) | 0;
      gg = lerp(gg, 82, mix) | 0;
      b = lerp(b, 104, mix) | 0;
      alpha = Math.min(0.92, alpha + 0.1 * k);
    }
    l.setTransform(LIGHT_SCALE, 0, 0, LIGHT_SCALE, 0, 0);
    l.fillStyle = `rgba(${r},${gg},${b},${alpha})`;
    l.fillRect(0, 0, this.vw, this.vh);
    l.globalCompositeOperation = 'destination-out';
    const hole = (wx: number, wy: number, rad: number, z = 0, strength = 1) => {
      const q = this.P(wx, wy, z);
      const R = rad * 45.25;
      if (q.x + R < 0 || q.x - R > this.vw || q.y + R / 2 < 0 || q.y - R / 2 > this.vh) return;
      l.save();
      l.translate(q.x, q.y);
      l.scale(1, 0.5);
      const gr = l.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(0, `rgba(0,0,0,${strength})`);
      gr.addColorStop(0.55, `rgba(0,0,0,${0.8 * strength})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      l.fillStyle = gr;
      l.fillRect(-R, -R, R * 2, R * 2);
      l.restore();
    };
    hole(C, C, g.lhLight * (1 + Math.sin(t * 2) * 0.012), 20);
    for (const tc of g.torches) hole(tc.x, tc.y, tc.r * g.lightMul * (1 + Math.sin(t * 9 + tc.x * 3) * 0.035), 20);
    for (const b2 of g.buildings.values()) if (b2.type === 'turret') hole(b2.x + 0.5, b2.y + 0.5, 1.8, 20, 0.7);
    for (const v of g.villagers) if (!v.inside) hole(v.x, v.y, 1.6, 10, 0.6);
    const pl = g.player;
    if (!pl.dead && !pl.inside) hole(pl.x, pl.y, g.playerLight, 20, 0.95);
    for (const p of g.projs) if (p.kind === 'spit') hole(p.x, p.y, 1.1, 10, 0.7);
    const beamOn = g.beamActive && g.beamPower > 0;
    if (beamOn) {
      const o = this.P(C, C);
      const pts = this.beamPoints(g, LIGHT.beamLen, 0);
      const gr = l.createRadialGradient(o.x, o.y, 0, o.x, o.y, LIGHT.beamLen * 40);
      const s = clamp(0.55 + g.beamPower * 0.4, 0, 1);
      gr.addColorStop(0, `rgba(0,0,0,${s})`);
      gr.addColorStop(0.8, `rgba(0,0,0,${s * 0.8})`);
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      l.fillStyle = gr;
      l.beginPath();
      l.moveTo(o.x, o.y);
      for (const p of pts) l.lineTo(p.x, p.y);
      l.closePath();
      l.fill();
    }
    l.globalCompositeOperation = 'source-over';
    this.ctx.drawImage(this.light, 0, 0, this.light.width, this.light.height, 0, 0, this.vw, this.vh);

    const c = this.ctx;
    c.save();
    c.globalCompositeOperation = 'lighter';
    const glow = (wx: number, wy: number, rad: number, z: number, col: string, a: number) => {
      const q = this.P(wx, wy, z);
      const R = rad * 45.25;
      c.save();
      c.translate(q.x, q.y);
      c.scale(1, 0.5);
      const gr = c.createRadialGradient(0, 0, 0, 0, 0, R);
      gr.addColorStop(0, `rgba(${col},${a * k})`);
      gr.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = gr;
      c.fillRect(-R, -R, R * 2, R * 2);
      c.restore();
    };
    glow(C, C, g.lhLight * 0.8, 20, '255,210,120', 0.13);
    for (const tc of g.torches) glow(tc.x, tc.y, tc.r * 0.8, 22, '255,150,60', 0.2);
    if (beamOn) {
      const lantern = this.P(C, C, 132);
      const pts = this.beamPoints(g, LIGHT.beamLen, 0);
      const mid = this.P(C + Math.cos(g.beamA) * LIGHT.beamLen, C + Math.sin(g.beamA) * LIGHT.beamLen, 0);
      const gr = c.createLinearGradient(lantern.x, lantern.y, mid.x, mid.y);
      const a = (g.beamManned ? 0.5 : 0.3) * Math.min(1.4, g.beamPower + 0.3) * k;
      gr.addColorStop(0, `rgba(255,236,150,${a})`);
      gr.addColorStop(1, 'rgba(255,236,150,0)');
      c.fillStyle = gr;
      c.beginPath();
      c.moveTo(lantern.x, lantern.y);
      for (const p of pts) c.lineTo(p.x, p.y);
      c.closePath();
      c.fill();
    }
    if (k > 0.2) {
      c.fillStyle = `rgba(255,240,150,${0.8 * k})`;
      for (const e of this.eyes) {
        c.beginPath();
        c.arc(e.x, e.y, e.r + 1, 0, 6.3);
        c.fill();
      }
    }
    if (g.phase === 'dusk' || g.phase === 'night') {
      for (const i of g.gates) {
        const gt = g.world.gates[i];
        const q = this.P(gt.x, gt.y);
        const gr = c.createLinearGradient(q.x, q.y, q.x, q.y - 220);
        gr.addColorStop(0, 'rgba(210,100,255,0.55)');
        gr.addColorStop(1, 'rgba(210,100,255,0)');
        c.fillStyle = gr;
        c.beginPath();
        c.moveTo(q.x - 26, q.y);
        c.lineTo(q.x - 10, q.y - 220);
        c.lineTo(q.x + 10, q.y - 220);
        c.lineTo(q.x + 26, q.y);
        c.closePath();
        c.fill();
      }
    }
    c.restore();
  }

  private drawGateArrows(g: Game) {
    if (g.phase !== 'dusk' && g.phase !== 'night') return;
    const c = this.ctx;
    const m = 40;
    for (const i of g.gates) {
      const gt = g.world.gates[i];
      const q = this.P(gt.x, gt.y);
      if (q.x > 0 && q.x < this.vw && q.y > 0 && q.y < this.vh) continue;
      const cx = this.vw / 2;
      const cy = this.vh / 2;
      const dx = q.x - cx;
      const dy = q.y - cy;
      // en haut le cadran, en bas la barre de construction : la flèche reste entre les deux
      const my = dy > 0 ? 110 : 95;
      const s = Math.min((cx - m) / Math.abs(dx || 1), (cy - my) / Math.abs(dy || 1));
      c.save();
      c.translate(cx + dx * s, cy + dy * s);
      c.rotate(Math.atan2(dy, dx));
      c.fillStyle = '#ff6ad5';
      c.strokeStyle = OUT;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(16, 0);
      c.lineTo(-10, -12);
      c.lineTo(-4, 0);
      c.lineTo(-10, 12);
      c.closePath();
      c.fill();
      c.stroke();
      c.restore();
    }
  }

  /* ------------------------------------------------------------------ */
  /* frame                                                               */
  /* ------------------------------------------------------------------ */

  draw(g: Game, ghost: Ghost | null, rangeRing: boolean) {
    if (this.worldSeed !== g.seed || !this.ground) {
      this.buildGround(g);
      this.worldSeed = g.seed;
    }
    if (this.fogGame !== g || !this.fog) this.buildFog(g);
    if (g.revealed.length) {
      for (const i of g.revealed) this.clearFog(i);
      g.revealed.length = 0;
    }
    const c = this.ctx;
    const t = g.time;
    this.eyes.length = 0;
    c.setTransform(this.dpr * this.zoom, 0, 0, this.dpr * this.zoom, 0, 0);
    c.save();
    const sh = g.shake;
    if (sh > 0) c.translate((Math.random() - 0.5) * sh * 16, (Math.random() - 0.5) * sh * 16);

    const grad = c.createLinearGradient(0, 0, 0, this.vh);
    grad.addColorStop(0, '#4cb8ec');
    grad.addColorStop(1, '#2f95d6');
    c.fillStyle = grad;
    c.fillRect(-30, -30, this.vw + 60, this.vh + 60);
    c.strokeStyle = 'rgba(255,255,255,0.28)';
    c.lineWidth = 3;
    c.lineCap = 'round';
    const wx0 = Math.floor((this.camX - this.vw / 2) / 150) - 1;
    const wy0 = Math.floor((this.camY - this.vh / 2) / 90) - 1;
    for (let j = 0; j < this.vh / 90 + 3; j++) {
      for (let i = 0; i < this.vw / 150 + 3; i++) {
        const gx = wx0 + i;
        const gy = wy0 + j;
        const hx = hash2(gx, gy, 11);
        const hy = hash2(gx, gy, 12);
        const px = gx * 150 + hx * 100 - (this.camX - this.vw / 2) + Math.sin(t * 0.6 + hx * 9) * 8;
        const py = gy * 90 + hy * 60 - (this.camY - this.vh / 2);
        c.beginPath();
        c.moveTo(px, py);
        c.quadraticCurveTo(px + 12, py - 6, px + 24, py);
        c.quadraticCurveTo(px + 36, py + 6, px + 48, py);
        c.stroke();
      }
    }
    const ox = -GOX - this.camX + this.vw / 2;
    const oy = -GOY - this.camY + this.vh / 2;
    this.blit(this.ground!, ox, oy);

    for (let i = 0; i < 4; i++) this.drawGate(g, i, t);

    const pl = g.player;
    if (rangeRing && !pl.dead && !pl.inside) {
      const q = this.P(pl.x, pl.y);
      c.strokeStyle = 'rgba(255,255,255,0.45)';
      c.setLineDash([10, 8]);
      c.lineWidth = 2.5;
      c.beginPath();
      c.ellipse(q.x, q.y, PLAYER.buildRange * 45.25, PLAYER.buildRange * 22.6, 0, 0, 6.3);
      c.stroke();
      c.setLineDash([]);
    }
    if (ghost) {
      const a = this.P(ghost.tx, ghost.ty);
      const b = this.P(ghost.tx + 1, ghost.ty);
      const d = this.P(ghost.tx + 1, ghost.ty + 1);
      const e = this.P(ghost.tx, ghost.ty + 1);
      this.poly([a, b, d, e], ghost.ok ? 'rgba(90,255,120,0.4)' : 'rgba(255,80,80,0.45)', ghost.ok ? '#6fff8a' : '#ff6a6a', 2.5);
    }

    const items: Item[] = [];
    const vis = (wx: number, wy: number, up = 140) => {
      const q = this.P(wx, wy);
      return q.x > -90 && q.x < this.vw + 90 && q.y > -30 && q.y < this.vh + up;
    };
    for (const n of g.nodes) {
      if (!n.alive || !vis(n.x + 0.5, n.y + 0.5) || !g.explored[n.y * MAP + n.x]) continue;
      items.push({
        d: n.x + n.y + 1,
        f: () => {
          if (n.kind === 'tree') this.drawTree(n, t);
          else if (n.kind === 'oil') this.drawOilNode(n, t);
          else this.drawRock(n, n.kind === 'ore');
          if (n.prog > 0) {
            const q = this.P(n.x + 0.5, n.y + 0.5, n.kind === 'tree' ? 96 : 56);
            this.ring(q.x, q.y, 9, n.prog, '#ffd23f');
          }
        },
      });
    }
    for (const poi of g.pois) {
      if (!vis(poi.x + 0.5, poi.y + 0.5) || !g.explored[poi.y * MAP + poi.x]) continue;
      items.push({ d: poi.x + poi.y + 1, f: () => this.drawPoi(poi, t) });
    }
    for (const b of g.buildings.values()) {
      if (!vis(b.x + 0.5, b.y + 0.5)) continue;
      items.push({ d: b.x + b.y + 1, f: () => this.drawBuilding(b.type, b.x, b.y, { flash: b.flash, hp: b.hp, max: b.max, aim: b.aim, age: b.age, t, out: b.out, lvl: b.lvl, thorns: g.m('thorns') > 0 }) });
    }
    if (ghost) items.push({ d: ghost.tx + ghost.ty + 1.01, f: () => this.drawBuilding(ghost.id, ghost.tx, ghost.ty, { t, alpha: ghost.ok ? 0.65 : 0.4 }) });
    items.push({ d: C * 2 + 0.6, f: () => this.drawLighthouse(g) });
    for (const v of g.villagers) {
      if (v.inside || !vis(v.x, v.y)) continue;
      items.push({ d: v.x + v.y, f: () => this.drawVillager(v) });
    }
    for (const e of g.enemies) {
      if (!vis(e.x, e.y, 120) || !g.isExplored(e.x, e.y)) continue;
      items.push({ d: e.x + e.y + (ENEMIES[e.type].flying ? 0.8 : 0), f: () => this.drawEnemy(g, e, t) });
    }
    items.push({ d: pl.x + pl.y, f: () => this.drawPlayer(g) });
    items.sort((a, b) => a.d - b.d);
    for (const it of items) it.f();

    this.drawSlashes(g);
    this.drawProjs(g);
    this.drawParts(g);
    this.blit(this.fog!, ox, oy);
    this.drawLighting(g, t);
    this.drawGateArrows(g);
    this.drawPrompt(g);
    c.restore();
  }

  /* ------------------------------------------------------------------ */
  /* icônes pour l'interface (dessinées avec le même moteur)             */
  /* ------------------------------------------------------------------ */

  /** portrait d'un monstre (fiches « nouveau monstre ») */
  makeEnemyIcon(type: EnemyId, size = 160): string {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const saved = { ctx: this.ctx, camX: this.camX, camY: this.camY, vw: this.vw, vh: this.vh, eyes: this.eyes };
    this.ctx = cv.getContext('2d')!;
    const R = ENEMIES[type].radius;
    const k = Math.min(3, 1.25 / R) * (size / 160);
    this.ctx.translate(size / 2, size * 0.72);
    this.ctx.scale(k, k);
    this.ctx.translate(-size / 2, -size * 0.72);
    this.vw = size;
    this.vh = size;
    this.camX = 0;
    this.camY = -size * 0.22 + (ENEMIES[type].flying ? -30 : 0);
    this.eyes = [];
    const fake = { isLit: () => true, time: 0 } as unknown as Game;
    const e = {
      id: 0, type, x: 0, y: 0, hp: 1, max: 1, kx: 0, ky: 0, cd: 0, flash: 0, t: 0.3, fx: 1, fy: 1, summon: 5, dmgMul: 1, spdMul: 1, dead: false,
      wob: 0, attacking: 0, burrow: false, stun: 0, immT: 0, burning: 0,
    } as Enemy;
    this.drawEnemy(fake, e, 0.3);
    Object.assign(this, saved);
    return cv.toDataURL();
  }

  /** portrait d'un survivant */
  makeSurvivorIcon(size = 160): string {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const saved = { ctx: this.ctx };
    this.ctx = cv.getContext('2d')!;
    this.ctx.translate(size / 2, size * 0.8);
    this.ctx.scale(3.2 * (size / 160), 3.2 * (size / 160));
    this.drawPerson(0, 0, '#7ad97a', '#a0703f', 1, 0.4, false, false);
    Object.assign(this, saved);
    return cv.toDataURL();
  }

  makeLighthouseIcon(size = 200): string {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const saved = { ctx: this.ctx, camX: this.camX, camY: this.camY, vw: this.vw, vh: this.vh };
    this.ctx = cv.getContext('2d')!;
    this.ctx.scale(size / 200, size / 200);
    this.vw = 200;
    this.vh = 200;
    this.camX = 0;
    this.camY = 2 * C * (TH / 2) + 100 - 166;
    const fake = { lhFlash: 0, oil: 1, oilMax: 1, time: 0, player: { inside: false }, lhHp: 1, lhMax: 1 } as unknown as Game;
    this.drawLighthouse(fake);
    Object.assign(this, saved);
    return cv.toDataURL();
  }

  makeIcon(kind: BuildId | 'tree' | 'rock' | 'ore' | 'oil', size = 96): string {
    const cv = document.createElement('canvas');
    cv.width = size;
    cv.height = size;
    const saved = { ctx: this.ctx, camX: this.camX, camY: this.camY, vw: this.vw, vh: this.vh };
    this.ctx = cv.getContext('2d')!;
    this.ctx.scale(size / 96, size / 96);
    this.vw = 96;
    this.vh = 96;
    const lift: Record<string, number> = { tree: -6, torch: 18, turret: 14, wall: 10, stonewall: 14, rock: 6, ore: 10, oil: 2, spikes: 2 };
    this.camX = 0;
    this.camY = TH / 2 - 22 + (lift[kind] ?? 6);
    const node: ResNode = { id: 1, kind: 'tree', x: 0, y: 0, alive: true, prog: 0, variant: 0.2, shake: 0, mimic: false };
    if (kind === 'tree') this.drawTree(node, 0);
    else if (kind === 'rock' || kind === 'ore') this.drawRock({ ...node, kind }, kind === 'ore');
    else if (kind === 'oil') this.drawOilNode({ ...node, kind: 'oil' }, 0.3);
    else this.drawBuilding(kind, 0, 0, { t: 0.2, aim: 0.8 });
    Object.assign(this, saved);
    return cv.toDataURL();
  }
}
