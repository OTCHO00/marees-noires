// Interface : sélection, panneau contextuel, savoirs interdits, messages.
import { UNITS, MONSTERS, TECHS, RESOURCES, VESSELS, BUILDINGS, BRANCHES, RULES, SKILLS, VETERAN_KILLS } from '../core/data.js';
import { sigil, oil } from './sigil.js';
import { portrait, warm, Vitrine } from '../three/portraits.js';
import { applyAction } from '../core/actions.js';

const $ = (sel) => document.querySelector(sel);

// Côté des vignettes de recrutement et de la fiche des savoirs (px CSS).
const THUMB = 56;
// Arbre des savoirs : colonnes, rangs, diamètre des cercles, taille du monde.
const TREE = { COL: 172, ROW: 178, TOP: 64, D: 112 };
TREE.W = TREE.COL * BRANCHES.length;
TREE.H = TREE.TOP + 3 * TREE.ROW + TREE.D + 56;
const NODE_PX = 160;
let techResize = null;

const TERRAIN_NAMES = {
  deep: ['Abysses', 'Des eaux noires et sans fond.'],
  shallow: ['Hauts-fonds', 'Récifs noirs et eaux peu profondes.'],
  land: ['Basalte', 'Une roche froide, battue par la marée.'],
  mangrove: ['Mangrove morte', 'Ses racines arrêtent la marche mais protègent ceux qui s’y cachent.'],
  falaise: ['Falaise', 'Défense accrue et vue dégagée sur la brume. Il faut les Cordées pour l’escalader.'],
};

export class Hud {
  // `spectator` : on regarde sans jouer (spectateur, rejeu, joueur éliminé).
  constructor(game, renderer, humanId, { spectator = false } = {}) {
    this.spectator = spectator;
    this.viewer = null; // culte dont le spectateur suit la vue (null : toute la carte)
    this.game = game;
    this.renderer = renderer;
    this.me = humanId;
    this.sel = null;
    this.locked = false;
    this.panel = $('#panel');
    this.tooltip = $('#tooltip');
    this.vitrine = new Vitrine();
    // Toute action du joueur passe par `dispatch` : en solo elle s'applique
    // tout de suite ; en ligne, le contrôleur la remplace pour l'envoyer au
    // serveur, qui la renverra à tous les joueurs.
    this.dispatch = (action) => applyAction(this.game, action);
    // Le rappel « Allumer le feu » au-dessus d'un sanctuaire capture d'un clic.
    renderer.onCapture = (unit) => {
      if (!this.myTurn || !game.units.includes(unit)) return;
      this.dispatch({ kind: 'capture', unit: unit.id });
      this.select(this.sel);
    };

    const f = game.faction(humanId);
    // Les vignettes de recrutement sont prêtes avant la première cité.
    warm(Object.keys(UNITS).map((type) => this.unitSubject(type)), THUMB);
    document.documentElement.style.setProperty('--accent', spectator ? '#e7e2d6' : f.color);
    $('#factionSigil').innerHTML = spectator ? '' : sigil(f, 40, { line: true });
    $('#factionName').textContent = spectator ? 'Spectateur' : f.name;
    // Un spectateur ne finit pas de tour.
    $('#endTurnBtn').classList.toggle('hidden', spectator);
    $('#hud').classList.remove('hidden');
    $('#registreTab').onclick = () => {
      const open = $('#registre').classList.toggle('closed');
      $('#registreTab').setAttribute('aria-expanded', String(!open));
    };
    $('#minimap').addEventListener('click', (e) => this.minimapClick(e));
    $('#registreList').addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (b && !b.disabled) this.act(b.dataset.action, b.dataset.arg);
    });
    setInterval(() => this.drawMinimap(), 250);
    $('#techBtn').onclick = () => this.openTech();
    this.bindTechView();
    $('#endTurnBtn').onclick = () => this.onEndTurn?.();
    $('#techModal').addEventListener('click', (e) => {
      if (e.target.id === 'techModal' || e.target.closest('[data-close]')) this.closeTech();
    });

    game.on((e) => this.onGameEvent(e));
    this.refresh();
  }

  // Un joueur éliminé continue de regarder la partie.
  setSpectator() {
    this.spectator = true;
    this.lock(true);
    document.documentElement.style.setProperty('--accent', '#e7e2d6');
    $('#factionSigil').innerHTML = '';
    $('#endTurnBtn').classList.add('hidden');
    this.refresh();
  }

  get myTurn() {
    return !this.spectator && !this.locked && this.game.current.id === this.me && !this.game.result;
  }

  lock(value) {
    this.locked = value;
    $('#endTurnBtn').disabled = value;
    if (value) this.select(null);
    this.refresh();
  }

  // ---------- Entrées ----------

  handleClick(x, y) {
    const g = this.game;
    if (!g.isExplored(this.me, x, y)) {
      this.select(null);
      return;
    }
    const sel = this.sel;
    if (this.myTurn && sel?.kind === 'unit' && sel.unit.owner === this.me && g.units.includes(sel.unit)) {
      const target = g.attackTargets(sel.unit).find((o) => o.x === x && o.y === y);
      if (target) {
        this.dispatch({ kind: 'attack', unit: sel.unit.id, target: target.id });
        this.select(g.units.includes(sel.unit) ? sel : null);
        return;
      }
      if (g.reachable(sel.unit).has(y * g.size + x)) {
        this.dispatch({ kind: 'move', unit: sel.unit.id, x, y });
        this.select(sel);
        return;
      }
    }
    const found = g.unitAt(x, y);
    const unit = found && g.unitVisibleTo(this.me, found) ? found : null;
    const city = g.cityAt(x, y);
    if (unit && !(sel?.kind === 'unit' && sel.unit === unit)) this.select({ kind: 'unit', unit });
    else if (city && !(sel?.kind === 'city' && sel.city === city)) this.select({ kind: 'city', city });
    else if (sel?.kind === 'tile' && sel.x === x && sel.y === y) this.select(null);
    else this.select({ kind: 'tile', x, y });
    this.revealSelection();
  }

  // Sur téléphone, le panneau couvre le bas de l'écran : si la sélection se
  // retrouve dessous, la caméra glisse pour la remonter dans la partie libre.
  revealSelection() {
    const s = this.sel;
    if (!s || this.panel.classList.contains('hidden') || window.innerWidth > 860) return;
    const top = this.panel.getBoundingClientRect().top;
    const x = s.unit?.x ?? s.city?.x ?? s.x;
    const y = s.unit?.y ?? s.city?.y ?? s.y;
    const p = this.renderer.project(x, 0.4, y);
    const free = Math.max(80, top);
    if (p.y > 140 && p.y < free - 100) return;
    this.renderer.revealAt(x, y, Math.round((84 + free) / 2));
  }

  handleHover(x, y, sx, sy) {
    const h = this.renderer.highlight;
    h.hover = x == null ? null : { x, y };
    const target = h.attacks.find((u) => u.x === x && u.y === y);
    if (target && this.sel?.kind === 'unit') {
      const g = this.game;
      const { damage, retaliation } = g.previewCombat(this.sel.unit, target);
      const kill = damage >= target.hp;
      this.tooltip.innerHTML = `<small>${g.stats(this.sel.unit).name} <svg class="arr" viewBox="0 0 26 12" width="18" height="9" aria-hidden="true"><path d="M0 6h24M19 1l5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg> ${g.stats(target).name}</small>
        <span>Inflige <b class="hit">${damage}</b>${kill ? ' · <b class="hit">fatal</b>' : ` · Riposte <b>${retaliation}</b>`}</span>`;
      this.tooltip.style.left = `${sx}px`;
      this.tooltip.style.top = `${sy}px`;
      this.tooltip.classList.remove('hidden');
    } else {
      this.tooltip.classList.add('hidden');
    }
  }

  // Sélectionne la prochaine unité qui peut encore agir.
  cycleUnits() {
    const ready = this.game.unitsOf(this.me).filter((u) => !u.moved || !u.attacked);
    if (!ready.length) return;
    const i = this.sel?.kind === 'unit' ? ready.indexOf(this.sel.unit) : -1;
    const u = ready[(i + 1) % ready.length];
    this.select({ kind: 'unit', unit: u });
    this.renderer.centerOn(u.x, u.y);
  }

  select(sel) {
    this.sel = sel;
    const h = this.renderer.highlight;
    h.moves = new Map();
    h.attacks = [];
    h.selected = null;
    h.selectedCity = null;
    if (sel?.kind === 'unit') {
      h.selected = sel.unit;
      if (this.myTurn && sel.unit.owner === this.me) {
        h.moves = this.game.reachable(sel.unit);
        h.attacks = this.game.attackTargets(sel.unit);
      }
    } else if (sel?.kind === 'city') {
      h.selected = sel.city;
      h.selectedCity = sel.city.id;
    } else if (sel?.kind === 'tile') {
      h.selected = { x: sel.x, y: sel.y };
    }
    this.tooltip.classList.add('hidden');
    this.refresh();
  }

  // ---------- Rendu de l'interface ----------

  refresh() {
    const g = this.game;
    const f = g.faction(this.me);
    // Le spectateur suit les réserves du culte qu'il regarde (ou de celui qui joue).
    const shown = this.spectator ? g.faction(this.viewer) ?? g.current : f;
    if (this.spectator) $('#factionName').textContent = `Spectateur · ${shown.name}`;
    $('#stars').textContent = g.isFree(shown) ? '∞' : shown.stars;
    $('#income').textContent = `+${g.income(shown.id)} / tour`;
    $('#turn').textContent = g.turn;
    // Jauge du Kraken : elle se remplit à mesure que son réveil approche.
    const n = g.krakenIn();
    $('#tide').innerHTML = n <= 1 ? 'Le Kraken <b>remue</b>' : `Kraken dans <b>${n} tours</b>`;
    $('#tideChip').classList.toggle('soon', n <= 1);
    const period = g.turn < RULES.kraken.first ? RULES.kraken.first - 1 : RULES.kraken.every;
    const fill = Math.max(0.04, Math.min(1, 1 - Math.max(0, n) / period));
    $('#tideFill').setAttribute('width', String(220 * fill));
    this.renderRegistre();
    this.drawMinimap();
    const anyReady = g.unitsOf(this.me).some((u) => !u.moved && (g.reachable(u).size || g.attackTargets(u).length || g.canCapture(u)));
    $('#endTurnBtn').classList.toggle('pulse', this.myTurn && !anyReady);
    this.renderPanel();
    if (!$('#techModal').classList.contains('hidden')) this.renderTech();
  }

  renderPanel() {
    const sel = this.sel;
    const p = this.panel;
    if (!sel) {
      p.classList.add('hidden');
      this.vitrine.stop();
      return;
    }
    p.classList.remove('hidden');
    if (sel.kind === 'unit') p.innerHTML = this.unitHtml(sel.unit);
    else if (sel.kind === 'city') p.innerHTML = this.cityHtml(sel.city);
    else p.innerHTML = this.tileHtml(sel.x, sel.y);
    // La vitrine 3D garde son modèle d'une mise à jour à l'autre.
    const slot = p.querySelector('.vitrine');
    if (slot && this.vitrine.show(this.subjectOf(sel))) slot.appendChild(this.vitrine.el);
    else {
      slot?.remove();
      this.vitrine.stop();
    }
    const owner = sel.unit?.owner ?? sel.city?.owner ?? this.game.tile(sel.x, sel.y)?.owner;
    p.style.setProperty('--panel-accent', owner != null ? this.game.faction(owner).color : 'rgba(231,226,214,0.38)');
    p.querySelectorAll('[data-action]').forEach((btn) => {
      btn.onclick = () => this.act(btn.dataset.action, btn.dataset.arg);
    });
  }

  // ---------- Modèles 3D montrés dans l'interface ----------

  unitSubject(type, owner = this.me) {
    return { kind: 'unit', type, color: this.game.faction(owner).color, skin: owner };
  }

  subjectOf(sel) {
    const g = this.game;
    if (sel.kind === 'unit') {
      const u = sel.unit;
      const color = g.faction(u.owner).color;
      return u.vessel
        ? { kind: 'vessel', type: u.vessel, color, seed: u.id, skin: u.owner }
        : { kind: 'unit', type: u.type, color, seed: u.id, skin: u.owner };
    }
    if (sel.kind === 'city') {
      const c = sel.city;
      if (c.owner == null) return { kind: c.fanal ? 'fanal' : 'sanctuary', seed: c.id };
      const f = g.faction(c.owner);
      if (c.fanal) return { kind: 'fanal', color: f.color, light: f.light, seed: c.id, skin: f.id };
      return { kind: 'city', level: c.level, capital: c.capital, color: f.color, light: f.light, seed: c.id, skin: f.id };
    }
    // Même graine que sur le plateau : la case est identique à celle de la carte.
    const t = g.tile(sel.x, sel.y);
    if (t.terrain !== 'land' && !t.resource && !t.building) return null;
    return {
      kind: 'tile',
      tile: { terrain: t.terrain, feature: t.feature, resource: t.resource, building: t.building, sink: 0, city: null },
      seed: (sel.y * g.size + sel.x) * 7 + 3,
    };
  }

  // Ce qu'un savoir permet d'obtenir, avec son modèle.
  unlocksOf(id) {
    const color = this.game.faction(this.me).color;
    const out = [];
    for (const [type, d] of Object.entries(UNITS)) if (d.tech === id) out.push({ name: d.name, subject: this.unitSubject(type) });
    const skin = this.me;
    if (id === 'navigation') {
      out.push({ name: 'Port', subject: { kind: 'tile', tile: { terrain: 'shallow', building: 'port', sink: 0, city: null }, seed: 21 } });
      out.push({ name: VESSELS.barque.name, subject: { kind: 'vessel', type: 'barque', color, skin } });
    }
    for (const [type, v] of Object.entries(VESSELS)) {
      if (v.tech === id) out.push({ name: v.name, subject: { kind: 'vessel', type, color, skin } });
    }
    if (id === 'fanaux') out.push({ name: 'Fanal', subject: { kind: 'fanal', color, light: this.game.faction(this.me).light, seed: 21, skin } });
    const land = (o) => ({ kind: 'tile', tile: { terrain: 'land', feature: null, resource: null, sink: 0, city: null, ...o }, seed: 21 });
    if (id === 'cultures') out.push({ name: 'Route', subject: land({ road: true }) });
    if (id === 'peche') out.push({ name: 'Fumoir', subject: land({ building: 'fumoir' }) });
    if (id === 'cordees') out.push({ name: 'Fonderie', subject: land({ building: 'fonderie' }) });
    for (const [res, r] of Object.entries(RESOURCES)) {
      if (r.tech !== id) continue;
      const feature = res === 'mine' || res === 'relique' ? 'falaise' : null;
      const tile = { terrain: r.water ? 'shallow' : 'land', feature, resource: res, sink: 0, city: null };
      out.push({ name: r.name, subject: { kind: 'tile', tile, seed: 21 } });
    }
    return out;
  }

  ownerLine(fid) {
    if (fid == null) return '<p class="owner">Sans culte</p>';
    return `<p class="owner">${this.game.faction(fid).name}</p>`;
  }

  unitHtml(u) {
    const g = this.game;
    const s = g.stats(u);
    const base = UNITS[u.type] ?? MONSTERS[u.type];
    const mine = u.owner === this.me;
    const title = u.vessel ? `${s.name}<small>${base.name} à bord</small>` : s.name;
    let actions = '';
    if (mine && this.myTurn) {
      if (g.canCapture(u)) {
        const city = g.cityAt(u.x, u.y);
        actions += `<button class="btn btn-accent" data-action="capture">Allumer le feu de ${city.owner == null ? 'ce sanctuaire' : city.name}</button>`;
      }
      // Récolter : seulement si la troupe se tient sur quelque chose à prendre.
      const here = g.tile(u.x, u.y);
      if (here.resource) {
        const err = g.harvestError(u);
        const r = RESOURCES[here.resource];
        actions += `<button class="btn ${err ? '' : 'btn-accent'}" data-action="harvest" ${err ? `disabled title="${err}"` : ''}>${r.water ? 'Pêcher' : 'Récolter'} · +${r.pop} point${r.pop > 1 ? 's' : ''}</button>`;
      }
      if (g.hasTech(u.owner, 'fanaux') && !u.vessel && here.city == null) {
        const err = g.fanalError(u);
        actions += `<button class="btn" data-action="fanal" ${err ? `disabled title="${err}"` : ''}>Élever un fanal · ${BUILDINGS.fanal.cost} ${oil}</button>`;
      }
      if (g.canExplore(u)) actions += '<button class="btn btn-accent" data-action="explore">Fouiller la ruine</button>';
      if (g.canPromote(u)) actions += '<button class="btn btn-accent" data-action="promote">Promouvoir · vétéran</button>';
      if (g.canHeal(u)) actions += '<button class="btn" data-action="heal">Veiller</button>';
      if (g.canSacrifice(u)) actions += `<button class="btn" data-action="sacrifice">Sacrifier · +5 ${oil}</button>`;
      const next = u.vessel && VESSELS[u.vessel].next;
      if (next) {
        const err = g.upgradeError(u);
        actions += `<button class="btn" data-action="upgrade" ${err ? `disabled title="${err}"` : ''}>${VESSELS[next].name} · ${VESSELS[next].cost} ${oil}</button>`;
      }
    }
    let status = '';
    if (mine && this.myTurn) {
      if (u.moved && u.attacked) status = '<p class="note">Sa lanterne faiblit : il a agi ce tour.</p>';
      else if (u.moved) status = '<p class="note">Déplacé — peut encore attaquer.</p>';
      else if (u.attacked) status = '<p class="note">A frappé — peut encore se replier.</p>';
    }
    const city = g.cityAt(u.x, u.y);
    const capHint = mine && city && city.owner !== this.me && u.moved && !u.vessel
      ? '<p class="note">Reste ici jusqu’au prochain tour pour allumer le feu du culte.</p>' : '';
    const here = g.tile(u.x, u.y);
    const harvestNote = mine && this.myTurn && here.resource && g.harvestError(u)
      ? `<p class="note">${g.harvestError(u)}</p>` : '';
    const sinking = g.krakenZone?.tiles.some((t) => t.x === u.x && t.y === u.y)
      ? '<p class="note warn">Des remous sous lui : le Kraken frappera ici au prochain tour.</p>' : '';
    return `
      <div class="vitrine"></div>
      <h2>${title}</h2>
      ${this.ownerLine(u.owner)}
      <div class="hpbar"><div style="width:${(u.hp / s.maxHp) * 100}%"></div></div>
      <div class="stats">
        <div><b>${u.hp}</b>PV</div>
        ${s.damage != null ? `<div><b>${s.damage}</b>Dégâts</div>` : `<div><b>${s.atk}</b>Attaque</div>`}
        <div><b>${s.def}</b>Défense</div>
        <div><b>${s.move}·${s.range}</b>Mvt·Portée</div>
      </div>
      <p class="flavor">${u.vessel ? 'Une coque noire sur l’eau noire. Sa portée lui permet de frapper les côtes.' : base.desc}</p>
      ${this.skillsHtml(u)}
      ${status}${capHint}${harvestNote}${sinking}
      <div class="actions">${actions}</div>`;
  }

  // Compétences et rang de vétéran d'une unité.
  skillsHtml(u) {
    const skills = u.vessel ? [] : (UNITS[u.type]?.skills ?? []);
    const chips = skills.map((k) => `<span class="chip" title="${SKILLS[k][1]}">${SKILLS[k][0]}</span>`);
    if (u.veteran) chips.unshift('<span class="chip vet">Vétéran</span>');
    else if (UNITS[u.type]) chips.push(`<span class="chip faint" title="Trois victoires pour passer vétéran (+5 PV)">${Math.min(u.kills ?? 0, VETERAN_KILLS)} / ${VETERAN_KILLS} victoires</span>`);
    return chips.length ? `<div class="chips">${chips.join('')}</div>` : '';
  }

  // Choix de récompense en attente pour un phare qui a grandi.
  rewardHtml(city) {
    const g = this.game;
    const options = g.rewardOptions(city);
    if (!options.length || city.owner !== this.me) return '';
    const can = this.myTurn;
    return `<h3>Le phare grandit : choisis</h3><div class="rewards">${options.map((o) => `
      <button class="reward" data-action="reward" data-arg="${o.id}" ${can ? '' : 'disabled title="Attends ton tour."'}>
        <span class="name">${o.name}</span><span class="mini">${o.desc}</span>
      </button>`).join('')}</div>`;
  }

  cityHtml(city) {
    const g = this.game;
    if (city.owner == null) {
      return `<div class="vitrine"></div><h2>${city.fanal ? 'Fanal éteint' : 'Sanctuaire'}</h2>${this.ownerLine(null)}
        <p class="flavor">Une lanterne éteinte sous une voûte de pierre. Amène un fidèle ici et reste un tour pour y allumer le feu de ton culte.</p>`;
    }
    const mine = city.owner === this.me;
    let recruits = '';
    if (mine) {
      recruits = '<h3>Appeler un fidèle</h3><div class="recruits">';
      for (const [type, def] of Object.entries(UNITS)) {
        if (def.special || (def.cult != null && def.cult !== this.me)) continue;
        const err = this.myTurn ? g.trainError(city, type) : 'Attends ton tour.';
        const locked = def.tech && !g.hasTech(this.me, def.tech);
        recruits += `<button class="recruit${locked ? ' locked' : ''}" data-action="train" data-arg="${type}" ${err ? `disabled title="${err}"` : ''}>
          <img class="thumb" src="${portrait(this.unitSubject(type), THUMB)}" width="${THUMB}" height="${THUMB}" alt="">
          <span class="body">
            <span class="name">${def.name}</span>
            <span class="mini">${locked ? `Nécessite ${TECHS[def.tech].name}` : `${def.damage != null ? `Dégâts ${def.damage}` : `Att ${def.atk}`} · Déf ${def.def} · Mvt ${def.move} · Portée ${def.range}`}</span>
          </span>
          <span class="cost">${def.cost}${oil}</span>
        </button>`;
      }
      recruits += `</div><p class="note">Fidèles rattachés : ${g.unitCount(city)} / ${g.capacity(city)}</p>`;
    }
    // Ambassade dans la capitale d'un autre culte.
    let embassy = '';
    if (!mine && city.capital && g.faction(this.me).met.has(city.owner)) {
      const err = this.myTurn ? g.embassyError(city.id) : 'Attends ton tour.';
      embassy = city.embassies.includes(this.me)
        ? '<p class="note">Ton ambassade veille ici.</p>'
        : `<div class="actions"><button class="btn" data-action="embassy" ${err ? `disabled title="${err}"` : ''}>Bâtir une ambassade · ${BUILDINGS.ambassade.cost} ${oil}</button></div>`;
    }
    const extras = [
      city.workshop && 'Atelier', city.wall && 'Remparts',
      city.monuments && `${city.monuments} monument${city.monuments > 1 ? 's' : ''}`,
      city.embassies.length && `${city.embassies.length} ambassade${city.embassies.length > 1 ? 's' : ''}`,
    ].filter(Boolean);
    // Un fanal ne grandit pas : ses récoltes nourrissent le phare le plus proche.
    if (city.fanal) {
      const home = g.phareOf(city);
      return `
        <div class="vitrine"></div>
        <h2>${city.name}<small>Fanal</small></h2>
        ${this.ownerLine(city.owner)}
        <p class="flavor">Un petit phare de pierre. Il tient le territoire alentour et accueille un fidèle.</p>
        ${home ? `<p class="note">Ses récoltes éclairent ${home.name}.</p>` : ''}
        ${recruits}`;
    }
    const pops = Array.from({ length: g.growthNeeded(city) }, (_, i) => `<span class="${i < city.pop ? 'on' : ''}"></span>`).join('');
    return `
      <div class="vitrine"></div>
      <h2>${city.name}${city.capital ? '<small>Capitale</small>' : ''}</h2>
      ${this.ownerLine(city.owner)}
      <p>Niveau <b>${city.level}</b> · produit <b>${city.level + (city.capital ? 1 : 0)}</b> ${oil} par tour</p>
      <div class="pop">${pops}</div>
      <p class="note">Lumière : ${city.pop} / ${g.growthNeeded(city)}. Chaque récolte du territoire et chaque culte croisé l’éclairent davantage.</p>
      ${extras.length ? `<div class="chips">${extras.map((x) => `<span class="chip">${x}</span>`).join('')}</div>` : ''}
      ${this.rewardHtml(city)}
      ${embassy}
      ${recruits}`;
  }

  tileHtml(x, y) {
    const g = this.game;
    const t = g.tile(x, y);
    const [name, desc] = t.blocked
      ? ['Le cœur du Cratère', 'Le Dormeur rêve ici. Aucune coque n’ose s’en approcher.']
      : TERRAIN_NAMES[t.feature ?? t.terrain];
    let body = '';
    if (t.resource) {
      const r = RESOURCES[t.resource];
      const lacks = r.tech && !g.hasTech(this.me, r.tech) ? ` Nécessite ${TECHS[r.tech].name}.` : '';
      const regrow = t.regrowAt > g.turn ? ` Repousse dans ${t.regrowAt - g.turn} tour${t.regrowAt - g.turn > 1 ? 's' : ''}.` : '';
      body += `<h3>${r.name}</h3>
        <p class="flavor">${r.desc}</p>
        <p>+${r.pop} point${r.pop > 1 ? 's' : ''} de lumière${r.regrow ? ` · repousse en ${r.regrow} tours` : ''}</p>
        <p class="note">${r.water ? 'Amène un bateau ici' : 'Amène une troupe ici'} : au tour suivant, elle pourra ${r.water ? 'pêcher' : 'récolter'}.${lacks}${regrow}</p>`;
    }
    if (t.ruin) {
      body += `<h3>Ruine</h3><p class="note">Amène une troupe ici et fouille : de l’huile, un savoir oublié, un fidèle, une carte ou de la lumière.</p>`;
    }
    if (t.building === 'fumoir' || t.building === 'fonderie') {
      body += `<h3>${BUILDINGS[t.building].name}</h3><p class="note">${BUILDINGS[t.building].desc}</p>`;
    }
    if (t.road) body += '<p class="note">Une route : dans ton territoire, on y avance deux fois plus vite.</p>';
    // Ce que l'on peut bâtir sur une terre nue de son territoire.
    if (t.terrain === 'land' && t.owner === this.me && t.city == null && this.myTurn) {
      const options = [];
      if (!t.road && g.hasTech(this.me, BUILDINGS.route.tech)) options.push(['road', null, `Tracer une route · ${BUILDINGS.route.cost}`, g.roadError(x, y)]);
      for (const type of ['fumoir', 'fonderie']) {
        if (!g.hasTech(this.me, BUILDINGS[type].tech) || t.building) continue;
        const n = g.comboCount(x, y, type) * BUILDINGS[type].per;
        options.push(['build', type, `${BUILDINGS[type].name} (+${n}) · ${BUILDINGS[type].cost}`, g.buildError(x, y, type)]);
      }
      if (options.length) {
        body += `<div class="actions">${options.map(([kind, type, label, err]) =>
          `<button class="btn" data-action="${kind}" ${type ? `data-arg="${type}"` : ''} ${err ? `disabled title="${err}"` : ''}>${label} ${oil}</button>`).join('')}</div>`;
      }
    }
    if (t.building === 'port') {
      body += `<h3>Port</h3><p class="note">Tes fidèles embarquent ici, et leurs bateaux y montent en rang.</p>`;
    } else if (t.terrain === 'shallow' && t.owner === this.me) {
      const err = this.myTurn ? g.portError(x, y) : 'Attends ton tour.';
      body += `<div class="actions"><button class="btn" data-action="port" ${err ? `disabled title="${err}"` : ''}>Construire un port · ${BUILDINGS.port.cost} ${oil}</button></div>
        ${err ? `<p class="note">${err}</p>` : ''}`;
    }
    const kraken = g.krakenZone?.tiles.some((z) => z.x === x && z.y === y)
      ? '<p class="note warn">Des remous : le Kraken frappera ici au prochain tour.</p>' : '';
    return `<div class="vitrine"></div><h2>${name}</h2>${t.owner != null ? this.ownerLine(t.owner) : ''}<p class="flavor">${desc}</p>${kraken}${body}`;
  }

  // Boutons du panneau : chacun devient une action (voir core/actions.js).
  act(action, arg) {
    const sel = this.sel;
    if (!this.myTurn) return;
    const unit = sel?.unit?.id;
    if (action === 'port' || action === 'road') this.dispatch({ kind: action, x: sel.x, y: sel.y });
    else if (action === 'build') this.dispatch({ kind: 'build', x: sel.x, y: sel.y, type: arg });
    else if (action === 'train') this.dispatch({ kind: 'train', city: sel.city.id, type: arg });
    else if (action === 'reward') this.dispatch({ kind: 'reward', city: sel.city.id, choice: arg });
    else if (action === 'embassy') this.dispatch({ kind: 'embassy', city: sel.city.id });
    else if (['propose', 'war'].includes(action)) this.dispatch({ kind: action, to: Number(arg) });
    else if (['accept', 'decline'].includes(action)) this.dispatch({ kind: action, from: Number(arg) });
    else this.dispatch({ kind: action, unit });
    if (action === 'sacrifice') this.select(null);
    else this.select(this.sel);
  }

  // ---------- Registre et mini-carte ----------

  renderRegistre() {
    const g = this.game;
    // On ne connaît que les cultes croisés en chemin.
    const met = g.faction(this.me).met;
    const known = g.factions.filter((f) => this.spectator || met.has(f.id));
    const me = g.faction(this.me);
    const rows = known.sort((a, b) => g.score(b.id) - g.score(a.id)).map((f) => {
      const pips = `<i style="background:${f.color}"></i>`.repeat(g.phares(f.id).length);
      return `<div class="reg-row${f.alive ? '' : ' dead'}">
        <div class="reg-top"><span style="color:${f.color}">${f.name}</span><b>${g.score(f.id)}</b></div>
        <div class="reg-pips">${pips || '<em>éteint</em>'}</div>
        ${f.id !== this.me && f.alive && !this.spectator ? this.diplomacyHtml(me, f) : ''}
      </div>`;
    });
    const unknown = g.factions.length - known.length;
    if (unknown) rows.push(`<p class="reg-unknown">${unknown === 1 ? 'Un culte rôde' : `${unknown} cultes rôdent`} encore dans la brume.</p>`);
    $('#registreList').innerHTML = rows.join('');
  }

  // État des relations avec un culte croisé, et ce que l'on peut lui proposer.
  diplomacyHtml(me, f) {
    const g = this.game;
    const can = this.myTurn;
    const btn = (action, label, accent = false) =>
      `<button class="link-btn${accent ? ' accent' : ''}" data-action="${action}" data-arg="${f.id}" ${can ? '' : 'disabled'}>${label}</button>`;
    if (g.atPeace(me.id, f.id)) return `<div class="reg-dip"><span class="peace">En paix</span>${btn('war', 'Rompre')}</div>`;
    if (me.proposals.has(f.id)) return `<div class="reg-dip"><span>Propose la paix</span>${btn('accept', 'Accepter', true)}${btn('decline', 'Refuser')}</div>`;
    if (f.proposals.has(me.id)) return '<div class="reg-dip"><span>Paix proposée…</span></div>';
    return `<div class="reg-dip"><span class="war">Hostile</span>${btn('propose', 'Proposer la paix')}</div>`;
  }

  minimapLayout() {
    const c = $('#minimap');
    const size = this.game.size;
    const s = Math.min((c.width - 16) / size, ((c.height - 12) * 2) / size);
    return { s, ox: c.width / 2, oy: (c.height - (size * s) / 2) / 2 };
  }

  drawMinimap() {
    const c = $('#minimap');
    if (!c || $('#hud').classList.contains('hidden')) return;
    const g = this.game;
    const ctx = c.getContext('2d');
    const { s, ox, oy } = this.minimapLayout();
    const at = (x, y) => [ox + ((x - y) * s) / 2, oy + ((x + y) * s) / 4 + s / 4];
    ctx.fillStyle = '#05090a';
    ctx.fillRect(0, 0, c.width, c.height);
    const diamond = (x, y, k = 1) => {
      const [px, py] = at(x, y);
      ctx.beginPath();
      ctx.moveTo(px, py - (s / 4) * k);
      ctx.lineTo(px + (s / 2) * k, py);
      ctx.lineTo(px, py + (s / 4) * k);
      ctx.lineTo(px - (s / 2) * k, py);
      ctx.closePath();
    };
    for (const t of g.tiles) {
      if (!this.renderer.visible(t.x, t.y)) continue;
      diamond(t.x, t.y, 1.04);
      ctx.fillStyle = t.terrain === 'land' ? (t.owner != null ? g.faction(t.owner).color + '55' : '#2a3a36') : t.terrain === 'shallow' ? '#14302e' : '#0b181b';
      if (t.terrain === 'land' && t.owner != null) {
        ctx.fill();
        ctx.fillStyle = '#1F2E2B88';
      }
      ctx.fill();
    }
    for (const city of g.cities) {
      if (!this.renderer.visible(city.x, city.y)) continue;
      const [px, py] = at(city.x, city.y);
      ctx.fillStyle = city.owner != null ? g.faction(city.owner).color : '#8FA3A0';
      ctx.beginPath();
      ctx.arc(px, py, city.owner != null ? 2.8 : 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Zone visible à l'écran.
    const v = this.renderer.stage.view;
    const [vx, vy] = at(v.target.x, v.target.z);
    const k = v.zoom * s * 0.55;
    ctx.strokeStyle = '#e7e2d6';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(vx - k * 1.6, vy - k * 0.8, k * 3.2, k * 1.6);
  }

  minimapClick(e) {
    const c = $('#minimap');
    const r = c.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * c.width;
    const my = ((e.clientY - r.top) / r.height) * c.height;
    const { s, ox, oy } = this.minimapLayout();
    const dx = (mx - ox) / (s / 2);
    const dy = (my - oy - s / 4) / (s / 4);
    const x = Math.round((dx + dy) / 2);
    const y = Math.round((dy - dx) / 2);
    if (this.game.tile(x, y)) this.renderer.centerOn(x, y);
  }

  // ---------- Savoirs interdits : constellations ----------

  openTech() {
    $('#techModal').classList.remove('hidden');
    this.techZoom = null;
    this.renderTech();
  }

  // Le modèle 3D qui représente un savoir : ce qu'il débloque (une unité, un
  // bateau, une ressource…), ou, à défaut, ce qu'il évoque.
  techHero(id) {
    const list = this.unlocksOf(id);
    const pick = list.find((u) => u.subject.kind === 'unit')
      ?? list.find((u) => u.subject.kind === 'vessel')
      ?? list.findLast((u) => u.subject.tile?.resource)
      ?? list[0];
    if (pick) return pick.subject;
    const f = this.game.faction(this.me);
    const city = (level, o = {}) => ({ kind: 'city', level, capital: true, color: f.color, light: f.light, seed: 5, skin: this.me, ...o });
    return {
      chant: this.unitSubject('gardien'),
      greniers: { kind: 'tile', tile: { terrain: 'land', feature: null, resource: 'ferme', sink: 0, city: null }, seed: 21 },
      processions: this.unitSubject('acolyte'),
      grandphare: city(5),
      liturgie: city(1),
      diplomatie: city(2, { capital: false, seed: 9 }),
      sacrifice: this.unitSubject('acolyte'),
    }[id];
  }

  // Le médaillon : le modèle cadré de près, le cercle rogne les coins.
  techImage(id) {
    return portrait({ ...this.techHero(id), zoom: 1.3 }, NODE_PX);
  }

  // Zone libre pour l'arbre : tout l'écran sauf l'en-tête et la fiche.
  techRegion() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (W <= 860) return { x: 8, y: 96, w: W - 16, h: H * 0.5 - 104 };
    const right = $('#techCard').getBoundingClientRect().left || W - 400;
    return { x: 32, y: 132, w: right - 64, h: H - 160 };
  }

  fitTech() {
    const r = this.techRegion();
    const s = Math.min(1.4, Math.max(0.3, Math.min(r.w / TREE.W, r.h / TREE.H)));
    this.techZoom = { s, x: r.x + (r.w - TREE.W * s) / 2, y: r.y + (r.h - TREE.H * s) / 2 };
    this.applyTechZoom();
  }

  zoomTech(f, cx, cy) {
    const z = this.techZoom;
    const s = Math.min(2.4, Math.max(0.3, z.s * f));
    z.x = cx - ((cx - z.x) * s) / z.s;
    z.y = cy - ((cy - z.y) * s) / z.s;
    z.s = s;
    this.applyTechZoom();
  }

  applyTechZoom() {
    const z = this.techZoom;
    $('#techWorld').style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`;
  }

  bindTechView() {
    const view = $('#techView');
    // Affectations directes (et non addEventListener) : une nouvelle partie
    // remplace les gestionnaires de la précédente au lieu de s'y ajouter.
    view.onwheel = (e) => {
      e.preventDefault();
      this.zoomTech(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    view.onpointerdown = (e) => {
      if (e.button !== 0) return;
      this.techDrag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId };
    };
    view.onpointermove = (e) => {
      const d = this.techDrag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) < 5) return;
      if (!d.moved) view.setPointerCapture(e.pointerId);
      d.moved = true;
      view.classList.add('dragging');
      this.techZoom.x += dx;
      this.techZoom.y += dy;
      d.x = e.clientX;
      d.y = e.clientY;
      this.applyTechZoom();
    };
    const end = () => {
      view.classList.remove('dragging');
      // Le clic qui suit un glissé ne choisit pas de savoir.
      setTimeout(() => (this.techDrag = null), 0);
    };
    view.onpointerup = end;
    view.onpointercancel = end;
    document.querySelector('.techsky-zoom').onclick = (e) => {
      const b = e.target.closest('[data-zoom]');
      if (!b) return;
      if (b.dataset.zoom === 'fit') return this.fitTech();
      const r = this.techRegion();
      this.zoomTech(b.dataset.zoom === 'in' ? 1.25 : 0.8, r.x + r.w / 2, r.y + r.h / 2);
    };
    window.removeEventListener('resize', techResize);
    techResize = () => {
      if (!$('#techModal').classList.contains('hidden')) this.fitTech();
    };
    window.addEventListener('resize', techResize);
  }

  closeTech() {
    $('#techModal').classList.add('hidden');
  }

  techState(id) {
    const g = this.game;
    if (g.hasTech(this.me, id)) return 'owned';
    const req = TECHS[id].req;
    return !req || g.hasTech(this.me, req) ? 'available' : 'locked';
  }

  // Arbre des savoirs : une colonne par branche, les rangs de plus en plus
  // profonds. Un savoir à portée montre ce qu'il débloque (son modèle 3D) ;
  // les autres restent des cercles noirs. Molette pour zoomer, glisser pour
  // se déplacer. La fiche du savoir choisi est à droite.
  renderTech() {
    const g = this.game;
    const ids = Object.keys(TECHS);
    if (!this.techSel || !TECHS[this.techSel]) this.techSel = ids.find((id) => this.techState(id) === 'available') ?? ids[0];
    const { COL, ROW, TOP, D, W, H } = TREE;
    const pos = (id) => {
      const t = TECHS[id];
      return { x: COL * (t.branch + 0.5), y: TOP + (t.tier - 1) * ROW + D / 2 };
    };
    const world = $('#techWorld');
    world.style.width = `${W}px`;
    world.style.height = `${H}px`;

    // Liens : du nom de la branche au premier rang, puis de rang en rang.
    const links = ids.map((id) => {
      const t = TECHS[id];
      const b = pos(id);
      const y1 = t.req ? pos(t.req).y + D / 2 + 46 : TOP - 30;
      // Appris : trait plein ; à portée : trait pâle ; caché : pointillés.
      const state = this.techState(id);
      const lit = state !== 'locked';
      const color = lit ? BRANCHES[t.branch].color : 'rgba(231,226,214,0.18)';
      const alpha = state === 'available' ? 0.45 : 1;
      return `<line x1="${b.x}" y1="${y1}" x2="${b.x}" y2="${b.y - D / 2 - 8}" stroke="${color}" stroke-opacity="${alpha}" stroke-width="${lit ? 1.6 : 1}"${lit ? '' : ' stroke-dasharray="2 6"'}/>`;
    }).join('');
    const sky = $('#techSky');
    sky.setAttribute('viewBox', `0 0 ${W} ${H}`);
    sky.innerHTML = links;

    const heads = BRANCHES.map((br, i) => `<div class="branch-head" style="left:${COL * (i + 0.5)}px;--c:${br.color}">${br.name}</div>`).join('');
    const nodes = ids.map((id) => {
      const t = TECHS[id];
      const p = pos(id);
      const state = this.techState(id);
      const sel = id === this.techSel ? ' selected' : '';
      const at = `left:${p.x}px;top:${p.y}px;--d:${D}px;--c:${BRANCHES[t.branch].color}`;
      if (state === 'locked') {
        return `<button class="node locked${sel}" data-tech="${id}" style="${at}" aria-label="${t.name} (caché)"><span>${t.name}</span></button>`;
      }
      const img = this.techImage(id);
      const sub = state === 'owned' ? 'Appris' : `${g.techCost(this.me, id)} ${oil}`;
      return `<button class="node ${state}${sel}" data-tech="${id}" style="${at}" aria-label="${t.name}">${img ? `<img src="${img}" alt="">` : ''}</button>
        <span class="node-name ${state}" style="${at}">${t.name}<small>${sub}</small></span>`;
    }).join('');
    $('#techStars').innerHTML = heads + nodes;
    $('#techStars').querySelectorAll('[data-tech]').forEach((b) => {
      b.onclick = () => {
        if (this.techDrag?.moved) return;
        this.techSel = b.dataset.tech;
        this.renderTech();
      };
    });
    if (!this.techZoom) this.fitTech();
    const me = g.faction(this.me);
    const owned = ids.filter((id) => g.hasTech(this.me, id)).length;
    $('#techCount').textContent = `${owned} savoirs sur ${ids.length} · ${g.isFree(me) ? '∞' : me.stars} huile disponible`;

    // Fiche du savoir choisi.
    const id = this.techSel;
    const t = TECHS[id];
    const color = BRANCHES[t.branch].color;
    const state = this.techState(id);
    const err = state === 'owned' ? null : g.researchError(this.me, id);
    const can = state !== 'owned' && this.myTurn && !err;
    const action = state === 'owned' ? 'Déjà appris' : `Apprendre · ${g.techCost(this.me, id)} ${oil}`;
    const unlocks = this.unlocksOf(id).map((u) => `<figure>
        <img src="${portrait(u.subject, THUMB)}" width="${THUMB}" height="${THUMB}" alt="">
        <figcaption>${u.name}</figcaption>
      </figure>`).join('');
    const card = $('#techCard');
    card.style.setProperty('--c', color);
    const hero = state === 'locked' ? null : this.techImage(id);
    card.innerHTML = `<div class="badge${hero ? '' : ' locked'}">${hero ? `<img src="${hero}" alt="">` : ''}</div>
      <div>
        <h3>${t.name}<small class="meta">${BRANCHES[t.branch].name} · rang ${t.tier}</small></h3>
        <p>${t.desc}${t.lore ? `<em>« ${t.lore} »</em>` : ''}</p>
        ${t.req && state === 'locked' ? `<p class="note">Il faut d’abord apprendre ${TECHS[t.req].name}.</p>` : ''}
      </div>
      ${unlocks ? `<div class="unlocks"><small>Débloque</small>${unlocks}</div>` : ''}
      <button class="btn ${can ? 'btn-accent' : ''}" id="techLearn" ${can ? '' : `disabled title="${err ?? 'Attends ton tour.'}"`}>${action}</button>`;
    $('#techLearn').onclick = () => {
      this.dispatch({ kind: 'research', tech: id });
      this.select(this.sel);
    };
  }

  // ---------- Messages ----------

  toast(text, color) {
    const el = document.createElement('div');
    el.className = 'toast';
    if (color) el.style.setProperty('--c', color);
    el.textContent = text;
    const box = $('#toasts');
    box.appendChild(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 3600);
    setTimeout(() => el.remove(), 4100);
  }

  // Bandeau du tour des autres ; `text` remplace la phrase par défaut.
  banner(faction, text) {
    const b = $('#banner');
    if (!faction) {
      b.classList.add('hidden');
      return;
    }
    b.innerHTML = `${sigil(faction, 26, { line: true })}<span>${text ?? `${faction.name} agissent dans la brume…`}</span>`;
    b.classList.remove('hidden');
  }

  onGameEvent(e) {
    const g = this.game;
    const seen = (x, y) => g.isExplored(this.me, x, y);
    if (e.type === 'capture') {
      const who = g.faction(e.unit.owner);
      if (e.unit.owner === this.me) this.toast(`${e.city.name} brûle désormais de ta flamme.`, who.color);
      else if (e.previous === this.me) this.toast(`${who.name} ont pris ${e.city.name}.`, who.color);
      else if (seen(e.city.x, e.city.y)) this.toast(`${who.name} s’emparent de ${e.city.name}.`, who.color);
    } else if (e.type === 'levelup' && e.city.owner === this.me) {
      this.toast(`${e.city.name} atteint le niveau ${e.city.level} : choisis sa récompense dans son panneau.`);
    } else if (e.type === 'eliminated') {
      this.toast(`${e.faction.name} ont disparu dans les flots.`, e.faction.color);
    } else if (e.type === 'ruin' && e.unit.owner === this.me) {
      const text = { huile: '+10 huile', savoir: `un savoir oublié : ${TECHS[e.tech]?.name}`, fidele: 'un fidèle égaré', carte: 'une vieille carte des environs', lumiere: '+3 points de lumière' }[e.reward];
      this.toast(`Dans la ruine : ${text}.`);
    } else if (e.type === 'promote' && e.unit.owner === this.me) {
      this.toast(`${g.stats(e.unit).name} devient vétéran.`);
    } else if (e.type === 'propose' && e.to.id === this.me) {
      this.toast(`${e.from.name} te proposent la paix (voir le registre).`, e.from.color);
    } else if (e.type === 'peace' && (e.a.id === this.me || e.b.id === this.me)) {
      const other = e.a.id === this.me ? e.b : e.a;
      this.toast(`Paix conclue avec ${other.name}.`, other.color);
    } else if (e.type === 'decline' && e.from.id === this.me) {
      this.toast(`${e.by.name} refusent la paix.`, e.by.color);
    } else if (e.type === 'war' && (e.a.id === this.me || e.b.id === this.me)) {
      const other = e.a.id === this.me ? e.b : e.a;
      this.toast(`La paix avec ${other.name} est rompue.`, '#e58c7a');
    } else if (e.type === 'embassy' && e.city.owner === this.me) {
      this.toast(`${e.faction.name} ouvrent une ambassade à ${e.city.name}.`, e.faction.color);
    } else if (e.type === 'research' && e.faction.id === this.me) {
      this.toast(`Savoir appris : ${TECHS[e.tech].name}`);
    } else if (e.type === 'train' && e.unit?.owner === this.me && e.city?.name) {
      this.toast(`${UNITS[e.unit.type]?.name ?? 'Un fidèle'} rejoint ${e.city.name}.`);
    } else if (e.type === 'build' && g.current.id === this.me) {
      const text = { port: 'Un port est bâti.', fanal: 'Un fanal s’allume.', route: 'Une route est tracée.', fumoir: `Le fumoir fume : +${e.amount} lumière.`, fonderie: `La fonderie rougeoie : +${e.amount} lumière.` }[e.kind];
      if (text) this.toast(text);
    } else if (e.type === 'meet' && e.faction.id === this.me) {
      this.toast(`Tu croises ${e.other.name}. Tes phares gagnent ${RULES.meetBonus} point de lumière.`, e.other.color);
    } else if (e.type === 'krakenWarn') {
      const near = e.zone.tiles.some((t) => seen(t.x, t.y));
      this.toast(near ? 'Des remous agitent la baie : le Kraken y frappera au prochain tour.' : 'Le Kraken remue quelque part sous la brume.', '#9fc3c9');
    } else if (e.type === 'krakenStrike') {
      const mine = e.hit.filter((u) => u.owner === this.me).length;
      if (mine) this.toast(`Le Kraken frappe : ${mine} de tes fidèles ${mine > 1 ? 'sont touchés' : 'est touché'}.`, '#e58c7a');
      else if (e.zone.tiles.some((t) => seen(t.x, t.y))) this.toast('Le Kraken surgit de la baie.', '#9fc3c9');
    } else if (e.type === 'krakenReward' && e.unit.owner === this.me) {
      this.toast(`Tentacule abattu : +${e.amount} huile.`, '#8fc9a0');
    } else if (e.type === 'death' && e.unit.owner === this.me) {
      if (this.sel?.unit === e.unit) this.select(null);
    }
    if (['krakenWarn', 'krakenStrike', 'propose', 'peace', 'decline', 'war', 'levelup'].includes(e.type)) this.refresh();
  }
}
