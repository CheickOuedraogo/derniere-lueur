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
  oilStart: 75,
  minLight: 2.4, // rayon quand le réservoir est vide
  maxLight: 8, // rayon quand il est plein
  burnNight: 0.62, // huile / s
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
  digger: { id: 'digger', name: 'Fouisseur', hint: 'Passe sous les murs. Les pointes le font surgir.', hp: 45, speed: 1.6, dmg: 11, radius: 0.36, cd: 1, unlock: 5, weight: 3, cost: 2.6, color: '#a0703f', color2: '#d9a76b' },
  bomber: { id: 'bomber', name: 'Bombardier', hint: 'Explose contre tes murs.', hp: 24, speed: 2.3, dmg: 70, radius: 0.34, cd: 1, unlock: 5, weight: 2.5, cost: 3, color: '#ff5470', color2: '#ff9aa9' },
  brute: { id: 'brute', name: 'Brute', hint: 'Très résistante, défonce les murs.', hp: 150, speed: 1.0, dmg: 22, radius: 0.5, cd: 1.1, unlock: 6, weight: 2, cost: 7, color: '#2ec4b6', color2: '#7ef0e3' },
  shield: { id: 'shield', name: 'Porte-bouclier', hint: 'Bloque les coups de face : contourne-le ou brûle-le au faisceau.', hp: 90, speed: 1.15, dmg: 12, radius: 0.4, cd: 1, unlock: 7, weight: 3, cost: 4, color: '#7d8aa8', color2: '#b9c3d9' },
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
  { id: 'trapWalls', name: 'Murs piégés', icon: '🧨', desc: 'Tes murs explosent quand ils sont détruits. Automatique, rien à poser.', rarity: 'rare', max: 2, tag: 'Défense' },
  { id: 'thorns', name: 'Ronces', icon: '🌿', desc: 'Tes murs se couvrent d\'épines : ils blessent les monstres qui les frappent. Automatique, rien à poser.', rarity: 'common', max: 3, tag: 'Défense' },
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
export type JobId = 'idle' | 'wood' | 'stone' | 'oil' | 'keeper' | 'archer' | 'repair';
export const JOBS: { id: JobId; name: string; icon: string; desc: string; stat: string }[] = [
  { id: 'wood', name: 'Bûcheron', icon: '🪓', desc: 'Coupe du bois autour du phare, le jour.', stat: 'bois rapporté' },
  { id: 'stone', name: 'Mineur', icon: '⛏️', desc: 'Casse des rochers autour du phare, le jour.', stat: 'pierre rapportée' },
  { id: 'oil', name: 'Huilier', icon: '🛢️', desc: 'Va pomper les nappes d\'huile et remplit le réservoir du phare, le jour.', stat: 'huile versée au phare' },
  { id: 'keeper', name: 'Gardien', icon: '🔦', desc: 'Tient le faisceau quand tu n\'es pas dans le phare (moins précis que toi).', stat: 's de faisceau tenu' },
  { id: 'archer', name: 'Archer', icon: '🏹', desc: 'Tire sur les monstres autour du phare, la nuit.', stat: 'monstres abattus' },
  { id: 'repair', name: 'Réparateur', icon: '🔧', desc: 'Répare tes bâtiments et rallume les torches (coûte du bois).', stat: 'PV réparés' },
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

/* ------------------------------------------------------------------ */
/* fiches « nouveau ! » : expliquent chaque nouveauté, jeu en pause     */
/* ------------------------------------------------------------------ */
export interface Discovery {
  title: string;
  img?: string; // clé d'icône (ressource, bâtiment, enemy:xxx, lighthouse, survivor)
  emoji?: string;
  text: string;
  how: string[];
}

export const DISCOVERIES: Record<string, Discovery> = {
  start: {
    title: 'Bienvenue, gardien du phare',
    img: 'lighthouse',
    text: 'Le phare est ta seule protection. La nuit, il brûle de l\'huile pour éclairer l\'île : sans huile, plus de lumière, et les monstres l\'abattent. S\'il tombe, la partie est perdue.',
    how: [
      '<kbd>ZQSD</kbd> ou les flèches pour te déplacer.',
      'Reste <b>immobile à côté d\'un arbre ou d\'un rocher</b> : tu le récoltes tout seul.',
      'Explore le brouillard le jour pour trouver de l\'<b>huile</b>, des coffres et des survivants.',
      'Le cadran en haut indique le temps avant la nuit. <kbd>N</kbd> pour la faire venir plus tôt.',
    ],
  },
  build: {
    title: 'Construire',
    img: 'wall',
    text: 'Les constructions protègent le phare. Chaque coup reçu par le phare fait fuir de l\'huile : mieux vaut que les monstres n\'arrivent jamais jusqu\'à lui.',
    how: [
      '<kbd>1</kbd> à <kbd>5</kbd> (ou la barre du bas) pour choisir, puis <b>clic</b> pour poser. Maintiens pour poser une rangée.',
      '<b>Mur</b> : bloque le passage. <b>Torche</b> : éclaire et ralentit les monstres.',
      'Reclique sur un bâtiment avec le même outil pour l\'<b>améliorer</b> (niveau 3 max).',
      '<b>Clic droit</b> pour démolir (rend la moitié), <kbd>F</kbd> pour réparer.',
    ],
  },
  oil: {
    title: 'De l\'huile !',
    img: 'oil',
    text: 'L\'huile est la ressource la plus précieuse : c\'est elle qui fait briller le phare toute la nuit.',
    how: [
      'Rapporte-la <b>près du phare</b> : elle se verse toute seule dans le réservoir.',
      'La jauge « Huile du phare » en haut : plus elle est pleine, plus la lumière porte loin.',
      'On en trouve dans les <b>nappes noires avec un tonneau</b> et dans les réserves.',
      'Un survivant <b>Huilier</b> peut aller en chercher pour toi.',
    ],
  },
  dusk: {
    title: 'La nuit tombe',
    img: 'lighthouse',
    text: 'Les monstres sortent des portails violets et marchent vers le phare. Tu peux les combattre à pied, mais l\'arme la plus puissante est le faisceau du phare.',
    how: [
      'Va à la <b>porte du phare</b> et appuie sur <kbd>E</kbd> pour monter.',
      'Vise avec la <b>souris</b> : le faisceau brûle tout ce qu\'il touche.',
      '<b>Maintiens le clic</b> pour le concentrer : plus de dégâts, mais il consomme plus d\'huile.',
      'Seule la touche <kbd>E</kbd> te fait redescendre.',
      'À pied, <b>clic</b> : coup d\'épée de près, <b>flèche</b> si le monstre est loin.',
    ],
  },
  cards: {
    title: 'Bénédictions',
    emoji: '✨',
    text: 'Chaque aube (et parfois dans les coffres, sanctuaires ou après un boss), tu choisis une bénédiction. Elles s\'additionnent et durent toute la partie : chaque partie devient différente.',
    how: ['<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> ou clic pour choisir.', '<kbd>R</kbd> pour relancer le tirage contre des cristaux.', 'Survole les icônes à gauche pour revoir tes bénédictions.'],
  },
  upgrade: {
    title: 'Améliorations',
    img: 'turret',
    text: 'Les monstres deviennent plus nombreux chaque nuit. Améliore tes meilleures défenses plutôt que d\'en poser partout.',
    how: [
      'Choisis un bâtiment, puis <b>clique sur un bâtiment du même type</b> : il passe au niveau suivant (coût affiché).',
      'Murs : bien plus solides. Torches : éclairent plus loin et brûlent. Tourelles : plus de dégâts et de portée.',
      'Des losanges dorés indiquent le niveau.',
    ],
  },
  leak: {
    title: 'Le phare est touché !',
    img: 'lighthouse',
    text: 'Chaque coup sur le phare lui fait perdre de la solidité <b>et de l\'huile</b>. Si sa solidité tombe à zéro, c\'est fini.',
    how: [
      'Garde les monstres à distance : murs, tourelles, faisceau.',
      '<kbd>F</kbd> en visant le phare le répare (bois + pierre).',
      'Une nuit sans <b>aucun</b> coup sur le phare rapporte des cristaux.',
    ],
  },
  'poi:chest': { title: 'Un coffre', emoji: '🎁', text: 'Les ruines cachent des coffres pleins de ressources, et parfois une bénédiction.', how: ['Approche-toi et appuie sur <kbd>E</kbd> pour l\'ouvrir.'] },
  'poi:cache': { title: 'Une réserve d\'huile', img: 'oil', text: 'Des tonneaux abandonnés : 25 à 40 huile d\'un coup.', how: ['<kbd>E</kbd> pour la prendre, puis rapporte l\'huile au phare.'] },
  'poi:shrine': { title: 'Un sanctuaire', emoji: '🔮', text: 'Un obélisque ancien qui accorde une bénédiction rare.', how: ['<kbd>E</kbd> pour prier.'] },
  'poi:camp': {
    title: 'Un survivant !',
    img: 'survivor',
    text: 'Quelqu\'un a survécu dans ce camp. Ramène-le au phare et il travaillera pour toi.',
    how: ['<kbd>E</kbd> pour le sauver : il te suit.', 'Ramène-le <b>près du phare</b> pour qu\'il soit à l\'abri.', 'Ne traîne pas : les monstres l\'attaquent aussi.'],
  },
  survivor: {
    title: 'Les survivants travaillent pour toi',
    img: 'survivor',
    text: 'Chaque survivant sauvé peut recevoir un métier. Leur icône au-dessus de la tête indique ce qu\'ils font, et le panneau affiche ce qu\'ils ont accompli.',
    how: [
      '<kbd>Tab</kbd> ou le bouton en bas à droite pour ouvrir le panneau, puis <b>+</b> / <b>−</b> pour changer les métiers.',
      '🪓 Bûcheron et ⛏️ Mineur récoltent le jour. 🛢️ Huilier remplit le réservoir.',
      '🔦 Gardien tient le faisceau quand tu es dehors. 🏹 Archer tire la nuit. 🔧 Réparateur entretient tes bâtiments.',
      'La nuit, les récolteurs se mettent à l\'abri dans le phare.',
    ],
  },
};

const ENEMY_HOW: Record<EnemyId, string[]> = {
  crawler: ['Le plus courant : lent et fragile, mais ils arrivent en nombre.', 'Brûle-le au faisceau ou frappe-le (<b>clic</b>).', 'Un mur l\'oblige à s\'arrêter pour le casser.'],
  spitter: ['Il reste à distance et crache sur tes murs, sur toi et sur le phare.', 'Les <b>tourelles</b>, les archers et le faisceau l\'atteignent de loin.', 'À pied, fonce dessus : il est fragile.'],
  shade: ['<b>Invulnérable dans le noir.</b>', 'Éclaire-la pour la blesser : faisceau, lumière du phare ou <b>torches</b>.', 'Des torches près de tes murs la rendent vulnérable aux tourelles.'],
  moth: ['Il <b>vole</b> par-dessus les murs.', 'Il éteint tes torches, puis boit l\'huile du phare.', 'Tourelles et archers l\'abattent. Les torches niveau 3 ne s\'éteignent plus.'],
  digger: ['Il creuse <b>sous les murs</b> et ne se voit qu\'à sa bosse de terre.', 'Les <b>pointes</b> le font surgir et l\'étourdissent.', 'Pose des pointes autour du phare.'],
  bomber: ['Il <b>explose</b> contre tes murs ou le phare.', 'Abats-le de loin : tourelles, archers, faisceau.', 'Ne colle pas tous tes bâtiments : l\'explosion touche tout autour.'],
  brute: ['Énormément de PV, défonce les murs.', '<b>Concentre le faisceau</b> (clic maintenu) sur elle.', 'Les remparts de pierre améliorés la retiennent longtemps.'],
  shield: ['Son bouclier <b>bloque les coups de face</b>, même les flèches.', 'Frappe-le de dos, ou brûle-le au faisceau : le bouclier n\'arrête pas la lumière.'],
  mimic: ['Certains arbres sont des <b>monstres déguisés</b> : ils clignent des yeux.', 'Observe avant de couper.', 'Il s\'enfuit vite : frappe-le tout de suite.'],
  king: ['<b>Boss</b> : très résistant.', 'À sa mort, il se divise en petits gluants.', 'Pointes et tourelles autour du phare l\'usent pendant que tu le brûles.'],
  ogre: ['<b>Boss</b> : invoque des gluants toutes les quelques secondes.', 'Concentre le faisceau sur lui pour l\'abattre vite.'],
};

const BUILD_HOW: Partial<Record<BuildId, string[]>> = {
  spikes: ['Piège au sol : les monstres passent dessus et se blessent.', 'Ils <b>ne bloquent pas</b> le passage : pose-les devant tes murs.', 'Ils font surgir les fouisseurs.'],
  turret: ['Tire tout seul sur les monstres à portée, même volants.', 'Elle ne blesse les ombres que si elles sont éclairées : mets une torche à côté.', 'Coûte des <b>cristaux</b> (dans les rochers bleus et les coffres).'],
  stonewall: ['Un mur en pierre presque 3 fois plus solide.', 'Idéal là où les brutes et les bombardiers frappent.'],
};

/** construit la fiche d'une nouveauté (clé fixe, enemy:xxx ou build:xxx) */
export function discoveryFor(key: string): Discovery | null {
  if (DISCOVERIES[key]) return DISCOVERIES[key];
  const [kind, id] = key.split(':');
  if (kind === 'enemy' && ENEMIES[id as EnemyId]) {
    const d = ENEMIES[id as EnemyId];
    return { title: d.boss ? `Boss : ${d.name}` : `Nouveau monstre : ${d.name}`, img: key, text: d.hint || 'Un monstre inconnu.', how: ENEMY_HOW[d.id] };
  }
  if (kind === 'build' && BUILD_BY_ID[id as BuildId]) {
    const b = BUILD_BY_ID[id as BuildId];
    const cost = Object.entries(b.cost).map(([k, v]) => `${v} ${RES_INFO[k as ResKey].name}`).join(', ');
    return {
      title: `Nouveau : ${b.name}`,
      img: b.id,
      text: `${b.desc} Touche <kbd>${b.key}</kbd> · coût : ${cost}.`,
      how: [...(BUILD_HOW[b.id] ?? []), b.up],
    };
  }
  return null;
}
