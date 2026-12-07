// Succès (débloqués pour toujours, toutes parties confondues) et classement local des meilleures parties.
import { CARD_BY_ID, JOBS, MAP } from './config';
import { Game } from './game';

/* ------------------------------------------------------------------ */
/* score                                                               */
/* ------------------------------------------------------------------ */

/** score d'une partie : survivre compte le plus, le reste départage */
export function scoreOf(g: Game): number {
  const s = g.stats;
  return s.nights * 1000 + s.kills * 10 + s.rescued * 150 + s.bosses * 500 + s.built * 5;
}

/* ------------------------------------------------------------------ */
/* succès                                                              */
/* ------------------------------------------------------------------ */

/** suivi pendant la partie de ce que les stats ne gardent pas */
interface Ctx {
  hitThisNight: boolean;
  perfectNights: number;
  bloodSurvived: boolean;
  fullTankDusk: boolean;
}

export interface Achievement {
  id: string;
  icon: string;
  name: string;
  desc: string;
  /** caché tant qu'il n'est pas débloqué */
  secret?: boolean;
  check: (g: Game, c: Ctx) => boolean;
}

const villagersSettled = (g: Game) => g.villagers.filter((v) => v.job !== 'follow').length;
const exploredRatio = (g: Game) => {
  let land = 0;
  let seen = 0;
  for (let i = 0; i < MAP * MAP; i++) {
    if (g.world.land[i] === 0) continue;
    land++;
    if (g.explored[i]) seen++;
  }
  return land ? seen / land : 0;
};
const cardsTaken = (g: Game) => Object.entries(g.mods).reduce((a, [id, n]) => a + (CARD_BY_ID[id] ? n : 0), 0);

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'night1', icon: '🌙', name: 'Première nuit', desc: 'Survivre à ta première nuit.', check: (g) => g.stats.nights >= 1 },
  { id: 'night5', icon: '🏮', name: 'Gardien confirmé', desc: 'Survivre à 5 nuits dans une partie.', check: (g) => g.stats.nights >= 5 },
  { id: 'night10', icon: '🗼', name: 'Phare indestructible', desc: 'Survivre à 10 nuits dans une partie.', check: (g) => g.stats.nights >= 10 },
  { id: 'night20', icon: '👑', name: 'Légende de l\'île', desc: 'Survivre à 20 nuits dans une partie.', check: (g) => g.stats.nights >= 20 },
  { id: 'kills100', icon: '⚔️', name: 'Chasseur d\'ombres', desc: 'Vaincre 100 monstres dans une partie.', check: (g) => g.stats.kills >= 100 },
  { id: 'kills500', icon: '💀', name: 'Fléau des ténèbres', desc: 'Vaincre 500 monstres dans une partie.', check: (g) => g.stats.kills >= 500 },
  { id: 'boss', icon: '🐉', name: 'Tueur de géants', desc: 'Vaincre un boss.', check: (g) => g.stats.bosses >= 1 },
  { id: 'boss3', icon: '🏆', name: 'Briseur de rois', desc: 'Vaincre 3 boss dans une partie.', check: (g) => g.stats.bosses >= 3 },
  { id: 'rescue', icon: '🧑', name: 'Main tendue', desc: 'Sauver ton premier survivant.', check: (g) => g.stats.rescued >= 1 },
  { id: 'village', icon: '🏘️', name: 'Un vrai village', desc: 'Avoir 6 survivants en même temps.', check: (g) => villagersSettled(g) >= 6 },
  { id: 'jobs', icon: '🧰', name: 'Plein emploi', desc: 'Avoir au moins un survivant à chaque métier.', check: (g) => JOBS.every((j) => g.villagers.some((v) => v.job === j.id)) },
  { id: 'builder', icon: '🧱', name: 'Bâtisseur', desc: 'Construire ou améliorer 40 fois dans une partie.', check: (g) => g.stats.built >= 40 },
  { id: 'lvl3', icon: '⭐', name: 'Chef-d\'œuvre', desc: 'Amener un bâtiment au niveau 3.', check: (g) => [...g.buildings.values()].some((b) => b.lvl >= 3) },
  { id: 'perfect', icon: '🛡️', name: 'Nuit parfaite', desc: 'Finir une nuit sans que le phare soit touché (dès la nuit 3).', check: (_g, c) => c.perfectNights >= 1 },
  { id: 'perfect3', icon: '💎', name: 'Forteresse', desc: 'Réussir 3 nuits parfaites dans une partie.', check: (_g, c) => c.perfectNights >= 3 },
  { id: 'fulltank', icon: '🛢️', name: 'Plein à ras bord', desc: 'Commencer une nuit avec le réservoir plein (dès la nuit 3).', check: (_g, c) => c.fullTankDusk },
  { id: 'explorer', icon: '🧭', name: 'Cartographe', desc: 'Explorer 90 % de l\'île.', check: (g) => exploredRatio(g) >= 0.9 },
  { id: 'cards10', icon: '✨', name: 'Béni des dieux', desc: 'Accumuler 10 bénédictions dans une partie.', check: (g) => cardsTaken(g) >= 10 },
  { id: 'epic', icon: '🌟', name: 'Miracle', desc: 'Obtenir une bénédiction épique.', check: (g) => Object.keys(g.mods).some((id) => g.mods[id] > 0 && CARD_BY_ID[id]?.rarity === 'epic') },
  { id: 'rich', icon: '💰', name: 'Trésorier', desc: 'Avoir 150 bois et 150 pierres en même temps.', check: (g) => g.res.wood >= 150 && g.res.stone >= 150 },
  { id: 'blood', icon: '🩸', name: 'Lune de sang', desc: 'Survivre à une nuit de lune de sang.', secret: true, check: (_g, c) => c.bloodSurvived },
  { id: 'score', icon: '🎖️', name: 'Dix mille', desc: 'Atteindre 10 000 points dans une partie.', check: (g) => scoreOf(g) >= 10000 },
];

const ACH_KEY = 'derniere-lueur:achievements:v1';

export function loadUnlocked(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(ACH_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** vérifie les succès pendant une partie et prévient quand un nouveau tombe */
export class AchievementTracker {
  unlocked = loadUnlocked();
  private game: Game | null = null;
  private ctx: Ctx = { hitThisNight: false, perfectNights: 0, bloodSurvived: false, fullTankDusk: false };
  private prevLh = 0;
  private prevNights = 0;
  private prevPhase = '';
  private t = 0;

  constructor(private onUnlock: (a: Achievement) => void) {}

  get count() {
    return ACHIEVEMENTS.filter((a) => this.unlocked[a.id]).length;
  }

  private reset(g: Game) {
    this.game = g;
    this.ctx = { hitThisNight: false, perfectNights: 0, bloodSurvived: false, fullTankDusk: false };
    this.prevLh = g.lhHp;
    this.prevNights = g.stats.nights;
    this.prevPhase = g.phase;
  }

  update(g: Game, dt: number) {
    if (g !== this.game) this.reset(g);
    const c = this.ctx;
    const night = g.phase === 'night' || g.phase === 'dusk';
    if (night && g.lhHp < this.prevLh - 0.01) c.hitThisNight = true;
    this.prevLh = g.lhHp;
    if (g.phase === 'dusk' && this.prevPhase !== 'dusk') {
      c.hitThisNight = false;
      if (g.night >= 3 && g.oil >= g.oilMax - 0.5) c.fullTankDusk = true;
    }
    this.prevPhase = g.phase;
    if (g.stats.nights > this.prevNights) {
      // une nuit vient de se terminer
      if (!c.hitThisNight && g.stats.nights >= 3) c.perfectNights++;
      if (g.event === 'blood') c.bloodSurvived = true;
      c.hitThisNight = false;
      this.prevNights = g.stats.nights;
    }
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    for (const a of ACHIEVEMENTS) {
      if (this.unlocked[a.id] || !a.check(g, c)) continue;
      this.unlocked[a.id] = Date.now();
      try {
        localStorage.setItem(ACH_KEY, JSON.stringify(this.unlocked));
      } catch {
        /* ignore */
      }
      this.onUnlock(a);
    }
  }

  resetAll() {
    this.unlocked = {};
    localStorage.removeItem(ACH_KEY);
  }
}

/* ------------------------------------------------------------------ */
/* classement local                                                    */
/* ------------------------------------------------------------------ */

export interface ScoreEntry {
  id: number;
  name: string;
  score: number;
  nights: number;
  kills: number;
  rescued: number;
  bosses: number;
  time: number;
  date: number;
}

const SCORES_KEY = 'derniere-lueur:scores:v1';
const NAME_KEY = 'derniere-lueur:name';
export const TOP = 10;

export function loadScores(): ScoreEntry[] {
  try {
    const list = JSON.parse(localStorage.getItem(SCORES_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeScores(list: ScoreEntry[]) {
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function playerName(): string {
  return localStorage.getItem(NAME_KEY) || 'Gardien';
}

/** enregistre la partie ; rend son rang (1 = meilleur) ou 0 si elle n'entre pas dans le top */
export function submitScore(g: Game): { entry: ScoreEntry; rank: number } {
  const s = g.stats;
  const entry: ScoreEntry = {
    id: Date.now(),
    name: playerName(),
    score: scoreOf(g),
    nights: s.nights,
    kills: s.kills,
    rescued: s.rescued,
    bosses: s.bosses,
    time: Math.round(s.time),
    date: Date.now(),
  };
  const list = [...loadScores(), entry].sort((a, b) => b.score - a.score || a.date - b.date).slice(0, TOP);
  writeScores(list);
  const rank = list.findIndex((e) => e.id === entry.id) + 1;
  return { entry, rank };
}

export function renameScore(id: number, name: string) {
  const clean = name.replace(/[<>&"]/g, '').trim().slice(0, 16) || 'Gardien';
  localStorage.setItem(NAME_KEY, clean);
  const list = loadScores();
  const e = list.find((x) => x.id === id);
  if (e) {
    e.name = clean;
    writeScores(list);
  }
}
