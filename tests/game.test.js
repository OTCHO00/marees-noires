import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { generateMap } from '../src/core/map.js';
import { aiTurn } from '../src/core/ai.js';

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

test('un acolyte ne se déplace que d’une case', () => {
  const g = new Game({ size: 16, players, seed: 3 });
  const u = g.unitsOf(0)[0];
  for (const step of g.reachable(u).values()) assert.ok(Math.max(Math.abs(step.x - u.x), Math.abs(step.y - u.y)) <= 1);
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

test('un fanal étend le territoire et accueille un fidèle', () => {
  const g = new Game({ size: 16, players, seed: 7, sandbox: true });
  const f = g.current;
  f.techs.add('fanaux');
  const cap = g.citiesOf(f.id)[0];
  const u = g.unitsOf(f.id)[0];
  // Une terre à deux cases de la capitale, à la lisière du territoire.
  const spot = g.around(cap.x, cap.y, 2).find((t) => t.terrain === 'land' && t.city == null && !t.feature
    && Math.max(Math.abs(t.x - cap.x), Math.abs(t.y - cap.y)) === 2 && !g.fanalError({ ...u, x: t.x, y: t.y, moved: false, attacked: false }));
  assert.ok(spot, 'un emplacement de fanal existe');
  standOn(g, u, spot);
  const fanal = g.buildFanal(u);
  assert.ok(fanal?.fanal);
  assert.equal(g.capacity(fanal), 1);
  assert.equal(g.phares(f.id).length, 1, 'un fanal n’est pas un phare');
  assert.equal(g.income(f.id), 2, 'un fanal ne rapporte pas d’huile');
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
  // +3 huile, et parfois davantage si le phare monte de niveau avec les points.
  assert.ok(g.faction(0).stars >= stars + 3);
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

test('les savoirs de la Foi et de la Lumière ont un effet', () => {
  const g = new Game({ size: 16, players, seed: 12 });
  const f = g.current;
  f.stars = 200;
  const before = g.income(f.id);
  assert.ok(g.research('liturgie'));
  assert.equal(g.income(f.id), before + 1);
  for (const t of ['guet', 'fanaux', 'sourdes', 'oeil']) assert.ok(g.research(t), t);
  assert.equal(f.explored.size, 16 * 16);
});

test('le sacrifice rapporte de l’huile et l’Éveil fait gagner', () => {
  const g = new Game({ size: 16, players, seed: 13 });
  const f = g.current;
  f.stars = 500;
  for (const t of ['liturgie', 'processions', 'sacrifice']) assert.ok(g.research(t), t);
  const u = g.unitsOf(f.id)[0];
  u.moved = false;
  u.attacked = false;
  const stars = f.stars;
  assert.ok(g.sacrifice(u));
  assert.equal(f.stars, stars + 5);
  assert.ok(g.research('eveil'));
  assert.deepEqual(g.result, { winner: f.id, reason: 'awakening' });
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
