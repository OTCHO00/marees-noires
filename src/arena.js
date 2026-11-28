// Arène de test des attaques (adresse : ?arene). Sur une partie en bac à
// sable, un coin de carte devient sept couloirs de basalte séparés par des
// chenaux : dans chacun, une de tes troupes fait face à un Acolyte ennemi,
// juste à portée. Recharger la page remet l'arène à zéro.
import { UNITS } from './core/data.js';

// [troupe, navire éventuel, distance de la cible]
const LANES = [
  ['acolyte', null, 1],
  ['guetteur', null, 1],
  ['gardien', null, 1],
  ['harponneur', null, 2],
  ['mortier', null, 3],
  ['acolyte', 'barque', 2],
  ['acolyte', 'navire', 2],
];
const W = 6; // largeur d'un couloir, marges comprises
const H = LANES.length * 2 + 1;

export const ARENA_HINT = 'Arène : clique sur une de tes troupes, puis sur l’ennemi entouré de rouge. Recharge la page pour tout remettre à zéro.';

// Renvoie la case où poser la caméra.
export function buildArena(game, me) {
  const rival = game.factions.find((f) => f.id !== me).id;
  const inArea = (x0, y0) => (c) => c.x >= x0 && c.x < x0 + W && c.y >= y0 && c.y < y0 + H;
  // Le coin qui contient le moins de cités ; jamais une capitale.
  let best = null;
  for (let y0 = 1; y0 + H < game.size; y0++) {
    for (let x0 = 1; x0 + W < game.size; x0++) {
      const cities = game.cities.filter(inArea(x0, y0));
      if (cities.some((c) => c.capital)) continue;
      if (!best || cities.length < best.cities.length) best = { x0, y0, cities };
    }
  }
  const { x0, y0 } = best;
  for (const c of best.cities) {
    game.tile(c.x, c.y).city = null;
    game.cities = game.cities.filter((o) => o !== c);
  }
  game.units = game.units.filter((u) => !inArea(x0, y0)(u));

  // Chenaux partout, puis un couloir de basalte par troupe.
  const f = game.faction(me);
  for (let y = y0; y < y0 + H; y++) {
    for (let x = x0; x < x0 + W; x++) {
      Object.assign(game.tile(x, y), { terrain: 'shallow', feature: null, resource: null, sink: 0, owner: null });
      f.explored.add(y * game.size + x);
    }
  }
  const place = (type, owner, x, y, vessel = null) => game.units.push({
    id: game.nextId++, type, owner, x, y, hp: UNITS[type].hp, vessel, home: null, moved: false, attacked: false,
  });
  LANES.forEach(([type, vessel, dist], i) => {
    const y = y0 + 1 + i * 2;
    const ax = x0 + 1;
    for (let x = ax + (vessel ? 1 : 0); x <= x0 + W - 1; x++) game.tile(x, y).terrain = 'land';
    place(type, me, ax, y, vessel);
    place('acolyte', rival, ax + dist, y);
  });
  return { x: x0 + W / 2, y: y0 + H / 2 };
}
