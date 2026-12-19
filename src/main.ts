import '@fontsource/fredoka/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import './style.css';
import { AchievementTracker, loadScores, renameScore, submitScore } from './achievements';
import { Mood, Sfx } from './audio';
import { BUILDINGS, BUILD_BY_ID, BuildId, C, discoveryFor, ENEMIES, EnemyId, PLAYER, TIMES } from './config';
import { Game, Hooks } from './game';
import { Ghost, Renderer } from './render';
import { clearSave, loadBest, loadSave, saveBest, writeSave } from './save';
import { UI } from './ui';

type State = 'menu' | 'playing' | 'paused' | 'cards' | 'info' | 'over';

const canvas = document.getElementById('game') as HTMLCanvasElement;
const renderer = new Renderer(canvas);
const sfx = new Sfx();

const isTouchOnly =
  /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent) ||
  (window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(hover: hover)').matches);

let state: State = 'menu';
let game: Game | null = null;
let bg: Game | null = null;
let buildSel: BuildId | null = null;
let lastPlaced = '';
let lastErr = 0;
let saveTimer = 0;
let cardIds: string[] = [];
let rerolls = 0;

// fiches « nouveau ! » déjà lues (mémorisées dans le navigateur, toutes parties confondues)
const SEEN_KEY = 'derniere-lueur:seen:v1';
let seen = new Set<string>();
try {
  seen = new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'));
} catch {
  /* ignore */
}
// gestes déjà maîtrisés : leur astuce ne s'affiche plus jamais
const LEARN_KEY = 'derniere-lueur:learned:v1';
let learned = new Set<string>();
try {
  learned = new Set(JSON.parse(localStorage.getItem(LEARN_KEY) ?? '[]'));
} catch {
  /* ignore */
}
function learn(k: string) {
  if (learned.has(k)) return;
  learned.add(k);
  localStorage.setItem(LEARN_KEY, JSON.stringify([...learned]));
}
let beamTime = 0;
const infoQueue: string[] = [];
function queueInfo(key: string) {
  if (seen.has(key) || infoQueue.includes(key) || !discoveryFor(key)) return;
  infoQueue.push(key);
}

const keys = new Set<string>();
const mouse = { x: window.innerWidth / 2, y: window.innerHeight / 2, left: false };

const hooks: Hooks = {
  toast: (m, k) => ui.toast(m, k),
  sfx: (n) => sfx.play(n),
  banner: (t, s, k) => {
    ui.banner(t, s, k);
    sfx.play('banner');
  },
  discover: (key) => queueInfo(key),
};

// icônes de l'interface dessinées avec le moteur du jeu
const icons: Record<string, string> = {
  wood: renderer.makeIcon('tree'),
  stone: renderer.makeIcon('rock'),
  crystal: renderer.makeIcon('ore'),
  oil: renderer.makeIcon('oil'),
  lighthouse: renderer.makeLighthouseIcon(),
};
for (const b of BUILDINGS) icons[b.id] = renderer.makeIcon(b.id);
icons.survivor = renderer.makeSurvivorIcon();
for (const id of Object.keys(ENEMIES)) icons[`enemy:${id}`] = renderer.makeEnemyIcon(id as EnemyId);

const ui = new UI(
  {
    selectBuild: (id) => selectBuild(id),
    skipDay: () => game?.skipDay(),
    toggleMute: () => sfx.toggleMute(),
    pause: () => pause(),
    help: () => openHelp(),
    toggleVillage: () => {
      learn('tab');
      ui.toggleVillage();
    },
    setJob: (job, d) => {
      if (game && !game.setJob(job, d)) notifyError(d === 1 ? 'Aucun survivant sans métier' : 'Personne à ce poste');
    },
  },
  icons,
);
ui.setMuteIcon(sfx.muted);
const achievements = new AchievementTracker((a) => {
  ui.achievement(a);
  sfx.play('achieve');
});

if (isTouchOnly) ui.showMobileBlock();
else {
  openMenu();
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/* flux de l'application                                               */
/* ------------------------------------------------------------------ */

function openMenu() {
  state = 'menu';
  game = null;
  buildSel = null;
  if (!bg) {
    bg = new Game({ toast: () => {}, sfx: () => {}, banner: () => {} });
    bg.clock = TIMES.day + 14;
    bg.reveal(C, C, 30);
  }
  const save = loadSave();
  ui.showMenu(
    save ? { night: save.night ?? 1, savedAt: save.savedAt ?? Date.now() } : null,
    loadBest(),
    () => start(loadSave()),
    () => {
      clearSave();
      start(null);
    },
    {
      achieved: achievements.count,
      onScores: () => ui.showScores(loadScores(), -1, openMenu),
      onAchievements: () => ui.showAchievements(achievements.unlocked, openMenu),
    },
  );
}

function start(save: unknown) {
  sfx.init();
  bg = null;
  game = new Game(hooks, save ?? undefined);
  renderer.snapCamera(game);
  buildSel = null;
  state = 'playing';
  ui.hideScreen();
  ui.showHud(true);
  ui.toggleVillage(false);
  infoQueue.length = 0;
  queueInfo('start');
  queueInfo('build');
  if (!save) {
    writeSave(game.serialize());
    ui.banner('JOUR 1', 'Le phare ne tient qu\'avec de l\'huile. Explore et prépare la nuit.', 'day');
  } else ui.toast('Bon retour ! La partie reprend.', 'good');
}

function pause() {
  if (!game || state !== 'playing') return;
  state = 'paused';
  mouse.left = false;
  writeSave(game.serialize());
  ui.showPause(
    game,
    resume,
    () => {
      ui.showHud(false);
      openMenu();
    },
    { music: sfx.music, effects: sfx.effects, onChange: (m, e) => sfx.setVolumes(m, e) },
  );
}

function resume() {
  if (!game || state !== 'paused') return;
  state = 'playing';
  ui.hideScreen();
}

function openHelp() {
  if (state === 'playing') state = 'paused';
  ui.showHelp(closeHelp);
  document.getElementById('h-reset')?.addEventListener('click', () => {
    seen.clear();
    localStorage.removeItem(SEEN_KEY);
    learned.clear();
    localStorage.removeItem(LEARN_KEY);
    ui.toast('Les explications « Nouveau » réapparaîtront au fil de la partie.', 'good');
    if (game) game['known'].clear();
  });
}

let infoKey = '';
function openInfo() {
  if (!game) return;
  const key = infoQueue.shift()!;
  infoKey = key;
  const d = discoveryFor(key);
  if (!d) return;
  state = 'info';
  mouse.left = false;
  keys.clear();
  sfx.play('card');
  ui.showInfo(d, d.img ? (icons[d.img] ?? null) : null, closeInfo);
  seen.add(key);
  localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
}

function closeInfo() {
  if (state !== 'info') return;
  ui.hideInfo();
  state = 'playing';
  // la fiche des survivants ouvre directement leur panneau
  if (game && infoKey === 'survivor' && game.villagers.some((v) => v.job === 'idle')) ui.toggleVillage(true);
}

function closeHelp() {
  ui.hideHelp();
  if (state === 'paused' && game && ui.screen.classList.contains('hidden')) state = 'playing';
}

function openCards(reroll = false) {
  if (!game) return;
  state = 'cards';
  mouse.left = false;
  buildSel = null;
  if (!reroll) rerolls = 0;
  cardIds = game.rollCards();
  if (!cardIds.length) {
    game.cardQueue = 0;
    state = 'playing';
    return;
  }
  const cost = game.rerollCost() + rerolls * 2;
  sfx.play('card');
  ui.showCards(cardIds, (id) => game!.m(id), game.res.crystal >= cost, cost, pickCard, rerollCards);
}

function pickCard(id: string) {
  if (!game || state !== 'cards') return;
  game.applyCard(id);
  ui.hideScreen();
  state = 'playing';
  writeSave(game.serialize());
}

function rerollCards() {
  if (!game || state !== 'cards') return;
  const cost = game.rerollCost() + rerolls * 2;
  if (game.res.crystal < cost) return notifyError(`Il faut ${cost} cristaux pour relancer`);
  game.res.crystal -= cost;
  rerolls++;
  openCards(true);
}

function handleOver() {
  if (!game || state === 'over') return;
  state = 'over';
  mouse.left = false;
  buildSel = null;
  clearSave();
  const best = loadBest();
  const record = game.stats.nights > best.night;
  const nb = { night: Math.max(best.night, game.stats.nights), kills: Math.max(best.kills, game.stats.kills) };
  saveBest(nb);
  const g = game;
  achievements.update(g, 1); // derniers succès de la partie (score…)
  const result = submitScore(g);
  setTimeout(() => {
    if (state !== 'over' || game !== g) return;
    ui.showGameOver(
      g,
      nb,
      record && g.stats.nights > 0,
      result,
      (name) => renameScore(result.entry.id, name),
      () => start(null),
      () => {
        ui.showHud(false);
        openMenu();
      },
      () => {
        ui.showHud(false);
        ui.showScores(loadScores(), result.entry.id, openMenu);
      },
    );
  }, 1600);
}

/* ------------------------------------------------------------------ */
/* actions                                                             */
/* ------------------------------------------------------------------ */

function selectBuild(id: BuildId) {
  if (!game || state !== 'playing') return;
  const def = BUILD_BY_ID[id];
  if (game.night < def.unlock) return notifyError(`${def.name} se débloque au jour ${def.unlock}`);
  buildSel = buildSel === id ? null : id;
  lastPlaced = '';
}

function notifyError(msg: string) {
  const now = performance.now();
  if (now - lastErr < 500) return;
  lastErr = now;
  ui.toast(msg, 'bad');
  sfx.play('error');
}

function mouseTile() {
  const w = renderer.toWorld(mouse.x, mouse.y);
  return { tx: Math.floor(w.x), ty: Math.floor(w.y) };
}

function tryPlace() {
  if (!game || !buildSel) return;
  const { tx, ty } = mouseTile();
  const key = `${tx},${ty}`;
  if (key === lastPlaced) return;
  const r = game.build(buildSel, tx, ty);
  if (r.ok) lastPlaced = key;
  else notifyError(r.msg);
}

function tryRemove() {
  if (!game) return;
  const { tx, ty } = mouseTile();
  const p = game.player;
  if (Math.hypot(tx + 0.5 - p.x, ty + 0.5 - p.y) > PLAYER.buildRange) return notifyError('Trop loin pour démolir');
  if (!game.remove(tx, ty)) notifyError('Rien à démolir ici');
}

/* ------------------------------------------------------------------ */
/* entrées                                                             */
/* ------------------------------------------------------------------ */

const MOVE: Record<string, [number, number]> = {
  KeyW: [-1, -1], ArrowUp: [-1, -1],
  KeyS: [1, 1], ArrowDown: [1, 1],
  KeyA: [-1, 1], ArrowLeft: [-1, 1],
  KeyD: [1, -1], ArrowRight: [1, -1],
};

window.addEventListener('keydown', (e) => {
  sfx.init();
  if (MOVE[e.code] || e.code === 'Space' || e.code === 'Tab') e.preventDefault();
  // la touche est (re)notée même en répétition : si une fiche a vidé les touches, on repart dès qu'on la tient encore
  keys.add(e.code);
  if (e.repeat && e.code !== 'Space') return;

  if (ui.helpOpen()) {
    if (e.code === 'Escape' || e.code === 'KeyH' || e.code === 'Enter') closeHelp();
    return;
  }
  if (state === 'info') {
    if (e.code === 'Enter' || e.code === 'Space' || e.code === 'Escape' || e.code === 'KeyE' || e.code === 'NumpadEnter') closeInfo();
    return;
  }
  if (state === 'cards') {
    const m = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
    if (m && cardIds[Number(m[1]) - 1]) pickCard(cardIds[Number(m[1]) - 1]);
    if (e.code === 'KeyR') rerollCards();
    return;
  }
  if (state === 'paused' && (e.code === 'Escape' || e.code === 'KeyP')) return resume();
  if (state !== 'playing' || !game) return;

  if (e.code === 'Escape') {
    if (buildSel) buildSel = null;
    else pause();
    return;
  }
  if (e.code === 'KeyP') return pause();
  if (e.code === 'KeyH') return openHelp();
  if (e.code === 'Space') return game.dash();
  if (e.code === 'KeyE') return game.interact();
  if (e.code === 'Tab') {
    learn('tab');
    return ui.toggleVillage();
  }
  if (e.code === 'KeyM') return ui.setMuteIcon(sfx.toggleMute());
  if (e.code === 'KeyN') return game.skipDay();
  if (e.code === 'KeyF') {
    const { tx, ty } = mouseTile();
    const r = game.repair(tx, ty);
    if (!r.ok) notifyError(r.msg);
    return;
  }
  const m = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= BUILDINGS.length) selectBuild(BUILDINGS[n - 1].id);
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
// un bouton cliqué ne garde pas le focus : sinon Espace / Entrée le re-déclencheraient en jeu
window.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest?.('button, .slot, .cardpick')) sfx.play('click');
  const a = document.activeElement;
  if (a instanceof HTMLButtonElement) a.blur();
});
// le navigateur n'autorise le son qu'après un premier geste : la musique du menu démarre au premier clic
window.addEventListener('pointerdown', () => sfx.init());
window.addEventListener('blur', () => {
  keys.clear();
  mouse.left = false;
  if (state === 'playing') pause();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && state !== 'over') writeSave(game.serialize());
});
window.addEventListener('beforeunload', () => {
  if (game && state !== 'over') writeSave(game.serialize());
});
window.addEventListener('resize', () => renderer.resize());

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousemove', (e) => {
  mouse.x = e.clientX;
  mouse.y = e.clientY;
});
canvas.addEventListener('mousedown', (e) => {
  sfx.init();
  mouse.x = e.clientX;
  mouse.y = e.clientY;
  if (state !== 'playing' || !game) return;
  if (e.button === 0) {
    mouse.left = true;
    lastPlaced = '';
    if (buildSel) tryPlace();
  } else if (e.button === 2) {
    if (buildSel) buildSel = null;
    else tryRemove();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) {
    mouse.left = false;
    lastPlaced = '';
  }
});

/* ------------------------------------------------------------------ */
/* boucle                                                              */
/* ------------------------------------------------------------------ */

let last = performance.now();

function tipFor(g: Game, ghost: Ghost | null, why: string): string {
  const p = g.player;
  // on retient ce que le joueur sait déjà faire
  if (g.stats.gathered > 0) learn('gather');
  if (g.stats.built >= 3) learn('build');
  if (g.res.oil > 0 && Math.hypot(p.x - C, p.y - C) < 2.9) learn('oil');
  if (p.inside && g.beamActive && (beamTime += 1 / 60) > 8) learn('beam');
  if (buildSel) {
    if (ghost && why) return why;
    return learned.has('build') ? '' : 'Clic pour poser (maintenir pour une rangée) · clic droit pour annuler';
  }
  if (p.dead) return 'Tu reviens au phare dans quelques secondes…';
  if (p.inside) {
    if (g.oil <= 0) return 'Plus d\'huile : faisceau éteint ! E pour descendre';
    if (learned.has('beam')) return '';
    if (g.dark < 0.25) return 'Le faisceau ne s\'allume que la nuit · E pour descendre';
    return 'Vise avec la souris · clic maintenu = faisceau concentré · E pour descendre';
  }
  if (g.cardQueue > 0) return '';
  if (!learned.has('tab') && g.villagers.some((v) => v.job === 'idle') && g.phase === 'day') return 'Un survivant attend un métier : Tab';
  if (g.phase === 'day') {
    if (!learned.has('gather')) return 'Arrête-toi à côté d\'un arbre pour le couper';
    if (!learned.has('oil') && g.res.oil > 0 && Math.hypot(p.x - C, p.y - C) > 3) return 'Rapporte ton huile au phare';
    if (!learned.has('build') && g.stats.built === 0 && g.res.wood >= 3) return 'Pose une torche (2) ou un mur (1) près du phare';
  }
  if (!learned.has('beam') && (g.phase === 'dusk' || g.phase === 'night') && !p.inside) return 'Monte au phare : E devant la porte';
  return '';
}

/** ce que la musique et l'ambiance doivent refléter */
function audioState(g: Game) {
  let mood: Mood = 'day';
  if (state === 'over' || g.over) mood = 'none';
  else if (g.enemies.some((e) => ENEMIES[e.type].boss)) mood = 'boss';
  else if (g.phase === 'night') mood = 'night';
  else if (g.phase === 'dusk') mood = 'dusk';
  const intensity = Math.min(1, g.enemies.length / 16 + (1 - g.lhHp / g.lhMax) * 0.6);
  const beam = state === 'playing' && g.beamManned && g.beamActive ? (g.input.attack ? 2 : 1) : 0;
  return { mood, intensity, dark: g.dark, beam };
}

function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (game) {
    const w = renderer.toWorld(mouse.x, mouse.y);
    let ghost: Ghost | null = null;
    let why = '';
    if (state === 'playing') {
      let mx = 0;
      let my = 0;
      for (const k of keys) {
        const v = MOVE[k];
        if (v) {
          mx += v[0];
          my += v[1];
        }
      }
      const l = Math.hypot(mx, my) || 1;
      game.input = { mx: w.x, my: w.y, mvx: mx / l, mvy: my / l, attack: mouse.left && !buildSel };
      if (buildSel && mouse.left) tryPlace();
      game.update(dt);
      achievements.update(game, dt);
      saveTimer += dt;
      if (saveTimer > 5) {
        saveTimer = 0;
        if (!game.over) writeSave(game.serialize());
      }
      if (game.over) handleOver();
      else if (infoQueue.length) openInfo();
      else if (game.cardQueue > 0 && game.phase !== 'dawn') {
        if (!seen.has('cards')) {
          queueInfo('cards');
          openInfo();
        } else openCards();
      }
    } else if (state === 'over') game.update(dt);
    renderer.follow(game, dt);
    if (buildSel && state === 'playing') {
      const tx = Math.floor(w.x);
      const ty = Math.floor(w.y);
      const r = game.canBuild(buildSel, tx, ty);
      why = r.msg;
      ghost = { tx, ty, id: buildSel, ok: r.ok };
    }
    renderer.draw(game, ghost, !!buildSel);
    ui.update(game, buildSel);
    sfx.update(audioState(game));
    ui.setTip(state === 'playing' ? tipFor(game, ghost, why) : '');
  } else if (bg) {
    bg.time += dt;
    renderer.camX += (420 - renderer.camX) * Math.min(1, dt * 2);
    renderer.camY += (C * 2 * 16 - 20 - renderer.camY) * Math.min(1, dt * 2);
    renderer.draw(bg, null, false);
    sfx.update({ mood: 'menu', intensity: 0, dark: 0, beam: 0 });
  }
  requestAnimationFrame(frame);
}

// outil de debug (console) : window.__dl.game
(window as unknown as { __dl: unknown }).__dl = {
  get game() {
    return game;
  },
  sfx,
};
