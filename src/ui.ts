import { BUILDINGS, BuildId, CARD_BY_ID, Cost, CYCLE, Discovery, JOBS, JobId, LIGHT, RES_INFO, RES_KEYS, ResKey, TIMES } from './config';
import { Game, phaseTime } from './game';
import { Achievement, ACHIEVEMENTS, ScoreEntry, scoreOf, TOP } from './achievements';
import { Best } from './save';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export interface UICallbacks {
  selectBuild: (id: BuildId) => void;
  skipDay: () => void;
  toggleMute: () => boolean;
  pause: () => void;
  help: () => void;
  toggleVillage: () => void;
  setJob: (job: JobId, d: 1 | -1) => void;
}

export type Icons = Record<string, string>;

const RARITY = { common: 'Commune', rare: 'Rare', epic: 'Épique' };
const JOB_COLORS: Record<string, string> = { oil: '#ffb52e', wood: '#e07a4a', stone: '#6c7a96', keeper: '#c04a5a', archer: '#3f8f52', repair: '#e0a030' };

export class UI {
  private resEls = {} as Record<ResKey, { root: HTMLElement; val: HTMLElement; last: number }>;
  private slots = new Map<BuildId, HTMLElement>();
  private lastTip = '';
  private villageSig = '';
  private modsSig = '';
  hud = $('hud');
  screen = $('screen');

  constructor(private cb: UICallbacks, private icons: Icons) {
    const res = $('res');
    for (const k of RES_KEYS) {
      const el = document.createElement('div');
      el.className = 'chip';
      const help: Record<ResKey, string> = {
        wood: 'Bois : murs, torches, réparations.',
        stone: 'Pierre : pointes, tourelles, remparts.',
        crystal: 'Cristaux : relancer les bénédictions, améliorations.',
        oil: 'Huile que tu transportes : passe près du phare pour la verser dans le réservoir.',
      };
      el.innerHTML = `<img src="${icons[k]}" alt=""><span class="v">0</span><span class="tip">${help[k]}</span>`;
      res.appendChild(el);
      this.resEls[k] = { root: el, val: el.querySelector('.v')!, last: -1 };
    }
    const build = $('build');
    for (const b of BUILDINGS) {
      const el = document.createElement('div');
      el.className = 'slot';
      el.innerHTML = `<kbd>${b.key}</kbd><img src="${icons[b.id]}" alt=""><b class="n"></b>
        <div class="tt"><b>${b.name}</b>${b.desc}<div class="cost"></div><em>${b.up}</em></div>`;
      el.addEventListener('click', () => cb.selectBuild(b.id));
      build.appendChild(el);
      this.slots.set(b.id, el);
    }
    $('b-skip').addEventListener('click', () => cb.skipDay());
    $('b-pause').addEventListener('click', () => cb.pause());
    $('b-help').addEventListener('click', () => cb.help());
    $('b-village').addEventListener('click', () => cb.toggleVillage());
    $('b-mute').addEventListener('click', () => this.setMuteIcon(cb.toggleMute()));
  }

  costHtml(cost: Cost, g: Game | null): string {
    return (Object.keys(cost) as ResKey[])
      .map((k) => `<span class="${g && g.res[k] < (cost[k] ?? 0) ? 'no' : ''}"><img src="${this.icons[k]}" alt="">${cost[k]}</span>`)
      .join('');
  }

  setMuteIcon(muted: boolean) {
    $('b-mute').textContent = muted ? '✕' : '♪';
  }

  setTip(text: string) {
    if (text === this.lastTip) return;
    this.lastTip = text;
    const el = $('tip');
    el.textContent = text;
    el.classList.toggle('empty', !text);
  }

  toast(msg: string, kind: 'info' | 'good' | 'bad' | 'warn' = 'info') {
    const box = $('toasts');
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 3) box.removeChild(box.firstChild!);
    setTimeout(() => el.classList.add('out'), 3800);
    setTimeout(() => el.remove(), 4300);
  }

  banner(title: string, sub: string, kind: string) {
    const box = $('banner');
    box.innerHTML = '';
    const el = document.createElement('div');
    el.className = `b ${kind}`;
    el.innerHTML = `<h1></h1>${sub ? '<p></p>' : ''}`;
    el.querySelector('h1')!.textContent = title;
    if (sub) el.querySelector('p')!.textContent = sub;
    box.appendChild(el);
    setTimeout(() => el.remove(), 3300);
  }

  update(g: Game, sel: BuildId | null) {
    for (const k of RES_KEYS) {
      const r = this.resEls[k];
      const v = Math.floor(g.res[k]);
      if (v !== r.last) {
        r.val.textContent = String(v);
        r.root.classList.toggle('zero', v === 0);
        // une ressource jamais obtenue n'encombre pas l'écran
        if (v > 0) r.root.classList.remove('hide');
        else if (k !== 'wood' && r.last <= 0) r.root.classList.add('hide');
        if (v > r.last && r.last >= 0) {
          r.root.classList.add('pulse');
          setTimeout(() => r.root.classList.remove('pulse'), 130);
          const gain = document.createElement('b');
          gain.className = 'gain';
          gain.textContent = `+${v - r.last}`;
          r.root.appendChild(gain);
          setTimeout(() => gain.remove(), 900);
        }
        r.last = v;
      }
    }

    const pt = phaseTime(g.clock);
    const orb = $('orb');
    orb.className = pt.phase === 'night' ? 'night' : pt.phase === 'dusk' ? 'dusk' : '';
    const s = Math.ceil(pt.left);
    const mm = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    const title = pt.phase === 'night' || pt.phase === 'dusk' ? `NUIT ${g.night}` : `JOUR ${g.night}`;
    $('dial-title').textContent = title;
    $('dial-sub').textContent = {
      day: `${mm} avant la nuit`,
      dusk: `la nuit tombe dans ${mm}`,
      night: `${mm} avant l'aube · ${g.enemies.length} monstre${g.enemies.length > 1 ? 's' : ''}`,
      dawn: 'le jour se lève',
    }[pt.phase];
    $('cursor').style.left = `${((g.clock % CYCLE) / CYCLE) * 100}%`;
    $('b-skip').style.visibility = pt.phase === 'day' ? 'visible' : 'hidden';
    const oilF = g.oil / g.oilMax;
    $('oil-fill').style.width = `${oilF * 100}%`;
    // autonomie : combien de nuits le réservoir tiendrait au régime de base
    const nights = g.oil / (LIGHT.burnNight * Math.pow(0.75, g.m('thrifty')) * TIMES.night);
    const auto = nights >= 1 ? `≈ ${nights.toFixed(1).replace('.', ',')} nuit${nights >= 2 ? 's' : ''}` : g.oil > 0 ? '< 1 nuit !' : 'vide !';
    $('oil-txt').textContent = `${Math.floor(g.oil)}/${g.oilMax} · ${auto}`;
    $('oil-fill').parentElement!.parentElement!.classList.toggle('low', oilF < 0.25);
    $('lh-fill').style.width = `${(g.lhHp / g.lhMax) * 100}%`;
    $('lh-txt').textContent = `${Math.ceil(g.lhHp)}/${g.lhMax}`;
    $('lh-fill').parentElement!.parentElement!.classList.toggle('low', g.lhHp / g.lhMax < 0.3);

    const p = g.player;
    const hpF = p.dead ? 0 : p.hp / g.playerMax;
    $('hp-fill').style.width = `${hpF * 100}%`;
    $('hp-txt').textContent = p.dead ? 'K.O.' : p.inside ? 'à l\'abri' : `${Math.ceil(p.hp)}/${g.playerMax}`;
    $('hp-fill').parentElement!.parentElement!.classList.toggle('low', hpF < 0.35);
    $('hurt').style.opacity = p.dead ? '0.8' : String(Math.max(0, (0.45 - p.hp / g.playerMax) * 1.8));

    for (const b of BUILDINGS) {
      const el = this.slots.get(b.id)!;
      const locked = g.night < b.unlock;
      const cost = g.buildCost(b.id);
      el.classList.toggle('locked', locked);
      el.classList.toggle('sel', sel === b.id);
      // combien je peux encore en poser avec ce que j'ai sur moi
      const keys = Object.keys(cost) as ResKey[];
      const n = keys.length ? Math.min(...keys.map((k) => Math.floor(g.res[k] / (cost[k] || 1)))) : 0;
      el.classList.toggle('poor', !locked && n <= 0);
      const nEl = el.querySelector('.n') as HTMLElement;
      const nt = n > 99 ? '99+' : `×${n}`;
      if (nEl.textContent !== nt) nEl.textContent = nt;
      const c = el.querySelector('.cost') as HTMLElement;
      const html = this.costHtml(cost, g);
      if (c.dataset.h !== html) {
        c.dataset.h = html;
        c.innerHTML = html;
      }
    }

    // survivants
    const idle = g.villagers.filter((v) => v.job === 'idle').length;
    const settled = g.villagers.filter((v) => v.job !== 'follow').length;
    $('v-count').textContent = String(settled);
    $('b-village').classList.toggle('idle', idle > 0);
    $('b-village').classList.toggle('none', settled === 0);
    this.hud.classList.toggle('inside', p.inside);
    this.hud.classList.toggle('dark', pt.phase === 'night');
    const vp = $('village');
    if (!vp.classList.contains('hidden')) {
      const counts: Record<string, number> = {};
      for (const v of g.villagers) counts[v.job] = (counts[v.job] ?? 0) + 1;
      const stat = (id: string) => Math.round(g.jobStats[id] ?? 0);
      const sig = JSON.stringify(counts) + JOBS.map((j) => stat(j.id)).join(',');
      if (sig !== this.villageSig) {
        this.villageSig = sig;
        const hint = settled === 0
          ? 'Personne pour l\'instant. Explore le brouillard : les <b>camps</b> (tente + feu de camp) cachent des survivants à sauver avec <kbd>E</kbd>.'
          : idle > 0
            ? `<b class="warn">${idle} survivant${idle > 1 ? 's' : ''} sans métier</b> : clique sur <b>+</b> pour l'affecter.`
            : 'Tout le monde travaille. Les camps dans le brouillard cachent d\'autres survivants.';
        const free = counts.idle ?? 0;
        vp.innerHTML = `<h3>Survivants <small>${settled}</small>${free ? `<span class="free">${free} libre${free > 1 ? 's' : ''}</span>` : ''}<kbd>Tab</kbd></h3><div class="hint">${hint}</div><div class="jobs">` +
          JOBS.map((j) => {
            const n = counts[j.id] ?? 0;
            return `<div class="job ${n ? 'on' : ''}" style="--jc:${JOB_COLORS[j.id]}">
              <div class="top"><span class="ico">${j.icon}</span><b>${j.name}</b><span class="n">${n}</span></div>
              <small>${j.desc}</small>
              <em>${stat(j.id) > 0 ? `${stat(j.id)} ${j.stat}` : '&nbsp;'}</em>
              <div class="ctl"><button data-j="${j.id}" data-d="-1" ${n ? '' : 'disabled'}>−</button><button data-j="${j.id}" data-d="1" ${free ? '' : 'disabled'}>+</button></div></div>`;
          }).join('') + '</div>';
        vp.querySelectorAll('button').forEach((bt) =>
          bt.addEventListener('click', () => this.cb.setJob((bt as HTMLElement).dataset.j as JobId, Number((bt as HTMLElement).dataset.d) as 1 | -1)),
        );
      }
    }

    // bénédictions actives
    const sig = JSON.stringify(g.mods);
    if (sig !== this.modsSig) {
      this.modsSig = sig;
      $('mods').innerHTML = Object.entries(g.mods)
        .filter(([id, n]) => n > 0 && CARD_BY_ID[id] && id !== 'recruit')
        .map(([id, n]) => `<div title="${CARD_BY_ID[id].name} : ${CARD_BY_ID[id].desc}">${CARD_BY_ID[id].icon}${n > 1 ? `<small>×${n}</small>` : ''}</div>`)
        .join('');
    }
  }

  toggleVillage(force?: boolean) {
    const vp = $('village');
    const show = force ?? vp.classList.contains('hidden');
    vp.classList.toggle('hidden', !show);
    this.villageSig = '';
  }

  /* ---------------- écrans ---------------- */

  private showScreen(html: string) {
    this.screen.innerHTML = html;
    this.screen.classList.remove('hidden');
  }

  hideScreen() {
    this.screen.classList.add('hidden');
    this.screen.innerHTML = '';
  }

  showHud(v: boolean) {
    this.hud.classList.toggle('hidden', !v);
  }

  showCards(ids: string[], level: (id: string) => number, canReroll: boolean, rerollCost: number, onPick: (id: string) => void, onReroll: () => void) {
    this.showScreen(`<div class="pick">
      <h1>Bénédiction</h1>
      <p>Choisis un pouvoir pour le reste de la partie</p>
      <div class="cards">${ids
        .map((id, i) => {
          const c = CARD_BY_ID[id];
          const lv = level(id);
          return `<div class="cardpick ${c.rarity}" data-id="${id}">
            <span class="tag">${c.tag}</span><span class="rar">${RARITY[c.rarity]}</span>
            <div class="emb">${c.icon}</div><h3>${c.name}</h3><p>${c.desc}</p>
            <div class="lv">${c.max > 1 && c.max < 99 ? `Niveau ${lv} → ${lv + 1} (max ${c.max})` : c.max === 1 ? 'Unique' : ''}</div>
            <kbd>${i + 1}</kbd></div>`;
        })
        .join('')}</div>
      <button class="reroll" id="c-reroll" ${canReroll ? '' : 'disabled'}>Relancer <kbd>R</kbd> · ${rerollCost} cristaux</button>
    </div>`);
    this.screen.querySelectorAll('.cardpick').forEach((el) => el.addEventListener('click', () => onPick((el as HTMLElement).dataset.id!)));
    $('c-reroll').addEventListener('click', onReroll);
  }

  helpHtml(): string {
    return `<div class="controls">
      <kbd>ZQSD</kbd><span>Se déplacer (ou WASD / flèches)</span>
      <kbd>Clic</kbd><span>Frapper de près, tirer à l'arc de loin · reste immobile près d'une ressource pour la récolter</span>
      <kbd>Espace</kbd><span>Esquive</span>
      <kbd>E</kbd><span>Interagir : coffres, survivants, monter dans le phare</span>
      <kbd>1-5</kbd><span>Construire (clic droit : démolir)</span>
      <kbd>F</kbd><span>Réparer ce qui est sous la souris</span>
      <kbd>Tab</kbd><span>Donner un métier aux survivants</span>
      <kbd>N</kbd><span>Finir la journée plus tôt</span>
    </div>
    <ul class="how">
      <li><b>L'huile, c'est la vie.</b> Plus le réservoir est plein, plus la lumière du phare porte loin. Ramène l'huile au phare, elle s'y verse toute seule.</li>
      <li><b>La nuit, monte au phare (E)</b> et vise avec la souris : le faisceau brûle les monstres. Clic maintenu = faisceau concentré (consomme plus).</li>
      <li><b>Explore le brouillard :</b> coffres, réserves d'huile, sanctuaires et survivants à sauver.</li>
      <li><b>Défends le phare :</b> chaque coup qu'il reçoit fait fuir de l'huile. Reclique sur un bâtiment avec le même outil pour l'<b>améliorer</b> (niveau 3 max). Une nuit sans aucun coup rapporte des cristaux.</li>
      <li>À chaque aube, choisis une <b>bénédiction</b> : chaque partie devient différente.</li>
    </ul>`;
  }

  showHelp(onClose: () => void) {
    const box = $('helpbox');
    box.innerHTML = `<div class="card wide"><h1 style="text-align:center;font-size:40px">Comment jouer</h1>${this.helpHtml()}
      <div class="row"><button class="big" id="h-close">Compris !</button><button id="h-reset">Revoir les explications « Nouveau »</button></div>
      <small class="paused">⏸ Le temps est en pause pendant que tu lis</small></div>`;
    box.classList.remove('hidden');
    $('h-close').addEventListener('click', onClose);
  }

  /** fiche « nouveau ! » : explique une nouveauté, le jeu est en pause */
  showInfo(d: Discovery, img: string | null, onClose: () => void) {
    const box = $('infobox');
    const art = img ? `<img src="${img}" alt="">` : `<span>${d.emoji ?? '❔'}</span>`;
    box.innerHTML = `<div class="card info"><div class="new">Nouveau</div><div class="art">${art}</div><h2>${d.title}</h2><p>${d.text}</p>
      <ul>${d.how.map((h) => `<li>${h}</li>`).join('')}</ul>
      <div class="row"><button class="big" id="i-close">Compris <kbd>Entrée</kbd></button></div><small class="paused">⏸ Le temps est en pause</small></div>`;
    box.classList.remove('hidden');
    $('i-close').addEventListener('click', onClose);
  }
  hideInfo() {
    $('infobox').classList.add('hidden');
  }
  infoOpen() {
    return !$('infobox').classList.contains('hidden');
  }

  hideHelp() {
    $('helpbox').classList.add('hidden');
  }

  helpOpen() {
    return !$('helpbox').classList.contains('hidden');
  }

  showMobileBlock() {
    this.showHud(false);
    this.showScreen(`<div class="card">
      <div class="lamp"><img src="${this.icons.lighthouse}" alt=""></div>
      <h1>Dernière Lueur</h1>
      <p class="sub" style="margin-top:14px;font-size:18px">
        Ce jeu se joue <b>au clavier et à la souris</b>.<br/>
        Il n'est pas jouable sur téléphone ou tablette.<br/><br/>
        Reviens depuis un ordinateur !
      </p></div>`);
  }

  showMenu(
    save: { night: number; savedAt: number } | null,
    best: Best,
    onContinue: () => void,
    onNew: () => void,
    nav: { achieved: number; onScores: () => void; onAchievements: () => void },
  ) {
    this.showHud(false);
    const ago = save ? this.ago(save.savedAt) : '';
    this.showScreen(`<div class="card">
      <div class="lamp"><img src="${this.icons.lighthouse}" alt=""></div>
      <h1>Dernière Lueur</h1>
      <p class="sub">Garde le phare allumé. Explore le jour, survis à la nuit.</p>
      <div class="row">
        ${save ? `<button class="big" id="m-cont">Continuer<small>Nuit ${save.night} · sauvegardé ${ago}</small></button>` : ''}
        <button class="big ${save ? 'alt' : ''}" id="m-new">${save ? 'Nouvelle partie' : 'Jouer'}</button>
        <div class="duo">
          <button class="big alt small" id="m-scores">🏆 Classement</button>
          <button class="big alt small" id="m-ach">🎖️ Succès <small>${nav.achieved}/${ACHIEVEMENTS.length}</small></button>
        </div>
        <button class="big alt small" id="m-help">Comment jouer</button>
      </div>
      ${best.night > 0 ? `<p class="best">Record : <b>${best.night} nuit${best.night > 1 ? 's' : ''}</b> · ${best.kills} monstres vaincus</p>` : ''}
      <p class="best">Partie sauvegardée automatiquement dans ton navigateur.</p>
      </div>`);
    document.getElementById('m-cont')?.addEventListener('click', onContinue);
    $('m-help').addEventListener('click', () => this.showHelp(() => this.hideHelp()));
    $('m-scores').addEventListener('click', nav.onScores);
    $('m-ach').addEventListener('click', nav.onAchievements);
    let armed = false;
    const nb = $('m-new');
    nb.addEventListener('click', () => {
      if (save && !armed) {
        armed = true;
        nb.innerHTML = 'Écraser la sauvegarde ?<small>Clique encore pour confirmer</small>';
        return;
      }
      onNew();
    });
  }

  showPause(g: Game, onResume: () => void, onMenu: () => void, audio: { music: number; effects: number; onChange: (music: number, effects: number) => void }) {
    const mins = Math.floor(g.stats.time / 60);
    this.showScreen(`<div class="card">
      <h1 style="font-size:42px">Pause</h1>
      <p class="sub">La partie est sauvegardée.</p>
      <div class="stats four">
        <div><b>${g.night}</b><span>${g.phase === 'night' || g.phase === 'dusk' ? 'nuit en cours' : 'jour en cours'}</span></div>
        <div><b>${g.stats.kills}</b><span>monstres vaincus</span></div>
        <div><b>${g.villagers.filter((v) => v.job !== 'follow').length}</b><span>survivants</span></div>
        <div><b>${mins} min</b><span>de jeu</span></div>
      </div>
      <p class="sub">Score actuel : <b>${scoreOf(g).toLocaleString('fr-FR')}</b></p>
      <div class="vol">
        <label>🎵 Musique<input type="range" id="v-music" min="0" max="100" value="${Math.round(audio.music * 100)}"></label>
        <label>🔊 Effets<input type="range" id="v-sfx" min="0" max="100" value="${Math.round(audio.effects * 100)}"></label>
      </div>
      <div class="row">
        <button class="big" id="p-res">Reprendre</button>
        <button class="big alt" id="p-menu">Menu principal</button>
      </div></div>`);
    const vm = $<HTMLInputElement>('v-music');
    const vs = $<HTMLInputElement>('v-sfx');
    const change = () => audio.onChange(Number(vm.value) / 100, Number(vs.value) / 100);
    vm.addEventListener('input', change);
    vs.addEventListener('input', change);
    $('p-res').addEventListener('click', onResume);
    $('p-menu').addEventListener('click', onMenu);
  }

  showGameOver(
    g: Game,
    best: Best,
    record: boolean,
    result: { entry: ScoreEntry; rank: number },
    onRename: (name: string) => void,
    onRetry: () => void,
    onMenu: () => void,
    onScores: () => void,
  ) {
    const mins = Math.floor(g.stats.time / 60);
    const { entry, rank } = result;
    this.showScreen(`<div class="card">
      <h2>Le phare est tombé…</h2>
      ${record ? '<div class="record">Nouveau record !</div>' : ''}
      <p class="sub">Tu as tenu <b>${g.stats.nights}</b> nuit${g.stats.nights > 1 ? 's' : ''} (record : ${best.night}).</p>
      <div class="score"><span>Score</span><b>${entry.score.toLocaleString('fr-FR')}</b>
        ${rank ? `<em>${rank === 1 ? '🥇 1re place' : `${rank}e place`} au classement</em>` : `<em>Hors du top ${TOP}</em>`}</div>
      ${rank ? `<label class="name">Ton nom au classement <input id="o-name" maxlength="16" value="${entry.name}"></label>` : ''}
      <div class="stats">
        <div><b>${g.stats.kills}</b><span>monstres vaincus</span></div>
        <div><b>${g.stats.rescued}</b><span>survivants sauvés</span></div>
        <div><b>${Object.values(g.mods).reduce((a, b) => a + b, 0)}</b><span>bénédictions</span></div>
        <div><b>${mins} min</b><span>de jeu</span></div>
      </div>
      <div class="row">
        <button class="big" id="o-retry">Rejouer</button>
        <div class="duo">
          <button class="big alt small" id="o-scores">🏆 Classement</button>
          <button class="big alt small" id="o-menu">Menu</button>
        </div>
      </div></div>`);
    const name = document.getElementById('o-name') as HTMLInputElement | null;
    if (name) {
      name.addEventListener('input', () => onRename(name.value));
      // les touches tapées dans le champ ne doivent pas piloter le jeu
      name.addEventListener('keydown', (e) => e.stopPropagation());
    }
    $('o-retry').addEventListener('click', onRetry);
    $('o-menu').addEventListener('click', onMenu);
    $('o-scores').addEventListener('click', onScores);
  }

  showScores(list: ScoreEntry[], highlight: number, onBack: () => void) {
    const medal = ['🥇', '🥈', '🥉'];
    const rows = list
      .map(
        (e, i) => `<tr class="${e.id === highlight ? 'me' : ''}"><td>${medal[i] ?? i + 1}</td><td class="nm">${e.name}</td>
          <td><b>${e.score.toLocaleString('fr-FR')}</b></td><td>${e.nights}</td><td>${e.kills}</td><td>${e.rescued}</td><td class="dt">${new Date(e.date).toLocaleDateString('fr-FR')}</td></tr>`,
      )
      .join('');
    this.showScreen(`<div class="card wide board">
      <h1>Classement</h1>
      <p class="sub">Tes ${TOP} meilleures parties sur ce navigateur.</p>
      ${list.length
        ? `<table><thead><tr><th></th><th>Nom</th><th>Score</th><th>🌙 Nuits</th><th>⚔️ Monstres</th><th>🧑 Sauvés</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table>`
        : '<p class="empty">Aucune partie terminée pour l\'instant. À toi de jouer !</p>'}
      <p class="rule">Score = 1000 par nuit survécue + 10 par monstre + 150 par survivant sauvé + 500 par boss + 5 par construction.</p>
      <div class="row"><button class="big" id="s-back">Retour</button></div></div>`);
    $('s-back').addEventListener('click', onBack);
  }

  showAchievements(unlocked: Record<string, number>, onBack: () => void) {
    const n = ACHIEVEMENTS.filter((a) => unlocked[a.id]).length;
    const items = ACHIEVEMENTS.map((a) => {
      const ok = !!unlocked[a.id];
      const hidden = a.secret && !ok;
      return `<div class="ach ${ok ? 'ok' : ''}"><span class="ic">${hidden ? '❔' : a.icon}</span><div><b>${hidden ? 'Succès secret' : a.name}</b>
        <small>${hidden ? 'Continue à jouer pour le découvrir…' : a.desc}</small>${ok ? `<em>Obtenu le ${new Date(unlocked[a.id]).toLocaleDateString('fr-FR')}</em>` : ''}</div></div>`;
    }).join('');
    this.showScreen(`<div class="card wide board">
      <h1>Succès</h1>
      <div class="progress"><i style="width:${(n / ACHIEVEMENTS.length) * 100}%"></i><span>${n} / ${ACHIEVEMENTS.length}</span></div>
      <div class="achs">${items}</div>
      <div class="row"><button class="big" id="a-back">Retour</button></div></div>`);
    $('a-back').addEventListener('click', onBack);
  }

  /** annonce d'un succès débloqué pendant la partie */
  achievement(a: Achievement) {
    const box = $('achbox');
    const el = document.createElement('div');
    el.className = 'achpop';
    el.innerHTML = `<span class="ic">${a.icon}</span><div><small>Succès débloqué !</small><b>${a.name}</b><p>${a.desc}</p></div>`;
    box.appendChild(el);
    setTimeout(() => el.classList.add('out'), 4200);
    setTimeout(() => el.remove(), 4800);
  }

  private ago(ts: number): string {
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return "à l'instant";
    if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
    if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
    return `il y a ${Math.floor(s / 86400)} j`;
  }
}
