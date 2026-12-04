// Moteur de règles. Aucune dépendance au DOM : tout est testable sous Node.
import { generateMap, chebyshev } from './map.js';
import {
  FACTIONS, KRAKEN, UNITS, MONSTERS, VESSELS, RESOURCES, BUILDINGS, TECHS, CITY_NAMES, RULES,
  CITY_REWARDS, RUIN_REWARDS, VETERAN_KILLS,
} from './data.js';
import { createRng } from './rng.js';

const TECH_BASE_COST = [0, 4, 6, 9, 14];

export class Game {
  constructor({
    size = 16, players = [{ faction: 0, human: true }, { faction: 1 }], seed, sandbox = false, reveal = false, mapType = 'archipel',
    online = false,
  } = {}) {
    this.seed = seed ?? Math.floor(Math.random() * 1e9);
    // En ligne, la partie continue quand un joueur est éliminé (il regarde).
    this.online = online;
    // Bac à sable : le joueur humain ne paie rien et n'a pas de limite de
    // fidèles par cité. Carte révélée : il voit toute la carte dès le début.
    this.sandbox = sandbox;
    this.rng = createRng(this.seed ^ 0x9e3779b9);
    // Hasard réservé à l'IA : seul celui qui la fait jouer (le serveur) s'en
    // sert, si bien que les règles restent identiques chez tous les joueurs.
    this.aiRng = createRng(this.seed ^ 0x85ebca6b);
    const map = generateMap({ size, factions: players.length, seed: this.seed, type: mapType });
    this.mapType = map.type;
    this.heart = map.heart; // cœur interdit du Cratère (cases `blocked`), sinon nul
    this.size = size;
    this.tiles = map.tiles;
    this.cities = [];
    this.units = [];
    this.nextId = 1;
    this.turn = 1;
    this.currentIndex = 0;
    this.result = null;
    this.nextKraken = RULES.kraken.first;
    this.krakenZone = null; // zone annoncée par les remous, frappée au tour suivant
    this.listeners = new Set();
    this.names = this.rng.shuffle([...CITY_NAMES]);
    for (const t of this.tiles) {
      t.sink = 0; // vestige de l'ancienne marée, toujours nul : le rendu s'en sert encore
      t.building = null;
      t.regrowAt = 0;
      t.road = false;
      t.ruin = !!t.ruin;
    }
    const cult = (def, human) => ({
      ...def,
      human,
      stars: RULES.startStars,
      techs: new Set(def.start ? [def.start] : []), // savoir de départ du culte
      explored: new Set(),
      met: new Set([def.id]), // cultes croisés (pour le registre)
      peace: new Set(), // cultes avec qui l'on est en paix
      proposals: new Set(), // propositions de paix reçues
      alive: true,
      kills: 0,
    });
    this.factions = players.map((p) => cult(FACTIONS[p.faction], !!p.human));
    this.kraken = cult(KRAKEN, false);

    map.capitals.forEach((pos, i) => {
      const f = this.factions[i];
      const city = this.createCity(pos.x, pos.y, f.id, true);
      this.spawnUnit('acolyte', city);
      this.reveal(f.id, pos.x, pos.y, 2);
    });
    map.villages.forEach((pos) => this.createCity(pos.x, pos.y, null, false));
    for (const f of this.factions.filter((x) => x.human)) {
      if (sandbox) f.stars = 9999;
      if (reveal) this.tiles.forEach((_, i) => f.explored.add(i));
    }
    for (const f of this.factions) this.checkContacts(f.id);
    this.beginTurn(this.current, { income: false });
  }

  // Une partie en ligne se reconstruit à l'identique à partir de sa mise en
  // place (graine, carte, cultes) : c'est ce que le serveur envoie.
  static fromSetup(setup) {
    return new Game({
      size: setup.size, seed: setup.seed, mapType: setup.mapType, online: !!setup.online,
      players: setup.players.map((p) => ({ faction: p.faction, human: !!p.human })),
    });
  }

  // ---------- Accès ----------

  get current() {
    return this.factions[this.currentIndex];
  }

  faction(id) {
    return id === KRAKEN.id ? this.kraken : this.factions.find((f) => f.id === id);
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.size && y < this.size;
  }

  tile(x, y) {
    return this.inBounds(x, y) ? this.tiles[y * this.size + x] : null;
  }

  around(x, y, r = 1) {
    const out = [];
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if ((dx || dy) && this.inBounds(x + dx, y + dy)) out.push(this.tile(x + dx, y + dy));
      }
    }
    return out;
  }

  unitAt(x, y) {
    return this.units.find((u) => u.x === x && u.y === y) ?? null;
  }

  cityAt(x, y) {
    const t = this.tile(x, y);
    return t && t.city != null ? this.city(t.city) : null;
  }

  city(id) {
    return this.cities.find((c) => c.id === id) ?? null;
  }

  citiesOf(fid) {
    return this.cities.filter((c) => c.owner === fid);
  }

  // Les vrais phares, sans les fanaux.
  phares(fid) {
    return this.cities.filter((c) => c.owner === fid && !c.fanal);
  }

  // Le phare qui reçoit les points d'une case : celui de sa région, ou le
  // phare le plus proche si la région appartient à un fanal.
  phareOf(city) {
    if (!city || !city.fanal) return city;
    const list = this.phares(city.owner);
    return list.sort((a, b) => chebyshev(a, city) - chebyshev(b, city))[0] ?? null;
  }

  unitsOf(fid) {
    return this.units.filter((u) => u.owner === fid);
  }

  hasTech(fid, tech) {
    return this.faction(fid).techs.has(tech);
  }

  isExplored(fid, x, y) {
    return this.faction(fid).explored.has(y * this.size + x);
  }

  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event) {
    for (const fn of this.listeners) fn(event);
  }

  // ---------- Villes et territoire ----------

  createCity(x, y, owner, capital, { fanal = false } = {}) {
    const city = {
      id: this.nextId++, x, y, owner, capital, fanal, level: 1, pop: 0, name: this.names.pop() ?? `Phare n°${this.cities.length + 1}`,
      rewards: [], // niveaux atteints dont la récompense n'est pas encore choisie
      workshop: false, wall: false, monuments: 0,
      embassies: [], // cultes qui ont une ambassade ici (capitales seulement)
    };
    this.cities.push(city);
    const t = this.tile(x, y);
    t.city = city.id;
    t.feature = null;
    t.resource = null;
    if (owner != null) this.claimTerritory(city, 1);
    return city;
  }

  claimTerritory(city, radius) {
    const own = this.tile(city.x, city.y);
    for (const t of [own, ...this.around(city.x, city.y, radius)]) {
      if (t.city != null && t.city !== city.id) continue;
      if (t.region == null || t.region === city.id) {
        t.region = city.id;
        t.owner = city.owner;
      }
    }
  }

  income(fid) {
    const liturgy = this.hasTech(fid, 'liturgie') ? 1 : 0;
    // Grand Phare : les grands phares rapportent davantage.
    const grand = this.hasTech(fid, 'grandphare') ? RULES.grandPhareIncome : 0;
    let sum = this.phares(fid).reduce((s, c) => s + c.level + (c.capital ? 1 + liturgy : 0) + (c.workshop ? 1 : 0)
      + (c.level >= RULES.grandPhareLevel ? grand : 0), 0);
    // Ambassades : chacune rapporte aux deux cultes, deux fois plus en paix.
    for (const c of this.cities) {
      if (c.owner == null) continue;
      for (const other of c.embassies) {
        if (other !== fid && c.owner !== fid) continue;
        const partner = other === fid ? c.owner : other;
        sum += RULES.embassyIncome * (this.atPeace(fid, partner) ? 2 : 1);
      }
    }
    return sum;
  }

  // Points de lumière qu'il faut au phare pour passer au niveau suivant :
  // 2, 2, 3, 4… Ils viennent des récoltes, pas des combats.
  growthNeeded(city) {
    return Math.max(2, city.level);
  }

  // Points de lumière : quand la jauge est pleine, le phare monte de niveau
  // et son culte choisira une récompense (voir chooseReward).
  addPop(city, amount) {
    city = this.phareOf(city);
    if (!city) return;
    city.pop += amount;
    while (city.pop >= this.growthNeeded(city)) {
      city.pop -= this.growthNeeded(city);
      city.level++;
      if (city.owner != null) city.rewards.push(Math.min(city.level, 5));
      this.emit({ type: 'levelup', city });
    }
  }

  // ---------- Récompenses des phares ----------

  rewardOptions(city) {
    return city?.rewards.length ? CITY_REWARDS[city.rewards[0]] : [];
  }

  chooseReward(city, choice) {
    if (!city || city.owner !== this.current.id || this.result) return false;
    const option = this.rewardOptions(city).find((o) => o.id === choice);
    if (!option) return false;
    city.rewards.shift();
    const f = this.faction(city.owner);
    if (choice === 'atelier') city.workshop = true;
    else if (choice === 'eclaireur') this.sendExplorer(city);
    else if (choice === 'rempart') city.wall = true;
    else if (choice === 'tresor') f.stars += 5;
    else if (choice === 'rayonnement') this.claimTerritory(city, 2);
    else if (choice === 'monument') city.monuments++;
    else if (choice === 'avatar') this.spawnNear(city, 'avatar', city.owner);
    this.emit({ type: 'reward', city, choice });
    if (choice === 'ferveur') this.addPop(city, 3);
    return true;
  }

  // Un éclaireur des brumes erre au hasard et dévoile ce qu'il traverse.
  sendExplorer(city) {
    let at = { x: city.x, y: city.y };
    const path = [at];
    for (let i = 0; i < 16; i++) {
      const next = this.around(at.x, at.y).filter((t) => t.terrain !== 'deep' && !t.blocked);
      if (!next.length) break;
      at = this.rng.pick(next);
      path.push({ x: at.x, y: at.y });
      this.reveal(city.owner, at.x, at.y, 1);
    }
    this.emit({ type: 'explorer', city, path });
    this.checkContacts(city.owner);
  }

  // Fait apparaître une unité sur la case de `origin` ou à côté (à terre si possible).
  spawnNear(origin, type, owner) {
    const spots = [this.tile(origin.x, origin.y), ...this.around(origin.x, origin.y)]
      .filter((t) => !t.blocked && !this.unitAt(t.x, t.y));
    const spot = spots.find((t) => t.terrain === 'land') ?? spots[0];
    if (!spot) return null;
    const u = {
      id: this.nextId++, type, owner, x: spot.x, y: spot.y, hp: UNITS[type].hp,
      vessel: spot.terrain === 'land' ? null : 'barque', home: null, moved: true, attacked: true,
    };
    this.units.push(u);
    this.reveal(owner, spot.x, spot.y, 1);
    this.emit({ type: 'train', unit: u, city: { x: spot.x, y: spot.y } });
    return u;
  }

  // ---------- Unités ----------

  spawnUnit(type, city) {
    const unit = {
      id: this.nextId++, type, owner: city.owner, x: city.x, y: city.y,
      hp: UNITS[type].hp, vessel: null, home: city.id, moved: true, attacked: true,
    };
    this.units.push(unit);
    return unit;
  }

  stats(u) {
    const base = UNITS[u.type] ?? MONSTERS[u.type];
    const maxHp = base.hp + (u.veteran ? 5 : 0);
    if (u.vessel) {
      const v = VESSELS[u.vessel];
      const tide = this.faction(u.owner)?.trait === 'maree' ? 1 : 0; // le Récif navigue plus vite
      return { name: v.name, atk: v.atk, def: v.def, move: v.move + tide, range: v.range, maxHp, deep: v.deep };
    }
    return { name: base.name, atk: base.atk, damage: base.damage ?? null, def: base.def, move: base.move, range: base.range, maxHp, deep: false };
  }

  // Compétences d'une unité à terre (en bateau, elle n'en a plus).
  hasSkill(u, skill) {
    return !u.vessel && (UNITS[u.type]?.skills ?? []).includes(skill);
  }

  visionRadius(u) {
    const t = this.tile(u.x, u.y);
    let r = t.feature === 'falaise' || u.vessel || u.type === 'guetteur' ? 2 : 1;
    if (this.hasSkill(u, 'clairvoyance')) r = 3;
    if (this.faction(u.owner)?.trait === 'vision') r++;
    return r;
  }

  atPeace(a, b) {
    return a !== b && !!this.faction(a)?.peace.has(b);
  }

  // Ennemi : un autre culte avec qui l'on n'est pas en paix (le Kraken l'est toujours).
  hostile(a, b) {
    return a !== b && !this.atPeace(a, b);
  }

  reveal(fid, x, y, r) {
    const f = this.faction(fid);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (this.inBounds(x + dx, y + dy)) f.explored.add((y + dy) * this.size + x + dx);
      }
    }
  }

  // Les abysses ne s'ouvrent qu'aux navires noirs et aux nefs.
  canEnterWater(u, tile, isBoat) {
    return tile.terrain !== 'deep' || (isBoat && this.stats(u).deep);
  }

  // Les falaises ne s'escaladent qu'avec les Cordées.
  canClimb(u, tile) {
    return tile.feature !== 'falaise' || this.hasTech(u.owner, 'cordees');
  }

  // On ne prend la mer que depuis un port de son culte.
  isPortOf(tile, fid) {
    return tile.building === 'port' && tile.owner === fid;
  }

  // Cases atteignables ce tour-ci, au coût le plus bas : une case coûte 1,
  // une demi-case sur une route de son propre territoire. Mangroves et
  // falaises arrêtent la marche, tout comme embarquer/débarquer et la zone
  // de contrôle des ennemis.
  reachable(u) {
    const result = new Map();
    if (u.moved) return result;
    const s = this.stats(u);
    const amphibious = this.hasSkill(u, 'amphibie');
    const diagonal = u.vessel ? null : UNITS[u.type]?.diagonal;
    const key = (x, y) => y * this.size + x;
    const nearEnemy = (x, y) => this.around(x, y).some((t) => {
      const o = this.unitAt(t.x, t.y);
      return o && this.hostile(u.owner, o.owner);
    });
    const paved = (t) => (t.road || (t.city != null && this.city(t.city).owner === u.owner)) && t.owner === u.owner;
    const best = new Map([[key(u.x, u.y), 0]]);
    const open = [{ x: u.x, y: u.y, cost: 0, boat: !!u.vessel, stop: false }];
    while (open.length) {
      // Le moins coûteux d'abord (les cartes sont petites : un tri suffit).
      open.sort((a, b) => a.cost - b.cost);
      const cur = open.shift();
      if (cur.cost > best.get(key(cur.x, cur.y))) continue;
      if (cur.stop || cur.cost >= s.move) continue;
      if (cur.cost > 0 && nearEnemy(cur.x, cur.y)) continue;
      const from = this.tile(cur.x, cur.y);
      for (const n of this.around(cur.x, cur.y)) {
        const k = key(n.x, n.y);
        if (n.blocked || this.unitAt(n.x, n.y)) continue;
        let stop = false;
        let boat = cur.boat;
        let step = 1;
        if (n.terrain === 'land') {
          if (!this.canClimb(u, n)) continue;
          if (cur.boat) stop = true;
          if (n.feature) stop = true;
          if (!cur.boat && from.terrain === 'land' && paved(from) && paved(n)) step = 0.5;
          // L'acolyte avance moins loin en diagonale.
          if (!cur.boat && diagonal && n.x !== cur.x && n.y !== cur.y) step *= diagonal;
          boat = false;
        } else if (!cur.boat) {
          // Un amphibie marche sur les hauts-fonds ; les autres embarquent au port.
          if (amphibious && n.terrain === 'shallow') {
            boat = false;
          } else {
            if (!this.isPortOf(n, u.owner) || !this.hasTech(u.owner, 'navigation')) continue;
            stop = true;
            boat = true;
          }
        } else if (!this.canEnterWater(u, n, true)) {
          continue;
        }
        const cost = cur.cost + step;
        if (cost > s.move || cost >= (best.get(k) ?? Infinity)) continue;
        best.set(k, cost);
        result.set(k, { x: n.x, y: n.y, prev: key(cur.x, cur.y), cost });
        open.push({ x: n.x, y: n.y, cost, boat, stop });
      }
    }
    result.delete(key(u.x, u.y));
    return result;
  }

  moveUnit(u, x, y) {
    if (u.owner !== this.current.id || this.result) return null;
    const reach = this.reachable(u);
    let k = y * this.size + x;
    if (!reach.has(k)) return null;
    const path = [];
    while (reach.has(k)) {
      const step = reach.get(k);
      path.unshift({ x: step.x, y: step.y });
      k = step.prev;
    }
    path.unshift({ x: u.x, y: u.y });
    u.x = x;
    u.y = y;
    const t = this.tile(x, y);
    if (t.terrain === 'land') u.vessel = null;
    else if (!u.vessel && !this.hasSkill(u, 'amphibie')) u.vessel = 'barque';
    u.moved = true;
    this.reveal(u.owner, x, y, this.visionRadius(u));
    this.emit({ type: 'move', unit: u, path });
    this.checkContacts(u.owner);
    return path;
  }

  // Seuls les fidèles qui savent se retrancher profitent d'un phare (et de
  // ses remparts) ; mangroves et falaises protègent tout le monde.
  defenseBonus(u) {
    if (u.vessel) return 1;
    const t = this.tile(u.x, u.y);
    const city = t.city != null ? this.city(t.city) : null;
    if (city && city.owner === u.owner && this.hasSkill(u, 'retranchement')) {
      return city.wall ? RULES.wallBonus : RULES.cityDefenseBonus;
    }
    if (t.feature) return RULES.defenseBonus;
    return 1;
  }

  // Une unité ennemie se voit si sa case est explorée, sauf si elle est
  // invisible (le Voilé) : il faut alors être à son contact.
  unitVisibleTo(fid, u) {
    if (u.owner === fid) return true;
    if (!this.isExplored(fid, u.x, u.y)) return false;
    if (!this.hasSkill(u, 'invisible')) return true;
    return this.unitsOf(fid).some((o) => chebyshev(o, u) <= 1) || this.citiesOf(fid).some((c) => chebyshev(c, u) <= 1);
  }

  attackTargets(u) {
    if (u.attacked) return [];
    // Pendant un harponnage, seuls les ennemis voisins sont à portée.
    const range = u.chain ? 1 : this.stats(u).range;
    return this.units.filter((o) =>
      this.hostile(u.owner, o.owner) && chebyshev(u, o) <= range && this.unitVisibleTo(u.owner, o));
  }

  // Formule inspirée de Polytopia : la force dépend des PV restants.
  previewCombat(att, def) {
    const as = this.stats(att);
    const ds = this.stats(def);
    // Chant de la Masse : +1 attaque à côté d'un Gardien allié.
    const chant = this.hasTech(att.owner, 'chant')
      && this.units.some((o) => o !== att && o.owner === att.owner && o.type === 'gardien' && !o.vessel && chebyshev(o, att) <= 1);
    const atk = as.atk + (chant ? 1 : 0);
    const aForce = atk * (att.hp / as.maxHp);
    const dForce = ds.def * (def.hp / ds.maxHp) * this.defenseBonus(def);
    const total = aForce + dForce || 1;
    // Harponneur, mortier : leurs dégâts sont fixes.
    const damage = as.damage != null ? as.damage + (chant ? 1 : 0) : Math.round((aForce / total) * atk * RULES.combatScale);
    let retaliation = 0;
    if (def.hp - damage > 0 && chebyshev(att, def) <= ds.range) {
      retaliation = Math.round((dForce / total) * ds.def * RULES.combatScale);
    }
    return { damage, retaliation };
  }

  attack(att, def) {
    if (att.owner !== this.current.id || this.result) return null;
    if (!this.attackTargets(att).includes(def)) return null;
    const { damage, retaliation } = this.previewCombat(att, def);
    const ranged = chebyshev(att, def) > 1;
    def.hp -= damage;
    att.attacked = true;
    // Repli : l'unité peut encore se déplacer une fois après avoir frappé.
    if (this.hasSkill(att, 'repli') && !att.escaped) {
      att.moved = false;
      att.escaped = true;
    } else {
      att.moved = true;
    }
    this.emit({ type: 'attack', attacker: att, defender: def, damage, ranged });
    // Éclaboussure : les ennemis voisins de la cible prennent la moitié des dégâts.
    if (this.hasSkill(att, 'eclaboussure')) {
      const splash = Math.max(1, Math.floor(damage / 2));
      for (const t of this.around(def.x, def.y)) {
        const o = this.unitAt(t.x, t.y);
        if (!o || o === att || !this.hostile(att.owner, o.owner)) continue;
        o.hp -= splash;
        this.emit({ type: 'splash', attacker: att, defender: o, damage: splash });
        if (o.hp <= 0) this.kill(o, att);
      }
    }
    if (def.hp <= 0) {
      this.kill(def, att);
      // Acharnement : après une victoire, l'unité peut frapper de nouveau.
      if (this.hasSkill(att, 'acharnement') && this.units.includes(att)) att.attacked = false;
      const t = this.tile(def.x, def.y);
      // Harponnage : tuer d'un coup hale le harponneur jusqu'à sa proie ; il
      // peut alors frapper un ennemi voisin, et recommencer tant qu'il tue.
      const hauls = this.hasSkill(att, 'harponnage') && this.units.includes(att) && t.terrain === 'land' && !t.blocked;
      if (hauls) att.chain = true;
      const canFollow = hauls || (!ranged && this.stats(att).range === 1 && (t.terrain === 'land') === !att.vessel);
      if (canFollow) {
        const from = { x: att.x, y: att.y };
        att.x = def.x;
        att.y = def.y;
        this.reveal(att.owner, att.x, att.y, this.visionRadius(att));
        this.emit({ type: 'move', unit: att, path: [from, { x: att.x, y: att.y }] });
        if (hauls) {
          att.moved = true;
          att.attacked = this.attackTargets({ ...att, attacked: false }).length === 0;
          if (att.attacked) att.chain = false;
          this.checkContacts(att.owner);
        }
      }
    } else if (retaliation > 0) {
      att.hp -= retaliation;
      this.emit({ type: 'retaliate', attacker: def, defender: att, damage: retaliation });
      if (att.hp <= 0) this.kill(att, def);
    }
    return { damage, retaliation };
  }

  kill(u, by) {
    if (!this.units.includes(u)) return;
    this.units = this.units.filter((o) => o !== u);
    if (by) {
      this.faction(by.owner).kills++;
      by.kills = (by.kills ?? 0) + 1; // trois victoires : l'unité peut passer vétéran
    }
    this.emit({ type: 'death', unit: u });
    // Abattre un tentacule rapporte de l'huile (les phares, eux, ne grandissent
    // que des récoltes).
    if (u.owner === KRAKEN.id && by && by.owner !== KRAKEN.id) {
      const { reward } = RULES.kraken;
      this.faction(by.owner).stars += reward;
      this.emit({ type: 'krakenReward', unit: by, amount: reward });
    }
  }

  canCapture(u) {
    const city = this.cityAt(u.x, u.y);
    return !!city && city.owner !== u.owner && !this.atPeace(u.owner, city.owner) && !u.moved && !u.attacked && !u.vessel;
  }

  // ---------- Vétérans ----------

  canPromote(u) {
    return !!u && !u.veteran && (u.kills ?? 0) >= VETERAN_KILLS && UNITS[u.type] != null;
  }

  // Promotion : +5 PV maximum et soin complet.
  promote(u) {
    if (!u || u.owner !== this.current.id || !this.canPromote(u)) return false;
    u.veteran = true;
    u.hp = this.stats(u).maxHp;
    this.emit({ type: 'promote', unit: u });
    return true;
  }

  // ---------- Ruines ----------

  canExplore(u) {
    return !!u && !!this.tile(u.x, u.y)?.ruin && !u.attacked;
  }

  // Une troupe fouille la ruine où elle se tient : une récompense au hasard.
  explore(u) {
    if (!u || u.owner !== this.current.id || !this.canExplore(u) || this.result) return false;
    const t = this.tile(u.x, u.y);
    const f = this.faction(u.owner);
    t.ruin = false;
    u.moved = true;
    u.attacked = true;
    let reward = this.rng.pick(RUIN_REWARDS);
    let tech = null;
    if (reward === 'savoir') {
      tech = Object.keys(TECHS)
        .filter((id) => !f.techs.has(id) && (!TECHS[id].req || f.techs.has(TECHS[id].req)))
        .sort((a, b) => TECHS[a].tier - TECHS[b].tier || a.localeCompare(b))[0] ?? null;
      if (!tech) reward = 'huile';
    }
    if (reward === 'huile') f.stars += 10;
    else if (reward === 'savoir') {
      f.techs.add(tech);
      this.applyTech(f, tech);
    } else if (reward === 'fidele') this.spawnNear(u, 'acolyte', u.owner);
    else if (reward === 'carte') this.reveal(u.owner, u.x, u.y, 4);
    else if (reward === 'lumiere') {
      const near = this.phares(u.owner).sort((a, b) => chebyshev(a, u) - chebyshev(b, u))[0];
      if (near) this.addPop(near, 3);
    }
    this.emit({ type: 'ruin', unit: u, reward, tech, x: t.x, y: t.y });
    this.checkContacts(u.owner);
    return true;
  }

  capture(u) {
    if (u.owner !== this.current.id || !this.canCapture(u)) return null;
    const city = this.cityAt(u.x, u.y);
    const previous = city.owner;
    city.owner = u.owner;
    for (const t of this.tiles) if (t.region === city.id) t.owner = u.owner;
    this.claimTerritory(city, city.level >= 3 ? 2 : 1);
    for (const o of this.units) if (o.home === city.id && o.owner !== u.owner) o.home = null;
    u.moved = true;
    u.attacked = true;
    this.reveal(u.owner, city.x, city.y, 2);
    this.emit({ type: 'capture', city, unit: u, previous });
    this.checkContacts(u.owner);
    if (previous != null) this.checkElimination(previous);
    return city;
  }

  checkElimination(fid) {
    const f = this.faction(fid);
    // Les fanaux seuls ne suffisent pas à garder un culte en vie.
    if (!f.alive || this.phares(fid).length > 0) return;
    f.alive = false;
    for (const other of this.factions) other.peace.delete(fid);
    for (const c of this.citiesOf(fid)) c.owner = null;
    for (const t of this.tiles) if (t.owner === fid) t.owner = null;
    this.units = this.units.filter((u) => u.owner !== fid);
    this.emit({ type: 'eliminated', faction: f });
    this.checkVictory();
  }

  checkVictory() {
    const alive = this.factions.filter((f) => f.alive);
    const human = this.factions.find((f) => f.human);
    if (alive.length === 1) {
      this.result = { winner: alive[0].id, reason: 'conquest' };
    } else if (!this.online && human && !human.alive) {
      this.result = { winner: null, reason: 'defeat' };
    }
    if (this.result) this.emit({ type: 'gameover', result: this.result });
  }

  // ---------- Économie ----------

  isFree(f) {
    return this.sandbox && f.human;
  }

  spend(f, cost) {
    if (!this.isFree(f)) f.stars -= cost;
  }

  unitCount(city) {
    return this.units.filter((u) => u.home === city.id).length;
  }

  capacity(city) {
    return city.fanal ? 1 : city.level + 1;
  }

  trainError(city, type) {
    const def = UNITS[type];
    const f = this.faction(city.owner);
    if (!f || f !== this.current) return "Cette cité ne t'appartient pas.";
    if (!def || def.special) return 'Ce fidèle ne se recrute pas.';
    if (def.cult != null && def.cult !== f.id) return 'Réservé à un autre culte.';
    if (def.tech && !f.techs.has(def.tech)) return `Nécessite ${TECHS[def.tech].name}.`;
    if (this.unitAt(city.x, city.y)) return 'La cité est occupée.';
    if (!this.isFree(f) && this.unitCount(city) >= this.capacity(city)) {
      return city.fanal ? 'Un fanal n’accueille qu’un fidèle.' : 'Plus de fidèles disponibles : fais grandir le phare.';
    }
    if (f.stars < def.cost) return 'Pas assez d’huile.';
    return null;
  }

  train(city, type) {
    if (this.result || this.trainError(city, type)) return null;
    this.spend(this.current, UNITS[type].cost);
    const unit = this.spawnUnit(type, city);
    this.emit({ type: 'train', unit, city });
    return unit;
  }

  techCost(fid, tech) {
    const tier = TECHS[tech].tier;
    const base = TECHS[tech].cost ?? TECH_BASE_COST[tier];
    return base + Math.max(0, this.phares(fid).length - 1) * tier;
  }

  researchError(fid, tech) {
    const f = this.faction(fid);
    const def = TECHS[tech];
    if (!def) return 'Savoir inconnu.';
    if (f.techs.has(tech)) return 'Déjà maîtrisée.';
    if (def.req && !f.techs.has(def.req)) return `Nécessite ${TECHS[def.req].name}.`;
    if (f.stars < this.techCost(fid, tech)) return 'Pas assez d’huile.';
    return null;
  }

  research(tech) {
    const f = this.current;
    if (this.result || this.researchError(f.id, tech)) return false;
    this.spend(f, this.techCost(f.id, tech));
    f.techs.add(tech);
    this.emit({ type: 'research', faction: f, tech });
    this.applyTech(f, tech);
    return true;
  }

  // Effets immédiats de certains savoirs.
  applyTech(f, tech) {}

  canSacrifice(u) {
    return this.hasTech(u.owner, 'sacrifice') && !u.moved && !u.attacked;
  }

  // Sacrifice : le fidèle disparaît, son culte gagne 5 huile.
  sacrifice(u) {
    if (u.owner !== this.current.id || !this.canSacrifice(u)) return false;
    this.faction(u.owner).stars += 5;
    this.kill(u);
    return true;
  }

  // ---------- Récolte ----------

  // Une troupe récolte la case où elle a commencé son tour (elle n'a encore
  // ni bougé ni agi) ; cela lui prend son action.
  harvestError(u) {
    const t = this.tile(u.x, u.y);
    if (!t?.resource) return 'Rien à récolter ici.';
    const res = RESOURCES[t.resource];
    if (t.regrowAt > this.turn) {
      const n = t.regrowAt - this.turn;
      return `Repousse dans ${n} tour${n > 1 ? 's' : ''}.`;
    }
    if (res.water && !u.vessel) return 'Il faut un bateau pour pêcher ici.';
    if (!res.water && u.vessel) return 'Il faut débarquer pour récolter.';
    if (t.owner !== u.owner) return 'Hors de ton territoire.';
    if (res.tech && !this.hasTech(u.owner, res.tech)) return `Nécessite ${TECHS[res.tech].name}.`;
    if (u.moved || u.attacked) return 'Il doit commencer son tour sur cette case.';
    return null;
  }

  harvest(u) {
    if (this.result || u.owner !== this.current.id || this.harvestError(u)) return false;
    const t = this.tile(u.x, u.y);
    const res = RESOURCES[t.resource];
    const city = this.phareOf(this.city(t.region));
    if (res.regrow) t.regrowAt = this.turn + res.regrow;
    else t.resource = null;
    // Processions : la troupe peut encore marcher après la récolte.
    u.moved = !this.hasTech(u.owner, 'processions');
    u.attacked = true;
    // Greniers : chaque récolte rapporte aussi de l'huile.
    const oil = this.hasTech(u.owner, 'greniers') ? 1 : 0;
    this.faction(u.owner).stars += oil;
    this.emit({ type: 'harvest', x: t.x, y: t.y, city, amount: res.pop, oil, unit: u });
    if (city) this.addPop(city, res.pop);
    return true;
  }

  // ---------- Constructions ----------

  // Un port : sur l'eau peu profonde de ton territoire, au bord de tes terres.
  portError(x, y) {
    const t = this.tile(x, y);
    const f = this.current;
    if (!t || t.terrain !== 'shallow') return 'Un port se bâtit sur des hauts-fonds.';
    if (t.building) return 'Il y a déjà un port.';
    if (t.owner !== f.id) return 'Hors de ton territoire.';
    if (!this.around(x, y).some((n) => n.terrain === 'land' && n.owner === f.id)) return 'Il doit toucher tes terres.';
    if (!f.techs.has(BUILDINGS.port.tech)) return `Nécessite ${TECHS[BUILDINGS.port.tech].name}.`;
    const u = this.unitAt(x, y);
    if (u && u.owner !== f.id) return 'Un ennemi occupe la case.';
    if (!this.isFree(f) && f.stars < BUILDINGS.port.cost) return 'Pas assez d’huile.';
    return null;
  }

  buildPort(x, y) {
    if (this.result || this.portError(x, y)) return false;
    this.spend(this.current, BUILDINGS.port.cost);
    this.tile(x, y).building = 'port';
    this.emit({ type: 'build', kind: 'port', x, y });
    return true;
  }

  // Un fanal : une troupe l'élève sur sa case, dans ton territoire ou à sa
  // lisière, assez loin des autres phares. Cela lui prend son action.
  fanalError(u) {
    const t = this.tile(u.x, u.y);
    const f = this.faction(u.owner);
    if (u.vessel || t.terrain !== 'land') return 'Un fanal se dresse sur la terre ferme.';
    if (t.city != null) return 'Il y a déjà un phare ici.';
    if (!f.techs.has(BUILDINGS.fanal.tech)) return `Nécessite ${TECHS[BUILDINGS.fanal.tech].name}.`;
    if (t.owner !== f.id && !this.around(u.x, u.y).some((n) => n.owner === f.id)) return 'Trop loin de ton territoire.';
    if (t.owner != null && t.owner !== f.id) return 'Cette terre appartient à un autre culte.';
    if (this.cities.some((c) => chebyshev(c, t) < RULES.fanalSpacing)) return 'Trop près d’un autre phare.';
    if (u.moved || u.attacked) return 'Il doit commencer son tour sur cette case.';
    if (!this.isFree(f) && f.stars < BUILDINGS.fanal.cost) return 'Pas assez d’huile.';
    return null;
  }

  buildFanal(u) {
    if (this.result || u.owner !== this.current.id || this.fanalError(u)) return null;
    this.spend(this.current, BUILDINGS.fanal.cost);
    const t = this.tile(u.x, u.y);
    t.resource = null;
    const city = this.createCity(u.x, u.y, u.owner, false, { fanal: true });
    u.moved = true;
    u.attacked = true;
    this.reveal(u.owner, u.x, u.y, 2);
    this.emit({ type: 'build', kind: 'fanal', x: u.x, y: u.y, city });
    this.checkContacts(u.owner);
    return city;
  }

  // Bâtiments qui se combinent (fumoir, fonderie) : sur une terre nue du
  // territoire, à côté des ressources qu'ils transforment.
  comboCount(x, y, type) {
    const def = BUILDINGS[type];
    return this.around(x, y).filter((n) => def.near.includes(n.resource)).length;
  }

  buildError(x, y, type) {
    const def = BUILDINGS[type];
    const t = this.tile(x, y);
    const f = this.current;
    if (!def?.near) return 'Bâtiment inconnu.';
    if (!t || t.terrain !== 'land' || t.blocked) return 'Il faut une terre ferme.';
    if (t.city != null || t.building || t.resource || t.feature) return 'La case doit être nue.';
    if (t.owner !== f.id) return 'Hors de ton territoire.';
    if (!f.techs.has(def.tech)) return `Nécessite ${TECHS[def.tech].name}.`;
    if (!this.comboCount(x, y, type)) return 'Aucune ressource voisine à transformer.';
    if (!this.isFree(f) && f.stars < def.cost) return 'Pas assez d’huile.';
    return null;
  }

  build(x, y, type) {
    if (this.result || this.buildError(x, y, type)) return false;
    const def = BUILDINGS[type];
    const t = this.tile(x, y);
    const gain = this.comboCount(x, y, type) * def.per;
    this.spend(this.current, def.cost);
    t.building = type;
    this.emit({ type: 'build', kind: type, x, y, amount: gain });
    this.addPop(this.city(t.region), gain);
    return true;
  }

  // Routes : dans son territoire, sur une terre sans mangrove ni falaise.
  roadError(x, y) {
    const t = this.tile(x, y);
    const f = this.current;
    if (!t || t.terrain !== 'land' || t.blocked) return 'Une route se trace sur la terre ferme.';
    if (t.road || t.city != null) return 'Il y a déjà un chemin ici.';
    if (t.feature) return 'Le terrain est trop accidenté.';
    if (t.owner !== f.id) return 'Hors de ton territoire.';
    if (!f.techs.has(BUILDINGS.route.tech)) return `Nécessite ${TECHS[BUILDINGS.route.tech].name}.`;
    if (!this.isFree(f) && f.stars < BUILDINGS.route.cost) return 'Pas assez d’huile.';
    return null;
  }

  buildRoad(x, y) {
    if (this.result || this.roadError(x, y)) return false;
    this.spend(this.current, BUILDINGS.route.cost);
    this.tile(x, y).road = true;
    this.emit({ type: 'build', kind: 'route', x, y });
    return true;
  }

  // ---------- Diplomatie ----------

  proposeError(to) {
    const f = this.current;
    const other = this.faction(to);
    if (!other || to === f.id || to === KRAKEN.id || !other.alive) return 'Culte inconnu.';
    if (!f.met.has(to)) return 'Tu n’as pas encore croisé ce culte.';
    if (this.atPeace(f.id, to)) return 'Vous êtes déjà en paix.';
    if (other.proposals.has(f.id)) return 'Ta proposition attend sa réponse.';
    return null;
  }

  proposePeace(to) {
    if (this.result || this.proposeError(to)) return false;
    const f = this.current;
    // Si l'autre avait déjà proposé, la paix est conclue.
    if (f.proposals.has(to)) return this.acceptPeace(to);
    this.faction(to).proposals.add(f.id);
    this.emit({ type: 'propose', from: f, to: this.faction(to) });
    return true;
  }

  acceptPeace(from) {
    const f = this.current;
    if (this.result || !f.proposals.has(from)) return false;
    f.proposals.delete(from);
    f.peace.add(from);
    this.faction(from).peace.add(f.id);
    this.emit({ type: 'peace', a: f, b: this.faction(from) });
    return true;
  }

  declinePeace(from) {
    const f = this.current;
    if (this.result || !f.proposals.has(from)) return false;
    f.proposals.delete(from);
    this.emit({ type: 'decline', from: this.faction(from), by: f });
    return true;
  }

  // Rompre la paix a un prix : les fidèles qui se trouvaient sur les terres
  // de l'autre culte sont perdus.
  declareWar(to) {
    const f = this.current;
    if (this.result || !this.atPeace(f.id, to)) return false;
    f.peace.delete(to);
    this.faction(to).peace.delete(f.id);
    const lost = this.unitsOf(f.id).filter((u) => this.tile(u.x, u.y).owner === to);
    this.emit({ type: 'war', a: f, b: this.faction(to), lost: lost.length });
    for (const u of lost) this.kill(u, null);
    return true;
  }

  // Une ambassade dans la capitale d'un culte croisé.
  embassyError(cityId) {
    const city = this.city(cityId);
    const f = this.current;
    if (!city || !city.capital || city.owner == null || city.owner === f.id) return 'Il faut la capitale d’un autre culte.';
    if (!f.met.has(city.owner) || !this.isExplored(f.id, city.x, city.y)) return 'Tu ne connais pas encore ce culte.';
    if (!f.techs.has(BUILDINGS.ambassade.tech)) return `Nécessite ${TECHS[BUILDINGS.ambassade.tech].name}.`;
    if (city.embassies.includes(f.id)) return 'Tu y as déjà une ambassade.';
    if (!this.isFree(f) && f.stars < BUILDINGS.ambassade.cost) return 'Pas assez d’huile.';
    return null;
  }

  buildEmbassy(cityId) {
    if (this.result || this.embassyError(cityId)) return false;
    const city = this.city(cityId);
    const f = this.current;
    this.spend(f, BUILDINGS.ambassade.cost);
    city.embassies.push(f.id);
    this.reveal(f.id, city.x, city.y, 1);
    this.emit({ type: 'embassy', city, faction: f });
    return true;
  }

  // Au port, le bateau monte d'un rang : barque, navire noir, nef abyssale.
  upgradeError(u) {
    const f = this.faction(u.owner);
    const next = u.vessel && VESSELS[u.vessel].next;
    if (!next) return u.vessel ? 'Ce bateau est au sommet de sa lignée.' : 'Seuls les bateaux s’améliorent.';
    const def = VESSELS[next];
    if (!f.techs.has(def.tech)) return `Nécessite ${TECHS[def.tech].name}.`;
    if (!this.isPortOf(this.tile(u.x, u.y), u.owner)) return 'Doit être amarré à un de tes ports.';
    if (!this.isFree(f) && f.stars < def.cost) return 'Pas assez d’huile.';
    return null;
  }

  upgradeShip(u) {
    if (u.owner !== this.current.id || this.upgradeError(u)) return false;
    const next = VESSELS[u.vessel].next;
    this.spend(this.current, VESSELS[next].cost);
    u.vessel = next;
    this.emit({ type: 'upgrade', unit: u });
    return true;
  }

  canHeal(u) {
    return !u.moved && !u.attacked && u.hp < this.stats(u).maxHp;
  }

  heal(u) {
    if (u.owner !== this.current.id || !this.canHeal(u)) return false;
    const amount = (this.tile(u.x, u.y).owner === u.owner ? RULES.healOwn : RULES.healAway)
      + (this.faction(u.owner).trait === 'veille' ? 2 : 0);
    const before = u.hp;
    u.hp = Math.min(this.stats(u).maxHp, u.hp + amount);
    u.moved = true;
    u.attacked = true;
    this.emit({ type: 'heal', unit: u, amount: u.hp - before });
    return true;
  }

  // ---------- Tours ----------

  beginTurn(f, { income = true } = {}) {
    if (income) f.stars += this.income(f.id);
    for (const u of this.unitsOf(f.id)) {
      u.moved = false;
      u.attacked = false;
      u.escaped = false;
      u.chain = false;
      this.reveal(f.id, u.x, u.y, this.visionRadius(u));
    }
    this.checkContacts(f.id);
    this.emit({ type: 'turnStart', faction: f, turn: this.turn });
    this.tentaclesLash(f.id);
  }

  endTurn() {
    if (this.result) return;
    let i = this.currentIndex;
    do {
      i = (i + 1) % this.factions.length;
      if (i === 0) this.turn++;
    } while (!this.factions[i].alive);
    const newRound = i <= this.currentIndex;
    this.currentIndex = i;
    if (newRound) this.krakenRound();
    if (this.turn > RULES.maxTurns) {
      const best = [...this.factions].filter((f) => f.alive).sort((a, b) => this.score(b.id) - this.score(a.id))[0];
      this.result = { winner: best.id, reason: 'score' };
      this.emit({ type: 'gameover', result: this.result });
      return;
    }
    this.beginTurn(this.current);
  }

  // ---------- Rencontres ----------

  // Un culte en rencontre un autre dès qu'il voit l'une de ses troupes ou
  // l'un de ses phares. Chaque rencontre offre un point à tous ses phares.
  checkContacts(fid) {
    const f = this.faction(fid);
    if (!f || fid === KRAKEN.id) return;
    for (const other of this.factions) {
      if (f.met.has(other.id)) continue;
      const seen = this.units.some((u) => u.owner === other.id && this.unitVisibleTo(fid, u))
        || this.cities.some((c) => c.owner === other.id && this.isExplored(fid, c.x, c.y));
      if (!seen) continue;
      f.met.add(other.id);
      this.emit({ type: 'meet', faction: f, other });
      for (const c of this.phares(fid)) this.addPop(c, RULES.meetBonus);
    }
  }

  // ---------- Le Kraken ----------

  krakenIn() {
    return this.nextKraken - this.turn;
  }

  // À chaque nouveau tour de table : les tentacules frappent puis replongent
  // à la fin de leur vie ; un tour avant l'attaque, des remous annoncent la
  // zone ; le tour venu, le Kraken frappe.
  krakenRound() {
    for (const t of this.unitsOf(KRAKEN.id)) {
      if (!this.units.includes(t)) continue;
      if (this.turn >= t.expires) {
        this.units = this.units.filter((o) => o !== t);
        this.emit({ type: 'krakenDive', unit: t });
        continue;
      }
      // Sans proie à portée, il glisse d'une case d'eau vers la plus proche.
      if (!this.tentacleTarget(t)) this.tentacleCrawl(t);
    }
    if (this.turn === this.nextKraken - 1) this.krakenWarn();
    if (this.turn === this.nextKraken) {
      this.krakenStrike();
      this.nextKraken += RULES.kraken.every;
    }
  }

  // Choisit une baie habitée : de l'eau au bord des terres, là où il y a le
  // plus de monde, avec une part de hasard.
  krakenWarn() {
    let best = null;
    let bestScore = -Infinity;
    for (const t of this.tiles) {
      if (t.terrain === 'land' || t.blocked || !this.around(t.x, t.y).some((n) => n.terrain === 'land')) continue;
      const near = this.around(t.x, t.y, 1).concat([t]);
      const score = near.reduce((sum, n) => sum + (this.unitAt(n.x, n.y) ? 2 : 0) + (n.city != null ? 3 : 0) + (n.owner != null ? 0.5 : 0), 0)
        + this.rng.next() * 4;
      if (score > bestScore) {
        bestScore = score;
        best = t;
      }
    }
    if (!best) return;
    this.krakenZone = { x: best.x, y: best.y, tiles: [best, ...this.around(best.x, best.y, 1)] };
    this.emit({ type: 'krakenWarn', zone: this.krakenZone });
  }

  krakenStrike() {
    const zone = this.krakenZone;
    if (!zone) return;
    this.krakenZone = null;
    const { damage, tentacles, life } = RULES.kraken;
    const hit = [];
    for (const t of zone.tiles) {
      const u = this.unitAt(t.x, t.y);
      if (u && u.owner !== KRAKEN.id) {
        u.hp -= damage;
        hit.push(u);
      }
    }
    this.emit({ type: 'krakenStrike', zone, hit, damage });
    for (const u of hit) if (u.hp <= 0) this.kill(u, null);
    // Des tentacules restent à la surface, sur l'eau libre de la zone.
    const water = this.rng.shuffle(zone.tiles.filter((t) => t.terrain !== 'land' && !t.blocked && !this.unitAt(t.x, t.y)));
    for (const t of water.slice(0, tentacles)) {
      const u = {
        id: this.nextId++, type: 'tentacule', owner: KRAKEN.id, x: t.x, y: t.y, hp: MONSTERS.tentacule.hp,
        vessel: null, home: null, moved: true, attacked: true, expires: this.turn + life,
      };
      this.tentacleFaceShore(u);
      this.units.push(u);
      this.emit({ type: 'krakenRise', unit: u });
    }
    // À peine sortis, les tentacules fouettent ce qui est à leur portée.
    for (const t of this.unitsOf(KRAKEN.id)) {
      const prey = this.tentacleTarget(t);
      if (prey) this.monsterAttack(t, prey);
    }
    for (const f of this.factions) this.checkContacts(f.id);
  }

  // Un tentacule regarde dans une direction (`dir`, l'une des 8) et ne
  // frappe que les 3 cases devant lui, sur une case de profondeur.
  tentacleFront(t) {
    const d = t.dir ?? { x: 0, y: 1 };
    return this.around(t.x, t.y).filter((n) => (n.x - t.x) * d.x + (n.y - t.y) * d.y > 0);
  }

  // Direction vers un point, ramenée à l'une des 8 directions.
  static facing(from, to) {
    const x = Math.sign(to.x - from.x);
    const y = Math.sign(to.y - from.y);
    return x || y ? { x, y } : { x: 0, y: 1 };
  }

  // À sa sortie, le tentacule se tourne vers la côte (là où il y a le plus de terre).
  tentacleFaceShore(t) {
    let x = 0;
    let y = 0;
    for (const n of this.around(t.x, t.y)) {
      if (n.terrain !== 'land') continue;
      x += n.x - t.x;
      y += n.y - t.y;
    }
    t.dir = x || y ? Game.facing({ x: 0, y: 0 }, { x, y }) : { x: 0, y: 1 };
  }

  // La proie d'un tentacule : la troupe la plus faible devant lui (d'un
  // culte donné si `fid` est précisé).
  tentacleTarget(t, fid = null) {
    const front = new Set(this.tentacleFront(t));
    return this.units
      .filter((o) => o.owner !== KRAKEN.id && (fid == null || o.owner === fid) && front.has(this.tile(o.x, o.y)))
      .sort((a, b) => a.hp - b.hp || a.id - b.id)[0] ?? null;
  }

  // Le tentacule glisse d'une case d'eau vers la troupe la plus proche ; si
  // elle est déjà à côté de lui, il se tourne simplement vers elle.
  tentacleCrawl(t) {
    const prey = this.units.filter((o) => o.owner !== KRAKEN.id)
      .sort((a, b) => chebyshev(a, t) - chebyshev(b, t) || a.id - b.id)[0];
    if (!prey || chebyshev(prey, t) > 8) return;
    if (chebyshev(prey, t) === 1) {
      t.dir = Game.facing(t, prey);
      this.emit({ type: 'turnUnit', unit: t });
      return;
    }
    const steps = this.around(t.x, t.y)
      .filter((n) => n.terrain !== 'land' && !n.blocked && !this.unitAt(n.x, n.y) && chebyshev(n, prey) < chebyshev(t, prey))
      .sort((a, b) => chebyshev(a, prey) - chebyshev(b, prey) || a.y - b.y || a.x - b.x);
    const to = steps[0];
    if (!to) return;
    const from = { x: t.x, y: t.y };
    t.x = to.x;
    t.y = to.y;
    t.dir = Game.facing(t, prey);
    this.emit({ type: 'move', unit: t, path: [from, { x: to.x, y: to.y }] });
  }

  // Au début du tour d'un culte, chaque tentacule fouette une de ses troupes à portée.
  tentaclesLash(fid) {
    for (const t of this.unitsOf(KRAKEN.id)) {
      const prey = this.tentacleTarget(t, fid);
      if (prey) this.monsterAttack(t, prey);
    }
  }

  // Coup d'un tentacule, hors des tours des cultes (sans riposte).
  monsterAttack(att, def) {
    if (!this.units.includes(att) || !this.units.includes(def)) return;
    const { damage } = this.previewCombat(att, def);
    def.hp -= damage;
    this.emit({ type: 'attack', attacker: att, defender: def, damage, ranged: chebyshev(att, def) > 1 });
    if (def.hp <= 0) this.kill(def, att);
  }

  score(fid) {
    const f = this.faction(fid);
    const cities = this.citiesOf(fid).reduce((s, c) => s + (c.fanal ? 15 : 20 + c.level * 40) + c.monuments * RULES.monumentScore, 0);
    return cities + f.techs.size * 25 + this.unitsOf(fid).length * 5 + f.explored.size + f.kills * 10;
  }
}
