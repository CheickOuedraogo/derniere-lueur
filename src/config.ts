// Données de jeu : tout l'équilibrage est ici.

export const MAP = 56;
export const TW = 64; // largeur d'une tuile iso (px)
export const TH = 32; // hauteur d'une tuile iso (px)
export const C = MAP / 2; // centre de l'île (position du phare)
export const DOOR = { x: C + 1.35, y: C + 1.35 }; // porte du phare (face caméra)

export type ResKey = 'wood' | 'stone' | 'crystal' | 'oil';
export type Cost = Partial<Record<ResKey, number>>;
export const RES_KEYS: ResKey[] = ['wood', 'stone', 'crystal', 'oil'];

export const RES_INFO: Record<ResKey, { name: string; color: string }> = {
  wood: { name: 'bois', color: '#e0a060' },
  stone: { name: 'pierre', color: '#b9c3cf' },
  crystal: { name: 'cristal', color: '#5fe0ff' },
  oil: { name: 'huile', color: '#ffb52e' },
};

// Durées (secondes) d'un cycle jour / nuit
export const TIMES = { day: 100, dusk: 18, night: 80, dawn: 6 };
export const CYCLE = TIMES.day + TIMES.dusk + TIMES.night + TIMES.dawn;

/* ------------------------------------------------------------------ */
/* lumière                                                             */
/* ------------------------------------------------------------------ */
export const LIGHT = {
  hp: 300,
  oilMax: 100,
  oilStart: 100,
  minLight: 2.4, // rayon quand le réservoir est vide
  maxLight: 8, // rayon quand il est plein
  burnNight: 0.5, // huile / s
  burnDusk: 0.25,
  beamLen: 11,
  beamHalf: 0.17, // demi-angle (rad)
  beamDps: 34,
  beamManBurn: 0.15, // surcoût quand tu tiens le faisceau
  focusBurn: 0.55, // surcoût en focalisant (clic)
  torchLight: 4.2,
};

/* ------------------------------------------------------------------ */
/* ressources à récolter                                               */
/* ------------------------------------------------------------------ */
export type NodeKind = 'tree' | 'rock' | 'ore' | 'oil';
export const NODE_INFO: Record<NodeKind, { res: ResKey; amount: number; time: number; name: string }> = {
  tree: { res: 'wood', amount: 5, time: 1.3, name: 'arbre' },
  rock: { res: 'stone', amount: 5, time: 1.8, name: 'rocher' },
  ore: { res: 'crystal', amount: 3, time: 2.4, name: 'cristaux' },
  oil: { res: 'oil', amount: 18, time: 2.0, name: 'nappe d\'huile' },
};

/* ------------------------------------------------------------------ */
/* bâtiments                                                           */
/* ------------------------------------------------------------------ */
export type BuildId = 'wall' | 'torch' | 'spikes' | 'turret' | 'stonewall';

export interface BuildingDef {
  id: BuildId;
  name: string;
  desc: string;
  cost: Cost;
  hp: number;
  unlock: number;
  blocks: boolean;
  key: string;
  up: string; // effet des améliorations
}

export const BUILDINGS: BuildingDef[] = [
  { id: 'wall', up: 'Niv. 2-3 : +70 % de solidité par niveau.', name: 'Mur', key: '1', desc: 'Bloque le passage.', cost: { wood: 4 }, hp: 110, unlock: 1, blocks: true },
  { id: 'torch', up: 'Niv. 2 : éclaire plus loin et brûle les monstres proches. Niv. 3 : les papillons ne l\'éteignent plus.', name: 'Torche', key: '2', desc: 'Éclaire, ralentit, rend les ombres vulnérables.', cost: { wood: 3 }, hp: 40, unlock: 1, blocks: true },
  { id: 'spikes', up: 'Niv. 2-3 : +60 % de dégâts, ralentit davantage.', name: 'Pointes', key: '3', desc: 'Piège au sol. Fait surgir les fouisseurs.', cost: { wood: 3, stone: 3 }, hp: 70, unlock: 2, blocks: false },
  { id: 'turret', up: 'Niv. 2-3 : +50 % de dégâts et +1 de portée. Niv. 3 : tire sur deux cibles.', name: 'Tourelle', key: '4', desc: 'Tire sur les monstres, même volants. Les ombres seulement si elles sont éclairées.', cost: { stone: 8, crystal: 3 }, hp: 90, unlock: 3, blocks: true },
  { id: 'stonewall', up: 'Niv. 2-3 : +70 % de solidité par niveau.', name: 'Rempart', key: '5', desc: 'Mur de pierre très solide.', cost: { stone: 5 }, hp: 320, unlock: 4, blocks: true },
];
export const BUILD_BY_ID = Object.fromEntries(BUILDINGS.map((b) => [b.id, b])) as Record<BuildId, BuildingDef>;

/* ------------------------------------------------------------------ */
/* monstres                                                            */
/* ------------------------------------------------------------------ */
export type EnemyId = 'crawler' | 'spitter' | 'shade' | 'moth' | 'digger' | 'bomber' | 'brute' | 'shield' | 'mimic' | 'king' | 'ogre';

export interface EnemyDef {
  id: EnemyId;
  name: string;
  hint: string; // affiché quand il apparaît pour la première fois
  hp: number;
  speed: number;
  dmg: number;
  radius: number;
  cd: number;
  unlock: number;
  weight: number;
  cost: number;
  flying?: boolean;
  boss?: boolean;
  range?: number;
  color: string;
  color2: string;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  crawler: { id: 'crawler', name: 'Gluant', hint: 'Fonce sur le phare.', hp: 28, speed: 1.7, dmg: 7, radius: 0.32, cd: 0.9, unlock: 1, weight: 10, cost: 1, color: '#b673ff', color2: '#d9b0ff' },
  spitter: { id: 'spitter', name: 'Cracheur', hint: 'Tire de loin sur tes murs. Va le chercher !', hp: 20, speed: 1.25, dmg: 9, radius: 0.32, cd: 1.9, unlock: 2, weight: 4, cost: 2.2, range: 4.8, color: '#ff9f43', color2: '#ffd08a' },
  shade: { id: 'shade', name: 'Ombre', hint: 'Invulnérable dans le noir : attire-la dans la lumière !', hp: 36, speed: 1.9, dmg: 8, radius: 0.34, cd: 0.9, unlock: 3, weight: 5, cost: 2, color: '#3a2d63', color2: '#6b5aa8' },
  moth: { id: 'moth', name: 'Papillon de nuit', hint: 'Éteint tes torches et boit l\'huile du phare.', hp: 11, speed: 2.6, dmg: 2, radius: 0.28, cd: 0.6, unlock: 4, weight: 3, cost: 1.4, flying: true, color: '#e8d27a', color2: '#fff1b8' },
  digger: { id: 'digger', name: 'Fouisseur', hint: 'Passe sous les murs. Les pointes le font surgir.', hp: 45, speed: 1.6, dmg: 11, radius: 0.36, cd: 1, unlock: 6, weight: 3, cost: 2.6, color: '#a0703f', color2: '#d9a76b' },
  bomber: { id: 'bomber', name: 'Bombardier', hint: 'Explose contre tes murs.', hp: 24, speed: 2.3, dmg: 70, radius: 0.34, cd: 1, unlock: 6, weight: 2.5, cost: 3, color: '#ff5470', color2: '#ff9aa9' },
  brute: { id: 'brute', name: 'Brute', hint: 'Très résistante, défonce les murs.', hp: 150, speed: 1.0, dmg: 22, radius: 0.5, cd: 1.1, unlock: 7, weight: 2, cost: 7, color: '#2ec4b6', color2: '#7ef0e3' },
  shield: { id: 'shield', name: 'Porte-bouclier', hint: 'Bloque les coups de face : contourne-le ou brûle-le au faisceau.', hp: 90, speed: 1.15, dmg: 12, radius: 0.4, cd: 1, unlock: 8, weight: 3, cost: 4, color: '#7d8aa8', color2: '#b9c3d9' },
  mimic: { id: 'mimic', name: 'Faux arbre', hint: '', hp: 70, speed: 2.1, dmg: 10, radius: 0.42, cd: 0.9, unlock: 99, weight: 0, cost: 0, color: '#4fae4a', color2: '#9be07a' },
  king: { id: 'king', name: 'Roi Gluant', hint: 'Se divise à sa mort.', hp: 700, speed: 0.85, dmg: 35, radius: 0.95, cd: 1.2, unlock: 99, weight: 0, cost: 0, boss: true, color: '#9b4dff', color2: '#cfa6ff' },
  ogre: { id: 'ogre', name: 'Ogre des ombres', hint: 'Invoque des renforts.', hp: 1000, speed: 0.8, dmg: 45, radius: 1.0, cd: 1.3, unlock: 99, weight: 0, cost: 0, boss: true, color: '#ff7a3d', color2: '#ffb88a' },
};

/* ------------------------------------------------------------------ */
/* cartes (bénédictions choisies à l'aube)                             */
/* ------------------------------------------------------------------ */
export type Rarity = 'common' | 'rare' | 'epic';
export interface CardDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  rarity: Rarity;
  max: number;
  tag: 'Lumière' | 'Combat' | 'Défense' | 'Survie';
}

export const CARDS: CardDef[] = [
  { id: 'beamWide', name: 'Faisceau large', icon: '🔦', desc: 'Le faisceau du phare est 50 % plus large.', rarity: 'common', max: 3, tag: 'Lumière' },
  { id: 'beamHot', name: 'Faisceau brûlant', icon: '☀️', desc: 'Le faisceau inflige +50 % de dégâts.', rarity: 'common', max: 4, tag: 'Lumière' },
  { id: 'keeperPlus', name: 'Œil du phare', icon: '👁️', desc: 'Quand tu n\'es pas dans le phare, le faisceau vise seul les monstres.', rarity: 'rare', max: 1, tag: 'Lumière' },
  { id: 'bigTank', name: 'Grand réservoir', icon: '🛢️', desc: '+50 de capacité d\'huile, et +30 huile tout de suite.', rarity: 'common', max: 3, tag: 'Lumière' },
  { id: 'thrifty', name: 'Mèche économe', icon: '🕯️', desc: 'Le phare consomme 25 % d\'huile en moins.', rarity: 'rare', max: 2, tag: 'Lumière' },
  { id: 'hotTorch', name: 'Torches ardentes', icon: '🔥', desc: 'Les torches brûlent les monstres à côté d\'elles.', rarity: 'rare', max: 3, tag: 'Défense' },
  { id: 'blessed', name: 'Lumière bénie', icon: '✨', desc: 'Les monstres éclairés subissent +25 % de dégâts.', rarity: 'rare', max: 3, tag: 'Lumière' },
  { id: 'lantern', name: 'Lanterne bénie', icon: '🏮', desc: 'Ta lanterne éclaire plus loin et rend les ombres vulnérables.', rarity: 'epic', max: 1, tag: 'Lumière' },
  { id: 'oilWell', name: 'Puits d\'huile', icon: '⛽', desc: 'Chaque aube, le phare reçoit 25 huile.', rarity: 'rare', max: 3, tag: 'Lumière' },
  { id: 'sharp', name: 'Lame affûtée', icon: '⚔️', desc: '+30 % de dégâts à l\'épée.', rarity: 'common', max: 5, tag: 'Combat' },
  { id: 'whirl', name: 'Tourbillon', icon: '🌀', desc: 'Tes coups frappent tout autour de toi.', rarity: 'epic', max: 1, tag: 'Combat' },
  { id: 'blastDash', name: 'Esquive explosive', icon: '💥', desc: 'Ton esquive fait exploser les monstres autour de toi.', rarity: 'rare', max: 3, tag: 'Combat' },
  { id: 'vampire', name: 'Soif de vie', icon: '🩸', desc: 'Chaque monstre vaincu te soigne de 4 PV.', rarity: 'common', max: 3, tag: 'Combat' },
  { id: 'swift', name: 'Pieds légers', icon: '👟', desc: '+12 % de vitesse et esquive plus fréquente.', rarity: 'common', max: 3, tag: 'Combat' },
  { id: 'bloodPact', name: 'Pacte de sang', icon: '😈', desc: '+60 % de dégâts… mais −30 PV max.', rarity: 'epic', max: 1, tag: 'Combat' },
  { id: 'trapWalls', name: 'Murs piégés', icon: '🧨', desc: 'Tes murs explosent quand ils sont détruits.', rarity: 'rare', max: 2, tag: 'Défense' },
  { id: 'thorns', name: 'Ronces', icon: '🌿', desc: 'Les murs blessent les monstres qui les frappent.', rarity: 'common', max: 3, tag: 'Défense' },
  { id: 'rapidTurret', name: 'Arbalètes rapides', icon: '🏹', desc: 'Les tourelles et archers tirent 60 % plus vite.', rarity: 'rare', max: 3, tag: 'Défense' },
  { id: 'carpenters', name: 'Charpentiers', icon: '🔨', desc: 'Les constructions coûtent 25 % moins cher.', rarity: 'rare', max: 1, tag: 'Défense' },
  { id: 'poisonSpikes', name: 'Pointes venimeuses', icon: '☠️', desc: 'Les pointes font double dégâts.', rarity: 'common', max: 3, tag: 'Défense' },
  { id: 'fortify', name: 'Phare renforcé', icon: '🗼', desc: '+150 PV max au phare, et il est réparé.', rarity: 'common', max: 5, tag: 'Défense' },
  { id: 'fastGather', name: 'Mains agiles', icon: '🪓', desc: 'Tu récoltes 50 % plus vite.', rarity: 'common', max: 3, tag: 'Survie' },
  { id: 'shadowLoot', name: 'Butin des ombres', icon: '💧', desc: 'Les monstres lâchent souvent de l\'huile.', rarity: 'common', max: 3, tag: 'Survie' },
  { id: 'recruit', name: 'Recrue', icon: '🧑‍🌾', desc: 'Un nouveau survivant rejoint le phare.', rarity: 'common', max: 99, tag: 'Survie' },
  { id: 'crystalSight', name: 'Œil de cristal', icon: '🔮', desc: 'Dissipe une grande partie du brouillard et donne 5 cristaux.', rarity: 'rare', max: 1, tag: 'Survie' },
];
export const CARD_BY_ID = Object.fromEntries(CARDS.map((c) => [c.id, c])) as Record<string, CardDef>;

/* ------------------------------------------------------------------ */
/* survivants                                                          */
/* ------------------------------------------------------------------ */
export type JobId = 'idle' | 'wood' | 'stone' | 'keeper' | 'archer' | 'repair';
export const JOBS: { id: JobId; name: string; desc: string }[] = [
  { id: 'wood', name: 'Bûcheron', desc: 'Coupe du bois près du phare (le jour).' },
  { id: 'stone', name: 'Mineur', desc: 'Casse des rochers près du phare (le jour).' },
  { id: 'keeper', name: 'Gardien', desc: 'Tient le faisceau quand tu n\'y es pas.' },
  { id: 'archer', name: 'Archer', desc: 'Tire sur les monstres autour du phare.' },
  { id: 'repair', name: 'Réparateur', desc: 'Répare et rallume les torches (coûte du bois).' },
];
export const SURVIVOR_NAMES = ['Lina', 'Hugo', 'Maël', 'Inès', 'Noé', 'Zoé', 'Sacha', 'Yanis', 'Léa', 'Tom', 'Rose', 'Elio', 'Nina', 'Malo', 'Jade', 'Axel'];

export const PLAYER = {
  hp: 100,
  speed: 4.4,
  radius: 0.28,
  attackCd: 0.38,
  damage: 12,
  reach: 1.5,
  buildRange: 7.5,
  gatherReach: 1.3,
};

export const START_RES: Record<ResKey, number> = { wood: 10, stone: 0, crystal: 0, oil: 0 };
