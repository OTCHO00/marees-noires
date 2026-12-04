import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { generateMap } from '../src/core/map.js';
import { aiTurn } from '../src/core/ai.js';
import { TECHS, BRANCHES } from '../src/core/data.js';
import { applyAction } from '../src/core/actions.js';

const players = [{ faction: 0, human: true }, { faction: 1 }, { faction: 2 }];

test('la génération est déterministe pour une même graine', () => {
  const a = generateMap({ size: 16, factions: 3, seed: 42 });
  const b = generateMap({ size: 16, factions: 3, seed: 42 });
  assert.deepEqual(a.tiles, b.tiles);
  assert.equal(a.capitals.length, 3);
});

test('chaque faction démarre avec une capitale et un acolyte', () => {
  const g = new Game({ size: 16, players, seed: 7 });
  for (const f of g.factions) {
    assert.equal(g.citiesOf(f.id).length, 1);
    assert.ok(g.citiesOf(f.id)[0].capital);
    assert.equal(g.unitsOf(f.id).length, 1);
  }
});

test('un acolyte se déplace de deux cases en ligne droite, une en diagonale', () => {
  const g = new Game({ size: 16, players, seed: 3 });
  const u = g.unitsOf(0)[0];
  // Deux cases en ligne droite, une seule en diagonale : au plus 2 pas en tout.
  for (const t of g.around(u.x, u.y, 2)) Object.assign(t, { terrain: 'land', feature: null, blocked: false });
  for (const o of g.units) if (o !== u && Math.max(Math.abs(o.x - u.x), Math.abs(o.y - u.y)) <= 3) o.x = -9;
  const reach = [...g.reachable(u).values()];
  for (const step of reach) assert.ok(Math.abs(step.x - u.x) + Math.abs(step.y - u.y) <= 2, `${step.x},${step.y}`);
  assert.ok(reach.some((step) => Math.abs(step.x - u.x) === 2 && step.y === u.y));
  assert.ok(reach.some((step) => Math.abs(step.x - u.x) === 1 && Math.abs(step.y - u.y) === 1));
  assert.equal(reach.length, 12);
});

test('le combat inflige des dégâts et la riposte', () => {
  const g = new Game({ size: 16, players, seed: 5 });
  const a = g.unitsOf(0)[0];
  const d = g.unitsOf(1)[0];
  d.x = a.x + 1; d.y = a.y; // placement artificiel côte à côte
  g.tile(d.x, d.y).terrain = 'land'; g.tile(d.x, d.y).feature = null; g.tile(d.x, d.y).city = null;
  g.reveal(0, a.x, a.y, 2);
  const { damage, retaliation } = g.attack(a, d);
  assert.equal(damage, 5);
  assert.equal(d.hp, 5);
  assert.ok(retaliation > 0);
});

// Pose une troupe fraîche sur une case (comme si elle y avait passé le tour).
function standOn(g, u, t) {
  u.x = t.x;
  u.y = t.y;
  u.moved = false;
  u.attacked = false;
}

test('une troupe récolte la case où elle commence son tour', () => {
  const g = new Game({ size: 16, players, seed: 11 });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const basalte = g.around(cap.x, cap.y).find((t) => t.resource === 'basalte');
  assert.ok(basalte, 'la capitale a un basalte');
  const u = g.unitsOf(f.id)[0];
  standOn(g, u, basalte);
  u.moved = true;
  assert.match(g.harvestError(u), /commencer son tour/);
  u.moved = false;
  const stars = f.stars;
  assert.ok(g.harvest(u));
  assert.equal(cap.pop, 1);
  assert.equal(f.stars, stars, 'la récolte est gratuite');
  assert.ok(u.moved && u.attacked, 'récolter prend l’action');
  assert.equal(basalte.resource, null);
});

test('un jardin repousse après la récolte', () => {
  const g = new Game({ size: 16, players, seed: 11 });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const ferme = g.around(cap.x, cap.y).find((t) => t.resource === 'ferme');
  const u = g.unitsOf(f.id)[0];
  standOn(g, u, ferme);
  f.techs.delete('cultures'); // la Lanterne démarre avec les Cultures
  assert.match(g.harvestError(u), /Cultures/);
  f.techs.add('cultures');
  assert.ok(g.harvest(u));
  assert.equal(ferme.resource, 'ferme');
  standOn(g, u, ferme);
  assert.match(g.harvestError(u), /Repousse/);
});

test('les falaises demandent les Cordées', () => {
  const g = new Game({ size: 16, players, seed: 3 });
  const u = g.unitsOf(0)[0];
  const t = g.around(u.x, u.y).find((n) => n.terrain === 'land' && n.city == null);
  t.feature = 'falaise';
  const k = t.y * g.size + t.x;
  assert.ok(!g.reachable(u).has(k));
  g.faction(0).techs.add('cordees');
  assert.ok(g.reachable(u).has(k));
});

test('on prend la mer depuis un port, et le bateau monte deux fois en rang', () => {
  // Une partie dont la capitale touche la mer.
  const coastal = (g) => g.around(g.citiesOf(0)[0].x, g.citiesOf(0)[0].y).find((t) => t.terrain === 'shallow' && t.owner === 0
    && g.around(t.x, t.y).some((n) => n.terrain === 'land' && n.owner === 0));
  let g = null;
  for (let seed = 1; !g || !coastal(g); seed++) g = new Game({ size: 16, players, seed, sandbox: true });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const water = coastal(g);
  assert.match(g.portError(water.x, water.y), /Navigation/);
  f.techs.add('navigation');
  const u = g.unitsOf(f.id)[0];
  const k = water.y * g.size + water.x;
  assert.ok(!g.reachable(u).has(k), 'pas d’embarquement sans port');
  assert.ok(g.buildPort(water.x, water.y));
  // La troupe doit toucher le port pour embarquer.
  const shore = g.around(water.x, water.y).find((n) => n.terrain === 'land' && n.owner === f.id && !g.unitAt(n.x, n.y));
  standOn(g, u, shore ?? cap);
  assert.ok(g.moveUnit(u, water.x, water.y));
  assert.equal(u.vessel, 'barque');
  assert.match(g.upgradeError(u), /Navires noirs/);
  f.techs.add('navires');
  assert.ok(g.upgradeShip(u));
  assert.equal(u.vessel, 'navire');
  f.techs.add('nefs');
  assert.ok(g.upgradeShip(u));
  assert.equal(u.vessel, 'nef');
  assert.ok(g.upgradeError(u));
});

test('les phares grandissent par les récoltes, pas par les combats', () => {
  const g = new Game({ size: 16, players, seed: 7 });
  const cap = g.citiesOf(0)[0];
  // Points à réunir pour chaque niveau : 2, 2, 3, 4.
  const needs = [];
  for (let level = 1; level <= 4; level++) needs.push(g.growthNeeded({ level }));
  assert.deepEqual(needs, [2, 2, 3, 4]);
  // Abattre un tentacule ne donne que de l'huile.
  g.krakenWarn();
  g.krakenStrike();
  const t = g.unitsOf(-1)[0];
  const pop = cap.pop;
  g.kill(t, g.unitsOf(0)[0]);
  assert.equal(cap.pop, pop);
  assert.equal(cap.level, 1);
  // Deux récoltes de basalte suffisent pour le niveau 2.
  g.addPop(cap, 2);
  assert.equal(cap.level, 2);
});

test('chaque capitale a un phare éteint à trois ou quatre cases et de quoi récolter', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    for (const type of ['archipel', 'continent', 'atolls', 'recifs', 'cratere']) {
      const map = generateMap({ size: 16, factions: 3, seed, type });
      for (const cap of map.capitals) {
        const near = map.villages.filter((v) => Math.max(Math.abs(v.x - cap.x), Math.abs(v.y - cap.y)) <= 4);
        assert.ok(near.length >= 1, `${type}/${seed} : un phare éteint près de la capitale`);
        const around = map.tiles.filter((t) => Math.max(Math.abs(t.x - cap.x), Math.abs(t.y - cap.y)) === 1);
        assert.ok(around.filter((t) => t.resource === 'basalte' || t.resource === 'ferme').length >= 3, `${type}/${seed} : ressources`);
      }
    }
  }
});

test('croiser un culte le révèle et offre un point à chaque phare', () => {
  const g = new Game({ size: 16, players, seed: 5 });
  const me = g.current;
  const cap = g.citiesOf(me.id)[0];
  assert.deepEqual([...me.met], [me.id]);
  const other = g.unitsOf(1)[0];
  other.x = cap.x + 1;
  other.y = cap.y;
  g.checkContacts(me.id);
  assert.ok(me.met.has(1));
  assert.equal(cap.pop, 1);
});

test('des parties IA contre IA se terminent sans erreur', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const g = new Game({ size: 18, players: [{ faction: 0 }, { faction: 1 }, { faction: 2 }], seed });
    while (!g.result) {
      for (const _ of aiTurn(g)) { /* exécute le tour */ }
      g.endTurn();
    }
    assert.ok(g.result.winner != null);
  }
});

test('le Kraken prévient, frappe la zone puis laisse des tentacules', () => {
  const g = new Game({ size: 16, players, seed: 9 });
  g.krakenWarn();
  const zone = g.krakenZone;
  assert.ok(zone && zone.tiles.length > 1);
  const u = g.unitsOf(0)[0];
  const spot = zone.tiles.find((t) => !g.unitAt(t.x, t.y));
  u.x = spot.x;
  u.y = spot.y;
  const hp = u.hp;
  g.krakenStrike();
  assert.equal(g.krakenZone, null);
  assert.ok(u.hp < hp || !g.units.includes(u));
  const tentacles = g.unitsOf(-1);
  assert.ok(tentacles.length >= 1);
  assert.ok(tentacles.every((t) => g.tile(t.x, t.y).terrain !== 'land'));
  // Ils replongent à la fin de leur vie.
  g.turn = tentacles[0].expires;
  g.krakenRound();
  assert.equal(g.unitsOf(-1).length, 0);
});

test('abattre un tentacule rapporte de l’huile', () => {
  const g = new Game({ size: 16, players, seed: 9 });
  g.krakenWarn();
  g.krakenStrike();
  const t = g.unitsOf(-1)[0];
  const u = g.unitsOf(0)[0];
  const stars = g.faction(0).stars;
  g.kill(t, u);
  assert.equal(g.faction(0).stars, stars + 3);
  assert.equal(g.faction(0).kills, 1);
});

test('le bac à sable rend tout gratuit, sans lever la brume', () => {
  const g = new Game({ size: 16, players, seed: 4, sandbox: true });
  const me = g.current;
  assert.ok(me.explored.size < 16 * 16);
  assert.equal(new Game({ size: 16, players, seed: 4, reveal: true }).current.explored.size, 16 * 16);
  const cap = g.citiesOf(me.id)[0];
  g.unitAt(cap.x, cap.y).x += 1; // libère la cité
  assert.ok(g.research('harpons'));
  assert.ok(g.train(cap, 'harponneur'));
  assert.equal(me.stars, 9999);
});

test('la Liturgie augmente l’huile ; la Lumière a laissé place à l’Abondance', () => {
  const g = new Game({ size: 16, players, seed: 12 });
  const f = g.current;
  f.stars = 200;
  const before = g.income(f.id);
  assert.ok(g.research('liturgie'));
  assert.equal(g.income(f.id), before + 1);
  for (const t of ['guet', 'sourdes', 'oeil', 'eveil']) assert.equal(TECHS[t], undefined, t);
  assert.equal(BRANCHES.length, 5);
  for (const t of Object.values(TECHS)) assert.ok(t.branch < BRANCHES.length);
});

test('le sacrifice rapporte de l’huile', () => {
  const g = new Game({ size: 16, players, seed: 13 });
  const f = g.current;
  f.stars = 500;
  for (const t of ['liturgie', 'diplomatie', 'sacrifice']) assert.ok(g.research(t), t);
  const u = g.unitsOf(f.id)[0];
  u.moved = false;
  u.attacked = false;
  const stars = f.stars;
  assert.ok(g.sacrifice(u));
  assert.equal(f.stars, stars + 5);
  assert.equal(g.result, null);
});

test('le cœur du Cratère est infranchissable, mais un anneau d’eau l’entoure', () => {
  for (const size of [16, 20, 24]) {
    const g = new Game({ size, players, seed: 4, mapType: 'cratere' });
    const heart = g.tiles.filter((t) => t.blocked);
    assert.ok(heart.length > 0);
    // Autour du cœur, il reste de l'eau libre.
    const ring = g.tiles.filter((t) => !t.blocked && t.terrain !== 'land' && heart.some((h) => Math.max(Math.abs(h.x - t.x), Math.abs(h.y - t.y)) === 1));
    assert.ok(ring.length >= 8, `anneau navigable (${size})`);
    // Un navire juste à côté ne peut pas y entrer.
    const u = g.unitsOf(0)[0];
    Object.assign(u, { x: ring[0].x, y: ring[0].y, vessel: 'nef', moved: false });
    for (const step of g.reachable(u).values()) assert.ok(!g.tile(step.x, step.y).blocked);
  }
});

// État comparable d'une partie : ce qui doit être identique chez tous les joueurs.
function snapshot(g) {
  return JSON.stringify({
    turn: g.turn,
    current: g.current.id,
    result: g.result,
    units: g.units.map((u) => [u.id, u.type, u.owner, u.x, u.y, u.hp, u.vessel]),
    cities: g.cities.map((c) => [c.id, c.owner, c.level, c.pop]),
    factions: g.factions.map((f) => [f.id, f.stars, [...f.techs].sort(), f.alive]),
    tiles: g.tiles.map((t) => [t.terrain, t.resource, t.owner, t.building, t.regrowAt]),
  });
}

test('une partie se rejoue à l’identique à partir de sa graine et de ses actions', () => {
  const settings = { size: 16, players: [{ faction: 0 }, { faction: 1 }, { faction: 2 }], seed: 21, mapType: 'atolls' };
  const g = new Game(settings);
  const log = [];
  for (let i = 0; i < 40 && !g.result; i++) {
    for (const step of aiTurn(g)) log.push(step.action);
    applyAction(g, { kind: 'end' });
    log.push({ kind: 'end' });
  }
  // Les actions passent par du JSON, comme sur le réseau.
  const replay = new Game(settings);
  for (const a of JSON.parse(JSON.stringify(log))) assert.ok(applyAction(replay, a), JSON.stringify(a));
  assert.equal(snapshot(replay), snapshot(g));
});

test('une action d’un joueur qui n’a pas la main est refusée', () => {
  const g = new Game({ size: 16, players, seed: 5 });
  const other = g.unitsOf(1)[0];
  const n = [...g.reachable({ ...other, moved: false }).values()][0];
  assert.equal(applyAction(g, { kind: 'move', unit: other.id, x: n?.x ?? 0, y: n?.y ?? 0 }), false);
  assert.equal(applyAction(g, { kind: 'move', unit: 99999, x: 0, y: 0 }), false);
  assert.equal(applyAction(g, { kind: 'inconnue' }), false);
});

// ---------- Règles inspirées de Polytopia ----------

// Une case de terre nue libre à côté de `p` (préparée si besoin).
function plainNear(g, p, { owner } = {}) {
  const t = g.around(p.x, p.y).find((n) => n.city == null && !g.unitAt(n.x, n.y) && !n.blocked);
  Object.assign(t, { terrain: 'land', feature: null, resource: null, building: null, ruin: false });
  if (owner != null) t.owner = owner;
  return t;
}

test('chaque niveau de phare offre un choix de récompense', () => {
  const g = new Game({ size: 16, players, seed: 11 });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const income = g.income(f.id);
  g.addPop(cap, 2);
  assert.equal(cap.level, 2);
  assert.deepEqual(g.rewardOptions(cap).map((o) => o.id), ['atelier', 'eclaireur']);
  assert.ok(!applyAction(g, { kind: 'reward', city: cap.id, choice: 'tresor' }), 'pas une option de ce niveau');
  assert.ok(applyAction(g, { kind: 'reward', city: cap.id, choice: 'atelier' }));
  assert.equal(g.income(f.id), income + 2, 'niveau 2 et atelier');
  g.addPop(cap, 3);
  const stars = f.stars;
  assert.ok(applyAction(g, { kind: 'reward', city: cap.id, choice: 'tresor' }));
  assert.equal(f.stars, stars + 5);
});

test('un phare de niveau 5 peut appeler un avatar', () => {
  const g = new Game({ size: 16, players, seed: 11 });
  const cap = g.citiesOf(0)[0];
  cap.level = 4;
  g.addPop(cap, 5);
  assert.equal(g.rewardOptions(cap)[1].id, 'avatar');
  const n = g.units.length;
  assert.ok(applyAction(g, { kind: 'reward', city: cap.id, choice: 'avatar' }));
  assert.equal(g.units.length, n + 1);
  assert.equal(g.units.at(-1).type, 'avatar');
});

test('vétéran après trois victoires : +5 PV et soin complet', () => {
  const g = new Game({ size: 16, players, seed: 5 });
  const u = g.unitsOf(0)[0];
  u.kills = 3;
  u.hp = 3;
  assert.ok(applyAction(g, { kind: 'promote', unit: u.id }));
  assert.equal(g.stats(u).maxHp, 15);
  assert.equal(u.hp, 15);
  assert.ok(!g.canPromote(u));
});

test('repli, acharnement, éclaboussure et retranchement', () => {
  const g = new Game({ size: 16, players, seed: 5 });
  const me = g.unitsOf(0)[0];
  const foe = g.unitsOf(1)[0];
  // Repli : le guetteur peut bouger après avoir frappé.
  me.type = 'guetteur';
  const spot = plainNear(g, me);
  Object.assign(foe, { x: spot.x, y: spot.y, hp: 10 });
  g.reveal(0, me.x, me.y, 2);
  g.attack(me, foe);
  assert.equal(me.moved, false);
  // Acharnement : l'avatar frappe de nouveau après une victoire.
  me.type = 'avatar';
  Object.assign(me, { attacked: false, moved: false });
  Object.assign(foe, { hp: 1 });
  if (!g.units.includes(foe)) g.units.push(foe);
  g.attack(me, foe);
  assert.equal(me.attacked, false);
  // Éclaboussure : les voisins de la cible sont touchés aussi.
  const g2 = new Game({ size: 16, players, seed: 5 });
  const m = g2.unitsOf(0)[0];
  m.type = 'mortier';
  const target = g2.unitsOf(1)[0];
  const t1 = plainNear(g2, m);
  Object.assign(target, { x: t1.x, y: t1.y });
  const t2 = plainNear(g2, target);
  const other = { ...target, id: 999, x: t2.x, y: t2.y, hp: 10 };
  g2.units.push(other);
  g2.reveal(0, m.x, m.y, 3);
  g2.attack(m, target);
  assert.ok(other.hp < 10 || !g2.units.includes(other));
  // Retranchement : seuls ceux qui savent se retrancher profitent du phare.
  const cap = g2.citiesOf(0)[0];
  const guard = { id: 1000, type: 'gardien', owner: 0, x: cap.x, y: cap.y, hp: 15, vessel: null };
  const scout = { ...guard, type: 'guetteur' };
  assert.equal(g2.defenseBonus(guard), 1.5);
  assert.equal(g2.defenseBonus(scout), 1);
  cap.wall = true;
  assert.equal(g2.defenseBonus(guard), 4);
});

test('chaque culte a son savoir de départ, son avantage et son unité', () => {
  const g = new Game({ size: 16, players: [{ faction: 0, human: true }, { faction: 1 }, { faction: 2 }], seed: 5, sandbox: true });
  assert.ok(g.faction(0).techs.has('cultures'));
  assert.ok(g.faction(1).techs.has('navigation'));
  assert.ok(g.faction(2).techs.has('liturgie'));
  const cap = g.citiesOf(0)[0];
  g.unitAt(cap.x, cap.y).x += 1;
  assert.match(g.trainError(cap, 'plongeur'), /autre culte/);
  assert.equal(g.trainError(cap, 'porteflamme'), null);
  assert.match(g.trainError(cap, 'avatar'), /ne se recrute pas/);
  // La Lanterne voit plus loin ; le Porte-Fanal voit à trois cases (+1).
  const u = g.unitsOf(0)[0];
  assert.equal(g.visionRadius({ ...u, type: 'acolyte' }), 2);
  assert.equal(g.visionRadius({ ...u, type: 'porteflamme' }), 4);
  // Le Voilé n'apparaît qu'au contact.
  const veiled = { id: 2000, type: 'voile', owner: 2, x: u.x + 2, y: u.y, hp: 8, vessel: null };
  g.units.push(veiled);
  g.reveal(0, u.x, u.y, 3);
  assert.equal(g.unitVisibleTo(0, veiled), false);
});

test('le plongeur marche sur les hauts-fonds sans bateau', () => {
  const g = new Game({ size: 16, players: [{ faction: 1, human: true }, { faction: 0 }, { faction: 2 }], seed: 2 });
  const u = g.unitsOf(1)[0];
  u.type = 'plongeur';
  const water = g.around(u.x, u.y).find((t) => !g.unitAt(t.x, t.y));
  Object.assign(water, { terrain: 'shallow', building: null, feature: null });
  assert.ok(g.reachable(u).has(water.y * g.size + water.x));
  assert.ok(g.moveUnit(u, water.x, water.y));
  assert.equal(u.vessel, null);
});

test('une ruine fouillée donne une récompense', () => {
  const g = new Game({ size: 16, players, seed: 6 });
  const u = g.unitsOf(0)[0];
  const t = plainNear(g, u);
  t.ruin = true;
  standOn(g, u, t);
  const before = JSON.stringify([g.faction(0).stars, [...g.faction(0).techs], g.units.length, g.faction(0).explored.size]);
  let reward = null;
  g.on((e) => { if (e.type === 'ruin') reward = e.reward; });
  assert.ok(applyAction(g, { kind: 'explore', unit: u.id }));
  assert.ok(reward);
  assert.equal(t.ruin, false);
  const cap = g.citiesOf(0)[0];
  const after = JSON.stringify([g.faction(0).stars, [...g.faction(0).techs], g.units.length, g.faction(0).explored.size]);
  assert.ok(after !== before || cap.pop > 0, `la récompense ${reward} change quelque chose`);
});

test('un fumoir rapporte selon les ressources voisines', () => {
  const g = new Game({ size: 16, players, seed: 11, sandbox: true });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const spot = plainNear(g, cap, { owner: f.id });
  spot.region = cap.id;
  for (const n of g.around(spot.x, spot.y)) if (n.resource === 'ferme' || n.resource === 'banc' || n.resource === 'nacre') n.resource = null;
  const near = g.around(spot.x, spot.y).filter((n) => n.city == null && n !== spot).slice(0, 2);
  for (const n of near) Object.assign(n, { terrain: 'land', resource: 'ferme', feature: null });
  assert.match(g.buildError(spot.x, spot.y, 'fumoir'), /Pêche aveugle/);
  f.techs.add('peche');
  let gain = 0;
  g.on((e) => { if (e.type === 'build') gain = e.amount; });
  assert.ok(applyAction(g, { kind: 'build', x: spot.x, y: spot.y, type: 'fumoir' }));
  assert.equal(spot.building, 'fumoir');
  assert.equal(gain, g.comboCount(spot.x, spot.y, 'fumoir'));
  assert.ok(gain >= 2);
});

test('une route double la vitesse dans le territoire', () => {
  const g = new Game({ size: 16, players, seed: 11, sandbox: true });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const u = g.unitsOf(f.id)[0];
  u.type = 'gardien'; // une case par tour
  const a = plainNear(g, cap, { owner: f.id });
  const b = g.around(a.x, a.y).find((n) => n.city == null && n !== a && Math.max(Math.abs(n.x - cap.x), Math.abs(n.y - cap.y)) === 2);
  Object.assign(b, { terrain: 'land', feature: null, owner: f.id, resource: null });
  standOn(g, u, cap);
  f.techs.add('cultures');
  assert.ok(!g.reachable(u).has(b.y * g.size + b.x));
  assert.ok(applyAction(g, { kind: 'road', x: a.x, y: a.y }));
  assert.ok(applyAction(g, { kind: 'road', x: b.x, y: b.y }));
  assert.ok(g.reachable(u).has(b.y * g.size + b.x), 'deux demi-cases de route');
});

test('paix, ambassade et rupture', () => {
  const g = new Game({ size: 16, players, seed: 5, sandbox: true });
  const me = g.faction(0);
  const other = g.faction(1);
  me.met.add(1);
  other.met.add(0);
  assert.ok(applyAction(g, { kind: 'propose', to: 1 }));
  assert.ok(other.proposals.has(0));
  // L'autre culte accepte à son tour.
  g.currentIndex = 1;
  assert.ok(applyAction(g, { kind: 'accept', from: 0 }));
  assert.ok(g.atPeace(0, 1) && g.atPeace(1, 0));
  // En paix, on ne peut plus s'attaquer.
  const a = g.unitsOf(1)[0];
  const b = g.unitsOf(0)[0];
  b.x = a.x + 1;
  b.y = a.y;
  a.attacked = false;
  assert.equal(g.attackTargets(a).includes(b), false);
  // Ambassade dans la capitale du culte 0.
  me.techs.add('liturgie');
  other.techs.add('diplomatie');
  other.stars = 50;
  g.reveal(1, g.citiesOf(0)[0].x, g.citiesOf(0)[0].y, 1);
  const income = g.income(0);
  assert.ok(applyAction(g, { kind: 'embassy', city: g.citiesOf(0)[0].id }));
  assert.equal(g.income(0), income + 4, '+2 doublé par la paix');
  assert.ok(applyAction(g, { kind: 'war', to: 0 }));
  assert.ok(!g.atPeace(0, 1));
});

test('en ligne, la partie continue quand un joueur humain est éliminé', () => {
  const setup = { size: 16, seed: 8, mapType: 'archipel', online: true, players: [{ faction: 0, human: true }, { faction: 1, human: true }, { faction: 2 }] };
  const g = Game.fromSetup(setup);
  for (const c of g.citiesOf(0)) c.owner = 1;
  g.checkElimination(0);
  assert.equal(g.faction(0).alive, false);
  assert.equal(g.result, null, 'deux cultes restent en jeu');
  // Hors ligne, perdre son culte termine la partie.
  const solo = new Game({ ...setup, online: false });
  for (const c of solo.citiesOf(0)) c.owner = 1;
  solo.checkElimination(0);
  assert.deepEqual(solo.result, { winner: null, reason: 'defeat' });
});

test('un tentacule regarde la côte et ne frappe que les 3 cases devant lui', () => {
  const g = new Game({ size: 16, players, seed: 9 });
  g.krakenWarn();
  g.krakenStrike();
  const t = g.unitsOf(-1)[0];
  assert.ok(t?.dir, 'le tentacule a une direction');
  const front = g.tentacleFront(t);
  assert.equal(front.length, 3);
  // Une troupe devant lui est fouettée au début du tour de son culte…
  const spot = front.find((n) => !g.unitAt(n.x, n.y) && !n.blocked);
  const u = { id: 5000, type: 'acolyte', owner: 0, x: spot.x, y: spot.y, hp: 10, vessel: null, home: null };
  g.units.push(u);
  g.beginTurn(g.faction(0), { income: false });
  assert.ok(u.hp < 10 || !g.units.includes(u), 'la troupe devant lui a été touchée');
  // … mais pas une troupe derrière lui.
  const back = g.around(t.x, t.y).find((n) => !front.includes(n) && !g.unitAt(n.x, n.y) && !n.blocked
    && (n.x - t.x) * t.dir.x + (n.y - t.y) * t.dir.y < 0);
  const v = { id: 5001, type: 'acolyte', owner: 1, x: back.x, y: back.y, hp: 10, vessel: null, home: null };
  g.units.push(v);
  g.beginTurn(g.faction(1), { income: false });
  assert.equal(v.hp, 10, 'derrière lui, on ne risque rien');
});

test('harponnage : tuer d’un coup hale le harponneur et lui permet d’enchaîner', () => {
  const g = new Game({ size: 16, players, seed: 5 });
  const me = g.unitsOf(0)[0];
  me.type = 'harponneur';
  // Une bande de terre nue : harponneur, case vide, proie, voisin, ennemi lointain.
  const y = 8;
  const row = [3, 4, 5, 6, 7, 8, 9].map((x) => g.tile(x, y));
  for (const t of row) Object.assign(t, { terrain: 'land', feature: null, city: null, blocked: false, ruin: false });
  g.units = g.units.filter((u) => u === me);
  standOn(g, me, row[0]);
  const foe = (x, hp) => {
    const u = { id: 500 + x, type: 'acolyte', owner: 1, x, y, hp, vessel: null };
    g.units.push(u);
    return u;
  };
  const prey = foe(5, 1);
  const next = foe(6, 1);
  const far = foe(8, 10);
  g.reveal(0, 5, y, 4);
  assert.ok(g.attackTargets(me).includes(prey));
  g.attack(me, prey);
  assert.equal(g.units.includes(prey), false);
  assert.deepEqual([me.x, me.y], [5, y], 'il prend la place de sa proie');
  assert.equal(me.attacked, false, 'un ennemi voisin : il peut enchaîner');
  assert.deepEqual(g.attackTargets(me), [next], 'seulement à une case');
  g.attack(me, next);
  assert.deepEqual([me.x, me.y], [6, y]);
  assert.equal(me.attacked, true, 'plus d’ennemi voisin : la chaîne s’arrête');
  assert.ok(g.units.includes(far));
  // S'il ne tue pas, il reste où il est.
  g.beginTurn(g.current, { income: false });
  Object.assign(far, { x: 8, type: 'gardien', hp: 15 });
  g.attack(me, far);
  assert.deepEqual([me.x, me.y], [6, y]);
  assert.equal(me.attacked, true);
});

test('un fanal étend le territoire et accueille un fidèle', () => {
  const g = new Game({ size: 16, players, seed: 7, sandbox: true });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const u = g.unitsOf(f.id)[0];
  f.techs.add('fanaux');
  const spot = g.around(cap.x, cap.y, 2).find((t) => Math.max(Math.abs(t.x - cap.x), Math.abs(t.y - cap.y)) === 2
    && !g.fanalError({ ...u, x: t.x, y: t.y, moved: false, attacked: false }));
  assert.ok(spot, 'un emplacement de fanal existe');
  standOn(g, u, spot);
  f.techs.delete('fanaux');
  assert.match(g.fanalError(u), /Fanaux/);
  f.techs.add('fanaux');
  const fanal = applyAction(g, { kind: 'fanal', unit: u.id }) && g.cityAt(spot.x, spot.y);
  assert.ok(fanal?.fanal);
  assert.equal(g.capacity(fanal), 1);
  assert.equal(g.phares(f.id).length, 1, 'un fanal n’est pas un phare');
});

test('Greniers, Processions et Grand Phare', () => {
  const g = new Game({ size: 16, players, seed: 11 });
  const f = g.current;
  const cap = g.citiesOf(f.id)[0];
  const basalte = g.around(cap.x, cap.y).find((t) => t.resource === 'basalte');
  const u = g.unitsOf(f.id)[0];
  // Sans les savoirs : ni huile, ni marche après la récolte.
  standOn(g, u, basalte);
  let stars = f.stars;
  assert.ok(g.harvest(u));
  assert.equal(f.stars, stars);
  assert.equal(u.moved, true);
  // Greniers (+1 huile) et Processions (la troupe peut repartir).
  for (const t of ['fanaux', 'greniers', 'processions', 'grandphare']) f.techs.add(t);
  const other = g.around(cap.x, cap.y).find((t) => t.resource === 'basalte' && t !== basalte)
    ?? Object.assign(plainNear(g, cap, { owner: f.id }), { resource: 'basalte', region: cap.id });
  standOn(g, u, other);
  stars = f.stars;
  assert.ok(g.harvest(u));
  assert.equal(f.stars, stars + 1);
  assert.equal(u.moved, false);
  assert.ok(g.reachable(u).size > 0);
  assert.ok(g.harvestError(u), 'une seule récolte par tour');
  // Grand Phare : +2 huile par phare de niveau 5 ou plus.
  cap.level = 4;
  const before = g.income(f.id);
  cap.level = 5;
  assert.equal(g.income(f.id), before + 1 + 2);
});

test('dégâts fixes : harponneur 10, mortier 11 et la moitié aux voisins', () => {
  const g = new Game({ size: 16, players, seed: 5 });
  const me = g.unitsOf(0)[0];
  const y = 8;
  for (const x of [3, 4, 5, 6, 7]) Object.assign(g.tile(x, y), { terrain: 'land', feature: null, city: null, blocked: false, ruin: false });
  g.units = g.units.filter((u) => u === me);
  const foe = (x, type, hp) => {
    const u = { id: 700 + x, type, owner: 1, x, y, hp, vessel: null };
    g.units.push(u);
    return u;
  };
  // Le harponneur fait 10, même à un Gardien (15 PV, défense 3).
  me.type = 'harponneur';
  standOn(g, me, g.tile(3, y));
  const guard = foe(5, 'gardien', 15);
  g.reveal(0, 4, y, 3);
  assert.equal(g.previewCombat(me, guard).damage, 10);
  g.attack(me, guard);
  assert.equal(guard.hp, 5);
  // Le mortier fait 11, et 5 au voisin de sa cible.
  me.type = 'mortier';
  standOn(g, me, g.tile(3, y));
  Object.assign(guard, { hp: 15 });
  const near = foe(6, 'gardien', 15);
  g.attack(me, guard);
  assert.equal(guard.hp, 4);
  assert.equal(near.hp, 10);
});
