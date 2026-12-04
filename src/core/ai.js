// IA des cultes adverses. C'est un générateur : chaque `yield` correspond à
// une action, ce qui permet au rendu d'animer le tour de l'IA pas à pas.
// L'IA passe par les mêmes actions que les joueurs (actions.js) : chaque pas
// porte son `action`, que le serveur diffuse et que les rejeux rejouent.
// Son hasard vient de `game.aiRng`, distinct de celui des règles, pour que
// les navigateurs qui rejouent ses actions restent identiques au serveur.
import { chebyshev } from './map.js';
import { UNITS, RESOURCES, BUILDINGS } from './data.js';
import { applyAction } from './actions.js';

const RESEARCH_ORDER = [
  'cultures', 'navigation', 'harpons', 'fanaux', 'cordees', 'greniers', 'peche', 'liturgie', 'rites',
  'pillage', 'processions', 'diplomatie', 'mortiers', 'navires', 'archeologie', 'grandphare', 'chant',
  'sacrifice', 'nefs',
];

// Applique une action et renvoie le pas à céder (ou null si elle est refusée).
function act(game, action, extra = {}) {
  return applyAction(game, action) ? { type: action.kind, action, ...extra } : null;
}

export function* aiTurn(game) {
  const f = game.current;
  const rng = game.aiRng;
  let step;

  // 0. Diplomatie et récompenses en attente.
  for (const from of [...f.proposals]) {
    const ok = game.score(f.id) < game.score(from) * 1.15 || rng.chance(0.3);
    if ((step = act(game, { kind: ok ? 'accept' : 'decline', from }))) yield step;
  }
  // Proposer la paix de temps en temps aux cultes croisés ; la rompre quand on domine.
  for (const other of game.factions) {
    if (other.id === f.id || !other.alive || !f.met.has(other.id)) continue;
    if (game.atPeace(f.id, other.id)) {
      if (game.score(f.id) > game.score(other.id) * 1.4 && rng.chance(0.05) && (step = act(game, { kind: 'war', to: other.id }))) yield step;
    } else if (rng.chance(0.06) && !game.proposeError(other.id) && (step = act(game, { kind: 'propose', to: other.id }))) {
      yield step;
    }
  }
  for (const city of game.citiesOf(f.id)) {
    while (city.rewards.length) {
      const choice = pickReward(game, city);
      if (!(step = act(game, { kind: 'reward', city: city.id, choice }, { city }))) break;
      yield step;
    }
  }

  // 1. Un port dès que la mer est accessible.
  if (!game.tiles.some((t) => game.isPortOf(t, f.id))) {
    const spot = game.tiles.find((t) => t.owner === f.id && !game.portError(t.x, t.y));
    if (spot && (step = act(game, { kind: 'port', x: spot.x, y: spot.y }, { x: spot.x, y: spot.y }))) yield step;
  }

  // 2. Unités : capturer, attaquer, récolter, élever un fanal, avancer, attaquer.
  for (const u of [...game.unitsOf(f.id)]) {
    if (!game.units.includes(u) || game.result) continue;
    if (game.canCapture(u) && (step = act(game, { kind: 'capture', unit: u.id }, { unit: u }))) {
      yield step;
      continue;
    }
    if ((step = tryAttack(game, u))) {
      yield step;
      // Harponnage, acharnement : tant qu'elle tue, l'unité frappe encore.
      while (game.units.includes(u) && !game.result && (step = tryAttack(game, u))) yield step;
      continue;
    }
    if (game.canPromote(u) && u.hp < game.stats(u).maxHp && (step = act(game, { kind: 'promote', unit: u.id }, { unit: u }))) yield step;
    if (game.canExplore(u) && (step = act(game, { kind: 'explore', unit: u.id }, { unit: u }))) {
      yield step;
      continue;
    }
    if (!game.harvestError(u) && (step = act(game, { kind: 'harvest', unit: u.id }, { unit: u }))) {
      yield step;
      // Processions : la troupe repart vers la prochaine récolte.
      const next = !u.moved && chooseDestination(game, u);
      if (next && (step = act(game, { kind: 'move', unit: u.id, x: next.x, y: next.y }, { unit: u }))) yield step;
      continue;
    }
    if (!game.fanalError(u) && f.stars >= 10 && rng.chance(0.5) && (step = act(game, { kind: 'fanal', unit: u.id }, { unit: u }))) {
      yield step;
      continue;
    }
    const s = game.stats(u);
    const threatened = game.units.some((o) => o.owner !== f.id && chebyshev(o, u) <= 2);
    if (u.hp <= s.maxHp * 0.4 && !threatened && game.canHeal(u) && (step = act(game, { kind: 'heal', unit: u.id }, { unit: u }))) {
      yield step;
      continue;
    }
    const dest = chooseDestination(game, u);
    if (dest && (step = act(game, { kind: 'move', unit: u.id, x: dest.x, y: dest.y }, { unit: u }))) yield step;
    while (game.units.includes(u) && !game.result && (step = tryAttack(game, u))) yield step;
  }

  // 3. Bateaux : monter en rang quand ils sont au port.
  for (const u of game.unitsOf(f.id)) {
    if (!game.upgradeError(u) && (step = act(game, { kind: 'upgrade', unit: u.id }, { unit: u }))) yield step;
  }

  // 4. Un bâtiment qui se combine, une ambassade, si l'huile le permet.
  for (const type of ['fumoir', 'fonderie']) {
    if (f.stars < BUILDINGS[type].cost + 6) continue;
    const spot = game.tiles.find((t) => t.owner === f.id && !game.buildError(t.x, t.y, type));
    if (spot && (step = act(game, { kind: 'build', x: spot.x, y: spot.y, type }, { x: spot.x, y: spot.y }))) yield step;
  }
  if (f.stars >= 12) {
    const capital = game.cities.find((c) => !game.embassyError(c.id));
    if (capital && (step = act(game, { kind: 'embassy', city: capital.id }, { city: capital }))) yield step;
  }

  // 5. Recrutement et recherche, en alternance selon la taille de l'armée.
  const armySmall = () => game.unitsOf(f.id).length < game.citiesOf(f.id).length * 2;
  if (armySmall()) yield* trainUnits(game, f);
  const tech = RESEARCH_ORDER.find((t) => !game.researchError(f.id, t));
  if (tech && f.stars - game.techCost(f.id, tech) >= 0 && (step = act(game, { kind: 'research', tech }))) yield step;
  yield* trainUnits(game, f);
}

// Récompense d'un phare : l'économie d'abord, puis la défense ou la gloire.
function pickReward(game, city) {
  const level = city.rewards[0];
  if (level === 2) return 'atelier';
  if (level === 3) return game.units.some((u) => u.owner !== city.owner && chebyshev(u, city) <= 3) ? 'rempart' : 'tresor';
  if (level === 4) return 'rayonnement';
  return city.monuments > 0 ? 'avatar' : 'monument';
}

function* trainUnits(game, f) {
  const rng = game.aiRng;
  for (const city of rng.shuffle(game.citiesOf(f.id))) {
    const options = Object.keys(UNITS).filter((type) => !game.trainError(city, type));
    if (!options.length) continue;
    const scouts = game.unitsOf(f.id).filter((u) => u.type === 'guetteur').length;
    const weights = options.map((type) => {
      if (type === 'guetteur') return scouts < 1 ? 3 : 0.3;
      if (type === 'mortier') return 1.2;
      return UNITS[type].cost;
    });
    let r = rng.next() * weights.reduce((a, b) => a + b, 0);
    const type = options.find((_, i) => (r -= weights[i]) <= 0) ?? options[0];
    const step = act(game, { kind: 'train', city: city.id, type }, { city });
    if (step) yield step;
  }
}

function tryAttack(game, u) {
  let best = null;
  let bestScore = 0;
  for (const target of game.attackTargets(u)) {
    const { damage, retaliation } = game.previewCombat(u, target);
    const kills = damage >= target.hp;
    const score = damage - retaliation + (kills ? 8 : 0) + (u.hp - retaliation <= 0 ? -20 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = target;
    }
  }
  return best ? act(game, { kind: 'attack', unit: u.id, target: best.id }, { unit: u }) : null;
}

// Choisit la case atteignable qui rapproche le plus l'unité d'un objectif :
// villes à prendre, ennemis proches, sinon les zones inexplorées.
function chooseDestination(game, u) {
  const reach = game.reachable(u);
  if (!reach.size) return null;
  const fid = u.owner;
  const explored = (t) => game.isExplored(fid, t.x, t.y);

  let targets = game.cities.filter((c) => c.owner !== fid && explored(c));
  const enemies = game.units.filter((o) => o.owner !== fid && game.unitVisibleTo(fid, o));
  const ownCities = game.citiesOf(fid);
  const raiders = enemies.filter((e) => ownCities.some((c) => chebyshev(c, e) <= 2));
  // Une troupe sur deux va d'abord récolter ce qui est mûr dans le territoire.
  const crops = game.tiles.filter((t) => t.owner === fid && t.resource && t.regrowAt <= game.turn
    && !!RESOURCES[t.resource].water === !!u.vessel
    && (!RESOURCES[t.resource].tech || game.hasTech(fid, RESOURCES[t.resource].tech))
    && !game.unitAt(t.x, t.y));
  // Les guetteurs (et quelques autres) vont fouiller les ruines repérées.
  const ruins = game.tiles.filter((t) => t.ruin && explored(t) && !game.unitAt(t.x, t.y)
    && (t.terrain === 'land') === !u.vessel);
  if (!raiders.length && ruins.length && (u.type === 'guetteur' || u.id % 3 === 0)) targets = ruins;
  else if (!raiders.length && crops.length && u.id % 2 === 0) targets = crops;
  else targets = [...targets, ...raiders];
  if (!targets.length) targets = enemies;
  let field = distanceField(game, u, targets);
  const here = field[u.y * game.size + u.x];
  if (!targets.length || here === Infinity) {
    const frontier = game.tiles.filter((t) => explored(t) && game.around(t.x, t.y).some((n) => !explored(n)));
    field = distanceField(game, u, frontier);
  }

  let best = null;
  let bestD = field[u.y * game.size + u.x];
  for (const step of reach.values()) {
    const d = field[step.y * game.size + step.x] + game.aiRng.next() * 0.5;
    if (d < bestD) {
      bestD = d;
      best = step;
    }
  }
  return best;
}

// Distance (en coups) de chaque case vers l'objectif le plus proche, en
// respectant les règles d'embarquement : on ne prend la mer que depuis un port.
function distanceField(game, u, targets) {
  const n = game.size * game.size;
  const dist = new Array(n).fill(Infinity);
  const sail = game.hasTech(u.owner, 'navigation') || !!u.vessel;
  const deep = u.vessel === 'navire' || u.vessel === 'nef';
  const passable = (t) => !t.blocked && ((t.terrain === 'land' && game.canClimb(u, t)) || (sail && (t.terrain === 'shallow' || deep)));
  const allowed = (a, b) => {
    if (!passable(a) || !passable(b)) return false;
    if (a.terrain === 'land' && b.terrain !== 'land') return game.isPortOf(b, u.owner);
    return true;
  };
  const queue = [];
  for (const t of targets) {
    const k = t.y * game.size + t.x;
    if (dist[k] === Infinity) {
      dist[k] = 0;
      queue.push(game.tile(t.x, t.y));
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const b = queue[i];
    const db = dist[b.y * game.size + b.x];
    for (const a of game.around(b.x, b.y)) {
      const k = a.y * game.size + a.x;
      if (dist[k] !== Infinity || !allowed(a, b)) continue;
      dist[k] = db + (a.feature ? 1.5 : 1);
      queue.push(a);
    }
  }
  return dist;
}
