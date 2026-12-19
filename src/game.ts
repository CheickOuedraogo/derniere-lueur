import {
  BUILDINGS, BUILD_BY_ID, BuildId, C, CARDS, CARD_BY_ID, CYCLE, Cost, DOOR, ENEMIES, EnemyId, JobId, LIGHT, MAP,
  NODE_INFO, PLAYER, RES_INFO, ResKey, START_RES, SURVIVOR_NAMES, TIMES,
} from './config';
import { computeFlow, DIRS8 } from './flow';
import { generateWorld, Poi, PoiKind, poiSpotOk, ResNode, WorldData } from './world';

export type Phase = 'day' | 'dusk' | 'night' | 'dawn';
export type NightEvent = 'none' | 'fog' | 'swarm' | 'blood';

export interface Building {
  id: number;
  type: BuildId;
  x: number;
  y: number;
  hp: number;
  max: number;
  cd: number;
  flash: number;
  age: number;
  aim: number;
  out: boolean; // torche éteinte
  lvl: number; // 1 à 3 (amélioration)
}

export const MAX_LVL = 3;
/** PV max d'un bâtiment selon son niveau */
export function buildingMax(type: BuildId, lvl: number): number {
  return Math.round(BUILD_BY_ID[type].hp * (1 + 0.7 * (lvl - 1)));
}

export interface Enemy {
  id: number;
  type: EnemyId;
  x: number;
  y: number;
  hp: number;
  max: number;
  kx: number;
  ky: number;
  cd: number;
  flash: number;
  t: number;
  fx: number;
  fy: number;
  summon: number;
  dmgMul: number;
  spdMul: number;
  dead: boolean;
  wob: number;
  attacking: number;
  burrow: boolean;
  stun: number;
  immT: number;
  burning: number;
  elite?: boolean;
}

export interface Villager {
  id: number;
  name: string;
  x: number;
  y: number;
  hp: number;
  max: number;
  job: JobId | 'follow';
  inside: boolean;
  target: number;
  carry: number;
  carryKind: ResKey;
  prog: number;
  cd: number;
  t: number;
  fx: number;
  fy: number;
  moving: boolean;
  wx: number;
  wy: number;
  wt: number;
  flash: number;
  hue: number;
  working: number;
  /** contournement d'obstacles : côté préféré, meilleure distance, temps sans progrès, cible */
  side?: number;
  bd?: number;
  sk?: number;
  tg?: number;
}

export interface Proj {
  kind: 'arrow' | 'spit';
  x: number;
  y: number;
  tx: number;
  ty: number;
  dx: number;
  dy: number;
  speed: number;
  dmg: number;
  life: number;
  target: Enemy | null;
  src?: 'archer' | 'player';
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  color: string;
  size: number;
  grav: number;
  shape: 'circle' | 'square' | 'ring';
}

export interface FloatText {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  life: number;
  big: boolean;
}

export interface Slash {
  a: number;
  life: number;
  full: boolean;
}

export interface SpawnEntry {
  t: number;
  type: EnemyId;
  gate: number;
}

export interface Player {
  x: number;
  y: number;
  hp: number;
  atkCd: number;
  swing: number;
  aim: number;
  iframes: number;
  dashT: number;
  dashCd: number;
  dx: number;
  dy: number;
  dead: boolean;
  respawn: number;
  moving: boolean;
  sinceHit: number;
  step: number;
  inside: boolean;
  gathering: number; // id de la ressource en cours de récolte
  lastTile: number;
}

export interface Input {
  mx: number;
  my: number;
  mvx: number;
  mvy: number;
  attack: boolean;
}

export interface Prompt {
  x: number;
  y: number;
  label: string;
  act: () => void;
}

export interface Hooks {
  toast: (msg: string, kind?: 'info' | 'good' | 'bad' | 'warn') => void;
  sfx: (name: string) => void;
  banner: (title: string, sub: string, kind: 'day' | 'night' | 'boss' | 'info') => void;
  /** une nouveauté à expliquer (fiche « nouveau ! », le jeu se met en pause) */
  discover?: (key: string) => void;
}

const ti = (x: number, y: number) => y * MAP + x;
const isLh = (tx: number, ty: number) => tx >= C - 1 && tx <= C && ty >= C - 1 && ty <= C;
const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));

export function phaseAt(clock: number): Phase {
  const t = clock % CYCLE;
  if (t < TIMES.day) return 'day';
  if (t < TIMES.day + TIMES.dusk) return 'dusk';
  if (t < TIMES.day + TIMES.dusk + TIMES.night) return 'night';
  return 'dawn';
}

export function phaseTime(clock: number): { phase: Phase; left: number; total: number } {
  const t = clock % CYCLE;
  const { day, dusk, night, dawn } = TIMES;
  if (t < day) return { phase: 'day', left: day - t, total: day };
  if (t < day + dusk) return { phase: 'dusk', left: day + dusk - t, total: dusk };
  if (t < day + dusk + night) return { phase: 'night', left: day + dusk + night - t, total: night };
  return { phase: 'dawn', left: CYCLE - t, total: dawn };
}

interface Target {
  x: number;
  y: number;
  v: Villager | null;
}

export class Game {
  seed: number;
  world: WorldData;
  nodes: ResNode[];
  pois: Poi[];
  nodeAt = new Int32Array(MAP * MAP).fill(-1);
  explored = new Uint8Array(MAP * MAP);
  revealed: number[] = []; // cases nouvellement découvertes (le rendu les consomme)
  buildings = new Map<number, Building>();
  enemies: Enemy[] = [];
  villagers: Villager[] = [];
  projs: Proj[] = [];
  parts: Particle[] = [];
  texts: FloatText[] = [];
  slashes: Slash[] = [];
  player: Player;
  res: Record<ResKey, number> = { ...START_RES };
  mods: Record<string, number> = {};
  oil: number = LIGHT.oilStart;
  lhHp: number = LIGHT.hp;
  lhFlash = 0;
  clock = 0;
  phase: Phase = 'day';
  night = 1;
  nightT = 0;
  event: NightEvent = 'none';
  queue: SpawnEntry[] = [];
  gates: number[] = [];
  stats = { kills: 0, nights: 0, built: 0, gathered: 0, time: 0, bosses: 0, rescued: 0 };
  over = false;
  shake = 0;
  hitstop = 0;
  time = 0;
  flow: Float32Array = new Float32Array(MAP * MAP);
  flowDig: Float32Array = new Float32Array(MAP * MAP);
  flowDirty = true;
  torches: { x: number; y: number; r: number }[] = [];
  input: Input = { mx: C, my: C + 3, mvx: 0, mvy: 0, attack: false };
  beamA = 0.8;
  beamPower = 0; // 0..1.8 : intensité courante (pour le rendu)
  beamManned = false;
  prompt: Prompt | null = null;
  cardQueue = 0;
  /** ce qu'ont accompli les survivants, par métier */
  jobStats: Record<string, number> = {};
  private known = new Set<string>();
  nightLhDmg = 0;
  /** série de monstres abattus coup sur coup */
  combo = 0;
  comboT = 0;
  bestCombo = 0;
  cardRare = false;
  private oilAcc = 0;
  private nextId = 1;
  private warnedDry = false;
  hooks: Hooks;

  constructor(hooks: Hooks, save?: any) {
    this.hooks = hooks;
    this.seed = save?.seed ?? (Math.random() * 1e9) | 0;
    this.world = generateWorld(this.seed);
    this.nodes = this.world.nodes;
    this.pois = this.world.pois;
    this.player = {
      x: DOOR.x + 0.6, y: DOOR.y + 0.6, hp: PLAYER.hp, atkCd: 0, swing: 0, aim: 0, iframes: 0, dashT: 0, dashCd: 0, dx: 0, dy: 0,
      dead: false, respawn: 0, moving: false, sinceHit: 99, step: 0, inside: false, gathering: -1, lastTile: -1,
    };
    this.reveal(C, C, 9.5);
    if (save) this.restore(save);
    else this.addVillager(C + 2.2, C + 0.4, 'wood');
    this.phase = phaseAt(this.clock);
    this.refreshNodes();
    this.rebuildFlow();
  }

  /* ------------------------------------------------------------------ */
  /* valeurs dérivées                                                    */
  /* ------------------------------------------------------------------ */

  m(id: string) {
    return this.mods[id] ?? 0;
  }
  get lhMax() {
    return LIGHT.hp + 150 * this.m('fortify');
  }
  get oilMax() {
    return LIGHT.oilMax + 50 * this.m('bigTank');
  }
  get lightMul() {
    return this.event === 'fog' ? 0.68 : 1;
  }
  get lhLight() {
    const f = Math.pow(Math.max(0, this.oil) / this.oilMax, 0.6);
    return (LIGHT.minLight + (LIGHT.maxLight - LIGHT.minLight) * f) * this.lightMul;
  }
  get playerMax() {
    return PLAYER.hp - 30 * this.m('bloodPact');
  }
  get playerDmg() {
    return PLAYER.damage * (1 + 0.3 * this.m('sharp')) * (this.m('bloodPact') ? 1.6 : 1);
  }
  get playerLight() {
    return (this.m('lantern') ? 4.2 : 2.8) * this.lightMul;
  }
  get beamActive() {
    return this.dark > 0.25 && this.oil > 0;
  }
  get beamHalf() {
    return LIGHT.beamHalf * (1 + 0.5 * this.m('beamWide')) * (this.beamManned && this.input.attack ? 0.65 : 1);
  }
  /** 0 = plein jour, 1 = nuit noire */
  get dark(): number {
    const { phase, left, total } = phaseTime(this.clock);
    if (phase === 'day') return 0;
    if (phase === 'dusk') return 1 - left / total;
    if (phase === 'night') return 1;
    return left / total;
  }

  /** coût pour passer au niveau suivant : ×2 puis ×3 le prix de base */
  upgradeCost(b: Building): Cost {
    const base = this.buildCost(b.type);
    const f = b.lvl === 1 ? 2 : 3;
    const c: Cost = {};
    for (const k of Object.keys(base) as ResKey[]) c[k] = Math.ceil((base[k] ?? 0) * f);
    return c;
  }

  buildCost(id: BuildId): Cost {
    const base = BUILD_BY_ID[id].cost;
    if (!this.m('carpenters')) return base;
    const c: Cost = {};
    for (const k of Object.keys(base) as ResKey[]) c[k] = Math.max(1, Math.ceil((base[k] ?? 0) * 0.75));
    return c;
  }

  private id() {
    return this.nextId++;
  }

  private refreshNodes() {
    this.nodeAt.fill(-1);
    for (const n of this.nodes) if (n.alive) this.nodeAt[ti(n.x, n.y)] = n.id;
  }

  reveal(x: number, y: number, r: number) {
    const x0 = Math.max(0, Math.floor(x - r));
    const x1 = Math.min(MAP - 1, Math.floor(x + r));
    const y0 = Math.max(0, Math.floor(y - r));
    const y1 = Math.min(MAP - 1, Math.floor(y + r));
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const i = ti(tx, ty);
        if (this.explored[i]) continue;
        if ((tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2 > r * r) continue;
        this.explored[i] = 1;
        this.revealed.push(i);
      }
    }
  }

  isExplored(x: number, y: number) {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP) return false;
    return this.explored[ti(tx, ty)] === 1;
  }

  solidTile(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP) return true;
    const i = ti(tx, ty);
    if (this.world.land[i] === 0) return true;
    if (this.nodeAt[i] >= 0) return true;
    if (isLh(tx, ty)) return true;
    const b = this.buildings.get(i);
    return !!b && BUILD_BY_ID[b.type].blocks;
  }

  private solidStatic(tx: number, ty: number): boolean {
    if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP) return true;
    const i = ti(tx, ty);
    return this.world.land[i] === 0 || this.nodeAt[i] >= 0 || isLh(tx, ty);
  }

  /** collision du joueur : il connaît les passages de ses propres constructions (seuls l'eau, le phare et les ressources bloquent) */
  private blockedCircle(x: number, y: number, r: number): boolean {
    for (let ty = Math.floor(y - r); ty <= Math.floor(y + r); ty++)
      for (let tx = Math.floor(x - r); tx <= Math.floor(x + r); tx++) if (this.solidStatic(tx, ty)) return true;
    return false;
  }

  /** case libre la plus proche (pour décoincer quelqu'un pris dans un obstacle) */
  private nearestFree(x: number, y: number): { x: number; y: number } {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    for (let r = 1; r < 12; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          if (!this.solidStatic(cx + dx, cy + dy)) return { x: cx + dx + 0.5, y: cy + dy + 0.5 };
        }
    return { x: DOOR.x, y: DOOR.y };
  }

  canAfford(cost: Cost): boolean {
    return (Object.keys(cost) as ResKey[]).every((k) => this.res[k] >= (cost[k] ?? 0));
  }

  private pay(cost: Cost) {
    for (const k of Object.keys(cost) as ResKey[]) this.res[k] -= cost[k] ?? 0;
  }

  missing(cost: Cost): string {
    const parts: string[] = [];
    for (const k of Object.keys(cost) as ResKey[]) {
      const need = (cost[k] ?? 0) - this.res[k];
      if (need > 0) parts.push(`${Math.ceil(need)} ${RES_INFO[k].name}`);
    }
    return parts.join(', ');
  }

  inBeam(x: number, y: number, r = 0): boolean {
    if (!this.beamActive) return false;
    const dx = x - C;
    const dy = y - C;
    const d = Math.hypot(dx, dy);
    if (d > LIGHT.beamLen || d < 0.6) return false;
    return Math.abs(angDiff(Math.atan2(dy, dx), this.beamA)) < this.beamHalf + r / d;
  }

  isLit(x: number, y: number): boolean {
    const r = this.lhLight;
    if ((x - C) ** 2 + (y - C) ** 2 < r * r) return true;
    for (const t of this.torches) {
      const tr = t.r * this.lightMul;
      if ((x - t.x) ** 2 + (y - t.y) ** 2 < tr * tr) return true;
    }
    if (this.m('lantern') && !this.player.dead && !this.player.inside) {
      const pr = this.playerLight;
      if ((x - this.player.x) ** 2 + (y - this.player.y) ** 2 < pr * pr) return true;
    }
    return this.inBeam(x, y, 0.3);
  }

  /* ------------------------------------------------------------------ */
  /* flow fields                                                         */
  /* ------------------------------------------------------------------ */

  private rebuildFlow() {
    const cost = new Float32Array(MAP * MAP);
    const dig = new Float32Array(MAP * MAP);
    const goals: number[] = [];
    this.torches = [];
    for (let y = 0; y < MAP; y++) {
      for (let x = 0; x < MAP; x++) {
        const i = ti(x, y);
        if (this.world.land[i] === 0 || this.nodeAt[i] >= 0) cost[i] = dig[i] = Infinity;
        else if (isLh(x, y)) {
          cost[i] = dig[i] = Infinity;
          goals.push(i);
        } else cost[i] = dig[i] = 1;
      }
    }
    const block = new Uint8Array(MAP * MAP);
    for (const [i, b] of this.buildings) {
      const def = BUILD_BY_ID[b.type];
      cost[i] = def.blocks ? 1 + b.max / 18 : 1.4;
      if (def.blocks) block[i] = 1;
      if (b.type === 'torch' && !b.out) this.torches.push({ x: b.x + 0.5, y: b.y + 0.5, r: LIGHT.torchLight * (1 + 0.25 * (b.lvl - 1)) });
    }
    this.flow = computeFlow(cost, goals, MAP, block);
    this.flowDig = computeFlow(dig, goals, MAP);
    this.flowDirty = false;
  }

  private flowNext(field: Float32Array, tx: number, ty: number): number {
    if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP) return -1;
    let best = -1;
    let bestD = field[ti(tx, ty)];
    for (const [dx, dy] of DIRS8) {
      const nx = tx + dx;
      const ny = ty + dy;
      if (nx < 0 || ny < 0 || nx >= MAP || ny >= MAP) continue;
      const ni = ti(nx, ny);
      const d = field[ni];
      if (d === 0) continue;
      if (d < bestD) {
        if (dx !== 0 && dy !== 0 && (this.solidTile(nx, ty) || this.solidTile(tx, ny))) continue;
        bestD = d;
        best = ni;
      }
    }
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* boucle principale                                                   */
  /* ------------------------------------------------------------------ */

  update(dt: number) {
    this.time += dt;
    if (this.hitstop > 0) {
      this.hitstop -= dt;
      return;
    }
    this.decay(dt);
    if (this.over) return;
    this.stats.time += dt;
    this.clock += dt;
    this.lhFlash = Math.max(0, this.lhFlash - dt);

    const ph = phaseAt(this.clock);
    if (ph !== this.phase) this.enterPhase(ph);

    if (this.phase === 'night') {
      this.nightT += dt;
      while (this.queue.length && this.queue[0].t <= this.nightT) this.spawnFromGate(this.queue.shift()!);
    }
    if (this.flowDirty) this.rebuildFlow();

    this.updateOil(dt);
    this.updatePlayer(dt);
    this.updateBeam(dt);
    this.updateBuildings(dt);
    this.updateVillagers(dt);
    this.updateEnemies(dt);
    this.updateProjs(dt);
    if (this.comboT > 0 && (this.comboT -= dt) <= 0) this.combo = 0;
    for (const n of this.nodes) if (n.shake > 0) n.shake -= dt;
    this.prompt = this.findInteract();
  }

  private decay(dt: number) {
    this.shake = Math.max(0, this.shake - dt * 1.6);
    for (const p of this.parts) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vz -= p.grav * dt;
      if (p.z < 0 && p.grav > 0) {
        p.z = 0;
        p.vz *= -0.35;
        p.vx *= 0.7;
        p.vy *= 0.7;
      }
    }
    this.parts = this.parts.filter((p) => p.life > 0);
    for (const t of this.texts) {
      t.life -= dt;
      t.z += 38 * dt;
    }
    this.texts = this.texts.filter((t) => t.life > 0);
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);
  }

  /* ------------------------------------------------------------------ */
  /* huile & faisceau                                                    */
  /* ------------------------------------------------------------------ */

  private updateOil(dt: number) {
    const thrift = Math.pow(0.75, this.m('thrifty'));
    let burn = 0;
    if (this.phase === 'night') burn = LIGHT.burnNight;
    else if (this.phase === 'dusk') burn = LIGHT.burnDusk;
    burn *= thrift;
    if (this.beamManned && this.beamActive) burn += LIGHT.beamManBurn + (this.input.attack ? LIGHT.focusBurn : 0);
    const before = this.oil;
    this.oil = Math.max(0, this.oil - burn * dt);
    if (before > 0 && this.oil <= 0 && this.phase !== 'day') {
      this.hooks.banner('LE PHARE S\'ÉTEINT', 'Plus une goutte d\'huile… les ombres sont invincibles dans le noir !', 'boss');
      this.hooks.sfx('boss');
    }
    if (!this.warnedDry && this.oil < this.oilMax * 0.25 && this.phase === 'night') {
      this.warnedDry = true;
      this.hooks.toast('🛢️ Réservoir presque vide : la lumière du phare faiblit !', 'warn');
    }

    // ramener de l'huile au phare la verse dans le réservoir
    const p = this.player;
    if (!p.dead && Math.hypot(p.x - C, p.y - C) < 2.9 && this.res.oil >= 1 && this.oil < this.oilMax - 0.5) {
      this.oilAcc += 45 * dt;
      let moved = 0;
      while (this.oilAcc >= 1 && this.res.oil >= 1 && this.oil < this.oilMax - 0.5) {
        this.oilAcc -= 1;
        this.res.oil -= 1;
        this.oil = Math.min(this.oilMax, this.oil + 1);
        moved++;
      }
      if (moved && Math.random() < 0.6) {
        this.parts.push({ x: p.x, y: p.y, z: 20, vx: (C - p.x) * 1.6, vy: (C - p.y) * 1.6, vz: 120, life: 0.55, max: 0.55, color: '#ffb52e', size: 4, grav: 180, shape: 'circle' });
      }
      if (moved) this.hooks.sfx('pour');
    } else this.oilAcc = 0;
  }

  private updateBeam(dt: number) {
    const p = this.player;
    const keepers = this.villagers.filter((v) => v.job === 'keeper' && v.inside).length;
    let target = this.beamA;
    let turn = 0;
    let mult: number;
    this.beamManned = p.inside;
    if (p.inside) {
      target = Math.atan2(this.input.my - C, this.input.mx - C);
      turn = 14;
      mult = this.input.attack ? 1.8 : 1;
    } else if (keepers > 0 || this.m('keeperPlus')) {
      if (keepers > 0 && this.beamActive) this.js('keeper', dt);
      mult = (keepers > 0 ? 0.55 + 0.15 * (keepers - 1) : 0) + (this.m('keeperPlus') ? 0.45 : 0);
      let best: Enemy | null = null;
      let bd = LIGHT.beamLen;
      for (const e of this.enemies) {
        if (e.dead || e.burrow) continue;
        const d = Math.hypot(e.x - C, e.y - C);
        if (d < bd) {
          bd = d;
          best = e;
        }
      }
      if (best) {
        target = Math.atan2(best.y - C, best.x - C);
        turn = 2.4;
      } else target = this.beamA + 0.5 * dt;
    } else {
      target = this.beamA + 0.6 * dt;
      mult = 0.12;
    }
    if (turn > 0) {
      const d = angDiff(target, this.beamA);
      const step = turn * dt;
      this.beamA += Math.abs(d) < step ? d : Math.sign(d) * step;
    } else this.beamA = target;
    this.beamA = Math.atan2(Math.sin(this.beamA), Math.cos(this.beamA));

    if (!this.beamActive) {
      this.beamPower = 0;
      return;
    }
    this.beamPower = Math.max(0.25, mult);
    const dps = LIGHT.beamDps * (1 + 0.5 * this.m('beamHot')) * mult;
    for (const e of this.enemies) {
      if (e.dead || e.burrow) continue;
      if (!this.inBeam(e.x, e.y, ENEMIES[e.type].radius)) continue;
      e.burning = 0.2;
      this.damageEnemy(e, dps * dt, { silent: true, beam: true });
      if (Math.random() < dt * 12) this.part(e.x, e.y, 18, '#ffe08a', 2.5, 0.4, 0);
    }
  }

  /* ------------------------------------------------------------------ */
  /* cycle jour / nuit                                                   */
  /* ------------------------------------------------------------------ */

  private enterPhase(ph: Phase) {
    this.phase = ph;
    if (ph === 'dusk') {
      this.planNight();
      this.discover('dusk');
    }
    else if (ph === 'night') {
      this.nightT = 0;
      this.warnedDry = false;
      this.hooks.sfx('horn');
      // si le crépuscule a été sauté (horloge avancée d'un coup), la nuit n'a pas encore été préparée
      if (!this.gates.length) this.planNight();
      const names = this.gates.map((g) => this.world.gates[g].name);
      const where = names.length > 1 ? names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1] : names[0];
      const ev = { none: '', fog: ' · 🌫️ Brume', swarm: ' · 🐛 Essaim', blood: ' · 🩸 Lune de sang' }[this.event];
      this.hooks.banner(`NUIT ${this.night}`, `Les ombres arrivent par ${where}${ev}`, this.bossKind() ? 'boss' : 'night');
    } else if (ph === 'dawn') this.endNight();
    else if (ph === 'day') this.newDay();
  }

  skipDay() {
    if (this.phase !== 'day') return;
    this.clock = Math.floor(this.clock / CYCLE) * CYCLE + TIMES.day + 0.01;
  }

  private bossKind(): EnemyId | null {
    if (this.night % 5 !== 0) return null;
    return (this.night / 5) % 2 === 1 ? 'king' : 'ogre';
  }

  private planNight() {
    const n = this.night;
    const gateCount = Math.min(4, 1 + Math.floor((n - 1) / 2));
    const ids = [0, 1, 2, 3].sort(() => Math.random() - 0.5).slice(0, gateCount);
    this.gates = ids;

    let pts = (9 + n * 6 + Math.pow(n, 1.6) + Math.pow(n, 2) * 0.35) * 1.35;
    this.event = 'none';
    if (n >= 4 && n % 5 !== 0 && Math.random() < 0.45) {
      const pool: NightEvent[] = ['fog'];
      if (n >= 5) pool.push('swarm');
      if (n >= 7) pool.push('blood');
      this.event = pool[Math.floor(Math.random() * pool.length)];
    }
    if (this.event === 'swarm') pts *= 1.25;
    if (this.event === 'blood') pts *= 1.35;
    let types = Object.values(ENEMIES).filter((d) => !d.boss && d.unlock <= n);
    if (this.event === 'swarm') types = types.filter((d) => d.id === 'crawler' || d.id === 'moth');
    const list: EnemyId[] = [];
    const fresh = types.filter((d) => d.unlock === n && n > 1);
    for (const d of fresh) for (let i = 0; i < 2 + Math.floor(n / 4); i++) {
      list.push(d.id);
      pts -= d.cost;
    }
    while (pts > 0.9) {
      const opts = types.filter((d) => d.cost <= pts + 0.5);
      if (!opts.length) break;
      let r = Math.random() * opts.reduce((s, d) => s + d.weight, 0);
      let pick = opts[0];
      for (const d of opts) {
        r -= d.weight;
        if (r <= 0) {
          pick = d;
          break;
        }
      }
      list.push(pick.id);
      pts -= pick.cost;
    }
    list.sort(() => Math.random() - 0.5);
    const dur = TIMES.night * 0.82;
    // à partir de la nuit 3, les monstres arrivent par vagues groupées (chaque vague par un seul portail)
    const packs = n < 2 ? 0 : Math.min(6, 2 + Math.floor(n / 3));
    const q: SpawnEntry[] = packs
      ? list.map((type, i) => {
          const k = Math.floor((i / list.length) * packs);
          return { t: (k / packs) * dur + 2 + Math.random() * 7, type, gate: ids[k % ids.length] };
        })
      : list.map((type, i) => ({
          t: (i / list.length) * dur + (Math.random() * dur) / list.length,
          type,
          gate: ids[Math.floor(Math.random() * ids.length)],
        }));
    const boss = this.bossKind();
    if (boss) q.push({ t: 4, type: boss, gate: ids[0] });
    q.sort((a, b) => a.t - b.t);
    this.queue = q;

    if (fresh.length) {
      this.hooks.banner('NOUVEAU MONSTRE', fresh.map((d) => `${d.name} : ${d.hint}`).join('  ·  '), 'boss');
    } else if (boss) {
      this.hooks.banner('BOSS CE SOIR', `${ENEMIES[boss].name} — ${ENEMIES[boss].hint}`, 'boss');
    } else {
      this.hooks.toast('🌆 Le soleil se couche… prépare-toi !', 'warn');
    }
    if (this.event === 'fog') this.hooks.toast('🌫️ Nuit de brume : la lumière porte moins loin.', 'warn');
    if (this.event === 'swarm') this.hooks.toast('🐛 Nuit d\'essaim : énormément de petits monstres fragiles.', 'warn');
    if (this.event === 'blood') this.hooks.toast('🩸 Lune de sang : monstres plus rapides, récompenses doublées.', 'bad');
    if (this.oil < this.oilMax * 0.5) this.hooks.toast('🛢️ Il reste peu d\'huile dans le phare !', 'bad');
  }

  private endNight() {
    for (const e of this.enemies) this.burst(e.x, e.y, 10, ENEMIES[e.type].color, 6, 2.5, 0.5);
    this.enemies = [];
    this.projs = [];
    this.queue = [];
    this.stats.nights = this.night;
    this.lhHp = Math.min(this.lhMax, this.lhHp + this.lhMax * 0.15);
    for (const b of this.buildings.values()) {
      b.hp = Math.min(b.max, b.hp + b.max * 0.25);
      if (b.out) {
        b.out = false;
        this.flowDirty = true;
      }
    }
    for (const v of this.villagers) v.hp = v.max;
    const p = this.player;
    if (!p.dead) p.hp = this.playerMax;
    const mul = this.event === 'blood' ? 2 : 1;
    this.res.wood += (3 + this.night) * mul;
    if (mul > 1) {
      this.res.stone += 6 + this.night;
      this.res.crystal += 2 + Math.floor(this.night / 4);
    }
    if (this.m('oilWell')) this.oil = Math.min(this.oilMax, this.oil + 25 * this.m('oilWell'));
    if (this.nightLhDmg <= 0) {
      const cr = 1 + Math.floor(this.night / 5);
      this.res.crystal += cr;
      this.res.stone += 3;
      this.floatText(C, C, 140, `Nuit parfaite ! +${cr} cristaux`, '#9be7ff', true);
      this.hooks.toast(`🛡️ Nuit parfaite : le phare n'a reçu aucun coup. +${cr} cristal(aux), +3 pierre`, 'good');
    }
    this.nightLhDmg = 0;
    this.hooks.sfx('dawn');
    this.cardQueue++;
  }

  private newDay() {
    this.night++;
    this.event = 'none';
    let regrown = 0;
    for (const n of this.nodes) {
      if (n.alive || Math.random() > 0.55) continue;
      const i = ti(n.x, n.y);
      if (this.buildings.has(i) || this.occupied(n.x, n.y)) continue;
      n.alive = true;
      n.prog = 0;
      n.mimic = n.kind === 'tree' && this.night >= 4 && Math.hypot(n.x - C, n.y - C) > 9 && Math.random() < 0.12;
      this.nodeAt[i] = n.id;
      regrown++;
    }
    if (regrown) this.flowDirty = true;
    this.pois = this.pois.filter((p) => !p.used);
    this.spawnPois(2);
    for (const b of BUILDINGS) if (b.unlock === this.night) this.discover(`build:${b.id}`);
    if (this.night === 2) this.discover('upgrade');
    const unlocked = BUILDINGS.filter((b) => b.unlock === this.night).map((b) => b.name);
    let sub = 'Explore, récolte, ramène de l\'huile au phare.';
    if (unlocked.length) sub = `Nouveau : ${unlocked.join(', ')} !`;
    else if (this.night === 4) sub = 'Attention : certains arbres ne sont pas des arbres…';
    this.hooks.banner(`JOUR ${this.night}`, sub, 'day');
  }

  private spawnPois(n: number) {
    const kinds: [PoiKind, number][] = [['chest', 3], ['cache', 4], ['camp', 1.6], ['shrine', 1]];
    const tot = kinds.reduce((s, k) => s + k[1], 0);
    for (let k = 0; k < n; k++) {
      let r = Math.random() * tot;
      let kind: PoiKind = 'chest';
      for (const [kk, w] of kinds) {
        r -= w;
        if (r <= 0) {
          kind = kk;
          break;
        }
      }
      for (let tries = 0; tries < 200; tries++) {
        const x = Math.floor(Math.random() * MAP);
        const y = Math.floor(Math.random() * MAP);
        if (!poiSpotOk(this.world, this.pois, x, y) || this.buildings.has(ti(x, y))) continue;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const id = this.nodeAt[ti(x + dx, y + dy)];
            if (id >= 0) {
              this.nodes[id].alive = false;
              this.nodeAt[ti(x + dx, y + dy)] = -1;
            }
          }
        this.pois.push({ id: this.id(), kind, x, y, used: false, variant: Math.random() });
        this.flowDirty = true;
        break;
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /* cartes                                                              */
  /* ------------------------------------------------------------------ */

  rollCards(): string[] {
    const w = { common: 60, rare: 30, epic: 10 };
    if (this.cardRare) {
      w.common = 15;
      w.rare = 55;
      w.epic = 30;
    }
    const pool = CARDS.filter((c) => this.m(c.id) < c.max);
    const out: string[] = [];
    while (out.length < 3 && out.length < pool.length) {
      const opts = pool.filter((c) => !out.includes(c.id));
      let r = Math.random() * opts.reduce((s, c) => s + w[c.rarity], 0);
      for (const c of opts) {
        r -= w[c.rarity];
        if (r <= 0) {
          out.push(c.id);
          break;
        }
      }
    }
    return out;
  }

  rerollCost() {
    return 3;
  }

  applyCard(id: string) {
    const def = CARD_BY_ID[id];
    if (!def) return;
    this.mods[id] = this.m(id) + 1;
    this.cardQueue = Math.max(0, this.cardQueue - 1);
    this.cardRare = false;
    const p = this.player;
    switch (id) {
      case 'bigTank':
        this.oil = Math.min(this.oilMax, this.oil + 30);
        break;
      case 'fortify':
        this.lhHp = this.lhMax;
        break;
      case 'recruit':
        this.addVillager(DOOR.x + 0.5, DOOR.y + 0.3, 'idle');
        this.discover('survivor');
        this.stats.rescued++;
        break;
      case 'bloodPact':
        p.hp = Math.min(p.hp, this.playerMax);
        break;
      case 'crystalSight':
        this.reveal(C, C, 19);
        this.res.crystal += 5;
        break;
    }
    this.hooks.sfx('upgrade');
  }

  /* ------------------------------------------------------------------ */
  /* joueur                                                              */
  /* ------------------------------------------------------------------ */

  private updatePlayer(dt: number) {
    const p = this.player;
    if (p.dead) {
      p.respawn -= dt;
      if (p.respawn <= 0) {
        p.dead = false;
        p.hp = this.playerMax;
        p.x = DOOR.x + 0.5;
        p.y = DOOR.y + 0.5;
        p.iframes = 2;
        this.burst(p.x, p.y, 16, '#ffe08a', 8, 2.5, 0.6);
      }
      return;
    }
    p.atkCd -= dt;
    p.iframes -= dt;
    p.dashCd -= dt;
    p.sinceHit += dt;
    p.swing = Math.max(0, p.swing - dt * 3.2);
    const inp = this.input;

    if (p.inside) {
      p.gathering = -1;
      p.hp = Math.min(this.playerMax, p.hp + 8 * dt);
      return; // on ne redescend qu'avec E
    }

    p.aim = Math.atan2(inp.my - p.y, inp.mx - p.x);
    let dx = 0;
    let dy = 0;
    if (p.dashT > 0) {
      p.dashT -= dt;
      dx = p.dx * 15 * dt;
      dy = p.dy * 15 * dt;
      if (Math.random() < 0.7) this.part(p.x, p.y, 8, '#ffffff', 6, 0.3, 0);
    } else {
      const sp = PLAYER.speed * (1 + 0.12 * this.m('swift'));
      dx = inp.mvx * sp * dt;
      dy = inp.mvy * sp * dt;
    }
    p.moving = dx !== 0 || dy !== 0;
    if (p.moving) {
      const before = Math.floor(p.step / Math.PI);
      p.step += dt * 10;
      if (Math.floor(p.step / Math.PI) !== before && p.dashT <= 0) this.hooks.sfx('step');
    }
    const r = PLAYER.radius;
    // traverser ses propres murs ralentit
    const under = this.buildings.get(ti(Math.floor(p.x), Math.floor(p.y)));
    if (under && BUILD_BY_ID[under.type].blocks) {
      dx *= 0.6;
      dy *= 0.6;
    }
    if (this.solidStatic(Math.floor(p.x), Math.floor(p.y))) {
      // pris dans un obstacle (ressource qui repousse, chargement…) : on le sort
      const f = this.nearestFree(p.x, p.y);
      p.x = f.x;
      p.y = f.y;
    } else if (this.blockedCircle(p.x, p.y, r)) {
      // déjà en chevauchement : on n'interdit que d'entrer plus loin dans l'obstacle
      if (!this.solidStatic(Math.floor(p.x + dx), Math.floor(p.y))) p.x += dx;
      if (!this.solidStatic(Math.floor(p.x), Math.floor(p.y + dy))) p.y += dy;
    } else {
      if (!this.blockedCircle(p.x + dx, p.y, r)) p.x += dx;
      if (!this.blockedCircle(p.x, p.y + dy, r)) p.y += dy;
    }

    const tile = ti(Math.floor(p.x), Math.floor(p.y));
    if (tile !== p.lastTile) {
      p.lastTile = tile;
      this.reveal(p.x, p.y, 5.5);
    }

    if (inp.attack && p.atkCd <= 0) this.attack();

    // récolte automatique : reste immobile à côté d'une ressource
    p.gathering = -1;
    if (!p.moving && p.dashT <= 0) {
      let best: ResNode | null = null;
      let bd = PLAYER.gatherReach;
      const px = Math.floor(p.x);
      const py = Math.floor(p.y);
      for (let ty = py - 2; ty <= py + 2; ty++)
        for (let tx = px - 2; tx <= px + 2; tx++) {
          if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP) continue;
          const id = this.nodeAt[ti(tx, ty)];
          if (id < 0) continue;
          const d = Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y);
          if (d < bd) {
            bd = d;
            best = this.nodes[id];
          }
        }
      if (best) {
        p.gathering = best.id;
        this.progressNode(best, dt / NODE_INFO[best.kind].time);
        if (Math.random() < dt * 4) this.part(best.x + 0.5, best.y + 0.5, 22, best.kind === 'tree' ? '#b5703f' : best.kind === 'oil' ? '#3a2a1a' : '#cdd5df', 2.5, 0.4, 8, 'square');
      }
    }

    const near = Math.hypot(p.x - C, p.y - C) < this.lhLight;
    if (p.sinceHit > 3) p.hp = Math.min(this.playerMax, p.hp + (near ? 6 : 1.2) * dt);
  }

  private progressNode(n: ResNode, amount: number) {
    n.prog += amount * Math.pow(1.5, this.m('fastGather'));
    n.shake = Math.max(n.shake, 0.08);
    if (n.mimic && n.prog > 0.25) {
      this.awakenMimic(n);
      return;
    }
    if (n.prog >= 1) this.completeNode(n);
  }

  private completeNode(n: ResNode) {
    const info = NODE_INFO[n.kind];
    this.res[info.res] += info.amount;
    this.stats.gathered += info.amount;
    if (info.res === 'oil') this.discover('oil');
    this.hooks.sfx(n.kind === 'tree' ? 'chop' : 'gather');
    this.floatText(n.x + 0.5, n.y + 0.5, 50, `+${info.amount} ${RES_INFO[info.res].name}`, RES_INFO[info.res].color, true);
    this.removeNode(n);
  }

  /** quelqu'un se tient sur (ou contre) cette case */
  private occupied(tx: number, ty: number): boolean {
    const near = (x: number, y: number, m: number) => x > tx - m && x < tx + 1 + m && y > ty - m && y < ty + 1 + m;
    const p = this.player;
    if (!p.dead && !p.inside && near(p.x, p.y, PLAYER.radius + 0.05)) return true;
    if (this.villagers.some((v) => !v.inside && near(v.x, v.y, 0.3))) return true;
    if (this.pois.some((q) => q.x === tx && q.y === ty)) return true;
    return this.enemies.some((e) => near(e.x, e.y, 0.1));
  }

  private removeNode(n: ResNode) {
    n.alive = false;
    n.prog = 0;
    this.nodeAt[ti(n.x, n.y)] = -1;
    this.flowDirty = true;
    const col = n.kind === 'tree' ? '#7ee27a' : n.kind === 'rock' ? '#cdd5df' : n.kind === 'ore' ? '#6fe3ff' : '#ffb52e';
    this.burst(n.x + 0.5, n.y + 0.5, 12, col, 3, 3, 0.6);
  }

  private awakenMimic(n: ResNode) {
    n.mimic = false;
    this.removeNode(n);
    const e = this.spawnEnemy('mimic', n.x + 0.5, n.y + 0.5);
    e.cd = 0.6;
    this.shake = Math.max(this.shake, 0.4);
    this.hooks.sfx('mimic');
    this.floatText(n.x + 0.5, n.y + 0.5, 80, 'C\'EST UN PIÈGE !', '#ff6b6b', true);
  }

  dash() {
    const p = this.player;
    if (p.dead || p.inside || p.dashCd > 0 || this.over) return;
    let dx = this.input.mvx;
    let dy = this.input.mvy;
    if (dx === 0 && dy === 0) {
      dx = Math.cos(p.aim);
      dy = Math.sin(p.aim);
    }
    p.dx = dx;
    p.dy = dy;
    p.dashT = 0.16;
    p.dashCd = 1.6 * Math.pow(0.75, this.m('swift'));
    p.iframes = Math.max(p.iframes, 0.25);
    this.hooks.sfx('dash');
    const blast = this.m('blastDash');
    if (blast) {
      this.parts.push({ x: p.x, y: p.y, z: 6, vx: 0, vy: 0, vz: 0, life: 0.3, max: 0.3, color: '#ffb347', size: 100, grav: 0, shape: 'ring' });
      for (const e of this.enemies) {
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < 2.1) this.damageEnemy(e, 25 * blast, { kx: ((e.x - p.x) / (d || 1)) * 5, ky: ((e.y - p.y) / (d || 1)) * 5, from: p });
      }
    }
  }

  private attack() {
    const p = this.player;
    // aucun monstre au corps à corps mais un monstre visé plus loin : tir à l'arc
    const near = this.enemies.some((e) => !e.dead && !e.burrow && Math.hypot(e.x - p.x, e.y - p.y) < PLAYER.reach + ENEMIES[e.type].radius + 0.3);
    if (!near && this.enemies.some((e) => !e.dead && !e.burrow && Math.hypot(e.x - p.x, e.y - p.y) < 9)) {
      p.atkCd = 0.42;
      const a = p.aim;
      this.projs.push({ kind: 'arrow', x: p.x + Math.cos(a) * 0.4, y: p.y + Math.sin(a) * 0.4, tx: 0, ty: 0, dx: Math.cos(a), dy: Math.sin(a), speed: 17, dmg: this.playerDmg * 0.8, life: 0.6, target: null, src: 'player' });
      this.hooks.sfx('turret');
      return;
    }
    p.atkCd = PLAYER.attackCd;
    p.swing = 1;
    const full = this.m('whirl') > 0;
    this.slashes.push({ a: p.aim, life: 0.16, full });
    this.hooks.sfx('swing');
    const dmg = this.playerDmg;
    let hit = false;
    for (const e of this.enemies) {
      if (e.dead || e.burrow) continue;
      const def = ENEMIES[e.type];
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > PLAYER.reach + def.radius) continue;
      if (!full && Math.abs(angDiff(Math.atan2(dy, dx), p.aim)) > 1.25 && d > 0.7) continue;
      const crit = Math.random() < 0.12;
      const k = def.boss ? 0.8 : def.id === 'brute' || def.id === 'shield' ? 1.8 : 4.5;
      this.damageEnemy(e, dmg * (crit ? 1.8 : 1), { kx: (dx / (d || 1)) * k, ky: (dy / (d || 1)) * k, crit, from: p });
      hit = true;
    }
    if (hit) this.hitstop = 0.045;
    // un coup fait avancer la récolte
    const px = Math.floor(p.x);
    const py = Math.floor(p.y);
    let best: ResNode | null = null;
    let bd = PLAYER.reach + 0.5;
    for (let ty = py - 2; ty <= py + 2; ty++)
      for (let tx = px - 2; tx <= px + 2; tx++) {
        if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP) continue;
        const id = this.nodeAt[ti(tx, ty)];
        if (id < 0) continue;
        const dx = tx + 0.5 - p.x;
        const dy = ty + 0.5 - p.y;
        const d = Math.hypot(dx, dy);
        if (d > bd || (Math.abs(angDiff(Math.atan2(dy, dx), p.aim)) > 1.0 && d > 0.9)) continue;
        bd = d;
        best = this.nodes[id];
      }
    if (best) {
      best.shake = 0.22;
      this.progressNode(best, 0.3);
      this.hooks.sfx(best.kind === 'tree' ? 'chop' : 'gather');
    }
  }

  damagePlayer(d: number) {
    const p = this.player;
    if (p.dead || p.inside || p.iframes > 0) return;
    p.hp -= d;
    p.iframes = 0.45;
    p.sinceHit = 0;
    this.shake = Math.max(this.shake, 0.35);
    this.hooks.sfx('hurt');
    this.floatText(p.x, p.y, 60, `-${Math.round(d)}`, '#ff6b6b', false);
    if (p.hp <= 0) {
      p.dead = true;
      p.respawn = 4;
      for (const k of ['wood', 'stone', 'crystal', 'oil'] as ResKey[]) this.res[k] = Math.floor(this.res[k] * 0.75);
      this.burst(p.x, p.y, 20, '#6ec6ff', 9, 3, 0.8);
      this.hooks.toast('💫 Tu es à terre ! Retour au phare… (−25 % de ressources)', 'bad');
    }
  }

  /* ------------------------------------------------------------------ */
  /* interactions (touche E)                                             */
  /* ------------------------------------------------------------------ */

  private findInteract(): Prompt | null {
    const p = this.player;
    if (p.dead) return null;
    if (p.inside) return { x: C, y: C, label: 'Descendre du phare', act: () => this.leaveLighthouse() };
    let best: Prompt | null = null;
    let bd = 1.7;
    const dd = Math.hypot(p.x - DOOR.x, p.y - DOOR.y);
    if (dd < bd) {
      bd = dd;
      best = { x: DOOR.x, y: DOOR.y, label: 'Monter tenir le faisceau', act: () => this.enterLighthouse() };
    }
    for (const poi of this.pois) {
      if (poi.used) continue;
      const d = Math.hypot(p.x - (poi.x + 0.5), p.y - (poi.y + 0.5));
      if (d < 4.5) this.discover(`poi:${poi.kind}`);
      if (d >= bd) continue;
      bd = d;
      const label = { chest: 'Ouvrir le coffre', cache: 'Prendre l\'huile', shrine: 'Prier au sanctuaire', camp: 'Sauver le survivant' }[poi.kind];
      best = { x: poi.x + 0.5, y: poi.y + 0.5, label, act: () => this.usePoi(poi) };
    }
    for (const b of this.buildings.values()) {
      if (b.type !== 'torch' || !b.out) continue;
      const d = Math.hypot(p.x - (b.x + 0.5), p.y - (b.y + 0.5));
      if (d >= bd) continue;
      bd = d;
      best = { x: b.x + 0.5, y: b.y + 0.5, label: 'Rallumer (1 huile)', act: () => this.relight(b, true) };
    }
    return best;
  }

  discover(key: string) {
    if (this.known.has(key)) return;
    this.known.add(key);
    this.hooks.discover?.(key);
  }

  private js(job: string, n: number) {
    this.jobStats[job] = (this.jobStats[job] ?? 0) + n;
  }

  interact() {
    const pr = this.findInteract();
    if (pr) pr.act();
  }

  private enterLighthouse() {
    const p = this.player;
    p.inside = true;
    p.x = DOOR.x;
    p.y = DOOR.y;
    this.hooks.sfx('door');
    if (this.dark < 0.25) this.hooks.toast('☀️ Le faisceau ne sert que la nuit. Reviens au crépuscule !', 'info');
  }

  private leaveLighthouse() {
    const p = this.player;
    p.inside = false;
    p.x = DOOR.x + 0.35;
    p.y = DOOR.y + 0.35;
    this.hooks.sfx('door');
  }

  private relight(b: Building, byPlayer: boolean) {
    if (byPlayer) {
      if (this.res.oil >= 1) this.res.oil -= 1;
      else if (this.oil >= 1) this.oil -= 1;
      else {
        this.hooks.toast('Il faut 1 huile pour rallumer la torche', 'bad');
        this.hooks.sfx('error');
        return;
      }
    }
    b.out = false;
    this.flowDirty = true;
    this.burst(b.x + 0.5, b.y + 0.5, 8, '#ffb347', 4, 2, 0.5);
    this.hooks.sfx('relight');
  }

  private usePoi(poi: Poi) {
    poi.used = true;
    const x = poi.x + 0.5;
    const y = poi.y + 0.5;
    this.hooks.sfx(poi.kind === 'chest' ? 'chest' : poi.kind === 'cache' ? 'oil' : poi.kind === 'shrine' ? 'shrine' : 'rescue');
    if (poi.kind === 'chest') {
      const w = rnd(6, 12);
      const s = rnd(4, 9);
      const c = rnd(2, 4);
      this.res.wood += w;
      this.res.stone += s;
      this.res.crystal += c;
      this.floatText(x, y, 60, `+${w} bois  +${s} pierre  +${c} cristal`, '#fff1a8', true);
      if (Math.random() < 0.35) {
        this.cardQueue++;
        this.hooks.toast('✨ Le coffre contenait une bénédiction !', 'good');
      }
      this.burst(x, y, 18, '#ffd23f', 7, 3, 0.7);
    } else if (poi.kind === 'cache') {
      const o = rnd(25, 40);
      this.res.oil += o;
      this.res.wood += 4;
      this.discover('oil');
      this.floatText(x, y, 60, `+${o} huile`, '#ffb52e', true);
      this.burst(x, y, 14, '#ffb52e', 6, 3, 0.6);
      this.hooks.toast('🛢️ Ramène l\'huile au phare pour remplir le réservoir.', 'info');
    } else if (poi.kind === 'shrine') {
      this.cardQueue++;
      this.cardRare = true;
      this.burst(x, y, 24, '#c58bff', 8, 3, 0.9);
      this.hooks.banner('SANCTUAIRE', 'Une bénédiction rare t\'attend…', 'info');
    } else {
      const v = this.addVillager(x + 0.6, y + 0.4, 'follow');
      this.stats.rescued++;
      this.burst(x, y, 12, '#8dff9a', 6, 2.5, 0.6);
      this.hooks.toast(`🧑 ${v.name} te suit ! Ramène-le jusqu'au phare.`, 'good');
    }
  }

  /* ------------------------------------------------------------------ */
  /* construction                                                        */
  /* ------------------------------------------------------------------ */

  nearGate(x: number, y: number, r = 4): boolean {
    return this.world.gates.some((g) => Math.hypot(x + 0.5 - g.x, y + 0.5 - g.y) < r);
  }

  canBuild(id: BuildId, tx: number, ty: number): { ok: boolean; msg: string; up?: boolean } {
    const def = BUILD_BY_ID[id];
    if (this.night < def.unlock) return { ok: false, msg: `${def.name} se débloque au jour ${def.unlock}` };
    if (tx < 0 || ty < 0 || tx >= MAP || ty >= MAP) return { ok: false, msg: 'Hors de la carte' };
    const i = ti(tx, ty);
    if (!this.explored[i]) return { ok: false, msg: 'Zone inexplorée' };
    if (this.world.land[i] === 0) return { ok: false, msg: 'Pas dans l\'eau !' };
    if (isLh(tx, ty)) return { ok: false, msg: 'C\'est le phare !' };
    if (Math.hypot(tx + 0.5 - DOOR.x, ty + 0.5 - DOOR.y) < 0.9) return { ok: false, msg: 'Ne bloque pas la porte du phare' };
    if (this.nodeAt[i] >= 0) return { ok: false, msg: 'Une ressource occupe la case' };
    const here = this.buildings.get(i);
    if (here) {
      if (here.type !== id) return { ok: false, msg: 'Case occupée' };
      if (here.lvl >= MAX_LVL) return { ok: false, msg: `${def.name} déjà au niveau max` };
      const p = this.player;
      if (Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) > PLAYER.buildRange) return { ok: false, msg: 'Trop loin' };
      const uc = this.upgradeCost(here);
      if (!this.canAfford(uc)) return { ok: false, msg: `Améliorer : il manque ${this.missing(uc)}`, up: true };
      const txt = (Object.keys(uc) as ResKey[]).map((k) => `${uc[k]} ${RES_INFO[k].name}`).join(', ');
      return { ok: true, msg: `Clic : améliorer au niveau ${here.lvl + 1} (${txt})`, up: true };
    }
    if (this.pois.some((p) => p.x === tx && p.y === ty)) return { ok: false, msg: 'Case occupée' };
    if (this.nearGate(tx, ty)) return { ok: false, msg: 'Trop près d\'un portail des ombres' };
    const p = this.player;
    if (Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) > PLAYER.buildRange) return { ok: false, msg: 'Trop loin' };
    if (def.blocks) {
      for (const e of this.enemies) if (!ENEMIES[e.type].flying && Math.floor(e.x) === tx && Math.floor(e.y) === ty) return { ok: false, msg: 'Un monstre bloque la case' };
    }
    const cost = this.buildCost(id);
    if (!this.canAfford(cost)) return { ok: false, msg: `Il manque ${this.missing(cost)}` };
    return { ok: true, msg: '' };
  }

  build(id: BuildId, tx: number, ty: number): { ok: boolean; msg: string } {
    const r = this.canBuild(id, tx, ty);
    if (!r.ok) return r;
    const def = BUILD_BY_ID[id];
    const here = this.buildings.get(ti(tx, ty));
    if (here) {
      this.pay(this.upgradeCost(here));
      here.lvl++;
      here.max = buildingMax(here.type, here.lvl);
      here.hp = here.max;
      here.out = false;
      here.flash = 0.3;
      here.age = 0;
      this.flowDirty = true;
      this.stats.built++;
      this.hooks.sfx('upgrade');
      this.floatText(tx + 0.5, ty + 0.5, 60, `${def.name} niv. ${here.lvl} !`, '#ffd23f', true);
      this.burst(tx + 0.5, ty + 0.5, 16, '#ffd23f', 5, 3, 0.7);
      return { ok: true, msg: '' };
    }
    this.pay(this.buildCost(id));
    this.buildings.set(ti(tx, ty), { id: this.id(), type: id, x: tx, y: ty, hp: def.hp, max: def.hp, cd: 0, flash: 0, age: 0, aim: 0, out: false, lvl: 1 });
    this.flowDirty = true;
    this.stats.built++;
    this.hooks.sfx('build');
    for (let i = 0; i < 6; i++) this.part(tx + 0.5, ty + 0.5, 4, '#e8dcc0', 2.5, 0.45, 5);
    return { ok: true, msg: '' };
  }

  remove(tx: number, ty: number): boolean {
    const b = this.buildings.get(ti(tx, ty));
    if (!b) return false;
    const cost = this.buildCost(b.type);
    for (const k of Object.keys(cost) as ResKey[]) this.res[k] += Math.floor((cost[k] ?? 0) * 0.5);
    this.buildings.delete(ti(tx, ty));
    this.flowDirty = true;
    this.hooks.sfx('remove');
    this.burst(tx + 0.5, ty + 0.5, 8, '#e8dcc0', 6, 2, 0.5);
    return true;
  }

  repair(tx: number, ty: number): { ok: boolean; msg: string } {
    const p = this.player;
    if (Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) > PLAYER.buildRange) return { ok: false, msg: 'Trop loin pour réparer' };
    if (isLh(tx, ty)) {
      if (this.lhHp >= this.lhMax) return { ok: false, msg: 'Le phare est intact' };
      const cost: Cost = { wood: 10, stone: 8 };
      if (!this.canAfford(cost)) return { ok: false, msg: `Il manque ${this.missing(cost)}` };
      this.pay(cost);
      this.lhHp = Math.min(this.lhMax, this.lhHp + this.lhMax * 0.15);
      this.hooks.sfx('build');
      this.floatText(C, C, 80, '+15 %', '#8dff9a', true);
      return { ok: true, msg: '' };
    }
    const b = this.buildings.get(ti(tx, ty));
    if (!b) return { ok: false, msg: 'Rien à réparer ici' };
    if (b.hp >= b.max) return { ok: false, msg: 'Déjà en parfait état' };
    const base = this.buildCost(b.type);
    const cost: Cost = {};
    for (const k of Object.keys(base) as ResKey[]) cost[k] = Math.max(1, Math.ceil((base[k] ?? 0) * 0.4));
    if (!this.canAfford(cost)) return { ok: false, msg: `Il manque ${this.missing(cost)}` };
    this.pay(cost);
    b.hp = b.max;
    this.hooks.sfx('build');
    return { ok: true, msg: '' };
  }

  damageBuilding(b: Building, d: number) {
    b.hp -= d;
    b.flash = 0.12;
    if (b.hp > 0) return;
    this.buildings.delete(ti(b.x, b.y));
    this.flowDirty = true;
    this.burst(b.x + 0.5, b.y + 0.5, 14, '#d9a96b', 8, 3, 0.7);
    this.hooks.sfx('remove');
    const trap = this.m('trapWalls');
    if (trap && (b.type === 'wall' || b.type === 'stonewall')) {
      const x = b.x + 0.5;
      const y = b.y + 0.5;
      this.hooks.sfx('boom');
      this.parts.push({ x, y, z: 6, vx: 0, vy: 0, vz: 0, life: 0.35, max: 0.35, color: '#ff8a3d', size: 80, grav: 0, shape: 'ring' });
      this.burst(x, y, 14, '#ff8a3d', 7, 3, 0.5);
      for (const e of this.enemies) if (Math.hypot(e.x - x, e.y - y) < 1.9) this.damageEnemy(e, 45 * trap, { silent: true });
    }
  }

  damageLighthouse(d: number) {
    this.discover('leak');
    this.lhHp -= d;
    this.nightLhDmg += d;
    // chaque coup fissure le réservoir : de l'huile s'échappe
    const leak = Math.min(this.oil, d * 0.2);
    if (leak > 0.5) {
      this.oil -= leak;
      if (Math.random() < 0.5) this.floatText(C + (Math.random() - 0.5), C + (Math.random() - 0.5), 70, `-${Math.round(leak)} huile`, '#ffb52e', false);
      for (let i = 0; i < 3; i++) this.part(C, C, 30, '#ffb52e', 3, 0.6, 4);
    }
    this.lhFlash = 0.18;
    this.shake = Math.max(this.shake, 0.3);
    this.hooks.sfx('lhhit');
    if (this.lhHp <= 0) {
      this.lhHp = 0;
      this.over = true;
      this.burst(C, C, 40, '#ffe08a', 12, 4, 1.4);
      this.burst(C, C, 30, '#ff7a3d', 10, 5, 1.2);
      this.hooks.sfx('over');
    }
  }

  private updateBuildings(dt: number) {
    const hot = this.m('hotTorch');
    const rate = 1 + 0.6 * this.m('rapidTurret');
    for (const b of this.buildings.values()) {
      b.flash -= dt;
      b.age += dt;
      const bx = b.x + 0.5;
      const by = b.y + 0.5;
      // torche : brûle à côté d'elle (carte Torches ardentes ou torche améliorée)
      const burn = 9 * hot + 7 * (b.lvl - 1);
      if (b.type === 'torch' && burn > 0 && !b.out) {
        const rr = 1.7 + 0.3 * (b.lvl - 1);
        for (const e of this.enemies) {
          if (e.dead || e.burrow || Math.hypot(e.x - bx, e.y - by) > rr) continue;
          e.burning = 0.2;
          this.damageEnemy(e, burn * dt, { silent: true });
        }
      }
      if (b.type !== 'turret') continue;
      b.cd -= dt;
      const range = 7.5 + (b.lvl - 1);
      const target = this.nearestEnemy(bx, by, range);
      if (!target) continue;
      b.aim = Math.atan2(target.y - by, target.x - bx);
      if (b.cd <= 0) {
        b.cd = 0.85 / rate;
        const dmg = 16 * (1 + 0.5 * (b.lvl - 1));
        this.shoot(bx, by, target, dmg);
        // niveau 3 : un second tir sur une autre cible
        if (b.lvl >= 3) {
          let second: Enemy | null = null;
          let sd = range;
          for (const e of this.enemies) {
            if (e === target || e.dead || e.burrow) continue;
            const d = Math.hypot(e.x - bx, e.y - by);
            if (d < sd) {
              sd = d;
              second = e;
            }
          }
          this.shoot(bx, by, second ?? target, dmg * 0.6);
        }
        this.hooks.sfx('turret');
      }
    }
  }

  private nearestEnemy(x: number, y: number, range: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = range;
    for (const e of this.enemies) {
      if (e.dead || e.burrow) continue;
      const d = Math.hypot(e.x - x, e.y - y);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  private shoot(x: number, y: number, target: Enemy, dmg: number, src?: 'archer') {
    const a = Math.atan2(target.y - y, target.x - x);
    this.projs.push({ kind: 'arrow', x, y, tx: target.x, ty: target.y, dx: Math.cos(a), dy: Math.sin(a), speed: 15, dmg, life: 1.5, target, src });
  }

  /* ------------------------------------------------------------------ */
  /* survivants                                                          */
  /* ------------------------------------------------------------------ */

  addVillager(x: number, y: number, job: Villager['job']): Villager {
    const used = new Set(this.villagers.map((v) => v.name));
    const free = SURVIVOR_NAMES.filter((n) => !used.has(n));
    const name = free.length ? free[Math.floor(Math.random() * free.length)] : `Survivant ${this.villagers.length + 1}`;
    const v: Villager = {
      id: this.id(), name, x, y, hp: 40, max: 40, job, inside: false, target: -1, carry: 0, carryKind: 'wood', prog: 0, cd: 0, t: Math.random() * 5,
      fx: 1, fy: 1, moving: false, wx: x, wy: y, wt: 0, flash: 0, hue: Math.random(), working: 0,
    };
    this.villagers.push(v);
    return v;
  }

  setJob(job: JobId, delta: 1 | -1): boolean {
    if (delta === 1) {
      const v = this.villagers.find((v) => v.job === 'idle');
      if (!v) return false;
      v.job = job;
    } else {
      const v = this.villagers.find((v) => v.job === job);
      if (!v) return false;
      v.job = 'idle';
      if (v.carry) {
        this.res[v.carryKind] += v.carry;
        v.carry = 0;
      }
    }
    for (const v of this.villagers) v.target = -1;
    this.hooks.sfx('build');
    return true;
  }

  private vMove(v: Villager, tx: number, ty: number, dt: number, spd = 2.8, id?: number): boolean {
    const dx = tx - v.x;
    const dy = ty - v.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.15) return true;
    const s = Math.min(d, spd * dt);
    // suivi du progrès vers la cible (pour ne jamais rester coincé)
    const key = id !== undefined ? -1 - id : Math.round(tx * 8) * 4096 + Math.round(ty * 8);
    if (v.tg !== key) {
      v.tg = key;
      v.bd = d;
      v.sk = 0;
      v.side = Math.random() < 0.5 ? 1 : -1;
    } else if (d < (v.bd ?? Infinity) - 0.05) {
      v.bd = d;
      v.sk = 0;
    } else {
      const before = v.sk ?? 0;
      v.sk = before + dt;
      if (before < 1.2 && v.sk >= 1.2) v.side = -(v.side ?? 1); // essaie l'autre côté
    }
    const gx = Math.floor(tx);
    const gy = Math.floor(ty);
    const free = (x: number, y: number) => {
      const a = Math.floor(x);
      const b = Math.floor(y);
      return (a === gx && b === gy) || !this.solidStatic(a, b);
    };
    const base = Math.atan2(dy, dx);
    let ang = base;
    if ((v.sk ?? 0) < 2.5) {
      // contourne arbres, rochers, phare et eau ; au-delà de 2,5 s sans progrès il passe quand même
      const side = v.side ?? 1;
      for (const o of [0, 0.7, -0.7, 1.4, -1.4, 2.1, -2.1]) {
        const a = base + o * side;
        if (free(v.x + Math.cos(a) * 0.45, v.y + Math.sin(a) * 0.45) && free(v.x + Math.cos(a) * s, v.y + Math.sin(a) * s)) {
          ang = a;
          break;
        }
      }
    }
    v.fx = Math.cos(ang);
    v.fy = Math.sin(ang);
    v.x += v.fx * s;
    v.y += v.fy * s;
    v.moving = true;
    return false;
  }

  private wander(v: Villager, dt: number) {
    v.wt -= dt;
    if (v.wt <= 0) {
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * Math.PI * 2;
        const r = 2.2 + Math.random() * 1.6;
        v.wx = C + Math.cos(a) * r;
        v.wy = C + Math.sin(a) * r;
        if (!this.solidStatic(Math.floor(v.wx), Math.floor(v.wy))) break;
      }
      v.wt = 3 + Math.random() * 4;
    }
    this.vMove(v, v.wx, v.wy, dt, 1.4);
  }

  private updateVillagers(dt: number) {
    const night = this.phase === 'dusk' || this.phase === 'night';
    const archers = this.villagers.filter((v) => v.job === 'archer');
    const rate = 1 + 0.6 * this.m('rapidTurret');
    for (const v of this.villagers) {
      v.t += dt;
      v.cd -= dt;
      v.flash -= dt;
      v.moving = false;
      v.working = Math.max(0, v.working - dt);
      if (v.job === 'follow') {
        const p = this.player;
        const tx = p.inside || p.dead ? DOOR.x : p.x;
        const ty = p.inside || p.dead ? DOOR.y : p.y;
        if (Math.hypot(tx - v.x, ty - v.y) > 1.2) this.vMove(v, tx, ty, dt, 4.2);
        if (Math.hypot(v.x - C, v.y - C) < 4) {
          v.job = 'idle';
          this.discover('survivor');
          this.hooks.toast(`🏠 ${v.name} est à l'abri ! Donne-lui un métier (touche Tab).`, 'good');
          this.hooks.sfx('rescue');
        }
        continue;
      }
      const wantInside = v.job === 'keeper' || (night && (v.job === 'wood' || v.job === 'stone' || v.job === 'oil' || v.job === 'idle'));
      if (wantInside) {
        if (v.inside) continue;
        if (this.vMove(v, DOOR.x, DOOR.y, dt, 3.2)) {
          v.inside = true;
          if (v.carry) this.deposit(v);
        }
        continue;
      }
      if (v.inside) {
        v.inside = false;
        v.x = DOOR.x;
        v.y = DOOR.y;
      }
      switch (v.job) {
        case 'idle':
          this.wander(v, dt);
          break;
        case 'wood':
        case 'stone':
        case 'oil':
          this.gatherJob(v, dt, v.job === 'wood' ? 'tree' : v.job === 'stone' ? 'rock' : 'oil');
          break;
        case 'archer': {
          const idx = archers.indexOf(v);
          const a = (idx / Math.max(1, archers.length)) * Math.PI * 2 + 0.4;
          const px = C + Math.cos(a) * 2.4;
          const py = C + Math.sin(a) * 2.4;
          this.vMove(v, px, py, dt);
          const e = this.nearestEnemy(v.x, v.y, 7);
          if (e) {
            v.fx = e.x - v.x;
            v.fy = e.y - v.y;
            if (v.cd <= 0) {
              v.cd = 1.1 / rate;
              v.working = 0.2;
              this.shoot(v.x, v.y, e, 12, 'archer');
              this.hooks.sfx('turret');
            }
          }
          break;
        }
        case 'repair':
          this.repairJob(v, dt);
          break;
      }
    }
    this.villagers = this.villagers.filter((v) => v.hp > 0);
  }

  /** un survivant dépose sa récolte au phare (l'huile va directement dans le réservoir) */
  private deposit(v: Villager) {
    const n = v.carry;
    v.carry = 0;
    if (v.carryKind === 'oil') {
      const room = Math.max(0, this.oilMax - this.oil);
      const into = Math.min(room, n);
      this.oil += into;
      this.res.oil += n - into;
      this.js('oil', n);
      this.floatText(DOOR.x, DOOR.y, 70, `${v.name} : +${n} huile au phare`, RES_INFO.oil.color, true);
      for (let i = 0; i < 6; i++) this.part(DOOR.x, DOOR.y, 30, '#ffb52e', 3, 0.6, 4);
    } else {
      this.res[v.carryKind] += n;
      this.js(v.carryKind, n);
      this.floatText(DOOR.x, DOOR.y, 50, `${v.name} : +${n} ${RES_INFO[v.carryKind].name}`, RES_INFO[v.carryKind].color, false);
    }
    this.hooks.sfx('deposit');
  }

  private gatherJob(v: Villager, dt: number, kind: 'tree' | 'rock' | 'oil') {
    if (v.carry > 0) {
      if (this.vMove(v, DOOR.x, DOOR.y, dt)) this.deposit(v);
      return;
    }
    let n = v.target >= 0 ? this.nodes[v.target] : null;
    if (!n || !n.alive || n.kind !== kind) {
      n = null;
      let bd = 1e9;
      for (const c of this.nodes) {
        if (!c.alive || c.kind !== kind) continue;
        if (Math.hypot(c.x - C, c.y - C) > (kind === 'oil' ? 22 : 14) || !this.explored[ti(c.x, c.y)]) continue;
        const d = Math.hypot(c.x - v.x, c.y - v.y);
        if (d < bd) {
          bd = d;
          n = c;
        }
      }
      v.target = n ? n.id : -1;
    }
    if (!n) {
      this.wander(v, dt);
      return;
    }
    const tx = n.x + 0.5;
    const ty = n.y + 0.5;
    const d = Math.hypot(v.x - tx, v.y - ty);
    if (d > 0.95) {
      this.vMove(v, tx - ((tx - v.x) / d) * 0.7, ty - ((ty - v.y) / d) * 0.7, dt, 2.8, v.target); // s'arrête assez près pour travailler
      return;
    }
    v.working = 0.2;
    v.fx = tx - v.x;
    v.fy = ty - v.y;
    n.shake = Math.max(n.shake, 0.05);
    v.prog += dt / (NODE_INFO[n.kind].time * 2.4);
    if (n.mimic && v.prog > 0.3) {
      v.prog = 0;
      this.awakenMimic(n);
      return;
    }
    if (v.prog >= 1) {
      v.prog = 0;
      v.carry = n.kind === 'oil' ? Math.ceil(NODE_INFO.oil.amount * 0.5) : NODE_INFO[n.kind].amount;
      v.carryKind = NODE_INFO[n.kind].res;
      this.removeNode(n);
      v.target = -1;
    }
  }

  private repairJob(v: Villager, dt: number) {
    let best: Building | null = null;
    let bd = 1e9;
    for (const b of this.buildings.values()) {
      if (!(b.out || b.hp < b.max * 0.95)) continue;
      if (Math.hypot(b.x - C, b.y - C) > 13) continue;
      const d = Math.hypot(b.x + 0.5 - v.x, b.y + 0.5 - v.y);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (!best) {
      this.wander(v, dt);
      return;
    }
    const tx = best.x + 0.5;
    const ty = best.y + 0.5;
    const d = Math.hypot(v.x - tx, v.y - ty);
    if (d > 1.05) {
      this.vMove(v, tx - ((tx - v.x) / d) * 0.8, ty - ((ty - v.y) / d) * 0.8, dt, 2.8, 100000 + best.id);
      return;
    }
    v.working = 0.2;
    v.fx = tx - v.x;
    v.fy = ty - v.y;
    if (best.out) {
      if (this.oil >= 1) {
        this.oil -= 1;
        this.relight(best, false);
      }
      return;
    }
    if (this.res.wood < 1) return;
    const amount = 22 * dt;
    this.js('repair', Math.min(amount, best.max - best.hp));
    best.hp = Math.min(best.max, best.hp + amount);
    v.prog += amount / 30;
    if (v.prog >= 1) {
      v.prog = 0;
      this.res.wood -= 1;
    }
  }

  private damageVillager(v: Villager, d: number) {
    if (v.inside || v.hp <= 0) return;
    v.hp -= d;
    v.flash = 0.15;
    this.floatText(v.x, v.y, 46, `-${Math.round(d)}`, '#ff9a9a', false);
    if (v.hp <= 0) {
      this.burst(v.x, v.y, 14, '#ff9a9a', 6, 2.5, 0.6);
      this.hooks.toast(`💀 ${v.name} a été emporté par les ombres…`, 'bad');
      this.hooks.sfx('hurt');
    }
  }

  /* ------------------------------------------------------------------ */
  /* ennemis                                                             */
  /* ------------------------------------------------------------------ */

  spawnEnemy(type: EnemyId, x: number, y: number, scaled = true): Enemy {
    const def = ENEMIES[type];
    const n = this.night;
    let hpMul = 1 + 0.16 * (n - 1) + 0.008 * (n - 1) ** 2;
    let dmgMul = 1 + 0.07 * (n - 1) + 0.003 * (n - 1) ** 2;
    const spdMul = Math.min(1.3, 1 + 0.012 * (n - 1)) * (this.event === 'blood' ? 1.15 : 1);
    if (def.boss) {
      hpMul = 1 + (n / 5 - 1) * 0.6;
      dmgMul = 1 + (n / 5 - 1) * 0.25;
    }
    if (!scaled) hpMul = 1 + 0.04 * (n - 1);
    if (this.event === 'swarm' && !def.boss) hpMul *= 0.6;
    const hp = Math.round(def.hp * hpMul);
    const e: Enemy = {
      id: this.id(), type, x, y, hp, max: hp, kx: 0, ky: 0, cd: 0.5 + Math.random() * 0.5, flash: 0, t: Math.random() * 10, fx: 1, fy: 1,
      summon: 5, dmgMul, spdMul: spdMul * (0.92 + Math.random() * 0.16), dead: false, wob: Math.random() * 6, attacking: 0,
      burrow: type === 'digger', stun: 0, immT: 0, burning: 0,
    };
    this.enemies.push(e);
    this.discover(`enemy:${type}`);
    return e;
  }

  private spawnFromGate(s: SpawnEntry) {
    const g = this.world.gates[s.gate];
    const e = this.spawnEnemy(s.type, g.x + (Math.random() - 0.5) * 1.6, g.y + (Math.random() - 0.5) * 1.6);
    // monstres d'élite : dorés, plus coriaces et plus rapides, mais riches en butin
    if (this.night >= 3 && !ENEMIES[s.type].boss && Math.random() < Math.min(0.2, 0.04 + 0.012 * this.night)) {
      e.elite = true;
      e.hp = e.max = Math.round(e.max * 2.6);
      e.spdMul *= 1.2;
      e.dmgMul *= 1.3;
    }
    this.burst(e.x, e.y, 8, '#c58bff', 5, 2, 0.5);
    if (!ENEMIES[s.type].boss && Math.hypot(g.x - this.player.x, g.y - this.player.y) < 16) this.hooks.sfx('portal');
    if (ENEMIES[s.type].boss) {
      this.shake = 0.8;
      this.hooks.sfx('boss');
      this.hooks.banner(ENEMIES[s.type].name.toUpperCase(), ENEMIES[s.type].hint, 'boss');
    }
  }

  damageEnemy(e: Enemy, d: number, o: { kx?: number; ky?: number; crit?: boolean; silent?: boolean; from?: { x: number; y: number }; beam?: boolean } = {}) {
    if (e.dead || e.burrow) return;
    const def = ENEMIES[e.type];
    if (e.type === 'shade' && !this.isLit(e.x, e.y)) {
      if (!o.silent && e.immT <= 0) {
        e.immT = 0.5;
        this.floatText(e.x, e.y, 50, 'invulnérable', '#a99ad6', false);
        this.hooks.sfx('block');
      }
      return;
    }
    let blocked = false;
    if (e.type === 'shield' && o.from && !o.beam) {
      const vx = o.from.x - e.x;
      const vy = o.from.y - e.y;
      const l = Math.hypot(vx, vy);
      if (l > 0 && (vx * e.fx + vy * e.fy) / l > 0.3) {
        d *= 0.12;
        blocked = true;
      }
    }
    const blessed = this.m('blessed');
    if (blessed && this.isLit(e.x, e.y)) d *= 1 + 0.25 * blessed;
    e.hp -= d;
    e.flash = 0.1;
    e.kx += (o.kx ?? 0) * (blocked ? 0.3 : 1);
    e.ky += (o.ky ?? 0) * (blocked ? 0.3 : 1);
    if (!o.silent) {
      if (blocked) {
        this.floatText(e.x, e.y, 54, 'bloqué', '#cfd8e3', false);
        this.hooks.sfx('block');
        for (let i = 0; i < 4; i++) this.part(e.x, e.y, 22, '#fff5c0', 4, 0.25, 4);
      } else {
        this.hooks.sfx('hit');
        this.floatText(e.x, e.y, 40 + def.radius * 30, `${Math.round(d)}`, o.crit ? '#ffd23f' : '#ffffff', !!o.crit);
        for (let i = 0; i < 3; i++) this.part(e.x, e.y, 14, def.color2, 3, 0.35, 6);
      }
    }
    if (e.hp <= 0) this.killEnemy(e);
  }

  private killEnemy(e: Enemy) {
    e.dead = true;
    this.stats.kills++;
    const def = ENEMIES[e.type];
    this.hooks.sfx('kill');
    this.burst(e.x, e.y, def.boss ? 40 : 12, def.color, def.boss ? 10 : 6, 3, 0.7);
    // combo : chaque monstre abattu dans les 3 s qui suivent le précédent fait monter la série
    this.combo = this.comboT > 0 ? this.combo + 1 : 1;
    this.comboT = 3;
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    if (this.combo >= 3) {
      const big = this.combo % 5 === 0;
      this.floatText(e.x, e.y, 90, `×${this.combo}`, big ? '#ffd23f' : '#ffb3c6', big);
      if (big) {
        const oil = 2 + Math.floor(this.combo / 5);
        this.res.oil += oil;
        this.res.crystal += 1;
        this.floatText(this.player.x, this.player.y, 110, `Série ×${this.combo} ! +${oil} huile +1 cristal`, '#ffd23f', true);
        this.hooks.sfx('achieve');
      }
    }
    if (e.elite) {
      this.res.crystal += 2;
      this.res.oil += 6;
      this.floatText(e.x, e.y, 70, '+2 cristaux +6 huile', '#ffd23f', true);
    }
    const vamp = this.m('vampire');
    if (vamp && !this.player.dead) this.player.hp = Math.min(this.playerMax, this.player.hp + 4 * vamp);
    if (e.type === 'king') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const s = this.spawnEnemy('crawler', e.x + Math.cos(a) * 0.8, e.y + Math.sin(a) * 0.8, false);
        s.kx = Math.cos(a) * 4;
        s.ky = Math.sin(a) * 4;
      }
    }
    if (def.boss) {
      this.stats.bosses++;
      this.shake = 0.7;
      const k = Math.max(1, Math.round(this.night / 5));
      this.res.wood += 15 * k;
      this.res.stone += 12 * k;
      this.res.crystal += 5 * k;
      this.res.oil += 30;
      this.cardQueue++;
      this.cardRare = true;
      this.hooks.banner('BOSS VAINCU !', `Butin : +${15 * k} bois, +${12 * k} pierre, +${5 * k} cristal, +30 huile et une bénédiction rare`, 'day');
      return;
    }
    if (Math.random() < 0.15 * this.m('shadowLoot')) {
      this.res.oil += 4;
      this.floatText(e.x, e.y, 64, '+4 huile', '#ffb52e', false);
    } else if (Math.random() < 0.07) {
      this.res.crystal += 1;
      this.floatText(e.x, e.y, 64, '+1 cristal', '#9be8ff', false);
    }
  }

  private moveEnemy(e: Enemy, dx: number, dy: number, mode: 'walk' | 'fly' | 'dig') {
    const nx = e.x + dx;
    const ny = e.y + dy;
    if (mode === 'fly') {
      e.x = nx;
      e.y = ny;
      return;
    }
    const solid = (x: number, y: number) => (mode === 'dig' ? this.solidStatic(Math.floor(x), Math.floor(y)) : this.solidTile(Math.floor(x), Math.floor(y)));
    const crossX = Math.floor(nx) !== Math.floor(e.x);
    const crossY = Math.floor(ny) !== Math.floor(e.y);
    // en passant un coin en diagonale, les deux cases voisines doivent être libres
    const corner = crossX && crossY && (solid(nx, e.y) || solid(e.x, ny));
    if (!corner && !solid(nx, ny)) {
      e.x = nx;
      e.y = ny;
    } else if (!solid(nx, e.y)) e.x = nx;
    else if (!solid(e.x, ny)) e.y = ny;
  }

  private stepToward(e: Enemy, tx: number, ty: number, spd: number, dt: number, mode: 'walk' | 'fly' | 'dig' = 'walk') {
    const dx = tx - e.x;
    const dy = ty - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 0.001) return;
    e.fx = dx / d;
    e.fy = dy / d;
    const s = Math.min(d, spd * dt);
    this.moveEnemy(e, e.fx * s, e.fy * s, mode);
  }

  private face(e: Enemy, x: number, y: number) {
    const dx = x - e.x;
    const dy = y - e.y;
    const l = Math.hypot(dx, dy) || 1;
    e.fx = dx / l;
    e.fy = dy / l;
  }

  /** cible vivante la plus proche (joueur ou survivant dehors) */
  private pickTarget(x: number, y: number, range: number): Target | null {
    let best: Target | null = null;
    let bd = range;
    const p = this.player;
    if (!p.dead && !p.inside) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bd) {
        bd = d;
        best = { x: p.x, y: p.y, v: null };
      }
    }
    for (const v of this.villagers) {
      if (v.inside || v.hp <= 0) continue;
      const d = Math.hypot(v.x - x, v.y - y);
      if (d < bd) {
        bd = d;
        best = { x: v.x, y: v.y, v };
      }
    }
    return best;
  }

  private hurtTarget(t: Target, d: number) {
    if (t.v) this.damageVillager(t.v, d);
    else this.damagePlayer(d);
  }

  private hitBuildingBy(e: Enemy, b: Building) {
    if (e.cd > 0) return;
    const def = ENEMIES[e.type];
    e.cd = def.cd;
    e.attacking = 0.2;
    const m = def.id === 'brute' || def.boss ? 2 : 1;
    this.damageBuilding(b, def.dmg * e.dmgMul * m);
    this.hooks.sfx('hit');
    this.part(b.x + 0.5, b.y + 0.5, 20, '#ffd9a0', 3, 0.3, 4, 'square');
    const th = this.m('thorns');
    if (th && (b.type === 'wall' || b.type === 'stonewall')) this.damageEnemy(e, 7 * th, { silent: true });
  }

  private hitLighthouseBy(e: Enemy) {
    if (e.cd > 0) return;
    const def = ENEMIES[e.type];
    e.cd = def.cd;
    e.attacking = 0.2;
    this.damageLighthouse(def.dmg * e.dmgMul * (def.boss ? 1.5 : 1));
  }

  private explode(e: Enemy) {
    const def = ENEMIES[e.type];
    e.dead = true;
    this.hooks.sfx('boom');
    this.shake = Math.max(this.shake, 0.55);
    this.burst(e.x, e.y, 30, '#ff8a3d', 12, 4, 0.7);
    this.burst(e.x, e.y, 16, '#ffd23f', 8, 3, 0.5);
    this.parts.push({ x: e.x, y: e.y, z: 6, vx: 0, vy: 0, vz: 0, life: 0.35, max: 0.35, color: '#ffb347', size: 90, grav: 0, shape: 'ring' });
    const dmg = def.dmg * e.dmgMul;
    for (const b of [...this.buildings.values()]) {
      const d = Math.hypot(b.x + 0.5 - e.x, b.y + 0.5 - e.y);
      if (d < 2.4) this.damageBuilding(b, dmg * (1 - d / 3.2));
    }
    if (Math.hypot(C - e.x, C - e.y) < 3.2) this.damageLighthouse(dmg * 0.8);
    const t = this.pickTarget(e.x, e.y, 2);
    if (t) this.hurtTarget(t, dmg * 0.4);
  }

  private fireSpit(e: Enemy, tx: number, ty: number) {
    const def = ENEMIES[e.type];
    const dx = tx - e.x;
    const dy = ty - e.y;
    const d = Math.hypot(dx, dy) || 1;
    e.cd = def.cd;
    e.attacking = 0.25;
    this.face(e, tx, ty);
    this.projs.push({ kind: 'spit', x: e.x, y: e.y, tx, ty, dx: dx / d, dy: dy / d, speed: 6.5, dmg: def.dmg * e.dmgMul, life: 3, target: null });
    this.hooks.sfx('spit');
  }

  private updateEnemies(dt: number) {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.dead) this.updateEnemy(e, dt);
    }
    const es = this.enemies;
    for (let i = 0; i < es.length; i++) {
      const a = es[i];
      if (a.dead || a.burrow) continue;
      const da = ENEMIES[a.type];
      for (let j = i + 1; j < es.length; j++) {
        const b = es[j];
        if (b.dead || b.burrow) continue;
        const dx = b.x - a.x;
        if (dx > 1.8 || dx < -1.8) continue;
        const dy = b.y - a.y;
        const db = ENEMIES[b.type];
        if (!!da.flying !== !!db.flying) continue;
        const min = (da.radius + db.radius) * 0.85;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 < 1e-6) continue;
        const d = Math.sqrt(d2);
        const push = (min - d) * 0.5;
        const ux = dx / d;
        const uy = dy / d;
        const mode = da.flying ? 'fly' : 'walk';
        const wa = da.boss ? 0.1 : 1;
        const wb = db.boss ? 0.1 : 1;
        this.moveEnemy(a, -ux * push * wa, -uy * push * wa, mode);
        this.moveEnemy(b, ux * push * wb, uy * push * wb, mode);
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);
  }

  private updateEnemy(e: Enemy, dt: number) {
    const def = ENEMIES[e.type];
    const flying = !!def.flying;
    e.t += dt;
    e.flash -= dt;
    e.cd -= dt;
    e.attacking -= dt;
    e.immT -= dt;
    e.burning -= dt;
    if (e.stun > 0) {
      e.stun -= dt;
      return;
    }
    if (Math.abs(e.kx) + Math.abs(e.ky) > 0.05) {
      this.moveEnemy(e, e.kx * dt, e.ky * dt, flying ? 'fly' : 'walk');
      const f = Math.pow(0.002, dt);
      e.kx *= f;
      e.ky *= f;
    }

    let spd = def.speed * e.spdMul * (this.isLit(e.x, e.y) && !e.burrow ? 0.7 : 1);
    const tx = Math.floor(e.x);
    const ty = Math.floor(e.y);
    if (!flying) {
      const under = this.buildings.get(ti(tx, ty));
      if (under && under.type === 'spikes') {
        if (e.burrow) {
          // les pointes délogent les fouisseurs
          e.burrow = false;
          e.stun = 1.2;
          this.burst(e.x, e.y, 12, '#a0703f', 6, 3, 0.6);
          this.floatText(e.x, e.y, 50, 'délogé !', '#ffd23f', true);
          this.damageEnemy(e, 25, { silent: true });
          return;
        }
        spd *= under.lvl >= 2 ? 0.4 : 0.55;
        this.damageEnemy(e, 20 * (1 + 0.6 * (under.lvl - 1)) * (1 + this.m('poisonSpikes')) * dt, { silent: true });
        under.hp -= 6 * dt;
        under.flash = 0.05;
        if (under.hp <= 0) this.damageBuilding(under, 1);
        if (Math.random() < 0.1) this.part(e.x, e.y, 6, '#ff8a8a', 2, 0.3, 4);
        if (e.dead) return;
      }
    }

    const dLh = Math.hypot(e.x - C, e.y - C);
    const lhReach = 1.5 + def.radius * 0.7;

    // ---- papillon : éteint les torches puis boit l'huile du phare
    if (def.id === 'moth') {
      let tgt: Building | null = null;
      let bd = 16;
      for (const b of this.buildings.values()) {
        if (b.type !== 'torch' || b.out || b.lvl >= MAX_LVL) continue;
        const d = Math.hypot(b.x + 0.5 - e.x, b.y + 0.5 - e.y);
        if (d < bd) {
          bd = d;
          tgt = b;
        }
      }
      if (tgt) {
        if (bd < 0.5) {
          tgt.out = true;
          this.flowDirty = true;
          this.burst(tgt.x + 0.5, tgt.y + 0.5, 10, '#6b6b7a', 4, 3, 0.8);
          this.hooks.sfx('remove');
          this.floatText(tgt.x + 0.5, tgt.y + 0.5, 50, 'torche éteinte !', '#ffb347', false);
        } else {
          const a = Math.atan2(tgt.y + 0.5 - e.y, tgt.x + 0.5 - e.x) + Math.sin(e.t * 4 + e.wob) * 0.4;
          e.fx = Math.cos(a);
          e.fy = Math.sin(a);
          e.x += e.fx * spd * dt;
          e.y += e.fy * spd * dt;
        }
      } else if (dLh < 1.4) {
        this.oil = Math.max(0, this.oil - 3 * dt);
        if (e.cd <= 0) {
          e.cd = 1;
          e.attacking = 0.2;
          this.floatText(C, C, 120, '-huile', '#ffb52e', false);
        }
      } else {
        const a = Math.atan2(C - e.y, C - e.x) + Math.sin(e.t * 4 + e.wob) * 0.5;
        e.fx = Math.cos(a);
        e.fy = Math.sin(a);
        e.x += e.fx * spd * dt;
        e.y += e.fy * spd * dt;
      }
      return;
    }

    // ---- fouisseur enterré : file sous les murs
    if (e.burrow) {
      if (dLh < 2.6) {
        e.burrow = false;
        e.stun = 0.6;
        this.burst(e.x, e.y, 12, '#a0703f', 6, 3, 0.6);
        this.hooks.sfx('boom');
        return;
      }
      const next = this.flowNext(this.flowDig, tx, ty);
      if (next < 0) this.stepToward(e, C, C, spd, dt, 'dig');
      else this.stepToward(e, (next % MAP) + 0.5, ((next / MAP) | 0) + 0.5, spd, dt, 'dig');
      if (Math.random() < dt * 6) this.part(e.x, e.y, 2, '#a0703f', 2, 0.4, 6, 'square');
      return;
    }

    // ---- cracheur
    if (def.id === 'spitter') {
      const range = def.range ?? 4.5;
      let tgt: { x: number; y: number } | null = null;
      if (dLh < range) tgt = { x: C, y: C };
      else {
        const t = this.pickTarget(e.x, e.y, range - 1);
        if (t) tgt = t;
        else {
          let bd = range;
          for (const b of this.buildings.values()) {
            if (!BUILD_BY_ID[b.type].blocks) continue;
            const d = Math.hypot(b.x + 0.5 - e.x, b.y + 0.5 - e.y);
            if (d < bd) {
              bd = d;
              tgt = { x: b.x + 0.5, y: b.y + 0.5 };
            }
          }
        }
      }
      if (tgt) {
        this.face(e, tgt.x, tgt.y);
        if (e.cd <= 0) this.fireSpit(e, tgt.x, tgt.y);
        return;
      }
      this.followFlow(e, spd, dt, false);
      return;
    }

    // ---- bombardier
    if (def.id === 'bomber') {
      const t = this.pickTarget(e.x, e.y, 2.4);
      if (dLh < 2.1 || (t && Math.hypot(t.x - e.x, t.y - e.y) < 0.95)) {
        this.explode(e);
        return;
      }
      if (t) {
        this.stepToward(e, t.x, t.y, spd, dt);
        return;
      }
      if (this.followFlow(e, spd, dt, true)) this.explode(e);
      return;
    }

    // ---- corps à corps (gluant, ombre, brute, bouclier, faux arbre, fouisseur sorti, boss)
    if (def.id === 'ogre') {
      e.summon -= dt;
      if (e.summon <= 0) {
        e.summon = 8;
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * Math.PI * 2;
          this.spawnEnemy('crawler', e.x + Math.cos(a) * 1.2, e.y + Math.sin(a) * 1.2, false);
        }
        this.hooks.sfx('boss');
        this.burst(e.x, e.y, 14, '#ff7a3d', 8, 3, 0.6);
      }
    }
    const aggro = def.boss ? 1.6 : def.id === 'mimic' ? 9 : 2.4;
    const t = this.pickTarget(e.x, e.y, aggro);
    if (t) {
      const d = Math.hypot(t.x - e.x, t.y - e.y);
      if (d <= def.radius + 0.55) {
        this.face(e, t.x, t.y);
        if (e.cd <= 0) {
          e.cd = def.cd;
          e.attacking = 0.2;
          this.hurtTarget(t, def.dmg * e.dmgMul);
        }
      } else this.stepToward(e, t.x, t.y, spd, dt);
      return;
    }
    if (dLh <= lhReach) {
      this.face(e, C, C);
      this.hitLighthouseBy(e);
      return;
    }
    this.followFlow(e, spd, dt, false);
  }

  private followFlow(e: Enemy, spd: number, dt: number, noHit: boolean): boolean {
    const def = ENEMIES[e.type];
    const next = this.flowNext(this.flow, Math.floor(e.x), Math.floor(e.y));
    if (next < 0) {
      this.stepToward(e, C, C, spd, dt);
      return false;
    }
    const nx = (next % MAP) + 0.5;
    const ny = ((next / MAP) | 0) + 0.5;
    const b = this.buildings.get(next);
    if (b && BUILD_BY_ID[b.type].blocks && Math.hypot(e.x - nx, e.y - ny) < 1.15 + def.radius * 0.6) {
      this.face(e, nx, ny);
      if (!noHit) this.hitBuildingBy(e, b);
      return true;
    }
    this.stepToward(e, nx, ny, spd, dt);
    return false;
  }

  /* ------------------------------------------------------------------ */
  /* projectiles                                                         */
  /* ------------------------------------------------------------------ */

  private updateProjs(dt: number) {
    for (const p of this.projs) {
      p.life -= dt;
      if (p.kind === 'arrow' && p.src === 'player') {
        p.x += p.dx * p.speed * dt;
        p.y += p.dy * p.speed * dt;
        if (this.solidStatic(Math.floor(p.x), Math.floor(p.y))) p.life = 0;
        for (const e of this.enemies) {
          if (p.life <= 0) break;
          if (e.dead || e.burrow) continue;
          if (Math.hypot(e.x - p.x, e.y - p.y) > ENEMIES[e.type].radius + 0.25) continue;
          this.damageEnemy(e, p.dmg, { kx: p.dx * 2, ky: p.dy * 2, from: { x: p.x - p.dx * 2, y: p.y - p.dy * 2 } });
          p.life = 0;
        }
      } else if (p.kind === 'arrow') {
        if (p.target && !p.target.dead) {
          p.tx = p.target.x;
          p.ty = p.target.y;
        }
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.35) {
          if (p.target && !p.target.dead) {
            if (p.src === 'archer' && p.target.hp <= p.dmg) this.js('archer', 1);
            this.damageEnemy(p.target, p.dmg, { kx: (dx / (d || 1)) * 1.2, ky: (dy / (d || 1)) * 1.2, from: { x: p.x - p.dx * 2, y: p.y - p.dy * 2 } });
          }
          p.life = 0;
        } else {
          p.dx = dx / d;
          p.dy = dy / d;
          const s = Math.min(d, p.speed * dt);
          p.x += p.dx * s;
          p.y += p.dy * s;
        }
      } else {
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 0.2) {
          this.spitImpact(p);
          p.life = 0;
        } else {
          const s = Math.min(d, p.speed * dt);
          p.x += (dx / d) * s;
          p.y += (dy / d) * s;
        }
      }
    }
    this.projs = this.projs.filter((p) => p.life > 0);
  }

  private spitImpact(p: Proj) {
    this.burst(p.tx, p.ty, 7, '#9be85a', 4, 2, 0.4);
    const b = this.buildings.get(ti(Math.floor(p.tx), Math.floor(p.ty)));
    if (b && BUILD_BY_ID[b.type].blocks) this.damageBuilding(b, p.dmg);
    if (Math.hypot(p.tx - C, p.ty - C) < 1.6) this.damageLighthouse(p.dmg);
    const t = this.pickTarget(p.tx, p.ty, 0.8);
    if (t) this.hurtTarget(t, p.dmg);
  }

  /* ------------------------------------------------------------------ */
  /* effets visuels                                                      */
  /* ------------------------------------------------------------------ */

  part(x: number, y: number, z: number, color: string, speed: number, life: number, grav: number, shape: 'circle' | 'square' = 'circle') {
    const a = Math.random() * Math.PI * 2;
    const s = Math.random() * speed;
    this.parts.push({
      x, y, z, vx: Math.cos(a) * s * 0.5, vy: Math.sin(a) * s * 0.5, vz: 30 + Math.random() * 60,
      life: life * (0.6 + Math.random() * 0.6), max: life, color, size: 3 + Math.random() * 3, grav: grav * 60, shape,
    });
  }

  burst(x: number, y: number, n: number, color: string, speed: number, size: number, life: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = Math.random() * speed;
      this.parts.push({
        x, y, z: 8 + Math.random() * 10, vx: Math.cos(a) * s * 0.5, vy: Math.sin(a) * s * 0.5, vz: 40 + Math.random() * 120,
        life: life * (0.6 + Math.random() * 0.6), max: life, color, size: size + Math.random() * size, grav: 260, shape: 'circle',
      });
    }
  }

  floatText(x: number, y: number, z: number, text: string, color: string, big: boolean) {
    this.texts.push({ x, y, z, text, color, life: 1, big });
  }

  /* ------------------------------------------------------------------ */
  /* sauvegarde                                                          */
  /* ------------------------------------------------------------------ */

  serialize() {
    let ex = '';
    for (let i = 0; i < this.explored.length; i++) ex += this.explored[i] ? '1' : '0';
    return {
      v: 2,
      seed: this.seed,
      clock: this.clock,
      night: this.night,
      nightT: this.nightT,
      event: this.event,
      res: this.res,
      mods: this.mods,
      oil: this.oil,
      lhHp: this.lhHp,
      cardQueue: this.cardQueue,
      cardRare: this.cardRare,
      player: { x: this.player.x, y: this.player.y, hp: this.player.hp },
      nodes: this.nodes.map((n) => (n.alive ? (n.mimic ? 2 : 1) : 0)),
      pois: this.pois,
      explored: ex,
      buildings: [...this.buildings.values()].map((b) => ({ t: b.type, x: b.x, y: b.y, hp: b.hp, out: b.out, l: b.lvl })),
      villagers: this.villagers.map((v) => ({ n: v.name, x: v.x, y: v.y, hp: v.hp, job: v.job, c: v.carry, ck: v.carryKind })),
      enemies: this.enemies.filter((e) => !e.dead).map((e) => ({ t: e.type, x: e.x, y: e.y, hp: e.hp, max: e.max, dm: e.dmgMul, sm: e.spdMul, b: e.burrow, el: e.elite })),
      queue: this.queue,
      gates: this.gates,
      stats: this.stats,
      js: this.jobStats,
      savedAt: Date.now(),
    };
  }

  private restore(s: any) {
    this.clock = s.clock ?? 0;
    this.night = s.night ?? 1;
    this.nightT = s.nightT ?? 0;
    this.event = s.event ?? 'none';
    Object.assign(this.res, s.res);
    Object.assign(this.mods, s.mods);
    this.oil = s.oil ?? this.oilMax;
    this.lhHp = s.lhHp ?? this.lhMax;
    this.cardQueue = s.cardQueue ?? 0;
    this.cardRare = !!s.cardRare;
    if (s.player) {
      this.player.x = s.player.x;
      this.player.y = s.player.y;
      this.player.hp = Math.max(20, s.player.hp);
    }
    if (Array.isArray(s.nodes) && s.nodes.length === this.nodes.length) {
      s.nodes.forEach((v: number, i: number) => {
        this.nodes[i].alive = v > 0;
        this.nodes[i].mimic = v === 2;
      });
    }
    if (Array.isArray(s.pois)) this.pois = s.pois;
    if (typeof s.explored === 'string' && s.explored.length === this.explored.length) {
      for (let i = 0; i < this.explored.length; i++) this.explored[i] = s.explored[i] === '1' ? 1 : 0;
      this.revealed = [];
    }
    for (const b of s.buildings ?? []) {
      const def = BUILD_BY_ID[b.t as BuildId];
      if (!def) continue;
      const lvl = Math.min(MAX_LVL, Math.max(1, b.l ?? 1));
      this.buildings.set(ti(b.x, b.y), { id: this.id(), type: b.t, x: b.x, y: b.y, hp: b.hp, max: buildingMax(b.t, lvl), cd: 0, flash: 0, age: 1, aim: 0, out: !!b.out, lvl });
    }
    for (const v of s.villagers ?? []) {
      const nv = this.addVillager(v.x, v.y, v.job);
      nv.name = v.n;
      nv.hp = v.hp;
      nv.carry = v.c ?? 0;
      nv.carryKind = v.ck ?? 'wood';
    }
    this.refreshNodes();
    for (const e of s.enemies ?? []) {
      const en = this.spawnEnemy(e.t, e.x, e.y);
      en.hp = e.hp;
      en.max = e.max;
      en.dmgMul = e.dm;
      en.spdMul = e.sm;
      en.burrow = !!e.b;
      en.elite = !!e.el;
    }
    this.queue = s.queue ?? [];
    this.gates = s.gates ?? [];
    Object.assign(this.stats, s.stats);
    if (s.js && typeof s.js === 'object') this.jobStats = { ...s.js };
  }
}
