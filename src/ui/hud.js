// Interface : sélection, panneau contextuel, savoirs interdits, messages.
import { UNITS, MONSTERS, TECHS, RESOURCES, VESSELS, BUILDINGS, BRANCHES, RULES } from '../core/data.js';
import { TECH_ICONS } from './techIcons.js';
import { sigil, oil } from './sigil.js';
import { portrait, warm, Vitrine } from '../three/portraits.js';

const $ = (sel) => document.querySelector(sel);

// Côté des vignettes de recrutement et de la fiche des savoirs (px CSS).
const THUMB = 56;

const TERRAIN_NAMES = {
  deep: ['Abysses', 'Des eaux noires et sans fond.'],
  shallow: ['Hauts-fonds', 'Récifs noirs et eaux peu profondes.'],
  land: ['Basalte', 'Une roche froide, battue par la marée.'],
  mangrove: ['Mangrove morte', 'Ses racines arrêtent la marche mais protègent ceux qui s’y cachent.'],
  falaise: ['Falaise', 'Défense accrue et vue dégagée sur la brume. Il faut les Cordées pour l’escalader.'],
};

export class Hud {
  constructor(game, renderer, humanId) {
    this.game = game;
    this.renderer = renderer;
    this.me = humanId;
    this.sel = null;
    this.locked = false;
    this.panel = $('#panel');
    this.tooltip = $('#tooltip');
    this.vitrine = new Vitrine();

    const f = game.faction(humanId);
    // Les vignettes de recrutement sont prêtes avant la première cité.
    warm(Object.keys(UNITS).map((type) => this.unitSubject(type)), THUMB);
    document.documentElement.style.setProperty('--accent', f.color);
    $('#factionSigil').innerHTML = sigil(f, 40, { line: true });
    $('#factionName').textContent = f.name;
    $('#hud').classList.remove('hidden');
    $('#registreTab').onclick = () => {
      const open = $('#registre').classList.toggle('closed');
      $('#registreTab').setAttribute('aria-expanded', String(!open));
    };
    $('#minimap').addEventListener('click', (e) => this.minimapClick(e));
    setInterval(() => this.drawMinimap(), 250);
    $('#techBtn').onclick = () => this.openTech();
    $('#endTurnBtn').onclick = () => this.onEndTurn?.();
    $('#techModal').addEventListener('click', (e) => {
      if (e.target.id === 'techModal' || e.target.closest('[data-close]')) this.closeTech();
    });

    game.on((e) => this.onGameEvent(e));
    this.refresh();
  }

  get myTurn() {
    return !this.locked && this.game.current.id === this.me && !this.game.result;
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
        g.attack(sel.unit, target);
        this.select(g.units.includes(sel.unit) ? sel : null);
        return;
      }
      if (g.reachable(sel.unit).has(y * g.size + x)) {
        g.moveUnit(sel.unit, x, y);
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
    $('#stars').textContent = g.isFree(f) ? '∞' : f.stars;
    $('#income').textContent = `+${g.income(this.me)} / tour`;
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
        <div><b>${s.atk}</b>Attaque</div>
        <div><b>${s.def}</b>Défense</div>
        <div><b>${s.move}·${s.range}</b>Mvt·Portée</div>
      </div>
      <p class="flavor">${u.vessel ? 'Une coque noire sur l’eau noire. Sa portée lui permet de frapper les côtes.' : base.desc}</p>
      ${status}${capHint}${harvestNote}${sinking}
      <div class="actions">${actions}</div>`;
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
        const err = this.myTurn ? g.trainError(city, type) : 'Attends ton tour.';
        const locked = def.tech && !g.hasTech(this.me, def.tech);
        recruits += `<button class="recruit${locked ? ' locked' : ''}" data-action="train" data-arg="${type}" ${err ? `disabled title="${err}"` : ''}>
          <img class="thumb" src="${portrait(this.unitSubject(type), THUMB)}" width="${THUMB}" height="${THUMB}" alt="">
          <span class="body">
            <span class="name">${def.name}</span>
            <span class="mini">${locked ? `Nécessite ${TECHS[def.tech].name}` : `Att ${def.atk} · Déf ${def.def} · Mvt ${def.move} · Portée ${def.range}`}</span>
          </span>
          <span class="cost">${def.cost}${oil}</span>
        </button>`;
      }
      recruits += `</div><p class="note">Fidèles rattachés : ${g.unitCount(city)} / ${g.capacity(city)}</p>`;
    }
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
    const pops = Array.from({ length: city.level + 1 }, (_, i) => `<span class="${i < city.pop ? 'on' : ''}"></span>`).join('');
    return `
      <div class="vitrine"></div>
      <h2>${city.name}${city.capital ? '<small>Capitale</small>' : ''}</h2>
      ${this.ownerLine(city.owner)}
      <p>Niveau <b>${city.level}</b> · produit <b>${city.level + (city.capital ? 1 : 0)}</b> ${oil} par tour</p>
      <div class="pop">${pops}</div>
      <p class="note">Lumière : ${city.pop} / ${city.level + 1}. Chaque récolte du territoire et chaque culte croisé l’éclairent davantage.</p>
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

  act(action, arg) {
    const g = this.game;
    const sel = this.sel;
    if (!this.myTurn) return;
    if (action === 'capture') g.capture(sel.unit);
    else if (action === 'heal') g.heal(sel.unit);
    else if (action === 'sacrifice') {
      if (g.sacrifice(sel.unit)) this.toast('Le fidèle rejoint la mer. +5 huile.');
      this.select(null);
      return;
    }
    else if (action === 'upgrade') g.upgradeShip(sel.unit);
    else if (action === 'harvest') g.harvest(sel.unit);
    else if (action === 'fanal') {
      if (g.buildFanal(sel.unit)) this.toast('Un fanal s’allume.');
    } else if (action === 'port') {
      if (g.buildPort(sel.x, sel.y)) this.toast('Un port est bâti.');
    }
    else if (action === 'train') {
      const unit = g.train(sel.city, arg);
      if (unit) this.toast(`${UNITS[arg].name} rejoint ${sel.city.name}.`);
    }
    this.select(this.sel);
  }

  // ---------- Registre et mini-carte ----------

  renderRegistre() {
    const g = this.game;
    // On ne connaît que les cultes croisés en chemin.
    const met = g.faction(this.me).met;
    const known = g.factions.filter((f) => met.has(f.id));
    const rows = known.sort((a, b) => g.score(b.id) - g.score(a.id)).map((f) => {
      const pips = `<i style="background:${f.color}"></i>`.repeat(g.phares(f.id).length);
      return `<div class="reg-row${f.alive ? '' : ' dead'}">
        <div class="reg-top"><span style="color:${f.color}">${f.name}</span><b>${g.score(f.id)}</b></div>
        <div class="reg-pips">${pips || '<em>éteint</em>'}</div>
      </div>`;
    });
    const unknown = g.factions.length - known.length;
    if (unknown) rows.push(`<p class="reg-unknown">${unknown === 1 ? 'Un culte rôde' : `${unknown} cultes rôdent`} encore dans la brume.</p>`);
    $('#registreList').innerHTML = rows.join('');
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
    this.renderTech();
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

  // Arbre radial : ton sceau au centre, une branche par direction, les
  // rangs de plus en plus loin du centre. La fiche du savoir est à droite.
  renderTech() {
    const g = this.game;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const ids = Object.keys(TECHS);
    const narrow = W < 860;
    const cx = narrow ? W / 2 : (W - 360) / 2;
    const cy = narrow ? H * 0.4 : H / 2 + 16;
    const rMax = Math.max(140, Math.min(cx - 70, (narrow ? H * 0.36 : H / 2 - 110)));
    const RADII = [0, 0.3, 0.52, 0.74, 0.96].map((k) => k * rMax);
    const angle = (b) => ((-90 + b * 72) * Math.PI) / 180;
    const pos = (id) => {
      const t = TECHS[id];
      return { x: cx + Math.cos(angle(t.branch)) * RADII[t.tier], y: cy + Math.sin(angle(t.branch)) * RADII[t.tier] };
    };
    if (!this.techSel || !TECHS[this.techSel]) this.techSel = ids.find((id) => this.techState(id) === 'available') ?? ids[0];

    // Liens entre les savoirs et noms des branches.
    const links = ids.map((id) => {
      const t = TECHS[id];
      const a = t.req ? pos(t.req) : { x: cx, y: cy };
      const b = pos(id);
      const lit = this.techState(id) === 'owned';
      const color = lit ? BRANCHES[t.branch].color : 'rgba(231,226,214,0.22)';
      return `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${color}" stroke-width="1.2"/>`;
    }).join('');
    const names = BRANCHES.map((br, i) => {
      const a = angle(i);
      const r = rMax + 82;
      return `<text x="${cx + Math.cos(a) * r}" y="${cy + Math.sin(a) * r + 5}" text-anchor="middle" class="branch-name" fill="${br.color}">${br.name}</text>`;
    }).join('');
    const sky = $('#techSky');
    sky.setAttribute('viewBox', `0 0 ${W} ${H}`);
    // Cercles des paliers, au trait, autour du sceau.
    const rings = RADII.slice(1).map((r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(231,226,214,0.08)" stroke-dasharray="1 6"/>`).join('');
    sky.innerHTML = `${rings}${links}${names}<circle cx="${cx}" cy="${cy}" r="46" fill="#03090b" stroke="rgba(231,226,214,0.55)"/>`;

    const me = g.faction(this.me);
    $('#techStars').innerHTML = `<div style="position:absolute;left:${cx}px;top:${cy}px;transform:translate(-50%,-50%)">${sigil(me, 60, { line: true })}</div>`
      + ids.map((id) => {
        const t = TECHS[id];
        const p = pos(id);
        const state = this.techState(id);
        const color = BRANCHES[t.branch].color;
        const ink = state === 'owned' ? '#03090b' : state === 'available' ? color : 'rgba(231,226,214,0.38)';
        return `<button class="node ${state}${id === this.techSel ? ' selected' : ''}" data-tech="${id}" style="left:${p.x}px;top:${p.y}px;--c:${color}" aria-label="${t.name}">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="${TECH_ICONS[id]}" fill="none" stroke="${ink}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span class="price">${g.techCost(this.me, id)}</span>
          </button><span class="node-label ${state}" style="left:${p.x}px;top:${p.y}px">${t.name}</span>`;
      }).join('');
    $('#techStars').querySelectorAll('[data-tech]').forEach((b) => {
      b.onclick = () => {
        this.techSel = b.dataset.tech;
        this.renderTech();
      };
    });
    const owned = ids.filter((id) => g.hasTech(this.me, id)).length;
    $('#techCount').textContent = `${owned} savoirs sur ${ids.length} · ${g.isFree(me) ? '∞' : me.stars} huile disponible`;

    // Fiche du savoir choisi.
    const id = this.techSel;
    const t = TECHS[id];
    const color = BRANCHES[t.branch].color;
    const state = this.techState(id);
    const err = state === 'owned' ? null : g.researchError(this.me, id);
    const can = this.myTurn && !err;
    const action = state === 'owned' ? 'Déjà appris' : `Apprendre · ${g.techCost(this.me, id)} ${oil}`;
    const unlocks = this.unlocksOf(id).map((u) => `<figure>
        <img src="${portrait(u.subject, THUMB)}" width="${THUMB}" height="${THUMB}" alt="">
        <figcaption>${u.name}</figcaption>
      </figure>`).join('');
    const card = $('#techCard');
    card.style.setProperty('--c', color);
    card.innerHTML = `<div class="badge"><svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true"><path d="${TECH_ICONS[id]}" fill="none" stroke="${color}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
      <div>
        <h3>${t.name}<small class="meta">${BRANCHES[t.branch].name} · rang ${t.tier}</small></h3>
        <p>${t.desc}${t.lore ? `<em>« ${t.lore} »</em>` : ''}</p>
        ${t.req && state === 'locked' ? `<p class="note">Il faut d’abord apprendre ${TECHS[t.req].name}.</p>` : ''}
      </div>
      ${unlocks ? `<div class="unlocks"><small>Débloque</small>${unlocks}</div>` : ''}
      <button class="btn ${can ? 'btn-accent' : ''}" id="techLearn" ${can ? '' : `disabled title="${err ?? 'Attends ton tour.'}"`}>${action}</button>`;
    $('#techLearn').onclick = () => {
      if (g.research(id)) {
        this.toast(`Savoir appris : ${t.name}`);
        this.select(this.sel);
      }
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

  banner(faction) {
    const b = $('#banner');
    if (!faction) {
      b.classList.add('hidden');
      return;
    }
    b.innerHTML = `${sigil(faction, 26, { line: true })}<span>${faction.name} agissent dans la brume…</span>`;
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
      const bonus = e.city.level === 2 ? ' (+4 huile)' : e.city.level === 3 ? ' — sa lumière porte plus loin' : '';
      this.toast(`${e.city.name} atteint le niveau ${e.city.level}${bonus}.`);
    } else if (e.type === 'eliminated') {
      this.toast(`${e.faction.name} ont disparu dans les flots.`, e.faction.color);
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
      this.toast(`Tentacule abattu : +${e.amount} huile et +${e.amount} points de lumière.`, '#8fc9a0');
    } else if (e.type === 'death' && e.unit.owner === this.me) {
      if (this.sel?.unit === e.unit) this.select(null);
    }
    if (e.type === 'krakenWarn' || e.type === 'krakenStrike') this.refresh();
  }
}
